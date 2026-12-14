/* Режим заучивания (js/memorize.js): карусель из 7 вопросов, возвраты после
   ошибки, критерий «выучено», замена выученных и прокрутка в конце. */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/memorize.js');

const ids = (n) => Array.from({ length: n }, (_, i) => 'q' + (i + 1));
// Отвечает на текущую карточку и выбирает следующую; возвращает показанный id.
function step(m, correct) {
  const id = m.current;
  const res = M.answer(m, id, typeof correct === 'function' ? correct(id) : correct);
  M.next(m);
  return { id, res };
}

test('в работе 7 вопросов; верно с первого раза — выучен и заменён следующим', () => {
  const m = M.create(ids(20));
  assert.equal(M.SIZE, 7);
  assert.deepEqual(m.active, ids(7));
  assert.equal(m.current, 'q1');
  const { res } = step(m, true);
  assert.deepEqual(res, { state: 'learned', earned: false });
  assert.deepEqual(m.learned, ['q1']);
  assert.equal(m.active.length, 7, 'карусель не сжимается');
  assert.equal(m.active[6], 'q8', 'место занял следующий из выбранных');
  assert.equal(m.repeats, 0);
});

test('после ошибки вопрос возвращается через 3 карточки и требует 2 верных подряд', () => {
  const m = M.create(ids(20));
  const order = [];
  const answers = { q1: [false, true, true] };
  for (let i = 0; i < 14 && !M.done(m); i++) {
    const id = m.current;
    order.push(id);
    const list = answers[id];
    const r = step(m, list ? list.shift() : true);
    if (id === 'q1' && r.res.state === 'wrong') assert.equal(r.res.gap, 3);
    if (id === 'q1' && r.res.state === 'again') assert.equal(r.res.gap, 5);
  }
  const at = order.map((id, i) => (id === 'q1' ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(at.slice(0, 3), [0, 4, 10], 'три другие карточки после ошибки, пять — после первого верного');
  assert.ok(m.learned.includes('q1'));
  assert.equal(m.errors.q1, 1);
  assert.equal(m.repeats, 2, 'повторы считаются отдельно');
});

test('выученный после ошибки помечается для награды; ошибка на повторе сбрасывает серию', () => {
  const m = M.create(['a', 'b']);
  assert.equal(step(m, false).res.state, 'wrong');      // a
  assert.equal(step(m, true).res.state, 'learned');     // b
  assert.equal(m.current, 'a');
  assert.equal(step(m, true).res.state, 'again');       // a
  assert.equal(m.current, 'b', 'прокрутка выученного, пока «a» рано возвращаться');
  assert.equal(step(m, true).res.state, 'kept');
  assert.equal(step(m, false).res.state, 'wrong', 'a: снова ошибка');
  assert.equal(m.need.a, 2);
  step(m, true); step(m, true);                          // прокрутка b, потом a
  let guard = 0;
  while (!M.done(m) && guard++ < 20) {
    const r = step(m, true);
    if (r.id === 'a' && r.res.state === 'learned') assert.equal(r.res.earned, true);
  }
  assert.ok(M.done(m));
  assert.deepEqual(M.stats(m).hard, ['a']);
});

test('в конце новые не добавляются: прокручиваются выученные, ошибка на них возвращает в работу', () => {
  const m = M.create(ids(8));
  const seen = new Set();
  // q8 трудный: две ошибки, остальные — верно сразу.
  let wrongLeft = 2, fillers = 0, guard = 0;
  while (!M.done(m) && guard++ < 60) {
    const id = m.current;
    seen.add(id);
    if (m.filler) fillers++;
    step(m, id === 'q8' && wrongLeft-- > 0 ? false : true);
  }
  assert.ok(M.done(m));
  assert.deepEqual([...seen].sort(), ids(8).sort(), 'только выбранные вопросы');
  assert.ok(fillers >= 3, 'между повторами q8 крутятся выученные');

  const k = M.create(['x', 'y']);
  step(k, true);                                         // x выучен
  step(k, false);                                        // y ошибка
  assert.equal(k.current, 'x');
  assert.equal(k.filler, true);
  assert.equal(step(k, false).res.state, 'wrong', 'ошибка на прокрутке');
  assert.deepEqual(k.learned, []);
  assert.deepEqual(k.active.sort(), ['x', 'y']);
});

test('ответ засчитывается один раз; один вопрос подряд — только если он последний', () => {
  const m = M.create(['solo']);
  assert.equal(M.answer(m, 'solo', false).state, 'wrong');
  assert.equal(M.answer(m, 'solo', true), null, 'повторный ответ на ту же карточку не считается');
  M.next(m);
  assert.equal(m.current, 'solo');
  assert.equal(m.filler, false);
  assert.equal(M.answer(m, 'other', true), null, 'ответ не на текущую карточку игнорируется');
});

test('удалённые из базы вопросы выпадают; состояние проверяется', () => {
  const m = M.create(ids(10));
  M.prune(m, (id) => id !== 'q1' && id !== 'q9');
  assert.ok(!m.active.includes('q1') && !m.pool.includes('q9'));
  assert.equal(m.active.length, 7);
  assert.notEqual(m.current, 'q1');
  assert.ok(M.valid(m));
  assert.equal(M.valid({ pool: [] }), false);
  assert.ok(M.valid(JSON.parse(JSON.stringify(m))), 'переживает сохранение в JSON');
});
