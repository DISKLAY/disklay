/* Фото «тыков» для практических навыков всех баз (коллоквиумов).
   Данные — js/anatomy-skills-photos-data.js (генерирует scripts/skill_photos.py):
   banks[база] → снимки; у снимка две версии — подписи закрыты плашками и
   оригинал с подписями; подпись снимка знает номера навыков своей базы.
   Номера навыков у баз свои (№ 168 в 1 и 2 коллоквиуме — разные навыки),
   поэтому любой вызов получает базу: '1' остеология, '2' миология,
   '3' спланхнология.
   Где показывается: карточка навыка (js/views-anatomy-skills.js — 1 и 3,
   js/views-myology.js — 2), пункт билета (js/views-anatomy-tickets.js,
   js/views-myology-tickets.js), галерея «Фото тыков» на экране настройки.
   Просмотр — общий js/image-zoom.js: сначала снимок без подписей, «Показать
   метку» открывает на том же снимке все подписи (markSrc) и обводит нужную. */
(function () {
  'use strict';
  const data = window.AnatomySkillsPhotos;
  if (!data) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.2"/><path d="M8 5l1.5-2h5L16 5"/></svg>';
  const plural = n => n % 10 === 1 && n % 100 !== 11 ? 'снимок' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'снимка' : 'снимков';

  // Индекс: база → номер навыка → [{ photo, labels }] (по снимку на элемент).
  const index = {};
  Object.entries(data.banks || {}).forEach(([bank, photos]) => {
    const map = index[bank] = {};
    photos.forEach(photo => photo.labels.forEach(label => (label[5] || []).forEach(id => {
      const list = map[id] || (map[id] = []);
      let group = list.find(g => g.photo === photo);
      if (!group) list.push(group = { photo, labels: [] });
      group.labels.push(label);
    })));
  });
  const key = bank => String(bank || '1');
  const photos = bank => (data.banks && data.banks[key(bank)]) || [];

  /** Снимки навыка базы: [{ photo, labels: [[латынь, x1, y1, x2, y2, ids], …] }]. */
  function photosFor(id, bank) { return ((index[key(bank)] || {})[Number(id)] || []).slice(); }
  /** Снимки сразу нескольких навыков базы (пункт билета со связанными навыками), без повторов. */
  function photosForMany(ids, bank) {
    const out = [];
    (ids || []).forEach(id => photosFor(id, bank).forEach(g => {
      const same = out.find(o => o.photo === g.photo);
      if (!same) out.push({ photo: g.photo, labels: g.labels.slice() });
      else g.labels.forEach(l => { if (!same.labels.includes(l)) same.labels.push(l); });
    }));
    return out;
  }
  const has = (id, bank) => photosFor(id, bank).length > 0;
  const box = ([, x1, y1, x2, y2]) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, poly: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] });
  const names = labels => Array.from(new Set(labels.map(l => l[0]))).join(', ');

  /** Элементы для MedzoImageZoom.open: снимок без подписей; «Показать метку»
      подменяет его оригиналом со всеми подписями (markSrc) и обводит нужную. */
  function toItems(groups) {
    return groups.map(({ photo, labels }) => {
      const where = 'Тыки · ' + photo.t;
      return {
        src: data.base + photo.f + '.webp',
        markSrc: data.base + photo.f + '-l.webp',
        alt: 'Найдите структуру на снимке: ' + photo.t,
        caption: where + ' — подписи закрыты. Найдите структуру, затем «Показать метку»',
        marks: labels.map(box),
        markCaption: where + ' — ' + names(labels) + ' (в рамке); открыты все подписи снимка.'
      };
    });
  }
  const items = (id, bank) => toItems(photosFor(id, bank));
  const itemsForMany = (ids, bank) => toItems(photosForMany(ids, bank));
  /** Все снимки базы подряд: подписи закрыты, «Показать подписи» открывает их. */
  function galleryItems(bank) {
    return photos(bank).map(photo => ({
      src: data.base + photo.f + '.webp',
      markSrc: data.base + photo.f + '-l.webp',
      markText: ['Показать подписи', 'Скрыть подписи'],
      alt: photo.t + ', подписи закрыты',
      caption: 'Тыки · ' + photo.t + ' — подписи закрыты (' + photo.labels.length + ')',
      markCaption: 'Тыки · ' + photo.t + ' — с подписями'
    }));
  }

  function html(id, bank) {
    const count = photosFor(id, bank).length;
    if (!count) return '';
    return '<div class="ps-photo" data-skills-photo data-skill="' + esc(id) + '" data-bank="' + esc(key(bank)) + '">' +
      '<button type="button" class="btn btn--ghost btn--sm ps-photo__open" data-skills-photo-open>' + ICON + '<span>Показать на фото</span></button>' +
      (count > 1 ? '<span class="ps-photo__count">' + count + ' ' + plural(count) + '</span>' : '') +
      '</div>';
  }
  function galleryHtml(bank) {
    const n = photos(bank).length;
    if (!n) return '';
    return '<div class="ps-photo ps-photo--gallery">' +
      '<button type="button" class="btn btn--ghost btn--sm ps-photo__open" data-skills-photo-gallery data-bank="' + esc(key(bank)) + '">' + ICON + '<span>Фото тыков</span></button>' +
      '<span class="ps-photo__count">' + n + ' ' + plural(n) + ', подписи открываются по кнопке</span></div>';
  }

  /** Подключает кнопки «Показать на фото» и «Фото тыков» внутри view. */
  function mount(view) {
    const onClick = e => {
      if (!window.MedzoImageZoom) return;
      const one = e.target.closest('[data-skills-photo-open]');
      if (one) {
        const holder = one.closest('[data-skills-photo]');
        const list = items(holder.dataset.skill, holder.dataset.bank).map(item => Object.assign(item, { opener: one }));
        if (list.length) window.MedzoImageZoom.open(list, 0);
        return;
      }
      const all = e.target.closest('[data-skills-photo-gallery]');
      if (all) {
        const list = galleryItems(all.dataset.bank).map(item => Object.assign(item, { opener: all }));
        if (list.length) window.MedzoImageZoom.open(list, 0);
      }
    };
    view.addEventListener('click', onClick);
    return () => view.removeEventListener('click', onClick);
  }

  window.MedzoSkillsPhotoView = { html, galleryHtml, mount, has, photosFor, photosForMany, items, itemsForMany, galleryItems, PHOTO_ICON: ICON };
})();
