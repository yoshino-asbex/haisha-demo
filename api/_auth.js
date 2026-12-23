// 利用者アカウント、パスワード、ロック、権限、操作記録。
import crypto from 'node:crypto';
import { verifyToken, readCookie, COOKIE, sendJson } from './_lib.js';

export const ROLES = ['admin', 'dispatcher', 'viewer'];
export const ROLE_NAMES = { admin: '管理者', dispatcher: '配車担当', viewer: '閲覧のみ' };
export const MAX_FAIL = 5;
export const LOCK_MINUTES = 15;
export const MIN_PASSWORD = 8;
const SCRYPT_LEN = 64;

export async function ensureSchema(sql) {
  await sql`CREATE TABLE IF NOT EXISTS users (
    id bigserial PRIMARY KEY, login text NOT NULL UNIQUE, name text NOT NULL, role text NOT NULL,
    veh int, pass text NOT NULL, active boolean NOT NULL DEFAULT true, fail int NOT NULL DEFAULT 0,
    locked_until timestamptz, token_ver int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS audit_log (
    id bigserial PRIMARY KEY, ws text, at timestamptz NOT NULL DEFAULT now(), user_id bigint,
    user_name text NOT NULL, role text, action text NOT NULL, detail jsonb NOT NULL DEFAULT '[]'::jsonb)`;
  await sql`CREATE TABLE IF NOT EXISTS reports (
    ws text NOT NULL, day text NOT NULL, k text NOT NULL, st int NOT NULL, at text NOT NULL,
    user_id int NOT NULL, user_name text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (ws, day, k))`;
  await sql`CREATE TABLE IF NOT EXISTS approvals (
    id bigserial PRIMARY KEY, ws text NOT NULL, day text NOT NULL, mode text NOT NULL, sig text NOT NULL,
    sheet jsonb NOT NULL, user_id bigint NOT NULL, user_name text NOT NULL,
    at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz, revoke_reason text)`;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + crypto.scryptSync(password, salt, SCRYPT_LEN).toString('hex');
}

export function checkPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const want = Buffer.from(hash, 'hex');
  const got = crypto.scryptSync(password, Buffer.from(salt, 'hex'), want.length);
  return crypto.timingSafeEqual(got, want);
}

// 入力の検査。問題があれば日本語の説明を返し、なければ空文字。
export function userProblem({ login, name, role, veh, password }, { needPassword = true } = {}) {
  if (login !== undefined && !/^[A-Za-z0-9._-]{3,32}$/.test(login)) return 'ログインIDは半角の英数字と . _ - で3〜32文字にしてください';
  if (name !== undefined && (!String(name).trim() || String(name).length > 40)) return '名前は1〜40文字で入力してください';
  if (role !== undefined && !ROLES.includes(role)) return '権限の指定が正しくありません';
  if (role === 'viewer' && !(Number.isInteger(veh) && veh >= 1 && veh <= 99)) return '閲覧のみの利用者には、号車（1〜99）を指定してください';
  if (needPassword || password !== undefined) {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 200) return 'パスワードは' + MIN_PASSWORD + '文字以上にしてください';
  }
  return '';
}

export function publicUser(u) {
  return { id: Number(u.id), login: u.login, name: u.name, role: u.role, veh: u.veh };
}

export async function audit(sql, ws, user, action, detail = []) {
  await sql`INSERT INTO audit_log (ws, user_id, user_name, role, action, detail)
    VALUES (${ws}, ${user ? user.id : null}, ${user ? user.name : '（未ログイン）'}, ${user ? user.role : null}, ${action}, ${JSON.stringify(detail)}::jsonb)`;
}

// ログイン中の利用者。停止・権限変更・パスワード変更の後は、古いログインは無効になる。
export async function currentUser(req, sql) {
  const t = verifyToken(readCookie(req, COOKIE));
  if (!t) return null;
  await ensureSchema(sql);
  const rows = await sql`SELECT id, login, name, role, veh, active, token_ver FROM users WHERE id = ${t.uid}`;
  const u = rows[0];
  if (!u || !u.active || u.token_ver !== t.ver) return null;
  return { ...publicUser(u), ws: t.ws };
}

// 未ログインは401、権限がなければ403を返して null。
export async function requireUser(req, res, sql, roles = ROLES) {
  const u = await currentUser(req, sql);
  if (!u) { sendJson(res, 401, { error: 'login required' }); return null; }
  if (!roles.includes(u.role)) { sendJson(res, 403, { error: 'この操作をする権限がありません' }); return null; }
  return u;
}
