/* Интервальное повторение тестов (упрощённый SM-2).
 *
 * Состояние хранится в записи прогресса вопроса: progress[qid].srs =
 * { interval: дни, ease: множитель, due: мс }. Запись синхронизируется
 * целиком, поэтому сервер менять не нужно.
 *
 * Правила:
 *  - верно: интервал 1 → 3 → interval × ease (до 180 дней), ease +0,05 (≤ 3);
 *  - верно раньше срока (больше чем за 12 ч): интервал не растёт — зубрёжка
 *    одного вопроса подряд не отправляет его на полгода;
 *  - неверно: повтор через 10 минут, интервал 0, ease −0,2 (≥ 1,3).
 * Для вопросов, отвеченных до появления расписания, срок выводится из серии
 * верных ответов: 0 → сразу, 1 → 1 день, 2 → 3, 3 → 7, 4 → 14, 5+ → 30.
 *
 * «Считаю выученным» (mastered) — повтор не раньше чем через 3 дня.
 *
 * «На сегодня» — всё, чей срок наступает до конца текущих местных суток. */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const RELEARN = 10 * 60000;
  const EARLY = 12 * 3600000;
  const MAX_INTERVAL = 180;
  const LADDER = [0, 1, 3, 7, 14, 30];
  const START_EASE = 2.5;

  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  function validState(s) {
    return !!s && typeof s === 'object' && num(s.interval) && s.interval >= 0 && s.interval <= MAX_INTERVAL &&
      num(s.ease) && s.ease >= 1.3 && s.ease <= 3 && num(s.due) && s.due >= 0;
  }

  /** Текущее состояние вопроса: сохранённое или выведенное из старой статистики. */
  function stateOf(p) {
    if (!p || !p.attempts) return null;
    if (validState(p.srs)) return p.srs;
    const lastAt = num(p.lastAt) ? p.lastAt : 0;
    const streak = p.last === 'wrong' ? 0 : Math.max(0, Math.floor(p.streak || 0));
    const interval = LADDER[Math.min(streak, LADDER.length - 1)];
    return { interval, ease: START_EASE, due: lastAt + interval * DAY };
  }

  /** Состояние после ответа. p — прогресс ДО учёта этого ответа. */
  function next(p, correct, now) {
    const t = num(now) ? now : Date.now();
    const s = stateOf(p) || { interval: 0, ease: START_EASE, due: t };
    if (!correct) return { interval: 0, ease: round(Math.max(1.3, s.ease - 0.2)), due: t + RELEARN };
    let interval;
    if (p && p.attempts && t < s.due - EARLY) interval = Math.max(1, s.interval);
    else if (s.interval < 1) interval = 1;
    else if (s.interval < 3) interval = 3;
    else interval = Math.round(s.interval * s.ease);
    interval = Math.min(MAX_INTERVAL, interval);
    return { interval, ease: round(Math.min(3, s.ease + 0.05)), due: t + interval * DAY };
  }
  function round(x) { return Math.round(x * 100) / 100; }

  /** «Считаю выученным» в разделе ошибок: как после серии из двух верных ответов —
   *  следующий повтор не раньше чем через 3 дня, накопленный интервал не теряется. */
  function mastered(p, now) {
    const t = num(now) ? now : Date.now();
    const s = stateOf(p) || { interval: 0, ease: START_EASE, due: t };
    const interval = Math.min(MAX_INTERVAL, Math.max(LADDER[2], s.interval));
    return { interval, ease: s.ease, due: Math.max(s.due, t + interval * DAY) };
  }

  /** Конец текущих местных суток. */
  function endOfDay(now) {
    const d = new Date(num(now) ? now : Date.now());
    d.setHours(24, 0, 0, 0);
    return d.getTime();
  }

  function dueAt(p) { const s = stateOf(p); return s ? s.due : null; }
  function isDue(p, now) { const due = dueAt(p); return due !== null && due < endOfDay(now); }

  /** Вопросы «на сегодня», самые просроченные первыми. */
  function dueList(items, progressOf, now) {
    return items
      .map((item) => ({ item, due: dueAt(progressOf(item)) }))
      .filter((x) => x.due !== null && x.due < endOfDay(now))
      .sort((a, b) => a.due - b.due)
      .map((x) => x.item);
  }

  /** Сводка по словарю прогресса { qid: p } — для баз, которые сейчас не открыты. */
  function summary(progress, now) {
    const limit = endOfDay(now);
    let due = 0, tomorrow = 0, studied = 0;
    if (progress && typeof progress === 'object') {
      for (const p of Object.values(progress)) {
        const at = dueAt(p);
        if (at === null) continue;
        studied++;
        if (at < limit) due++;
        else if (at < limit + DAY) tomorrow++;
      }
    }
    return { due, tomorrow, studied };
  }

  const api = { next, mastered, stateOf, dueAt, isDue, dueList, summary, endOfDay, DAY, RELEARN, LADDER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MedzoReview = api;
})(typeof window !== 'undefined' ? window : globalThis);
