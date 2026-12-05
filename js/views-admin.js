/* Админ-панель (#/admin): отдельный раздел главного меню, виден только
   администраторам. Права проверяет сервер (MEDZO_DEV_IDS); здесь мы только
   прячем интерфейс.

   Разделы регистрируются через AT.admin.register({...}), поэтому новый
   инструмент добавляется одним вызовом, без правок оболочки:
     AT.admin.register({
       id: 'reports', label: 'Отчёты', icon: 'stats', order: 50,
       description: 'Одна строка для обзора и шапки раздела',
       wide: false,                    // true — раздел занимает всю ширину экрана
       render(host, params, ctx) {     // ctx: { esc, icon, sync, toast }
         host.innerHTML = '…';
         return () => {};              // необязательная уборка при уходе
       }
     });
   Ссылки на раздел сами появляются в боковом меню, вкладках и на обзоре. */
(function () {
  'use strict';
  const AT = window.AT;
  if (!AT) return;
  const esc = AT.utils.esc;
  const icon = (name) => (AT.ui && AT.ui.icon ? AT.ui.icon(name) : '');
  const sync = () => window.MedzoStudySync;
  const fmt = (n) => (Number.isFinite(Number(n)) && n !== null && n !== undefined ? Number(n).toLocaleString('ru-RU') : '—');
  const sections = [];

  AT.admin = {
    register(def) {
      if (!def || !def.id || typeof def.render !== 'function') throw new Error('admin section: нужны id и render');
      const at = sections.findIndex((s) => s.id === def.id);
      const entry = Object.assign({ icon: 'info', order: 100, description: '', wide: false }, def);
      if (at >= 0) sections[at] = entry; else sections.push(entry);
      sections.sort((a, b) => a.order - b.order);
      return entry;
    },
    get: (id) => sections.find((s) => s.id === id) || null,
    list: () => sections.slice(),
    href: (id) => '#/admin' + (id && id !== 'overview' ? '?section=' + encodeURIComponent(id) : ''),
    /** Пункты нижней панели на телефоне: первые четыре раздела. */
    navItems: () => sections.slice(0, 4).map((s) => ({ key: s.id, label: s.short || s.label, icon: s.icon, href: AT.admin.href(s.id) })),
    isAdmin: () => { try { return !!(sync() && sync().isDev()); } catch (_) { return false; } }
  };

  /* -------------------------------------------------------------- разделы */

  AT.admin.register({
    id: 'overview', label: 'Обзор', icon: 'home', order: 10,
    description: 'Актив платформы и быстрый переход к инструментам.',
    render(host, params, ctx) {
      const tools = sections.filter((s) => s.id !== 'overview');
      host.innerHTML =
        '<section class="admin-card"><div class="admin-card__head"><h2>Актив платформы</h2><button type="button" class="btn btn--ghost btn--sm" data-admin-refresh>' + icon('refresh') + ' Обновить</button></div>' +
        '<div class="admin-stats" data-admin-stats><p class="muted">Загрузка…</p></div><p class="muted small" data-admin-stats-meta></p></section>' +
        '<section class="admin-card"><h2>Инструменты</h2><div class="admin-tools">' + tools.map((s) =>
          '<a class="admin-tool" href="' + AT.admin.href(s.id) + '"><span class="admin-tool__icon">' + icon(s.icon) + '</span><span><strong>' + esc(s.label) + '</strong><small>' + esc(s.description) + '</small></span>' + icon('chevronRight') + '</a>').join('') +
        '</div></section>';
      const box = host.querySelector('[data-admin-stats]'), meta = host.querySelector('[data-admin-stats-meta]');
      const draw = () => {
        const s = ctx.sync; if (!s || !box.isConnected) return;
        const o = s.getDevOverview && s.getDevOverview();
        if (s.isDevLoading && !o) { box.innerHTML = '<p class="muted">Загружаем…</p>'; return; }
        if (!o) { box.innerHTML = '<p class="muted">' + esc((s.getDevStatus && s.getDevStatus()) || 'Нет данных. Нажмите «Обновить».') + '</p>'; return; }
        const rows = [['Аккаунтов с облаком', o.total_users], ['Активны за 24 часа', o.active_24h], ['Активны за 7 дней', o.active_7d], ['Активны за 30 дней', o.active_30d], ['В рейтинге', o.leaderboard_total], ['С фото', o.photos_total]];
        box.innerHTML = rows.map(([label, value]) => '<div class="admin-stat"><strong>' + fmt(value) + '</strong><span>' + esc(label) + '</span></div>').join('');
        meta.textContent = (s.getDevStatus && s.getDevStatus()) || 'Обновлено: ' + new Date().toLocaleString('ru-RU');
      };
      if (ctx.sync && ctx.sync.onChange) ctx.sync.onChange(draw);
      host.querySelector('[data-admin-refresh]').addEventListener('click', () => ctx.sync && ctx.sync.loadDevStats && ctx.sync.loadDevStats(true));
      draw();
      if (ctx.sync && ctx.sync.loadDevStats) ctx.sync.loadDevStats();
    }
  });

  const validPhoto = (p) => typeof p === 'string' && p.length <= 90000 && /^[A-Za-z0-9+/]*={0,2}$/.test(p);
  AT.admin.register({
    id: 'users', label: 'Пользователи', icon: 'profile', order: 20,
    description: 'Все аккаунты по очкам и публичный рейтинг. Фото — только с согласия.',
    render(host, params, ctx) {
      let tab = params.tab === 'optin' ? 'optin' : 'all';
      host.innerHTML =
        '<section class="admin-card">' +
          '<div class="admin-toolbar">' +
            '<div class="segmented" role="group" aria-label="Список">' + [['all', 'Все аккаунты'], ['optin', 'Рейтинг (топ-100)']].map(([id, label]) => '<button type="button" class="segmented__btn' + (id === tab ? ' is-active' : '') + '" data-admin-tab="' + id + '" aria-pressed="' + (id === tab) + '">' + label + '</button>').join('') + '</div>' +
            '<label class="admin-search">' + icon('search') + '<input type="search" data-admin-search placeholder="Имя или id" aria-label="Поиск пользователя"></label>' +
            '<label class="admin-check"><input type="checkbox" data-admin-only> Только в рейтинге</label>' +
            '<button type="button" class="btn btn--ghost btn--sm" data-admin-refresh>' + icon('refresh') + ' Обновить</button>' +
          '</div>' +
          '<p class="muted small" data-admin-count></p>' +
          '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>#</th><th>Пользователь</th><th class="num">Очки</th><th>Обновлено</th></tr></thead><tbody data-admin-rows></tbody></table></div>' +
          '<p class="muted small" data-admin-status role="status"></p>' +
        '</section>';
      const rowsBox = host.querySelector('[data-admin-rows]'), search = host.querySelector('[data-admin-search]'), only = host.querySelector('[data-admin-only]');
      const draw = () => {
        const s = ctx.sync; if (!s || !rowsBox.isConnected) return;
        const source = tab === 'optin' ? (s.getDevLeaders ? s.getDevLeaders() : []) : (s.getDevAllRatings ? s.getDevAllRatings() : []);
        const q = search.value.trim().toLowerCase();
        const rows = source.filter((r) => (!q || String(r.display_name || '').toLowerCase().includes(q) || String(r.account_ref || '').toLowerCase().includes(q)) && (!only.checked || r.in_leaderboard));
        only.parentElement.hidden = tab === 'optin';
        host.querySelector('[data-admin-count]').textContent = s.isDevLoading && !source.length ? 'Загружаем…' : 'Показано: ' + Math.min(rows.length, 500) + ' из ' + source.length;
        rowsBox.innerHTML = rows.length ? rows.slice(0, 500).map((r, i) => {
          const name = r.display_name || r.account_ref || 'Участник';
          const badge = r.in_leaderboard === true ? '<span class="badge badge--ok">в рейтинге</span>' : r.in_leaderboard === false ? '<span class="badge badge--muted">не в рейтинге</span>' : '';
          return '<tr><td>' + (i + 1) + '</td><td><span class="admin-user">' + (validPhoto(r.photo) ? '<img alt="" src="data:image/jpeg;base64,' + r.photo + '">' : '<span class="admin-user__ph" aria-hidden="true">' + esc(String(name).slice(0, 1).toUpperCase()) + '</span>') + '<span>' + esc(name) + ' ' + badge + '</span></span></td><td class="num">' + fmt(Number(r.score)) + '</td><td>' + (r.updated_at ? esc(new Date(r.updated_at).toLocaleString('ru-RU')) : '—') + '</td></tr>';
        }).join('') : '<tr><td colspan="4" class="muted">' + (s.isDevLoading ? 'Загружаем…' : 'Никого не найдено') + '</td></tr>';
        host.querySelector('[data-admin-status]').textContent = (s.getDevStatus && s.getDevStatus()) || '';
      };
      host.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-admin-tab]');
        if (b) { tab = b.dataset.adminTab; host.querySelectorAll('[data-admin-tab]').forEach((x) => { const on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on)); }); draw(); }
        if (ev.target.closest('[data-admin-refresh]') && ctx.sync && ctx.sync.loadDevStats) ctx.sync.loadDevStats(true);
      });
      search.addEventListener('input', draw); only.addEventListener('change', draw);
      if (ctx.sync && ctx.sync.onChange) ctx.sync.onChange(draw);
      draw();
      if (ctx.sync && ctx.sync.loadDevStats) ctx.sync.loadDevStats();
    }
  });

  AT.admin.register({
    id: 'feedback', label: 'Обратная связь', short: 'Сообщения', icon: 'flag', order: 30,
    description: 'Сообщения «Сообщить об ошибке»: новые, исправленные, отклонённые.',
    render(host) {
      host.innerHTML = '<section class="admin-card"><p class="muted small">Новые сообщения также приходят администратору в Telegram. Telegram ID отправителей не показываются.</p><div data-feedback-inbox></div></section>';
      if (window.MedzoFeedback) window.MedzoFeedback.mountInbox(host.querySelector('[data-feedback-inbox]'));
      else host.querySelector('[data-feedback-inbox]').textContent = 'Модуль обратной связи не загружен.';
    }
  });

  AT.admin.register({
    id: 'structures', label: 'Редактор структур', short: 'Структуры', icon: 'structures', order: 40, wide: true,
    description: 'Метки и варианты ответов на снимках гистологии. Черновики сохраняются автоматически.',
    render(host, params) {
      host.innerHTML = '<div class="admin-card"><p class="muted">Загружаем препараты…</p></div>';
      let cleanup = null, alive = true;
      Promise.all([AT.loadHistology ? AT.loadHistology() : Promise.resolve(), AT.loadAdminStructures ? AT.loadAdminStructures() : Promise.resolve()]).then(() => {
        // Свежие правки с сервера (другой администратор мог опубликовать их только что).
        const O = window.HistologyOverrides, H = window.HistologyPrototype;
        if (!O || !O.sync || !H || !H.applyOverrides) return;
        return Promise.race([O.sync(), new Promise((resolve) => setTimeout(resolve, 4000, null))])
          .then((map) => { if (map) H.applyOverrides(map); }, () => {});
      }).then(() => {
        if (!alive || !host.isConnected) return;
        if (!window.MedzoAdminStructures) throw new Error('editor');
        cleanup = window.MedzoAdminStructures.mount(host, { group: params.group, point: params.point });
      }).catch((err) => {
        console.error(err);
        if (!alive || !host.isConnected) return;
        host.innerHTML = '<div class="admin-card"><p>Не удалось загрузить редактор. Проверьте интернет.</p><button type="button" class="btn btn--primary" data-admin-retry>Повторить</button></div>';
        host.querySelector('[data-admin-retry]').addEventListener('click', () => AT.rerender());
      });
      return () => { alive = false; if (cleanup) cleanup(); };
    }
  });

  /* -------------------------------------------------------------- оболочка */

  function sidebarNav(active) {
    const nav = document.getElementById('adminSidebarNav');
    if (!nav) return;
    nav.innerHTML = sections.map((s) => '<a href="' + AT.admin.href(s.id) + '" data-admin-sidebar="' + esc(s.id) + '" aria-label="' + esc(s.label) + '" title="' + esc(s.label) + '"' + (s.id === active ? ' class="is-active" aria-current="page"' : '') + '>' + icon(s.icon) + '<span class="course-nav-label">' + esc(s.label) + '</span></a>').join('');
  }
  AT.admin.syncSidebar = sidebarNav;

  AT.views.admin = function (params) {
    if (!AT.admin.isAdmin()) {
      const nav = document.getElementById('adminSidebarNav');
      if (nav) nav.innerHTML = '';
      return {
        title: 'Админ-панель',
        html: '<div class="view view--narrow admin-view">' + (AT.ui.emptyState ? AT.ui.emptyState('info', 'Только для администраторов',
          'Войдите в аккаунт с правами администратора. Если доступ только что выдан, выйдите и войдите снова.',
          '<a class="btn btn--primary" href="#/profile">Профиль и вход</a><a class="btn btn--ghost" href="#/">На главную</a>') : '<p>Только для администраторов.</p>') + '</div>'
      };
    }
    const section = AT.admin.get(params.section) || sections[0];
    const tabs = '<nav class="admin-tabs" aria-label="Разделы админ-панели">' + sections.map((s) =>
      '<a href="' + AT.admin.href(s.id) + '"' + (s.id === section.id ? ' class="is-active" aria-current="page"' : '') + '>' + icon(s.icon) + '<span>' + esc(s.short || s.label) + '</span></a>').join('') + '</nav>';
    const html = '<div class="view admin-view' + (section.wide ? ' admin-view--wide' : '') + '" data-admin-section="' + esc(section.id) + '" data-zoom-skip>' +
      '<header class="admin-head"><span class="admin-kicker">Админ-панель</span><h1>' + esc(section.label) + '</h1>' + (section.description ? '<p>' + esc(section.description) + '</p>' : '') + '</header>' +
      tabs + '<div class="admin-body" data-admin-body></div></div>';
    return {
      title: section.label + ' · Админ-панель',
      html,
      mount(root) {
        sidebarNav(section.id);
        const body = root.querySelector('[data-admin-body]');
        let cleanup = null;
        try {
          cleanup = section.render(body, params, { esc, icon, sync: sync(), toast: (m, k) => AT.ui.toast(m, k) });
        } catch (err) {
          console.error(err);
          body.innerHTML = '<div class="admin-card"><p>Раздел не открылся: ' + esc(err.message || err) + '</p></div>';
        }
        const active = root.querySelector('.admin-tabs .is-active');
        if (active && active.scrollIntoView && active.parentElement.scrollWidth > active.parentElement.clientWidth) active.parentElement.scrollLeft = Math.max(0, active.offsetLeft - 8);
        if (typeof cleanup === 'function' && AT.onCleanup) AT.onCleanup(cleanup);
      }
    };
  };
})();
