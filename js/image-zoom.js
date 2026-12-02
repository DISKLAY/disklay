/* Единое увеличениe картинок по всему сайту: клик по любому рисунку в контенте
   открывает простой просмотр на весь экран. Закрытие — кликом, крестиком или Esc.
   Колесо мыши приближает и отдаляет, захватом мыши картинку можно двигать.
   Гистология со своими метками и своим просмотрщиком не затрагивается. */
(function () {
  'use strict';
  // Картинки, которые лайтбокс не открывает: служебные (шапка, аватары),
  // гистология (свой просмотрщик с метками), ссылки (переход важнее),
  // кнопки (у них свой обработчик) и явно помеченные data-zoom-skip.
  const SKIP = '.topbar, .mobile-nav, .topbar-profile, dialog, .histo-view, .histo-image-dialog, a[href], button, [data-zoom-skip]';
  const MIN_SCALE = 1, MAX_SCALE = 8, STEP = 1.2, DRAG_THRESHOLD = 4;

  let dlg = null, img = null;
  let scale = 1, tx = 0, ty = 0;
  let dragging = false, dragId = null, startX = 0, startY = 0, baseTx = 0, baseTy = 0, moved = false;

  function apply() {
    if (!img) return;
    img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
    if (dlg) dlg.classList.toggle('is-zoomed', scale > 1);
  }

  function reset() {
    scale = 1; tx = 0; ty = 0;
    apply();
  }

  function clampScale(value) {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
  }

  /* Зум колесом: точка под курсором остаётся на месте (курсор «ведёт» картинку). */
  function onWheel(e) {
    if (!dlg) return;
    e.preventDefault();
    const rect = dlg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const px = e.clientX - cx, py = e.clientY - cy;
    const next = clampScale(scale * (e.deltaY < 0 ? STEP : 1 / STEP));
    if (next === scale) return;
    const k = next / scale;
    tx = px - k * (px - tx);
    ty = py - k * (py - ty);
    scale = next;
    if (scale <= 1) { tx = 0; ty = 0; }
    apply();
  }

  /* Панорамирование: захват мыши двигает увеличенную картинку.
     Смещение больше порога помечается как перенос — клик после перетаскивания
     не закрывает просмотр. */
  function onPointerDown(e) {
    if (!dlg || scale <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragging = true; moved = false; dragId = e.pointerId;
    startX = e.clientX; startY = e.clientY;
    baseTx = tx; baseTy = ty;
    if (img.setPointerCapture) { try { img.setPointerCapture(e.pointerId); } catch (err) { /* не критично */ } }
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (!moved && Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) moved = true;
    tx = baseTx + dx;
    ty = baseTy + dy;
    apply();
  }

  function onPointerUp(e) {
    if (!dragging) return;
    dragging = false; dragId = null;
    if (img.releasePointerCapture) { try { img.releasePointerCapture(e.pointerId); } catch (err) { /* не критично */ } }
  }

  function onActivate() {
    // После перетаскивания клик не закрывает просмотр.
    if (moved) { moved = false; return; }
    close();
  }

  function open(src, alt) {
    if (!src) return;
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.className = 'img-lightbox';
    dlg.setAttribute('aria-label', 'Просмотр изображения');
    img = document.createElement('img');
    img.src = src;
    img.alt = alt || '';
    img.draggable = false;
    const caption = document.createElement('p');
    caption.className = 'img-lightbox__caption';
    caption.hidden = !alt;
    caption.textContent = alt || '';
    dlg.append(img, caption);
    dlg.addEventListener('wheel', onWheel, { passive: false });
    dlg.addEventListener('click', onActivate);
    img.addEventListener('pointerdown', onPointerDown);
    img.addEventListener('pointermove', onPointerMove);
    img.addEventListener('pointerup', onPointerUp);
    img.addEventListener('pointercancel', onPointerUp);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    reset();
  }

  function close() {
    if (!dlg) return;
    const current = dlg;
    dlg = null; img = null; dragging = false; dragId = null;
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
