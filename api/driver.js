import { db, readBody, sameOrigin, sendJson } from './_lib.js';
import { requireUser, audit } from './_auth.js';

const jst = (offsetDays = 0) => new Date(Date.now() + (9 + offsetDays * 24) * 3600 * 1000).toISOString();
const WORD = { 0: '完了', 1: '不在・持戻り', 3: '取り消し' };
const key = (row) => row.id + ':' + row.name;
// 日付のある指示書は、前日分まで表示する（日をまたぐ運行の報告ができるように）
const current = (day) => !/^\d{4}-\d\d-\d\d$/.test(day) || day >= jst(-1).slice(0, 10);

// 閲覧のみの利用者: 自分の号車の、承認済みの指示書だけを返す（他の車両や受注の情報は返さない）。
// POST は、その指示書にある配送先の「完了」「不在」の報告だけを受け付ける。
export default async function handler(req, res) {
  try {
    const sql = db();
    const me = await requireUser(req, res, sql, ['viewer']);
    if (!me) return;
    const approved = async () => (await sql`SELECT day, sheet, user_name, at FROM approvals WHERE ws = ${me.ws} AND revoked_at IS NULL ORDER BY day`)
      .filter((r) => current(r.day));
    if (req.method === 'GET') {
      const reports = await sql`SELECT day, k, st, at FROM reports WHERE ws = ${me.ws}`;
      const done = new Map(reports.map((r) => [r.day + '|' + r.k, r]));
      const items = (await approved()).map((r) => {
        const v = r.sheet.vehicles[me.veh - 1] || null;
        const rows = v && v.rows.map((row) => {
          const rep = !row.sys && done.get(r.day + '|' + key(row));
          return rep && rep.st !== 3 ? { ...row, st: rep.st, done: rep.at } : row;
        });
        return { day: r.day, label: r.sheet.label || r.day, approvedBy: r.user_name, approvedAt: r.at, vehicle: v && { ...v, rows } };
      });
      return sendJson(res, 200, { veh: me.veh, items });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
    const b = readBody(req) || {};
    const st = Number(b.st);
    if (!(st in WORD)) return sendJson(res, 400, { error: 'invalid st' });
    const item = (await approved()).find((r) => r.day === String(b.day));
    const row = item?.sheet.vehicles[me.veh - 1]?.rows.find((x) => !x.sys && x.id === b.id);
    if (!row) return sendJson(res, 403, { error: 'この配送先は報告できません。画面を更新してください' });
    const at = st === 3 ? '' : jst().slice(11, 16);
    await sql`INSERT INTO reports (ws, day, k, st, at, user_id, user_name) VALUES (${me.ws}, ${item.day}, ${key(row)}, ${st}, ${at}, ${me.id}, ${me.name})
      ON CONFLICT (ws, day, k) DO UPDATE SET st = EXCLUDED.st, at = EXCLUDED.at, user_id = EXCLUDED.user_id, user_name = EXCLUDED.user_name, updated_at = now()`;
    await audit(sql, me.ws, me, 'ドライバーの報告', [(item.sheet.label || item.day) + ' ' + row.name + '：' + WORD[st]]);
    return sendJson(res, 200, { ok: true });
  } catch (e) {
    console.error('driver api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
