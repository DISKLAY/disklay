/* Админ-панель → «Редактор структур»: метки на снимках гистологии.
   Слева препараты, в центре снимок с метками, справа список структур и
   крупная форма выбранной. Правки применяются сразу, без кнопок «Применить»,
   и автоматически сохраняются черновиком на устройстве. Поэтому можно
   переключаться между структурами, препаратами и даже закрыть вкладку без
   потери данных. «Опубликовать» (Ctrl+S) отправляет препарат на сервер: его
   увидят все.

   Ключ препарата — id группы меток (group.id || group.slideId): у одного
   снимка бывает несколько групп (например, поля мазка крови на h01).
   Ограничения совпадают с серверной проверкой validHistologyPoints. */
(function (root) {
  'use strict';

  const DRAFT_KEY = 'medzo-admin-structure-drafts-v1';
  const LEGACY_KEY = 'histology-dev-edits-v1';
  const LIMITS = { points: 50, id: 64, name: 120, aliases: 20, alias: 120 };

  /* ------------------------------------------------------------ модель */

  const groupKey = (group) => String(group.id || group.slideId);
  const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) * 10) / 10));
  const finite = (n) => typeof n === 'number' && Number.isFinite(n);

  function cleanPoint(p) {
    const out = { id: String(p.id || ''), name: String(p.name || ''), aliases: Array.isArray(p.aliases) ? p.aliases.map(String) : [], x: Number(p.x), y: Number(p.y) };
    if (Array.isArray(p.extent) && p.extent.length === 2) out.extent = p.extent.map((seg) => [Number(seg[0]), Number(seg[1])]);
    return out;
  }
  const clonePoints = (points) => (points || []).map(cleanPoint);
  const samePoints = (a, b) => JSON.stringify(clonePoints(a)) === JSON.stringify(clonePoints(b));

  /** Варианты ответа: по одному на строку (запятая и «;» тоже разделяют). Без повторов. */
  function parseAliases(text) {
    const seen = new Set(), out = [];
    for (const raw of String(text || '').split(/[\n,;]+/)) {
      const alias = raw.trim().replace(/\s+/g, ' ');
      const key = alias.toLowerCase();
      if (alias && !seen.has(key)) { seen.add(key); out.push(alias); }
    }
    return out;
  }

  function uniqueId(points, base) {
    const taken = new Set(points.map((p) => p.id));
    let n = points.length + 1, id;
    do { id = (base || 'new') + n++; } while (taken.has(id));
    return id;
  }

  /** Сдвигает метку; отрезок (extent) переносится целиком вместе с ней. */
  function movePoint(point, x, y) {
    const nx = clamp(x), ny = clamp(y);
    if (point.extent) {
      const dx = nx - point.x, dy = ny - point.y;
      point.extent = point.extent.map(([ex, ey]) => [clamp(ex + dx), clamp(ey + dy)]);
    }
    point.x = nx; point.y = ny;
    return point;
  }

  /** Ошибки, из-за которых сервер отклонит препарат. Сообщения — для формы. */
  function validate(points) {
    const errors = [];
    if (points.length > LIMITS.points) errors.push({ index: -1, field: 'points', message: 'Не больше ' + LIMITS.points + ' структур на препарат' });
    const ids = new Map();
    points.forEach((p, index) => {
      const add = (field, message) => errors.push({ index, field, message });
      if (!p.name.trim()) add('name', 'Введите название');
      else if (p.name.length > LIMITS.name) add('name', 'Не длиннее ' + LIMITS.name + ' символов');
      if (!p.id.trim()) add('id', 'Нужен ID');
      else if (p.id.length > LIMITS.id) add('id', 'ID не длиннее ' + LIMITS.id + ' символов');
      else if (ids.has(p.id)) add('id', 'ID повторяется (структура ' + (ids.get(p.id) + 1) + ')');
      else ids.set(p.id, index);
      if (p.aliases.length > LIMITS.aliases) add('aliases', 'Не больше ' + LIMITS.aliases + ' вариантов');
      if (p.aliases.some((a) => a.length > LIMITS.alias)) add('aliases', 'Вариант не длиннее ' + LIMITS.alias + ' символов');
      if (!finite(p.x) || !finite(p.y) || p.x < 0 || p.x > 100 || p.y < 0 || p.y > 100) add('position', 'Метка вне снимка');
    });
    return errors;
  }

  /** То, что уходит на сервер. Пустой список вариантов — принимаем хотя бы название. */
  function toPayload(points) {
    return clonePoints(points).map((p) => {
      const out = { id: p.id.trim(), name: p.name.trim(), aliases: p.aliases.length ? p.aliases : [p.name.trim()], x: clamp(p.x), y: clamp(p.y) };
      if (p.extent) out.extent = p.extent;
      return out;
    });
  }

  /** Черновики: { key: { points, base, savedAt } } в localStorage. */
  function createDrafts(storage) {
    let cache = null;
    const read = () => {
      if (cache) return cache;
      try { cache = JSON.parse(storage.getItem(DRAFT_KEY) || '{}') || {}; } catch (_) { cache = {}; }
      if (typeof cache !== 'object' || Array.isArray(cache)) cache = {};
      return cache;
    };
    const write = () => {
      try {
        if (Object.keys(read()).length) storage.setItem(DRAFT_KEY, JSON.stringify(cache));
        else storage.removeItem(DRAFT_KEY);
        return true;
      } catch (_) { return false; }
    };
    return {
      all: () => Object.assign({}, read()),
      keys: () => Object.keys(read()),
      get: (key) => read()[key] || null,
      set(key, points, base) { read()[key] = { points: clonePoints(points), base: clonePoints(base), savedAt: Date.now() }; return write(); },
      remove(key) { delete read()[key]; return write(); }
    };
  }

  /** Группы меток с названием препарата и снимком, в порядке данных. */
  function listGroups(H) {
    const seen = new Set();
    return (H.structureSlides || []).filter((group) => {
      const key = groupKey(group);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((group) => {
      const slide = (H.byId && H.byId[group.slideId]) || {};
      const key = groupKey(group);
      return { key, group, slideId: group.slideId, name: slide.name || group.slideId, sub: key !== group.slideId ? key : '', image: group.image || slide.image || '' };
    });
  }

  /* -------------------------------------------------------------- UI */

  function mount(host, options = {}) {
    const doc = host.ownerDocument, win = doc.defaultView;
    const AT = win.AT;
    const H = options.histology || win.HistologyPrototype;
    const overrides = options.overrides || win.HistologyOverrides;
    const storage = options.storage || win.localStorage;
    const toast = options.toast || ((m, k) => AT && AT.ui && AT.ui.toast(m, k));
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const icon = (name) => (AT && AT.ui && AT.ui.icon ? AT.ui.icon(name) : '');
    if (!H || !H.structureSlides) { host.innerHTML = '<p class="muted">Данные гистологии не загружены.</p>'; return () => {}; }

    const groups = listGroups(H);
    const drafts = createDrafts(storage);
    const working = new Map(); // key → редактируемая копия точек
    const published = (key) => {
      const g = groups.find((x) => x.key === key);
      return g ? g.group.points : [];
    };
    const serverKeys = () => { try { return new Set(Object.keys(overrides && overrides.getServerOverrides ? overrides.getServerOverrides() : {})); } catch (_) { return new Set(); } };

    let filter = 'all', query = '';
    let current = groups.find((g) => g.key === options.group) || groups[0];
    let selected = null, placing = false, labels = true, saveTimer = 0, busy = false;
    if (!current) { host.innerHTML = '<p class="muted">Нет препаратов со структурами.</p>'; return () => {}; }

    function points(key = current.key) {
      if (!working.has(key)) {
        const draft = drafts.get(key);
        working.set(key, clonePoints(draft ? draft.points : published(key)));
      }
      return working.get(key);
    }
    const dirty = (key) => !!drafts.get(key) || (working.has(key) && !samePoints(working.get(key), published(key)));
    const selectedPoint = () => points().find((p) => p.id === selected) || null;
    const selectedIndex = () => points().findIndex((p) => p.id === selected);
    const initialPoint = points().find((p) => p.id === options.point);
    selected = initialPoint ? initialPoint.id : (points()[0] ? points()[0].id : null);

    // Черновик пишем сразу после паузы в наборе — и при уходе со страницы.
    function persist(key = current.key) {
      clearTimeout(saveTimer); saveTimer = 0;
      const pts = points(key);
      const ok = samePoints(pts, published(key)) ? drafts.remove(key) : drafts.set(key, pts, published(key));
      if (!ok) toast('Не удалось сохранить черновик на устройстве', 'warn');
      updateStatus(); updateSlideItem(key);
    }
    function changed() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => persist(), 250);
      updateStatus();
    }

    /* ---------------- разметка: собирается один раз, дальше — точечные обновления */
    host.innerHTML =
      '<div class="se" data-se>' +
        '<header class="se-bar">' +
          '<div class="se-bar__title"><span class="se-kicker">Препарат</span><strong data-se-title></strong><span class="se-bar__meta" data-se-meta></span></div>' +
          '<p class="se-status" data-se-status role="status" aria-live="polite"></p>' +
          '<div class="se-bar__actions">' +
            '<button type="button" class="btn btn--ghost" data-se="revert">Отменить изменения</button>' +
            '<button type="button" class="btn btn--ghost" data-se="publish-all" hidden></button>' +
            '<button type="button" class="btn btn--primary" data-se="publish">' + icon('upload') + '<span>Опубликовать</span><kbd>Ctrl S</kbd></button>' +
          '</div>' +
        '</header>' +
        '<div class="se-legacy" data-se-legacy hidden></div>' +
        '<div class="se-grid">' +
          '<aside class="se-slides" aria-label="Препараты">' +
            '<label class="se-search">' + icon('search') + '<input type="search" data-se-search placeholder="Препарат или структура" aria-label="Поиск препарата"></label>' +
            '<div class="se-filter segmented" role="group" aria-label="Фильтр препаратов">' +
              [['all', 'Все'], ['drafts', 'Черновики'], ['server', 'Опубликованные правки']].map(([id, label]) => '<button type="button" class="segmented__btn' + (id === filter ? ' is-active' : '') + '" data-se-filter="' + id + '" aria-pressed="' + (id === filter) + '">' + label + '</button>').join('') +
            '</div>' +
            '<select class="se-slide-select input" data-se-select aria-label="Препарат"></select>' +
            '<ol class="se-slide-list" data-se-slides></ol>' +
          '</aside>' +
          '<section class="se-stage-col" aria-label="Снимок">' +
            '<div class="se-stage-tools">' +
              '<button type="button" class="btn btn--ghost btn--sm" data-se="prev-slide" aria-label="Предыдущий препарат">' + icon('arrowLeft') + '</button>' +
              '<button type="button" class="btn btn--ghost btn--sm" data-se="next-slide" aria-label="Следующий препарат">' + icon('arrowRight') + '</button>' +
              '<label class="se-toggle"><input type="checkbox" data-se-labels checked> Подписи на снимке</label>' +
              '<span class="se-hint" data-se-hint></span>' +
            '</div>' +
            '<div class="se-stage" data-se-stage><div class="se-stage__frame" data-se-frame><img data-se-image alt=""><svg class="se-extents" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-se-extents></svg><div class="se-markers" data-se-markers></div></div></div>' +
          '</section>' +
          '<section class="se-editor" aria-label="Структуры препарата">' +
            '<div class="se-points-head"><h3>Структуры <span data-se-count></span></h3><button type="button" class="btn btn--primary btn--sm" data-se="add">+ Добавить</button></div>' +
            '<ol class="se-points" data-se-points></ol>' +
            '<form class="se-form" data-se-form autocomplete="off" novalidate></form>' +
          '</section>' +
        '</div>' +
        '<details class="se-help"><summary>Горячие клавиши</summary><ul>' +
          '<li><kbd>Ctrl</kbd>+<kbd>S</kbd> — опубликовать препарат</li>' +
          '<li><kbd>Alt</kbd>+<kbd>↓</kbd> / <kbd>Alt</kbd>+<kbd>↑</kbd> — следующая / предыдущая структура</li>' +
          '<li><kbd>Alt</kbd>+<kbd>PageDown</kbd> / <kbd>Alt</kbd>+<kbd>PageUp</kbd> — следующий / предыдущий препарат</li>' +
          '<li><kbd>Alt</kbd>+<kbd>N</kbd> — новая структура; затем щёлкните по снимку</li>' +
          '<li>Стрелки на выбранной метке — сдвиг на 0,5 % (с <kbd>Shift</kbd> — на 2 %); двойной щелчок по снимку — новая структура в этом месте</li>' +
        '</ul></details>' +
      '</div>';

    const $ = (sel) => host.querySelector(sel);
    const el = {
      title: $('[data-se-title]'), meta: $('[data-se-meta]'), status: $('[data-se-status]'),
      publish: $('[data-se="publish"]'), publishAll: $('[data-se="publish-all"]'), revert: $('[data-se="revert"]'),
      search: $('[data-se-search]'), select: $('[data-se-select]'), slides: $('[data-se-slides]'),
      stage: $('[data-se-stage]'), frame: $('[data-se-frame]'), image: $('[data-se-image]'), extents: $('[data-se-extents]'), markers: $('[data-se-markers]'), hint: $('[data-se-hint]'),
      count: $('[data-se-count]'), list: $('[data-se-points]'), form: $('[data-se-form]'), legacy: $('[data-se-legacy]')
    };

    /* ---------------- список препаратов */
    function visibleGroups() {
      const q = query.trim().toLowerCase(), server = serverKeys();
      return groups.filter((g) => {
        if (filter === 'drafts' && !dirty(g.key)) return false;
        if (filter === 'server' && !server.has(g.key)) return false;
        if (!q) return true;
        return (g.name + ' ' + g.key).toLowerCase().includes(q) || points(g.key).some((p) => (p.name + ' ' + p.aliases.join(' ')).toLowerCase().includes(q));
      });
    }
    function slideItem(g, server) {
      const n = points(g.key).length;
      return '<li><button type="button" class="se-slide' + (g.key === current.key ? ' is-active' : '') + '" data-se-slide="' + esc(g.key) + '"' + (g.key === current.key ? ' aria-current="true"' : '') + '>' +
        '<span class="se-slide__name">' + esc(g.name) + '</span>' +
        '<span class="se-slide__meta">' + esc(g.sub || g.slideId) + ' · ' + n + '</span>' +
        (dirty(g.key) ? '<span class="se-dot se-dot--draft" title="Есть неопубликованный черновик">черновик</span>' : server.has(g.key) ? '<span class="se-dot se-dot--server" title="Есть опубликованные правки">правки</span>' : '') +
        '</button></li>';
    }
    function renderSlides() {
      const list = visibleGroups(), server = serverKeys();
      el.slides.innerHTML = list.length ? list.map((g) => slideItem(g, server)).join('') : '<li class="se-empty">Ничего не найдено</li>';
      el.select.innerHTML = groups.map((g) => '<option value="' + esc(g.key) + '"' + (g.key === current.key ? ' selected' : '') + '>' + esc(g.name + (g.sub ? ' · ' + g.sub : '') + ' (' + points(g.key).length + ')' + (dirty(g.key) ? ' • черновик' : '')) + '</option>').join('');
      const active = el.slides.querySelector('.is-active');
      if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
    }
    function updateSlideItem(key) {
      const btn = el.slides.querySelector('[data-se-slide="' + cssEscape(key) + '"]');
      const g = groups.find((x) => x.key === key);
      if (btn && g) btn.parentElement.outerHTML = slideItem(g, serverKeys());
      const opt = Array.from(el.select.options).find((o) => o.value === key);
      if (opt && g) opt.textContent = g.name + (g.sub ? ' · ' + g.sub : '') + ' (' + points(key).length + ')' + (dirty(key) ? ' • черновик' : '');
    }
    function cssEscape(s) { return win.CSS && win.CSS.escape ? win.CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }

    /* ---------------- снимок и метки */
    function renderStage() {
      if (el.image.getAttribute('src') !== current.image) {
        el.image.src = current.image;
        el.image.alt = 'Снимок: ' + current.name;
      }
      updateMarkers();
    }
    function updateMarkers() {
      const pts = points();
      el.markers.innerHTML = pts.map((p, i) =>
        '<button type="button" class="se-marker' + (p.id === selected ? ' is-selected' : '') + (p.x > 72 ? ' se-marker--left' : '') + '" style="left:' + p.x + '%;top:' + p.y + '%" data-se-marker="' + esc(p.id) + '" aria-label="' + esc((i + 1) + '. ' + (p.name || 'без названия')) + '" aria-pressed="' + (p.id === selected) + '">' +
        '<span class="se-marker__num">' + (i + 1) + '</span>' + (labels ? '<span class="se-marker__label">' + esc(p.name || 'без названия') + '</span>' : '') + '</button>').join('');
      el.extents.innerHTML = pts.filter((p) => p.extent).map((p) => '<line class="' + (p.id === selected ? 'is-selected' : '') + '" x1="' + p.extent[0][0] + '" y1="' + p.extent[0][1] + '" x2="' + p.extent[1][0] + '" y2="' + p.extent[1][1] + '"/>').join('');
      el.frame.classList.toggle('is-placing', placing);
      el.hint.textContent = placing ? 'Щёлкните по снимку, чтобы поставить метку. Esc — отмена' : 'Перетащите метку или выберите структуру и нажмите «Указать на снимке»';
    }
    function positionMarker(p) {
      const m = el.markers.querySelector('[data-se-marker="' + cssEscape(p.id) + '"]');
      if (m) { m.style.left = p.x + '%'; m.style.top = p.y + '%'; m.classList.toggle('se-marker--left', p.x > 72); }
      if (p.extent) updateMarkersExtentsOnly();
      const xs = el.form.querySelector('[data-f="x"]'), ys = el.form.querySelector('[data-f="y"]');
      if (p.id === selected && xs && ys) { xs.value = p.x; ys.value = p.y; }
    }
    function updateMarkersExtentsOnly() {
      el.extents.innerHTML = points().filter((p) => p.extent).map((p) => '<line class="' + (p.id === selected ? 'is-selected' : '') + '" x1="' + p.extent[0][0] + '" y1="' + p.extent[0][1] + '" x2="' + p.extent[1][0] + '" y2="' + p.extent[1][1] + '"/>').join('');
    }
    function framePercent(ev) {
      const rect = el.frame.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return { x: ((ev.clientX - rect.left) / rect.width) * 100, y: ((ev.clientY - rect.top) / rect.height) * 100 };
    }

    /* ---------------- список структур и форма */
    function renderPoints() {
      const pts = points(), errors = validate(pts);
      el.count.textContent = '· ' + pts.length;
      el.list.innerHTML = pts.length ? pts.map((p, i) => {
        const bad = errors.some((e) => e.index === i);
        return '<li><button type="button" class="se-point' + (p.id === selected ? ' is-active' : '') + (bad ? ' has-error' : '') + '" data-se-point="' + esc(p.id) + '"' + (p.id === selected ? ' aria-current="true"' : '') + '>' +
          '<span class="se-point__num">' + (i + 1) + '</span><span class="se-point__name">' + esc(p.name || 'Без названия') + '</span>' +
          '<span class="se-point__meta">' + p.aliases.length + ' ' + plural(p.aliases.length, 'вариант', 'варианта', 'вариантов') + '</span></button></li>';
      }).join('') : '<li class="se-empty">Структур пока нет. Нажмите «+ Добавить» или дважды щёлкните по снимку.</li>';
    }
    function updatePointRow(p) {
      const btn = el.list.querySelector('[data-se-point="' + cssEscape(p.id) + '"]');
      if (!btn) return renderPoints();
      btn.querySelector('.se-point__name').textContent = p.name || 'Без названия';
      btn.querySelector('.se-point__meta').textContent = p.aliases.length + ' ' + plural(p.aliases.length, 'вариант', 'варианта', 'вариантов');
      const i = points().indexOf(p);
      btn.classList.toggle('has-error', validate(points()).some((e) => e.index === i));
    }
    function plural(n, one, few, many) { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many; }
    function renderForm(focusField) {
      const p = selectedPoint(), pts = points();
      if (!p) { el.form.innerHTML = '<p class="muted se-form__empty">Выберите структуру в списке или на снимке.</p>'; return; }
      const i = pts.indexOf(p);
      el.form.innerHTML =
        '<div class="se-form__head"><span class="se-kicker">Структура ' + (i + 1) + ' из ' + pts.length + '</span>' +
          '<div class="se-form__nav"><button type="button" class="btn btn--ghost btn--sm" data-se="prev-point"' + (i === 0 ? ' disabled' : '') + ' aria-label="Предыдущая структура" title="Предыдущая (Alt+↑)">' + icon('chevronUp') + '</button><button type="button" class="btn btn--ghost btn--sm" data-se="next-point"' + (i === pts.length - 1 ? ' disabled' : '') + ' aria-label="Следующая структура" title="Следующая (Alt+↓)">' + icon('chevronDown') + '</button></div></div>' +
        '<label class="se-field"><span class="se-field__label">Название — правильный ответ</span><textarea class="se-input se-input--lg se-name" data-f="name" rows="2" maxlength="' + LIMITS.name + '" placeholder="Например: Мозговое вещество тимуса">' + esc(p.name) + '</textarea><span class="se-field__error" data-err="name"></span></label>' +
        '<label class="se-field"><span class="se-field__label">Допустимые варианты ответа <small>по одному на строку</small></span><textarea class="se-input se-textarea" data-f="aliases" rows="5" placeholder="мозговое вещество&#10;медулла">' + esc(p.aliases.join('\n')) + '</textarea><span class="se-field__hint">Регистр и «ё/е» не важны. Если оставить пустым, засчитывается только название.</span><span class="se-field__error" data-err="aliases"></span></label>' +
        '<div class="se-form__place"><button type="button" class="btn btn--ghost" data-se="place">' + icon('target') + ' Указать на снимке</button>' +
          '<label class="se-coord">X % <input class="se-input" type="number" step="0.1" min="0" max="100" data-f="x" value="' + p.x + '"></label>' +
          '<label class="se-coord">Y % <input class="se-input" type="number" step="0.1" min="0" max="100" data-f="y" value="' + p.y + '"></label></div>' +
        '<span class="se-field__error" data-err="position"></span>' +
        '<details class="se-advanced"><summary>Дополнительно</summary>' +
          '<label class="se-field"><span class="se-field__label">ID структуры</span><input class="se-input" data-f="id" maxlength="' + LIMITS.id + '" value="' + esc(p.id) + '"><span class="se-field__hint">По ID хранится прогресс студентов: меняйте только у новых структур.</span><span class="se-field__error" data-err="id"></span></label>' +
          (p.extent ? '<p class="se-field__hint">Структура отмечена отрезком; при перетаскивании он сдвигается целиком.</p><button type="button" class="btn btn--ghost btn--sm" data-se="drop-extent">Убрать отрезок, оставить точку</button>' : '') +
        '</details>' +
        '<div class="se-form__danger"><button type="button" class="btn btn--ghost btn--sm se-danger" data-se="delete">' + icon('trash') + ' Удалить структуру</button></div>';
      showErrors();
      if (focusField) { const f = el.form.querySelector('[data-f="' + focusField + '"]'); if (f) { f.focus(); if (f.select && focusField === 'name' && /^Новая структура/.test(f.value)) f.select(); } }
    }
    function showErrors() {
      const i = selectedIndex(), errors = validate(points());
      el.form.querySelectorAll('[data-err]').forEach((node) => {
        const e = errors.find((x) => x.index === i && x.field === node.dataset.err);
        node.textContent = e ? e.message : '';
        const input = node.parentElement && node.parentElement.querySelector('.se-input');
        if (input) input.toggleAttribute('aria-invalid', !!e);
      });
    }

    /* ---------------- статус и кнопки */
    function updateStatus() {
      const pts = points(), errors = validate(pts), isDirty = dirty(current.key);
      el.title.textContent = current.name;
      el.meta.textContent = (current.sub || current.slideId) + ' · ' + pts.length + ' ' + plural(pts.length, 'структура', 'структуры', 'структур');
      el.status.className = 'se-status' + (errors.length ? ' is-error' : isDirty ? ' is-draft' : ' is-ok');
      el.status.textContent = errors.length ? 'Исправьте: ' + errors[0].message.toLowerCase() + (errors[0].index >= 0 ? ' (структура ' + (errors[0].index + 1) + ')' : '')
        : isDirty ? 'Черновик сохранён на устройстве · не опубликован' : 'Опубликованная версия';
      el.publish.disabled = busy || !isDirty || errors.length > 0;
      el.revert.disabled = busy || !isDirty;
      const others = drafts.keys().filter((k) => k !== current.key || isDirty);
      const n = new Set([...others, ...(isDirty ? [current.key] : [])]).size;
      el.publishAll.hidden = n < 2;
      el.publishAll.disabled = busy;
      el.publishAll.textContent = 'Опубликовать все (' + n + ')';
    }

    function renderAll(focusField) {
      renderSlides(); renderStage(); renderPoints(); renderForm(focusField); updateStatus(); syncUrl();
    }
    function syncUrl() {
      try {
        const hash = '#/admin?section=structures&group=' + encodeURIComponent(current.key) + (selected ? '&point=' + encodeURIComponent(selected) : '');
        if (win.location.hash !== hash) win.history.replaceState(null, '', hash);
      } catch (_) { /* адрес — удобство, не обязательное условие */ }
    }

    /* ---------------- действия */
    function selectPoint(id, focusField) {
      if (!points().some((p) => p.id === id)) return;
      selected = id; placing = false;
      el.list.querySelectorAll('.se-point').forEach((b) => { const on = b.dataset.sePoint === id; b.classList.toggle('is-active', on); if (on) { b.setAttribute('aria-current', 'true'); if (b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); } else b.removeAttribute('aria-current'); });
      updateMarkers(); renderForm(focusField); syncUrl();
    }
    function stepPoint(delta) {
      const pts = points(), i = selectedIndex();
      const next = pts[Math.max(0, Math.min(pts.length - 1, (i < 0 ? 0 : i + delta)))];
      if (next) selectPoint(next.id, 'name');
    }
    function openGroup(key, pointId) {
      const g = groups.find((x) => x.key === key);
      if (!g || g === current) return;
      if (saveTimer) persist();
      current = g; placing = false;
      const pts = points();
      selected = (pts.find((p) => p.id === pointId) || pts[0] || {}).id || null;
      renderAll();
    }
    function stepGroup(delta) {
      const list = visibleGroups().length ? visibleGroups() : groups;
      const i = list.indexOf(current);
      const next = list[i < 0 ? 0 : (i + delta + list.length) % list.length];
      if (next) openGroup(next.key);
    }
    function addPoint(at) {
      const pts = points();
      if (pts.length >= LIMITS.points) { toast('На препарате уже ' + LIMITS.points + ' структур — это максимум', 'warn'); return; }
      const p = { id: uniqueId(pts, 'new'), name: 'Новая структура', aliases: [], x: 50, y: 50 };
      if (at) movePoint(p, at.x, at.y);
      pts.push(p); selected = p.id; placing = !at;
      changed(); renderPoints(); updateMarkers(); renderForm('name'); updateSlideItem(current.key); syncUrl();
    }
    function deletePoint() {
      const p = selectedPoint(); if (!p) return;
      if (!win.confirm('Удалить структуру «' + (p.name || 'без названия') + '»? До публикации это можно отменить кнопкой «Отменить изменения».')) return;
      const pts = points(), i = pts.indexOf(p);
      pts.splice(i, 1);
      selected = (pts[Math.min(i, pts.length - 1)] || {}).id || null;
      changed(); renderPoints(); updateMarkers(); renderForm(); updateSlideItem(current.key);
    }
    function revert() {
      if (!dirty(current.key)) return;
      if (!win.confirm('Отменить все неопубликованные изменения препарата «' + current.name + '»?')) return;
      drafts.remove(current.key);
      working.set(current.key, clonePoints(published(current.key)));
      const pts = points();
      if (!pts.some((p) => p.id === selected)) selected = pts[0] ? pts[0].id : null;
      renderAll(); toast('Изменения отменены');
    }
    async function publishKey(key) {
      const pts = points(key), errors = validate(pts);
      if (errors.length) throw new Error('invalid');
      const payload = toPayload(pts);
      if (!overrides || !overrides.put) throw new Error('no_api');
      await overrides.put(key, payload);
      const g = groups.find((x) => x.key === key);
      // Обновляем данные в памяти: тренажёр покажет новые метки без перезагрузки.
      if (g) g.group.points = payload.map((p) => Object.assign({}, p));
      if (typeof H.refreshStructureTasks === 'function') H.refreshStructureTasks();
      working.set(key, clonePoints(payload));
      drafts.remove(key);
    }
    function errorText(err) {
      const code = err && err.message;
      return ({ need_auth: 'нужно войти в аккаунт администратора', forbidden: 'нет прав администратора', invalid_points: 'сервер отклонил данные', invalid_slide: 'неверный ключ препарата', invalid: 'в препарате есть ошибки', no_api: 'нет связи с сервером' })[code] || 'не удалось сохранить, проверьте интернет';
    }
    async function publish(keys) {
      if (busy) return;
      if (saveTimer) persist();
      busy = true; updateStatus();
      const done = [], failed = [];
      for (const key of keys) {
        try { await publishKey(key); done.push(key); } catch (err) { failed.push([key, err]); }
      }
      busy = false;
      renderAll();
      if (failed.length) toast('Не опубликовано: ' + errorText(failed[0][1]) + (failed.length > 1 ? ' (' + failed.length + ')' : ''), 'warn');
      else toast(done.length > 1 ? 'Опубликовано препаратов: ' + done.length : 'Опубликовано — метки видят все');
    }
    const draftKeys = () => Array.from(new Set([...drafts.keys(), ...(dirty(current.key) ? [current.key] : [])]));

    /* ---------------- старые локальные правки (до админ-панели) */
    function renderLegacy() {
      let legacy = {};
      try { legacy = JSON.parse(storage.getItem(LEGACY_KEY) || '{}') || {}; } catch (_) { legacy = {}; }
      const keys = Object.keys(legacy).filter((k) => Array.isArray(legacy[k]) && groups.some((g) => g.key === k));
      el.legacy.hidden = !keys.length;
      if (!keys.length) return;
      el.legacy.innerHTML = '<p><strong>Найдены старые локальные правки</strong> (' + keys.length + ' ' + plural(keys.length, 'препарат', 'препарата', 'препаратов') + '). Они видны только на этом устройстве. Перенесите их в черновики, чтобы проверить и опубликовать.</p>' +
        '<div class="se-legacy__actions"><button type="button" class="btn btn--primary btn--sm" data-se="legacy-import">Перенести в черновики</button><button type="button" class="btn btn--ghost btn--sm" data-se="legacy-drop">Удалить старые правки</button></div>';
      el.legacy.dataset.keys = JSON.stringify(keys);
      el.legacy._data = legacy;
    }
    function legacyImport() {
      const legacy = el.legacy._data || {};
      for (const key of JSON.parse(el.legacy.dataset.keys || '[]')) {
        const pts = clonePoints(legacy[key]).filter((p) => p.id && p.name);
        working.set(key, pts); drafts.set(key, pts, published(key));
      }
      try { storage.removeItem(LEGACY_KEY); } catch (_) { /* удалим в следующий раз */ }
      renderLegacy(); renderAll(); toast('Старые правки перенесены в черновики');
    }

    /* ---------------- события */
    function onClick(ev) {
      const t = ev.target.closest('[data-se],[data-se-slide],[data-se-point],[data-se-filter]');
      if (!t || !host.contains(t)) return;
      if (t.dataset.seSlide) return openGroup(t.dataset.seSlide);
      if (t.dataset.sePoint) return selectPoint(t.dataset.sePoint, 'name');
      if (t.dataset.seFilter) {
        filter = t.dataset.seFilter;
        host.querySelectorAll('[data-se-filter]').forEach((b) => { const on = b.dataset.seFilter === filter; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
        return renderSlides();
      }
      const action = t.dataset.se;
      if (action === 'publish') publish([current.key]);
      else if (action === 'publish-all') publish(draftKeys());
      else if (action === 'revert') revert();
      else if (action === 'add') addPoint();
      else if (action === 'delete') deletePoint();
      else if (action === 'prev-point') stepPoint(-1);
      else if (action === 'next-point') stepPoint(1);
      else if (action === 'prev-slide') stepGroup(-1);
      else if (action === 'next-slide') stepGroup(1);
      else if (action === 'place') { placing = !placing; updateMarkers(); }
      else if (action === 'drop-extent') { const p = selectedPoint(); if (p) { delete p.extent; changed(); updateMarkers(); renderForm(); } }
      else if (action === 'legacy-import') legacyImport();
      else if (action === 'legacy-drop') { if (win.confirm('Удалить старые локальные правки без переноса?')) { try { storage.removeItem(LEGACY_KEY); } catch (_) { /* ignore */ } renderLegacy(); } }
    }
    function onInput(ev) {
      const f = ev.target.dataset && ev.target.dataset.f;
      if (f && el.form.contains(ev.target)) {
        const p = selectedPoint(); if (!p) return;
        if (f === 'name') {
          // Название — одна строка; поле высокое, чтобы длинные названия были видны целиком.
          if (/[\r\n]/.test(ev.target.value)) ev.target.value = ev.target.value.replace(/[\r\n]+/g, ' ');
          p.name = ev.target.value;
        }
        else if (f === 'aliases') p.aliases = parseAliases(ev.target.value);
        else if (f === 'x' || f === 'y') { const v = parseFloat(ev.target.value); if (!Number.isFinite(v)) return; movePoint(p, f === 'x' ? v : p.x, f === 'y' ? v : p.y); positionMarker(p); }
        else if (f === 'id') {
          const old = p.id; p.id = ev.target.value.trim();
          selected = p.id;
          const row = el.list.querySelector('[data-se-point="' + cssEscape(old) + '"]'); if (row) row.dataset.sePoint = p.id;
          const marker = el.markers.querySelector('[data-se-marker="' + cssEscape(old) + '"]'); if (marker) marker.dataset.seMarker = p.id;
        }
        if (f === 'name') {
          const marker = el.markers.querySelector('[data-se-marker="' + cssEscape(p.id) + '"] .se-marker__label');
          if (marker) marker.textContent = p.name || 'без названия';
        }
        updatePointRow(p); showErrors(); changed();
        return;
      }
      if (ev.target === el.search) { query = el.search.value; renderSlides(); }
    }
    function onChange(ev) {
      if (ev.target === el.select) openGroup(el.select.value);
      else if (ev.target.matches('[data-se-labels]')) { labels = ev.target.checked; updateMarkers(); }
      else if (ev.target.dataset && ev.target.dataset.f === 'aliases') {
        // После правки приводим текст к списку, который реально сохранится.
        const p = selectedPoint(); if (p) ev.target.value = p.aliases.join('\n');
      }
    }
    function onFocusOut(ev) { if (el.form.contains(ev.target) && saveTimer) persist(); }

    let drag = null;
    function onPointerDown(ev) {
      const marker = ev.target.closest('[data-se-marker]');
      if (marker && el.markers.contains(marker)) {
        ev.preventDefault();
        const id = marker.dataset.seMarker;
        if (id !== selected) selectPoint(id);
        drag = { id, moved: false, pointerId: ev.pointerId };
        try { el.frame.setPointerCapture(ev.pointerId); } catch (_) { /* jsdom */ }
        return;
      }
      if (placing && el.frame.contains(ev.target)) {
        const at = framePercent(ev), p = selectedPoint();
        if (at && p) { movePoint(p, at.x, at.y); placing = false; changed(); updateMarkers(); positionMarker(p); const f = el.form.querySelector('[data-f="name"]'); if (f) f.focus(); }
      }
    }
    function onPointerMove(ev) {
      if (!drag) return;
      const at = framePercent(ev), p = points().find((x) => x.id === drag.id);
      if (!at || !p) return;
      drag.moved = true; movePoint(p, at.x, at.y); positionMarker(p);
    }
    function onPointerUp() {
      if (!drag) return;
      const moved = drag.moved; drag = null;
      if (moved) changed();
    }
    function onDblClick(ev) {
      if (ev.target.closest('[data-se-marker]') || !el.frame.contains(ev.target)) return;
      const at = framePercent(ev); if (at) addPoint(at);
    }
    function onKeyDown(ev) {
      if (!host.isConnected || ev.defaultPrevented) return;
      if (ev.target !== doc.body && ev.target !== doc.documentElement && !host.contains(ev.target)) return;
      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && !ev.altKey && (ev.key === 's' || ev.key === 'S' || ev.key === 'ы' || ev.key === 'Ы')) { ev.preventDefault(); if (!el.publish.disabled) publish([current.key]); else if (saveTimer) persist(); return; }
      if (ev.altKey && !mod) {
        if (ev.key === 'ArrowDown') { ev.preventDefault(); return stepPoint(1); }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); return stepPoint(-1); }
        if (ev.key === 'PageDown') { ev.preventDefault(); return stepGroup(1); }
        if (ev.key === 'PageUp') { ev.preventDefault(); return stepGroup(-1); }
        if (ev.code === 'KeyN') { ev.preventDefault(); return addPoint(); }
      }
      // Enter в названии — переход к вариантам ответа.
      if (ev.key === 'Enter' && !mod && !ev.shiftKey && ev.target.dataset && ev.target.dataset.f === 'name') { ev.preventDefault(); const next = el.form.querySelector('[data-f="aliases"]'); if (next) next.focus(); return; }
      if (ev.key === 'Escape' && placing) { placing = false; updateMarkers(); return; }
      const marker = ev.target.closest && ev.target.closest('[data-se-marker]');
      if (marker && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key) && !ev.altKey && !mod) {
        ev.preventDefault();
        const p = points().find((x) => x.id === marker.dataset.seMarker); if (!p) return;
        const step = ev.shiftKey ? 2 : 0.5;
        movePoint(p, p.x + (ev.key === 'ArrowRight' ? step : ev.key === 'ArrowLeft' ? -step : 0), p.y + (ev.key === 'ArrowDown' ? step : ev.key === 'ArrowUp' ? -step : 0));
        positionMarker(p); changed();
      }
    }
    // Перезагрузка или закрытие вкладки — дописываем черновик немедленно.
    const onLeave = () => { if (saveTimer) persist(); };

    host.addEventListener('click', onClick);
    host.addEventListener('input', onInput);
    host.addEventListener('change', onChange);
    host.addEventListener('focusout', onFocusOut);
    doc.addEventListener('keydown', onKeyDown);
    el.frame.addEventListener('pointerdown', onPointerDown);
    el.frame.addEventListener('pointermove', onPointerMove);
    el.frame.addEventListener('pointerup', onPointerUp);
    el.frame.addEventListener('pointercancel', onPointerUp);
    el.frame.addEventListener('dblclick', onDblClick);
    el.form.addEventListener('submit', (ev) => ev.preventDefault());
    win.addEventListener('beforeunload', onLeave);
    win.addEventListener('pagehide', onLeave);

    renderLegacy();
    renderAll();

    return function cleanup() {
      onLeave();
      doc.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('beforeunload', onLeave);
      win.removeEventListener('pagehide', onLeave);
    };
  }

  const api = { mount, groupKey, listGroups, cleanPoint, clonePoints, samePoints, parseAliases, uniqueId, movePoint, validate, toPayload, createDrafts, DRAFT_KEY, LEGACY_KEY, LIMITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MedzoAdminStructures = api;
})(typeof window !== 'undefined' ? window : globalThis);
