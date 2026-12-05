/* Интервальное повторение: лесенка под подготовку к коллоквиуму, перенос
   старой статистики, «на сегодня». */
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/review-schedule.js');

const DAY = 86400000;
const T0 = new Date(2026, 11, 5, 10, 0, 0).getTime(); // 5 декабря, 10:00 местного

function answer(p, correct, now) {
  const srs = R.next(p, correct, now);
  return { ...p, srs, attempts: (p.attempts || 0) + 1, lastAt: now, last: correct ? 'correct' : 'wrong', streak: correct ? (p.streak || 0) + 1 : 0 };
}

test('верные ответы идут по лесенке 1 → 2 → 4 → 7 дней, дальше раз в неделю', () => {
  let p = {}, now = T0;
  const intervals = [];
  for (let i = 0; i < 7; i++) { p = answer(p, true, now); intervals.push(p.srs.interval); now = p.srs.due; }
  assert.deepEqual(intervals, [1, 2, 4, 7, 7, 7, 7]);
  assert.deepEqual(Array.from(R.STEPS), [1, 2, 4, 7]);
});

test('за две недели подготовки выученный вопрос встречается 5 раз и не уезжает за коллоквиум', () => {
  let p = {}, now = T0;
  const days = [0];
  for (;;) { p = answer(p, true, now); now = p.srs.due; const day = Math.round((now - T0) / DAY); if (day > 14) break; days.push(day); }
  assert.deepEqual(days, [0, 1, 3, 7, 14]);
});

test('ошибка возвращает вопрос через 10 минут, потом лесенка заново с 1 дня', () => {
  let p = answer(answer(answer({}, true, T0), true, T0 + DAY), true, T0 + 3 * DAY); // интервал 4
  assert.equal(p.srs.interval, 4);
  p = answer(p, false, T0 + 7 * DAY);
  assert.deepEqual(p.srs, { interval: 0, due: T0 + 7 * DAY + 10 * 60000 });
  p = answer(p, true, T0 + 7 * DAY + 15 * 60000);
  assert.equal(p.srs.interval, 1);
  p = answer(p, true, p.srs.due);
  assert.equal(p.srs.interval, 2);
});

test('ответ на вопрос «на сегодня» засчитывается в любое время суток, раньше — ступень не растёт', () => {
  const evening = new Date(2026, 11, 6, 20, 0).getTime();
  const p = { attempts: 1, streak: 1, last: 'correct', lastAt: evening - DAY, srs: { interval: 1, due: evening } };
  // Утром того же дня срок «на сегодня» — ответ двигает лесенку.
  const morning = new Date(2026, 11, 6, 7, 0).getTime();
  assert.equal(R.next(p, true, morning).interval, 2);
  // Накануне — рано: интервал прежний, срок сдвигается от текущего ответа.
  const dayBefore = new Date(2026, 11, 5, 21, 0).getTime();
  assert.deepEqual(R.next(p, true, dayBefore), { interval: 1, due: dayBefore + DAY });
  // Зубрёжка подряд не перескакивает ступени.
  let q = answer({}, true, T0);
  for (let i = 1; i <= 5; i++) q = answer(q, true, T0 + i * 60000);
  assert.equal(q.srs.interval, 1);
});

test('старая статистика без расписания переводится по серии верных ответов', () => {
  assert.equal(R.stateOf({ attempts: 0 }), null);
  assert.equal(R.dueAt({ attempts: 3, streak: 0, last: 'wrong', lastAt: T0 }), T0);
  assert.equal(R.dueAt({ attempts: 3, streak: 1, last: 'correct', lastAt: T0 }), T0 + DAY);
  assert.equal(R.dueAt({ attempts: 3, streak: 2, last: 'correct', lastAt: T0 }), T0 + 2 * DAY);
  assert.equal(R.dueAt({ attempts: 3, streak: 3, last: 'correct', lastAt: T0 }), T0 + 4 * DAY);
  assert.equal(R.dueAt({ attempts: 9, streak: 9, last: 'correct', lastAt: T0 }), T0 + 7 * DAY);
  // Повреждённое или устаревшее расписание (интервал больше недели) игнорируется.
  assert.equal(R.dueAt({ attempts: 1, streak: 1, last: 'correct', lastAt: T0, srs: { interval: -1, due: 'x' } }), T0 + DAY);
  assert.equal(R.dueAt({ attempts: 1, streak: 1, last: 'correct', lastAt: T0, srs: { interval: 40, ease: 2.6, due: T0 + 40 * DAY } }), T0 + DAY);
  // Следующий верный ответ продолжает лесенку, а не начинает заново.
  assert.equal(R.next({ attempts: 4, streak: 2, last: 'correct', lastAt: T0 }, true, T0 + 2 * DAY).interval, 4);
});

test('«на сегодня» — до конца местных суток; самые просроченные первыми', () => {
  const late = new Date(2026, 11, 5, 23, 30).getTime();
  const items = ['a', 'b', 'c', 'd', 'e'];
  const progress = {
    a: { attempts: 1, srs: { interval: 1, due: T0 - 2 * DAY } },
    b: { attempts: 1, srs: { interval: 1, due: late } },
    c: { attempts: 1, srs: { interval: 2, due: T0 + DAY } },
    d: { attempts: 0 },
    e: { attempts: 1, srs: { interval: 1, due: T0 - DAY } },
  };
  assert.deepEqual(R.dueList(items, (id) => progress[id], T0), ['a', 'e', 'b']);
  assert.ok(R.isDue(progress.b, T0));
  assert.ok(!R.isDue(progress.c, T0));
  assert.deepEqual(R.summary(progress, T0), { due: 3, tomorrow: 1, studied: 4 });
  assert.deepEqual(R.summary(null, T0), { due: 0, tomorrow: 0, studied: 0 });
  assert.equal(R.endOfDay(T0), new Date(2026, 11, 6, 0, 0, 0).getTime());
});

test('«Считаю выученным» откладывает повтор на 4 дня и не укорачивает недельный интервал', () => {
  const afterWrong = answer(answer({}, true, T0), false, T0 + DAY);
  assert.deepEqual(R.mastered({ ...afterWrong, streak: 2, last: 'correct' }, T0 + DAY), { interval: 4, due: T0 + 5 * DAY });
  const weekly = { attempts: 5, streak: 5, last: 'correct', lastAt: T0, srs: { interval: 7, due: T0 + 7 * DAY } };
  assert.deepEqual(R.mastered(weekly, T0 + DAY), { interval: 7, due: T0 + 8 * DAY });
  // Старая запись без расписания тоже получает срок.
  assert.equal(R.mastered({ attempts: 1, wrong: 1, streak: 2, last: 'correct', lastAt: T0 }, T0 + DAY).due, T0 + 5 * DAY);
});
