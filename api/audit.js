import { db, sendJson } from './_lib.js';
import { requireUser } from './_auth.js';

const PAGE = 100;

// 管理者だけ。新しい順。ログインの記録(ws なし)と、いま使っているデータ区分の記録を返す。
export default async function handler(req, res) {
  try {
    const sql = db();
    const me = await requireUser(req, res, sql, ['admin']);
    if (!me) return;
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
    const before = Number(req.query?.before) > 0 ? Number(req.query.before) : Number.MAX_SAFE_INTEGER;
    const rows = await sql`SELECT id, at, user_name, role, action, detail FROM audit_log
      WHERE (ws IS NULL OR ws = ${me.ws}) AND id < ${before} ORDER BY id DESC LIMIT ${PAGE}`;
    return sendJson(res, 200, { items: rows.map((r) => ({ ...r, id: Number(r.id) })), more: rows.length === PAGE });
  } catch (e) {
    console.error('audit api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
