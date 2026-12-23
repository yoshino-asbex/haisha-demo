import { db, dbKey, KEYS, readBody, recordHistory, sameOrigin, sendJson } from './_lib.js';
import { requireUser, audit } from './_auth.js';
import { revokeForDispatch, revokeForPlan } from './_approval.js';

// GET  /api/history?key=plan        -> recent saves (newest first)
// POST /api/history {id}            -> restore the data saved in that history row (as a new save)
export default async function handler(req, res) {
  try {
    const sql = db();
    const me = await requireUser(req, res, sql, ['admin', 'dispatcher']);
    if (!me) return;
    const ws = me.ws;
    if (req.method === 'GET') {
      const key = String(req.query?.key || '');
      if (!KEYS.includes(key)) return sendJson(res, 400, { error: 'unknown key' });
      const rows = await sql`SELECT id, version, saved_at, octet_length(data::text) AS bytes FROM app_state_history WHERE key = ${dbKey(ws, key)} ORDER BY id DESC LIMIT 30`;
      return sendJson(res, 200, { items: rows });
    }
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
      const body = readBody(req) || {};
      const id = Number.isInteger(body.id) ? body.id : -1;
      if (id < 0) return sendJson(res, 400, { error: 'id required' });
      const found = await sql`SELECT key, data FROM app_state_history WHERE id = ${id}`;
      if (!found.length) return sendJson(res, 404, { error: 'not found' });
      const { key, data } = found[0];
      const own = ws === 'demo' ? !key.includes(':') : key.startsWith(ws + ':');
      if (!own) return sendJson(res, 404, { error: 'not found' });
      const text = JSON.stringify(data);
      const before = (await sql`SELECT data FROM app_state WHERE key = ${key}`)[0];
      const rows = await sql`
        INSERT INTO app_state (key, data, version, updated_at) VALUES (${key}, ${text}::jsonb, 1, now())
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, version = app_state.version + 1, updated_at = now()
        RETURNING version`;
      await recordHistory(sql, key, rows[0].version, text);
      if (key.endsWith('dispatch')) await revokeForDispatch(sql, ws, me, data);
      if (key.endsWith('plan')) await revokeForPlan(sql, ws, me, before?.data, data);
      await audit(sql, ws, me, '保存の履歴から復元', [key.replace(/^[a-z]+:/, '') + ' の履歴番号 ' + id]);
      return sendJson(res, 200, { key: key.replace(/^[a-z]+:/, ''), version: rows[0].version });
    }
    return sendJson(res, 405, { error: 'method not allowed' });
  } catch (e) {
    console.error('history api error', e && e.message);
    return sendJson(res, 500, { error: 'server error' });
  }
}
