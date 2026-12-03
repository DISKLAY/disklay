/* Материалы по выбранной базе: «Теория» и лента тренировки показывают только
   то, что есть у базы (1 коллоквиум → билеты и навыки 1, 2 → навыки 2,
   зачёт ОстеоАртроМио → оба; базы без материалов — пустое состояние).
   Стрелки навигации: «Назад» слева, «Далее» справа. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const theory = fs.readFileSync(path.join(root, 'js/views-theory.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const study = fs.readFileSync(path.join(root, 'js/views-study.js'), 'utf8');
const focus = fs.readFileSync(path.join(root, 'js/focus-mode.js'), 'utf8');

test('база определяет материалы: 1 → остеология, 2 → миология, зачёт → оба', () => {
  assert.match(theory, /if \(id === '1'\) return \['1'\];/);
  assert.match(theory, /if \(id === '2'\) return \['2'\];/);
  assert.match(theory, /if \(id === 'credit-1'\) return \['1', '2'\];/);
  assert.match(theory, /return \[\];/);
  // Карточки фильтруются по банку, а не выводятся списком целиком.
  assert.match(theory, /GROUPS\[tab\]\.filter\(item => bank\.includes\(item\.id\)\)/);
});

test('у базы 2 коллока нет вкладки «Карточки и билеты», у баз без материалов — пустое состояние', () => {
  // Вкладки строятся из доступных групп: пустая вкладка не выводится.
  assert.match(theory, /const available = TABS\.filter\(\(\[id\]\) => GROUPS\[id\]\.some\(item => bank\.includes\(item\.id\)\)\);/);
  assert.match(theory, /Материалов теории у этой базы нет/);
  assert.match(theory, /К выбору базы/);
  // Навыки 2 коллока ведут на общий хаб с явным банком.
  assert.match(theory, /#\/anatomy-skills\?colloquium=2/);
});

test('лента тренировки: «Билеты» только у баз с билетами первого коллоквиума', () => {
  assert.match(app, /function materialsBank\(\)/);
  assert.doesNotMatch(app, /Number\(AT\.colloquium\.semester\) === 1/);
});

test('стрелки логичны: «Назад» слева, «Далее» справа — в обеих ветках вопроса', () => {
  // Ветка после ответа: сначала prev (Назад), затем next (Далее).
  assert.match(study, /\} else \{\s*\n\s*html \+= '<button class="btn btn--ghost" data-action="prev"'/);
  // В экзамене prev тоже раньше next/finish.
  const examIdx = study.indexOf('question__actions--exam');
  assert.ok(examIdx > -1);
  const block = study.slice(examIdx, examIdx + 900);
  const prevIdx = block.indexOf('data-action="prev"');
  const nextIdx = block.indexOf('data-action="next"');
  assert.ok(prevIdx > -1 && nextIdx > -1 && prevIdx < nextIdx, 'в экзамене Назад левее Далее');
});

test('фокус-режим гистологии: тренировочные разделы в фокусе, атлас и статистика — нет', () => {
  assert.match(focus, /const HISTO_TRAINING = \['setup', 'structures', 'theory', 'errors'\];/);
  assert.match(focus, /if \(viewName === 'histology'\) return HISTO_TRAINING\.indexOf\(section \|\| 'setup'\) !== -1;/);
  // В фокусе скрыты вкладки разделов гистологии.
  const css = fs.readFileSync(path.join(root, 'css/styles.css'), 'utf8');
  assert.match(css, /html\.focus-mode:not\(\.ui-revealed\) \.histo-nav/);
});
