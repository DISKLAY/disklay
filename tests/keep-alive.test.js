/* Защита от паузы бесплатного проекта Supabase: каждые 4 часа запрос,
   который доходит до базы (scripts/keep-alive.mjs, .github/workflows/keep-alive.yml). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const load = () => import(path.join(root, 'scripts', 'keep-alive.mjs'));

test('адрес и ключ берутся из js/study-sync.js — те же, что у сайта', async () => {
  const { config } = await load();
  const { url, key } = config();
  assert.match(url, /^https:\/\/[a-z0-9]+\.supabase\.co\/rest\/v1\/rpc\/$/);
  assert.match(key, /^sb_publishable_/);
  assert.throws(() => config('const x=1;'));
});

test('пробный токен проходит проверки формата medzo_session_user и доходит до поиска сессии', async () => {
  const { probeToken } = await load();
  const now = Date.now();
  const token = probeToken(now);
  // Те же условия, что в supabase/migrations/20261215100000_medzo_direct_sync.sql.
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.ok(token.length <= 4096);
  const data = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
  assert.equal(data.kind, 'session');
  assert.equal(typeof data.exp, 'number');
  assert.ok(data.exp > now / 1000);
  assert.match(data.id, /^([1-9][0-9]{0,19}|p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
  assert.match(data.sid, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(probeToken(now), token, 'sid каждый раз случайный');
});

test('ответы: база ответила, проект на паузе, что-то другое', async () => {
  const { classify } = await load();
  assert.equal(classify(200, { error: 'auth' }), 'ok');
  assert.equal(classify(540, null), 'paused');
  assert.equal(classify(200, { revision: 1 }), 'unexpected');
  assert.equal(classify(401, { message: 'Invalid API key' }), 'unexpected');
});

test('расписание: несколько раз в день и ручной запуск, только чтение репозитория', () => {
  const yml = fs.readFileSync(path.join(root, '.github', 'workflows', 'keep-alive.yml'), 'utf8');
  assert.match(yml, /schedule:\s*\n\s*- cron: '23 \*\/4 \* \* \*'/, 'каждые 4 часа: Supabase просит несколько запросов в день');
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /contents: read/);
  assert.match(yml, /node scripts\/keep-alive\.mjs/);
});
