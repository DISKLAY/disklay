#!/usr/bin/env node
/* Дымовая проверка развёрнутых Edge Functions Medzo в проде.
 *   npm run smoke:functions                       — адрес из js/study-sync.js
 *   MEDZO_FUNCTIONS_URL=https://…/functions/v1 node scripts/smoke-functions.mjs
 *
 * Только безопасные запросы без побочных эффектов: CORS, чужой Origin,
 * битый JSON, запросы без сессии или с поддельной сессией, публичные
 * действия (config, challenge, histology-get). Ничего не пишет в базу,
 * не расходует лимиты входа (логин заведомо неверного формата отсекается
 * до лимитера) и не обращается к Telegram. Любой ответ 5xx — провал:
 * значит, функция не собралась, не видит секреты или падает в коде. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://disklay.github.io';
const FOREIGN = 'https://example.com';

/* По умолчанию — тот же адрес, что вызывает фронтенд (js/study-sync.js). */
function functionsUrl() {
  if (process.env.MEDZO_FUNCTIONS_URL) return process.env.MEDZO_FUNCTIONS_URL.replace(/\/$/, '');
  const client = fs.readFileSync(path.join(root, 'js/study-sync.js'), 'utf8');
  const match = /(https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1)\/medzo-study-sync/.exec(client);
  if (!match) throw new Error('js/study-sync.js: не найден адрес Edge Functions');
  return match[1];
}
const BASE = functionsUrl();
const FAKE_SESSION = 'Bearer eyJpZCI6IjEyMyIsImtpbmQiOiJzZXNzaW9uIiwiZXhwIjoxfQ.AAAA';

async function call(fn, { method = 'POST', origin = SITE, body, raw, auth, headers = {} } = {}) {
  const h = { ...headers };
  if (origin) h.Origin = origin;
  if (auth) h.Authorization = auth;
  if (method === 'OPTIONS') { h['Access-Control-Request-Method'] = 'POST'; h['Access-Control-Request-Headers'] = 'content-type'; }
  if (body !== undefined || raw !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/${fn}`, { method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch (_) {}
  return { status: res.status, headers: res.headers, json, text };
}

const checks = [];
const check = (name, fn, run, expect) => checks.push({ name: `${fn}: ${name}`, fn, run, expect });
const status = (code, extra) => r => r.status === code && (!extra || extra(r));
const cors = r => r.headers.get('access-control-allow-origin') === SITE;

const SITE_FUNCTIONS = ['medzo-study-sync', 'medzo-credentials', 'medzo-oral-sync', 'medzo-myology-sync', 'medzo-promo', 'medzo-feedback'];
for (const fn of SITE_FUNCTIONS) {
  check('preflight с сайта → 204 + CORS', fn, () => call(fn, { method: 'OPTIONS' }), status(204, cors));
  check('POST с чужого Origin → 403', fn, () => call(fn, { origin: FOREIGN, body: {} }), status(403));
  check('битый JSON → 400', fn, () => call(fn, { raw: '{"action":' }), status(400));
}

check('config → 200 и botId', 'medzo-study-sync', () => call('medzo-study-sync', { body: { action: 'config' } }), status(200, r => /^\d+$/.test(r.json?.botId || '')));
check('challenge → 200 и подписанный nonce', 'medzo-study-sync', () => call('medzo-study-sync', { body: { action: 'challenge' } }), status(200, r => /^[\w-]+\.[\w-]+$/.test(r.json?.nonce || '')));
check('histology-get → 200', 'medzo-study-sync', () => call('medzo-study-sync', { body: { action: 'histology-get' } }), status(200, r => r.json && typeof r.json.overrides === 'object'));
check('get без сессии → 401', 'medzo-study-sync', () => call('medzo-study-sync', { body: { action: 'get' } }), status(401));
check('account-delete с поддельной сессией → 401', 'medzo-study-sync', () => call('medzo-study-sync', { body: { action: 'account-delete' }, auth: FAKE_SESSION }), status(401));

check('login с логином неверного формата → 401', 'medzo-credentials', () => call('medzo-credentials', { body: { action: 'login', username: '!', password: 'x' } }), status(401, r => r.json?.error === 'invalid_credentials'));
check('get без сессии → 401', 'medzo-credentials', () => call('medzo-credentials', { body: { action: 'get' } }), status(401));
check('account-delete с поддельной сессией → 401', 'medzo-credentials', () => call('medzo-credentials', { body: { action: 'account-delete' }, auth: FAKE_SESSION }), status(401));

for (const fn of ['medzo-oral-sync', 'medzo-myology-sync']) {
  check('неизвестное действие → 400', fn, () => call(fn, { body: { action: 'nope' } }), status(400));
  check('get без сессии → 401', fn, () => call(fn, { body: { action: 'get' } }), status(401));
  check('get с поддельной сессией → 401', fn, () => call(fn, { body: { action: 'get' }, auth: FAKE_SESSION }), status(401));
}

// medzo-feedback: только запросы, которые отсекаются до записи в базу.
check('неизвестное действие → 400', 'medzo-feedback', () => call('medzo-feedback', { body: { action: 'nope' } }), status(400));
check('submit со слишком коротким текстом → 400 (в базу не пишет)', 'medzo-feedback', () => call('medzo-feedback', { body: { action: 'submit', kind: 'bug', message: 'x' } }), status(400, r => r.json?.error === 'invalid_feedback'));
check('submit с лишним полем контекста → 400', 'medzo-feedback', () => call('medzo-feedback', { body: { action: 'submit', kind: 'bug', message: 'Проверка', context: { evil: 1 } } }), status(400));
check('list без сессии → 401', 'medzo-feedback', () => call('medzo-feedback', { body: { action: 'list' } }), status(401));
check('resolve с поддельной сессией → 401', 'medzo-feedback', () => call('medzo-feedback', { body: { action: 'resolve', id: 1, status: 'done' }, auth: FAKE_SESSION }), status(401));

check('неверный промокод → 404', 'medzo-promo', () => call('medzo-promo', { body: { code: 'AAAAA-AAAAA-AAAAA-AAAAA' } }), status(404));

check('GET → 405', 'medzo-bot', () => call('medzo-bot', { method: 'GET', origin: null }), status(405));
check('webhook без секрета Telegram → 401', 'medzo-bot', () => call('medzo-bot', { origin: null, body: { update_id: 1 } }), status(401));

let failed = 0;
console.log(`Edge Functions: ${BASE}`);
for (const c of checks) {
  let r;
  try { r = await c.run(); } catch (e) { r = { status: 0, text: String(e && e.message) }; }
  const ok = r.status > 0 && r.status < 500 && c.expect(r);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}${ok ? '' : ` — получено ${r.status} ${String(r.text || '').slice(0, 160)}`}`);
}
console.log(failed ? `\nПровалено проверок: ${failed} из ${checks.length}` : `\nВсе ${checks.length} проверок прошли`);
process.exit(failed ? 1 : 0);
