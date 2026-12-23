import test from 'node:test';
import assert from 'node:assert/strict';
import { start, setupAdmin } from './helpers.mjs';

let ctx, admin, disp;
test.before(async () => {
  ctx = await start();
  admin = await setupAdmin(ctx.client);
  await admin('POST', 'users', { login: 'haisha1', name: '配車 花子', role: 'dispatcher', password: 'haisha-pass-1' });
  disp = ctx.client();
  await disp('POST', 'login', { login: 'haisha1', password: 'haisha-pass-1' });
});
test.after(() => ctx.server.close());

const log = async () => (await admin('GET', 'audit')).body.items;
const plan = (kg, extra = []) => ({ fleet: 7, C: [{ id: 1, n: 'A商事' }], L: [], J: [{ id: 1, date: '2027-01-10', cust: 1, route: '多可→岡山', kg, slot: '終日', st: '仮', veh: 1 }, ...extra] });
const disp1 = (routes, extra = {}) => ({ v: 1, kind: 'sample', sc: 'taka', seed: 1, st: 420, md: 780, nv: 2, ns: 4, names: ['デポ', '甲', '乙', '丙'], auto: { routes, un: [] }, man: { routes, un: [] }, locks: {}, usable: [1, 1], nights: [0, 0], rep: {}, ...extra });

test('ログインの成功と失敗が残る', async () => {
  await ctx.client()('POST', 'login', { login: 'haisha1', password: 'nope-nope' });
  await ctx.client()('POST', 'login', { login: 'nobody', password: 'nope-nope' });
  const items = await log();
  assert.ok(items.some((x) => x.action === 'ログイン成功' && x.user_name === '配車 花子'));
  assert.ok(items.some((x) => x.action === 'ログイン失敗' && x.user_name === '配車 花子'));
  assert.ok(items.some((x) => x.action === 'ログイン失敗' && x.detail.includes('登録のないID')));
  assert.ok(!JSON.stringify(items).includes('nope-nope'), 'パスワードは記録しない');
});

test('先の受注の変更は、項目と前後の値が残る', async () => {
  await disp('PUT', 'state', { key: 'plan', version: 0, data: plan(1000) });
  await disp('PUT', 'state', { key: 'plan', version: 1, data: plan(1500) });
  const e = (await log()).find((x) => x.action === '先の受注を変更');
  assert.equal(e.user_name, '配車 花子');
  assert.match(e.detail[0], /数量\(kg\) 1000 → 1500/);
  assert.ok(e.at);
});

test('順番と担当車両の変更が残る', async () => {
  await disp('PUT', 'state', { key: 'dispatch', version: 0, data: disp1([[1, 2], [3]]) });
  await disp('PUT', 'state', { key: 'dispatch', version: 1, data: disp1([[2, 1], [3]]) });
  await disp('PUT', 'state', { key: 'dispatch', version: 2, data: disp1([[2], [3, 1]]), ack: ['甲：到着が時間指定を超過'] });
  const items = await log();
  const changes = items.filter((x) => x.action === '配車を変更').flatMap((x) => x.detail);
  assert.ok(changes.includes('1号車の順番：乙 → 甲'), changes.join('/'));
  assert.ok(changes.includes('甲：担当 1号車 → 2号車'), changes.join('/'));
  assert.ok(items.some((x) => x.action === '条件違反を確認して保存'));
});

test('日報の空の行ができただけでは、記録しない', async () => {
  const n = (await log()).length;
  await disp('PUT', 'state', { key: 'dispatch', version: 3, data: disp1([[2], [3, 1]], { rep: { 1: { st: 0, at: '', note: '' } } }) });
  assert.equal((await log()).length, n);
});

test('版がずれた保存は、記録も上書きもしない', async () => {
  const n = (await log()).length;
  const r = await disp('PUT', 'state', { key: 'plan', version: 1, data: plan(9) });
  assert.equal(r.status, 409);
  assert.equal((await log()).length, n);
});

test('記録を見られるのは管理者だけ', async () => {
  assert.equal((await disp('GET', 'audit')).status, 403);
  assert.equal((await ctx.client()('GET', 'audit')).status, 401);
});
