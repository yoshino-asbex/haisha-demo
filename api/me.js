import { db, sendJson, setSessionCookie, sameOrigin, readBody, makeToken, MAX_AGE_SEC } from './_lib.js';
import { currentUser, requireUser, audit, checkPassword, hashPassword, userProblem } from './_auth.js';

export default async function handler(req, res) {
  // GET: who am I?  POST {action:'password'}: change own password.  POST: log out.
  try {
    const sql = db();
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
      const body = readBody(req) || {};
      if (body.action === 'password') {
        const u = await requireUser(req, res, sql);
        if (!u) return;
        const row = (await sql`SELECT pass FROM users WHERE id = ${u.id}`)[0];
        if (!checkPassword(String(body.current || ''), row.pass)) return sendJson(res, 400, { error: 'いまのパスワードが違います' });
        const problem = userProblem({ password: body.next });
        if (problem) return sendJson(res, 400, { error: problem });
        const up = await sql`UPDATE users SET pass = ${hashPassword(body.next)}, token_ver = token_ver + 1 WHERE id = ${u.id} RETURNING token_ver`;
        await audit(sql, u.ws, u, 'パスワードを変更');
        setSessionCookie(res, makeToken(u.ws, { id: u.id, tokenVer: up[0].token_ver }), MAX_AGE_SEC);
        return sendJson(res, 200, { ok: true });
      }
      const u = await currentUser(req, sql);
      if (u) await audit(sql, u.ws, u, 'ログアウト');
      setSessionCookie(res, '', 0);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
    const u = await requireUser(req, res, sql);
    if (!u) return;
    const { ws, ...user } = u;
    return sendJson(res, 200, { ok: true, ws, user });
  } catch (e) {
    console.error('me api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
