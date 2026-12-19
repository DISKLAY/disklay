/* Оценки ходов для оформления «Шахматы» — как в разборе партии на chess.com.
   Ответ на вопрос — ход. Оценка зависит только от истории ответов на этот вопрос
   (состояние ДО ответа), без учёта времени:
     !!  Бриллиантовый — верно там, где раньше ошибались 2+ раза,
                         или верно с первой попытки при 4 правильных вариантах (~10% вопросов);
     !   Замечательный — исправлена прошлая ошибка (в прошлый раз было неверно)
                         или верно с первой попытки при 3 правильных вариантах;
     ★   Лучший        — новый вопрос, верно с первой попытки;
     👍  Отличный      — верно, вопрос ещё в изучении (значок — SVG, эмодзи есть не везде);
     ✓   Хороший       — верно, вопрос уже освоен (ожидаемый ход);
     ?!  Неточность    — почти: одна лишняя или одна пропущенная галочка;
     ?   Ошибка        — мимо;
     ??  Зевок         — ошибка в освоенном вопросе (2+ раза подряд верно);
     …   Пропуск хода  — «Пропустить»: шкала не двигается.
   Оценки пишутся всегда (entry.move), а показываются только в «Шахматах». */
(function () {
  'use strict';

  const MOVES = {
    brilliant: { symbol: '!!', label: 'Бриллиантовый ход', short: 'Бриллиантовый', weight: 1.6, accuracy: 100, good: true },
    great: { symbol: '!', label: 'Замечательный ход', short: 'Замечательный', weight: 1.1, accuracy: 100, good: true },
    best: { symbol: '★', label: 'Лучший ход', short: 'Лучший', weight: 0.9, accuracy: 100, good: true },
    excellent: { symbol: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" focusable="false"><path d="M2 21h4V9H2v12zm20-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L13.17 1 6.59 7.59C6.22 7.95 6 8.45 6 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>', label: 'Отличный ход', short: 'Отличный', weight: 0.6, accuracy: 90, good: true },
    good: { symbol: '✓', label: 'Хороший ход', short: 'Хороший', weight: 0.35, accuracy: 80, good: true },
    inaccuracy: { symbol: '?!', label: 'Неточность', short: 'Неточность', weight: -0.5, accuracy: 50, good: false },
    mistake: { symbol: '?', label: 'Ошибка', short: 'Ошибка', weight: -1, accuracy: 20, good: false },
    blunder: { symbol: '??', label: 'Зевок', short: 'Зевок', weight: -2, accuracy: 0, good: false },
    skip: { symbol: '…', label: 'Пропуск хода', short: 'Пропуск', weight: 0, accuracy: null, good: false },
  };
  const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'skip'];
  const CHECK_EVERY = 5;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function classify(opts) {
    const before = opts.before || {};
    const answers = (opts.answers || []).slice().sort((a, b) => a - b);
    const selected = (opts.selected || []).slice().sort((a, b) => a - b);
    if (opts.skipped || !selected.length) return 'skip';
    const attempts = before.attempts || 0;
    const streak = before.streak || 0;
    const correct = answers.length === selected.length && answers.every((a, i) => a === selected[i]);
    if (correct) {
      if ((before.wrong || 0) >= 2 || (!attempts && answers.length >= 4)) return 'brilliant';
      if (before.last === 'wrong' || (!attempts && answers.length === 3)) return 'great';
      if (!attempts) return 'best';
      if (streak >= 2) return 'good';
      return 'excellent';
    }
    if (streak >= 2) return 'blunder';
    const missed = answers.filter((a) => selected.indexOf(a) === -1).length;
    const extra = selected.filter((s) => answers.indexOf(s) === -1).length;
    if (answers.length >= 2 && missed + extra === 1) return 'inaccuracy';
    return 'mistake';
  }

  // Серия верных ходов подряд; пропуск и ошибка её обрывают. Каждые 5 — «Шах!».
  function nextRun(run, move) {
    return MOVES[move] && MOVES[move].good ? (run || 0) + 1 : 0;
  }
  const isCheck = (run) => run > 0 && run % CHECK_EVERY === 0;

  function evaluate(moves) {
    const total = moves.reduce((sum, m) => sum + (MOVES[m] ? MOVES[m].weight : 0), 0);
    return Math.max(-9.9, Math.min(9.9, Math.round(total * 10) / 10));
  }
  // Доля белых в шкале: как на chess.com, полностью шкала не заливается.
  function whiteShare(ev) {
    return Math.round(Math.max(4, Math.min(96, 50 + 50 * Math.tanh(ev / 4))) * 10) / 10;
  }
  function evalLabel(ev) {
    if (!ev) return '0.0';
    return (ev > 0 ? '+' : '−') + Math.abs(ev).toFixed(1);
  }
  function accuracy(moves) {
    const rated = moves.filter((m) => MOVES[m] && MOVES[m].accuracy !== null);
    if (!rated.length) return null;
    return Math.round(rated.reduce((s, m) => s + MOVES[m].accuracy, 0) / rated.length);
  }
  function counts(moves) {
    const out = {};
    ORDER.forEach((id) => { out[id] = 0; });
    moves.forEach((m) => { if (m in out) out[m] += 1; });
    return out;
  }
  // «Мат»: партия от 5 ходов без ошибок, неточностей и пропусков.
  function isMate(moves) {
    return moves.length >= CHECK_EVERY && moves.every((m) => MOVES[m] && MOVES[m].good);
  }

  function active() {
    return typeof document !== 'undefined' && document.documentElement.getAttribute('data-accent') === 'chess';
  }

  // compact — только значок (название для чтецов), short — короткое название («Лучший» вместо «Лучший ход»).
  function markHtml(move, compact, short) {
    const m = MOVES[move];
    if (!m) return '';
    return '<span class="move-mark move-mark--' + move + (compact ? ' move-mark--compact' : '') + '" title="' + esc(m.label) + '">' +
      '<b class="move-mark__icon" aria-hidden="true">' + m.symbol + '</b>' +
      (compact ? '<span class="visually-hidden">' + esc(m.label) + '</span>' : '<span class="move-mark__label">' + esc(short ? m.short : m.label) + '</span>') +
      '</span>';
  }

  // Крупный значок в углу карточки вопроса, как значок хода на фигуре в chess.com.
  // Для экранных чтецов — скрыт: название хода произносится в блоке «Верно / Неверно».
  function stampHtml(move) {
    const m = MOVES[move];
    if (!m) return '';
    return '<span class="move-stamp move-mark--' + move + '" aria-hidden="true" title="' + esc(m.label) + '"><b class="move-mark__icon">' + m.symbol + '</b></span>';
  }

  function barHtml(moves, fromShare) {
    const ev = evaluate(moves);
    const share = whiteShare(ev);
    const start = typeof fromShare === 'number' ? fromShare : share;
    const side = ev > 0 ? 'в вашу пользу' : ev < 0 ? 'не в вашу пользу' : 'равная позиция';
    return '<div class="eval-bar' + (ev < 0 ? ' is-behind' : '') + '" role="img" aria-label="Шкала преимущества: ' + evalLabel(ev) + ', ' + side + '">' +
      '<span class="eval-bar__white" style="--eval: ' + start + '%" data-to="' + share + '%"></span>' +
      '<span class="eval-bar__score" aria-hidden="true">' + evalLabel(ev) + '</span></div>';
  }

  window.MedzoChess = { MOVES, ORDER, CHECK_EVERY, classify, nextRun, isCheck, evaluate, whiteShare, evalLabel, accuracy, counts, isMate, active, markHtml, stampHtml, barHtml };
})();
