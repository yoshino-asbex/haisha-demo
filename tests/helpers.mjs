import { createServer } from './server.mjs';

export async function start() {
  const server = createServer();
  await new Promise((r) => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port;
  function client() {
    let cookie = '';
    return async function call(method, path, body) {
      const res = await fetch(base + '/api/' + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, body: await res.json().catch(() => null) };
    };
  }
  return { server, client };
}

export async function setupAdmin(client) {
  const admin = client();
  await admin('POST', 'login', { action: 'setup', passcode: 'test-passcode', login: 'admin1', name: '管理 太郎', password: 'admin-pass-123' });
  return admin;
}
