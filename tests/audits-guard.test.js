/* Браузерные аудиты не запускаются в npm test (нужен Chromium), поэтому
   здесь — быстрые проверки самых частых причин их поломок. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'scripts');
const audits = fs.readdirSync(dir).filter((f) => /^audit-.*\.cjs$/.test(f) && f !== 'audit-browser.cjs');

test('аудиты открывают разделы гистологии через openHistologySection', () => {
  // Верхней ленты разделов гистологии нет: путь к разделу зависит от ширины
  // (нижняя панель на телефоне, боковая панель на ПК), это знает только хелпер.
  for (const file of audits) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const direct = src.split('\n').filter((l) => /data-histo=\\?["']section\\?["']/.test(l) && /\.click\(/.test(l));
    // Исключение: клик только на телефоне (ветка width<=700).
    const unsafe = direct.filter((l) => !/width\s*<=\s*700/.test(l));
    assert.deepEqual(unsafe, [], `${file}: используйте openHistologySection(page, раздел)`);
  }
  const helper = fs.readFileSync(path.join(dir, 'audit-browser.cjs'), 'utf8');
  assert.match(helper, /\[data-mobile-nav="\$\{section\}"\]:visible, \[data-histo-sidebar="\$\{section\}"\]:visible/);
  assert.match(helper, /#courseToggle/, '«Ошибки» и «Статистика» на телефоне — через раскрытую боковую панель');
  for (const file of audits.concat('audit-browser.cjs')) assert.doesNotMatch(fs.readFileSync(path.join(dir, file), 'utf8'), /histo-nav/, file + ': ленты .histo-nav больше нет');
});

test('run-audits показывает причину падения, а не только журнал повторов Playwright', () => {
  const src = fs.readFileSync(path.join(dir, 'run-audits.cjs'), 'utf8');
  const summarize = new Function(src.match(/function summarize\(output\) \{[\s\S]*?\n\}\n/)[0] + 'return summarize;')();
  const out = [
    'Проверена ширина 195px',
    'locator.click: Timeout 30000ms exceeded.',
    'Call log:',
    "  - waiting for locator('[data-histo=\"section\"]')",
    '    at /repo/scripts/audit-mobile-layout.cjs:147:77 {',
    '  log: [',
    ...Array.from({ length: 20 }, () => "    '    - retrying click action',"),
    '  ],',
    "  name: 'TimeoutError'",
    '}',
  ].join('\n');
  const lines = summarize(out);
  assert.equal(lines[0], 'locator.click: Timeout 30000ms exceeded.');
  assert.ok(lines.some((l) => l.includes("waiting for locator('[data-histo")));
  assert.ok(lines.some((l) => l.includes('audit-mobile-layout.cjs:147')));
  assert.match(src, /GITHUB_STEP_SUMMARY/);
  assert.match(src, /::error file=scripts\/\$\{file\}/);
});
