/* Глобальное увеличение любых фото на сайте — клик по картинке открывает модалку */
(function () {
  'use strict';
  function esc(s) { return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
  function openViewer(src, alt) {
    let dlg = document.getElementById('globalImageViewer');
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.id = 'globalImageViewer';
    dlg.className = 'myo-viewer global-viewer';
    dlg.innerHTML = '<div class="myo-viewer__head"><span>' + esc(alt || 'Изображение') + '</span><button type="button" class="btn btn--ghost btn--sm" data-viewer-close>Закрыть</button></div><img src="' + esc(src) + '" alt="' + esc(alt || '') + '"><p class="muted small" style="margin:10px 0 0">Нажмите вне картинки или Esc, чтобы закрыть</p>';
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target.closest('[data-viewer-close]')) dlg.close();
    });
    dlg.addEventListener('close', () => dlg.remove());
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open','');
    const closeBtn = dlg.querySelector('[data-viewer-close]');
    if (closeBtn) closeBtn.focus();
  }

  document.addEventListener('click', e => {
    // уже обработано специализированными вьюверами (myology/histology)
    if (e.target.closest('[data-myo-zoom], [data-histo], [data-viewer-close], .myo-figure__btn, .histo-photo, button')) return;
    const img = e.target.closest('img');
    if (!img) return;
    // только контентные изображения, не иконки/аватары/логотипы
    const inContent = img.closest('.myo-view, .ps-view, .histo-view, .oral-view, .myo-panel, .ps-card, .ps-reference, .myo-question, .myo-question-source, .myo-figure, .ps-reference-row, main');
    if (!inContent) return;
    if (img.closest('.topbar, .course-sidebar, .brand, .icon, .nav, a.brand')) return;
    // маленькие изображения игнорируем (иконки)
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w && h && w < 80 && h < 80) return;
    // не открываем если клик по картинке внутри уже открытой модалки
    if (img.closest('dialog')) return;
    e.preventDefault();
    // для lazy-изображений с data-src
    const src = img.currentSrc || img.src;
    if (!src) return;
    openViewer(src, img.alt || '');
  });

  // также делаем картинки кликабельными визуально
  const style = document.createElement('style');
  style.textContent = '.myo-view img:not(.icon), .ps-view img, .histo-view img, .oral-view img { cursor: zoom-in; } dialog.global-viewer img { cursor: zoom-out; }';
  document.head.appendChild(style);
})();
