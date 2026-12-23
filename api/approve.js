import { db, dbKey, readBody, sameOrigin, sendJson, MAX_BYTES } from './_lib.js';
import { requireUser, audit } from './_auth.js';
import { daySignature, dispatchDays } from './_diff.js';

const MODES = ['auto', 'man'];

// GET: 有効な承認の一覧（管理者・配車担当） / POST: 承認・取り消し（管理者だけ）
export default async function handler(req, res) {
  try {
    const sql = db();
    const me = await requireUser(req, res, sql, req.method === 'GET' ? ['admin', 'dispatcher'] : ['admin']);
    if (!me) return;
    const ws = me.ws;
    if (req.method === 'GET') {
      const rows = await sql`SELECT day, mode, sig, user_name, at FROM approvals WHERE ws = ${ws} AND revoked_at IS NULL ORDER BY day`;
      const reports = await sql`SELECT day, k, st, at, user_name, updated_at FROM reports WHERE ws = ${ws}`;
      return sendJson(res, 200, { items: rows, reports });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
    const b = readBody(req) || {};
    const day = String(b.day || '');
    const label = day === 'sample' ? 'サンプル' : day.startsWith('import') ? '取り込みデータ' : day;

    if (b.action === 'revoke') {
      const done = await sql`UPDATE approvals SET revoked_at = now(), revoke_reason = '管理者が取り消し' WHERE ws = ${ws} AND day = ${day} AND revoked_at IS NULL RETURNING id`;
      if (done.length) await audit(sql, ws, me, '承認を取り消し', [label + 'の配車']);
      return sendJson(res, 200, { ok: true });
    }

    const mode = MODES.includes(b.mode) ? b.mode : 'auto';
    const stored = (await sql`SELECT data FROM app_state WHERE key = ${dbKey(ws, 'dispatch')}`)[0];
    const rec = stored?.data;
    const sig = rec ? daySignature(rec, day, mode) : null;
    if (!sig) return sendJson(res, 400, { error: 'この日の配車が保存されていないため、承認できません' });
    const routes = dispatchDays(rec).get(day)[mode].routes;
    const sheet = b.sheet;
    // 承認する指示書の順番が、保存されている配車と同じことを確かめる
    const matches = sheet && Array.isArray(sheet.vehicles) && sheet.vehicles.length === routes.length &&
      routes.every((r, i) => JSON.stringify(r.filter((id) => id !== 0)) === JSON.stringify(sheet.vehicles[i]?.ids));
    if (!matches) return sendJson(res, 409, { error: '画面の内容が、保存されている配車と違います。読み込み直してから承認してください' });
    const text = JSON.stringify(sheet);
    if (Buffer.byteLength(text) > MAX_BYTES) return sendJson(res, 413, { error: 'too large' });
    await sql`UPDATE approvals SET revoked_at = now(), revoke_reason = '再承認' WHERE ws = ${ws} AND day = ${day} AND revoked_at IS NULL`;
    await sql`INSERT INTO approvals (ws, day, mode, sig, sheet, user_id, user_name) VALUES (${ws}, ${day}, ${mode}, ${sig}, ${text}::jsonb, ${me.id}, ${me.name})`;
    const ack = Array.isArray(b.ack) ? b.ack.filter((x) => typeof x === 'string').slice(0, 30).map((x) => x.slice(0, 200)) : [];
    await audit(sql, ws, me, '配車案を承認', [label + 'の配車', ...(ack.length ? ['条件違反を承知して承認:', ...ack] : [])]);
    return sendJson(res, 200, { ok: true });
  } catch (e) {
    console.error('approve api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
