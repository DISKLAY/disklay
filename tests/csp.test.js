/* Content-Security-Policy в index.html и безопасные ссылки в отзывах. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function policy() {
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(meta, 'в index.html нет CSP');
  return Object.fromEntries(meta[1].split(';').map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
}

test('CSP запрещает инлайн-скрипты, eval, плагины и чужие base/form', () => {
  const csp = policy();
  assert.deepEqual(csp['default-src'], ["'self'"]);
  for (const bad of ["'unsafe-inline'", "'unsafe-eval'", '*', 'data:', 'http:', 'https:']) assert.ok(!csp['script-src'].includes(bad), 'script-src: ' + bad);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'self'"]);
  assert.ok(csp['connect-src'].every((src) => src === "'self'" || /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(src)));
});

test('в index.html нет инлайн-скриптов и обработчиков on*=, все внешние скрипты разрешены CSP', () => {
  const csp = policy();
  for (const tag of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = tag[1].match(/src="([^"]+)"/);
    assert.ok(src, 'инлайн-скрипт нарушит CSP: ' + tag[2].trim().slice(0, 60));
    if (/^https?:/.test(src[1])) assert.ok(csp['script-src'].includes(new URL(src[1]).origin), src[1]);
  }
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  // Динамически подгружаемые скрипты Telegram тоже должны быть разрешены.
  const sync = fs.readFileSync(path.join(root, 'js/study-sync.js'), 'utf8');
  for (const m of sync.matchAll(/loadScript\('([^']+)'\)/g)) assert.ok(csp['script-src'].includes(new URL(m[1]).origin), m[1]);
  for (const m of sync.matchAll(/'(https:\/\/[^'/]+)\/functions\/v1\//g)) assert.ok(csp['connect-src'].includes(m[1]), m[1]);
});

test('в клиентском коде нет eval/new Function и инлайн-обработчиков в шаблонах', () => {
  for (const name of fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(root, 'js', name), 'utf8');
    assert.doesNotMatch(src, /\beval\(|new Function\(/, name);
    assert.doesNotMatch(src, /<[a-z][^>]*\son(click|load|error|input|change|submit)=/i, name);
  }
});

test('ссылки отзывов: только http(s), javascript: и data: отбрасываются', () => {
  const importer = require('../scripts/import_teacher_reviews.cjs');
  assert.equal(importer.httpsUrl('https://vk.com/x'), 'https://vk.com/x');
  for (const bad of ['javascript:alert(1)', 'data:text/html,<b>', 'http://example.com', 'JaVaScRiPt:alert(1)']) assert.throws(() => importer.httpsUrl(bad));
  for (const source of importer.output.sources) assert.match(source.url, /^https:\/\//);

  const view = fs.readFileSync(path.join(root, 'js/views-teacher-reviews.js'), 'utf8');
  assert.doesNotMatch(view, /href="' \+ esc\((review|s)\.url\)/, 'href без проверки схемы');
  const body = view.slice(view.indexOf('function safeUrl'), view.indexOf('const plural'));
  const safeUrl = new Function('URL', body + '; return safeUrl;')(URL);
  assert.equal(safeUrl('https://docs.google.com/a?b=1'), 'https://docs.google.com/a?b=1');
  for (const bad of ['javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', '/relative', null, 'x'.repeat(3000)]) assert.equal(safeUrl(bad), '', String(bad).slice(0, 30));
});
