import test from 'node:test';
import assert from 'node:assert/strict';
import { start, setupAdmin } from './helpers.mjs';
import { raw } from './neon-shim.mjs';

let ctx, admin;
test.before(async () => { ctx = await start(); });
test.after(() => ctx.server.close());

test('最初の管理者は、合言葉が正しい時に1回だけ作れる', async () => {
  const c = ctx.client();
  assert.equal((await c('GET', 'login')).body.needsSetup, true);
  const bad = await c('POST', 'login', { action: 'setup', passcode: 'x', login: 'admin1', name: 'a', password: 'admin-pass-123' });
  assert.equal(bad.status, 401);
  admin = await setupAdmin(ctx.client);
  assert.equal((await admin('GET', 'me')).body.user.role, 'admin');
  const again = await c('POST', 'login', { action: 'setup', passcode: 'test-passcode', login: 'evil1', name: 'e', password: 'evil-pass-123' });
  assert.equal(again.status, 409);
});

test('以前の合言葉だけではログインできない', async () => {
  const r = await ctx.client()('POST', 'login', { passcode: 'test-passcode' });
  assert.equal(r.status, 401);
});

test('5回失敗するとロックし、正しいパスワードでも入れない。管理者が解除できる', async () => {
  await admin('POST', 'users', { login: 'haisha1', name: '配車 花子', role: 'dispatcher', password: 'haisha-pass-1' });
  const c = ctx.client();
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await c('POST', 'login', { login: 'haisha1', password: 'wrong-pass' })).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 429]);
  assert.equal((await c('POST', 'login', { login: 'haisha1', password: 'haisha-pass-1' })).status, 429);
  const u = (await admin('GET', 'users')).body.items.find((x) => x.login === 'haisha1');
  assert.equal(u.locked, true);
  await admin('PUT', 'users', { id: u.id, unlock: true });
  assert.equal((await c('POST', 'login', { login: 'haisha1', password: 'haisha-pass-1' })).status, 200);
});

test('ロックは時間が過ぎると解ける', async () => {
  const c = ctx.client();
  for (let i = 0; i < 5; i++) await c('POST', 'login', { login: 'haisha1', password: 'wrong-pass' });
  await raw.query("UPDATE users SET locked_until = now() - interval '1 second' WHERE login = 'haisha1'");
  assert.equal((await c('POST', 'login', { login: 'haisha1', password: 'haisha-pass-1' })).status, 200);
});

test('権限ごとに使える機能が分かれる', async () => {
  await admin('POST', 'users', { login: 'driver1', name: '運転 一郎', role: 'viewer', veh: 1, password: 'driver-pass-1' });
  const d = ctx.client(), v = ctx.client(), anon = ctx.client();
  await d('POST', 'login', { login: 'haisha1', password: 'haisha-pass-1' });
  await v('POST', 'login', { login: 'driver1', password: 'driver-pass-1' });
  assert.equal((await anon('GET', 'state?key=plan')).status, 401);
  assert.equal((await d('GET', 'state?key=plan')).status, 200);
  assert.equal((await d('GET', 'users')).status, 403);
  assert.equal((await v('GET', 'state?key=plan')).status, 403);
  assert.equal((await v('GET', 'state?key=order')).status, 403);
  assert.equal((await v('GET', 'history?key=plan')).status, 403);
  assert.equal((await v('PUT', 'state', { key: 'plan', version: 0, data: {} })).status, 403);
  assert.equal((await v('GET', 'users')).status, 403);
});

test('停止・権限変更すると、ログイン中でもすぐ無効になる。最後の管理者は停止できない', async () => {
  const d = ctx.client();
  await d('POST', 'login', { login: 'haisha1', password: 'haisha-pass-1' });
  const items = (await admin('GET', 'users')).body.items;
  await admin('PUT', 'users', { id: items.find((x) => x.login === 'haisha1').id, active: false });
  assert.equal((await d('GET', 'state?key=plan')).status, 401);
  const last = await admin('PUT', 'users', { id: items.find((x) => x.login === 'admin1').id, active: false });
  assert.equal(last.status, 400);
});

test('パスワードは平文で保存されない', async () => {
  const r = await raw.query('SELECT pass FROM users');
  for (const row of r.rows) assert.match(row.pass, /^[0-9a-f]{32}:[0-9a-f]{128}$/);
});
