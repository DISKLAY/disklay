/* Интервальное повторение: расписание, перенос старой статистики, «на сегодня». */
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/review-schedule.js');

const DAY = 86400000;
const T0 = new Date(2026, 11, 5, 10, 0, 0).getTime(); // 5 декабря, 10:00 местного

function answer(p, correct, now) {
  const srs = R.next(p, correct, now);
  const out = { ...p, srs, attempts: (p.attempts || 0) + 1, lastAt: now, last: correct ? 'correct' : 'wrong', streak: correct ? (p.streak || 0) + 1 : 0 };
  return out;
}

test('верные ответы растягивают интервал: 1 → 3 → ×ease, не больше 180 дней', () => {
  let p = {}, now = T0;
  const intervals = [];
  for (let i = 0; i < 9; i++) { p = answer(p, true, now); intervals.push(p.srs.interval); now = p.srs.due; }
  assert.deepEqual(intervals.slice(0, 4), [1, 3, 8, 21]);
  assert.ok(intervals.every((x, i) => i === 0 || x >= intervals[i - 1]));
  assert.equal(intervals.at(-1), 180);
  assert.ok(p.srs.ease <= 3);
});

test('ошибка возвращает вопрос через 10 минут и снижает ease, но не ниже 1,3', () => {
  let p = answer(answer({}, true, T0), true, T0 + DAY);
  p = answer(p, false, T0 + 4 * DAY);
  assert.equal(p.srs.interval, 0);
  assert.equal(p.srs.due, T0 + 4 * DAY + 10 * 60000);
  for (let i = 0; i < 10; i++) p = answer(p, false, T0 + 5 * DAY);
  assert.equal(p.srs.ease, 1.3);
  // После ошибки снова с 1 дня.
  p = answer(p, true, T0 + 6 * DAY);
  assert.equal(p.srs.interval, 1);
});

test('верный ответ раньше срока не растит интервал (зубрёжка подряд)', () => {
  let p = answer(answer({}, true, T0), true, T0 + DAY); // интервал 3
  assert.equal(p.srs.interval, 3);
  const early = answer(p, true, T0 + DAY + 3600000);
  assert.equal(early.srs.interval, 3);
  assert.equal(early.srs.due, T0 + DAY + 3600000 + 3 * DAY);
  const onTime = answer(p, true, p.srs.due);
  assert.equal(onTime.srs.interval, 8);
});

test('старая статистика без расписания переводится по серии верных ответов', () => {
  assert.equal(R.stateOf({ attempts: 0 }), null);
  assert.equal(R.dueAt({ attempts: 3, streak: 0, last: 'wrong', lastAt: T0 }), T0);
  assert.equal(R.dueAt({ attempts: 3, streak: 1, last: 'correct', lastAt: T0 }), T0 + DAY);
  assert.equal(R.dueAt({ attempts: 3, streak: 2, last: 'correct', lastAt: T0 }), T0 + 3 * DAY);
  assert.equal(R.dueAt({ attempts: 9, streak: 9, last: 'correct', lastAt: T0 }), T0 + 30 * DAY);
  // Повреждённое расписание игнорируется.
  assert.equal(R.dueAt({ attempts: 1, streak: 1, last: 'correct', lastAt: T0, srs: { interval: -1, ease: 9, due: 'x' } }), T0 + DAY);
  // Следующий верный ответ продолжает лестницу, а не начинает заново.
  assert.equal(R.next({ attempts: 4, streak: 2, last: 'correct', lastAt: T0 }, true, T0 + 3 * DAY).interval, 8);
});

test('«на сегодня» — до конца местных суток; самые просроченные первыми', () => {
  const late = new Date(2026, 11, 5, 23, 30).getTime();
  const items = ['a', 'b', 'c', 'd', 'e'];
  const progress = {
    a: { attempts: 1, srs: { interval: 1, ease: 2.5, due: T0 - 2 * DAY } },
    b: { attempts: 1, srs: { interval: 1, ease: 2.5, due: late } },
    c: { attempts: 1, srs: { interval: 3, ease: 2.5, due: T0 + DAY } },
    d: { attempts: 0 },
    e: { attempts: 1, srs: { interval: 1, ease: 2.5, due: T0 - DAY } },
  };
  assert.deepEqual(R.dueList(items, (id) => progress[id], T0), ['a', 'e', 'b']);
  assert.ok(R.isDue(progress.b, T0));
  assert.ok(!R.isDue(progress.c, T0));
  assert.deepEqual(R.summary(progress, T0), { due: 3, tomorrow: 1, studied: 4 });
  assert.deepEqual(R.summary(null, T0), { due: 0, tomorrow: 0, studied: 0 });
  assert.equal(R.endOfDay(T0), new Date(2026, 11, 6, 0, 0, 0).getTime());
});

test('«Считаю выученным» откладывает повтор минимум на 3 дня и не укорачивает длинный интервал', () => {
  const afterWrong = answer(answer({}, true, T0), false, T0 + DAY);
  const m = R.mastered({ ...afterWrong, streak: 2, last: 'correct' }, T0 + DAY);
  assert.equal(m.interval, 3);
  assert.equal(m.due, T0 + 4 * DAY);
  assert.equal(m.ease, afterWrong.srs.ease);
  const long = { attempts: 5, streak: 5, last: 'correct', lastAt: T0, srs: { interval: 40, ease: 2.6, due: T0 + 40 * DAY } };
  assert.deepEqual(R.mastered(long, T0 + DAY), { interval: 40, ease: 2.6, due: T0 + 41 * DAY });
  // Старая запись без расписания тоже получает срок.
  const legacy = R.mastered({ attempts: 1, wrong: 1, streak: 2, last: 'correct', lastAt: T0 }, T0 + DAY);
  assert.equal(legacy.due, T0 + 4 * DAY);
});
