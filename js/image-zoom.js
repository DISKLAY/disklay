/* Единый просмотрщик картинок по всему сайту (по образцу гистологического):
   клик по любому рисунку в контенте открывает его на весь экран.

   • колесо мыши приближает к точке под курсором, захват мыши двигает;
   • на телефоне — щипок двумя пальцами, перетаскивание, двойное касание;
   • кнопки −/+/«Вписать», счётчик и листание, если рисунков на странице
     несколько (стрелки на экране, клавиши ← →, свайп при 100 %);
   • закрытие — крестик, Esc или клик по фону;
   • метки: у элемента open([{ src, marks: [{ x, y, approx } | { x, y, poly: [[x, y], …] }], markCaption }])
     (poly — обведённая область, x/y — её центр для прокрутки; hidden: true — та же область
     пунктиром со штриховкой: часть, закрытая другой структурой; { x, y, lines: [[[x, y], …], …] } —
     линии, например края мышц вдоль борозды)
     появляется кнопка «Показать метку» (клавиша M). Метка скрыта, пока её не
     попросили; координаты — доли картинки, слой меток лежит внутри сцены и
     масштабируется вместе с ней, без пересчёта при каждом движении.
     markSrc — та же картинка с открытыми подписями: по «Показать метку» она
     подменяет src без сброса масштаба (размеры обеих версий одинаковы);
     с markSrc кнопка есть и без marks. markText: ['Показать …', 'Скрыть …'].

   Гистология со своими метками и своим просмотрщиком не затрагивается,
   как и служебные картинки (шапка, аватары) и картинки внутри ссылок. */
(function () {
  'use strict';
  const SKIP = '.topbar, .mobile-nav, .topbar-profile, .leaderboard, dialog, .histo-view, .histo-image-dialog, a[href], [data-zoom-skip]';
  const SCOPE = '#app';
  const MIN = 1, MAX = 6, STEP = 1.25;

  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

  /* Масштаб относительно «вписанного» размера; точка (x, y) экрана
     остаётся на месте. Возвращает новые размеры сцены и прокрутку. */
  function zoomAround(input) {
    const scale = clamp(input.next, MIN, MAX);
    const width = input.fitWidth * scale, height = input.fitHeight * scale;
    const rx = input.stageWidth ? clamp((input.x - input.stageLeft) / input.stageWidth, 0, 1) : 0.5;
    const ry = input.stageHeight ? clamp((input.y - input.stageTop) / input.stageHeight, 0, 1) : 0.5;
    // Сцена центрируется, пока меньше окна; дальше — прокрутка.
    const offsetX = Math.max(0, (input.viewWidth - width) / 2), offsetY = Math.max(0, (input.viewHeight - height) / 2);
    const left = rx * width + offsetX - (input.x - input.viewLeft);
    const top = ry * height + offsetY - (input.y - input.viewTop);
    return {
      scale, width, height,
      scrollLeft: clamp(left, 0, Math.max(0, width - input.viewWidth)),
      scrollTop: clamp(top, 0, Math.max(0, height - input.viewHeight))
    };
  }

  /* Какие картинки листать вместе: группа [data-zoom-group] или весь экран. */
  function collect(img) {
    const group = img.closest('[data-zoom-group]') || img.closest('.view') || img.closest(SCOPE);
    const list = group ? Array.from(group.querySelectorAll('img')).filter(zoomable) : [img];
    return list.indexOf(img) === -1 ? [img] : list;
  }

  function zoomable(img) {
    if (!img || img.hidden || !img.closest || img.closest(SKIP)) return false;
    if (!img.closest(SCOPE)) return false;
    return !!(img.currentSrc || img.src || img.getAttribute('src'));
  }

  function captionOf(img) {
    const figure = img.closest('figure');
    const caption = figure && figure.querySelector('figcaption');
    return (caption && caption.textContent.trim()) || img.alt || '';
  }

  function itemOf(img) {
    return { src: img.currentSrc || img.src || img.getAttribute('src'), alt: img.alt || '', caption: captionOf(img), opener: img };
  }

  let viewer = null;

  function build() {
    const dialog = document.createElement('dialog');
    dialog.className = 'img-viewer';
    dialog.setAttribute('aria-label', 'Просмотр изображения');
    dialog.innerHTML =
      '<div class="img-viewer__bar">' +
        '<span class="img-viewer__count" data-iv-count></span>' +
        '<div class="img-viewer__tools">' +
          '<button type="button" class="img-viewer__mark-btn" data-iv="marks" aria-pressed="false" hidden>Показать метку</button>' +
          '<button type="button" data-iv="out" aria-label="Уменьшить">−</button>' +
          '<span class="img-viewer__level" data-iv-level aria-live="polite">100%</span>' +
          '<button type="button" data-iv="in" aria-label="Увеличить">+</button>' +
          '<button type="button" data-iv="fit" aria-label="Вписать в экран">Вписать</button>' +
          '<button type="button" class="img-viewer__close" data-iv="close" aria-label="Закрыть">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="img-viewer__viewport" tabindex="0" aria-label="Изображение: колесо или щипок — масштаб, перетаскивание — сдвиг">' +
        '<div class="img-viewer__stage"><img alt="" draggable="false"><div class="img-viewer__marks" aria-hidden="true"></div></div>' +
      '</div>' +
      '<button type="button" class="img-viewer__nav img-viewer__nav--prev" data-iv="prev" aria-label="Предыдущее изображение">‹</button>' +
      '<button type="button" class="img-viewer__nav img-viewer__nav--next" data-iv="next" aria-label="Следующее изображение">›</button>' +
      '<p class="img-viewer__caption" data-iv-caption></p>' +
      '<p class="img-viewer__error" data-iv-error hidden>Изображение не загрузилось.</p>';
    return dialog;
  }

  function open(items, initial) {
    // Короткая форма open(src, alt) — одна картинка с подписью.
    if (typeof items === 'string') {
      const alt = typeof initial === 'string' ? initial : '';
      items = [{ src: items, alt, caption: alt }];
      initial = 0;
    }
    items = (items || []).filter(item => item && item.src);
    if (!items.length) return;
    close();
    const dialog = build();
    const viewport = dialog.querySelector('.img-viewer__viewport');
    const stage = dialog.querySelector('.img-viewer__stage');
    const image = stage.querySelector('img');
    const level = dialog.querySelector('[data-iv-level]');
    const zoomIn = dialog.querySelector('[data-iv="in"]'), zoomOut = dialog.querySelector('[data-iv="out"]');
    const prev = dialog.querySelector('[data-iv="prev"]'), next = dialog.querySelector('[data-iv="next"]');
    const markButton = dialog.querySelector('[data-iv="marks"]'), markLayer = stage.querySelector('.img-viewer__marks');
    let marksShown = false, keepView = false;
    let index = clamp(Number(initial) || 0, 0, items.length - 1);
    let scale = 1, fitWidth = 0, fitHeight = 0, loaded = false;
    const pointers = new Map();
    let drag = null, pinch = null, moved = false, lastTap = 0, swipe = null;

    function geometry() {
      if (!loaded || !image.naturalWidth || !viewport.clientWidth || !viewport.clientHeight) return;
      const fit = Math.min(viewport.clientWidth / image.naturalWidth, viewport.clientHeight / image.naturalHeight, 1.5);
      fitWidth = image.naturalWidth * fit;
      fitHeight = image.naturalHeight * fit;
      stage.style.width = (fitWidth * scale) + 'px';
      stage.style.height = (fitHeight * scale) + 'px';
      level.textContent = Math.round(scale * 100) + '%';
      zoomOut.disabled = scale <= MIN;
      zoomIn.disabled = scale >= MAX;
      dialog.classList.toggle('is-zoomed', scale > 1);
    }

    function setZoom(target, clientX, clientY) {
      if (!loaded) return;
      const s = stage.getBoundingClientRect(), v = viewport.getBoundingClientRect();
      const result = zoomAround({
        next: target, fitWidth, fitHeight,
        x: clientX == null ? v.left + v.width / 2 : clientX,
        y: clientY == null ? v.top + v.height / 2 : clientY,
        stageLeft: s.left, stageTop: s.top, stageWidth: s.width, stageHeight: s.height,
        viewLeft: v.left, viewTop: v.top, viewWidth: viewport.clientWidth, viewHeight: viewport.clientHeight
      });
      scale = result.scale;
      geometry();
      viewport.scrollLeft = result.scrollLeft;
      viewport.scrollTop = result.scrollTop;
    }

    function show(i) {
      if (i < 0 || i >= items.length) return;
      index = i;
      const item = items[index];
      scale = 1; loaded = false; keepView = false; drag = null; pinch = null; pointers.clear();
      stage.style.width = '0px'; stage.style.height = '0px';
      dialog.querySelector('[data-iv-error]').hidden = true;
      const count = dialog.querySelector('[data-iv-count]');
      count.textContent = items.length > 1 ? (index + 1) + ' / ' + items.length : '';
      prev.hidden = next.hidden = items.length < 2;
      prev.disabled = index === 0;
      next.disabled = index === items.length - 1;
      // Метки каждой картинки снова скрыты: сначала найти самому.
      const marks = Array.isArray(item.marks) ? item.marks.filter(m => m && isFinite(m.x) && isFinite(m.y)) : [];
      markLayer.innerHTML = marks.map(m => {
        if (Array.isArray(m.poly) && m.poly.length > 2) {
          // Область: SVG в долях картинки, растянут на всю сцену; толщина линии не масштабируется.
          const points = m.poly.map(([px, py]) => clamp(Number(px), 0, 1) + ',' + clamp(Number(py), 0, 1)).join(' ');
          return '<svg class="img-viewer__area' + (m.hidden ? ' is-hidden' : '') + (m.approx ? ' is-approx' : '') + '" viewBox="0 0 1 1" preserveAspectRatio="none" focusable="false">' +
            (m.hidden ? '<defs><pattern id="img-viewer-hatch" patternUnits="userSpaceOnUse" width="0.012" height="0.012" patternTransform="rotate(45)">' +
              '<rect width="0.005" height="0.012" fill="rgba(255, 210, 63, .55)"></rect></pattern></defs>' : '') +
            '<polygon class="img-viewer__area-halo" points="' + points + '" vector-effect="non-scaling-stroke"></polygon>' +
            '<polygon class="img-viewer__area-line" points="' + points + '" vector-effect="non-scaling-stroke"></polygon></svg>';
        }
        if (Array.isArray(m.lines) && m.lines.length) {
          // Линии: тот же SVG в долях картинки, без заливки.
          const lines = m.lines.filter(l => Array.isArray(l) && l.length > 1)
            .map(l => l.map(([px, py]) => clamp(Number(px), 0, 1) + ',' + clamp(Number(py), 0, 1)).join(' '));
          return '<svg class="img-viewer__area is-lines" viewBox="0 0 1 1" preserveAspectRatio="none" focusable="false">' +
            lines.map(points => '<polyline class="img-viewer__area-halo" points="' + points + '" vector-effect="non-scaling-stroke"></polyline>').join('') +
            lines.map(points => '<polyline class="img-viewer__area-line" points="' + points + '" vector-effect="non-scaling-stroke"></polyline>').join('') + '</svg>';
        }
        return '<i class="img-viewer__mark' + (m.approx ? ' is-approx' : '') + '" style="left:' + (clamp(m.x, 0, 1) * 100) + '%;top:' + (clamp(m.y, 0, 1) * 100) + '%"></i>';
      }).join('');
      markButton.hidden = !marks.length && !item.markSrc;
      // Версию с подписями грузим заранее, чтобы «Показать метку» сработала сразу.
      if (item.markSrc) new Image().src = item.markSrc;
      setMarks(false);
      image.alt = item.alt || item.caption || 'Увеличенное изображение';
      image.src = item.src;
      if (image.complete && image.naturalWidth) onLoad();
    }

    function setMarks(on) {
      const item = items[index];
      marksShown = !!on && !markButton.hidden;
      dialog.classList.toggle('show-marks', marksShown);
      const texts = Array.isArray(item.markText) && item.markText.length === 2 ? item.markText : ['Показать метку', 'Скрыть метку'];
      markButton.textContent = marksShown ? texts[1] : texts[0];
      // Подмена на версию с подписями: масштаб и прокрутка сохраняются.
      const want = marksShown && item.markSrc ? item.markSrc : item.src;
      if (item.markSrc && image.getAttribute('src') && image.getAttribute('src') !== want) {
        keepView = loaded;
        image.src = want;
      }
      markButton.setAttribute('aria-pressed', String(marksShown));
      const text = marksShown && item.markCaption ? item.markCaption : (item.caption || '');
      const caption = dialog.querySelector('[data-iv-caption]');
      caption.textContent = text;
      caption.hidden = !text;
    }

    /* Открытая метка вне видимой части приближенной картинки — один раз
       прокручиваем к ней. */
    function revealMark() {
      const mark = markLayer.querySelector('.img-viewer__mark, .img-viewer__area');
      if (!mark || scale <= 1) return;
      const m = items[index].marks[0], width = fitWidth * scale, height = fitHeight * scale;
      viewport.scrollLeft = clamp(m.x * width - viewport.clientWidth / 2, 0, Math.max(0, width - viewport.clientWidth));
      viewport.scrollTop = clamp(m.y * height - viewport.clientHeight / 2, 0, Math.max(0, height - viewport.clientHeight));
    }

    function onLoad() {
      if (keepView) { keepView = false; loaded = true; return; }
      loaded = true; scale = 1; geometry();
      viewport.scrollLeft = 0; viewport.scrollTop = 0;
    }

    image.addEventListener('load', onLoad);
    image.addEventListener('error', () => { loaded = false; keepView = false; dialog.querySelector('[data-iv-error]').hidden = false; });

    dialog.addEventListener('click', event => {
      const button = event.target.closest('[data-iv]');
      if (button) {
        const action = button.dataset.iv;
        if (action === 'close') close();
        else if (action === 'marks') { setMarks(!marksShown); if (marksShown) revealMark(); }
        else if (action === 'in') setZoom(scale * STEP * STEP);
        else if (action === 'out') setZoom(scale / (STEP * STEP));
        else if (action === 'fit') setZoom(1);
        else if (action === 'prev') show(index - 1);
        else if (action === 'next') show(index + 1);
        return;
      }
      // Клик по фону (не по картинке и не после перетаскивания) закрывает.
      if (moved) { moved = false; return; }
      if (event.target === dialog || (event.target === viewport && scale <= 1)) close();
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('keydown', event => {
      if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(scale * STEP * STEP); }
      else if (event.key === '-') { event.preventDefault(); setZoom(scale / (STEP * STEP)); }
      else if (event.key === '0') { event.preventDefault(); setZoom(1); }
      else if ((event.key === 'm' || event.key === 'M' || event.key === 'ь' || event.key === 'Ь') && !markButton.hidden) { event.preventDefault(); setMarks(!marksShown); if (marksShown) revealMark(); }
      else if (scale <= 1 && event.key === 'ArrowLeft') { event.preventDefault(); show(index - 1); }
      else if (scale <= 1 && event.key === 'ArrowRight') { event.preventDefault(); show(index + 1); }
    });

    viewport.addEventListener('wheel', event => {
      event.preventDefault();
      setZoom(scale * (event.deltaY < 0 ? STEP : 1 / STEP), event.clientX, event.clientY);
    }, { passive: false });
    viewport.addEventListener('dblclick', event => {
      event.preventDefault();
      setZoom(scale > 1 ? 1 : 2.5, event.clientX, event.clientY);
    });

    viewport.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      try { viewport.setPointerCapture(event.pointerId); } catch (e) { /* не критично */ }
      moved = false;
      if (pointers.size === 1) {
        drag = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
        swipe = scale <= 1 ? { x: event.clientX, y: event.clientY, t: Date.now() } : null;
      }
      if (pointers.size === 2) {
        const [a, b] = Array.from(pointers.values());
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale };
        drag = null; swipe = null;
      }
      if (event.pointerType !== 'mouse' || scale > 1) event.preventDefault();
    });
    viewport.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && pinch) {
        const [a, b] = Array.from(pointers.values());
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.distance > 0) setZoom(pinch.scale * distance / pinch.distance, (a.x + b.x) / 2, (a.y + b.y) / 2);
        moved = true;
      } else if (pointers.size === 1 && drag) {
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
        if (scale > 1) {
          viewport.scrollLeft = drag.left - dx;
          viewport.scrollTop = drag.top - dy;
        }
      }
    });
    function endPointer(event) {
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      // Свайп при 100 %: листание; двойное касание: масштаб.
      if (swipe && event.type === 'pointerup' && pointers.size === 0) {
        const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - swipe.t < 600) show(index + (dx < 0 ? 1 : -1));
        else if (event.pointerType !== 'mouse' && !moved) {
          const now = Date.now();
          if (now - lastTap < 320) { setZoom(2.5, event.clientX, event.clientY); lastTap = 0; } else lastTap = now;
        }
      } else if (event.type === 'pointerup' && event.pointerType !== 'mouse' && !moved && scale > 1 && pointers.size === 0) {
        const now = Date.now();
        if (now - lastTap < 320) { setZoom(1); lastTap = 0; } else lastTap = now;
      }
      pinch = null; swipe = null;
      const rest = Array.from(pointers.values())[0];
      drag = rest ? { x: rest.x, y: rest.y, left: viewport.scrollLeft, top: viewport.scrollTop } : null;
    }
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => viewport.addEventListener(type, endPointer));

    const onResize = () => geometry();
    window.addEventListener('resize', onResize);
    const opener = items[index].opener || document.activeElement;
    viewer = {
      dialog,
      dispose() {
        window.removeEventListener('resize', onResize);
        if (typeof dialog.close === 'function' && dialog.open) { try { dialog.close(); } catch (e) { /* уже закрыт */ } }
        dialog.remove();
        if (opener && opener.isConnected && typeof opener.focus === 'function') { try { opener.focus({ preventScroll: true }); } catch (e) { /* не критично */ } }
      }
    };
    document.body.appendChild(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    show(index);
    viewport.focus({ preventScroll: true });
  }

  function close() {
    if (!viewer) return;
    const current = viewer;
    viewer = null;
    current.dispose();
  }

  document.addEventListener('click', event => {
    const img = event.target && event.target.closest ? event.target.closest('img') : null;
    if (!img || !zoomable(img)) return;
    // Картинка-кнопка (например, в заданиях) решает сама.
    if (img.closest('button')) return;
    event.preventDefault();
    const list = collect(img);
    open(list.map(itemOf), list.indexOf(img));
  });

  // Переход на другой экран закрывает просмотр: картинка ему уже не принадлежит.
  window.addEventListener('hashchange', close);

  window.MedzoImageZoom = {
    open, close,
    /** Открыть конкретную картинку страницы вместе с соседними. */
    openFrom(img) { if (!img) return; const list = collect(img); open(list.map(itemOf), list.indexOf(img)); },
    isOpen: () => !!viewer,
    zoomAround, collect, zoomable
  };
})();
