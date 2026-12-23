import { db, WORKSPACES, makeToken, MAX_AGE_SEC, readBody, safeEqual, sameOrigin, sendJson, setSessionCookie } from './_lib.js';
import { ensureSchema, audit, checkPassword, hashPassword, userProblem, publicUser, MAX_FAIL, LOCK_MINUTES } from './_auth.js';

const BAD = 'ログインIDかパスワードが違います';
const LOCKED = '失敗が続いたため、' + LOCK_MINUTES + '分間ログインできません';
const DUMMY = hashPassword('dummy-password-for-timing');
const slow = () => new Promise((r) => setTimeout(r, Number(process.env.LOGIN_DELAY_MS || 600)));

// GET  -> { needsSetup }  最初の管理者がまだいないか
// POST { action:'setup', passcode, login, name, password }  最初の管理者を作る（利用者が0人の時だけ）
// POST { login, password, ws }  ログイン
export default async function handler(req, res) {
  try {
    const sql = db();
    await ensureSchema(sql);
    const count = async () => Number((await sql`SELECT count(*)::int AS n FROM users`)[0].n);
    if (req.method === 'GET') return sendJson(res, 200, { needsSetup: (await count()) === 0 });
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
    const body = readBody(req) || {};
    const ws = WORKSPACES.includes(body.ws) ? body.ws : 'demo';
    const login = typeof body.login === 'string' ? body.login.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    let user;

    if (body.action === 'setup') {
      const want = process.env.APP_PASSCODE;
      if (!want) return sendJson(res, 500, { error: 'server is not configured' });
      if ((await count()) !== 0) return sendJson(res, 409, { error: '最初の管理者は、すでに作られています' });
      if (!safeEqual(typeof body.passcode === 'string' ? body.passcode : '', want)) {
        await audit(sql, null, null, '最初の管理者の作成に失敗（合言葉が違う）');
        await slow();
        return sendJson(res, 401, { error: '合言葉が違います' });
      }
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const problem = userProblem({ login, name, role: 'admin', password });
      if (problem) return sendJson(res, 400, { error: problem });
      const made = await sql`INSERT INTO users (login, name, role, pass)
        SELECT ${login}, ${name}, 'admin', ${hashPassword(password)} WHERE NOT EXISTS (SELECT 1 FROM users)
        RETURNING id, login, name, role, veh, token_ver`;
      if (!made.length) return sendJson(res, 409, { error: '最初の管理者は、すでに作られています' });
      user = made[0];
      await audit(sql, null, publicUser(user), '最初の管理者を作成');
    } else {
      // 先に失敗回数を増やしてから照合する（同時に何回も試されても、上限を超えて照合しない）
      await sql`UPDATE users SET fail = 0, locked_until = NULL WHERE login = ${login} AND locked_until <= now()`;
      const tried = await sql`UPDATE users SET fail = fail + 1
        WHERE login = ${login} AND active AND (locked_until IS NULL OR locked_until <= now())
        RETURNING id, login, name, role, veh, pass, fail, token_ver`;
      const row = tried[0];
      const ok = checkPassword(password, row ? row.pass : DUMMY) && !!row && row.fail <= MAX_FAIL;
      if (!ok) {
        const known = (await sql`SELECT id, login, name, role, veh, active, locked_until FROM users WHERE login = ${login}`)[0];
        let locked = !!(known && known.locked_until);
        if (row && row.fail >= MAX_FAIL && !locked) {
          await sql`UPDATE users SET locked_until = now() + make_interval(mins => ${LOCK_MINUTES}) WHERE id = ${row.id}`;
          await audit(sql, null, publicUser(known), 'ログインを一時停止（失敗' + MAX_FAIL + '回）');
          locked = true;
        }
        await audit(sql, null, known ? publicUser(known) : null, 'ログイン失敗', [
          'ログインID: ' + (known ? known.login : login.slice(0, 32)),
          !known ? '登録のないID' : !known.active ? '停止中の利用者' : locked ? '一時停止中' : 'パスワード違い',
        ]);
        await slow();
        return locked ? sendJson(res, 429, { error: LOCKED }) : sendJson(res, 401, { error: BAD });
      }
      await sql`UPDATE users SET fail = 0, locked_until = NULL WHERE id = ${row.id}`;
      user = row;
      await audit(sql, ws, publicUser(user), 'ログイン成功');
    }

    setSessionCookie(res, makeToken(ws, { id: Number(user.id), tokenVer: user.token_ver }), MAX_AGE_SEC);
    return sendJson(res, 200, { ok: true, ws, user: publicUser(user) });
  } catch (e) {
    console.error('login api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
