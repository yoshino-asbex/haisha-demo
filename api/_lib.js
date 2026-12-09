import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';

export const COOKIE = 'hs_session';
export const MAX_AGE_SEC = 12 * 60 * 60; // 12 hours
export const KEYS = ['plan', 'order', 'dispatch'];
export const WORKSPACES = ['demo', 'trial'];
export const MAX_BYTES = 1024 * 1024;

export function db() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  return neon(process.env.DATABASE_URL);
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET is not set');
  return s;
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('hex');
}

export function makeToken(ws = 'demo') {
  const w = WORKSPACES.includes(ws) ? ws : 'demo';
  const body = String(Date.now() + MAX_AGE_SEC * 1000) + '.' + w;
  return body + '.' + sign(body);
}

// Returns the workspace name ('demo' | 'trial') for a valid token, otherwise null.
export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [exp, ws, sig] = parts;
  if (!WORKSPACES.includes(ws)) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(exp + '.' + ws));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return Number(exp) > Date.now() ? ws : null;
}

export function readCookie(req, name) {
  const h = req.headers.cookie || '';
  for (const part of h.split(';')) {
    const k = part.slice(0, part.indexOf('=')).trim();
    if (k === name) return decodeURIComponent(part.slice(part.indexOf('=') + 1).trim());
  }
  return '';
}

// Workspace of the logged-in session, or null when not logged in.
export function sessionWs(req) {
  return verifyToken(readCookie(req, COOKIE));
}

export function isAuthed(req) {
  return sessionWs(req) !== null;
}

// The demo workspace keeps the original keys; other workspaces are prefixed.
export function dbKey(ws, key) {
  return ws === 'demo' ? key : ws + ':' + key;
}

export function setSessionCookie(res, token, maxAge) {
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}

export function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true; // same-origin GET etc. send no Origin
  try {
    return new URL(o).host === req.headers.host;
  } catch {
    return false;
  }
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function readBody(req) {
  const b = req.body;
  if (b && typeof b === 'object') return b;
  if (typeof b === 'string') {
    try { return JSON.parse(b); } catch { return null; }
  }
  return null;
}

export function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

export const HISTORY_KEEP = 60;

// Keep a copy of every save (latest 60 per key) so a mistaken edit can be rolled back.
export async function recordHistory(sql, key, version, jsonText) {
  try {
    await sql`INSERT INTO app_state_history (key, version, data) VALUES (${key}, ${version}, ${jsonText}::jsonb)`;
    await sql`DELETE FROM app_state_history WHERE key = ${key} AND id NOT IN (SELECT id FROM app_state_history WHERE key = ${key} ORDER BY id DESC LIMIT ${HISTORY_KEEP})`;
  } catch (e) {
    console.error('history error', e && e.message);
  }
}
