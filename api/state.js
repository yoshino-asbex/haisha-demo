import { db, dbKey, KEYS, MAX_BYTES, readBody, recordHistory, sameOrigin, sendJson } from './_lib.js';
import { requireUser, audit } from './_auth.js';
import { revokeForDispatch, revokeForPlan } from './_approval.js';
import { diffPlan, diffOrder, diffDispatch } from './_diff.js';

const DIFF = { plan: diffPlan, order: diffOrder, dispatch: diffDispatch };
const ACTION = { plan: '先の受注を変更', order: '受発注・協力会社を変更', dispatch: '配車を変更' };

// One JSON document per key ('plan', 'order', 'dispatch'), saved with an optimistic version check.
export default async function handler(req, res) {
  try {
    const sql = db();
    const me = await requireUser(req, res, sql, ['admin', 'dispatcher']);
    if (!me) return;
    const ws = me.ws;
    if (req.method === 'GET') {
      const key = String(req.query?.key || '');
      if (!KEYS.includes(key)) return sendJson(res, 400, { error: 'unknown key' });
      const rows = await sql`SELECT data, version FROM app_state WHERE key = ${dbKey(ws, key)}`;
      if (!rows.length) return sendJson(res, 200, { data: null, version: 0 });
      return sendJson(res, 200, { data: rows[0].data, version: rows[0].version });
    }
    if (req.method === 'PUT') {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
      const body = readBody(req);
      if (!body || typeof body !== 'object') return sendJson(res, 400, { error: 'invalid body' });
      const key = String(body.key || '');
      if (!KEYS.includes(key)) return sendJson(res, 400, { error: 'unknown key' });
      const base = Number.isInteger(body.version) ? body.version : -1;
      if (base < 0) return sendJson(res, 400, { error: 'version required' });
      const data = body.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) return sendJson(res, 400, { error: 'invalid data' });
      const k = dbKey(ws, key);
      const text = JSON.stringify(data);
      if (Buffer.byteLength(text) > MAX_BYTES) return sendJson(res, 413, { error: 'too large' });
      const before = (await sql`SELECT data, version FROM app_state WHERE key = ${k}`)[0];
      if (before && before.version !== base) return sendJson(res, 409, { error: 'conflict' });
      const rows = await sql`
        INSERT INTO app_state (key, data, version, updated_at)
        VALUES (${k}, ${text}::jsonb, 1, now())
        ON CONFLICT (key) DO UPDATE
          SET data = EXCLUDED.data, version = app_state.version + 1, updated_at = now()
          WHERE app_state.version = ${base}
        RETURNING version`;
      if (!rows.length) return sendJson(res, 409, { error: 'conflict' });
      await recordHistory(sql, k, rows[0].version, text);
      const lines = DIFF[key](before ? before.data : null, data);
      if (lines.length) await audit(sql, ws, me, ACTION[key], lines);
      if (key === 'dispatch') await revokeForDispatch(sql, ws, me, data);
      if (key === 'plan' && before) await revokeForPlan(sql, ws, me, before.data, data);
      // 条件違反を画面で確認してから保存した場合は、その内容も残す
      const ack = Array.isArray(body.ack) ? body.ack.filter((x) => typeof x === 'string').slice(0, 30).map((x) => x.slice(0, 200)) : [];
      if (ack.length) await audit(sql, ws, me, '条件違反を確認して保存', ack);
      return sendJson(res, 200, { version: rows[0].version });
    }
    return sendJson(res, 405, { error: 'method not allowed' });
  } catch (e) {
    console.error('state api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
