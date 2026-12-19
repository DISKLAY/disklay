#!/usr/bin/env node
/* Не даёт Supabase поставить бесплатный проект на паузу за неделю без активности
 * (каникулы, время после коллоквиумов). Каждые 4 часа (.github/workflows/keep-alive.yml)
 * делает один запрос, который доходит до базы: medzo_sync_get через REST API с
 * публичным ключом из js/study-sync.js и заведомо чужой сессией. Функция ищет
 * сессию в medzo_study_sessions, ничего не находит и отвечает {error:'auth'} —
 * это и есть «пользовательский запрос к базе». Ничего не пишет.
 *   npm run keep-alive
 * Провал (красный запуск в GitHub): проект уже на паузе (HTTP 540) или база
 * отвечает не так, как ожидается. Разбудить проект можно только в панели
 * Supabase: Resume project. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Адрес REST API и публичный ключ — те же, что у сайта. */
export function config(source = fs.readFileSync(path.join(root, 'js/study-sync.js'), 'utf8')) {
  const url = /const restEndpoint='(https:\/\/[a-z0-9]+\.supabase\.co\/rest\/v1\/rpc\/)'/.exec(source);
  const key = /const PUBLIC_KEY='(sb_publishable_[A-Za-z0-9_-]+)'/.exec(source);
  if (!url || !key) throw new Error('js/study-sync.js: не найден restEndpoint или PUBLIC_KEY');
  return { url: url[1], key: key[1] };
}

/* Токен правильного вида, но со случайным sid: проходит все проверки формата
   в medzo_session_user и доходит до поиска в таблице сессий, где его нет. */
export function probeToken(now = Date.now()) {
  const payload = { kind: 'session', id: '1', exp: Math.floor(now / 1000) + 3600, sid: crypto.randomBytes(32).toString('base64url') };
  return Buffer.from(JSON.stringify(payload)).toString('base64url') + '.' + crypto.randomBytes(32).toString('base64url');
}

/** Что значит ответ: ok — база ответила, paused — проект на паузе. */
export function classify(status, json) {
  if (status === 540) return 'paused';
  if (status === 200 && json && json.error === 'auth') return 'ok';
  return 'unexpected';
}

async function main() {
  const { url, key } = config();
  const res = await fetch(url + 'medzo_sync_get', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify({ p_token: probeToken(), p_kind: 'study', p_known: null }),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (_) { /* не JSON */ }
  const result = classify(res.status, json);
  if (result === 'ok') { console.log('База ответила — активность засчитана.'); return; }
  if (result === 'paused') console.error('Проект Supabase на паузе (HTTP 540). Откройте панель Supabase → Resume project.');
  else console.error(`Неожиданный ответ: HTTP ${res.status} ${text.slice(0, 200)}`);
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error('Запрос не прошёл:', e.message); process.exitCode = 1; });
}
