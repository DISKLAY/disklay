/* «Новый год»: чип «До Нового года N дней» / поздравление в главном блоке
   (js/views-study.js) и праздничный экран вопроса — сугроб на карточке и
   «леденцовая» полоса прогресса (css/styles.css). Дата берётся из Date.now()
   через одну функцию, поэтому тест подставляет любой день. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootApp } = require('./helpers/app-dom.cjs');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'styles.css'), 'utf8');
const shared = (appearance) => ({ 'anatomy-colloquium-rewards-shared-v1': { appearance, appearances: { [appearance]: true }, achievements: {} } });
/* Местная дата устройства: (год, месяц 1–12, день, час). */
const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0, 0);

test('daysToNewYear: целые дни до 1 января по местной дате и формы слова «день»', async () => {
  const app = await bootApp();
  try {
    const { daysToNewYear, daysWord } = app.window.AT.views.newYear;
    assert.equal(daysToNewYear(local(2026, 12, 31, 0)), 1, '31 декабря в полночь');
    assert.equal(daysToNewYear(local(2026, 12, 31, 23)), 1, '31 декабря поздно вечером — всё ещё 1');
    assert.equal(daysToNewYear(local(2027, 1, 1, 0)), 0, '1 января');
    assert.equal(daysToNewYear(local(2027, 1, 1, 23)), 0);
    assert.equal(daysToNewYear(local(2026, 12, 30)), 2);
    assert.equal(daysToNewYear(local(2026, 12, 1)), 31);
    assert.equal(daysToNewYear(local(2026, 12, 13)), 19);
    assert.equal(daysToNewYear(local(2026, 12, 10)), 22);
    assert.equal(daysToNewYear(local(2026, 3, 29, 1)), 278, 'перевод часов не сбивает счёт');
    const forms = { 1: '1 день', 2: '2 дня', 3: '3 дня', 4: '4 дня', 5: '5 дней', 10: '10 дней', 11: '11 дней', 12: '12 дней', 13: '13 дней', 14: '14 дней', 15: '15 дней', 20: '20 дней', 21: '21 день', 22: '22 дня', 24: '24 дня', 25: '25 дней', 30: '30 дней', 31: '31 день', 111: '111 дней', 112: '112 дней', 122: '122 дня' };
    for (const [n, word] of Object.entries(forms)) assert.equal(daysWord(Number(n)), word);
  } finally { app.close(); }
});

test('текст чипа по датам: отсчёт в декабре, поздравления в праздники, в остальное время ничего', async () => {
  const app = await bootApp();
  try {
    const { chipText } = app.window.AT.views.newYear;
    const cases = [
      [local(2026, 11, 30), ''],
      [local(2026, 12, 1), 'До Нового года 31 день'],
      [local(2026, 12, 10), 'До Нового года 22 дня'],
      [local(2026, 12, 11), 'До Нового года 21 день'],
      [local(2026, 12, 18), 'До Нового года 14 дней'],
      [local(2026, 12, 20), 'До Нового года 12 дней'],
      [local(2026, 12, 30), 'До Нового года 2 дня'],
      [local(2026, 12, 31), 'Сегодня новогодняя ночь! Хороших праздников'],
      [local(2027, 1, 1), 'С Новым годом!'],
      [local(2027, 1, 2), 'С Новым годом! Отдыхайте и набирайтесь сил'],
      [local(2027, 1, 5), 'С Новым годом! Отдыхайте и набирайтесь сил'],
      [local(2027, 1, 6), 'С Рождеством!'],
      [local(2027, 1, 7), 'С Рождеством!'],
      [local(2027, 1, 8), ''],
      [local(2027, 6, 15), '']
    ];
    for (const [date, text] of cases) assert.equal(chipText(date), text, date.toDateString());
  } finally { app.close(); }
});

test('чип на главной: только в «Новом году», по дате из Date.now(); заголовок и кнопки на месте', async () => {
  const app = await bootApp({ storage: shared('newyear') });
  try {
    const { window } = app;
    const at = (date) => { window.Date.now = () => date.getTime(); window.AT.rerender(); };
    const chip = () => app.$('.hero .hero__newyear');
    at(local(2026, 12, 13));
    assert.equal(chip().textContent, 'До Нового года 19 дней');
    assert.equal(chip().parentElement.className, 'hero__eyebrow-row', 'в одной строке с eyebrow');
    assert.ok(chip().previousElementSibling.classList.contains('eyebrow'));
    assert.ok(app.$('.hero h1') && app.$('.hero__actions .btn--primary'), 'заголовок и кнопки на месте');
    at(local(2026, 12, 31)); assert.equal(chip().textContent, 'Сегодня новогодняя ночь! Хороших праздников');
    at(local(2027, 1, 1)); assert.equal(chip().textContent, 'С Новым годом!');
    at(local(2027, 1, 3)); assert.equal(chip().textContent, 'С Новым годом! Отдыхайте и набирайтесь сил');
    at(local(2027, 1, 7)); assert.equal(chip().textContent, 'С Рождеством!');
    for (const date of [local(2027, 1, 8), local(2027, 5, 20), local(2026, 11, 30)]) {
      at(date);
      assert.equal(chip(), null, date.toDateString() + ': чипа нет');
      assert.equal(app.$('.hero__eyebrow-row'), null, 'разметка главного блока прежняя');
      assert.ok(app.$('.hero__body > .eyebrow'));
    }
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
  for (const appearance of ['default', 'winter', 'autumn']) {
    const other = await bootApp({ storage: shared(appearance) });
    try {
      other.window.Date.now = () => local(2026, 12, 20).getTime();
      other.window.AT.rerender();
      assert.equal(other.$('.hero__newyear'), null, appearance + ': чипа нет и в декабре');
      assert.ok(other.$('.hero__body > .eyebrow'));
    } finally { other.close(); }
  }
});

test('чип: маленький, золотой на зелёном, не ловит клики; не поместился — уходит на скрытую строку', () => {
  const rule = (selector) => { const at = css.indexOf(selector + ' {'); assert.ok(at >= 0, selector); return css.slice(at, css.indexOf('}', at)); };
  const row = rule('[data-accent="newyear"] .hero__eyebrow-row');
  assert.match(row, /flex-wrap: wrap/);
  assert.match(row, /overflow: hidden; overflow: visible clip/, 'перенесённый чип обрезается');
  const chip = rule('[data-accent="newyear"] .hero__newyear');
  assert.match(chip, /color: #f1c75b/);
  assert.match(chip, /white-space: nowrap/);
  assert.match(chip, /pointer-events: none/);
  assert.match(chip, /height: 1\.25rem; margin: \.15rem 0 -1\.4rem/, 'внешняя высота чипа нулевая — строка не растёт');
  assert.match(rule('[data-accent="newyear"] .hero__eyebrow-row .eyebrow'), /min-height: 1\.55rem/, 'строка той же высоты, что и без чипа');
  assert.doesNotMatch(css, /(^|\n)\.hero__(?:newyear|eyebrow-row)\b/, 'правила чипа только под «Новым годом»');
});

test('экран вопроса: сугроб на карточке вопроса, отступ под полосой прогресса — только в «Новом году»', async () => {
  const snow = css.match(/\[data-accent="newyear"\] :is\(([^)]*)\)::before \{[^}]*newyear-snowcap\.svg/);
  assert.ok(snow && snow[1].split(',').map((s) => s.trim()).includes('.question'), 'карточка вопроса в списке блоков со снегом');
  assert.match(css, /\[data-accent="newyear"\] :is\([^)]*\.question[,)][^)]*\)? ?\{ position: relative; \}/);
  assert.match(css, /\[data-theme="dark"\]\[data-accent="newyear"\] :is\([^)]*\.question,[^)]*\)::before \{/, 'тёмная тема');
  assert.match(css, /\[data-accent="newyear"\] \.runner \.question \{ margin-top: 12px; \}/);
  assert.doesNotMatch(css, /(^|\n)\.question::before/, 'в других оформлениях снега нет');
  const app = await bootApp({ hash: '#/train', storage: shared('newyear') });
  try {
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner .question'), { message: 'карточка вопроса' });
    const card = app.$('.runner .question');
    assert.equal(app.window.getComputedStyle(card).position, 'relative');
    assert.ok(card.previousElementSibling.classList.contains('progress--thin'), 'полоса прогресса над карточкой');
  } finally { app.close(); }
});

test('«леденцовый» прогресс: красно-белые полосы 45° по 8 px, светлый и тёмный трек, --ok/--mid/--low прежние', () => {
  const sel = '[data-accent="newyear"] :is(.progress:not(.progress--ok):not(.progress--mid):not(.progress--low), .ps-progress)';
  const body = (s) => { const at = css.indexOf(s + ' {'); assert.ok(at >= 0, s); return css.slice(at + s.length + 2, css.indexOf('}', at)); };
  assert.match(body(sel), /background: #f1e6e9/, 'светлый трек');
  assert.match(body('[data-theme="dark"]' + sel), /background: #2a1d24/, 'тёмный трек');
  assert.match(body(sel + ' span'), /position: relative; overflow: hidden; background: #fff/);
  const stripes = body(sel + ' span::before');
  assert.match(stripes, /repeating-linear-gradient\(45deg, #b3122f 0 8px, #fff 8px 16px\)/, 'красный оттенок темы и белый');
  assert.match(stripes, /pointer-events: none/);
  assert.doesNotMatch(stripes, /animation/, 'без «уменьшения движения» нет — значит по умолчанию статично');
  const motion = css.match(/@media \(prefers-reduced-motion: no-preference\) \{\n  \[data-accent="newyear"\] :is\(\.progress[^\n]*\.ps-progress\) span::before \{ animation: newyear-candy (\d+)s linear infinite; \}\n\}/);
  assert.ok(motion, 'сдвиг полос только без «уменьшения движения»');
  assert.ok(Number(motion[1]) >= 6, 'период не короче 6 с');
  assert.match(css, /@keyframes newyear-candy \{ from \{ transform: translateX\(0\); \} to \{ transform: translateX\(22\.627px\); \} \}/, 'только transform, ровно на период полос');
  // Прежние заливки: базовая, цветовые варианты и общий акцентный градиент — без «Нового года».
  assert.match(css, /\.progress span \{\n  display: block;\n  height: 100%;\n  border-radius: inherit;\n  background: linear-gradient\(90deg, #6366f1, #14b8a6\);/);
  assert.match(css, /\.progress--ok span \{ background: linear-gradient\(90deg, #10b981, #34d399\); \}/);
  assert.match(css, /\.progress--mid span \{ background: linear-gradient\(90deg, #f59e0b, #fbbf24\); \}/);
  assert.match(css, /\.progress--low span \{ background: linear-gradient\(90deg, #818cf8, #a5b4fc\); \}/);
  assert.match(css, /\[data-accent\]:not\(\[data-accent="default"\]\):not\(\[data-accent="newyear"\]\)(?::not\(\[data-accent="chess"\]\))? \.progress:not\(\.progress--ok\):not\(\.progress--mid\):not\(\.progress--low\) span \{ background: linear-gradient\(90deg, var\(--primary\), color-mix\(in srgb, var\(--primary\) 65%, white\)\); \}/, 'остальные оформления — прежний градиент');
  for (const line of css.split('\n').filter((l) => /newyear-candy|repeating-linear-gradient\(45deg, #b3122f/.test(l) && !l.startsWith('@keyframes'))) {
    assert.match(line, /\[data-accent="newyear"\]|^\s+background: repeating/, 'правила леденца только под «Новым годом»');
  }
});

test('навыки (остеология и миология): сугроб на панелях, карточке навыка и счётчиках, леденцовая полоса подборки — только в «Новом году»', () => {
  const skillsCss = fs.readFileSync(path.join(__dirname, '..', 'css', 'anatomy-skills.css'), 'utf8');
  const lists = [...css.matchAll(/\[data-accent="newyear"\] :is\(([^)]*)\)( \{ position: relative; \}|::before \{\n[^}]*newyear-snowcap\.svg)/g)];
  assert.equal(lists.length, 2, 'список блоков для position и для снежной кромки');
  for (const [, list] of lists) {
    const blocks = list.split(',').map((x) => x.trim());
    for (const block of ['.ps-panel', '.ps-card', '.ps-resume', '.ps-catalog', '.ps-stats > div']) assert.ok(blocks.includes(block), block);
  }
  assert.match(css, /\[data-theme="dark"\]\[data-accent="newyear"\] :is\([^)]*\.ps-card[^)]*\)::before \{/, 'тёмная тема');
  assert.match(css, /\[data-accent="newyear"\] :is\(\.progress:not\(\.progress--ok\):not\(\.progress--mid\):not\(\.progress--low\), \.ps-progress\) span::before \{[^}]*repeating-linear-gradient\(45deg, #b3122f 0 8px, #fff 8px 16px\)/, 'полоса подборки в навыках — леденец');
  for (const line of css.split('\n').filter((l) => /\.ps-(?:panel|card|progress)\b/.test(l) && /::before|position: relative/.test(l))) {
    assert.match(line, /^\[data-(?:theme="dark"\]\[data-)?accent="(?:newyear|chess)"\]|^\s+\[data-accent="(?:newyear|chess)"\]/, 'правила для навыков только под «Новым годом» и «Шахматами»: ' + line.slice(0, 60));
  }
  assert.match(skillsCss, /\.ps-progress span \{ display:block; height:100%; background:var\(--primary\); border-radius:inherit; \}/, 'в остальных оформлениях полоса навыков прежняя');
  assert.doesNotMatch(skillsCss, /newyear/, 'css навыков не меняется');
});
