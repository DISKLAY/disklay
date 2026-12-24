/* Фото с меткой в карточке навыка миологии (2 коллоквиум).
   Данные — js/myology-atlas-data.js (scripts/import_atlas.cjs).
   В карточке одна кнопка «Показать на фото». Она открывает общий просмотрщик
   сайта (js/image-zoom.js) со всеми снимками навыка. Метка скрыта, пока не
   нажата «Показать метку»: сначала найти структуру самому. */
(function () {
  'use strict';
  const atlas = window.MedzoMyologyAtlas;
  if (!atlas) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const PHOTO_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.2"/><path d="M8 5l1.5-2h5L16 5"/></svg>';

  /** Все снимки навыка: [{ structure, pic }]. */
  function picsFor(id) {
    const list = [];
    (atlas.skills[id] || []).forEach(key => {
      const structure = atlas.structures[key];
      if (structure) structure.pics.forEach(pic => list.push({ structure, pic }));
    });
    return list;
  }
  const has = id => picsFor(id).length > 0;
  const plural = n => n % 10 === 1 && n % 100 !== 11 ? 'снимок' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'снимка' : 'снимков';

  function sourceLabel(pic, withNumber) {
    const file = pic[0], tag = pic[4], n = file.replace(/^[a-z]+/, '').split('_')[0];
    if (file[0] === 'p') return 'Планшет · с. ' + n + (withNumber && tag !== '~' && tag !== '-' ? ' · № ' + tag.split(',').join(', ') : '');
    if (file[0] === 'f') return 'Препарат · фото ' + n;
    if (file[0] === 'a') return 'Атлас Грея · рис. ' + n;
    if (file[0] === 'd') return 'Рисунок' + (withNumber && tag !== '~' && tag !== '-' ? ' · № ' + tag.split(',').join(', ') : '');
    return 'Кадр из видео';
  }

  /** Снимки одной структуры атласа (пункт билета). */
  function picsForKey(key) {
    const structure = atlas.structures[key];
    return structure ? structure.pics.map(pic => ({ structure, pic })) : [];
  }
  /** Элементы для MedzoImageZoom.open: снимок, метки в долях, подпись до и после. */
  function items(id) { return toItems(picsFor(id)); }
  function itemsForKey(key) { return toItems(picsForKey(key)); }
  function toItems(list) {
    return list.map(({ structure, pic }) => {
      const [file, x, y, , tag, extra, poly, hidden] = pic, approx = tag === '~';
      // pic[6] — вместо кружка обведённая область [[x, y], …] (x, y — её центр)
      // или набор линий [[[x, y], …], …] (края мышц вдоль борозды).
      const marks = Array.isArray(poly) && Array.isArray(poly[0]) && Array.isArray(poly[0][0])
        // С номером на снимке — ещё и кружок у номера.
        ? [{ x, y, lines: poly }].concat(/^\d/.test(tag) ? [{ x, y, approx: false }] : [])
        : Array.isArray(poly) && poly.length > 2
        // pic[7] — часть области, закрытая другой мышцей: пунктир со штриховкой, под видимой частью.
        ? (Array.isArray(hidden) && hidden.length > 2 ? [{ x, y, poly: hidden, hidden: true }] : []).concat(approx ? { x, y, poly, approx } : { x, y, poly })
        : [[x, y]].concat(extra || []).map(([mx, my]) => ({ x: mx, y: my, approx }));
      const tip = structure.t ? ' ' + (approx ? 'По ориентирам: ' : 'Как найти: ') + structure.t : '';
      return {
        src: atlas.base + file + '.webp',
        alt: 'Найдите структуру на снимке',
        caption: sourceLabel(pic, false) + ' — найдите структуру, затем «Показать метку»',
        marks,
        markCaption: sourceLabel(pic, true) + ' — ' + structure.l + ' (' + structure.r + ').' + tip + (approx ? ' Пунктир — примерная область.' : '')
      };
    });
  }

  function html(id) {
    const count = picsFor(id).length;
    if (!count) return '';
    return '<div class="myo-atlas" data-myo-atlas data-skill="' + esc(id) + '">' +
      '<button type="button" class="btn btn--ghost btn--sm myo-atlas__open" data-atlas="open">' + PHOTO_ICON + '<span>Показать на фото</span></button>' +
      (count > 1 ? '<span class="myo-atlas__count">' + count + ' ' + plural(count) + '</span>' : '') +
      '</div>';
  }

  /** Подключает кнопку карточки; вызывается при каждом mount экрана прогона. */
  function mount(view) {
    const box = view.querySelector('[data-myo-atlas]');
    if (!box) return () => {};
    box.addEventListener('click', e => {
      const button = e.target.closest('[data-atlas="open"]');
      if (!button || !window.MedzoImageZoom) return;
      const list = items(box.dataset.skill).map(item => Object.assign(item, { opener: button }));
      window.MedzoImageZoom.open(list, 0);
    });
    return () => {};
  }

  window.MedzoMyologyAtlasView = { html, mount, has, picsFor, items, picsForKey, itemsForKey, PHOTO_ICON };
})();
