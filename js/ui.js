/* ============================================================================
   ui.js — иконки, тосты, тема оформления, переиспользуемые элементы
   ========================================================================== */
(function () {
  'use strict';

  const esc = window.AT.utils.esc;

  const ICON_PATHS = {
    // Bone, pointer and microscope adapted from Lucide (ISC); see assets/LUCIDE-LICENSE.txt.
    anatomy: '<path d="M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z"/>',
    skills: '<path d="M18 11v-1a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M14 10V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1"/><path d="M10 9.5V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v10"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    microscope: '<path d="M6 18h8M3 22h18"/><path d="M14 22a7 7 0 1 0 0-14h-1"/><path d="M9 14h2M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z"/><path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3"/>',
    slide: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 6v12"/><circle cx="12.3" cy="12" r="2.6"/><circle cx="17.2" cy="10" r="1"/><path d="M16.5 15h1.5"/>',
    atlas: '<path d="M3.5 5.5c3-1 5.5-.6 8.5 1v13c-3-1.6-5.5-2-8.5-1zM20.5 5.5c-3-1-5.5-.6-8.5 1v13c3-1.6 5.5-2 8.5-1z"/>',
    structures: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="m6 6 3.8 3.8M15 15l3 3M18 6l-3.8 3.8"/>',
    profile: '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c.6-4 3.1-6 7.5-6s6.9 2 7.5 6"/>',
    users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.5-3.5 2.6-5.3 6-5.3s5.5 1.8 6 5.3"/><path d="M15.2 5.6a3 3 0 0 1 0 5.8M17.6 14.6c1.9.7 3 2.3 3.4 4.9"/>',
    home: '<path d="M3.5 10.6 12 3.5l8.5 7.1"/><path d="M5.6 9.6V20a1 1 0 0 0 1 1h10.8a1 1 0 0 0 1-1V9.6"/>',
    train: '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="3.1"/><path d="M12 3.8v2M12 18.2v2M3.8 12h2M18.2 12h2"/>',
    // Лист с отмеченными пунктами — «Тесты» (у «Тренировки» в меню — мишень train).
    tests: '<rect x="4.5" y="3.5" width="15" height="17" rx="2.2"/><path d="m7.8 8.7 1.5 1.5 2.7-2.7"/><path d="M14.2 9.2h2.3"/><path d="m7.8 14.7 1.5 1.5 2.7-2.7"/><path d="M14.2 15.2h2.3"/>',
    exam: '<circle cx="12" cy="13" r="8.2"/><path d="M12 9.2V13l2.6 2"/><path d="M9.4 2.4h5.2"/><path d="M12 2.4v2.4"/>',
    mistakes: '<path d="M12 3.4 2.9 19.6h18.2L12 3.4Z"/><path d="M12 9.4v4.6"/><path d="M12 17.2h.01"/>',
    stats: '<path d="M4 20V11"/><path d="M10 20V4.5"/><path d="M16 20v-6"/><path d="M22 20H2"/>',
    key: '<circle cx="8.2" cy="8.2" r="4.6"/><path d="m11.6 11.6 8.6 8.6"/><path d="m16.6 16.6 2.1-2.1 2.2 2.2-2.1 2.1"/>',
    settings: '<path d="M4 6.5h8M17 6.5h3M4 12h3M12 12h8M4 17.5h7M16 17.5h4"/><circle cx="14.5" cy="6.5" r="2.2"/><circle cx="9.5" cy="12" r="2.2"/><circle cx="13.5" cy="17.5" r="2.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/>',
    moon: '<path d="M20.5 14.3A8.6 8.6 0 0 1 9.7 3.5a8.6 8.6 0 1 0 10.8 10.8Z"/>',
    check: '<path d="m4.5 12.6 4.7 4.7L19.5 7"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    arrowRight: '<path d="M4.5 12h15"/><path d="m13.5 6 6 6-6 6"/>',
    arrowLeft: '<path d="M19.5 12h-15"/><path d="m10.5 6-6 6 6 6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    download: '<path d="M12 3.5v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4 19.5h16"/>',
    upload: '<path d="M12 15.5v-11"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M4 19.5h16"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7"/><path d="M6.5 7 7.4 19a1.4 1.4 0 0 0 1.4 1.3h6.4A1.4 1.4 0 0 0 16.6 19L17.5 7"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v5h-5"/>',
    play: '<path d="M7.5 4.8v14.4L19.5 12 7.5 4.8Z"/>',
    book: '<path d="M4 5.2A1.7 1.7 0 0 1 5.7 3.5H19v17H5.7A1.7 1.7 0 0 1 4 18.8V5.2Z"/><path d="M8 3.5v17"/>',
    clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.5V12l3.2 2"/>',
    target: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1"/>',
    star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9L12 3Z"/>',
    sparkles: '<path d="m12 3 1.7 4.6L18.5 9l-4.8 1.6L12 15l-1.7-4.4L5.5 9l4.8-1.4L12 3Z"/><path d="M18 15.5l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3Z"/>',
    chevronRight: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
    chevronDown: '<path d="m5.5 9.5 6.5 6.5 6.5-6.5"/>',
    chevronUp: '<path d="m5.5 14.5 6.5-6.5 6.5 6.5"/>',
    flag: '<path d="M5.5 21V4.2"/><path d="M5.5 5h11.3l-2.1 4.2 2.1 4.2H5.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3.2"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.2"/><path d="M15.5 8.5V5.7A2.2 2.2 0 0 0 13.3 3.5H5.7A2.2 2.2 0 0 0 3.5 5.7v7.6a2.2 2.2 0 0 0 2.2 2.2h2.8"/>',
    info: '<circle cx="12" cy="12" r="8.4"/><path d="M12 11v5.5"/><path d="M12 7.6h.01"/>',
    pause: '<path d="M9 4v16M15 4v16"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    shield: '<path d="M12 3.2 4.8 6v5.6c0 4.4 3 7.9 7.2 9.2 4.2-1.3 7.2-4.8 7.2-9.2V6L12 3.2Z"/><path d="m9 12 2.2 2.2L15.4 10"/>',
  };

  function icon(name, cls) {
    const path = ICON_PATHS[name] || ICON_PATHS.info;
    return '<svg class="icon ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }

  /* ------------------------------------------------------------------ toast */

  let toastTimer = null;
  function toast(message, kind) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast is-visible' + (kind ? ' toast--' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.className = 'toast';
    }, 2600);
  }

  /* ------------------------------------------------------------------ theme */

  const THEME_KEY = 'anatomy-colloquium-theme';

  function getThemePref() {
    try {
      return localStorage.getItem(THEME_KEY) || 'auto';
    } catch (e) {
      return 'auto';
    }
  }

  function resolvedTheme(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(pref) {
    const value = pref || getThemePref();
    const resolved = resolvedTheme(value);
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-theme-pref', value);
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch (e) { /* ignore */ }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0b0f1a' : '#f5f6fb');
    return resolved;
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    return next;
  }

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getThemePref() === 'auto') applyTheme('auto');
    });
  }

  /* ------------------------------------------------------------ components */

  function progressBar(percent, variant) {
    const p = Math.max(0, Math.min(100, percent || 0));
    return '<div class="progress ' + (variant ? 'progress--' + variant : '') + '" role="progressbar" aria-valuenow="' +
      Math.round(p) + '" aria-valuemin="0" aria-valuemax="100"><span style="width:' + p + '%"></span></div>';
  }

  function ring(percent, size, label, sublabel) {
    const s = size || 132;
    const stroke = s >= 120 ? 11 : 9;
    const r = (s - stroke) / 2;
    const c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(100, percent || 0));
    const offset = c - (p / 100) * c;
    return (
      '<div class="ring" style="width:' + s + 'px;height:' + s + 'px">' +
      '<svg viewBox="0 0 ' + s + ' ' + s + '" width="' + s + '" height="' + s + '">' +
      '<circle class="ring__track" cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + r + '" fill="none" stroke-width="' + stroke + '"/>' +
      '<circle class="ring__value" cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + r + '" fill="none" stroke-width="' + stroke +
      '" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) +
      '" transform="rotate(-90 ' + s / 2 + ' ' + s / 2 + ')"/>' +
      '</svg>' +
      '<div class="ring__label"><strong>' + (label != null ? esc(label) : p + '%') + '</strong>' +
      (sublabel ? '<span>' + esc(sublabel) + '</span>' : '') + '</div>' +
      '</div>'
    );
  }

  function emptyState(iconName, title, text, actionHtml) {
    return '<div class="empty">' + '<div class="empty__icon">' + icon(iconName) + '</div>' +
      '<h3>' + esc(title) + '</h3>' +
      (text ? '<p>' + esc(text) + '</p>' : '') +
      (actionHtml || '') + '</div>';
  }

  function plural(n, one, few, many) {
    return window.AT.utils.plural(n, one, few, many);
  }

  /* ------------------------------------------------------------------ modal */

  function confirmDialog(opts) {
    const o = Object.assign({
      title: 'Подтвердите действие',
      text: '',
      confirm: 'Подтвердить',
      cancel: 'Отмена',
      danger: false,
      hideCancel: false,
    }, opts || {});

    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal';
      wrap.innerHTML =
        '<div class="modal__backdrop" data-modal="cancel"></div>' +
        '<div class="modal__card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
        '<h3 id="modalTitle">' + esc(o.title) + '</h3>' +
        (o.text ? '<p>' + esc(o.text) + '</p>' : '') +
        '<div class="modal__actions">' +
        (o.hideCancel ? '' : '<button class="btn btn--ghost" data-modal="cancel">' + esc(o.cancel) + '</button>') +
        '<button class="btn ' + (o.danger ? 'btn--danger' : 'btn--primary') + '" data-modal="ok">' + esc(o.confirm) + '</button>' +
        '</div></div>';
      document.body.appendChild(wrap);
      requestAnimationFrame(() => wrap.classList.add('is-open'));

      const close = (value) => {
        wrap.classList.remove('is-open');
        document.removeEventListener('keydown', onKey);
        setTimeout(() => wrap.remove(), 180);
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') close(false);
        if (e.key === 'Enter') close(true);
      };
      document.addEventListener('keydown', onKey);
      wrap.addEventListener('click', (e) => {
        const target = e.target.closest('[data-modal]');
        if (!target) return;
        close(target.getAttribute('data-modal') === 'ok');
      });
      setTimeout(() => {
        const btn = wrap.querySelector('[data-modal="ok"]');
        if (btn) btn.focus();
      }, 60);
    });
  }

  /* --------------------------------------------- точка и подсказка настроек */

  // Только для этого браузера, в облачную копию не входит. Значения:
  // нет — настройки ещё не открывали (у кнопки красная точка);
  // 'hint' — подсказку уже показали (точка остаётся до первого открытия);
  // 'opened' — настройки открывали: точки и подсказки больше не будет.
  const SETTINGS_TIP_KEY = 'medzo-settings-tip-v1';
  const SETTINGS_LABEL = 'Открыть настройки';
  const SETTINGS_HINT_DELAY = 1200;
  let settingsHint = null;
  let settingsHintTimer = null;

  function settingsTipState() {
    try {
      return localStorage.getItem(SETTINGS_TIP_KEY) || '';
    } catch (e) {
      return 'opened'; // без хранилища не напоминаем при каждом заходе
    }
  }

  function updateSettingsDot() {
    const fresh = settingsTipState() !== 'opened';
    document.querySelectorAll('.topbar-settings').forEach((btn) => {
      let dot = btn.querySelector('.settings-dot');
      if (fresh && !dot) {
        dot = document.createElement('span');
        dot.className = 'settings-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      } else if (!fresh && dot) {
        dot.remove();
      }
      btn.setAttribute('aria-label', fresh ? SETTINGS_LABEL + ' (новое: настройте Medzo под себя)' : SETTINGS_LABEL);
    });
    // В новой навигации шестерёнки в шапке нет — путь до настроек проходит
    // через меню профиля на desktop и карточку профиля на мобильных устройствах.
    const destinations = [
      document.querySelector('#topbarProfileMenu a[href="#/settings"]'),
      document.querySelector('#app [data-hub-card][href="#/settings"]')
    ].filter(Boolean);
    destinations.forEach((link) => {
      let dot = link.querySelector('.settings-dot');
      if (fresh && !dot) {
        dot = document.createElement('span');
        dot.className = 'settings-dot';
        dot.setAttribute('aria-hidden', 'true');
        link.appendChild(dot);
      } else if (!fresh && dot) {
        dot.remove();
      }
      if (fresh) link.setAttribute('aria-label', 'Настройки (новое: настройте Medzo под себя)');
      else link.removeAttribute('aria-label');
    });
  }

  function closeSettingsHint() {
    clearTimeout(settingsHintTimer);
    settingsHintTimer = null;
    if (settingsHint) settingsHint.remove();
    settingsHint = null;
  }

  // Подсказку показываем только на главной анатомии или гистологии, после
  // экскурсии (и не сразу за ней) и когда не открыто другое окно.
  function onHomeScreen() {
    const hash = location.hash || '#/';
    return hash === '#/' || hash === '#' || /^#\/histology(?:\?|$)/.test(hash);
  }

  function settingsHintAllowed() {
    const tour = window.MedzoTour;
    return onHomeScreen() && settingsTipState() === '' && !!tour && tour.done() &&
      !document.querySelector('dialog[open], [aria-modal="true"]');
  }

  function showSettingsHint() {
    settingsHintTimer = null;
    if (settingsHint || !settingsHintAllowed()) return;
    try {
      localStorage.setItem(SETTINGS_TIP_KEY, 'hint');
    } catch (e) {
      return;
    }
    settingsHint = document.createElement('aside');
    settingsHint.className = 'settings-hint';
    settingsHint.setAttribute('aria-labelledby', 'settingsHintTitle');
    settingsHint.innerHTML =
      '<span class="settings-hint__icon">' + icon('settings') + '</span>' +
      '<div class="settings-hint__body"><strong id="settingsHintTitle">Настройте Medzo под себя</strong>' +
      '<span>Тема, правила проверки и другие параметры.</span></div>' +
      '<div class="settings-hint__actions">' +
      '<button type="button" class="btn btn--ghost btn--sm" data-settings-hint="later">Позже</button>' +
      '<a class="btn btn--primary btn--sm" href="#/settings" data-settings-hint="open">Открыть настройки</a></div>';
    settingsHint.addEventListener('click', (e) => {
      if (e.target.closest('[data-settings-hint]')) closeSettingsHint();
    });
    document.body.appendChild(settingsHint);
  }

  /** Вызывается после каждой отрисовки страницы. */
  function settingsTip(routeName) {
    if (routeName === 'settings') {
      try {
        localStorage.setItem(SETTINGS_TIP_KEY, 'opened');
      } catch (e) { /* ignore */ }
    }
    updateSettingsDot();
    if (settingsHint && !onHomeScreen()) closeSettingsHint();
    if (!settingsHint && !settingsHintTimer && settingsTipState() === '') {
      settingsHintTimer = setTimeout(showSettingsHint, SETTINGS_HINT_DELAY);
    }
  }

  /* ------------------------------------------- новогодний подарок (акция) */

  // Только для этого браузера. Значения:
  // нет — подарок здесь не выдавали (или оформление уже было куплено);
  // 'new' — подарок выдан, окно ещё не показывали;
  // 'shown' — окно показали, точка у «Награды» остаётся до первого визита;
  // 'seen' — раздел «Награды» открывали: точки и окна больше не будет.
  const GIFT_KEY = 'medzo-newyear-gift-v1';
  const GIFT_DELAY = 600;
  let giftTimer = null;

  function giftState() {
    try {
      return localStorage.getItem(GIFT_KEY) || '';
    } catch (e) {
      return 'seen';
    }
  }

  function setGiftState(value) {
    try {
      localStorage.setItem(GIFT_KEY, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** Точка у карточки «Новый год» и у ссылок на «Награды», пока подарок не увидели. */
  function giftFresh() {
    const state = giftState();
    return state === 'new' || state === 'shown';
  }

  /* Новое оформление: та же красная точка у «Награды» и на карточке, пока раздел
     с ним не открыли. Для следующей новинки достаточно поменять NEW_APPEARANCE. */
  const NEW_APPEARANCE = 'chess';
  const NEW_APPEARANCE_KEY = 'medzo-new-appearance-v1';

  /** id новинки, если её ещё не видели на этом устройстве, иначе ''. */
  function newAppearance() {
    try {
      if (localStorage.getItem(NEW_APPEARANCE_KEY) === NEW_APPEARANCE) return '';
    } catch (e) {
      return '';
    }
    const game = window.AT.game;
    if (!game || !game.appearances || !Object.prototype.hasOwnProperty.call(game.appearances, NEW_APPEARANCE)) return '';
    // Купили или открыли промокодом — значит, уже видели.
    return game.profile().appearances[NEW_APPEARANCE] ? '' : NEW_APPEARANCE;
  }

  function updateGiftDot() {
    const gift = giftFresh();
    const fresh = gift || !!newAppearance();
    const news = (gift ? ['подарок «Новый год»'] : []).concat(newAppearance() ? ['оформление «' + window.AT.game.appearances[NEW_APPEARANCE].title + '»'] : []);
    const mark = (link) => {
      let dot = link.querySelector('.gift-dot');
      if (fresh && !dot) {
        dot = document.createElement('span');
        dot.className = 'gift-dot';
        dot.setAttribute('aria-hidden', 'true');
        link.appendChild(dot);
      } else if (!fresh && dot) {
        dot.remove();
      }
      const label = link.textContent.trim();
      link.setAttribute('aria-label', fresh ? label + ' (новое: ' + news.join(', ') + ')' : label);
    };
    if (window.MedzoNav && window.MedzoNav.isNew()) {
      // В новой навигации «Награды и оформление» — карточка в хабе «Мой прогресс»:
      // точка у ссылок на прогресс, а не на кнопке боковой панели (там только выбор предмета).
      document.querySelectorAll('[data-primary-route="progress"], [data-mobile-nav="progress"]').forEach(mark);
      const toggle = document.getElementById('courseToggle');
      const toggleDot = toggle && toggle.querySelector('.gift-dot');
      if (toggleDot) toggleDot.remove();
      document.querySelectorAll('[data-sidebar-route="rewards"] .gift-dot').forEach((dot) => dot.remove());
      return;
    }
    // На телефоне ссылки скрыты в свёрнутой навигации — точка и на её кнопке.
    const toggle = document.getElementById('courseToggle');
    if (toggle) {
      const dot = toggle.querySelector('.gift-dot');
      if (fresh && !dot) toggle.insertAdjacentHTML('beforeend', '<span class="gift-dot" aria-hidden="true"></span>');
      else if (!fresh && dot) dot.remove();
    }
    document.querySelectorAll('[data-sidebar-route="rewards"]').forEach(mark);
    document.querySelectorAll('[data-primary-route="progress"] .gift-dot, [data-mobile-nav="progress"] .gift-dot').forEach((dot) => dot.remove());
  }

  async function showGift() {
    giftTimer = null;
    const tour = window.MedzoTour;
    if (giftState() !== 'new' || !onHomeScreen() || !tour || !tour.done() ||
        document.querySelector('dialog[open], [aria-modal="true"]')) return;
    if (!setGiftState('shown')) return;
    const apply = await confirmDialog({
      title: 'Подарок: оформление «Новый год»',
      text: 'Дарим новогоднее оформление всем бесплатно — оно уже ваше и останется навсегда. Акция до 15 января. Оформление можно сменить в разделе «Награды».',
      confirm: 'Применить',
      cancel: 'Позже',
    });
    if (!apply) return;
    const result = window.AT.game.selectAppearance('newyear');
    toast(result.ok ? 'Оформление «Новый год» применено' : result.message, result.ok ? undefined : 'warn');
    if (window.AT.rerender) window.AT.rerender();
  }

  /** При запуске: выдаёт подарок, пока идёт акция. После синхронизации страница
   *  перезагружается, поэтому подарок возвращается, даже если облако его не знало. */
  function claimNewYearGift() {
    if (window.AT.game.grantNewYearGift() && giftState() === '') setGiftState('new');
  }

  /** Вызывается после каждой отрисовки страницы. */
  function newYearGift(routeName) {
    if (routeName === 'rewards' && giftFresh()) setGiftState('seen');
    // Карточка уже отрисована с точкой; со следующего визита точек нет.
    if (routeName === 'rewards' && newAppearance()) {
      try { localStorage.setItem(NEW_APPEARANCE_KEY, NEW_APPEARANCE); } catch (e) { /* без хранилища точка останется */ }
    }
    updateGiftDot();
    if (!giftTimer && giftState() === 'new') giftTimer = setTimeout(showGift, GIFT_DELAY);
  }

  // Метки хранятся в метаданных базы и не меняют ключ или результаты.
  function keyWarning(q, module) {
    const bank = module || window.AT.colloquium;
    return q && bank && bank.questionWarnings ? bank.questionWarnings[String(q.num)] || '' : '';
  }
  function keyWarningBadge(q, module) {
    return keyWarning(q, module)
      ? '<span class="badge badge--warning" title="Возможное расхождение с ключом или неоднозначная формулировка. Подробнее в разделе «Ключ».">⚠ Проверьте ключ</span>'
      : '';
  }

  window.AT.ui = {
    icon,
    keyWarning,
    keyWarningBadge,
    toast,
    applyTheme,
    getThemePref,
    toggleTheme,
    resolvedTheme,
    progressBar,
    ring,
    emptyState,
    confirmDialog,
    plural,
    settingsTip,
    giftState,
    newAppearance,
    claimNewYearGift,
    newYearGift,
  };
})();
