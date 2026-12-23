// テスト用サーバーに、動作確認用の利用者を作る:  node tests/seed.mjs 8790
const base = 'http://localhost:' + (process.argv[2] || 8790) + '/api/';
let cookie = '';
async function call(path, body) {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
  cookie = (res.headers.get('set-cookie') || cookie).split(';')[0];
  return res.status;
}
await call('login', { action: 'setup', passcode: 'test-passcode', login: 'admin1', name: '管理 太郎', password: 'admin-pass-123' });
await call('users', { login: 'haisha1', name: '配車 花子', role: 'dispatcher', password: 'haisha-pass-1' });
await call('users', { login: 'driver1', name: '運転 一郎', role: 'viewer', veh: 1, password: 'driver-pass-1' });
console.log('seeded');
