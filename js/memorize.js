/* Режим заучивания: карусель вопросов внутри одного сеанса тренировки.
 *
 *  - В работе до SIZE вопросов из выбранных. Выученный вопрос уходит,
 *    его место занимает следующий из выбранных.
 *  - Верно с первого показа — выучен сразу. После ошибки нужно NEED верных
 *    ответов подряд; новая ошибка снова требует NEED.
 *  - После ошибки вопрос возвращается через WRONG_GAP других карточек,
 *    после верного ответа (если нужен ещё один) — через RIGHT_GAP.
 *  - Новые закончились, а ждущим возвращаться рано — показываем уже выученные
 *    «на прокрутку» (дольше всех не показанные). Ошибка на таком вопросе снова
 *    делает его невыученным. Вопросы сверх выбранных не добавляются.
 *  - Сеанс выучен, когда выучены все выбранные вопросы.
 *
 * Состояние — простой объект (session.memo), который живёт в текущей сессии на
 * устройстве и переживает перезагрузку страницы. Статистику, награды и
 * отрисовку модуль не трогает: это делает экран тренировки. */
(function (root) {
  'use strict';
  const SIZE = 7, NEED = 2, WRONG_GAP = 3, RIGHT_GAP = 5;

  function fill(m) {
    while (m.active.length < SIZE && m.pool.length) {
      const id = m.pool.shift();
      m.active.push(id);
      m.need[id] = 1;
    }
  }

  /** Выбирает следующую карточку и запоминает её в m.current. */
  function next(m) {
    const last = m.current;
    const ready = (id) => (m.readyAt[id] || 0) <= m.turn;
    // 1) Показанные ранее, которым пора вернуться, — самый «просроченный» первым.
    const back = m.active.filter((id) => m.seen[id] && ready(id) && id !== last)
      .sort((a, b) => (m.readyAt[a] || 0) - (m.readyAt[b] || 0));
    // 2) Новые — в порядке выбора.
    const fresh = m.active.filter((id) => !m.seen[id]);
    let id = back[0] || fresh[0] || null, filler = false;
    if (!id) {
      // 3) Ждущим рано — прокручиваем выученные, дольше всех не показанные.
      const old = m.learned.filter((x) => x !== last).sort((a, b) => (m.lastAt[a] || 0) - (m.lastAt[b] || 0));
      if (old.length && m.active.length) { id = old[0]; filler = true; }
      else {
        // 4) Показать больше некого — ближайший из ждущих (последним — тот же вопрос).
        const wait = m.active.slice().sort((a, b) => (m.readyAt[a] || 0) - (m.readyAt[b] || 0));
        id = wait.find((x) => x !== last) || wait[0] || null;
      }
    }
    m.current = id;
    m.filler = filler;
    m.answered = false;
    m.last = null;
    return id;
  }

  function create(ids) {
    const m = { pool: ids.slice(), active: [], learned: [], need: {}, errors: {}, readyAt: {}, lastAt: {}, seen: {},
      turn: 0, repeats: 0, current: null, filler: false, answered: false, last: null };
    fill(m);
    next(m);
    return m;
  }

  /** true — вопрос показан не впервые в сеансе (повтор или прокрутка). */
  function isRepeat(m, id) { return !!m.seen[id]; }

  /**
   * Учитывает ответ на текущую карточку. Возвращает итог для подсказки:
   * state: 'learned' | 'again' (верно, нужен ещё один) | 'wrong' | 'kept' (прокрутка верно);
   * gap — через сколько карточек вернётся; earned — выучен после ошибки (для награды).
   */
  function answer(m, id, correct) {
    if (!m || m.answered || id !== m.current) return null;
    const repeat = !!m.seen[id], filler = m.filler;
    m.seen[id] = true;
    m.turn += 1;
    m.lastAt[id] = m.turn;
    if (repeat) m.repeats += 1;
    let result;
    if (!correct) {
      m.errors[id] = (m.errors[id] || 0) + 1;
      m.need[id] = NEED;
      m.readyAt[id] = m.turn + WRONG_GAP;
      if (filler) {
        m.learned = m.learned.filter((x) => x !== id);
        m.active.push(id);
      }
      result = { state: 'wrong', gap: WRONG_GAP };
    } else if (filler) {
      result = { state: 'kept' };
    } else {
      m.need[id] = Math.max(0, (m.need[id] || 1) - 1);
      if (m.need[id]) {
        m.readyAt[id] = m.turn + RIGHT_GAP;
        result = { state: 'again', gap: RIGHT_GAP };
      } else {
        m.active = m.active.filter((x) => x !== id);
        if (!m.learned.includes(id)) m.learned.push(id);
        fill(m);
        result = { state: 'learned', earned: !!m.errors[id] };
      }
    }
    m.answered = true;
    m.last = result;
    return result;
  }

  /** Убирает вопросы, которых больше нет в базе; при необходимости выбирает новую карточку. */
  function prune(m, has) {
    m.pool = m.pool.filter(has);
    m.active = m.active.filter(has);
    m.learned = m.learned.filter(has);
    fill(m);
    if (m.current && !has(m.current)) next(m);
    else if (!m.current && !done(m)) next(m);
  }

  function done(m) { return !m.pool.length && !m.active.length; }

  function stats(m) {
    const hard = Object.keys(m.errors).filter((id) => m.errors[id] > 0).sort((a, b) => m.errors[b] - m.errors[a]);
    return { learned: m.learned.length, active: m.active.length, left: m.pool.length, repeats: m.repeats, hard };
  }

  function valid(m) {
    return !!m && typeof m === 'object' && Array.isArray(m.pool) && Array.isArray(m.active) && Array.isArray(m.learned) &&
      ['need', 'errors', 'readyAt', 'lastAt', 'seen'].every((f) => m[f] && typeof m[f] === 'object') && Number.isFinite(m.turn);
  }

  const api = { create, next, answer, isRepeat, prune, done, stats, valid, SIZE, NEED, WRONG_GAP, RIGHT_GAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MedzoMemorize = api;
})(typeof window !== 'undefined' ? window : globalThis);
