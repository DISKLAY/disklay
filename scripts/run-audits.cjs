#!/usr/bin/env node
/* Браузерные аудиты scripts/audit-*.cjs одним запуском:
 *   npm run audit                      — все аудиты
 *   npm run audit -- profile leaderboard   — только с этими словами в имени
 *   npm run audit -- --all             — включая scripts/audits-known-broken.txt
 * Поднимает scripts/serve.cjs на свободном порту и передаёт AUDIT_BASE_URL.
 * Лимит на один аудит — 6 минут (AUDIT_TIMEOUT_MS): mobile-layout обходит
 * 12 ширин × 15 экранов и идёт около 4 минут.
 * Нужен Chromium: CHROMIUM_PATH=/путь/к/chrome или `npx playwright install chromium`
 * (тогда playwright-core найдёт его сам). */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('./serve.cjs');

const args = process.argv.slice(2), all = args.includes('--all');
const filters = args.filter((a) => a !== '--all');
const broken = new Set(fs.readFileSync(path.join(__dirname, 'audits-known-broken.txt'), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));
const matching = fs.readdirSync(__dirname)
  .filter((f) => /^audit-.*\.cjs$/.test(f) && f !== 'audit-browser.cjs')
  .filter((f) => !filters.length || filters.some((w) => f.includes(w)))
  .sort();
const skipped = all || filters.length ? [] : matching.filter((f) => broken.has(f));
const audits = matching.filter((f) => !skipped.includes(f));

function run(file, env) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(__dirname, file)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), Number(process.env.AUDIT_TIMEOUT_MS || 360000));
    child.on('close', (code) => { clearTimeout(timer); resolve({ file, code, output, ms: Date.now() - started }); });
  });
}

(async () => {
  if (!audits.length) { console.error('Аудиты не найдены'); process.exit(2); }
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const env = { ...process.env, AUDIT_BASE_URL: process.env.AUDIT_BASE_URL || base };
  const failed = [];
  for (const file of audits) {
    const result = await run(file, env);
    console.log(`${result.code === 0 ? 'ok  ' : 'FAIL'} ${file} (${(result.ms / 1000).toFixed(1)} с)`);
    if (result.code !== 0) {
      failed.push(file);
      const tail = result.output.trim().split('\n').slice(-15);
      console.log(tail.map((l) => '     ' + l).join('\n'));
      // В GitHub Actions — аннотация: причину видно на странице PR без скачивания лога.
      if (process.env.GITHUB_ACTIONS) {
        const text = tail.join('\n').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
        console.log(`::error file=scripts/${file},title=${file} (код ${result.code})::${text}`);
      }
    }
  }
  server.close();
  if (skipped.length) console.log(`Пропущено как известные поломки: ${skipped.length} (scripts/audits-known-broken.txt, --all — запустить)`);
  console.log(failed.length ? `\nНе прошли ${failed.length} из ${audits.length}: ${failed.join(', ')}` : `\nВсе ${audits.length} аудитов прошли`);
  process.exit(failed.length ? 1 : 0);
})();
