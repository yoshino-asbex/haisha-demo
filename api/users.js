import { db, readBody, sameOrigin, sendJson } from './_lib.js';
import { requireUser, audit, hashPassword, userProblem, ROLE_NAMES } from './_auth.js';

// 管理者だけ。GET: 一覧 / POST: 追加 / PUT: 変更（権限・号車・停止・パスワード再設定・ロック解除）
export default async function handler(req, res) {
  try {
    const sql = db();
    const me = await requireUser(req, res, sql, ['admin']);
    if (!me) return;
    if (req.method === 'GET') {
      const rows = await sql`SELECT id, login, name, role, veh, active, (locked_until IS NOT NULL AND locked_until > now()) AS locked FROM users ORDER BY id`;
      return sendJson(res, 200, { items: rows.map((r) => ({ ...r, id: Number(r.id) })) });
    }
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
    const b = readBody(req) || {};
    const veh = Number.isInteger(b.veh) ? b.veh : null;

    if (req.method === 'POST') {
      const u = { login: String(b.login || '').trim(), name: String(b.name || '').trim(), role: b.role, veh, password: b.password };
      const problem = userProblem(u);
      if (problem) return sendJson(res, 400, { error: problem });
      const made = await sql`INSERT INTO users (login, name, role, veh, pass)
        VALUES (${u.login}, ${u.name}, ${u.role}, ${u.role === 'viewer' ? veh : null}, ${hashPassword(u.password)})
        ON CONFLICT (login) DO NOTHING RETURNING id`;
      if (!made.length) return sendJson(res, 409, { error: 'そのログインIDは使われています' });
      await audit(sql, null, me, '利用者を追加', [u.name + '（' + u.login + '）', '権限: ' + ROLE_NAMES[u.role] + (u.role === 'viewer' ? '（' + veh + '号車）' : '')]);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'PUT') {
      const id = Number.isInteger(b.id) ? b.id : -1;
      const old = (await sql`SELECT id, login, name, role, veh, active FROM users WHERE id = ${id}`)[0];
      if (!old) return sendJson(res, 404, { error: '利用者が見つかりません' });
      const next = {
        role: b.role === undefined ? old.role : b.role,
        veh: b.veh === undefined ? old.veh : veh,
        active: b.active === undefined ? old.active : !!b.active,
      };
      const problem = userProblem({ role: next.role, veh: next.veh, password: b.password }, { needPassword: false });
      if (problem) return sendJson(res, 400, { error: problem });
      if (old.role === 'admin' && old.active && (next.role !== 'admin' || !next.active)) {
        const others = await sql`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active AND id <> ${id}`;
        if (!others[0].n) return sendJson(res, 400, { error: '使える管理者が1人もいなくなるため、変更できません' });
      }
      const changes = [];
      if (next.role !== old.role) changes.push('権限: ' + ROLE_NAMES[old.role] + ' → ' + ROLE_NAMES[next.role]);
      if (next.role === 'viewer' && next.veh !== old.veh) changes.push('号車: ' + (old.veh || 'なし') + ' → ' + next.veh);
      if (next.active !== old.active) changes.push(next.active ? '利用を再開' : '利用を停止');
      if (b.password !== undefined) changes.push('パスワードを再設定');
      if (b.unlock) changes.push('一時停止を解除');
      // 権限・停止・パスワードが変わったら、その人のログインをいったん無効にする
      const bump = next.role !== old.role || next.veh !== old.veh || next.active !== old.active || b.password !== undefined ? 1 : 0;
      await sql`UPDATE users SET role = ${next.role}, veh = ${next.role === 'viewer' ? next.veh : null}, active = ${next.active},
        token_ver = token_ver + ${bump} WHERE id = ${id}`;
      if (b.password !== undefined) await sql`UPDATE users SET pass = ${hashPassword(b.password)}, fail = 0, locked_until = NULL WHERE id = ${id}`;
      if (b.unlock) await sql`UPDATE users SET fail = 0, locked_until = NULL WHERE id = ${id}`;
      if (changes.length) await audit(sql, null, me, '利用者を変更', [old.name + '（' + old.login + '）', ...changes]);
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 405, { error: 'method not allowed' });
  } catch (e) {
    console.error('users api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
