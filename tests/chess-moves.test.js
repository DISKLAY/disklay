/* «Шахматы»: оценки ходов, шкала преимущества, «Шах!», «Мат!», обзор партии и часы в экзамене. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const css = read('css/styles.css');
const study = read('js/views-study.js');

function load(accent) {
  const window = {};
  const document = { documentElement: { getAttribute: (name) => (name === 'data-accent' ? accent : null) } };
  vm.runInNewContext(read('js/chess-moves.js'), { window, document });
  return window.MedzoChess;
}
const C = load('chess');
const fresh = { attempts: 0, correct: 0, wrong: 0, streak: 0, last: null };

test('верные ходы: оценка по истории ответов на вопрос', () => {
  assert.equal(C.classify({ before: { attempts: 3, wrong: 2, streak: 0, last: 'wrong' }, answers: [1], selected: [1] }), 'brilliant', 'раньше ошибались 2+ раза');
  assert.equal(C.classify({ before: fresh, answers: [1, 2, 3, 4], selected: [4, 3, 2, 1] }), 'brilliant', '4 верных варианта с первой попытки');
  assert.equal(C.classify({ before: fresh, answers: [1, 2, 3], selected: [1, 2, 3] }), 'great', '3 верных варианта с первой попытки');
  assert.equal(C.classify({ before: { attempts: 1, wrong: 1, streak: 0, last: 'wrong' }, answers: [2], selected: [2] }), 'great', 'исправили прошлую ошибку');
  assert.equal(C.classify({ before: fresh, answers: [2], selected: [2] }), 'best', 'новый вопрос');
  assert.equal(C.classify({ before: { attempts: 2, correct: 1, wrong: 1, streak: 1, last: 'correct' }, answers: [2], selected: [2] }), 'excellent', 'в изучении');
  assert.equal(C.classify({ before: { attempts: 2, correct: 2, streak: 2, last: 'correct' }, answers: [2], selected: [2] }), 'good', 'уже освоен');
});

test('неверные ходы: неточность, ошибка, зевок; «Пропустить» — пропуск хода', () => {
  assert.equal(C.classify({ before: fresh, answers: [1, 2], selected: [1] }), 'inaccuracy', 'одна пропущенная галочка');
  assert.equal(C.classify({ before: fresh, answers: [1, 2], selected: [1, 2, 3] }), 'inaccuracy', 'одна лишняя галочка');
  assert.equal(C.classify({ before: fresh, answers: [1], selected: [2] }), 'mistake', 'с одним ответом промах — ошибка');
  assert.equal(C.classify({ before: fresh, answers: [1, 2, 3], selected: [4] }), 'mistake');
  assert.equal(C.classify({ before: { attempts: 3, correct: 3, streak: 3, last: 'correct' }, answers: [1, 2], selected: [1] }), 'blunder', 'ошибка в освоенном');
  assert.equal(C.classify({ before: fresh, answers: [1], selected: [], skipped: true }), 'skip');
  assert.equal(C.classify({ before: fresh, answers: [1], selected: [] }), 'skip', 'в экзамене без ответа — тоже пропуск');
});

test('шкала: веса по силе хода, пропуск не двигает, полностью не заливается', () => {
  assert.equal(C.evaluate([]), 0);
  assert.equal(C.evaluate(['skip', 'skip']), 0);
  assert.equal(C.evaluate(['best', 'brilliant']), 2.5);
  assert.ok(C.MOVES.brilliant.weight > C.MOVES.great.weight && C.MOVES.great.weight > C.MOVES.best.weight && C.MOVES.best.weight > C.MOVES.excellent.weight && C.MOVES.excellent.weight > C.MOVES.good.weight && C.MOVES.good.weight > 0);
  assert.ok(C.MOVES.blunder.weight < C.MOVES.mistake.weight && C.MOVES.mistake.weight < C.MOVES.inaccuracy.weight && C.MOVES.inaccuracy.weight < 0);
  assert.equal(C.whiteShare(0), 50);
  assert.equal(C.whiteShare(99), 96);
  assert.equal(C.whiteShare(-99), 4);
  assert.equal(C.evalLabel(1.84), '+1.8');
  assert.equal(C.evalLabel(-0.5), '−0.5');
  assert.equal(C.evalLabel(0), '0.0');
  const bar = C.barHtml(['blunder'], 50);
  assert.match(bar, /class="eval-bar is-behind" role="img" aria-label="Шкала преимущества: −2\.0, не в вашу пользу"/);
  assert.match(bar, /style="--eval: 50%" data-to="26\.\d%"/, 'рисуется с прежнего значения');
});

test('«Шах!» каждые 5 верных подряд, ошибка и пропуск обрывают серию; «Мат!» — от 5 ходов без промахов', () => {
  let run = 0; const checks = [];
  ['best', 'good', 'great', 'excellent', 'brilliant', 'good', 'skip', 'best'].forEach((m) => { run = C.nextRun(run, m); checks.push(C.isCheck(run)); });
  assert.deepEqual(checks, [false, false, false, false, true, false, false, false]);
  assert.equal(C.isMate(['best', 'good', 'great', 'excellent', 'brilliant']), true);
  assert.equal(C.isMate(['best', 'good', 'great', 'excellent']), false, 'меньше 5 ходов — не мат');
  assert.equal(C.isMate(['best', 'good', 'great', 'excellent', 'skip']), false);
  assert.equal(C.accuracy(['best', 'mistake', 'skip']), 60, 'пропуск в точность не входит');
  assert.equal(C.accuracy(['skip']), null);
  assert.deepEqual(Object.keys(C.counts([])), [...C.ORDER]);
});

test('значки: подпись текстом, без эмодзи; показываются только в «Шахматах»', () => {
  assert.match(C.markHtml('blunder'), /move-mark--blunder" title="Зевок"><b class="move-mark__icon" aria-hidden="true">\?\?<\/b><span class="move-mark__label">Зевок<\/span>/);
  assert.match(C.markHtml('excellent', true), /<svg[^>]*>.*<\/svg><\/b><span class="visually-hidden">Отличный ход<\/span>/);
  assert.doesNotMatch(read('js/chess-moves.js'), /symbol: '[\u{1F300}-\u{1FAFF}]/u);
  assert.equal(C.active(), true);
  assert.equal(load('default').active(), false);
  assert.equal(C.markHtml('nonsense'), '');
  assert.match(C.stampHtml('brilliant'), /^<span class="move-stamp move-mark--brilliant" aria-hidden="true" title="Бриллиантовый ход"><b class="move-mark__icon">!!<\/b><\/span>$/, 'значок в углу скрыт от чтецов — название звучит в блоке ответа');
  assert.equal(C.stampHtml('nonsense'), '');
});

test('подключение: оценка до записи попытки, шкала не в экзамене, разбор и обзор партии, скрипт в кэше', () => {
  assert.ok(study.indexOf('rateMove(q, entry, answer, false);') < study.indexOf('AT.recordAttempt(q, res.correct, entry.selected);'), 'оценка по истории ДО ответа');
  assert.ok(study.indexOf("rateMove(q, entry, keyApi.forQuestion(q), true);") < study.indexOf('AT.recordAttempt(q, false, []);'));
  assert.match(study, /if \(isExam \|\| !C \|\| !C\.active\(\)\) return inner;/, 'в экзамене шкала выдала бы ответы');
  assert.match(study, /\(window\.MedzoChess && window\.MedzoChess\.active\(\) \? '' : progressBar\(/, 'полоски прогресса вопросов в «Шахматах» нет');
  assert.match(study, /if \(revealed && entry\.move && C && C\.active\(\)\) html \+= C\.stampHtml\(entry\.move\);/, 'значок в углу карточки после проверки');
  assert.match(study, /const chessReview = chessReviewHtml\(session, qs, actions\);/, 'итоги в «Шахматах» — анализ партии');
  assert.match(study, /window\.MedzoChessReview\.mount\(host, AT\.onCleanup\)/, 'клавиши ← → снимаются при уходе со страницы');
  assert.match(study, /moveMark \+\n\s*'<span class="review__status">'/);
  const core = read('js/core.js');
  assert.ok(core.indexOf('entry.move = window.MedzoChess.classify') < core.indexOf('recordAttempt(q, res.correct, selected);', core.indexOf('function gradeSession')), 'экзамен оценивается до записи');
  const html = read('index.html'); const sw = read('sw.js');
  assert.ok(html.indexOf('js/chess-moves.js') > 0 && html.indexOf('js/chess-moves.js') < html.indexOf('js/views-study.js'));
  assert.match(sw, /'\.\/js\/chess-moves\.js\?v=/);
});

test('стили: шкала вертикальная, на телефоне горизонтальная; цвета значков контрастны; часы в экзамене', () => {
  assert.match(css, /@media \(max-width: 760px\) \{\n  \[data-accent="chess"\] \.feedback__head \.move-mark,\n  \[data-accent="chess"\] \.feedback \.chess-check \{\n    position: absolute; width: 1px; height: 1px;[^}]*clip: rect\(0 0 0 0\)/, 'на телефоне во время теста без реплик, текст — для чтецов экрана');
  assert.match(css, /\[data-accent="chess"\] \.chess-runner \{ display: grid; grid-template-columns: 32px minmax\(0, 1fr\)/);
  assert.match(css, /@media \(max-width: 760px\) \{\n  \[data-accent="chess"\] \.chess-runner \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \[data-accent="chess"\] \.eval-bar__white \{ transition: none; \}/);
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const id of C.ORDER) {
    const bg = css.match(new RegExp('\\.move-mark--' + id + ' \\{ --move-bg: (#[0-9a-f]{6}); \\}'))[1];
    const fgRule = css.match(new RegExp('\\.move-mark--' + id + ' \\.move-mark__icon \\{ color: (#[0-9a-f]{6}); \\}'));
    assert.ok(contrast(fgRule ? fgRule[1] : '#ffffff', bg) >= 4.5, id);
  }
  const frame = css.match(/\[data-accent="chess"\] \{ --eval-frame: (#[0-9a-f]{6});/)[1];
  const darkFrame = css.match(/\[data-theme="dark"\]\[data-accent="chess"\] \{ --eval-frame: (#[0-9a-f]{6});/)[1];
  assert.match(css, /\.eval-bar \{[^}]*border: 2px solid var\(--eval-frame\)/);
  assert.ok(contrast(frame, '#f1efe9') >= 3 && contrast(frame, '#f4eee6') >= 3, 'светлая тема: белая часть не сливается с фоном');
  assert.ok(contrast(darkFrame, '#312e2b') >= 3 && contrast(darkFrame, '#14100c') >= 3, 'тёмная тема: тёмная часть не сливается с фоном');
  assert.match(css, /\[data-accent="chess"\] \.move-stamp \.move-mark__icon \{\n  width: 50px; height: 50px;/, 'крупный значок в углу');
  assert.match(css, /\[data-accent="chess"\] \.feedback__head \.move-mark \.move-mark__icon \{ width: 34px; height: 34px;/, 'крупная плашка в блоке ответа');
  assert.match(css, /\[data-accent="chess"\] \.runner__timer::before \{/, 'кнопка часов');
  assert.match(css, /\[data-accent="chess"\] \.feedback \.chess-check \{\n  display: flex; flex-direction: row;/, 'общий .feedback p — колонка, «Шах!» в строку');
  assert.doesNotMatch(css, /\[data-accent="chess"\][^{]*\{[^}]*animation:/);
});
