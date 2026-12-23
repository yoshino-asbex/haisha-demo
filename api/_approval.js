// 承認の取り消し。承認した内容が後から変わったら、その日は「案」に戻す。
import { audit } from './_auth.js';
import { daySignature, dispatchDays } from './_diff.js';

const JOB_FIELDS = ['date', 'cust', 'route', 'cargo', 'kg', 'slot', 'st', 'veh'];
const active = (sql, ws) => sql`SELECT id, day, mode, sig FROM approvals WHERE ws = ${ws} AND revoked_at IS NULL`;

async function revoke(sql, ws, me, a, reason) {
  await sql`UPDATE approvals SET revoked_at = now(), revoke_reason = ${reason} WHERE id = ${a.id}`;
  await audit(sql, ws, me, '承認が無効になりました', [(a.day === 'sample' ? 'サンプル' : a.day) + 'の配車：' + reason]);
}

export async function revokeForDispatch(sql, ws, me, rec) {
  const days = dispatchDays(rec);
  for (const a of await active(sql, ws)) {
    // 日付のある承認は、別の日の作業中も残す。日付のないもの（サンプル・日付なしの取り込み）は、配車が差し替わったら無効にする。
    const changed = days.has(a.day) ? daySignature(rec, a.day, a.mode) !== a.sig : !/^\d{4}-\d\d-\d\d$/.test(a.day);
    if (changed) await revoke(sql, ws, me, a, '承認の後に配車の内容が変わりました');
  }
}

export async function revokeForPlan(sql, ws, me, prev, next) {
  const before = new Map((prev?.J || []).map((j) => [j.id, j]));
  const after = new Map((next?.J || []).map((j) => [j.id, j]));
  const dates = new Set();
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(id), b = after.get(id);
    if (!a || !b || JOB_FIELDS.some((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]))) { if (a) dates.add(a.date); if (b) dates.add(b.date); }
  }
  for (const a of await active(sql, ws)) if (dates.has(a.day)) await revoke(sql, ws, me, a, '承認の後に、この日の受注が変わりました');
}
