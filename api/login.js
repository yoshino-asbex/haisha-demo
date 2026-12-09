import { WORKSPACES, makeToken, MAX_AGE_SEC, readBody, safeEqual, sameOrigin, sendJson, setSessionCookie } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
  if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
  const want = process.env.APP_PASSCODE;
  if (!want) return sendJson(res, 500, { error: 'server is not configured' });
  const body = readBody(req) || {};
  const given = typeof body.passcode === 'string' ? body.passcode : '';
  if (!given || !safeEqual(given, want)) {
    await new Promise((r) => setTimeout(r, 1200)); // slow down guessing
    return sendJson(res, 401, { error: 'invalid passcode' });
  }
  const ws = WORKSPACES.includes(body.ws) ? body.ws : 'demo';
  setSessionCookie(res, makeToken(ws), MAX_AGE_SEC);
  return sendJson(res, 200, { ok: true, ws });
}
