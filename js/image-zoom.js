/* Единое увеличениe картинок по всему сайту: клик по любому рисунку в контенте
   открывает простой просмотр на весь экран. Закрытие — кликом, крестиком или Esc.
   Гистология со своими метками и своим просмотрщиком не затрагивается. */
(function () {
  'use strict';
  // Картинки, которые лайтбокс не открывает: служебные (шапка, аватары),
  // гистология (свой просмотрщик с метками), ссылки (переход важнее),
  // кнопки (у них свой обработчик) и явно помеченные data-zoom-skip.
  const SKIP = '.topbar, .mobile-nav, .topbar-profile, dialog, .histo-view, .histo-image-dialog, a[href], button, [data-zoom-skip]';

  let dlg = null;

  function open(src, alt) {
    if (!src) return;
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.className = 'img-lightbox';
    dlg.setAttribute('aria-label', 'Просмотр изображения');
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt || '';
    const caption = document.createElement('p');
    caption.className = 'img-lightbox__caption';
    caption.hidden = !alt;
    caption.textContent = alt || '';
    dlg.append(img, caption);
    dlg.addEventListener('click', close);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function close() {
    if (!dlg) return;
    const current = dlg;
    dlg = null;
    if (typeof current.close === 'function') { try { current.close(); } catch (e) { /* уже закрыт */ } }
    current.remove();
  }

  document.addEventListener('click', (e) => {
    const img = e.target.closest('img');
    if (!img || img.closest(SKIP)) return;
    // Увеличиваем только содержательные картинки: внутри основного контента.
    if (!img.closest('#app, .app-layout')) return;
    e.preventDefault();
    open(img.currentSrc || img.src, img.alt);
  });

  window.MedzoImageZoom = { open, close };
})();
