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

  /* ---- даты в «Пользователях»: всё в местном часовом поясе администратора ---- */
  const DAY_MS = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const stamp = (v) => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };
  const seenAt = (r) => stamp(r && r.updated_at);
  /** Регистрация — первое сохранение прогресса аккаунтом (created_at в medzo_study_sync). */
  const joinedAt = (r) => stamp(r && r.created_at);
  const BASES = [['seen', 'Последняя активность'], ['joined', 'Регистрация']];
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  /** «Сегодня», «Вчера» или «3 декабря» (+ год, если не текущий). */
  function dayLabel(t, now) {
    const diff = Math.round((dayStart(now) - dayStart(t)) / DAY_MS);
    if (diff === 0) return 'Сегодня';
    if (diff === 1) return 'Вчера';
    const d = new Date(t), y = new Date(now).getFullYear();
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== y ? ' ' + d.getFullYear() : '');
  }
  /** «Сегодня, 5 декабря · пт», «Вчера, 4 декабря · чт», «3 декабря · ср». */
  function fullDay(t, now) {
    const d = new Date(t), label = dayLabel(t, now);
    return (label === 'Сегодня' || label === 'Вчера' ? label + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] : label) + ' · ' + WEEKDAYS[d.getDay()];
  }
  const timeOf = (t) => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  function ago(t, now) {
    const m = Math.max(0, Math.round((now - t) / 60000));
    if (m < 1) return 'только что';
    if (m < 60) return m + ' мин назад';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' ч назад';
    const d = Math.round((dayStart(now) - dayStart(t)) / DAY_MS), m10 = d % 10, m100 = d % 100;
    return d + ' ' + (m10 === 1 && m100 !== 11 ? 'день' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'дня' : 'дней') + ' назад';
  }
  const PERIODS = [['all', 'Всё время'], ['today', 'Сегодня'], ['yesterday', 'Вчера'], ['7', '7 дней'], ['30', '30 дней']];
  /** Попадает ли момент t в выбранный период: all | today | yesterday | 7 | 30 | day:YYYY-MM-DD. */
  function inPeriod(t, period, now) {
    if (period === 'all') return true;
    if (t === null) return false;
    const today = dayStart(now);
    if (period === 'today') return t >= today;
    if (period === 'yesterday') return t >= today - DAY_MS && t < today;
    if (period === '7' || period === '30') return t >= today - (Number(period) - 1) * DAY_MS;
    if (period.startsWith('day:')) return dayKey(t) === period.slice(4);
    return true;
  }
  const VIEW_KEY = 'medzo-admin-users-view-v1';
  function loadView() {
    try {
      const v = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null') || {};
      return { sort: ['recent', 'oldest', 'score'].includes(v.sort) ? v.sort : 'recent', period: typeof v.period === 'string' && (PERIODS.some(([id]) => id === v.period) || /^day:\d{4}-\d{2}-\d{2}$/.test(v.period)) ? v.period : 'all', basis: v.basis === 'joined' ? 'joined' : 'seen' };
    } catch (_) { return { sort: 'recent', period: 'all', basis: 'seen' }; }
  }

  AT.admin.register({
    id: 'users', label: 'Пользователи', icon: 'profile', order: 20,
    description: 'Все аккаунты: кто и когда занимался, очки и публичный рейтинг. Фото — только с согласия.',
    render(host, params, ctx) {
      let tab = params.tab === 'optin' ? 'optin' : 'all';
      const view = loadView();
      const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (_) { /* не критично */ } };
      host.innerHTML =
        '<section class="admin-card admin-chart" data-admin-chart>' +
          '<div class="admin-card__head"><h2>Активность по дням</h2><span class="muted small" data-admin-chart-sum></span></div>' +
          '<div class="admin-chart__bars" data-admin-chart-bars role="img" aria-label="Активность по дням за 30 дней"></div>' +
          '<p class="muted small admin-dates__note" data-admin-chart-note></p>' +
        '</section>' +
        '<section class="admin-card">' +
          '<div class="admin-toolbar">' +
            '<div class="segmented" role="group" aria-label="Список">' + [['all', 'Все аккаунты'], ['optin', 'Рейтинг (топ-100)']].map(([id, label]) => '<button type="button" class="segmented__btn' + (id === tab ? ' is-active' : '') + '" data-admin-tab="' + id + '" aria-pressed="' + (id === tab) + '">' + label + '</button>').join('') + '</div>' +
            '<label class="admin-search">' + icon('search') + '<input type="search" data-admin-search placeholder="Имя или id" aria-label="Поиск пользователя"></label>' +
            '<label class="admin-check"><input type="checkbox" data-admin-only> Только в рейтинге</label>' +
            '<button type="button" class="btn btn--ghost btn--sm" data-admin-refresh>' + icon('refresh') + ' Обновить</button>' +
          '</div>' +
          '<div class="admin-dates" data-admin-dates>' +
            '<div class="admin-dates__row">' +
              '<label class="admin-field">Дата <select data-admin-basis aria-label="По какой дате фильтровать и сортировать">' + BASES.map(([id, label]) => '<option value="' + id + '">' + label + '</option>').join('') + '</select></label>' +
              '<div class="segmented admin-periods" role="group" aria-label="Период">' + PERIODS.map(([id, label]) => '<button type="button" class="segmented__btn" data-admin-period="' + id + '">' + label + '</button>').join('') + '</div>' +
              '<label class="admin-field">День <input type="date" data-admin-day aria-label="Активность в конкретный день"></label>' +
              '<label class="admin-field">Сортировка <select data-admin-sort aria-label="Сортировка"><option value="recent">Сначала недавние</option><option value="oldest">Сначала давние</option><option value="score">По очкам</option></select></label>' +
            '</div>' +
            '<p class="muted small admin-dates__note" data-admin-note></p>' +
          '</div>' +
          '<p class="muted small" data-admin-count></p>' +
          '<div class="admin-table-wrap"><table class="admin-table admin-table--users"><thead><tr><th>#</th><th>Пользователь</th><th class="num" data-admin-th="score">Очки</th><th data-admin-th="seen">Последняя активность</th></tr></thead><tbody data-admin-rows></tbody></table></div>' +
          '<p class="muted small" data-admin-status role="status"></p>' +
        '</section>';
      const rowsBox = host.querySelector('[data-admin-rows]'), search = host.querySelector('[data-admin-search]'), only = host.querySelector('[data-admin-only]');
      const sortSel = host.querySelector('[data-admin-sort]'), dayInput = host.querySelector('[data-admin-day]'), chartBars = host.querySelector('[data-admin-chart-bars]');
      const basisSel = host.querySelector('[data-admin-basis]');
      const dateOf = (r) => (view.basis === 'joined' ? joinedAt(r) : seenAt(r));
      // График — настоящий ряд с сервера (medzo_activity_days): сколько аккаунтов
      // сохраняли прогресс в каждый из 30 дней. «Последняя активность» —
      // только последний день человека, поэтому она осталась лишь в списке.
      const drawChart = (s, now) => {
        const series = s.getDevActivity ? s.getDevActivity() : null;
        const sum = host.querySelector('[data-admin-chart-sum]'), note = host.querySelector('[data-admin-chart-note]');
        const days = Array.isArray(series) ? series.filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.day)) : [];
        if (!days.length) {
          chartBars.innerHTML = '';
          chartBars.hidden = true;
          sum.textContent = '';
          note.innerHTML = icon('clock') + ' ' + (s.isDevLoading ? 'Загружаем…' : 'График появится после обновления сервера: миграция medzo_activity_days и новая версия функции.');
          return;
        }
        const count = (d) => Math.max(0, Number(d.active) || 0);
        const at = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
        const max = Math.max(1, ...days.map(count));
        const peak = days.reduce((best, d) => (count(d) > count(best) ? d : best), days[0]);
        const avg = String(Math.round(days.reduce((n, d) => n + count(d), 0) / days.length * 10) / 10).replace('.', ',');
        chartBars.hidden = false;
        chartBars.style.setProperty('--days', days.length);
        chartBars.innerHTML = days.map((d, i) => {
          const n = count(d), t = at(d.day), date = new Date(t);
          // Дата подписана у каждого седьмого дня, считая от последнего, — иначе тесно.
          const label = (days.length - 1 - i) % 7 === 0 ? date.getDate() + '.' + pad(date.getMonth() + 1) : '';
          return '<span class="admin-chart__day' + (n ? '' : ' is-empty') + '" data-admin-chart-day="' + esc(d.day) + '" title="' + esc(fullDay(t, now) + ': ' + n + ' чел.') + '">' +
            '<span class="admin-chart__n">' + (n || '') + '</span>' +
            '<span class="admin-chart__bar" style="height:' + (n ? Math.max(6, Math.round(n / max * 100)) : 2) + '%"></span>' +
            '<span class="admin-chart__label">' + label + '</span></span>';
        }).join('');
        sum.textContent = 'в среднем ' + avg + ' в день · максимум ' + count(peak);
        chartBars.setAttribute('aria-label', 'Активность по дням за ' + days.length + ' дн.: в среднем ' + avg + ' чел. в день, максимум ' + count(peak) + ' — ' + fullDay(at(peak.day), now) + '.');
        note.innerHTML = icon('clock') + ' Сколько человек хотя бы раз сохранили прогресс в облако за день (по московскому времени). История собирается с обновления сервера, более ранние дни пустые.';
      };
      const draw = () => {
        const s = ctx.sync; if (!s || !rowsBox.isConnected) return;
        const now = Date.now(), dated = tab === 'all';
        const source = tab === 'optin' ? (s.getDevLeaders ? s.getDevLeaders() : []) : (s.getDevAllRatings ? s.getDevAllRatings() : []);
        const q = search.value.trim().toLowerCase();
        let rows = source.filter((r) => (!q || String(r.display_name || '').toLowerCase().includes(q) || String(r.account_ref || '').toLowerCase().includes(q)) && (!only.checked || r.in_leaderboard) && (!dated || inPeriod(dateOf(r), view.period, now)));
        if (dated && view.sort === 'score') rows = rows.slice().sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
        else if (dated) {
          // Без даты — в конце при любом направлении; при равных датах — по очкам.
          const dir = view.sort === 'recent' ? -1 : 1;
          rows = rows.slice().sort((a, b) => { const x = dateOf(a), y = dateOf(b); if (x === null || y === null) return (x === null) - (y === null); return (x - y) * dir || Number(b.score) - Number(a.score); });
        }
        only.parentElement.hidden = !dated;
        host.querySelector('[data-admin-dates]').hidden = !dated;
        host.querySelector('[data-admin-th="seen"]').hidden = !dated;
        host.querySelectorAll('[data-admin-period]').forEach((b) => { const on = b.dataset.adminPeriod === view.period; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
        sortSel.value = view.sort;
        basisSel.value = view.basis;
        const joinedKnown = source.some((r) => joinedAt(r) !== null);
        host.querySelector('[data-admin-th="seen"]').textContent = view.basis === 'joined' ? 'Регистрация' : 'Последняя активность';
        host.querySelector('[data-admin-note]').innerHTML = icon('clock') + ' ' + (view.basis === 'joined'
          ? (joinedKnown || !source.length ? 'Регистрация — первое сохранение прогресса в облако после входа. Для аккаунтов, созданных до 6 декабря 2026, — самая ранняя известная отметка (точная — для входа по логину).' : 'Дата регистрации появится после обновления сервера (миграция created_at).')
          : 'Последняя активность — последнее сохранение прогресса в облако, то есть когда человек последний раз занимался с входом в аккаунт.');
        dayInput.value = view.period.startsWith('day:') ? view.period.slice(4) : '';
        dayInput.max = dayKey(now);
        host.querySelector('[data-admin-th="seen"]').setAttribute('aria-sort', dated && view.sort !== 'score' ? (view.sort === 'recent' ? 'descending' : 'ascending') : 'none');
        host.querySelector('[data-admin-th="score"]').setAttribute('aria-sort', !dated || view.sort === 'score' ? 'descending' : 'none');
        drawChart(s, now);
        const periodText = !dated || view.period === 'all' ? '' : ' · ' + (view.period.startsWith('day:') ? dayLabel(Date.parse(view.period.slice(4) + 'T12:00:00'), now).toLowerCase() : PERIODS.find(([id]) => id === view.period)[1].toLowerCase());
        host.querySelector('[data-admin-count]').textContent = s.isDevLoading && !source.length ? 'Загружаем…' : 'Показано: ' + Math.min(rows.length, 500) + ' из ' + source.length + periodText;
        const cols = dated ? 4 : 3;
        const grouped = dated && view.sort !== 'score';
        let lastDay = null, html = '';
        rows.slice(0, 500).forEach((r, i) => {
          const name = r.display_name || r.account_ref || 'Участник', t = dated ? dateOf(r) : null;
          const joined = joinedAt(r), joinedNote = dated && view.basis === 'seen' && joined !== null ? ' · рег. ' + esc(dayLabel(joined, now).toLowerCase()) : '';
          if (grouped) {
            const key = t === null ? 'none' : dayKey(t);
            if (key !== lastDay) {
              lastDay = key;
              const n = rows.filter((x) => { const y = dateOf(x); return (y === null ? 'none' : dayKey(y)) === key; }).length;
              html += '<tr class="admin-day" data-admin-day-group="' + key + '"><th colspan="' + cols + '" scope="colgroup">' + (t === null ? 'Без даты' : esc(fullDay(t, now))) + '<span class="admin-day__n">' + n + '</span></th></tr>';
            }
          }
          const when = t === null ? '—' : (grouped ? timeOf(t) : esc(dayLabel(t, now).toLowerCase() + ', ' + timeOf(t)));
          const whenFull = t === null ? '' : esc(new Date(t).toLocaleString('ru-RU'));
          const badge = r.in_leaderboard === true ? '<span class="badge badge--ok">в рейтинге</span>' : r.in_leaderboard === false ? '<span class="badge badge--muted">не в рейтинге</span>' : '';
          html += '<tr><td>' + (i + 1) + '</td><td><span class="admin-user">' + (validPhoto(r.photo) ? '<img alt="" src="data:image/jpeg;base64,' + r.photo + '">' : '<span class="admin-user__ph" aria-hidden="true">' + esc(String(name).slice(0, 1).toUpperCase()) + '</span>') + '<span>' + esc(name) + ' ' + badge +
            (dated ? '<small class="admin-user__seen">' + (t === null ? 'нет даты' : esc(dayLabel(t, now).toLowerCase() + ', ' + timeOf(t))) + joinedNote + '</small>' : '') + '</span></span></td><td class="num">' + fmt(Number(r.score)) + '</td>' +
            (dated ? '<td class="admin-seen"' + (whenFull ? ' title="' + whenFull + '"' : '') + '>' + (t === null ? '—' : '<time datetime="' + esc(new Date(t).toISOString()) + '">' + when + '</time><small>' + esc(ago(t, now)) + joinedNote + '</small>') + '</td>' : '') + '</tr>';
        });
        rowsBox.innerHTML = html || '<tr><td colspan="' + cols + '" class="muted">' + (s.isDevLoading ? 'Загружаем…' : dated && view.period !== 'all' && !q ? (view.basis === 'joined' ? 'В этот период никто не зарегистрировался' : 'В этот период никто не занимался') : 'Никого не найдено') + '</td></tr>';
        host.querySelector('[data-admin-status]').textContent = (s.getDevStatus && s.getDevStatus()) || '';
      };
      const setPeriod = (period) => { view.period = period; saveView(); draw(); };
      host.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-admin-tab]');
        if (b) { tab = b.dataset.adminTab; host.querySelectorAll('[data-admin-tab]').forEach((x) => { const on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on)); }); draw(); }
        const p = ev.target.closest('[data-admin-period]');
        if (p) setPeriod(p.dataset.adminPeriod);
        if (ev.target.closest('[data-admin-refresh]') && ctx.sync && ctx.sync.loadDevStats) ctx.sync.loadDevStats(true);
      });
      sortSel.addEventListener('change', () => { view.sort = sortSel.value; saveView(); draw(); });
      basisSel.addEventListener('change', () => { view.basis = basisSel.value === 'joined' ? 'joined' : 'seen'; saveView(); draw(); });
      dayInput.addEventListener('change', () => setPeriod(/^\d{4}-\d{2}-\d{2}$/.test(dayInput.value) ? 'day:' + dayInput.value : 'all'));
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
