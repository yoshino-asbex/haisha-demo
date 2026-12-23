// 手元で画面と /api をまとめて動かすテスト用サーバー（データはメモリ上。終了すると消える）。
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5);
      if (!/^[a-z]+$/.test(name)) { res.statusCode = 404; return res.end(); }
      let body = '';
      for await (const c of req) body += c;
      req.body = body || undefined;
      req.query = Object.fromEntries(url.searchParams);
      try { return await (await import('../api/' + name + '.js')).default(req, res); }
      catch (e) { console.error(e); res.statusCode = e.code === 'ERR_MODULE_NOT_FOUND' ? 404 : 500; return res.end(); }
    }
    const file = path.join(ROOT, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
    try {
      const data = await readFile(file);
      res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(data);
    } catch { res.statusCode = 404; res.end(); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 8790);
  createServer().listen(port, () => console.log('test server http://localhost:' + port));
}
