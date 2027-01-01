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

  function fresh(returning, stamp) {
    return {
      schema: SCHEMA,
      mode: returning ? 'legacy' : 'new',
      cohort: returning ? 'returning' : 'new',
      createdAt: stamp,
      changedAt: 0,
      offer: returning ? 'pending' : 'none'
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
  if (!state) {
    state = fresh(hasExistingData(store), now());
    write();
  }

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
    if (state.offer === 'pending') state.offer = mode === 'new' ? 'accepted' : 'declined';
    write();
    apply();
    if (changed) notify(source || 'settings');
    return true;
  }

  /* ------------------------------------------------------------------ плашки */

  // Где плашки не показываются: внутри упражнения и в админ-панели.
  const QUIET_ROUTES = ['run', 'admin'];

  /** Что показать сейчас (или null). Не зависит от DOM — удобно проверять. */
  function prompt(routeName) {
    if (QUIET_ROUTES.includes(routeName)) return null;
    if (state.mode === 'legacy' && state.offer === 'pending') {
      return {
        kind: 'offer',
        title: 'Попробуйте новую навигацию Medzo',
        text: 'Разделы собраны в «Учёбу», «Мой прогресс», «Сообщество» и «Профиль». Прогресс, избранное и синхронизация не меняются; вернуться к прежней навигации можно в настройках.',
        actions: [{ id: 'try', label: 'Попробовать', primary: true }, { id: 'decline', label: 'Оставить прежнюю' }]
      };
    }
    return null;
  }

  function act(kind, action) {
    if (kind === 'offer') {
      if (action === 'try') setMode('new', 'offer');
      else if (action === 'decline') { state.offer = 'declined'; write(); }
    }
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
    const p = focus ? null : prompt(lastRoute);
    const key = p ? p.kind : '';
    if (host.dataset.kind === key && (!p || host.firstChild)) return p;
    host.dataset.kind = key;
    host.hidden = !p;
    host.innerHTML = p ? '<div class="nav-prompt__copy"><strong id="navigationPromptTitle">' + esc(p.title) + '</strong><span>' + esc(p.text) + '</span></div>' +
      '<div class="nav-prompt__actions">' + p.actions.map((a) =>
        '<button type="button" class="btn btn--sm ' + (a.primary ? 'btn--primary' : 'btn--ghost') + '" data-nav-prompt="' + esc(p.kind) + '" data-nav-action="' + esc(a.id) + '">' + esc(a.label) + '</button>'
      ).join('') + '</div>' : '';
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
    hasExistingData,
    normalize
  };
})(window);
