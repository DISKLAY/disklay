/* Фото с меткой в карточке навыка миологии (2 коллоквиум).
   Данные — js/myology-atlas-data.js (scripts/import_atlas.cjs).
   Два режима:
     «Показать на фото» — снимок сразу приближен к структуре, метка видна;
     «Найти самому»     — снимок целиком, метка скрыта до «Показать метку»
                          или до самооценки («Знаю и покажу» / «Повторить»).
   Блок перерисовывает только себя; выбранный режим сохраняется между карточками. */
(function () {
  'use strict';
  const atlas = window.MedzoMyologyAtlas;
  if (!atlas) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ZOOM_MIN = 0.32, ZOOM_MAX = 5, ZOOM_STEP = 1.28;
  const ICONS = {
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    reset: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'
  };
  const icon = name => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' + ICONS[name] + '</svg>';

  // Режим живёт до перезагрузки: открыл «Найти самому» — следующие карточки тоже так.
  let mode = null;
  let ui = { id: null, pic: 0, revealed: false };

  /** Все снимки навыка: [{ key, structure, pic }]. */
  function picsFor(id) {
    const keys = atlas.skills[id] || [];
    const list = [];
    keys.forEach(key => {
      const structure = atlas.structures[key];
      if (structure) structure.pics.forEach(pic => list.push({ key, structure, pic }));
    });
    return list;
  }
  const has = id => picsFor(id).length > 0;

  function kind(file) {
    return file[0] === 'p' ? 'Планшет' : file[0] === 'f' ? 'Препарат' : file[0] === 'a' ? 'Атлас Грея' : 'Кадр видео';
  }
  function fullLabel(pic, revealed) {
    const file = pic[0], tag = pic[4], n = file.replace(/^[a-z]+/, '').split('_')[0];
    if (file[0] === 'p') return 'Планшет · с. ' + n + (revealed && tag !== '~' && tag !== '-' ? ' · № ' + tag.split(',').join(', ') : '');
    if (file[0] === 'f') return 'Препарат · фото ' + n;
    if (file[0] === 'a') return 'Атлас Грея · рис. ' + n;
    return 'Кадр из видео';
  }
  function tabLabels(list) {
    const total = {}, seen = {};
    list.forEach(({ pic }) => { const k = kind(pic[0]); total[k] = (total[k] || 0) + 1; });
    return list.map(({ pic }) => { const k = kind(pic[0]); seen[k] = (seen[k] || 0) + 1; return total[k] > 1 ? k + ' ' + seen[k] : k; });
  }
  function sync(id) {
    if (ui.id !== id) ui = { id, pic: 0, revealed: false };
    const list = picsFor(id);
    if (ui.pic >= list.length) ui.pic = 0;
    return list;
  }
  const marksShown = () => mode === 'show' || ui.revealed;

  function inner(id) {
    const list = sync(id);
    if (!list.length) return '';
    if (!mode) {
      return '<div class="myo-atlas__intro"><span class="myo-atlas__badge" aria-hidden="true">●</span><p>Есть на фото: ' + list.length + ' ' + (list.length === 1 ? 'снимок' : list.length < 5 ? 'снимка' : 'снимков') + ' с меткой</p></div>' +
        '<div class="myo-atlas__start"><button type="button" class="btn btn--ghost btn--sm" data-atlas="show">Показать на фото</button><button type="button" class="btn btn--ghost btn--sm" data-atlas="find">Найти самому</button></div>';
    }
    const { structure, pic } = list[ui.pic], shown = marksShown(), labels = tabLabels(list);
    const tabs = list.length > 1
      ? '<div class="myo-atlas__tabs" role="group" aria-label="Снимки">' + list.map((entry, i) =>
        '<button type="button" class="myo-atlas__tab' + (i === ui.pic ? ' is-active' : '') + '" data-atlas="pic" data-index="' + i + '" aria-pressed="' + (i === ui.pic) + '">' + esc(labels[i]) + '</button>').join('') + '</div>'
      : '';
    const modes = '<div class="myo-atlas__modes" role="group" aria-label="Режим фото">' +
      [['show', 'С меткой'], ['find', 'Найти самому']].map(([value, label]) =>
        '<button type="button" class="myo-atlas__mode' + (mode === value ? ' is-active' : '') + '" data-atlas="' + value + '" aria-pressed="' + (mode === value) + '">' + label + '</button>').join('') +
      '<button type="button" class="myo-atlas__close" data-atlas="close" aria-label="Скрыть фото">×</button></div>';
    const alt = shown ? 'Фото: ' + structure.r + ' (' + structure.l + '), отмечено кружком' : 'Фото для самопроверки: найдите структуру';
    const scene = '<div class="myo-atlas__scene' + (shown ? '' : ' is-hidden-mark') + '" data-atlas-scene>' +
      '<img draggable="false" alt="' + esc(alt) + '" src="' + esc(atlas.base + pic[0] + '.webp') + '" decoding="async">' +
      '<div class="myo-atlas__dots" aria-hidden="true"></div>' +
      '<span class="myo-atlas__tag">' + esc(fullLabel(pic, shown)) + '</span>' +
      '<div class="myo-atlas__zoom">' +
        '<button type="button" data-atlas-zoom="minus" aria-label="Уменьшить">' + icon('minus') + '</button>' +
        '<button type="button" data-atlas-zoom="reset" aria-label="Исходный масштаб">' + icon('reset') + '</button>' +
        '<button type="button" data-atlas-zoom="plus" aria-label="Увеличить">' + icon('plus') + '</button>' +
      '</div></div>';
    const approx = pic[4] === '~';
    const caption = shown
      ? '<div class="myo-atlas__answer"><p class="myo-atlas__name"><strong lang="la">' + esc(structure.l) + '</strong> — ' + esc(structure.r) + '</p>' +
        (structure.t ? '<p class="myo-atlas__tip"><b>' + (approx ? 'По ориентирам' : 'Как найти') + ':</b> ' + esc(structure.t) + '</p>' : '') +
        (approx ? '<p class="myo-atlas__note">Пунктир — примерная область структуры.</p>' : '') + '</div>'
      : '<div class="myo-atlas__ask"><p>Найдите структуру на снимке, затем проверьте себя.</p><button type="button" class="btn btn--primary btn--sm" data-atlas="reveal">Показать метку</button></div>';
    return modes + tabs + scene + caption;
  }

  function html(id) {
    if (!has(id)) return '';
    return '<section class="myo-atlas" data-myo-atlas data-skill="' + esc(id) + '" aria-label="Фото с меткой">' + inner(id) + '</section>';
  }

  /* Положение снимка: «с меткой» — приближение к структуре (sw — её доля ширины),
     «найти самому» — снимок целиком по центру, чтобы кадр не выдавал ответ. */
  function setupScene(box) {
    const scene = box.querySelector('[data-atlas-scene]');
    if (!scene) return;
    const img = scene.querySelector('img'), dots = scene.querySelector('.myo-atlas__dots');
    const list = picsFor(ui.id), entry = list[ui.pic];
    if (!entry) return;
    const [, x, y, sw, tag, extra] = entry.pic;
    const points = [[x, y]].concat(extra || []);
    const focus = mode === 'show';
    let z = 1, u = 0, v = 0, drag = null;
    function paint() {
      if (!scene.isConnected || !img.naturalWidth) return;
      const W = scene.clientWidth, H = scene.clientHeight, ratio = img.naturalHeight / img.naturalWidth;
      if (!W || !H) return;
      const base = focus ? Math.max(W / (Math.max(sw, 0.05) * 1.35), H / ratio, W) : Math.min(W, H / ratio);
      const w = base * z, h = w * ratio, fx = focus ? x : 0.5, fy = focus ? y : 0.5;
      const offset = (len, size, p, t) => size < len ? (len - size) / 2 : Math.min(0, Math.max(len - size, len / 2 - p * size + t));
      const left = offset(W, w, fx, u), top = offset(H, h, fy, v);
      u = w < W ? 0 : left - W / 2 + fx * w; v = h < H ? 0 : top - H / 2 + fy * h;
      img.style.width = w + 'px';
      img.style.transform = 'translate(' + left + 'px,' + top + 'px)';
      scene.classList.toggle('is-pannable', w > W + 1 || h > H + 1);
      dots.innerHTML = marksShown()
        ? points.map(([dx, dy]) => '<i class="myo-atlas__dot' + (tag === '~' ? ' is-approx' : '') + '" style="left:' + (left + dx * w) + 'px;top:' + (top + dy * h) + 'px"></i>').join('')
        : '';
    }
    scene.adjust = action => {
      if (action === 'reset') { z = 1; u = v = 0; }
      else z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * (action === 'plus' ? ZOOM_STEP : 1 / ZOOM_STEP)));
      paint();
    };
    scene.repaint = paint;
    scene.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || !scene.classList.contains('is-pannable')) return;
      drag = [e.clientX - u, e.clientY - v];
      try { scene.setPointerCapture(e.pointerId); } catch (err) { /* jsdom */ }
    });
    scene.addEventListener('pointermove', e => { if (!drag) return; u = e.clientX - drag[0]; v = e.clientY - drag[1]; paint(); });
    const stop = () => { drag = null; };
    scene.addEventListener('pointerup', stop);
    scene.addEventListener('pointercancel', stop);
    img.addEventListener('load', paint);
    paint();
  }

  function redraw(box, focusSelector) {
    box.innerHTML = inner(ui.id);
    setupScene(box);
    if (focusSelector) box.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  /** Подключает обработчики к карточке; вызывается при каждом mount экрана прогона. */
  function mount(view) {
    const box = view.querySelector('[data-myo-atlas]');
    if (!box) return () => {};
    sync(Number(box.dataset.skill) || box.dataset.skill);
    setupScene(box);
    box.addEventListener('click', e => {
      const zoom = e.target.closest('[data-atlas-zoom]');
      if (zoom) { box.querySelector('[data-atlas-scene]')?.adjust(zoom.dataset.atlasZoom); return; }
      const btn = e.target.closest('[data-atlas]');
      if (!btn) return;
      const action = btn.dataset.atlas;
      if (action === 'show' || action === 'find') { mode = action; redraw(box, '[data-atlas="' + action + '"]'); }
      else if (action === 'close') { mode = null; redraw(box, '[data-atlas="show"]'); }
      else if (action === 'pic') { ui.pic = Number(btn.dataset.index) || 0; redraw(box, '[data-atlas="pic"][data-index="' + ui.pic + '"]'); }
      else if (action === 'reveal') { ui.revealed = true; redraw(box, '[data-atlas-scene] img'); }
    });
    const resize = () => box.querySelector('[data-atlas-scene]')?.repaint?.();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }

  /** Самооценка выставлена — в режиме «Найти самому» открываем метку. */
  function reveal(view) {
    const box = view.querySelector('[data-myo-atlas]');
    if (!box || mode !== 'find' || ui.revealed) return;
    ui.revealed = true;
    redraw(box);
  }

  window.MedzoMyologyAtlasView = { html, mount, reveal, has, picsFor };
})();
