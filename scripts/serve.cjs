#!/usr/bin/env node
/* Статический сервер без зависимостей: npm run serve (порт 8001, PORT=… меняет).
   Тот же порт по умолчанию используют браузерные аудиты (AUDIT_BASE_URL). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

/* Не отдаём скрытое: любой компонент пути с точкой в начале (.git, .env, .github…)
   и node_modules — в корне и на любой глубине, без учёта регистра (macOS, Windows). */
function hidden(relative) {
  return relative.split(/[\\/]+/).some((part) => part.startsWith('.') || part.toLowerCase() === 'node_modules');
}

function createServer() {
  return http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (_) { res.writeHead(400).end(); return; }
    let file = path.normalize(path.join(root, pathname));
    if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403).end(); return; }
    if (hidden(path.relative(root, file))) { res.writeHead(404).end(); return; }
    fs.stat(file, (error, stat) => {
      if (!error && stat.isDirectory()) { file = path.join(file, 'index.html'); }
      fs.stat(file, (err, info) => {
        if (err || !info.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found'); return; }
        res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': info.size, 'cache-control': 'no-cache' });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(file).pipe(res);
      });
    });
  });
}

module.exports = { createServer, hidden };

if (require.main === module) {
  const port = Number(process.env.PORT || 8001), host = process.env.HOST || '127.0.0.1';
  createServer().listen(port, host, () => console.log(`Medzo: http://${host}:${port}/`));
}
