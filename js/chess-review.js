/* «Шахматы»: страница итогов как «Обзор партии» на chess.com.
   Белые — вы, чёрные — тест (коллоквиум). Ходы чёрных — зеркало ваших:
   ваш промах — их удачный ход, ваш точный ответ — их неточность.
   Состав: график оценки (клик — к ходу), тренер с репликой, точность,
   таблица ходов за обе стороны, шуточный «рейтинг партии», фазы
   (дебют / миттельшпиль / эндшпиль — по третям теста), запись ходов
   и пошаговый «Обзор партии» со стрелками ← →.
   Модель строит js/views-study.js; здесь только разметка и поведение. */
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const C = () => window.MedzoChess;

  // Ходы чёрных: как тест «ответил» на ваш ход.
  const MIRROR = { brilliant: 'blunder', great: 'mistake', best: 'inaccuracy', excellent: 'good', good: 'good', inaccuracy: 'excellent', mistake: 'best', blunder: 'great', skip: 'good' };
  // Отмечаемые точками на графике, как на chess.com.
  const NOTABLE = ['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder'];
  const PHASES = ['Дебют', 'Миттельшпиль', 'Эндшпиль'];
  // Значки перехода — SVG: символов ⏮ ⏭ нет во многих шрифтах.
  const NAV_ICONS = { first: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M6 5h2v14H6zM20 5v14l-10-7z"/></svg>', prev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M17 5v14L6 12z"/></svg>', next: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M7 5v14l11-7z"/></svg>', last: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M16 5h2v14h-2zM4 5v14l10-7z"/></svg>' };

  const COMMENTS = {
    brilliant: 'Бриллиантово! Трудный вопрос — и точный ответ.',
    great: 'Замечательный ход: в непростой позиции вы нашли единственно верное.',
    best: 'Лучший ход. Новый вопрос — и сразу в точку.',
    excellent: 'Отличный ход. Вопрос ещё в изучении, но ответ верный.',
    good: 'Хороший ход — этот вопрос вы уже знаете.',
    inaccuracy: 'Неточность: не хватило одной галочки или одна лишняя.',
    mistake: 'Ошибка. Тест получил преимущество.',
    blunder: 'Зевок! Этот вопрос вы уже знали — стоит повторить.',
    skip: 'Ход пропущен — позиция не изменилась.',
  };

  function mirror(moves) { return moves.map((m) => MIRROR[m] || 'good'); }

  // Шуточный «рейтинг партии» по точности: 50% ≈ 750, 90% ≈ 2200, 100% ≈ 2700.
  function rating(acc) {
    if (acc === null || acc === undefined) return null;
    return Math.max(100, Math.min(2850, Math.round((100 + acc * acc * 0.26) / 50) * 50));
  }

  function phaseMove(acc) {
    if (acc === null) return null;
    if (acc >= 95) return 'best';
    if (acc >= 85) return 'excellent';
    if (acc >= 70) return 'good';
    if (acc >= 50) return 'inaccuracy';
    if (acc >= 30) return 'mistake';
    return 'blunder';
  }

  // Трети теста; при 3 ходах и меньше фаз нет.
  function phases(moves) {
    if (moves.length < 3) return [];
    const size = moves.length / 3;
    return PHASES.map((title, i) => {
      const part = moves.slice(Math.round(i * size), Math.round((i + 1) * size));
      return { title, you: phaseMove(C().accuracy(part)), them: phaseMove(C().accuracy(mirror(part))) };
    });
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  function coachSummary(moves) {
    const c = C().counts(moves);
    const acc = C().accuracy(moves);
    const head = C().isMate(moves) ? 'Мат! Ни одного промаха.'
      : acc === null ? 'Партия без оценённых ходов.'
      : acc >= 95 ? 'Великолепная партия!'
      : acc >= 85 ? 'Отличная партия!'
      : acc >= 70 ? 'Хорошая партия.'
      : acc >= 50 ? 'Есть над чем поработать.'
      : 'Тяжёлая партия — разберём ошибки.';
    const parts = [];
    if (c.brilliant) parts.push('вы нашли ' + c.brilliant + ' ' + plural(c.brilliant, 'бриллиантовый ход', 'бриллиантовых хода', 'бриллиантовых ходов'));
    if (c.great) parts.push(c.great + ' ' + plural(c.great, 'замечательный', 'замечательных', 'замечательных'));
    if (c.blunder) parts.push('зевков: ' + c.blunder + ' — это вопросы, которые вы уже знали');
    else if (c.mistake) parts.push('ошибок: ' + c.mistake);
    if (!c.blunder && !c.mistake && c.inaccuracy) parts.push('неточностей: ' + c.inaccuracy);
    const tail = parts.length ? ' ' + parts[0].charAt(0).toUpperCase() + parts.join(', ').slice(1) + '.' : '';
    return head + tail;
  }

  function evals(moves) {
    const out = [0];
    moves.forEach((_, i) => out.push(C().evaluate(moves.slice(0, i + 1))));
    return out;
  }

  // График: белая область снизу — ваше преимущество; точки — заметные ходы.
  function graphHtml(model) {
    const ev = evals(model.moves.map((m) => m.move));
    const n = model.moves.length;
    const y = (e) => (100 - C().whiteShare(e)).toFixed(2);
    const pts = ev.map((e, i) => (i / n * 1000).toFixed(1) + ',' + y(e)).join(' ');
    const points = model.moves.map((m, i) => {
      const left = ((i + 1) / n * 100).toFixed(3);
      return '<button type="button" class="cr-graph__pt cr-graph__pt--' + m.move + (NOTABLE.indexOf(m.move) !== -1 ? ' is-notable' : '') + '" style="left:' + left + '%; --y:' + y(ev[i + 1]) + '%; --w:' + (100 / n).toFixed(3) + '%"' +
        ' data-cr-go="' + i + '" aria-label="Ход ' + (i + 1) + ': ' + esc(C().MOVES[m.move].label) + ', оценка ' + C().evalLabel(ev[i + 1]) + '"></button>';
    }).join('');
    return '<div class="cr-graph" role="group" aria-label="График оценки по ходам">' +
      '<svg class="cr-graph__svg" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<polygon class="cr-graph__area" points="0,100 ' + pts + ' 1000,100"></polygon>' +
      '<line class="cr-graph__mid" x1="0" y1="50" x2="1000" y2="50"></line></svg>' + points + '</div>';
  }

  function movesHtml(model) {
    return '<ol class="cr-moves" aria-label="Запись ходов">' + model.moves.map((m, i) =>
      '<li><button type="button" class="cr-moves__item cr-moves__item--' + m.move + '" data-cr-go="' + i + '">' +
      '<span class="cr-moves__n">' + (i + 1) + '.</span>' + C().markHtml(m.move, true) +
      '<span class="cr-moves__q">№ ' + esc(m.num) + '</span></button></li>').join('') + '</ol>';
  }

  function box(value, dark) {
    return '<span class="cr-box' + (dark ? ' cr-box--dark' : '') + '">' + (value === null || value === undefined ? '—' : esc(value)) + '</span>';
  }

  function summaryHtml(model) {
    const moves = model.moves.map((m) => m.move);
    const theirs = mirror(moves);
    const you = C().counts(moves);
    const them = C().counts(theirs);
    const accYou = C().accuracy(moves);
    const accThem = C().accuracy(theirs);
    const ph = phases(moves);
    const fmt = (a) => (a === null ? null : a.toFixed(1).replace('.', ','));
    return '<div class="cr-summary">' +
      '<div class="cr-players"><span></span>' +
      '<span class="cr-player"><span class="cr-avatar" aria-hidden="true">♔</span><b>' + esc(model.player) + '</b></span>' +
      '<span class="cr-player"><span class="cr-avatar cr-avatar--dark" aria-hidden="true">♚</span><b title="' + esc(model.opponentFull || model.opponent) + '">' + esc(model.opponent) + '</b></span></div>' +
      '<div class="cr-row cr-row--acc"><span>Точность</span>' + box(fmt(accYou)) + box(fmt(accThem), true) + '</div>' +
      '<table class="cr-table"><caption class="visually-hidden">Ходы по типам: вы и тест</caption>' +
      '<thead class="visually-hidden"><tr><th scope="col">Ход</th><th scope="col">' + esc(model.player) + '</th><th scope="col">Тест</th></tr></thead><tbody>' +
      C().ORDER.map((id) => '<tr class="cr-table__row cr-table__row--' + id + (you[id] || them[id] ? '' : ' is-empty') + '">' +
        '<th scope="row">' + C().markHtml(id, false, true) + '</th><td>' + you[id] + '</td><td>' + them[id] + '</td></tr>').join('') +
      '</tbody></table>' +
      '<div class="cr-row cr-row--rating"><span>Рейтинг партии <small>шуточный</small></span>' + box(rating(accYou)) + box(rating(accThem), true) + '</div>' +
      (ph.length ? '<div class="cr-phases">' + ph.map((p) =>
        '<div class="cr-row"><span>' + p.title + '</span><span class="cr-phase">' + (p.you ? C().markHtml(p.you, true) : '—') + '</span><span class="cr-phase">' + (p.them ? C().markHtml(p.them, true) : '—') + '</span></div>').join('') + '</div>' : '') +
      '<button type="button" class="cr-start" data-cr-start>Начать обзор</button>' +
      (model.actions ? '<div class="cr-actions">' + model.actions + '</div>' : '') +
      '</div>';
  }

  function stepBoardHtml(model, i) {
    const m = model.moves[i];
    const wrong = !C().MOVES[m.move].good;
    return '<article class="cr-view__card">' + C().stampHtml(m.move) +
      '<p class="cr-view__meta">Ход ' + (i + 1) + ' из ' + model.moves.length + ' · вопрос № ' + esc(m.num) + '</p>' +
      '<h3 class="cr-view__q">' + esc(m.text) + '</h3><ul class="cr-view__options">' +
      m.options.map((o) => '<li class="cr-opt' + (o.correct && o.selected ? ' is-ok' : o.correct ? ' is-missed' : o.selected ? ' is-bad' : '') + '">' +
        '<span class="cr-opt__n">' + o.number + '</span><span>' + esc(o.text) + '</span>' +
        (o.correct && o.selected ? '<b>верно</b>' : o.correct ? '<b>лучший ход</b>' : o.selected ? '<b>ваш ход</b>' : '') + '</li>').join('') +
      '</ul>' + (wrong ? '<p class="cr-view__best">Лучший ход был: <b>' + esc(m.best) + '</b></p>' : '') + '</article>';
  }

  function stepPanelHtml(model, i) {
    const m = model.moves[i];
    const ev = evals(model.moves.map((x) => x.move));
    const n = model.moves.length;
    return '<div class="cr-step__mark">' + C().markHtml(m.move) + '<span class="cr-step__eval">' + C().evalLabel(ev[i + 1]) + '</span></div>' +
      '<div class="cr-nav" role="group" aria-label="Переход по ходам">' +
      '<button type="button" data-cr-nav="first" aria-label="К первому ходу"' + (i === 0 ? ' disabled' : '') + '>' + NAV_ICONS.first + '</button>' +
      '<button type="button" data-cr-nav="prev" aria-label="Предыдущий ход"' + (i === 0 ? ' disabled' : '') + '>' + NAV_ICONS.prev + '</button>' +
      '<button type="button" data-cr-nav="next" aria-label="Следующий ход"' + (i === n - 1 ? ' disabled' : '') + '>' + NAV_ICONS.next + '</button>' +
      '<button type="button" data-cr-nav="last" aria-label="К последнему ходу"' + (i === n - 1 ? ' disabled' : '') + '>' + NAV_ICONS.last + '</button></div>' +
      '<p class="cr-step__hint">Стрелки ← → на клавиатуре, Esc — назад к итогам</p>' +
      '<button type="button" class="cr-back" data-cr-close>← К итогам партии</button>';
  }

  let current = null;

  function html(model) {
    current = model;
    if (!model || !model.moves.length) return '';
    return '<section class="cr" aria-labelledby="crTitle">' +
      '<div class="cr__graph">' + graphHtml(model) + '</div>' +
      '<div class="cr__view" hidden></div>' +
      '<div class="cr__moves">' + movesHtml(model) + '</div>' +
      '<aside class="cr__panel">' +
      '<h2 class="cr__title" id="crTitle"><span aria-hidden="true">★</span> Обзор партии</h2>' +
      '<div class="cr-coach"><span class="cr-coach__avatar" aria-hidden="true">♞</span><p class="cr-coach__bubble" aria-live="polite">' + esc(coachSummary(model.moves.map((m) => m.move))) + '</p></div>' +
      summaryHtml(model) +
      '<div class="cr-step" hidden></div>' +
      '</aside></section>';
  }

  function mount(root, cleanup) {
    const el = root && root.querySelector('.cr');
    const model = current;
    if (!el || !model || !model.moves.length) return;
    const view = el.querySelector('.cr__view');
    const step = el.querySelector('.cr-step');
    const summary = el.querySelector('.cr-summary');
    const bubble = el.querySelector('.cr-coach__bubble');
    const summaryText = bubble.textContent;
    let index = -1;

    function mark(i) {
      el.querySelectorAll('[data-cr-go]').forEach((b) => {
        const on = Number(b.getAttribute('data-cr-go')) === i;
        b.classList.toggle('is-current', on);
        if (b.classList.contains('cr-moves__item')) b.setAttribute('aria-current', on ? 'step' : 'false');
      });
    }

    function open(i, focusNav) {
      index = Math.max(0, Math.min(model.moves.length - 1, i));
      el.classList.add('is-reviewing');
      summary.hidden = true;
      view.hidden = false;
      step.hidden = false;
      view.innerHTML = stepBoardHtml(model, index);
      step.innerHTML = stepPanelHtml(model, index);
      bubble.textContent = COMMENTS[model.moves[index].move] || '';
      mark(index);
      const item = el.querySelector('.cr-moves__item.is-current');
      if (item && item.scrollIntoView) item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const top = el.getBoundingClientRect().top;
      if (top < 0 && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
      if (focusNav) {
        const btn = step.querySelector('[data-cr-nav="' + focusNav + '"]:not([disabled])') || step.querySelector('[data-cr-nav]:not([disabled])');
        if (btn) btn.focus();
      }
    }

    function close() {
      index = -1;
      el.classList.remove('is-reviewing');
      summary.hidden = false;
      view.hidden = true;
      step.hidden = true;
      view.innerHTML = '';
      step.innerHTML = '';
      bubble.textContent = summaryText;
      mark(-1);
      const start = el.querySelector('[data-cr-start]');
      if (start) start.focus();
    }

    el.addEventListener('click', (e) => {
      const go = e.target.closest('[data-cr-go]');
      if (go) { open(Number(go.getAttribute('data-cr-go'))); return; }
      if (e.target.closest('[data-cr-start]')) { open(0, 'next'); return; }
      if (e.target.closest('[data-cr-close]')) { close(); return; }
      const nav = e.target.closest('[data-cr-nav]');
      if (!nav || index < 0) return;
      const to = { first: 0, prev: index - 1, next: index + 1, last: model.moves.length - 1 }[nav.getAttribute('data-cr-nav')];
      open(to, nav.getAttribute('data-cr-nav'));
    });

    const onKey = (e) => {
      if (index < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: model.moves.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); if (to >= 0 && to < model.moves.length) open(to, e.key === 'ArrowLeft' ? 'prev' : 'next'); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    };
    document.addEventListener('keydown', onKey);
    if (typeof cleanup === 'function') cleanup(() => document.removeEventListener('keydown', onKey));
  }

  window.MedzoChessReview = { MIRROR, rating, phaseMove, phases, coachSummary, evals, mirror, html, mount };
})();
