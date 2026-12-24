/* Билеты второго коллоквиума (миология).
   Три экрана, у каждого свой адрес — кнопка «Назад» телефона работает как ожидается:
     #/myology-tickets            — все билеты плиткой: состояние каждого видно сразу,
                                     поиск по мышце или вопросу, фильтры;
     #/myology-tickets?n=7        — один билет: 10 пунктов практики и 2 вопроса,
                                     пункт раскрывается на месте (подсказка, фото, оценка);
     #/myology-tickets?n=7&mode=drill — проверка по одному пункту, большие кнопки
                                     «Повторить / Знаю» внизу экрана, в конце — итог.
   Оценки не свои: пункт практики = навык миологии, вопрос = вопрос из списка к
   коллоквиуму (js/myology-skills.js, тот же экземпляр — AT.myologyGame). Поэтому
   они общие с тренажёром навыков, одинаковы во всех билетах с этой структурой
   и уезжают в синхронизацию. Локально (medzo-myology-tickets-v1) — только
   последний открытый билет и пункты без навыка/номера вопроса. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;
  const atlas = window.MedzoMyologyAtlas, extra = window.MedzoMyologyTickets;
  const data = window.MedzoMyologyData, AV = window.MedzoMyologyAtlasView;
  const coarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const NUMBERS = Object.keys(atlas.tickets).map(Number).sort((a, b) => a - b);
  const LAST = NUMBERS[NUMBERS.length - 1];
  const KEY = 'medzo-myology-tickets-v1';
  const skillsOf = {};
  Object.entries(atlas.skills).forEach(([id, keys]) => keys.forEach(key => { (skillsOf[key] = skillsOf[key] || []).push(Number(id)); }));
  const skillById = Object.fromEntries(data.skills.map(item => [item.id, item]));
  const questionById = Object.fromEntries(data.questions.map(q => [q.id, q]));

  // --- локальное: последний билет и пункты, у которых нет навыка или номера вопроса
  function readLocal() {
    try { const v = JSON.parse(window.localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; }
  }
  const local = readLocal();
  local.marks = local.marks && typeof local.marks === 'object' ? local.marks : {};
  function saveLocal() { try { window.localStorage.setItem(KEY, JSON.stringify(local)); return true; } catch (_) { return false; } }

  // --- модель билета: 10 пунктов практики, затем вопросы теории
  function entries(n) {
    const practical = (atlas.tickets[n] || []).map((key, i) => ({ kind: 'p', n, i: i + 1, key, s: atlas.structures[key] || { l: key, r: '', t: '', pics: [] }, ids: skillsOf[key] || [] }));
    const theory = (extra.theory[n] || []).map((q, i) => ({ kind: 't', n, i: i + 1, text: q.t, qs: q.q || [], note: q.n || '' }));
    return practical.concat(theory);
  }
  const localKey = entry => entry.kind === 'p' ? 'k:' + entry.key : 't:' + entry.n + '.' + entry.i;
  const combine = marks => marks.includes('again') ? 'again' : marks.length && marks.every(m => m === 'known') ? 'known' : '';
  function markOf(entry) {
    const game = AT.myologyGame;
    if (entry.kind === 'p' && entry.ids.length && game) return combine(entry.ids.map(id => game.markOf(id)));
    if (entry.kind === 't' && entry.qs.length && game) return combine(entry.qs.map(id => game.questionMark(id)));
    const v = local.marks[localKey(entry)];
    return v === 'known' || v === 'again' ? v : '';
  }
  function setMark(entry, status) {
    const game = AT.myologyGame;
    let ok;
    if (entry.kind === 'p' && entry.ids.length && game) ok = game.rate(entry.ids, status);
    else if (entry.kind === 't' && entry.qs.length && game) ok = game.rateQuestions(entry.qs, status);
    else { if (status) local.marks[localKey(entry)] = status; else delete local.marks[localKey(entry)]; ok = saveLocal(); }
    if (!ok || (game && game.storageFailed())) AT.ui.toast('Не удалось сохранить оценку на устройстве', 'warn');
  }
  function stats(n) {
    const list = entries(n), marks = list.map(markOf);
    const known = marks.filter(m => m === 'known').length, again = marks.filter(m => m === 'again').length;
    const state = !list.length ? 'none' : known === list.length ? 'done' : again ? 'again' : known ? 'progress' : 'none';
    return { list, marks, total: list.length, known, again, state };
  }

  // --- адреса
  let from = '';
  function href(params) {
    const q = Object.entries(Object.assign({}, params, from ? { from } : {})).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + '=' + encodeURIComponent(v));
    return '#/myology-tickets' + (q.length ? '?' + q.join('&') : '');
  }

  // --- общие кусочки разметки
  const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
  const markLabel = m => m === 'known' ? 'знаю' : m === 'again' ? 'повторить' : 'не оценено';
  function dots(marks, current) {
    return '<span class="mt-dots" aria-hidden="true">' + marks.map((m, i) => '<i class="' + (m ? 'is-' + m : '') + (i === current ? ' is-current' : '') + (i === 10 && current == null ? ' is-theory' : '') + '"></i>').join('') + '</span>';
  }
  function ruOf(entry) {
    if (entry.kind !== 'p') return '';
    const item = entry.ids.length ? skillById[entry.ids[0]] : null;
    const text = (item && window.MedzoSkillsRu && window.MedzoSkillsRu.of('2', item)) || entry.s.r || '';
    return text && window.MedzoSkillsRu ? window.MedzoSkillsRu.markup(text, 'mt-ru') : '';
  }
  function hintText(entry) {
    const id = entry.n + '.' + entry.i, parts = [];
    if (extra.dubious.includes(id)) parts.push('<p class="mt-warn">Чтение пункта предположительное — сверьте с фото билета.</p>');
    if (extra.notes[id]) parts.push('<p class="mt-warn">' + esc(extra.notes[id]) + '</p>');
    if (extra.keyNotes[entry.key]) parts.push('<p class="mt-warn">' + esc(extra.keyNotes[entry.key]) + '</p>');
    return parts.join('');
  }
  const hasPhoto = entry => entry.kind === 'p' && AV && AV.picsForKey(entry.key).length > 0;
  function photoButton(entry, cls) {
    if (!hasPhoto(entry)) return '';
    const count = AV.picsForKey(entry.key).length;
    return '<button type="button" class="btn btn--ghost btn--sm mt-photo ' + (cls || '') + '" data-mt="photo" data-key="' + esc(entry.key) + '">' + AV.PHOTO_ICON + '<span>Показать на фото' + (count > 1 ? ' · ' + count : '') + '</span></button>';
  }
  // Пояснение к теоретическому вопросу тоже подсказка: показываем по кнопке.
  const theoryHint = entry => entry.note ? '<p class="mt-hint" data-mt-hint hidden><b>Подсказка.</b> ' + esc(entry.note) + '</p>' : '';
  const hintButton = entry => (entry.kind === 'p' ? entry.s.t : entry.note) ? '<button type="button" class="btn btn--ghost btn--sm" data-mt="hint" aria-expanded="false">Подсказка</button>' : '';
  function answers(entry) {
    if (!entry.qs.length) return '';
    return '<ul class="mt-answers">' + entry.qs.map(id => { const q = questionById[id]; return q ? '<li><a href="#/myology?q=myology-q-' + id + '">Ответ в конспекте: № ' + id + ' · ' + esc(q.text) + '</a></li>' : ''; }).join('') + '</ul>';
  }
  function rateButtons(index, mark, big) {
    return '<div class="mt-rate' + (big ? ' mt-rate--big' : '') + '" role="group" aria-label="Самооценка">' +
      [['again', 'Повторить'], ['known', 'Знаю']].map(([v, label]) => '<button type="button" class="mt-rate__btn mt-rate__btn--' + v + '" data-mt-rate="' + v + '" data-entry="' + index + '" aria-pressed="' + (mark === v) + '">' + label + '</button>').join('') + '</div>';
  }

  // --- экран 1: все билеты
  let filter = 'all', query = '';
  const FILTERS = [['all', 'Все'], ['none', 'Не начаты'], ['again', 'Повторить'], ['done', 'Готовы']];
  const searchIndex = {};
  NUMBERS.forEach(n => {
    searchIndex[n] = entries(n).map(e => ({ text: e.kind === 'p' ? e.s.l + ' ' + e.s.r + ' ' + (e.ids.length && skillById[e.ids[0]] ? skillById[e.ids[0]].latin : '') : e.text, label: e.kind === 'p' ? e.s.l + (e.s.r ? ' — ' + e.s.r : '') : 'Вопрос: ' + e.text }));
  });
  const norm = s => String(s).toLowerCase().replace(/ё/g, 'е').replace(/[.,:;()«»"]/g, ' ');
  function search(q) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    return NUMBERS.map(n => {
      if (words.length === 1 && /^\d+$/.test(words[0])) return Number(words[0]) === n ? { n, hits: [] } : null;
      const hits = searchIndex[n].filter(x => words.every(w => norm(x.text).includes(w))).map(x => x.label);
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
    const shown = all.filter(([, st]) => filter === 'all' || st.state === filter || (filter === 'none' && st.state === 'none'));
    return shown.length ? '<ol class="mt-grid">' + shown.map(([n, st]) => tile(n, st)).join('') + '</ol>' : '<p class="mt-empty">' + (filter === 'done' ? 'Пока ни один билет не отмечен целиком «Знаю».' : filter === 'again' ? 'Нет билетов с пунктами «Повторить».' : 'Все билеты уже начаты.') + '</p>';
  }
  function listView() {
    const all = NUMBERS.map(n => stats(n));
    const done = all.filter(s => s.state === 'done').length, again = all.filter(s => s.state === 'again').length, started = all.filter(s => s.state !== 'none').length;
    const last = NUMBERS.includes(Number(local.last)) ? Number(local.last) : null;
    const counts = { all: NUMBERS.length, none: NUMBERS.length - started, again, done };
    const found = search(query);
    return '<div class="view myo-view mt-view">' +
      '<header class="myo-head"><span>2 коллоквиум</span><h1>Билеты</h1><p>' + NUMBERS.length + ' билетов: 10 структур на препаратах и 2 вопроса. Оценки общие с навыками миологии — одна и та же мышца отмечается во всех билетах сразу.</p></header>' +
      '<section class="mt-top">' +
        '<p class="mt-summary"><strong>' + done + '</strong> из ' + NUMBERS.length + ' готовы' + (again ? ' · <span class="mt-summary__again">' + again + ' ' + plural(again, 'с пунктом', 'с пунктами', 'с пунктами') + ' «повторить»</span>' : '') + '</p>' +
        '<div class="mt-actions">' + (last ? '<a class="btn btn--primary" href="' + href({ n: last }) + '">Продолжить · № ' + last + '</a>' : '') +
        '<button type="button" class="btn ' + (last ? 'btn--ghost' : 'btn--primary') + '" data-mt="random">Случайный билет</button></div>' +
      '</section>' +
      '<label class="myo-search mt-search"><span>Найти билет</span><input type="search" data-mt-search placeholder="Мышца, канал, вопрос или номер" value="' + esc(query) + '" autocomplete="off"></label>' +
      '<div data-mt-results' + (found ? '' : ' hidden') + '>' + (found ? resultsHtml(found) : '') + '</div>' +
      '<div data-mt-browse' + (found ? ' hidden' : '') + '>' +
        '<div class="mt-filters" role="group" aria-label="Какие билеты показать">' + FILTERS.map(([id, label]) => '<button type="button" class="mt-chip" data-mt-filter="' + id + '" aria-pressed="' + (filter === id) + '">' + label + ' <span>' + counts[id] + '</span></button>').join('') + '</div>' +
        '<div data-mt-grid>' + gridHtml() + '</div>' +
        '<p class="mt-legend"><span><i class="is-known"></i>знаю</span><span><i class="is-again"></i>повторить</span><span><i></i>не оценено</span><span class="mt-legend__note">точка — пункт билета, последние две — вопросы</span></p>' +
      '</div></div>';
  }

  // --- экран 2: один билет
  function itemHtml(entry, index, mark) {
    const head = entry.kind === 'p'
      ? '<span class="mt-item__title" lang="la">' + esc(entry.s.l) + '</span>'
      : '<span class="mt-item__title">' + esc(entry.text) + '</span>';
    const body = entry.kind === 'p'
      // Подсказка «Как найти» — только по кнопке, как в проверке.
      ? ruOf(entry) + hintText(entry) + (entry.s.t ? '<p class="mt-hint" data-mt-hint hidden><b>Как найти.</b> ' + esc(entry.s.t) + '</p>' : '') + (entry.ids.length ? '' : '<p class="mt-muted">Этой структуры нет в списке навыков — оценка хранится только на этом устройстве.</p>')
      : theoryHint(entry) + answers(entry) + (entry.qs.length ? '' : '<p class="mt-muted">Оценка хранится только на этом устройстве.</p>');
    return '<li class="mt-item" data-entry="' + index + '"><button type="button" class="mt-item__head" data-mt="toggle" aria-expanded="false" aria-controls="mt-body-' + index + '">' +
      '<span class="mt-num">' + entry.i + '</span>' + head + '<span class="mt-state mt-state--' + (mark || 'none') + '" data-mt-state title="' + markLabel(mark) + '"><span class="visually-hidden">' + markLabel(mark) + '</span></span></button>' +
      '<div class="mt-item__body" id="mt-body-' + index + '" hidden>' + body + '<div class="mt-item__actions">' + photoButton(entry) + hintButton(entry) + rateButtons(index, mark) + '</div></div></li>';
  }
  function progressText(st) {
    return 'Оценено ' + (st.known + st.again) + ' из ' + st.total + (st.known ? ' · знаю ' + st.known : '') + (st.again ? ' · повторить ' + st.again : '');
  }
  function ticketView(n) {
    const st = stats(n), list = st.list;
    const p = list.filter(e => e.kind === 'p'), t = list.filter(e => e.kind === 't');
    const prev = NUMBERS[NUMBERS.indexOf(n) - 1], next = NUMBERS[NUMBERS.indexOf(n) + 1];
    return '<div class="view myo-view mt-view mt-ticket">' +
      '<header class="mt-bar"><a class="mt-back" href="' + href({}) + '">← Все билеты</a>' +
        '<div class="mt-switch">' + (prev ? '<a class="mt-arrow" href="' + href({ n: prev }) + '" aria-label="Билет № ' + prev + '">‹</a>' : '<span class="mt-arrow" aria-hidden="true"></span>') +
        '<h1>Билет № ' + n + '</h1>' + (next ? '<a class="mt-arrow" href="' + href({ n: next }) + '" aria-label="Билет № ' + next + '">›</a>' : '<span class="mt-arrow" aria-hidden="true"></span>') + '</div></header>' +
      '<div class="mt-progress"><span data-mt-progress>' + progressText(st) + '</span><span data-mt-dots>' + dots(st.marks) + '</span></div>' +
      '<div class="mt-cta"><a class="btn btn--primary" href="' + href({ n, mode: 'drill' }) + '">Проверить себя</a><button type="button" class="btn btn--ghost" data-mt="original">Фото билета</button></div>' +
      '<section class="mt-part"><h2>Практическая часть <span>' + p.length + '</span></h2><p class="mt-part__note">Нажмите на пункт: фото с меткой, подсказка по желанию и оценка.</p><ol class="mt-items">' + p.map(e => itemHtml(e, list.indexOf(e), st.marks[list.indexOf(e)])).join('') + '</ol></section>' +
      '<section class="mt-part"><h2>Теоретическая часть <span>' + t.length + '</span></h2>' + (t.length ? '<ol class="mt-items">' + t.map(e => itemHtml(e, list.indexOf(e), st.marks[list.indexOf(e)])).join('') + '</ol>' : '<p class="mt-muted">На фото этого билета только практическая часть — вопросы неизвестны.</p>') + '</section>' +
      '<nav class="mt-pager" aria-label="Соседние билеты">' + (prev ? '<a class="btn btn--ghost" href="' + href({ n: prev }) + '">← № ' + prev + '</a>' : '<span></span>') + (next ? '<a class="btn btn--ghost" href="' + href({ n: next }) + '">№ ' + next + ' →</a>' : '<span></span>') + '</nav>' +
      '</div>';
  }

  // --- экран 3: проверка по одному пункту
  let drill = null;
  function startDrill(n, only) {
    const list = entries(n);
    drill = { n, order: only || list.map((_, i) => i), pos: 0, answers: {}, finished: false };
  }
  function drillView(n) {
    if (!drill || drill.n !== n) startDrill(n);
    const list = entries(n);
    if (drill.finished) return doneView(n, list);
    const index = drill.order[drill.pos], entry = list[index], mark = drill.answers[index] || '';
    const steps = drill.order.map(i => drill.answers[i] || '');
    const card = entry.kind === 'p'
      ? '<span class="mt-card__kind">Практика · пункт ' + entry.i + ' из 10</span><h2 class="mt-card__title" lang="la">' + esc(entry.s.l) + '</h2>' + ruOf(entry) +
        '<p class="mt-card__task">Найдите и покажите на препарате. Затем проверьте себя по фото.</p>' + hintText(entry) +
        '<div class="mt-card__tools">' + photoButton(entry, 'mt-photo--big') + hintButton(entry) + '</div>' +
        (entry.s.t ? '<p class="mt-hint" data-mt-hint hidden><b>Как найти.</b> ' + esc(entry.s.t) + '</p>' : '')
      : '<span class="mt-card__kind">Теория · вопрос ' + entry.i + '</span><h2 class="mt-card__title mt-card__title--text">' + esc(entry.text) + '</h2>' +
        '<p class="mt-card__task">Расскажите ответ вслух или набросайте план, затем сверьтесь с конспектом.</p>' + (entry.note ? '<div class="mt-card__tools">' + hintButton(entry) + '</div>' : '') + theoryHint(entry) + answers(entry);
    return '<div class="view myo-view mt-view mt-drill">' +
      '<header class="mt-drill__top"><strong>Билет № ' + n + '</strong><span>' + (drill.pos + 1) + ' / ' + drill.order.length + '</span></header>' +
      '<div class="mt-steps">' + dots(steps, drill.pos) + '</div>' +
      '<article class="mt-card">' + card + '</article>' +
      '<div class="mt-drill__bar">' +
        '<button type="button" class="mt-drill__prev" data-mt="prev" aria-label="Предыдущий пункт"' + (drill.pos ? '' : ' disabled') + '>←</button>' +
        rateButtons(index, mark, true).replace(/data-mt-rate=/g, 'data-mt-answer=') +
      '</div>' +
      (coarsePointer ? '' : '<p class="mt-keys">1 — знаю · 2 — повторить · ← назад · H подсказка · R перевод · F фото</p>') +
      '</div>';
  }
  function doneView(n, list) {
    const order = drill.order, known = order.filter(i => drill.answers[i] === 'known').length;
    const again = order.filter(i => drill.answers[i] === 'again');
    const next = NUMBERS[NUMBERS.indexOf(n) + 1];
    const name = e => e.kind === 'p' ? '<span lang="la">' + esc(e.s.l) + '</span>' : esc(e.text);
    return '<div class="view myo-view mt-view mt-drill">' +
      '<section class="mt-done"><span class="mt-card__kind">Билет № ' + n + '</span><h2>' + (again.length ? 'Знаю ' + known + ' из ' + order.length : 'Всё знаю — ' + order.length + ' из ' + order.length) + '</h2>' +
      (again.length ? '<p>Повторить:</p><ol class="mt-done__list">' + again.map(i => '<li><span class="mt-num">' + (list[i].kind === 'p' ? list[i].i : 'В' + list[i].i) + '</span>' + name(list[i]) + '</li>').join('') + '</ol>' : '<p>Билет можно считать готовым.</p>') +
      '<div class="mt-done__actions">' + (again.length ? '<button type="button" class="btn btn--primary" data-mt="retry">Пройти «повторить» · ' + again.length + '</button>' : '') +
        (next ? '<a class="btn ' + (again.length ? 'btn--ghost' : 'btn--primary') + '" href="' + href({ n: next, mode: 'drill' }) + '" data-mt="next-ticket">Следующий билет · № ' + next + '</a>' : '') +
        '<a class="btn btn--ghost" href="' + href({ n }) + '">К билету</a></div></section></div>';
  }

  // --- роутер раздела
  AT.views.myologyTickets = function (params) {
    from = params.from === 'theory' ? 'theory' : '';
    const n = Number(params.n);
    const valid = NUMBERS.includes(n);
    const mode = valid && params.mode === 'drill' ? 'drill' : valid ? 'ticket' : 'list';
    if (valid && local.last !== n) { local.last = n; saveLocal(); }
    if (mode !== 'drill') drill = null;
    const html = mode === 'list' ? listView() : mode === 'ticket' ? ticketView(n) : drillView(n);
    return { title: (valid ? 'Билет № ' + n : 'Билеты') + ' · 2 коллоквиум', html, mount(root) {
      const view = root.querySelector('.mt-view');
      if (window.MedzoSkillsRu) window.MedzoSkillsRu.bind(view);
      if (window.MedzoFocusMode) {
        if (mode === 'drill') window.MedzoFocusMode.enter({ label: 'К билету', exit: href({ n }) });
        else if (from) window.MedzoFocusMode.enter({ label: 'К теории', exit: mode === 'ticket' ? href({}) : '#/theory?section=cards' });
      }
      // Оценки пришли из облака или другой вкладки.
      const refresh = () => { if (view.isConnected && AT.myologyGame && AT.myologyGame.adopt()) AT.rerender(); };
      window.addEventListener('medzo-myology-updated', refresh);
      if (AT.onCleanup) AT.onCleanup(() => window.removeEventListener('medzo-myology-updated', refresh));
      const list = valid ? entries(n) : [];
      const openPhoto = (key, opener) => { if (window.MedzoImageZoom && AV) window.MedzoImageZoom.open(AV.itemsForKey(key).map(item => Object.assign(item, { opener })), 0); };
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
        if (rate) { const entry = list[Number(rate.dataset.entry)], v = rate.dataset.mtRate; setMark(entry, markOf(entry) === v ? '' : v); patchTicket(); return; }
        const ans = event.target.closest('[data-mt-answer]');
        if (ans) { answer(ans.dataset.mtAnswer); return; }
        const chip = event.target.closest('[data-mt-filter]');
        if (chip) { filter = chip.dataset.mtFilter; view.querySelectorAll('[data-mt-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === chip))); view.querySelector('[data-mt-grid]').innerHTML = gridHtml(); return; }
        const btn = event.target.closest('[data-mt]'); if (!btn) return;
        const action = btn.dataset.mt;
        if (action === 'toggle') { const body = btn.nextElementSibling, open = btn.getAttribute('aria-expanded') === 'true'; btn.setAttribute('aria-expanded', String(!open)); body.hidden = open; }
        else if (action === 'photo') openPhoto(btn.dataset.key, btn);
        else if (action === 'hint') { const box = btn.closest('.mt-item, .mt-card').querySelector('[data-mt-hint]'); if (box) { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); btn.textContent = box.hidden ? 'Подсказка' : 'Скрыть подсказку'; } }
        else if (action === 'original') { if (window.MedzoImageZoom) window.MedzoImageZoom.open([{ src: extra.photos + String(n).padStart(2, '0') + '.webp', alt: 'Фото билета № ' + n, caption: 'Билет № ' + n + ' — фото оригинала', opener: btn }], 0); }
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
  };
  window.MedzoMyologyTicketsView = { entries, stats, search };
})();
