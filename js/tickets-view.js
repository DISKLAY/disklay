/* Билеты коллоквиумов — общий движок раздела (1 коллоквиум: #/anatomy-tickets,
   2 коллоквиум: #/myology-tickets). Данные и оценки даёт адаптер коллоквиума
   (js/views-anatomy-tickets.js, js/views-myology-tickets.js), разметка и
   поведение одни на оба.
   Три экрана, у каждого свой адрес — кнопка «Назад» телефона работает как ожидается:
     <route>               — все билеты плиткой: состояние каждого видно сразу,
                             поиск по пункту или вопросу, фильтры;
     <route>?n=7           — один билет: пункты практики и вопросы, пункт
                             раскрывается на месте (подсказка, фото, оценка);
     <route>?n=7&mode=drill — проверка по одному пункту, большие кнопки
                             «Повторить / Знаю» внизу экрана, в конце — итог.
   Вход — только из тренировки (лента «Билеты»), в «Теории» билетов нет.
   Ссылка «Ответ в конспекте» несёт ?ticket=N&tickets=<коллоквиум>: конспект
   показывает «← К билету № N», а билет по возвращении раскрывает тот же пункт.

   Адаптер (cfg):
     id, route, label ('1 коллоквиум'), numbers, storageKey, photoSrc(n),
     sourceLink(n) → {href, label} — необязательная ссылка на исходник (PDF),
     intro(count), practicalTask, legendNote, emptyTheory,
     entries(n) → [{ kind: 'p'|'t', n, i, title, ru?, warn?, hint?, hintLabel?,
                     photoKey?, answers?: [{ href, label }], localOnly?, search }],
     markOf(entry), setMark(entry, status) → bool, hasPhoto(entry), openPhoto(entry, opener),
     updatedEvent?, adopt?() → bool (оценки изменились извне). */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;
  const coarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
  const markLabel = m => m === 'known' ? 'знаю' : m === 'again' ? 'повторить' : 'не оценено';
  const norm = s => String(s).toLowerCase().replace(/ё/g, 'е').replace(/[.,:;()«»"]/g, ' ');
  // Адреса разделов известны заранее: конспект может открыться раньше билетов.
  const ROUTES = { 1: '#/anatomy-tickets', 2: '#/myology-tickets' };

  function create(cfg) {
    const NUMBERS = cfg.numbers.slice().sort((a, b) => a - b);

    // --- локально: последний открытый билет
    function readLocal() {
      try { const v = JSON.parse(window.localStorage.getItem(cfg.storageKey) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; }
    }
    // В том же ключе адаптер может держать свои данные — читаем заново перед записью.
    const lastTicket = () => readLocal().last;
    function rememberTicket(n) {
      const v = readLocal();
      if (v.last === n) return;
      v.last = n;
      try { window.localStorage.setItem(cfg.storageKey, JSON.stringify(v)); } catch (_) { /* не критично */ }
    }

    const cache = {};
    const entries = n => cache[n] || (cache[n] = cfg.entries(n));
    function stats(n) {
      const list = entries(n), marks = list.map(cfg.markOf);
      const known = marks.filter(m => m === 'known').length, again = marks.filter(m => m === 'again').length;
      const state = !list.length ? 'none' : known === list.length ? 'done' : again ? 'again' : known ? 'progress' : 'none';
      return { list, marks, total: list.length, known, again, state };
    }
    function setMark(entry, status) {
      if (!cfg.setMark(entry, status)) AT.ui.toast('Не удалось сохранить оценку на устройстве', 'warn');
    }

    // --- адреса
    function href(params) {
      const q = Object.entries(params).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + '=' + encodeURIComponent(v));
      return cfg.route + (q.length ? '?' + q.join('&') : '');
    }
    // Ссылка на ответ в конспекте помнит, куда вернуться.
    const answerHref = (a, n, index, drillMode) => a.href + (a.href.includes('?') ? '&' : '?') + 'ticket=' + n + '&tickets=' + cfg.id + '&item=' + index + (drillMode ? '&drill=1' : '');

    // --- общие кусочки разметки
    function dots(marks, current) {
      const firstTheory = marks.length - (cfg.theoryCount || 0);
      return '<span class="mt-dots" aria-hidden="true">' + marks.map((m, i) => '<i class="' + (m ? 'is-' + m : '') + (i === current ? ' is-current' : '') + (i === firstTheory && current == null ? ' is-theory' : '') + '"></i>').join('') + '</span>';
    }
    const ruOf = entry => entry.ru && window.MedzoSkillsRu ? window.MedzoSkillsRu.markup(entry.ru, 'mt-ru') : '';
    const warnOf = entry => (entry.warn || []).map(text => '<p class="mt-warn">' + esc(text) + '</p>').join('');
    // Подсказка — только по кнопке: в билете, в проверке, у теории.
    const hintBox = entry => entry.hint ? '<p class="mt-hint" data-mt-hint hidden><b>' + esc(entry.hintLabel || 'Подсказка') + '.</b> ' + esc(entry.hint) + '</p>' : '';
    const hintButton = entry => entry.hint ? '<button type="button" class="btn btn--ghost btn--sm" data-mt="hint" aria-expanded="false">Подсказка</button>' : '';
    function photoButton(entry, cls) {
      if (!cfg.hasPhoto(entry)) return '';
      const count = cfg.photoCount ? cfg.photoCount(entry) : 1;
      const icon = (window.MedzoMyologyAtlasView || window.MedzoSkillsPhotoView || {}).PHOTO_ICON || '';
      return '<button type="button" class="btn btn--ghost btn--sm mt-photo ' + (cls || '') + '" data-mt="photo" data-entry-photo="' + esc(entry.photoKey) + '">' + icon + '<span>Показать на фото' + (count > 1 ? ' · ' + count : '') + '</span></button>';
    }
    function answers(entry, index, drillMode) {
      const list = entry.answers || [];
      if (!list.length) return '';
      return '<ul class="mt-answers">' + list.map(a => '<li><a href="' + esc(answerHref(a, entry.n, index, drillMode)) + '" data-mt-answer-link>' + esc(a.label) + '</a></li>').join('') + '</ul>';
    }
    function rateButtons(index, mark, big) {
      return '<div class="mt-rate' + (big ? ' mt-rate--big' : '') + '" role="group" aria-label="Самооценка">' +
        [['again', 'Повторить'], ['known', 'Знаю']].map(([v, label]) => '<button type="button" class="mt-rate__btn mt-rate__btn--' + v + '" data-mt-rate="' + v + '" data-entry="' + index + '" aria-pressed="' + (mark === v) + '">' + label + '</button>').join('') + '</div>';
    }

    // --- экран 1: все билеты
    let filter = 'all', query = '';
    const FILTERS = [['all', 'Все'], ['none', 'Не начаты'], ['again', 'Повторить'], ['done', 'Готовы']];
    let searchIndex = null;
    function search(q) {
      const words = norm(q).split(/\s+/).filter(Boolean);
      if (!words.length) return null;
      if (!searchIndex) {
        searchIndex = {};
        NUMBERS.forEach(n => { searchIndex[n] = entries(n).map(e => ({ text: norm(e.search || e.title), label: e.kind === 'p' ? e.title + (e.ru ? ' — ' + e.ru : '') : 'Вопрос: ' + e.title })); });
      }
      return NUMBERS.map(n => {
        if (words.length === 1 && /^\d+$/.test(words[0])) return Number(words[0]) === n ? { n, hits: [] } : null;
        const hits = searchIndex[n].filter(x => words.every(w => x.text.includes(w))).map(x => x.label);
        return hits.length ? { n, hits } : null;
      }).filter(Boolean);
    }
    function tile(n, st) {
      const label = 'Билет ' + n + ': ' + (st.known + st.again ? 'оценено ' + (st.known + st.again) + ' из ' + st.total + (st.again ? ', повторить ' + st.again : '') : 'не начат');
      return '<li><a class="mt-tile mt-tile--' + st.state + '" href="' + href({ n }) + '" aria-label="' + label + '"><span class="mt-tile__n">' + n + '</span>' + dots(st.marks) + '</a></li>';
    }
    function resultsHtml(found) {
      if (!found.length) return '<p class="mt-empty">Ничего не найдено. Попробуйте латинское или русское название без окончания.</p>';
      return '<ul class="mt-results">' + found.map(({ n, hits }) => '<li><a href="' + href({ n }) + '"><strong>Билет № ' + n + '</strong>' + (hits.length ? '<span>' + hits.map(esc).join(' · ') + '</span>' : '') + '</a></li>').join('') + '</ul>';
    }
    function gridHtml() {
      const all = NUMBERS.map(n => [n, stats(n)]);
      const shown = all.filter(([, st]) => filter === 'all' || st.state === filter);
      return shown.length ? '<ol class="mt-grid">' + shown.map(([n, st]) => tile(n, st)).join('') + '</ol>' : '<p class="mt-empty">' + (filter === 'done' ? 'Пока ни один билет не отмечен целиком «Знаю».' : filter === 'again' ? 'Нет билетов с пунктами «Повторить».' : 'Все билеты уже начаты.') + '</p>';
    }
    function listView() {
      const all = NUMBERS.map(n => stats(n));
      const done = all.filter(s => s.state === 'done').length, again = all.filter(s => s.state === 'again').length, started = all.filter(s => s.state !== 'none').length;
      const last = NUMBERS.includes(Number(lastTicket())) ? Number(lastTicket()) : null;
      const counts = { all: NUMBERS.length, none: NUMBERS.length - started, again, done };
      const found = search(query);
      return '<div class="view myo-view mt-view" data-tickets="' + cfg.id + '">' +
        '<header class="myo-head"><span>' + esc(cfg.label) + '</span><h1>Билеты</h1><p>' + esc(cfg.intro(NUMBERS.length)) + '</p></header>' +
        '<section class="mt-top">' +
          '<p class="mt-summary"><strong>' + done + '</strong> из ' + NUMBERS.length + ' готовы' + (again ? ' · <span class="mt-summary__again">' + again + ' ' + plural(again, 'с пунктом', 'с пунктами', 'с пунктами') + ' «повторить»</span>' : '') + '</p>' +
          '<div class="mt-actions">' + (last ? '<a class="btn btn--primary" href="' + href({ n: last }) + '">Продолжить · № ' + last + '</a>' : '') +
          '<button type="button" class="btn ' + (last ? 'btn--ghost' : 'btn--primary') + '" data-mt="random">Случайный билет</button></div>' +
        '</section>' +
        '<label class="myo-search mt-search"><span>Найти билет</span><input type="search" data-mt-search placeholder="' + esc(cfg.searchPlaceholder || 'Пункт, вопрос или номер') + '" value="' + esc(query) + '" autocomplete="off"></label>' +
        '<div data-mt-results' + (found ? '' : ' hidden') + '>' + (found ? resultsHtml(found) : '') + '</div>' +
        '<div data-mt-browse' + (found ? ' hidden' : '') + '>' +
          '<div class="mt-filters" role="group" aria-label="Какие билеты показать">' + FILTERS.map(([id, label]) => '<button type="button" class="mt-chip" data-mt-filter="' + id + '" aria-pressed="' + (filter === id) + '">' + label + ' <span>' + counts[id] + '</span></button>').join('') + '</div>' +
          '<div data-mt-grid>' + gridHtml() + '</div>' +
          '<p class="mt-legend"><span><i class="is-known"></i>знаю</span><span><i class="is-again"></i>повторить</span><span><i></i>не оценено</span><span class="mt-legend__note">' + esc(cfg.legendNote) + '</span></p>' +
        '</div></div>';
    }

    // --- экран 2: один билет
    function itemHtml(entry, index, mark, open) {
      const head = '<span class="mt-item__title"' + (entry.kind === 'p' ? ' lang="la"' : '') + '>' + esc(entry.title) + '</span>';
      const body = ruOf(entry) + warnOf(entry) + hintBox(entry) + answers(entry, index, false) +
        (entry.localOnly ? '<p class="mt-muted">' + esc(entry.localOnly) + '</p>' : '');
      return '<li class="mt-item" data-entry="' + index + '"><button type="button" class="mt-item__head" data-mt="toggle" aria-expanded="' + !!open + '" aria-controls="mt-body-' + index + '">' +
        '<span class="mt-num">' + entry.i + '</span>' + head + '<span class="mt-state mt-state--' + (mark || 'none') + '" data-mt-state title="' + markLabel(mark) + '"><span class="visually-hidden">' + markLabel(mark) + '</span></span></button>' +
        '<div class="mt-item__body" id="mt-body-' + index + '"' + (open ? '' : ' hidden') + '>' + body + '<div class="mt-item__actions">' + photoButton(entry) + hintButton(entry) + rateButtons(index, mark) + '</div></div></li>';
    }
    function progressText(st) {
      return 'Оценено ' + (st.known + st.again) + ' из ' + st.total + (st.known ? ' · знаю ' + st.known : '') + (st.again ? ' · повторить ' + st.again : '');
    }
    function ticketView(n, openIndex) {
      const st = stats(n), list = st.list;
      const p = list.filter(e => e.kind === 'p'), t = list.filter(e => e.kind === 't');
      const prev = NUMBERS[NUMBERS.indexOf(n) - 1], next = NUMBERS[NUMBERS.indexOf(n) + 1];
      const item = e => { const index = list.indexOf(e); return itemHtml(e, index, st.marks[index], index === openIndex); };
      return '<div class="view myo-view mt-view mt-ticket" data-tickets="' + cfg.id + '">' +
        '<header class="mt-bar"><a class="mt-back" href="' + href({}) + '">← Все билеты</a>' +
          '<div class="mt-switch">' + (prev ? '<a class="mt-arrow" href="' + href({ n: prev }) + '" aria-label="Билет № ' + prev + '">‹</a>' : '<span class="mt-arrow" aria-hidden="true"></span>') +
          '<h1>Билет № ' + n + '</h1>' + (next ? '<a class="mt-arrow" href="' + href({ n: next }) + '" aria-label="Билет № ' + next + '">›</a>' : '<span class="mt-arrow" aria-hidden="true"></span>') + '</div></header>' +
        '<div class="mt-progress"><span data-mt-progress>' + progressText(st) + '</span><span data-mt-dots>' + dots(st.marks) + '</span></div>' +
        '<div class="mt-cta"><a class="btn btn--primary" href="' + href({ n, mode: 'drill' }) + '">Проверить себя</a><button type="button" class="btn btn--ghost" data-mt="original">Фото билета</button>' +
          (cfg.sourceLink ? '<a class="btn btn--ghost mt-source" href="' + esc(cfg.sourceLink(n).href) + '" target="_blank" rel="noopener">' + esc(cfg.sourceLink(n).label) + '</a>' : '') + '</div>' +
        '<section class="mt-part"><h2>Практическая часть <span>' + p.length + '</span></h2><p class="mt-part__note">' + esc(cfg.practicalNote) + '</p><ol class="mt-items">' + p.map(item).join('') + '</ol></section>' +
        '<section class="mt-part"><h2>Теоретическая часть <span>' + t.length + '</span></h2>' + (t.length ? '<ol class="mt-items">' + t.map(item).join('') + '</ol>' : '<p class="mt-muted">' + esc(cfg.emptyTheory) + '</p>') + '</section>' +
        '<nav class="mt-pager" aria-label="Соседние билеты">' + (prev ? '<a class="btn btn--ghost" href="' + href({ n: prev }) + '">← № ' + prev + '</a>' : '<span></span>') + (next ? '<a class="btn btn--ghost" href="' + href({ n: next }) + '">№ ' + next + ' →</a>' : '<span></span>') + '</nav>' +
        '</div>';
    }

    // --- экран 3: проверка по одному пункту
    let drill = null;
    function startDrill(n, only) {
      const list = entries(n);
      drill = { n, order: only && only.length ? only : list.map((_, i) => i), pos: 0, answers: {}, finished: false };
    }
    function drillView(n) {
      if (!drill || drill.n !== n) startDrill(n);
      const list = entries(n);
      if (drill.finished) return doneView(n, list);
      const index = drill.order[drill.pos], entry = list[index], mark = drill.answers[index] || '';
      const steps = drill.order.map(i => drill.answers[i] || '');
      const practicalCount = list.filter(e => e.kind === 'p').length;
      const tools = photoButton(entry, 'mt-photo--big') + hintButton(entry);
      const card = (entry.kind === 'p'
        ? '<span class="mt-card__kind">Практика · пункт ' + entry.i + ' из ' + practicalCount + '</span><h2 class="mt-card__title" lang="la">' + esc(entry.title) + '</h2>' + ruOf(entry) +
          '<p class="mt-card__task">' + esc(cfg.practicalTask) + '</p>'
        : '<span class="mt-card__kind">Теория · вопрос ' + entry.i + '</span><h2 class="mt-card__title mt-card__title--text">' + esc(entry.title) + '</h2>' +
          '<p class="mt-card__task">Расскажите ответ вслух или набросайте план, затем сверьтесь с конспектом.</p>') +
        warnOf(entry) + (tools ? '<div class="mt-card__tools">' + tools + '</div>' : '') + hintBox(entry) + answers(entry, index, true);
      return '<div class="view myo-view mt-view mt-drill" data-tickets="' + cfg.id + '">' +
        '<header class="mt-drill__top"><strong>Билет № ' + n + '</strong><span>' + (drill.pos + 1) + ' / ' + drill.order.length + '</span></header>' +
        '<div class="mt-steps">' + dots(steps, drill.pos) + '</div>' +
        '<article class="mt-card">' + card + '</article>' +
        '<div class="mt-drill__bar">' +
          '<button type="button" class="mt-drill__prev" data-mt="prev" aria-label="Предыдущий пункт"' + (drill.pos ? '' : ' disabled') + '>←</button>' +
          rateButtons(index, mark, true).replace(/data-mt-rate=/g, 'data-mt-answer=') +
        '</div>' +
        (coarsePointer ? '' : '<p class="mt-keys">1 — знаю · 2 — повторить · ← назад · H подсказка' + (entry.ru ? ' · R перевод' : '') + (cfg.hasPhoto(entry) ? ' · F фото' : '') + '</p>') +
        '</div>';
    }
    function doneView(n, list) {
      const order = drill.order, known = order.filter(i => drill.answers[i] === 'known').length;
      const again = order.filter(i => drill.answers[i] === 'again');
      const next = NUMBERS[NUMBERS.indexOf(n) + 1];
      const name = e => e.kind === 'p' ? '<span lang="la">' + esc(e.title) + '</span>' : esc(e.title);
      return '<div class="view myo-view mt-view mt-drill" data-tickets="' + cfg.id + '">' +
        '<section class="mt-done"><span class="mt-card__kind">Билет № ' + n + '</span><h2>' + (again.length ? 'Знаю ' + known + ' из ' + order.length : 'Всё знаю — ' + order.length + ' из ' + order.length) + '</h2>' +
        (again.length ? '<p>Повторить:</p><ol class="mt-done__list">' + again.map(i => '<li><span class="mt-num">' + (list[i].kind === 'p' ? list[i].i : 'В' + list[i].i) + '</span>' + name(list[i]) + '</li>').join('') + '</ol>' : '<p>Билет можно считать готовым.</p>') +
        '<div class="mt-done__actions">' + (again.length ? '<button type="button" class="btn btn--primary" data-mt="retry">Пройти «повторить» · ' + again.length + '</button>' : '') +
          (next ? '<a class="btn ' + (again.length ? 'btn--ghost' : 'btn--primary') + '" href="' + href({ n: next, mode: 'drill' }) + '" data-mt="next-ticket">Следующий билет · № ' + next + '</a>' : '') +
          '<a class="btn btn--ghost" href="' + href({ n }) + '">К билету</a></div></section></div>';
    }

    // --- роутер раздела
    function view(params) {
      const n = Number(params.n);
      const valid = NUMBERS.includes(n);
      const mode = valid && params.mode === 'drill' ? 'drill' : valid ? 'ticket' : 'list';
      if (valid) rememberTicket(n);
      if (mode !== 'drill') drill = null;
      const openIndex = mode === 'ticket' && /^\d+$/.test(params.item || '') ? Number(params.item) : -1;
      const html = mode === 'list' ? listView() : mode === 'ticket' ? ticketView(n, openIndex) : drillView(n);
      return { title: (valid ? 'Билет № ' + n : 'Билеты') + ' · ' + cfg.label, html, mount(root) {
        const view = root.querySelector('.mt-view');
        if (window.MedzoSkillsRu) window.MedzoSkillsRu.bind(view);
        if (window.MedzoFocusMode && mode === 'drill') window.MedzoFocusMode.enter({ label: 'К билету', exit: href({ n }) });
        // Вернулись из конспекта — пункт уже раскрыт, показываем его.
        if (openIndex >= 0) {
          const li = view.querySelector('.mt-item[data-entry="' + openIndex + '"]');
          if (li && li.scrollIntoView) setTimeout(() => { if (li.isConnected) li.scrollIntoView({ block: 'center' }); }, 30);
        }
        // Оценки пришли из облака или другой вкладки.
        if (cfg.updatedEvent) {
          const refresh = event => { if (view.isConnected && (!cfg.adopt || cfg.adopt(event))) AT.rerender(); };
          window.addEventListener(cfg.updatedEvent, refresh);
          if (AT.onCleanup) AT.onCleanup(() => window.removeEventListener(cfg.updatedEvent, refresh));
        }
        const list = valid ? entries(n) : [];
        function patchTicket() {
          const st = stats(n);
          const progress = view.querySelector('[data-mt-progress]'); if (progress) progress.textContent = progressText(st);
          const dotsBox = view.querySelector('[data-mt-dots]'); if (dotsBox) dotsBox.innerHTML = dots(st.marks);
          view.querySelectorAll('.mt-item').forEach(li => {
            const m = st.marks[Number(li.dataset.entry)];
            const state = li.querySelector('[data-mt-state]'); state.className = 'mt-state mt-state--' + (m || 'none'); state.title = markLabel(m); state.firstChild.textContent = markLabel(m);
            li.querySelectorAll('[data-mt-rate]').forEach(b => b.setAttribute('aria-pressed', String(m === b.dataset.mtRate)));
          });
        }
        function answer(status) {
          const index = drill.order[drill.pos];
          drill.answers[index] = status; setMark(list[index], status);
          if (drill.pos < drill.order.length - 1) drill.pos++; else drill.finished = true;
          AT.rerender(); window.scrollTo(0, 0);
        }
        view.addEventListener('click', event => {
          const rate = event.target.closest('[data-mt-rate]');
          if (rate) { const entry = list[Number(rate.dataset.entry)], v = rate.dataset.mtRate; setMark(entry, cfg.markOf(entry) === v ? '' : v); patchTicket(); return; }
          const ans = event.target.closest('[data-mt-answer]');
          if (ans) { answer(ans.dataset.mtAnswer); return; }
          const chip = event.target.closest('[data-mt-filter]');
          if (chip) { filter = chip.dataset.mtFilter; view.querySelectorAll('[data-mt-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === chip))); view.querySelector('[data-mt-grid]').innerHTML = gridHtml(); return; }
          const btn = event.target.closest('[data-mt]'); if (!btn) return;
          const action = btn.dataset.mt;
          if (action === 'toggle') { const body = btn.nextElementSibling, open = btn.getAttribute('aria-expanded') === 'true'; btn.setAttribute('aria-expanded', String(!open)); body.hidden = open; }
          else if (action === 'photo') { const entry = list.find(e => e.photoKey === btn.dataset.entryPhoto); if (entry) cfg.openPhoto(entry, btn); }
          else if (action === 'hint') { const box = btn.closest('.mt-item, .mt-card').querySelector('[data-mt-hint]'); if (box) { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); btn.textContent = box.hidden ? 'Подсказка' : 'Скрыть подсказку'; } }
          else if (action === 'original') { if (window.MedzoImageZoom) window.MedzoImageZoom.open([{ src: cfg.photoSrc(n), alt: 'Фото билета № ' + n, caption: 'Билет № ' + n + ' — фото оригинала', opener: btn }], 0); }
          else if (action === 'random') {
            // Сначала — билеты, где ещё есть что учить.
            const pool = NUMBERS.filter(x => stats(x).state !== 'done'), choices = pool.length ? pool : NUMBERS;
            AT.go(href({ n: choices[Math.floor(Math.random() * choices.length)] }));
          }
          else if (action === 'prev' && drill && drill.pos > 0) { drill.pos--; AT.rerender(); }
          else if (action === 'retry' && drill) { const again = drill.order.filter(i => drill.answers[i] === 'again'); startDrill(n, again); AT.rerender(); window.scrollTo(0, 0); }
          else if (action === 'next-ticket') drill = null;
        });
        view.addEventListener('input', event => {
          if (!event.target.matches('[data-mt-search]')) return;
          query = event.target.value;
          const found = search(query), results = view.querySelector('[data-mt-results]');
          results.hidden = !found; results.innerHTML = found ? resultsHtml(found) : '';
          view.querySelector('[data-mt-browse]').hidden = !!found;
        });
        if (mode === 'drill' && !drill.finished) {
          const keys = event => {
            if (!view.isConnected || event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
            if (Array.from(document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')).some(el => el.getClientRects().length)) return;
            if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]')) return;
            let target = null;
            if (event.key === '1') target = view.querySelector('[data-mt-answer="known"]');
            else if (event.key === '2') target = view.querySelector('[data-mt-answer="again"]');
            else if (event.key === 'ArrowLeft') target = view.querySelector('[data-mt="prev"]');
            else if (event.code === 'KeyH') target = view.querySelector('[data-mt="hint"]');
            else if (event.code === 'KeyF') target = view.querySelector('[data-mt="photo"]');
            else if (event.code === 'KeyR') { const ru = view.querySelector('[data-ps-ru]'); if (ru && window.MedzoSkillsRu) { event.preventDefault(); window.MedzoSkillsRu.toggle(ru); } return; }
            if (target && !target.disabled) { event.preventDefault(); target.click(); }
          };
          document.addEventListener('keydown', keys);
          if (AT.onCleanup) AT.onCleanup(() => document.removeEventListener('keydown', keys));
        }
      } };
    }
    return { view, entries, stats, search, href };
  }

  /* Конспект, открытый из билета (?ticket=N&tickets=1|2[&item=K][&drill=1]):
     адрес возврата к тому же билету или null. */
  function returnHref(params) {
    const route = params && ROUTES[params.tickets];
    const n = Number(params && params.ticket);
    if (!route || !Number.isInteger(n) || n < 1) return null;
    if (params.drill === '1') return route + '?n=' + n + '&mode=drill';
    return route + '?n=' + n + (/^\d+$/.test(params.item || '') ? '&item=' + params.item : '');
  }
  /** Закреплённая плашка «← К билету № N» для конспекта. */
  function returnBar(params) {
    const back = returnHref(params);
    if (!back) return '';
    return '<a class="ticket-return" href="' + esc(back) + '" data-ticket-return><span aria-hidden="true">←</span> ' + (params.drill === '1' ? 'К проверке билета' : 'К билету') + ' № ' + Number(params.ticket) + '</a>';
  }

  window.MedzoTicketsView = { create, returnHref, returnBar };
})();
