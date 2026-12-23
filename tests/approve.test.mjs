import test from 'node:test';
import assert from 'node:assert/strict';
import { start, setupAdmin } from './helpers.mjs';

let ctx, admin, disp, drv;
test.before(async () => {
  ctx = await start();
  admin = await setupAdmin(ctx.client);
  await admin('POST', 'users', { login: 'haisha1', name: '配車 花子', role: 'dispatcher', password: 'haisha-pass-1' });
  await admin('POST', 'users', { login: 'driver2', name: '運転 二郎', role: 'viewer', veh: 2, password: 'driver-pass-2' });
  disp = ctx.client(); drv = ctx.client();
  await disp('POST', 'login', { login: 'haisha1', password: 'haisha-pass-1' });
  await drv('POST', 'login', { login: 'driver2', password: 'driver-pass-2' });
});
test.after(() => ctx.server.close());

const DAY = '2099-01-10';
const rec = (routes) => ({ v: 1, kind: 'plan', date: DAY, st: 420, md: 780, nv: 2, ns: 3, names: ['デポ', '甲', '乙'], auto: { routes, un: [] }, man: { routes, un: [] }, usable: [1, 1], nights: [0, 0], rep: {} });
const sheet = (routes) => ({ label: '1/10', vehicles: routes.map((ids, i) => ({ name: i + 1 + '号車', driver: 'x', ids, rows: ids.map((id) => ({ name: '届け先' + id })) })) });
const planData = (kg) => ({ C: [], L: [], fleet: 2, J: [{ id: 1, date: DAY, kg }] });
let ver = 0, pver = 0;
const save = async (routes) => { const r = await disp('PUT', 'state', { key: 'dispatch', version: ver, data: rec(routes) }); ver = r.body.version; };
const savePlan = async (kg) => { const r = await disp('PUT', 'state', { key: 'plan', version: pver, data: planData(kg) }); pver = r.body.version; };
const approve = (who, routes) => who('POST', 'approve', { day: DAY, mode: 'auto', sheet: sheet(routes) });
const list = async () => (await admin('GET', 'approve')).body.items;

test('承認できるのは管理者だけ。承認前はドライバーに何も出ない', async () => {
  await savePlan(100);
  await save([[1], [2]]);
  assert.equal((await approve(disp, [[1], [2]])).status, 403);
  assert.equal((await approve(drv, [[1], [2]])).status, 403);
  assert.deepEqual((await drv('GET', 'driver')).body.items, []);
});

test('承認すると承認者と日時が残り、ドライバーは自分の車両だけ見られる', async () => {
  assert.equal((await approve(admin, [[1], [2]])).status, 200);
  const a = (await list())[0];
  assert.equal(a.user_name, '管理 太郎');
  assert.ok(a.at);
  const seen = (await drv('GET', 'driver')).body;
  assert.equal(seen.items[0].vehicle.name, '2号車');
  assert.ok(!JSON.stringify(seen).includes('届け先1'), '他の車両の内容は返さない');
});

test('画面と保存内容が違えば承認しない', async () => {
  assert.equal((await approve(admin, [[2], [1]])).status, 409);
});

test('日報の実績だけの変更では、承認はそのまま', async () => {
  const r = await disp('PUT', 'state', { key: 'dispatch', version: ver, data: { ...rec([[1], [2]]), rep: { 1: { st: 0 } } } });
  ver = r.body.version;
  assert.equal((await list()).length, 1);
});

test('配車を変えると「案」に戻り、ドライバーの画面から消える', async () => {
  await save([[2], [1]]);
  assert.equal((await list()).length, 0);
  assert.deepEqual((await drv('GET', 'driver')).body.items, []);
  assert.ok((await admin('GET', 'audit')).body.items.some((x) => x.action === '承認が無効になりました'));
});

test('その日の受注が変わっても「案」に戻る', async () => {
  await approve(admin, [[2], [1]]);
  assert.equal((await list()).length, 1);
  await savePlan(500);
  assert.equal((await list()).length, 0);
});

test('管理者は承認を取り消せる', async () => {
  await approve(admin, [[2], [1]]);
  await admin('POST', 'approve', { action: 'revoke', day: DAY });
  assert.equal((await list()).length, 0);
});
