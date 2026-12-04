#!/usr/bin/env node
/* node --check для всего JS в репозитории (кроме node_modules).
   Edge Functions проверяются и как ES-модули — так их загружает Deno. */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.js', '*.cjs', '*.mjs'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(Boolean).filter((f) => !f.startsWith('node_modules/') && fs.existsSync(path.join(root, f)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'medzo-syntax-'));
let failed = 0;
function check(file, label = file) {
  try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); }
  catch (error) { failed++; console.error(`✗ ${label}\n${String(error.stderr).trim()}\n`); }
}
for (const file of files) {
  check(path.join(root, file), file);
  if (/^supabase\/functions\/[^/]+\/(index|bundle)\.js$/.test(file)) {
    const copy = path.join(tmp, file.replace(/\//g, '_') + '.mjs');
    fs.copyFileSync(path.join(root, file), copy);
    check(copy, file + ' (как ES-модуль)');
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `Ошибок синтаксиса: ${failed}` : `Синтаксис в порядке: ${files.length} файлов`);
process.exit(failed ? 1 : 0);
