#!/usr/bin/env node
/* Сборка Edge Functions Medzo.
 *   node scripts/build-functions.cjs          — обновить файлы
 *   node scripts/build-functions.cjs --check  — только проверить (для CI)
 *
 * 1. Встраивает supabase/functions/_shared/medzo-common.js в index.js
 *    каждой функции между маркерами `// <medzo-shared>` и `// </medzo-shared>`.
 * 2. Собирает supabase/functions/medzo-credentials/bundle.js — единый файл
 *    для развёртывания функции medzo-credentials (см. docs/DEPLOY.md).
 * Функции разворачиваются одним файлом, поэтому общий код дублируется
 * в сборке, но редактируется только в _shared. */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const functionsDir = path.join(root, 'supabase/functions');
const sharedPath = path.join(functionsDir, '_shared/medzo-common.js');
const START = '// <medzo-shared>';
const END = '// </medzo-shared>';
const NOTE = '// Сгенерировано из supabase/functions/_shared/medzo-common.js (npm run build:functions). Не редактировать здесь.';

function read(file) { return fs.readFileSync(file, 'utf8'); }

function embedShared(source, shared, file) {
  const start = source.indexOf(START);
  const end = source.indexOf(END);
  if (start < 0 || end < start) throw new Error(`${file}: нет маркеров ${START} … ${END}`);
  return source.slice(0, start) + START + '\n' + NOTE + '\n' + shared.trimEnd() + '\n' + source.slice(end);
}

const CREDENTIAL_MODULES = ['core.js', 'database.js', 'gotrue.js', 'session.js', 'handler.js', 'index.js'];
const SYNC_SPLIT = 'function createHandler(env,fetchFn=fetch)';

function buildCredentials(syncSource) {
  const dir = path.join(functionsDir, 'medzo-credentials');
  const prefix = syncSource.split(SYNC_SPLIT)[0];
  if (prefix === syncSource) throw new Error('medzo-study-sync/index.js: не найдена точка разделения ' + SYNC_SPLIT);
  const modules = CREDENTIAL_MODULES.map((name) => read(path.join(dir, name))).join('\n');
  return '/* Сгенерировано scripts/build-functions.cjs из medzo-study-sync/index.js и medzo-credentials/*.js.\n' +
    ' * Не редактировать вручную: npm run build:functions. Развёртывается как функция medzo-credentials. */\n' +
    prefix + '\n' + modules +
    '\nDeno.serve(MedzoPasswordEndpoint.create({Core:MedzoCredentialsCore,Database:MedzoCredentialsDatabase,GoTrue:MedzoGoTrue,PasswordSession:MedzoPasswordSession,CredentialHandler:MedzoCredentialsHandler,Sync:MedzoSyncApi},Deno.env));\n';
}

function plan() {
  const shared = read(sharedPath);
  const outputs = new Map();
  for (const name of fs.readdirSync(functionsDir).sort()) {
    if (name.startsWith('_')) continue;
    const file = path.join(functionsDir, name, 'index.js');
    if (!fs.existsSync(file)) continue;
    const source = read(file);
    if (!source.includes(START)) continue;
    outputs.set(file, embedShared(source, shared, path.relative(root, file)));
  }
  const syncFile = path.join(functionsDir, 'medzo-study-sync/index.js');
  outputs.set(path.join(functionsDir, 'medzo-credentials/bundle.js'), buildCredentials(outputs.get(syncFile) || read(syncFile)));
  return outputs;
}

function main() {
  const check = process.argv.includes('--check');
  const stale = [];
  for (const [file, content] of plan()) {
    const current = fs.existsSync(file) ? read(file) : null;
    if (current === content) continue;
    stale.push(path.relative(root, file));
    if (!check) fs.writeFileSync(file, content);
  }
  if (check && stale.length) {
    console.error('Устарели сгенерированные файлы функций:\n  ' + stale.join('\n  ') + '\nЗапустите: npm run build:functions');
    process.exit(1);
  }
  console.log(stale.length ? (check ? '' : 'Обновлено: ' + stale.join(', ')) : 'Сборка функций актуальна.');
}

if (require.main === module) main();
module.exports = { plan, embedShared, buildCredentials, START, END };
