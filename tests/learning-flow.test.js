/* Учебный поток без шума: подсказки клавиатуры только на первом вопросе и не
   на сенсорных экранах, компактные кнопки навигации («Назад» слева, вперёд —
   справа; на узком экране — стрелки, галочка и skip), заметные кнопки
   самооценки навыков, «Продолжить тест» в разделе «Тесты» и сброс только
   через «Начать новый тест» с подтверждением. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const study = read('js/views-study.js');
const css = read('css/styles.css');
const skillsCss = read('css/anatomy-skills.css');
const SKILL_VIEWS = ['js/views-anatomy-skills.js', 'js/views-myology.js'];

test('подсказки клавиатуры — только на первом вопросе и не на сенсорных экранах', () => {
  for (const name of SKILL_VIEWS) {
    const src = read(name);
    assert.match(src, /coarsePointer/, name);
    assert.match(src, /s\.index\s*===\s*0\s*&&\s*!coarsePointer\s*\?\s*'<p class="ps-prompt kbd-hint">/, name);
    assert.equal(src.split('class="ps-prompt kbd-hint"').length - 1, 1, name + ': без безусловной копии');
  }
  assert.equal(study.split('session.index === 0 && !coarsePointer').length - 1, 2, 'обе подсказки questionCard условные');
  const histo = read('js/views-histology.js');
  assert.match(histo, /keyboardHint=show=>show&&!coarsePointer/);
  assert.match(histo, /keyboardHint\(s\.index===0\)/);
  // И подстраховка в CSS: на телефоне и планшете подсказок нет вовсе.
  assert.match(css, /@media \(max-width: 1024px\), \(pointer: coarse\) \{ \.kbd-hint \{ display: none !important; \} \}/);
});

test('никаких «Выберите все правильные ответы» и прочих служебных надписей в тестах', () => {
  for (const name of ['js/views-study.js', 'js/views-histology.js']) {
    const src = read(name);
    assert.doesNotMatch(src, /Выберите все правильн/, name);
    assert.doesNotMatch(src, /Можно вернуться к вопросу позже/, name);
  }
  assert.doesNotMatch(study, /question__hint/);
  assert.doesNotMatch(read('js/app.js'), /anatomy-colloquium-hint/, 'тост при первом визите убран');
  assert.doesNotMatch(read('js/views-histology.js'), /histo-footnote/, 'длинная сноска гистологии убрана');
});

test('кнопки вопроса: «Назад» слева, вперёд справа; на узком экране — стрелки, skip и галочка', () => {
  const card = study.slice(study.indexOf('function questionCard'), study.indexOf('views.run = function'));
  const unanswered = card.slice(card.indexOf('if (!revealed) {'), card.indexOf('} else {', card.indexOf('if (!revealed) {')));
  const order = ['html += prev', 'data-action="skip"', 'data-action="check"'].map(s => unanswered.indexOf(s));
  assert.ok(order.every(i => i > -1) && order[0] < order[1] && order[1] < order[2], 'Назад → Пропустить → Проверить');
  assert.match(card, /data-action="prev"[\s\S]{0,90}aria-label="Назад">' \+ icon\('arrowLeft'\) \+ '<span class="btn-text">Назад<\/span>/);
  assert.match(card, /<span class="btn-text">Пропустить<\/span><span class="btn-text-mobile" aria-hidden="true">skip<\/span>/);
  assert.match(card, /icon\('check'\) \+ '<span class="btn-text">' \+ \(answer \? 'Проверить' : 'К самооценке'\)/);
  assert.match(card, /<span class="btn-text">' \+ \(last \? 'Завершить' : 'Далее'\) \+ '<\/span>' \+ icon\(last \? 'flag' : 'arrowRight'\)/);
  // Экзамен: «Назад» тоже левее «Далее».
  const exam = study.slice(study.indexOf('question__actions--exam'), study.indexOf('question__actions--exam') + 1200);
  assert.ok(exam.indexOf('data-action="prev"') > -1 && exam.indexOf('data-action="prev"') < exam.indexOf('data-action="next"'));
  assert.match(css, /\.question__actions \.btn--nav\[data-action="prev"\] \{ margin-right: auto; \}/);
  assert.match(css, /@media \(max-width: 700px\) \{\n  \.btn-text \{ display: none; \}/);
  assert.match(css, /\.btn--compact \.btn-text \{ display: none !important; \}/);
  assert.match(read('js/app.js'), /function compactButtons\(root\)/);
});

test('гистология: стрелки и галочка вместо слов, тоже с подписью для экранного диктора', () => {
  const histo = read('js/views-histology.js');
  for (const name of ['NAV_PREV', 'NAV_NEXT', 'NAV_CHECK']) assert.match(histo, new RegExp('const ' + name + '='), name);
  assert.match(histo, /aria-label="Проверить">'\+NAV_CHECK/);
});

test('самооценка навыков: «Повторить» красная слева, «Знаю и покажу» зелёная справа — крупнее остальных', () => {
  for (const name of SKILL_VIEWS) {
    const src = read(name);
    assert.match(src, /\[\s*\['again',\s*'Повторить'\],\s*\['known',\s*'Знаю и покажу'\]\s*\]/, name);
    assert.match(src, /btn btn--lg ps-mark ps-mark--/, name);
    assert.doesNotMatch(src, /Как получилось\?/, name);
    assert.equal((src.match(/function markButtons\(/g) || []).length, 1, name + ': одна функция кнопок самооценки');
  }
  assert.match(skillsCss, /\.ps-mark \{ min-width:0; min-height:60px;/);
  assert.match(skillsCss, /\.ps-mark--known \{ --btn-bg:color-mix\(in srgb, var\(--ok\) 14%, transparent\)/);
  assert.match(skillsCss, /\.ps-mark--again \{ --btn-bg:color-mix\(in srgb, var\(--rose\) 14%, transparent\)/);
  assert.match(skillsCss, /\.ps-mark--known\.is-active \{ --btn-bg:color-mix\(in srgb, var\(--ok\) 30%, transparent\); --btn-border:var\(--ok\); \}/);
  assert.match(skillsCss, /\.ps-mark--again\.is-active \{ --btn-bg:color-mix\(in srgb, var\(--rose\) 30%, transparent\); --btn-border:var\(--rose\); \}/);
});

test('итоги подборки: известные навыки зелёные, на повторение — красные', () => {
  for (const name of SKILL_VIEWS) {
    const src = read(name).replace(/\s+/g, '');
    assert.match(src, /ps-summary-item'\+\(s\.answers\[id\]==='known'\?'ps-summary-item--known':s\.answers\[id\]==='again'\?'ps-summary-item--again':''\)/, name);
  }
  assert.match(skillsCss, /\.ps-summary-item--known \{ border-color:color-mix\(in srgb, var\(--ok\)/);
  assert.match(skillsCss, /\.ps-summary-item--again \{ border-color:color-mix\(in srgb, var\(--rose\)/);
});

test('«Продолжить тест» есть в разделе «Тесты», в экзамене и на главной', () => {
  assert.match(study, /function resumeBanner\(cta\)/);
  assert.match(study, /banner--resume" href="#\/run"/);
  assert.match(study, /esc\(cta \|\| 'Продолжить тест'\)/);
  assert.match(study, /html \+= resumeBanner\('Продолжить тест'\);/);
  assert.match(study, /'Продолжить экзамен' : 'Продолжить тест'/);
});

test('выход из теста ничего не сбрасывает; заново — только «Начать новый тест» с подтверждением', () => {
  assert.doesNotMatch(study, /AT\.discardSession\(\);\s*\n\s*AT\.go\(isExam/, 'exit без discardSession');
  assert.match(study, /active \? 'Начать новый тест' : 'Начать'/);
  assert.match(study, /'Начать новый экзамен' : 'Начать экзамен'/);
  assert.match(study, /async function confirmReplace\(kind\)/);
  assert.match(study, /if \(!\(await confirmReplace\('тест'\)\)\) return;/);
  assert.match(study, /if \(!\(await confirmReplace\('экзамен'\)\)\) return;/);
  const histo = read('js/views-histology.js');
  assert.match(histo, /Начать новый тест/);
  assert.match(histo, /Продолжить тест/);
});

test('сравнение навыков убрано: ни таблиц, ни фото для сравнения, ни подсветки точек', () => {
  assert.ok(!fs.existsSync(path.join(root, 'js/myology-plates.js')));
  assert.ok(!fs.existsSync(path.join(root, 'assets/anatomy/myology/plates')));
  for (const name of ['js/app.js', 'js/views-myology.js', 'sw.js', 'css/anatomy-skills.css', 'css/myology.css']) {
    assert.doesNotMatch(read(name), /myology-plates|ps-reference--plate|MedzoMyologyPlates/, name);
  }
});
