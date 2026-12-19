/* «Шахматы»: итоги теста как анализ партии на chess.com — тест играет чёрными зеркально. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const css = read('css/styles.css');

function load(dom) {
  const window = dom ? dom.window : {};
  const document = dom ? dom.window.document : { documentElement: { getAttribute: () => 'chess' } };
  if (dom) document.documentElement.setAttribute('data-accent', 'chess');
  const ctx = { window, document };
  vm.runInNewContext(read('js/chess-moves.js'), ctx);
  vm.runInNewContext(read('js/chess-review.js'), ctx);
  return window.MedzoChessReview;
}
const R = load();

const opt = (number, correct, selected) => ({ number, text: 'вариант ' + number, correct, selected });
const move = (m, i) => ({ move: m, num: 100 + i, text: 'Вопрос <' + i + '>', best: '1', options: [opt(1, true, m !== 'mistake'), opt(2, false, m === 'mistake')] });
const MOVES = ['brilliant', 'best', 'best', 'mistake', 'great', 'best', 'blunder', 'good', 'inaccuracy'];
const model = () => ({ moves: MOVES.map(move), player: 'Вы', opponent: 'Коллоквиум 1', opponentFull: 'Коллоквиум 1 · Остеология', actions: '<a class="btn" href="#/">На главную</a>' });

test('зеркало: ваши промахи — сильные ходы теста, и наоборот', () => {
  assert.equal(R.MIRROR.brilliant, 'blunder');
  assert.equal(R.MIRROR.blunder, 'great');
  assert.equal(R.MIRROR.mistake, 'best');
  assert.equal(R.MIRROR.skip, 'good');
  assert.deepEqual([...R.mirror(['best', 'inaccuracy', 'нечто'])], ['inaccuracy', 'excellent', 'good']);
});

test('шуточный рейтинг партии растёт с точностью и ограничен', () => {
  assert.equal(R.rating(null), null);
  assert.equal(R.rating(0), 100);
  assert.equal(R.rating(50), 750);
  assert.equal(R.rating(90), 2200);
  assert.equal(R.rating(100), 2700);
  for (let a = 1; a <= 100; a++) assert.ok(R.rating(a) >= R.rating(a - 1));
});

test('фазы — трети теста; тренер подводит итог по-русски', () => {
  assert.equal(R.phases(['best', 'best']).length, 0, 'в коротком тесте фаз нет');
  const ph = R.phases(MOVES);
  assert.deepEqual([...ph.map((p) => p.title)], ['Дебют', 'Миттельшпиль', 'Эндшпиль']);
  assert.ok(ph.every((p) => p.you && p.them));
  assert.equal(R.phaseMove(100), 'best');
  assert.equal(R.phaseMove(10), 'blunder');
  const text = R.coachSummary(MOVES);
  assert.match(text, /Вы нашли 1 бриллиантовый ход, 1 замечательный, зевков: 1/);
  assert.match(R.coachSummary(['best', 'best', 'best', 'great', 'good']), /^Мат!/);
  assert.match(R.coachSummary(['brilliant', 'brilliant', 'best']), /2 бриллиантовых хода/);
  assert.equal(R.evals(MOVES).length, MOVES.length + 1, 'график начинается с равенства');
  assert.equal(R.evals(MOVES)[0], 0);
});

test('разметка: график, тренер, две колонки игроков, таблица ходов, запись и «Начать обзор»', () => {
  const html = R.html(model());
  const doc = new JSDOM('<body>' + html + '</body>').window.document;
  assert.equal(doc.querySelectorAll('.cr-graph__pt').length, MOVES.length, 'точка на каждый ход');
  assert.equal(doc.querySelectorAll('.cr-moves__item').length, MOVES.length);
  assert.ok(doc.querySelector('.cr-coach__bubble[aria-live]'));
  assert.equal(doc.querySelectorAll('.cr-player').length, 2);
  assert.equal(doc.querySelector('.cr-player b').textContent, 'Вы');
  assert.equal(doc.querySelectorAll('.cr-player b')[1].getAttribute('title'), 'Коллоквиум 1 · Остеология');
  assert.equal(doc.querySelectorAll('.cr-table__row').length, 9, 'все типы ходов, включая пропуск');
  assert.equal(doc.querySelector('.cr-table__row--brilliant').querySelectorAll('td')[1].textContent, '0', 'у теста ваших бриллиантов нет');
  assert.equal(doc.querySelector('.cr-table__row--blunder').querySelectorAll('td')[1].textContent, '1', 'ваш бриллиант — зевок теста');
  assert.equal(doc.querySelectorAll('.cr-phase').length, 6);
  assert.ok(doc.querySelector('.cr-row--rating'));
  assert.ok(doc.querySelector('.cr-start[data-cr-start]'));
  assert.ok(doc.querySelector('.cr-actions a.btn'), 'кнопки «Разобрать / Пройти заново» сохранены');
  assert.ok(!/Вопрос <0>/.test(html), 'текст вопроса экранирован');
});

test('пошаговый обзор: стрелки, клавиши, Esc и снятие обработчика', () => {
  const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>', { pretendToBeVisual: true });
  const RR = load(dom);
  const doc = dom.window.document;
  const app = doc.getElementById('app');
  app.innerHTML = RR.html(model());
  const cleanups = [];
  RR.mount(app, (fn) => cleanups.push(fn));
  const el = app.querySelector('.cr');
  app.querySelector('[data-cr-start]').click();
  assert.ok(el.classList.contains('is-reviewing'));
  assert.equal(app.querySelector('.cr-summary').hidden, true);
  assert.match(app.querySelector('.cr-view__meta').textContent, /Ход 1 из 9/);
  assert.equal(app.querySelector('[data-cr-nav="prev"]').disabled, true);
  const key = (k) => doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: k, bubbles: true }));
  key('ArrowRight'); key('ArrowRight'); key('ArrowRight');
  assert.match(app.querySelector('.cr-view__meta').textContent, /Ход 4 из 9/);
  assert.ok(app.querySelector('.cr-opt.is-bad'), 'ваш неверный вариант подсвечен');
  assert.ok(app.querySelector('.cr-graph__pt.is-current[data-cr-go="3"]'));
  app.querySelector('[data-cr-nav="last"]').click();
  assert.equal(app.querySelector('[data-cr-nav="next"]').disabled, true);
  app.querySelector('.cr-moves__item[data-cr-go="1"]').click();
  assert.match(app.querySelector('.cr-view__meta').textContent, /Ход 2 из 9/);
  key('Escape');
  assert.ok(!el.classList.contains('is-reviewing'));
  assert.equal(app.querySelector('.cr__view').hidden, true);
  assert.match(app.querySelector('.cr-coach__bubble').textContent, /Отличная|Хорошая|Есть|Великолепная|Тяжёлая/);
  assert.equal(cleanups.length, 1);
  cleanups[0]();
  key('ArrowRight');
  assert.ok(!el.classList.contains('is-reviewing'), 'после ухода со страницы клавиши не работают');
  dom.window.close();
});

test('подключение и стили: скрипт до экранов, в кэше; панель справа, на телефоне одна колонка', () => {
  const html = read('index.html'); const sw = read('sw.js');
  const at = html.indexOf('js/chess-review.js');
  assert.ok(at > html.indexOf('js/chess-moves.js') && at < html.indexOf('js/views-study.js'));
  assert.match(sw, /'\.\/js\/chess-review\.js\?v=/);
  assert.match(css, /\[data-accent="chess"\] \.cr \{[^}]*grid-template-columns: minmax\(0, 1fr\) 380px;/);
  assert.match(css, /@media \(max-width: 900px\) \{[^@]*\[data-accent="chess"\] \.cr \{ grid-template-columns: minmax\(0, 1fr\); grid-template-areas: "graph" "panel" "view" "moves"; \}/);
  assert.match(css, /\[data-accent="chess"\] \.cr-start \{[^}]*color: #fff; background: #3f7d2c;/, 'белый на зелёном 5:1');
  assert.ok(!/game-review/.test(css), 'старый блок итогов удалён');
  assert.match(css, /\.visually-hidden\s*\{|\.visually-hidden,/);
});
