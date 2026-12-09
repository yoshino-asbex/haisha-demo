import { sessionWs, sendJson, setSessionCookie, sameOrigin } from './_lib.js';

export default async function handler(req, res) {
  // GET: is the session valid?  POST: log out
  if (req.method === 'POST') {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
    setSessionCookie(res, '', 0);
    return sendJson(res, 200, { ok: true });
  }
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
  const ws = sessionWs(req);
  if (!ws) return sendJson(res, 401, { error: 'login required' });
  return sendJson(res, 200, { ok: true, ws });
}
