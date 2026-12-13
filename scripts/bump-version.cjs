#!/usr/bin/env node
/* Единая метка версии фронтенда: VERSION в sw.js (имя кэша) и все ?v= в
 * index.html, sw.js, js/**, css/**. Менять только этим скриптом.
 *   npm run version:bump            -> ГГГГММДД-N (N растёт в пределах дня)
 *   npm run version:bump -- 20261203-hotfix
 *   node scripts/bump-version.cjs --check   -> код 1, если метки разошлись
 *   node scripts/bump-version.cjs --fresh   -> код 1, если файлы приложения
 *     изменились после последнего поднятия версии (npm run check:fresh)
 *   node scripts/bump-version.cjs --write-fingerprint -> записать отпечаток
 *     без смены версии
 * Отпечаток (.cache-fingerprint) — sha256 файлов PRECACHE и sw.js без строки
 * VERSION; метки ?v= заменяются заглушкой, поэтому само поднятие версии его
 * не меняет. version:bump пересчитывает его автоматически. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
const STAMP = /\?v=([A-Za-z0-9._-]+)/g;
const VERSION = /const VERSION = '([A-Za-z0-9._-]+)';/;

function files() {
  const out = ['index.html', 'sw.js'];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(js|css|html)$/.test(entry.name)) out.push(rel);
    }
  };
  walk('js');
  walk('css');
  return out;
}

function current() {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const match = sw.match(VERSION);
  if (!match) throw new Error('В sw.js нет строки const VERSION = \'…\';');
  return match[1];
}

function stamps() {
  const found = new Map();
  for (const file of files()) {
    for (const m of fs.readFileSync(path.join(root, file), 'utf8').matchAll(STAMP)) {
      if (!found.has(m[1])) found.set(m[1], new Set());
      found.get(m[1]).add(file);
    }
  }
  return found;
}

function next(previous, now = new Date()) {
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  const m = previous.match(/^(\d{8})-(?:[a-z]*)(\d+)$/i);
  const n = m && m[1] === day ? Number(m[2]) + 1 : 1;
  return `${day}-${n}`;
}

function check() {
  const version = current(), found = stamps();
  const problems = [];
  if (found.size !== 1) problems.push('разные метки ?v=: ' + [...found.keys()].join(', '));
  if (!found.has(version)) problems.push(`VERSION в sw.js (${version}) не совпадает с ?v=`);
  return problems;
}

const FINGERPRINT = '.cache-fingerprint';
const TEXT = /\.(?:js|css|html?|json|webmanifest|svg|txt)$/i;
const readRepo = (rel) => fs.readFileSync(path.join(root, rel));

/* Файлы предзагрузки из PRECACHE в sw.js (без меток ?v=), './' — это index.html. */
function precacheFiles(read = readRepo) {
  const block = String(read('sw.js')).match(/const PRECACHE = \[([\s\S]*?)\];/);
  if (!block) throw new Error('В sw.js нет списка PRECACHE');
  const list = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1].replace(/^\.\//, '').split('?')[0] || 'index.html');
  return [...new Set(list)].filter((rel) => rel !== 'sw.js').sort();
}

function fingerprint(read = readRepo) {
  const hash = crypto.createHash('sha256');
  const normalize = (text) => text.replace(STAMP, '?v=STAMP');
  for (const rel of precacheFiles(read)) {
    const data = read(rel);
    hash.update(rel + '\0').update(TEXT.test(rel) ? normalize(String(data)) : data).update('\0');
  }
  const sw = String(read('sw.js')).split('\n').filter((line) => !VERSION.test(line)).join('\n');
  hash.update('sw.js\0').update(normalize(sw));
  return hash.digest('hex');
}

function storedFingerprint() {
  const file = path.join(root, FINGERPRINT);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
}

function writeFingerprint() {
  const value = fingerprint();
  fs.writeFileSync(path.join(root, FINGERPRINT), value + '\n');
  return value;
}

/* true — версия кэша свежая: содержимое не менялось после последнего поднятия. */
function fresh(stored = storedFingerprint(), read = readRepo) {
  return stored === fingerprint(read);
}

function bump(target) {
  const previous = current();
  const version = target || next(previous);
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(version)) throw new Error('Недопустимая метка: ' + version);
  if (version === previous) throw new Error('Метка не изменилась: ' + version);
  const changed = [];
  for (const file of files()) {
    const full = path.join(root, file), before = fs.readFileSync(full, 'utf8');
    let after = before.replace(STAMP, '?v=' + version);
    if (file === 'sw.js') after = after.replace(VERSION, `const VERSION = '${version}';`);
    if (after !== before) { fs.writeFileSync(full, after); changed.push(file); }
  }
  writeFingerprint();
  return { previous, version, changed };
}

module.exports = { files, current, stamps, next, check, bump, precacheFiles, fingerprint, storedFingerprint, writeFingerprint, fresh, FINGERPRINT };

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args[0] === '--check') {
      const problems = check();
      if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
      console.log('Версия фронтенда согласована: ' + current());
    } else if (args[0] === '--fresh') {
      if (!fresh()) {
        console.error('Файлы приложения изменились после последнего поднятия версии кэша: запустите npm run version:bump');
        process.exit(1);
      }
      console.log('Версия кэша свежая: ' + current());
    } else if (args[0] === '--write-fingerprint') {
      console.log('Отпечаток записан в ' + FINGERPRINT + ': ' + writeFingerprint());
    } else {
      const { previous, version, changed } = bump(args[0]);
      console.log(`${previous} → ${version}; файлов изменено: ${changed.length}`);
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
