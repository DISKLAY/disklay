/* Локальный сервер (npm run serve): скрытые файлы и node_modules не отдаются
   ни в корне, ни глубже, ни через кодирование, «..» или другой регистр. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer, hidden } = require('../scripts/serve.cjs');

function get(port, rawPath) {
  return new Promise((resolve, reject) => {
    // http.request не нормализует путь — «..» и %2E доходят до сервера как есть.
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end();
  });
}

test('скрытые пути: .git, .env, .github и node_modules — 404; приложение — 200', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    for (const p of ['/.git/HEAD', '/.git/config', '/.env.example', '/.gitignore', '/.github/workflows/ci.yml', '/.cache-fingerprint',
      '/%2Egit/HEAD', '/%2egit/config', '/.GIT/HEAD', '/js/../.git/HEAD', '/js/%2E%2E/.git/HEAD', '/js/.env', '/supabase/.env',
      '/node_modules/jsdom/package.json', '/NODE_MODULES/jsdom/package.json', '/js/../node_modules/jsdom/package.json']) {
      const status = await get(port, p);
      assert.ok(status === 404 || status === 403, p + ' → ' + status);
    }
    for (const p of ['/', '/index.html', '/sw.js', '/js/app.js', '/css/styles.css']) assert.equal(await get(port, p), 200, p);
    assert.equal(await get(port, '/../../etc/passwd'), 404, 'за пределы проекта не выходим');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('hidden(): компонент пути с точкой в начале или node_modules на любой глубине', () => {
  for (const p of ['.git', '.git/HEAD', 'a/.env', 'a\\.env', 'a/b/.hidden/c', 'node_modules/x', 'a/Node_Modules/x']) assert.equal(hidden(p), true, p);
  for (const p of ['index.html', 'js/app.js', 'assets/a.b.png', 'docs/README.md', 'a/b.git']) assert.equal(hidden(p), false, p);
});
