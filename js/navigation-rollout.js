/* Rollout новой навигации: старые установки остаются на прежней схеме,
 * пока пользователь сам не попробует новую. Всё состояние — на устройстве. */
(function (root) {
  'use strict';

  const KEY = 'medzo-navigation-rollout-v1';
  const SESSION_KEY = 'medzo-navigation-rollout-session-v1';
  const DAY = 86400000;
  const now = () => Date.now();

  function store() {
    try { return root.localStorage; } catch (_) { return null; }
  }
  function read() {
    const s = store();
    if (!s) return null;
    try {
      const value = JSON.parse(s.getItem(KEY) || 'null');
      return value && typeof value === 'object' ? value : null;
    } catch (_) { return null; }
  }
  function write() {
    const s = store();
    if (!s) return false;
    try { s.setItem(KEY, JSON.stringify(state)); return true; } catch (_) { return false; }
  }
  function hasPreviousInstallation() {
    const s = store();
    if (s) {
      try {
        for (let i = 0; i < s.length; i++) {
          const key = s.key(i) || '';
          if (/^(anatomy-colloquium-v1(?:-|$)|anatomy-colloquium-selected$|medzo-study-sync-session-v1$|medzo-myology-|anatomy-practical-skills-|medzo-histology-|medzo-train-)/.test(key)) return true;
        }
      } catch (_) { /* проверка хранилища необязательна */ }
    }
    // У старой установки service worker уже управлял страницей до обновления.
    try { return !!(root.navigator.serviceWorker && root.navigator.serviceWorker.controller); } catch (_) { return false; }
  }

  const saved = read();
  const stamp = now();
  const state = saved || {
    mode: hasPreviousInstallation() ? 'legacy' : 'new',
    cohort: hasPreviousInstallation() ? 'returning' : 'new',
    firstSeenAt: stamp,
    switchedAt: null,
    launches: 0,
    introSeen: false,
    feedbackDone: false,
    feedbackSnoozedUntil: 0,
    legacyPromptSnoozedUntil: 0
  };

  // Считаем отдельные вкладки/сеансы, а не каждое обновление страницы.
  try {
    if (!root.sessionStorage.getItem(SESSION_KEY)) {
      root.sessionStorage.setItem(SESSION_KEY, '1');
      state.launches = Math.min(1000, (Number(state.launches) || 0) + 1);
    }
  } catch (_) {
    state.launches = Math.min(1000, (Number(state.launches) || 0) + 1);
  }
  if (!state.mode) state.mode = 'new';
  if (!state.cohort) state.cohort = state.mode === 'legacy' ? 'returning' : 'new';
  write();

  function isNew() { return state.mode !== 'legacy'; }
  function switchToNew() {
    state.mode = 'new';
    state.switchedAt = now();
    state.feedbackDone = false;
    state.feedbackSnoozedUntil = 0;
    write();
    apply();
  }
  function keepLegacy() {
    state.legacyPromptSnoozedUntil = now() + 14 * DAY;
    write();
    renderPrompt();
  }
  function dismissIntro() {
    state.introSeen = true;
    write();
    renderPrompt();
  }
  function snoozeFeedback() {
    state.feedbackSnoozedUntil = now() + 7 * DAY;
    write();
    renderPrompt();
  }
  function feedbackDone() {
    state.feedbackDone = true;
    write();
    renderPrompt();
  }

  function apply() {
    const nav = root.document && root.document.getElementById('mainNav');
    if (nav && isNew() && !nav.querySelector('[data-new-nav]')) {
      nav.innerHTML =
        '<a href="#/" data-route="dashboard" data-new-nav>Главная</a>' +
        '<a href="#/study" data-route="study">Учёба</a>' +
        '<a href="#/progress" data-route="progress">Мой прогресс</a>' +
        '<a href="#/community" data-route="community">Сообщество</a>' +
        '<a href="#/profile" data-route="profile">Профиль</a>';
    }
    if (root.document) {
      root.document.querySelectorAll('[data-legacy-sidebar]').forEach(el => { el.hidden = isNew(); });
      root.document.documentElement.dataset.navigation = isNew() ? 'new' : 'legacy';
    }
    renderPrompt();
  }

  function renderPrompt() {
    const doc = root.document;
    const host = doc && doc.getElementById('navigationRolloutPrompt');
    if (!host) return;
    host.hidden = true;
    host.innerHTML = '';

    if (state.mode === 'legacy') {
      if (state.legacyPromptSnoozedUntil > now()) return;
      host.innerHTML =
        '<div class="nav-rollout__copy"><strong>Попробуйте новую навигацию Medzo</strong><span>Мы перестроили разделы, чтобы учиться и находить прогресс было проще. Старая навигация пока останется доступна.</span></div>' +
        '<div class="nav-rollout__actions"><button type="button" class="btn btn--primary btn--sm" data-nav-rollout="try">Попробовать</button><button type="button" class="btn btn--ghost btn--sm" data-nav-rollout="later">Пока оставить старую</button></div>';
      host.hidden = false;
      return;
    }

    if (state.cohort === 'new' && !state.introSeen) {
      host.innerHTML =
        '<div class="nav-rollout__copy"><strong>Платформа теперь выглядит по-новому</strong><span>Мы обновили навигацию и структуру разделов. Осмотритесь — будем рады, если позже поделитесь впечатлениями.</span></div>' +
        '<div class="nav-rollout__actions"><button type="button" class="btn btn--primary btn--sm" data-nav-rollout="intro-ok">Понятно</button></div>';
      host.hidden = false;
      return;
    }

    const feedbackStart = Number(state.switchedAt || state.firstSeenAt || now());
    const feedbackReady = !state.feedbackDone &&
      Number(state.launches) >= 3 &&
      now() - feedbackStart >= 7 * DAY &&
      Number(state.feedbackSnoozedUntil || 0) <= now();
    if (feedbackReady) {
      host.innerHTML =
        '<div class="nav-rollout__copy"><strong>Как вам новая навигация?</strong><span>Вы уже успели освоиться. Расскажите, что стало удобнее, а что стоит улучшить — особенно ценен опыт перехода со старой версии.</span></div>' +
        '<div class="nav-rollout__actions"><button type="button" class="btn btn--primary btn--sm" data-nav-rollout="feedback">Оставить отзыв</button><button type="button" class="btn btn--ghost btn--sm" data-nav-rollout="feedback-later">Позже</button></div>';
      host.hidden = false;
    }
  }

  function init() {
    apply();
    const host = root.document && root.document.getElementById('navigationRolloutPrompt');
    if (!host || host.dataset.bound) return;
    host.dataset.bound = '1';
    root.document.addEventListener('medzo-feedback-sent', feedbackDone);
    host.addEventListener('click', function (event) {
      const button = event.target.closest('[data-nav-rollout]');
      if (!button) return;
      const action = button.getAttribute('data-nav-rollout');
      if (action === 'try') switchToNew();
      else if (action === 'later') keepLegacy();
      else if (action === 'intro-ok') dismissIntro();
      else if (action === 'feedback-later') snoozeFeedback();
      else if (action === 'feedback') {
        state.feedbackSnoozedUntil = now() + 7 * DAY;
        write();
        const trigger = root.document.querySelector('[data-feedback="general"]');
        if (trigger) trigger.click();
        renderPrompt();
      }
    });
  }

  root.MedzoNavigationRollout = {
    isNew,
    state: () => Object.assign({}, state),
    apply,
    init,
    feedbackDone
  };
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})(window);
