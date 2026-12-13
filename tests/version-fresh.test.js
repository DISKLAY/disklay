/* Отпечаток содержимого для проверки «версия кэша свежая» (npm run check:fresh):
   поднятие версии отпечаток не меняет, изменение файлов приложения меняет.
   Проверка сравнивается с деревом только в памяти: PR без поднятия версии
   (так работают PR от Арены) эти тесты не роняют. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bump = require('../scripts/bump-version.cjs');

const root = path.join(__dirname, '..');
const repo = (rel) => fs.readFileSync(path.join(root, rel));
/* Чтение файлов с подменой: { 'js/game.js': text => newText }. */
const patched = (changes) => (rel) => (changes[rel] ? Buffer.from(changes[rel](String(repo(rel)))) : repo(rel));
const version = bump.current();
/* Все файлы, где стоят метки: как после npm run version:bump. */
const bumped = (next) => {
  const changes = {};
  for (const rel of [...bump.files(), ...bump.precacheFiles().filter((f) => /\.(?:js|css|html|json|webmanifest|svg)$/.test(f))]) {
    changes[rel] = (text) => {
      let out = text.split('?v=' + version).join('?v=' + next);
      if (rel === 'sw.js') out = out.replace(`const VERSION = '${version}';`, `const VERSION = '${next}';`);
      return out;
    };
  }
  return patched(changes);
};

test('отпечаток: sha256, детерминирован, охватывает PRECACHE', () => {
  const value = bump.fingerprint();
  assert.match(value, /^[0-9a-f]{64}$/);
  assert.equal(bump.fingerprint(), value);
  const list = bump.precacheFiles();
  assert.deepEqual(list, [...list].sort(), 'файлы в отсортированном порядке');
  for (const rel of ['index.html', 'css/styles.css', 'js/game.js']) assert.ok(list.includes(rel), rel);
  assert.ok(!list.some((rel) => rel.includes('?')), 'без меток ?v=');
});

test('поднятие версии отпечаток не меняет: метки ?v= и VERSION нормализуются', () => {
  const next = bump.next(version);
  assert.notEqual(next, version);
  const read = bumped(next);
  assert.match(String(read('sw.js')), new RegExp(`const VERSION = '${next}';`));
  assert.match(String(read('index.html')), new RegExp('\\?v=' + next));
  assert.equal(bump.fingerprint(read), bump.fingerprint());
});

test('изменение js, css, index.html или sw.js меняет отпечаток', () => {
  const base = bump.fingerprint();
  for (const rel of ['js/game.js', 'css/styles.css', 'index.html', 'sw.js', 'js/garland.js']) {
    assert.notEqual(bump.fingerprint(patched({ [rel]: (text) => text + '\n/* правка */' })), base, rel);
  }
  assert.notEqual(bump.fingerprint(patched({ 'assets/favicon.svg': (text) => text.replace('<svg', '<svg data-x="1"') })), base, 'картинки из PRECACHE тоже учитываются');
});

test('проверка свежести: проходит на неизменённом дереве и падает после правки без поднятия версии', () => {
  const stored = bump.fingerprint();
  assert.equal(bump.fresh(stored), true, 'чистое дерево');
  assert.equal(bump.fresh(stored, bumped(bump.next(version))), true, 'после поднятия версии');
  assert.equal(bump.fresh(stored, patched({ 'js/game.js': (text) => text + ';' })), false, 'правка js без поднятия версии');
  assert.equal(bump.fresh(''), false, 'нет записанного отпечатка');
});

test('отпечаток записан в корне, проверка подключена в package.json и только к push в main и ручному запуску CI', () => {
  assert.match(fs.readFileSync(path.join(root, bump.FINGERPRINT), 'utf8'), /^[0-9a-f]{64}\n$/);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['check:fresh'], 'node scripts/bump-version.cjs --fresh');
  const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  const step = ci.match(/- name: Версия кэша свежая[^\n]*\n\s+if: ([^\n]+)\n\s+run: npm run check:fresh/);
  assert.ok(step, 'шаг check:fresh в CI');
  assert.equal(step[1], "github.event_name == 'push' || github.event_name == 'workflow_dispatch'");
  assert.doesNotMatch(step[1], /pull_request/);
  const source = fs.readFileSync(path.join(root, 'scripts/bump-version.cjs'), 'utf8');
  assert.match(source, /Файлы приложения изменились после последнего поднятия версии кэша: запустите npm run version:bump/);
  assert.match(source, /writeFingerprint\(\);\n  return \{ previous, version, changed \}/, 'version:bump пересчитывает отпечаток');
});

test('workflow «Версия кэша»: открывает PR только если проверка упала и открытого PR ещё нет', () => {
  const wf = fs.readFileSync(path.join(root, '.github/workflows/bump-version.yml'), 'utf8');
  assert.match(wf, /on:\n  push:\n    branches: \[main\]\n  workflow_dispatch:/);
  assert.match(wf, /contents: write\n  pull-requests: write/);
  assert.deepEqual([...wf.matchAll(/uses: ([^\s@]+)/g)].map((m) => m[1]).filter((name) => !name.startsWith('actions/')), [], 'только официальные actions/*');
  assert.match(wf, /node-version: '22'/);
  assert.match(wf, /npm ci/);
  assert.match(wf, /npm run check:fresh/);
  assert.match(wf, /npm run version:bump/);
  assert.match(wf, /automation\/version-bump-/);
  assert.match(wf, /git commit -m "Версия кэша"/);
  assert.match(wf, /gh pr create[^\n]*--base main/);
  assert.match(wf, /Автоматическое поднятие версии кэша, смержите после проверки/);
  assert.match(wf, /gh pr list[^\n]*--state open/, 'не плодит PR');
  assert.doesNotMatch(wf, /gh pr merge/, 'PR не мержится автоматически');
});
