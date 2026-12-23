import { db, sendJson } from './_lib.js';
import { requireUser } from './_auth.js';

const todayJst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 閲覧のみの利用者: 自分の号車の、承認済みの指示書だけを返す（他の車両や受注の情報は返さない）
export default async function handler(req, res) {
  try {
    const sql = db();
    const me = await requireUser(req, res, sql, ['viewer']);
    if (!me) return;
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
    const rows = await sql`SELECT day, sheet, user_name, at FROM approvals WHERE ws = ${me.ws} AND revoked_at IS NULL ORDER BY day`;
    const today = todayJst();
    const items = rows.filter((r) => r.day === 'sample' || r.day >= today)
      .map((r) => ({ day: r.day, label: r.sheet.label || r.day, approvedBy: r.user_name, approvedAt: r.at, vehicle: r.sheet.vehicles[me.veh - 1] || null }));
    return sendJson(res, 200, { veh: me.veh, items });
  } catch (e) {
    console.error('driver api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
