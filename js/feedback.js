/* «Сообщить об ошибке»: окно обратной связи и отправка в Edge Function
 * medzo-feedback. Вход не обязателен; если пользователь вошёл, сообщение
 * привязывается к аккаунту. Без сети сообщение откладывается и уходит,
 * когда связь вернётся.
 *
 * Кнопки: любой элемент с data-feedback="question|bug|idea|general";
 * для вопроса — ещё data-qid (id вопроса текущей базы). */
(function (root) {
  'use strict';
  const ENDPOINT = 'https://pgkimwwxoxizlmncdevq.supabase.co/functions/v1/medzo-feedback';
  const SESSION = 'medzo-study-sync-session-v1';
  const OUTBOX = 'medzo-feedback-outbox-v1';
  const OUTBOX_LIMIT = 5;
  const KINDS = [
    { id: 'question', label: 'Ошибка в вопросе', hint: 'Неверный ключ, опечатка, неоднозначная формулировка.' },
    { id: 'bug', label: 'Ошибка на сайте', hint: 'Что-то не работает или выглядит не так.' },
    { id: 'idea', label: 'Идея', hint: 'Чего не хватает, что сделать удобнее.' },
  ];

  function storage(name) { try { return root[name] || null; } catch (_) { return null; } }
  function readJson(store, key) { try { return JSON.parse(store.getItem(key) || 'null'); } catch (_) { return null; } }

  /** Действующая сессия Medzo, если пользователь вошёл (локальная или вкладки). */
  function sessionToken() {
    for (const name of ['sessionStorage', 'localStorage']) {
      const store = storage(name), data = store && readJson(store, SESSION);
      if (data && typeof data.session === 'string' && Number.isSafeInteger(data.expiresAt) && data.expiresAt > Date.now() / 1000 + 5) return data.session;
    }
    return null;
  }

  const clip = (value, max) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

  /** Где находится пользователь: маршрут, база, версия, вопрос. Только то, что принимает сервер. */
  function buildContext(question) {
    const doc = root.document, AT = root.AT || {};
    const context = {};
    const hash = clip(root.location && root.location.hash, 160);
    if (/^#\//.test(hash)) context.route = hash;
    const base = AT.colloquium && String(AT.colloquium.id || '');
    if (/^[a-z0-9-]{1,40}$/.test(base)) context.base = base;
    const script = doc && doc.querySelector('script[src*="js/app.js"]');
    const version = script && /[?&]v=([0-9A-Za-z.-]{1,32})/.exec(script.getAttribute('src') || '');
    if (version) context.version = version[1];
    if (doc && doc.documentElement.classList.contains('telegram-mini-app')) context.mini = true;
    if (root.matchMedia && root.matchMedia('(max-width: 760px)').matches) context.phone = true;
    if (question) {
      if (/^[A-Za-z0-9_.:-]{1,80}$/.test(String(question.id))) context.questionId = String(question.id);
      if (/^[0-9A-Za-zА-Яа-я.-]{1,16}$/.test(String(question.num))) context.questionNum = String(question.num);
      const text = clip(question.text, 300);
      if (text) context.questionText = text;
    }
    return context;
  }

  /** Отправка. Результат: 'sent' | 'limited' | 'invalid' | 'forbidden' | 'offline'.
   *  'offline' (нет сети, 5xx) — можно повторить позже; остальные отказы постоянные. */
  async function send(payload, fetchFn) {
    const headers = { 'Content-Type': 'application/json' };
    const token = sessionToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    let response;
    try {
      response = await (fetchFn || root.fetch)(ENDPOINT, { method: 'POST', headers, cache: 'no-store', body: JSON.stringify({ action: 'submit', ...payload }) });
    } catch (_) { return 'offline'; }
    if (response.ok) return 'sent';
    if (response.status === 429) return 'limited';
    if (response.status === 400 || response.status === 413) return 'invalid';
    // Чужой адрес сайта (Origin) — повтор не поможет, в очередь не ставим.
    if (response.status === 403) return 'forbidden';
    return 'offline';
  }

  function outbox() { const store = storage('localStorage'), list = store && readJson(store, OUTBOX); return Array.isArray(list) ? list : []; }
  function saveOutbox(list) {
    const store = storage('localStorage'); if (!store) return false;
    try { if (list.length) store.setItem(OUTBOX, JSON.stringify(list.slice(-OUTBOX_LIMIT))); else store.removeItem(OUTBOX); return true; } catch (_) { return false; }
  }
  /** Отложенные без сети сообщения: отправляются по одному, пока есть связь. */
  let flushing = null;
  function flushOutbox(fetchFn) {
    if (flushing) return flushing;
    flushing = (async () => {
      let sent = 0;
      for (;;) {
        const list = outbox(); if (!list.length) break;
        // tag — только для этого устройства, на сервер не уходит.
        const { tag, ...payload } = list[0] || {};
        const result = await send(payload, fetchFn);
        if (result === 'offline' || result === 'limited') break;
        saveOutbox(outbox().slice(1)); // и отправленное, и отклонённое сервером больше не повторяем
        if (result === 'sent') { sent++; if (tag) delivered(tag); }
      }
      return sent;
    })().finally(() => { flushing = null; });
    return flushing;
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  /* Сообщение с меткой (opts.tag) дошло — в том числе позже, из очереди
     офлайн-сообщений. Так просьба об отзыве (js/navigation-rollout.js)
     закрывается, только когда отзыв действительно отправлен. */
  function delivered(tag) {
    try { root.dispatchEvent(new root.CustomEvent('medzo-feedback-delivered', { detail: { tag } })); } catch (_) { /* старый браузер */ }
  }

  function toast(message, kind) { const ui = root.AT && root.AT.ui; if (ui && ui.toast) ui.toast(message, kind); }

  function findQuestion(qid) {
    const AT = root.AT;
    return qid && AT && AT.dataset && AT.dataset.questions ? AT.dataset.questions.find((q) => q.id === qid) || null : null;
  }

  /** Открыть окно. opts: { kind, question, onSent, tag } — question из базы, если
   *  жалоба на вопрос; onSent — сообщение отправлено сейчас; tag — метка для
   *  события medzo-feedback-delivered (сейчас или позже из очереди). */
  function open(opts) {
    const o = opts || {}, question = o.question || null, doc = root.document;
    const kinds = question ? KINDS : KINDS.filter((k) => k.id !== 'question');
    let kind = kinds.some((k) => k.id === o.kind) ? o.kind : kinds[0].id;
    const signedIn = !!sessionToken();
    const wrap = doc.createElement('div');
    wrap.className = 'modal feedback-modal';
    wrap.innerHTML =
      '<div class="modal__backdrop" data-feedback-close></div>' +
      '<form class="modal__card feedback-form" role="dialog" aria-modal="true" aria-labelledby="feedbackTitle" novalidate>' +
      '<h3 id="feedbackTitle">' + (question ? 'Сообщить об ошибке' : 'Обратная связь') + '</h3>' +
      (question ? '<p class="feedback-form__question"><span class="badge">№ ' + esc(question.num) + '</span> ' + esc(clip(question.text, 160)) + '</p>' : '') +
      '<div class="segmented feedback-form__kinds" role="radiogroup" aria-label="Что случилось">' +
      kinds.map((k) => '<button type="button" class="segmented__btn' + (k.id === kind ? ' is-active' : '') + '" role="radio" aria-checked="' + (k.id === kind) + '" data-kind="' + k.id + '">' + esc(k.label) + '</button>').join('') +
      '</div>' +
      '<label class="feedback-form__label" for="feedbackText">Опишите, что не так</label>' +
      '<textarea id="feedbackText" class="feedback-form__text" rows="5" maxlength="2000" required></textarea>' +
      '<p class="muted small feedback-form__hint" data-feedback-hint></p>' +
      '<p class="muted small">' + (signedIn
        ? 'Сообщение увидит автор Medzo. Оно будет связано с вашим аккаунтом, но Telegram ID не показывается.'
        : 'Сообщение увидит автор Medzo. Вы не вошли, поэтому оно анонимное — если нужен ответ, оставьте в тексте контакт.') +
      ' Вместе с текстом отправляется экран, база и номер вопроса.</p>' +
      '<p class="feedback-form__status" role="status" aria-live="polite" data-feedback-status></p>' +
      '<div class="modal__actions">' +
      '<button type="button" class="btn btn--ghost" data-feedback-close>Отмена</button>' +
      '<button type="submit" class="btn btn--primary" data-feedback-send>Отправить</button>' +
      '</div></form>';
    doc.body.appendChild(wrap);
    const form = wrap.querySelector('form'), text = wrap.querySelector('textarea');
    const status = wrap.querySelector('[data-feedback-status]'), sendBtn = wrap.querySelector('[data-feedback-send]');
    const hint = () => { wrap.querySelector('[data-feedback-hint]').textContent = kinds.find((k) => k.id === kind).hint; };
    hint();
    const previousFocus = doc.activeElement;
    requestAnimationFrame(() => wrap.classList.add('is-open'));
    setTimeout(() => text.focus(), 60);

    let busy = false;
    const close = () => {
      wrap.classList.remove('is-open');
      setTimeout(() => wrap.remove(), 180);
      if (previousFocus && previousFocus.focus && previousFocus.isConnected) try { previousFocus.focus(); } catch (_) {}
    };
    // Клавиши не должны доходить до тренировки под окном (1–6, Enter).
    wrap.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !busy) { e.preventDefault(); close(); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new root.Event('submit', { cancelable: true })); }
    });
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-feedback-close]')) { if (!busy) close(); return; }
      const btn = e.target.closest('[data-kind]');
      if (!btn) return;
      kind = btn.getAttribute('data-kind');
      wrap.querySelectorAll('[data-kind]').forEach((b) => { const on = b === btn; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', String(on)); });
      hint();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const message = text.value.trim();
      if (message.length < 3) { status.textContent = 'Напишите хотя бы пару слов.'; text.focus(); return; }
      busy = true; sendBtn.disabled = true; status.textContent = 'Отправляем…';
      const payload = { kind, message, context: buildContext(question) };
      const result = await send(payload);
      busy = false; sendBtn.disabled = false;
      // onSent — только для этой формы: отправка из другой формы или из
      // очереди офлайн-сообщений просьбу об отзыве не закрывает.
      const sent = () => { if (typeof o.onSent === 'function') try { o.onSent(); } catch (_) { /* не мешает отправке */ } };
      if (result === 'sent') { close(); sent(); if (o.tag) delivered(o.tag); toast('Спасибо! Сообщение отправлено.', 'success'); return; }
      if (result === 'limited') { status.textContent = 'Слишком много сообщений подряд. Попробуйте через несколько минут.'; return; }
      if (result === 'invalid') { status.textContent = 'Сообщение не прошло проверку. Сократите текст и попробуйте ещё раз.'; return; }
      if (result === 'forbidden') { status.textContent = 'С этого адреса отправка недоступна. Откройте Medzo на disklay.github.io или напишите в Telegram @D1sklay.'; return; }
      // Нет связи: откладываем и отправим позже, чтобы текст не потерялся.
      if (saveOutbox(outbox().concat([o.tag ? Object.assign({ tag: String(o.tag) }, payload) : payload]))) { close(); toast('Нет связи. Сообщение сохранено и уйдёт, когда появится интернет.'); }
      else status.textContent = 'Нет связи с сервером. Попробуйте позже.';
    });
    return wrap;
  }

  /* ---------------------------------------------- входящие для разработчика */
  const KIND_LABEL = { question: 'Вопрос', bug: 'Сайт', idea: 'Идея' };
  const STATUS_LABEL = { new: 'Новые', done: 'Исправлено', rejected: 'Отклонено', all: 'Все' };
  const ACCOUNT_LABEL = { telegram: 'вход через Telegram', password: 'аккаунт с паролем' };

  async function devCall(body, fetchFn) {
    const token = sessionToken();
    if (!token) throw Object.assign(new Error('auth'), { status: 401 });
    let response;
    try {
      response = await (fetchFn || root.fetch)(ENDPOINT, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    } catch (_) { throw Object.assign(new Error('network'), { status: 0 }); }
    let json = null; try { json = await response.json(); } catch (_) { /* пустой ответ */ }
    if (!response.ok) throw Object.assign(new Error((json && json.error) || 'request_failed'), { status: response.status });
    return json;
  }
  function el(doc, tag, cls, text) { const node = doc.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; }

  /** Список сообщений в панели разработчика. Весь текст — через textContent. */
  function mountInbox(node, fetchFn) {
    if (!node) return;
    const doc = node.ownerDocument;
    let status = 'new', items = [], state = 'loading', note = '';
    node.innerHTML = '<div class="segmented feedback-inbox__filter" role="tablist" aria-label="Фильтр сообщений">' +
      ['new', 'done', 'rejected', 'all'].map((s) => '<button type="button" class="segmented__btn' + (s === status ? ' is-active' : '') + '" data-inbox-status="' + s + '">' + STATUS_LABEL[s] + '</button>').join('') +
      '</div><p class="muted small" role="status" aria-live="polite" data-inbox-note></p><ol class="feedback-inbox__list" data-inbox-list></ol>';
    const list = node.querySelector('[data-inbox-list]'), noteEl = node.querySelector('[data-inbox-note]');
    function render() {
      noteEl.textContent = state === 'loading' ? 'Загружаем…' : note || (items.length ? '' : 'Сообщений нет.');
      list.replaceChildren(...items.map((item) => {
        const li = el(doc, 'li', 'feedback-inbox__item feedback-inbox__item--' + item.status);
        const head = el(doc, 'div', 'feedback-inbox__head');
        head.append(el(doc, 'span', 'badge', KIND_LABEL[item.kind] || item.kind));
        const ctx = item.context || {};
        if (ctx.questionNum) head.append(el(doc, 'span', 'badge badge--soft', '№ ' + ctx.questionNum + (ctx.base ? ' · база ' + ctx.base : '')));
        else if (ctx.base) head.append(el(doc, 'span', 'badge badge--soft', 'база ' + ctx.base));
        head.append(el(doc, 'span', 'muted small', '#' + item.id + ' · ' + new Date(item.created_at).toLocaleString('ru-RU') + ' · ' + (ACCOUNT_LABEL[item.account] || 'без входа') + (item.notified_at ? '' : ' · без уведомления')));
        li.append(head);
        if (ctx.questionText) li.append(el(doc, 'p', 'muted small feedback-inbox__question', ctx.questionText));
        li.append(el(doc, 'p', 'feedback-inbox__message', item.message));
        const meta = [ctx.route, ctx.version && 'версия ' + ctx.version, ctx.phone && 'телефон', ctx.mini && 'Mini App'].filter(Boolean).join(' · ');
        if (meta) li.append(el(doc, 'p', 'muted small', meta));
        const actions = el(doc, 'div', 'feedback-inbox__actions');
        const button = (next, label) => { const b = el(doc, 'button', 'btn btn--ghost btn--sm', label); b.type = 'button'; b.dataset.inboxResolve = String(item.id); b.dataset.next = next; return b; };
        if (item.status === 'new') actions.append(button('done', 'Исправлено'), button('rejected', 'Отклонить'));
        else actions.append(button('new', 'Вернуть в новые'));
        li.append(actions);
        return li;
      }));
    }
    async function load() {
      state = 'loading'; note = ''; render();
      try { items = ((await devCall({ action: 'list', status }, fetchFn)) || {}).items || []; state = 'ready'; }
      catch (error) { items = []; state = 'error'; note = error.status === 403 ? 'Нет прав разработчика.' : error.status === 401 ? 'Войдите заново, чтобы видеть сообщения.' : 'Не удалось загрузить сообщения.'; }
      render();
      if (state === 'ready' && (status === 'new' || status === 'all')) {
        const visibleUnread = items.filter((item) => item.status === 'new' && !item.read_at).map((item) => item.id);
        try {
          if (visibleUnread.length) await devCall({ action: 'mark-read', ids: visibleUnread }, fetchFn);
          await refreshUnread(fetchFn, true);
        } catch (_) { /* при ошибке оставляем индикатор до следующей проверки */ }
      }
    }
    node.addEventListener('click', async (e) => {
      const filter = e.target.closest('[data-inbox-status]');
      if (filter) {
        status = filter.dataset.inboxStatus;
        node.querySelectorAll('[data-inbox-status]').forEach((b) => b.classList.toggle('is-active', b === filter));
        load();
        return;
      }
      const resolve = e.target.closest('[data-inbox-resolve]');
      if (!resolve) return;
      resolve.disabled = true;
      try {
        await devCall({ action: 'resolve', id: Number(resolve.dataset.inboxResolve), status: resolve.dataset.next }, fetchFn);
        items = status === 'all' ? items.map((i) => (i.id === Number(resolve.dataset.inboxResolve) ? { ...i, status: resolve.dataset.next } : i)) : items.filter((i) => i.id !== Number(resolve.dataset.inboxResolve));
        note = '';
        refreshUnread(fetchFn, true);
      } catch (_) { note = 'Не удалось изменить статус.'; resolve.disabled = false; }
      render();
    });
    load();
    return { reload: load };
  }

  // Keep the profile indicator in sync without exposing feedback data to clients.
  let unreadRefresh = null, unreadTimer = null, unreadRequest = 0;
  function publishUnread(unread) {
    try { root.dispatchEvent(new root.CustomEvent('medzo-feedback-unread', { detail: { unread: !!unread } })); } catch (_) { /* старый браузер */ }
  }
  async function refreshUnread(fetchFn, force) {
    const sync = root.MedzoStudySync;
    if (!sync || !sync.isDev || !sync.isDev()) {
      unreadRequest++;
      unreadRefresh = null;
      publishUnread(false);
      return false;
    }
    if (unreadRefresh && !force) return unreadRefresh;
    const requestId = ++unreadRequest;
    const request = devCall({ action: 'unread' }, fetchFn)
      .then((data) => {
        const unread = !!(data && data.unread);
        if (requestId === unreadRequest) publishUnread(unread);
        return unread;
      })
      .catch(() => null)
      .finally(() => { if (requestId === unreadRequest) unreadRefresh = null; });
    unreadRefresh = request;
    return request;
  }
  function scheduleUnreadCheck() {
    if (unreadTimer) clearTimeout(unreadTimer);
    unreadTimer = setTimeout(() => { unreadTimer = null; refreshUnread(); }, 900);
  }
  if (root.MedzoStudySync && root.MedzoStudySync.isDev && root.MedzoStudySync.isDev()) scheduleUnreadCheck();
  if (root.addEventListener) root.addEventListener('medzo-admin-access', () => {
    if (root.MedzoStudySync && root.MedzoStudySync.isDev && root.MedzoStudySync.isDev()) scheduleUnreadCheck();
    else publishUnread(false);
  });
  if (root.document && root.document.addEventListener) {
    root.document.addEventListener('visibilitychange', () => {
      if (!root.document.hidden) scheduleUnreadCheck();
    });
  }
  if (root.document && root.addEventListener && typeof root.setInterval === 'function') {
    root.setInterval(() => {
      if (!root.document.hidden) refreshUnread();
    }, 120000);
  }

  if (root.document && root.addEventListener) {
    root.document.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('[data-feedback]');
      if (!btn) return;
      e.preventDefault();
      const kind = btn.getAttribute('data-feedback');
      open({ kind: kind === 'general' ? 'bug' : kind, question: findQuestion(btn.getAttribute('data-qid')) });
    });
    root.addEventListener('online', () => { flushOutbox(); });
    if (outbox().length) setTimeout(() => { if (root.navigator && root.navigator.onLine !== false) flushOutbox(); }, 3000);
  }

  const api = { open, send, buildContext, flushOutbox, outbox, mountInbox, refreshUnread, ENDPOINT, OUTBOX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MedzoFeedback = api;
})(typeof window !== 'undefined' ? window : globalThis);
