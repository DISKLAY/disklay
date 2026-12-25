/* Фото «тыков» в карточке навыка 1 коллоквиума (остеология).
   Данные — js/anatomy-skills-photos-data.js. У каждого снимка две версии:
   с закрытыми подписями (плашки) и оригинал с подписями.
   В карточке кнопка «Показать на фото» открывает общий просмотрщик
   (js/image-zoom.js): сначала снимок без подписей — найти структуру самому,
   «Показать метку» обводит плашку нужной подписи (линия от неё ведёт к
   структуре); следующий снимок — тот же препарат с подписями.
   На экране настройки — кнопка «Фото тыков» со всеми снимками подряд. */
(function () {
  'use strict';
  const data = window.AnatomySkillsPhotos;
  if (!data) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.2"/><path d="M8 5l1.5-2h5L16 5"/></svg>';
  const plural = n => n % 10 === 1 && n % 100 !== 11 ? 'снимок' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'снимка' : 'снимков';

  /** Снимки навыка: [{ photo, labels: [[латынь, x1, y1, x2, y2], …] }] — по снимку на элемент. */
  function photosFor(id) {
    const groups = new Map();
    (data.skills[String(id)] || []).forEach(([pi, li]) => {
      const photo = data.photos[pi], label = photo && photo.labels[li];
      if (!label) return;
      if (!groups.has(pi)) groups.set(pi, { photo, labels: [] });
      groups.get(pi).labels.push(label);
    });
    return Array.from(groups.values());
  }
  const has = id => photosFor(id).length > 0;
  const box = ([, x1, y1, x2, y2]) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, poly: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] });
  const names = labels => Array.from(new Set(labels.map(l => l[0]))).join(', ');

  /** Элементы для MedzoImageZoom.open: снимок без подписей, затем с подписями. */
  function items(id) {
    const out = [];
    photosFor(id).forEach(({ photo, labels }) => {
      const marks = labels.map(box), where = 'Тыки · ' + photo.t;
      out.push({
        src: data.base + photo.f + '.webp',
        alt: 'Найдите структуру на снимке: ' + photo.t,
        caption: where + ' — подписи закрыты. Найдите структуру, затем «Показать метку»',
        marks,
        markCaption: where + ' — рамка: подпись «' + names(labels) + '», линия от неё ведёт к структуре. Дальше — снимок с подписями.'
      });
      out.push({
        src: data.base + photo.f + '-l.webp',
        alt: photo.t + ', с подписями',
        caption: where + ' — с подписями',
        marks,
        markCaption: where + ' — ' + names(labels)
      });
    });
    return out;
  }
  /** Все снимки подряд: каждый без подписей и сразу с подписями. */
  function galleryItems() {
    const out = [];
    data.photos.forEach(photo => {
      out.push({ src: data.base + photo.f + '.webp', alt: photo.t + ', подписи закрыты', caption: 'Тыки · ' + photo.t + ' — подписи закрыты (' + photo.labels.length + ')' });
      out.push({ src: data.base + photo.f + '-l.webp', alt: photo.t + ', с подписями', caption: 'Тыки · ' + photo.t + ' — с подписями' });
    });
    return out;
  }

  function html(id) {
    const count = photosFor(id).length;
    if (!count) return '';
    return '<div class="ps-photo" data-skills-photo data-skill="' + esc(id) + '">' +
      '<button type="button" class="btn btn--ghost btn--sm ps-photo__open" data-skills-photo-open>' + ICON + '<span>Показать на фото</span></button>' +
      (count > 1 ? '<span class="ps-photo__count">' + count + ' ' + plural(count) + '</span>' : '') +
      '</div>';
  }
  function galleryHtml() {
    const n = data.photos.length;
    return '<div class="ps-photo ps-photo--gallery">' +
      '<button type="button" class="btn btn--ghost btn--sm ps-photo__open" data-skills-photo-gallery>' + ICON + '<span>Фото тыков</span></button>' +
      '<span class="ps-photo__count">' + n + ' ' + plural(n) + ' с подписями и без</span></div>';
  }

  /** Подключает кнопки «Показать на фото» и «Фото тыков» внутри view. */
  function mount(view) {
    const onClick = e => {
      if (!window.MedzoImageZoom) return;
      const one = e.target.closest('[data-skills-photo-open]');
      if (one) {
        const holder = one.closest('[data-skills-photo]');
        const list = items(holder.dataset.skill).map(item => Object.assign(item, { opener: one }));
        if (list.length) window.MedzoImageZoom.open(list, 0);
        return;
      }
      const all = e.target.closest('[data-skills-photo-gallery]');
      if (all) window.MedzoImageZoom.open(galleryItems().map(item => Object.assign(item, { opener: all })), 0);
    };
    view.addEventListener('click', onClick);
    return () => view.removeEventListener('click', onClick);
  }

  window.MedzoSkillsPhotoView = { html, galleryHtml, mount, has, photosFor, items, galleryItems };
})();
