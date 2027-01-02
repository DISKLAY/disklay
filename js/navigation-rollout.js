/* Две версии навигации поверх одних и тех же данных.
   Подключается в <head> сразу после boot.js — раньше всех скриптов, которые
   пишут в localStorage (core.js создаёт сохранение базы при первом запуске).
   Поэтому здесь ещё видно, что было на устройстве ДО этой версии:
     • есть состояние навигации (medzo-navigation-v1) — решение уже принято;
     • его нет, но есть данные прежних версий — это обновление: прежняя
       навигация и ненавязчивое предложение попробовать новую;
     • нет ничего — первая установка (или очищенные данные, другое устройство):
       сразу новая навигация.
   Дата регистрации не используется: она не хранится и не говорит о том, что
   было на этом устройстве. Прогресс, избранное и синхронизация от версии
   навигации не зависят — меняется только интерфейс.

   Состояние — один версионированный объект (schema), а не россыпь ключей.
   Интерфейс: window.MedzoNav (см. внизу). */
(function (root) {
  'use strict';

  const KEY = 'medzo-navigation-v1';
  const SCHEMA = 1;
  const MODES = ['new', 'legacy'];

  // Данные, которые оставляют прежние версии Medzo. Любой такой ключ без
  // состояния навигации означает обновление, а не первую установку.
  const EXISTING_DATA = /^(?:anatomy-colloquium-|anatomy-practical-skills-|anatomy-oral-|anatomy-progress-|histology-(?:prototype|structures|theory|atlas-return)-v1$|medzo-(?:study-sync-|sync-bootstrap-|myology-|oral-|anatomy-tickets-v1$|tour-seen-v1$|train-memorize-v1$|settings-tip-v1$|newyear-gift-v1$|new-appearance-v1$|leaderboard-member$|skills-part-v1$|garland-mode-v1$|installed-app$|feedback-outbox-v1$|fullscreen-))/;

  const now = () => Date.now();
  function storage() { try { return root.localStorage || null; } catch (_) { return null; } }

  function hasExistingData(store) {
    if (!store) return false;
    try {
      for (let i = 0; i < store.length; i++) {
        if (EXISTING_DATA.test(store.key(i) || '')) return true;
      }
    } catch (_) { /* хранилище недоступно — считаем установку новой */ }
    return false;
  }

  const DAY = 86400000;
  // Просьба об отзыве: не раньше недели и трёх запусков с новой навигацией;
  // «Позже» — ещё неделя; не больше трёх показов; «Не предлагать» — навсегда.
  const FEEDBACK_AFTER_DAYS = 7;
  const FEEDBACK_AFTER_VISITS = 3;
  const FEEDBACK_SNOOZE_DAYS = 7;
  const FEEDBACK_MAX_SHOWS = 3;
  // Новый запуск — если с прошлого прошло больше получаса (перезагрузки
  // после синхронизации и переключения базы запусками не считаются).
  const VISIT_GAP = 30 * 60000;
  // Знакомство для новой установки гаснет само через столько запусков.
  const NOTICE_MAX_VISITS = 3;
  // Флаг «данные только что пришли из облака»: ставит синхронизация перед
  // перезагрузкой, читается один раз при следующем запуске.
  const CLOUD_FLAG = 'medzo-navigation-cloud-data';
  const FEEDBACK = ['waiting', 'snoozed', 'done', 'dismissed'];

  function fresh(returning, stamp) {
    return {
      schema: SCHEMA,
      mode: returning ? 'legacy' : 'new',
      cohort: returning ? 'returning' : 'new',
      createdAt: stamp,
      changedAt: 0,
      offer: returning ? 'pending' : 'none',
      // Знакомство с новым видом — только новой установке.
      notice: returning ? 'none' : 'pending',
      // «Вернуть прежнюю навигацию» после загрузки прогресса из облака.
      restore: 'none',
      feedback: { status: 'waiting', shown: 0, snoozeUntil: 0 },
      visits: { count: 0, lastAt: 0 },
      // С какого момента человек пользуется новой навигацией (0 — не пользуется).
      newSince: returning ? 0 : stamp
    };
  }

  /* Приводит сохранённое значение к текущей схеме. Неизвестное или битое
     значение не должно переключать человека: если версия навигации читается,
     она сохраняется, остальное получает спокойные значения (без плашек). */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !MODES.includes(raw.mode)) return null;
    const stamp = Number(raw.createdAt) > 0 ? Number(raw.createdAt) : now();
    const known = raw.schema === SCHEMA;
    const out = fresh(raw.mode === 'legacy', stamp);
    out.mode = raw.mode;
    out.cohort = raw.cohort === 'new' ? 'new' : 'returning';
    out.changedAt = Number(raw.changedAt) > 0 ? Number(raw.changedAt) : 0;
    out.offer = known && ['pending', 'accepted', 'declined', 'none'].includes(raw.offer) ? raw.offer : 'none';
    out.notice = known && ['pending', 'seen', 'none'].includes(raw.notice) ? raw.notice : 'none';
    out.restore = known && ['pending', 'done', 'none'].includes(raw.restore) ? raw.restore : 'none';
    const fb = raw.feedback && typeof raw.feedback === 'object' ? raw.feedback : {};
    out.feedback = {
      status: known && FEEDBACK.includes(fb.status) ? fb.status : (known ? 'waiting' : 'dismissed'),
      shown: Math.max(0, Math.floor(Number(fb.shown)) || 0),
      snoozeUntil: Math.max(0, Number(fb.snoozeUntil) || 0)
    };
    const visits = raw.visits && typeof raw.visits === 'object' ? raw.visits : {};
    out.visits = { count: Math.max(0, Math.floor(Number(visits.count)) || 0), lastAt: Math.max(0, Number(visits.lastAt) || 0) };
    out.newSince = Number(raw.newSince) > 0 ? Number(raw.newSince) : (out.mode === 'new' ? (out.changedAt || stamp) : 0);
    return out;
  }

  function read(store) {
    if (!store) return null;
    try { return normalize(JSON.parse(store.getItem(KEY) || 'null')); } catch (_) { return null; }
  }
  function write() {
    const store = storage();
    if (!store) return false;
    try { store.setItem(KEY, JSON.stringify(state)); return true; } catch (_) { return false; }
  }

  const store = storage();
  let state = read(store);
  if (!state) state = fresh(hasExistingData(store), now());

  // Запуск страницы: считаем запуски с новой навигацией (для просьбы об отзыве).
  (function visit() {
    const t = now();
    if (state.mode === 'new' && (!state.visits.lastAt || t - state.visits.lastAt > VISIT_GAP)) state.visits.count += 1;
    state.visits.lastAt = t;
    if (state.notice === 'pending' && state.visits.count > NOTICE_MAX_VISITS) state.notice = 'seen';
  })();

  /* Другое устройство или очищенные данные: навигация новая, но после входа
     из облака пришёл прежний прогресс — значит, человек пользовался Medzo и
     раньше. Предлагаем вернуть прежнюю навигацию; сами не переключаем. */
  (function cloudData() {
    let flag = null;
    try { flag = root.sessionStorage && root.sessionStorage.getItem(CLOUD_FLAG); if (flag) root.sessionStorage.removeItem(CLOUD_FLAG); } catch (_) { flag = null; }
    if (!flag || state.mode !== 'new' || state.cohort !== 'new' || state.restore !== 'none') return;
    state.restore = 'pending';
    state.notice = 'seen';
  })();
  write();

  /* --------------------------------------------------------------- интерфейс */

  const isNew = () => state.mode === 'new';

  /** Отметить версию на документе: CSS прячет пункты другой версии ещё до
   *  запуска приложения, а скрипт ставит им hidden (доступность, тесты). */
  function apply(doc) {
    const d = doc || root.document;
    if (!d || !d.documentElement) return;
    d.documentElement.setAttribute('data-navigation', state.mode);
    if (!d.querySelectorAll) return;
    d.querySelectorAll('[data-nav-variant]').forEach((el) => {
      el.hidden = el.getAttribute('data-nav-variant') !== state.mode;
    });
  }

  function notify(source) {
    try { root.dispatchEvent(new root.CustomEvent('medzo-navigation-change', { detail: { mode: state.mode, source } })); } catch (_) { /* старый браузер */ }
  }

  /** Сменить версию по действию пользователя: плашка, настройки. */
  function setMode(mode, source) {
    if (!MODES.includes(mode)) return false;
    const changed = state.mode !== mode;
    state.mode = mode;
    if (changed) state.changedAt = now();
    // Неделя и три запуска до просьбы об отзыве считаются с момента перехода.
    if (changed && mode === 'new') { state.newSince = state.changedAt; state.visits.count = 1; }
    if (state.restore === 'pending') state.restore = 'done';
    if (state.offer === 'pending') state.offer = mode === 'new' ? 'accepted' : 'declined';
    write();
    apply();
    if (changed) notify(source || 'settings');
    return true;
  }

  /* ------------------------------------------------------------------ плашки */

  // Где плашки не показываются: внутри упражнения и в админ-панели.
  const QUIET_ROUTES = ['run', 'admin'];
  // Просьба об отзыве — только на «спокойных» экранах разделов, не посреди работы.
  const FEEDBACK_ROUTES = ['dashboard', 'study', 'progress', 'community', 'profile', 'stats'];
  // Плашка, показанная на этой странице: вторая за один запуск не появляется.
  let shownKind = '';

  function feedbackDue(t) {
    const fb = state.feedback;
    if (state.mode !== 'new' || !state.newSince) return false;
    if (fb.status === 'done' || fb.status === 'dismissed') return false;
    if (fb.status === 'snoozed' && t < fb.snoozeUntil) return false;
    if (state.notice === 'pending' || state.restore === 'pending') return false;
    return t - state.newSince >= FEEDBACK_AFTER_DAYS * DAY && state.visits.count >= FEEDBACK_AFTER_VISITS;
  }

  const SECTIONS = '«Учёбу», «Мой прогресс», «Сообщество» и «Профиль»';

  /** Что показать сейчас (или null). Не зависит от DOM — удобно проверять. */
  function prompt(routeName) {
    if (QUIET_ROUTES.includes(routeName)) return null;
    let p = null;
    if (state.restore === 'pending') {
      p = {
        kind: 'restore',
        title: 'С возвращением! Прогресс загружен из облака',
        text: 'Medzo выглядит по-новому: разделы собраны в ' + SECTIONS + '. Если привычнее прежняя навигация, её можно вернуть — данные от этого не меняются.',
        actions: [{ id: 'keep', label: 'Оставить новую', primary: true }, { id: 'legacy', label: 'Вернуть прежнюю навигацию' }]
      };
    } else if (state.mode === 'legacy' && state.offer === 'pending') {
      p = {
        kind: 'offer',
        title: 'Попробуйте новую навигацию Medzo',
        text: 'Разделы собраны в ' + SECTIONS + '. Прогресс, избранное и синхронизация не меняются; вернуться к прежней навигации можно в настройках.',
        actions: [{ id: 'try', label: 'Попробовать', primary: true }, { id: 'decline', label: 'Оставить прежнюю' }]
      };
    } else if (state.mode === 'new' && state.notice === 'pending') {
      p = {
        kind: 'notice',
        title: 'Medzo обновился',
        text: 'Мы обновили оформление и упростили навигацию. Ваши учебные данные и прогресс сохранены.',
        actions: [{ id: 'ok', label: 'Понятно', primary: true }, { id: 'feedback', label: 'Отзыв' }]
      };
    } else if (FEEDBACK_ROUTES.includes(routeName) && (shownKind === 'feedback' || (!shownKind && feedbackDue(now())))) {
      p = {
        kind: 'feedback',
        title: 'Как вам новая навигация?',
        text: 'Вы пользуетесь ею уже неделю. Пара слов о том, что удобно, а что мешает, поможет её доработать.',
        actions: [{ id: 'write', label: 'Написать отзыв', primary: true }, { id: 'later', label: 'Позже' }, { id: 'never', label: 'Не предлагать' }]
      };
    }
    return p;
  }

  // Метка отзыва о навигации: по ней js/feedback.js сообщает о доставке —
  // сразу или позже, когда уйдёт сообщение из офлайн-очереди.
  const FEEDBACK_TAG = 'navigation-feedback';
  function feedbackDelivered() {
    if (state.feedback.status === 'done') return;
    state.feedback.status = 'done';
    write();
  }
  function openFeedback(tagged) {
    const fb = root.MedzoFeedback;
    if (!fb || typeof fb.open !== 'function') return false;
    fb.open(tagged ? { kind: 'idea', tag: FEEDBACK_TAG, onSent: feedbackDelivered } : { kind: 'idea' });
    return true;
  }

  function act(kind, action) {
    const t = now();
    if (action === 'close') {
      if (kind === 'offer') state.offer = 'declined';
      else if (kind === 'notice') state.notice = 'seen';
      else if (kind === 'restore') state.restore = 'done';
      else if (kind === 'feedback') {
        state.feedback.status = state.feedback.shown >= FEEDBACK_MAX_SHOWS ? 'dismissed' : 'snoozed';
        state.feedback.snoozeUntil = t + FEEDBACK_SNOOZE_DAYS * DAY;
      }
      write();
      shownKind = '';
      return;
    }
    if (kind === 'offer') {
      if (action === 'try') setMode('new', 'offer');
      else if (action === 'decline') { state.offer = 'declined'; write(); }
    } else if (kind === 'restore') {
      state.restore = 'done';
      write();
      if (action === 'legacy') setMode('legacy', 'restore');
    } else if (kind === 'notice') {
      state.notice = 'seen';
      write();
      if (action === 'feedback') openFeedback();
    } else if (kind === 'feedback') {
      const fb = state.feedback;
      if (action === 'never') fb.status = 'dismissed';
      else {
        // «Позже» и открытая, но не отправленная форма — ещё неделя тишины.
        // Отзывом считается только отправка из этой формы, а не любая другая.
        fb.status = 'snoozed';
        fb.snoozeUntil = t + FEEDBACK_SNOOZE_DAYS * DAY;
        if (action === 'write') openFeedback(true);
      }
      if (fb.status === 'snoozed' && fb.shown >= FEEDBACK_MAX_SHOWS) fb.status = 'dismissed';
      write();
    }
    shownKind = '';
  }

  /** Синхронизация вызывает перед перезагрузкой, которой заканчивается загрузка данных из облака. */
  function markCloudData() {
    try { if (root.sessionStorage) root.sessionStorage.setItem(CLOUD_FLAG, '1'); } catch (_) { /* без плашки */ }
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let lastRoute = '';

  /** Отрисовать плашку для текущего экрана. Вызывает роутер после каждой отрисовки. */
  function renderPrompt(routeName) {
    if (routeName !== undefined) lastRoute = routeName;
    const d = root.document;
    const host = d && d.getElementById('navigationPrompt');
    if (!host) return null;
    const focus = d.documentElement.classList.contains('focus-mode');
    // Пока открыта экскурсия для новичка, плашка ждёт её окончания.
    const tour = d.querySelector && d.querySelector('dialog.tour[open]');
    const p = focus || tour ? null : prompt(lastRoute);
    const key = p ? p.kind : '';
    if (p && p.kind === 'feedback' && shownKind !== 'feedback') {
      shownKind = 'feedback';
      state.feedback.shown += 1;
      write();
    }
    if (host.dataset.kind === key && (!p || host.firstChild)) return p;
    host.dataset.kind = key;
    host.classList.toggle('nav-prompt--notice', !!p && p.kind === 'notice');
    host.hidden = !p;
    host.innerHTML = p ? '<div class="nav-prompt__copy"><strong id="navigationPromptTitle">' + esc(p.title) + '</strong><span>' + esc(p.text) + '</span></div>' +
      '<div class="nav-prompt__actions">' + p.actions.map((a) =>
        '<button type="button" class="btn btn--sm ' + (a.primary ? 'btn--primary' : 'btn--ghost') + '" data-nav-prompt="' + esc(p.kind) + '" data-nav-action="' + esc(a.id) + '">' + esc(a.label) + '</button>'
      ).join('') + '<button type="button" class="nav-prompt__close" data-nav-prompt="' + esc(p.kind) + '" data-nav-action="close" aria-label="Закрыть сообщение" title="Закрыть">×</button></div>' : '';
    if (p) host.setAttribute('aria-labelledby', 'navigationPromptTitle'); else host.removeAttribute('aria-labelledby');
    return p;
  }

  function bind() {
    const d = root.document;
    apply(d);
    d.addEventListener('click', (event) => {
      const button = event.target && event.target.closest && event.target.closest('[data-nav-prompt]');
      if (!button) return;
      act(button.getAttribute('data-nav-prompt'), button.getAttribute('data-nav-action'));
      renderPrompt();
    });
  }

  apply(root.document);
  // Экскурсия может открыться ещё до DOMContentLoaded (onboarding.js — в конце
  // страницы), поэтому слушаем её сразу.
  if (root.addEventListener) {
    root.addEventListener('medzo-feedback-delivered', (e) => { if (e && e.detail && e.detail.tag === FEEDBACK_TAG) feedbackDelivered(); });
    root.addEventListener('medzo-tour-opened', () => renderPrompt());
    root.addEventListener('medzo-tour-closed', () => renderPrompt());
  }
  if (root.document && root.document.addEventListener) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', bind, { once: true });
    else bind();
  }

  root.MedzoNav = {
    KEY, SCHEMA,
    isNew,
    mode: () => state.mode,
    state: () => JSON.parse(JSON.stringify(state)),
    setMode,
    apply,
    prompt,
    act,
    renderPrompt,
    markCloudData,
    hasExistingData,
    normalize
  };
})(window);
