/* Интервальное повторение тестов под подготовку к коллоквиуму.
 *
 * К коллоквиуму обычно готовятся за 1–2 недели (максимум за 3), поэтому
 * интервалы короткие: верный ответ отправляет вопрос по лесенке
 * 1 → 2 → 4 → 7 дней, дальше — раз в неделю. За две недели выученный вопрос
 * встречается 5 раз (дни 0, 1, 3, 7, 14), ни один не «уезжает» за дату
 * коллоквиума.
 *
 * Состояние хранится в записи прогресса вопроса: progress[qid].srs =
 * { interval: дни, due: мс }. Запись синхронизируется целиком, поэтому
 * сервер менять не нужно.
 *
 * Правила:
 *  - верно, когда вопрос «на сегодня» или просрочен: следующая ступень лесенки;
 *  - верно раньше (срок ещё не сегодня): интервал не растёт — зубрёжка
 *    одного вопроса подряд не перескакивает ступени;
 *  - неверно: повтор через 10 минут, лесенка начинается заново с 1 дня;
 *  - «Считаю выученным» (mastered) — повтор не раньше чем через 4 дня.
 * Для вопросов, отвеченных до появления расписания, срок выводится из серии
 * верных ответов: 0 → сразу, 1 → 1 день, 2 → 2, 3 → 4, 4+ → 7.
 *
 * «Пора повторить» — всё, чей срок наступает до конца текущих местных суток.
 *
 * Дневная порция. Повторение должно занимать 5–30 минут, а не «весь долг
 * разом»: после перерыва или переноса старой статистики в очереди бывают
 * сотни вопросов. Поэтому «на сегодня» — не больше DAILY_LIMIT разных
 * вопросов (≈ 20 минут при SECONDS_PER_QUESTION), остальное ждёт следующих
 * дней. Первыми идут вопросы с последней ошибкой, потом самые «хрупкие»
 * (короткий интервал), потом самые просроченные. Вопрос, который сегодня
 * уже повторяли (srs.rev — конец суток повтора), лимит больше не тратит:
 * ошибка вернёт его через 10 минут вне очереди. После порции можно взять
 * ещё одну (extra). */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const RELEARN = 10 * 60000;
  const STEPS = [1, 2, 4, 7];
  const MAX_INTERVAL = STEPS[STEPS.length - 1];
  const LADDER = [0, 1, 2, 4, 7];
  const MASTERED = 4;
  const DAILY_LIMIT = 50;
  const SECONDS_PER_QUESTION = 24;

  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  function validState(s) {
    return !!s && typeof s === 'object' && num(s.interval) && s.interval >= 0 && s.interval <= MAX_INTERVAL &&
      num(s.due) && s.due >= 0;
  }

  /** Конец текущих местных суток. */
  function endOfDay(now) {
    const d = new Date(num(now) ? now : Date.now());
    d.setHours(24, 0, 0, 0);
    return d.getTime();
  }

  /** Текущее состояние вопроса: сохранённое или выведенное из старой статистики. */
  function stateOf(p) {
    if (!p || !p.attempts) return null;
    if (validState(p.srs)) return { interval: p.srs.interval, due: p.srs.due };
    const lastAt = num(p.lastAt) ? p.lastAt : 0;
    const streak = p.last === 'wrong' ? 0 : Math.max(0, Math.floor(p.streak || 0));
    const interval = LADDER[Math.min(streak, LADDER.length - 1)];
    return { interval, due: lastAt + interval * DAY };
  }

  /** Следующая ступень после interval дней. */
  function stepAfter(interval) {
    return STEPS.find((d) => d > interval) || MAX_INTERVAL;
  }

  /** Состояние после ответа. p — прогресс ДО учёта этого ответа. */
  function next(p, correct, now) {
    const t = num(now) ? now : Date.now();
    const s = stateOf(p), today = endOfDay(t);
    // Повтор — ответ на вопрос, который был «на сегодня» (или уже повторялся сегодня).
    const rev = (s && s.due < today) || (p && p.srs && p.srs.rev === today) ? { rev: today } : {};
    if (!correct) return { interval: 0, due: t + RELEARN, ...rev };
    // Срок ещё не сегодня — ответ засчитывается, но ступень не растёт.
    const early = !!s && s.due >= today;
    const interval = early ? Math.max(STEPS[0], s.interval) : stepAfter(s ? s.interval : 0);
    return { interval, due: t + interval * DAY, ...rev };
  }

  /** «Считаю выученным» в разделе ошибок: повтор не раньше чем через 4 дня,
   *  накопленный интервал не теряется. */
  function mastered(p, now) {
    const t = num(now) ? now : Date.now();
    const s = stateOf(p) || { interval: 0, due: t };
    const interval = Math.min(MAX_INTERVAL, Math.max(MASTERED, s.interval));
    const rev = p && p.srs && num(p.srs.rev) ? { rev: p.srs.rev } : {};
    return { interval, due: Math.max(s.due, t + interval * DAY), ...rev };
  }

  function dueAt(p) { const s = stateOf(p); return s ? s.due : null; }
  function isDue(p, now) { const due = dueAt(p); return due !== null && due < endOfDay(now); }

  /** Вопросы «на сегодня», самые просроченные первыми. */
  function dueList(items, progressOf, now) {
    const limit = endOfDay(now);
    return items
      .map((item) => ({ item, due: dueAt(progressOf(item)) }))
      .filter((x) => x.due !== null && x.due < limit)
      .sort((a, b) => a.due - b.due)
      .map((x) => x.item);
  }

  /** Примерная длительность повторения n вопросов, в минутах. */
  function minutesFor(n) { return n > 0 ? Math.max(1, Math.round(n * SECONDS_PER_QUESTION / 60)) : 0; }

  /** Дневная порция: { items, due (размер порции), queue (всего пора повторить),
   *  backlog (ждут следующих дней), reviewed (повторено сегодня), tomorrow, studied, minutes }.
   *  opts.extra — ещё одна порция сверх дневной (кто хочет разобрать очередь быстрее). */
  function plan(items, progressOf, now, opts) {
    const t = num(now) ? now : Date.now();
    const today = endOfDay(t);
    const relearn = [], rest = [];
    let reviewed = 0, tomorrow = 0, studied = 0;
    for (const item of items) {
      const p = progressOf(item), s = stateOf(p);
      if (!s) continue;
      studied++;
      const again = !!(p.srs && p.srs.rev === today);
      if (again) reviewed++;
      if (s.due >= today) { if (s.due < today + DAY) tomorrow++; continue; }
      (again ? relearn : rest).push({ item, s, wrong: p.last === 'wrong' });
    }
    relearn.sort((a, b) => a.s.due - b.s.due);
    rest.sort((a, b) => (b.wrong - a.wrong) || (a.s.interval - b.s.interval) || (a.s.due - b.s.due));
    const quota = opts && opts.extra ? DAILY_LIMIT : Math.max(0, DAILY_LIMIT - reviewed);
    const taken = rest.slice(0, quota);
    const portion = relearn.concat(taken);
    return {
      items: portion.map((x) => x.item), due: portion.length, queue: relearn.length + rest.length,
      backlog: rest.length - taken.length, reviewed, tomorrow, studied, minutes: minutesFor(portion.length)
    };
  }

  /** Сводка по словарю прогресса { qid: p } — для баз, которые сейчас не открыты. */
  function summary(progress, now, opts) {
    const map = progress && typeof progress === 'object' ? progress : {};
    const out = plan(Object.keys(map), (k) => map[k], now, opts);
    delete out.items;
    return out;
  }

  const api = { next, mastered, stateOf, dueAt, isDue, dueList, plan, summary, minutesFor, endOfDay, DAY, RELEARN, STEPS, LADDER, MAX_INTERVAL, DAILY_LIMIT, SECONDS_PER_QUESTION };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MedzoReview = api;
})(typeof window !== 'undefined' ? window : globalThis);
