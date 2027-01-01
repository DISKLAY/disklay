/* ============================================================================
   views-study.js — главная, настройка, прохождение, итоги
   ========================================================================== */
(function () {
  'use strict';

  const AT = window.AT;
  const { utils, dataset, keyApi, analytics } = AT;
  const { icon, progressBar, ring, emptyState, toast, confirmDialog, keyWarningBadge } = AT.ui;
  const esc = utils.esc;
  // Подсказки клавиатуры не нужны на сенсорных экранах.
  const coarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const views = (AT.views = AT.views || {});

  /* -------------------------------------------------------- setup-состояние */

  const setup = (AT.setup = AT.setup || {
    // favoritesOnly — фильтр «Только избранные»: до перезагрузки страницы,
    // ссылки с параметрами тренировки задают его явно (см. js/app.js).
    train: { topics: ['all'], scope: 'smart', limit: 20, favoritesOnly: false },
  });

  function examFormatText() {
    const plan = AT.examPlan;
    return plan.total + ' ' + utils.plural(plan.total, 'вопрос', 'вопроса', 'вопросов') +
      ' за ' + plan.minutes + ' ' + utils.plural(plan.minutes, 'минуту', 'минуты', 'минут');
  }

  function topicTitle(id) {
    return id === 'all' ? 'Все темы' : dataset.topic(id).title;
  }

  function sessionLabel(topicIds) {
    if (!topicIds || !topicIds.length || topicIds.indexOf('all') !== -1) return 'Все темы';
    if (topicIds.length === 1) return topicTitle(topicIds[0]);
    return topicTitle(topicIds[0]) + ' +' + (topicIds.length - 1);
  }

  let topicsOpen = false;
  function topicChips(selected, action) {
    const isAll = selected.indexOf('all') !== -1;
    let html = '<details class="topic-picker" data-topic-picker'+(topicsOpen?' open':'')+'><summary><strong>'+esc(sessionLabel(selected))+'</strong><span class="topic-picker__action">Изменить</span></summary><div class="chips">';
    html += '<button type="button" class="chip' + (isAll ? ' is-active' : '') + '" data-action="' + action + '" aria-pressed="' + isAll + '" data-topic="all">Все темы</button>';
    dataset.topics.forEach((t) => {
      const active = !isAll && selected.indexOf(t.id) !== -1;
      html += '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-action="' + action +
        '" aria-pressed="' + active + '" data-topic="' + t.id + '">' + esc(t.title) + '</button>';
    });
    html += '</div></details>';
    return html;
  }

  function toggleTopic(list, id) {
    if (id === 'all') return ['all'];
    let out = list.filter((x) => x !== 'all');
    if (out.indexOf(id) === -1) out.push(id);
    else out = out.filter((x) => x !== id);
    if (!out.length) out = ['all'];
    return out;
  }

  function scopeCards(selected) {
    const items = [
      { id: 'due', title: 'На сегодня', text: 'Интервальное повторение: то, что пора вспомнить', icon: 'clock' },
      { id: 'smart', title: 'Умная очередь', text: 'Ошибки, затем «пора повторить» и новые', icon: 'sparkles' },
      { id: 'unseen', title: 'Новые', text: 'Те, что вы ещё не открывали', icon: 'book' },
      { id: 'all', title: 'Все подряд', text: 'Перемешать весь выбранный банк', icon: 'refresh' },
    ];
    return '<div class="choice-grid">' + items.map((it) =>
      '<button type="button" class="choice' + (selected === it.id ? ' is-active' : '') +
      '" data-action="set-scope" data-scope="' + it.id + '">' +
      '<span class="choice__icon">' + icon(it.icon) + '</span>' +
      '<span class="choice__title">' + esc(it.title) + '</span>' +
      '<span class="choice__text">' + esc(it.text) + '</span></button>'
    ).join('') + '</div>';
  }

  // Режим заучивания: выбор хранится только на этом устройстве.
  const MEMORIZE_KEY = 'medzo-train-memorize-v1';
  function memorizeOn() {
    try { return localStorage.getItem(MEMORIZE_KEY) === '1'; } catch (e) { return false; }
  }
  function setMemorize(on) {
    try { if (on) localStorage.setItem(MEMORIZE_KEY, '1'); else localStorage.removeItem(MEMORIZE_KEY); } catch (e) { /* без хранилища — до перезагрузки */ }
  }
  // Пояснение скрыто и открывается только знаком «i».
  function memorizeToggle() {
    if (!window.MedzoMemorize) return '';
    return '<div class="memorize-toggle">' +
      '<label class="switch"><input type="checkbox" data-memorize' + (memorizeOn() ? ' checked' : '') + '>' +
      '<span class="switch__track"><span class="switch__thumb"></span></span><span class="switch__label">Режим заучивания</span></label>' +
      '<button type="button" class="memorize-toggle__info" data-action="memorize-info" aria-expanded="false" aria-controls="memorizeNote" aria-label="Что такое режим заучивания" title="Что такое режим заучивания">' + icon('info') + '</button>' +
      '<p class="memorize-toggle__note" id="memorizeNote" hidden>В работе ' + window.MedzoMemorize.SIZE + ' вопросов. Ошибочные возвращаются через пару карточек, выученные заменяются новыми из выбранных. ' +
      'Статистика и валюта за ответы — только за первый ответ на вопрос.</p></div>';
  }

  function limitPicker(selected, values) {
    return '<div class="chips chips--sm">' + values.map((v) =>
      '<button type="button" class="chip' + (selected === v ? ' is-active' : '') +
      '" data-action="set-limit" data-limit="' + v + '">' + (v === 0 ? 'Все' : v) + '</button>'
    ).join('') + '</div>';
  }

  // «Ещё порция» повторения действует, пока выбран фильтр «На сегодня».
  const reviewExtra = (scope) => scope === 'due' && !!setup.train.extra;
  function availableCount(topicIds, scope, favoritesOnly) {
    return AT.pickQuestions({ topicIds, scope, limit: 0, extra: reviewExtra(scope), favoritesOnly: !!favoritesOnly }).length;
  }

  /* «Только избранные» — не отдельный режим, а фильтр поверх любого из них:
     «На сегодня» среди избранных, «Умная очередь» среди избранных и т. д. */
  const SCOPE_TITLES = { due: 'На сегодня', smart: 'Умная очередь', unseen: 'Новые', all: 'Все подряд' };
  function favoritesToggle(s, favorites) {
    return '<div class="favorites-filter">' +
      '<label class="switch"><input type="checkbox" data-favorites-only' + (s.favoritesOnly ? ' checked' : '') + '>' +
      '<span class="switch__track"><span class="switch__thumb"></span></span><span class="switch__label">Только избранные</span></label>' +
      '<span class="favorites-filter__hint">' + (favorites ? favorites + ' ' + utils.plural(favorites, 'избранный', 'избранных', 'избранных') + ' в выбранных темах' : 'В выбранных темах нет избранных') + ' · работает с любым режимом</span></div>';
  }
  function emptyFilterText(s, favorites) {
    if (s.favoritesOnly && !favorites) return 'В выбранных темах нет избранных вопросов. Отметьте вопрос звёздочкой во время тренировки или в разборе — или отключите фильтр.';
    if (s.favoritesOnly) return 'Среди избранных нет вопросов для режима «' + (SCOPE_TITLES[s.scope] || s.scope) + '». Выберите другой режим или отключите фильтр «Только избранные».';
    return 'По этому фильтру пока нет вопросов — попробуйте другой режим';
  }

  function courseLabel() {
    const module = AT.colloquium;
    const unit = module.kind === 'credit' ? 'Зачёт' : 'Коллоквиум ' + (module.number || module.id);
    return (module.semester ? module.semester + ' семестр · ' : '') + unit + (module.faculty ? ' · ' + module.faculty : '');
  }

  /* ---------------------------------------------------------------- главная */

  /* «Новый год»: чип в главном блоке — отсчёт до 1 января или поздравление.
     Все даты — от today() (Date.now(), местная дата устройства), чтобы тесты могли подставить день. */
  const today = () => new Date(Date.now());
  // Целых дней до ближайшего 1 января: 31 декабря — 1, 1 января — 0.
  function daysToNewYear(now) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (day.getMonth() === 0 && day.getDate() === 1) return 0;
    return Math.round((new Date(now.getFullYear() + 1, 0, 1) - day) / 86400000);
  }
  function daysWord(n) {
    const last = n % 10, tens = n % 100;
    if (last === 1 && tens !== 11) return n + ' день';
    if (last >= 2 && last <= 4 && (tens < 12 || tens > 14)) return n + ' дня';
    return n + ' дней';
  }
  function newYearChipText(now) {
    const month = now.getMonth(), date = now.getDate();
    if (month === 11) return date === 31 ? 'Сегодня новогодняя ночь! Хороших праздников' : 'До Нового года ' + daysWord(daysToNewYear(now));
    if (month !== 0) return '';
    if (date === 1) return 'С Новым годом!';
    if (date <= 5) return 'С Новым годом! Отдыхайте и набирайтесь сил';
    if (date <= 7) return 'С Рождеством!';
    return '';
  }
  views.newYear = { today, daysToNewYear, daysWord, chipText: newYearChipText };
  function heroEyebrow() {
    const eyebrow = '<span class="eyebrow"><span class="eyebrow__dot"></span>Анатомия человека · ' + esc(courseLabel()) + '</span>';
    const chip = AT.colloquium.kind !== 'credit' && AT.game && AT.game.profile().appearance === 'newyear' ? newYearChipText(today()) : '';
    // Чип стоит в строке с eyebrow; не поместился — уходит на скрытую вторую строку, кнопки не сдвигаются.
    return chip ? '<div class="hero__eyebrow-row">' + eyebrow + '<span class="hero__newyear">' + esc(chip) + '</span></div>' : eyebrow;
  }

  let titanIntroPlayed = false;
  let rickIntroPlayed = false;
  let breakingIntroPlayed = false;
  let patrioticIntroPlayed = false;
  function dashboardShortcuts(chosen, mistakes) {
    const due = AT.pickQuestions({ scope: 'due', topicIds: ['all'], limit: 0 }).length;
    const item = (id, href, ic, title, text) => '<a href="' + href + '" data-shortcut="' + id + '"><span aria-hidden="true">' + icon(ic) + '</span>' +
      '<strong>' + title + '</strong><small>' + text + '</small></a>';
    return '<nav class="dashboard-shortcuts" aria-label="Основные разделы">' +
      item('study', '#/study', 'book', 'Учёба', chosen ? 'Тесты, навыки, билеты и теория' : 'Выбор базы, тесты и теория') +
      item('progress', '#/progress', 'stats', 'Мой прогресс', due ? 'На сегодня: ' + due + ' ' + utils.plural(due, 'вопрос', 'вопроса', 'вопросов') : (mistakes ? 'Ошибок в работе: ' + mistakes : 'Повторение и статистика')) +
      item('community', '#/community', 'users', 'Сообщество', 'Отзывы, рейтинг, обратная связь') +
      '</nav>';
  }

  views.dashboard = function () {
    const overall = analytics.overall();
    const keyed = keyApi.count();
    const total = dataset.total;
    const mastery = utils.pct(overall.mastered, total);
    const mistakes = analytics.mistakes().length;
    const topics = analytics.byTopic();
    const lastSessions = AT.getState().sessions.slice(0, 3);
    const materials = AT.baseMaterials ? AT.baseMaterials() : { exam: false, skills: [], tickets: false, theory: false };
    // Новичок ещё не выбирал базу: «Тесты» и «Навыки» ведут сначала в «Базы»,
    // а после выбора — сразу в нужный раздел.
    const chosen = !AT.baseChosen || AT.baseChosen();

    let html = '<div class="view view--dashboard">';

    html +=
      '<section class="hero' + (AT.colloquium.kind === 'credit' ? ' hero--credit' : '') + '">' +
      '<div class="hero__titan-media" aria-hidden="true"></div>' +
      '<div class="hero__body">' +
      heroEyebrow() +
      '<h1>Анатомия</h1>' +
      '<p class="hero__module">' + esc(AT.colloquium.name) + '</p>' +
      // Новая навигация: база видна и меняется прямо с главной (в боковом меню — только предметы).
      (window.MedzoNav && window.MedzoNav.isNew() ? '<p class="hero__base"><span>' + (chosen ? 'Выбранная база' : 'База ещё не выбрана') + '</span>' +
        '<a href="#/tests?next=home" data-hero-base>' + (chosen ? 'Сменить базу' : 'Выбрать базу') + '</a></p>' : '') +
      '<div class="hero__actions">' +
      '<a href="' + (window.MedzoNav && window.MedzoNav.isNew() ? '#/study' : '#/tests') + '" class="btn btn--primary btn--lg' + (AT.colloquium.kind === 'credit' ? ' btn--credit' : '') + '">' + icon('play') + (window.MedzoNav && window.MedzoNav.isNew() ? 'Открыть учёбу' : 'Тесты') + '</a>' +
      (AT.colloquium.examAvailable ? '<a href="#/exam" class="btn btn--ghost btn--lg">' + icon('exam') + (AT.colloquium.kind === 'credit' ? 'Пробный зачёт' : 'Пробный экзамен') + '</a>' : '') +
      '</div>' +
      '</div>' +
      '<div class="hero__aside">' +
      ring(mastery, 148, mastery + '%', 'освоено') +
      '<p class="hero__ring-note">' + overall.mastered + ' из ' + total + ' вопросов закреплено</p>' +
      '</div>' +
      '</section>';

    // Незаконченный тест — первое, что видно после шапки, затем повторение на сегодня.
    html += resumeBanner();
    html += reviewBanner(true);

    if (AT.leaderboardInviteMarkup) html += AT.leaderboardInviteMarkup('anatomy');

    if (AT.game) {
      html += '<a class="game-overview" href="#/rewards"><span class="game-overview__icon">' + icon('sparkles') + '</span>' +
        '<span class="game-overview__body"><strong>Награды и оформление</strong><span>Общий кошелёк: ' + AT.game.walletBalance() + '</span></span>' +
        '<span class="game-overview__arrow">' + icon('chevronRight') + '</span></a>';
    }

    if (keyed < total) {
      const p = utils.pct(keyed, total);
      html +=
        '<a class="banner banner--warn" href="#/settings?section=key">' +
        '<span class="banner__icon">' + icon('key') + '</span>' +
        '<span class="banner__body"><strong>Ключ ответов заполнен на ' + p + '%</strong>' +
        '<span>' + (keyed ? 'Пока проверяются ' + keyed + ' вопросов из ' + total + '. ' : 'Пока приложение работает в режиме самопроверки. ') +
        'Вставите ключ — проверка станет автоматической.</span></span>' +
        '<span class="banner__cta">Импортировать' + icon('chevronRight') + '</span>' +
        '</a>';
    }

    html +=
      '<div class="stat-grid">' +
      statCard('Изучено', overall.started, 'из ' + total, 'book') +
      statCard('Точность', overall.accuracy + '%', overall.attempts ? 'по ' + overall.attempts + ' ответам' : 'нет ответов', 'target') +
      statCard('Ошибки в работе', mistakes, mistakes === 1 ? 'вопрос' : 'вопросов', 'mistakes') +
      statCard('Тренировок', AT.getState().sessions.length, AT.getState().sessions.length ? 'в истории' : 'пока нет', 'stats') +
      '</div>';

    // Новая навигация: вместо сетки режимов — три входа в разделы; сами
    // режимы собраны в «Учёбе», повторение и статистика — в «Моём прогрессе».
    if (window.MedzoNav && window.MedzoNav.isNew()) html += dashboardShortcuts(chosen, mistakes);
    else html +=
      '<section class="section">' +
      '<div class="section__head"><h2>Режимы</h2></div>' +
      '<div class="mode-grid">' +
      modeCard('Тесты', chosen ? 'Темы, ошибки' + (materials.exam ? ', пробный экзамен' : '') : 'Сначала выберите базу', 'tests', chosen ? '#/train' : '#/tests?next=train', 'primary') +
      modeCard('Теория', 'Конспекты и навыки всех коллоквиумов', 'book', '#/theory', 'violet') +
      (!chosen || materials.skills.length ? modeCard('Навыки', chosen ? 'Практические навыки выбранной базы' : 'Сначала выберите базу', 'anatomy', chosen ? '#/anatomy-skills' : '#/tests?next=skills', 'violet') : '') +
      modeCard('Статистика', 'Прогресс по темам', 'stats', '#/stats', 'teal') +
      '</div></section>';

    if (lastSessions.length) {
      html += '<section class="section"><div class="section__head"><h2>Последние прохождения</h2>' +
        '<a class="link" href="#/stats">Вся статистика' + icon('chevronRight') + '</a></div><div class="session-list">' +
        lastSessions.map((s) =>
          '<div class="session-row">' +
          '<span class="session-row__icon session-row__icon--' + (s.mode === 'exam' ? 'violet' : 'primary') + '">' + icon(s.mode === 'exam' ? 'exam' : 'train') + '</span>' +
          '<div class="session-row__main"><strong>' + (s.mode === 'exam' ? 'Экзамен' : 'Тренировка') + '</strong>' +
          '<span>' + esc(utils.formatDate(s.date)) + ' · ' + (s.label ? esc(s.label) : 'Все темы') + (s.assisted ? ' · с усилениями' : '') + '</span></div>' +
          '<div class="session-row__score"><strong>' + s.correct + '/' + s.total + '</strong><span>' + s.accuracy + '%</span></div>' +
          '</div>').join('') +
        '</div></section>';
    }

    html += '<details class="section dashboard-topics"><summary>Темы текущей базы</summary><div class="section__head"><h2>Темы</h2>' +
      '<span class="section__hint">' + dataset.total + ' ' + utils.plural(dataset.total, 'задание', 'задания', 'заданий') + '</span></div>' +
      '<div class="topic-list">' + topics.map((t, i) => topicRow(t, i)).join('') + '</div></details>';

    html += '</div>';

    const mount = (root) => {
      const invite = root.querySelector('[data-rating-invite]');
      if (invite && window.MedzoStudySync) window.MedzoStudySync.mountVisibility(invite);
      if (AT.colloquium.kind === 'credit' || !AT.game) return;
      // Декоративные интро не загружаются на мобильных и при снижении движения.
      const mobileMedia = window.matchMedia && window.matchMedia('(max-width: 760px)');
      const reducedMedia = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
      if ((mobileMedia && mobileMedia.matches) || (reducedMedia && reducedMedia.matches)) return;
      const appearance = AT.game.profile().appearance;
      if (appearance === 'rickmorty' || appearance === 'breakingbad') {
        const isRick = appearance === 'rickmorty';
        if (isRick ? rickIntroPlayed : breakingIntroPlayed) return;
        const hero = root.querySelector('.hero:not(.hero--credit)');
        if (!hero) return;
        if (isRick) rickIntroPlayed = true; else breakingIntroPlayed = true;
        const media = document.createElement('div'), clip = document.createElement('video');
        const playingClass = isRick ? 'hero--rick-playing' : 'hero--breaking-playing';
        media.className = isRick ? 'hero__rick-intro' : 'hero__breaking-intro'; media.setAttribute('aria-hidden', 'true');
        clip.muted = true; clip.setAttribute('muted', ''); clip.playsInline = true; clip.setAttribute('playsinline', ''); clip.autoplay = true; clip.preload = 'auto'; clip.disablePictureInPicture = true; clip.setAttribute('aria-hidden', 'true');
        const queries = [mobileMedia, reducedMedia].filter(Boolean);
        const onMediaChange = event => { if (event.matches) finishIntro(); };
        const finishIntro = () => {
          queries.forEach(query => { if (query.removeEventListener) query.removeEventListener('change', onMediaChange); });
          hero.classList.remove(playingClass); media.remove();
        };
        queries.forEach(query => { if (query.addEventListener) query.addEventListener('change', onMediaChange); });
        media.addEventListener('animationend', finishIntro, { once: true });
        media.addEventListener('animationcancel', finishIntro, { once: true });
        clip.addEventListener('error', finishIntro, { once: true });
        clip.addEventListener('loadeddata', () => {
          if (media.isConnected) { hero.classList.add(playingClass); media.classList.add('is-playing'); const playPromise = clip.play(); if (playPromise && playPromise.catch) playPromise.catch(() => finishIntro()); }
          else finishIntro();
        }, { once: true });
        media.appendChild(clip); hero.prepend(media);
        clip.src = isRick ? 'assets/rick-morty-intro.mp4' : 'assets/breaking-bad-intro.mp4';
        return;
      }
      if (appearance === 'patriotic') {
        if (patrioticIntroPlayed) return;
        const hero = root.querySelector('.hero:not(.hero--credit)');
        if (!hero) return;
        patrioticIntroPlayed = true;
        const media = document.createElement('div'), clip = document.createElement('video');
        media.className = 'hero__patriotic-intro'; media.setAttribute('aria-hidden', 'true');
        clip.muted = true; clip.setAttribute('muted', ''); clip.playsInline = true; clip.setAttribute('playsinline', ''); clip.autoplay = true; clip.preload = 'auto'; clip.disablePictureInPicture = true; clip.setAttribute('aria-hidden', 'true');
        const queries = [mobileMedia, reducedMedia].filter(Boolean);
        const onMediaChange = event => { if (event.matches) finishIntro(); };
        const finishIntro = () => {
          queries.forEach(query => { if (query.removeEventListener) query.removeEventListener('change', onMediaChange); });
          hero.classList.remove('hero--patriotic-playing'); media.remove();
        };
        queries.forEach(query => { if (query.addEventListener) query.addEventListener('change', onMediaChange); });
        media.addEventListener('animationend', finishIntro, { once: true });
        media.addEventListener('animationcancel', finishIntro, { once: true });
        clip.addEventListener('error', finishIntro, { once: true });
        clip.addEventListener('loadeddata', () => {
          if (media.isConnected) { hero.classList.add('hero--patriotic-playing'); media.classList.add('is-playing'); const playPromise = clip.play(); if (playPromise && playPromise.catch) playPromise.catch(() => finishIntro()); }
          else finishIntro();
        }, { once: true });
        media.appendChild(clip); hero.prepend(media);
        clip.src = 'assets/patriotic-baikal-intro.mp4';
        return;
      }
      if (titanIntroPlayed || appearance !== 'anime') return;
      const media = root.querySelector('.hero:not(.hero--credit) .hero__titan-media');
      if (!media) return;
      titanIntroPlayed = true;
      const clip = document.createElement('video');
      clip.className = 'hero__titan-intro'; clip.setAttribute('aria-hidden', 'true');
      clip.muted = true; clip.setAttribute('muted', ''); clip.playsInline = true; clip.setAttribute('playsinline', ''); clip.autoplay = true; clip.preload = 'auto'; clip.disablePictureInPicture = true;
      clip.addEventListener('animationend', () => clip.remove(), { once: true });
      clip.addEventListener('error', () => clip.remove(), { once: true });
      clip.addEventListener('loadeddata', () => { if (clip.isConnected) { clip.classList.add('is-playing'); const playPromise = clip.play(); if (playPromise && playPromise.catch) playPromise.catch(() => clip.remove()); } }, { once: true });
      media.appendChild(clip);
      clip.src = 'assets/titan-intro.mp4';
    };
    return { title: 'Главная', html, mount };
  };

  function statCard(label, value, sub, iconName) {
    return '<div class="stat-card">' +
      '<span class="stat-card__icon">' + icon(iconName) + '</span>' +
      '<span class="stat-card__label">' + esc(label) + '</span>' +
      '<strong class="stat-card__value">' + esc(value) + '</strong>' +
      '<span class="stat-card__sub">' + esc(sub) + '</span></div>';
  }

  function modeCard(title, text, iconName, href, color) {
    return '<a class="mode-card mode-card--' + color + '" href="' + href + '">' +
      '<span class="mode-card__icon">' + icon(iconName) + '</span>' +
      '<strong>' + esc(title) + '</strong>' +
      '<span class="mode-card__text">' + esc(text) + '</span>' +
      '<span class="mode-card__arrow">' + icon('arrowRight') + '</span></a>';
  }

  function topicRow(t, index) {
    const pct = t.mastery;
    return '<a class="topic" href="#/train?topic=' + t.topic.id + '">' +
      '<span class="topic__index">' + utils.pad(index + 1) + '</span>' +
      '<div class="topic__main">' +
      '<div class="topic__title"><strong>' + esc(t.topic.title) + '</strong>' +
      '<span class="topic__sub">' + esc(t.topic.subtitle) + '</span></div>' +
      progressBar(pct) +
      '<div class="topic__meta"><span>' + t.total + ' ' + utils.plural(t.total, 'вопрос', 'вопроса', 'вопросов') + '</span>' +
      '<span>освоено ' + t.mastered + '</span>' +
      (t.attempts ? '<span>точность ' + t.accuracy + '%</span>' : '<span>не начато</span>') +
      '</div></div>' +
      '<span class="topic__pct">' + pct + '%</span>' +
      '<span class="topic__go">' + icon('chevronRight') + '</span></a>';
  }

  /* Повторение на сегодня: дневная порция текущей базы (5–30 минут, см.
     js/review-schedule.js). Одна строка и кнопка — без пояснений мелким
     шрифтом: сколько ждёт в других базах, видно в «Базах».
     quiet — показывать «всё повторено», когда очередь пуста (на главной). */
  const qn = (n) => n + ' ' + utils.plural(n, 'вопрос', 'вопроса', 'вопросов');
  function reviewBanner(quiet) {
    const summary = analytics.reviewSummary ? analytics.reviewSummary() : { due: 0, queue: 0, backlog: 0, reviewed: 0, studied: 0, tomorrow: 0, minutes: 0 };
    const banner = (iconName, title, cta, extra) => '<div class="banner banner--review' + (extra || '') + '" data-review-banner>' +
      '<span class="banner__icon">' + icon(iconName) + '</span>' +
      '<span class="banner__body"><strong>' + title + '</strong></span>' + (cta || '') + '</div>';
    if (summary.due) {
      const minutes = summary.minutes || Math.max(1, Math.round(summary.due * 0.4));
      return banner('clock', 'Повторение на сегодня: ' + qn(summary.due) + ' · около ' + minutes + ' мин.',
        '<a class="banner__cta" href="#/train?scope=due" data-review-start>Повторить' + icon('chevronRight') + '</a>');
    }
    if (summary.backlog) {
      // Дневная порция пройдена, но после перерыва в очереди ещё есть вопросы.
      return banner('check', 'Порция на сегодня пройдена' + (summary.reviewed ? ': повторено ' + summary.reviewed : ''),
        '<a class="banner__cta" href="#/train?scope=due&amp;more=1" data-review-more>Ещё порция' + icon('chevronRight') + '</a>', ' banner--quiet');
    }
    if (!quiet || !summary.studied) return '';
    return banner('check', 'На сегодня всё повторено', '', ' banner--quiet');
  }

  /* Пустой фильтр «На сегодня»: объясняем почему и куда идти дальше. */
  function dueEmptyHint(s) {
    const summary = analytics.reviewSummary ? analytics.reviewSummary() : { due: 0, studied: 0, tomorrow: 0 };
    const q = (n) => n + ' ' + utils.plural(n, 'вопрос', 'вопроса', 'вопросов');
    const smart = '<button type="button" class="btn btn--ghost btn--sm" data-action="set-scope" data-scope="smart">' + icon('sparkles') + 'Умная очередь</button>';
    let text, action = smart;
    if (!summary.studied) {
      text = 'Здесь появятся вопросы, на которые вы уже отвечали, — в тот день, когда их пора повторить. ' +
        'Пока ответов нет: начните с «Умной очереди». Ошибки вернутся сюда через 10 минут, верные ответы — через 1, 2 и 4 дня, дальше раз в неделю.';
    } else if (summary.due) {
      text = 'В выбранных темах повторять пока нечего, а во всей базе — ' + q(summary.due) + '.';
      action = '<button type="button" class="btn btn--ghost btn--sm" data-action="toggle-topic-train" data-topic="all">Все темы</button>';
    } else if (summary.backlog && !setup.train.extra) {
      text = 'Порция на сегодня пройдена' + (summary.reviewed ? ' (повторено ' + summary.reviewed + ')' : '') + '. В очереди ещё ' + q(summary.backlog) +
        ' — они вернутся в следующие дни, чтобы повторение занимало до 30 минут в день. Можно взять ещё порцию сейчас.';
      action = '<button type="button" class="btn btn--ghost btn--sm" data-action="review-more">' + icon('clock') + 'Ещё порция</button>' + smart;
    } else {
      text = 'На сегодня всё повторено. ' + (summary.tomorrow ? 'Завтра вернутся ' + q(summary.tomorrow) + '. ' : '') +
        'Пока можно взять новые вопросы в «Умной очереди».';
    }
    return '<div class="due-empty" data-due-empty><p class="muted small">' + text + '</p><div class="due-empty__actions">' + action + '</div></div>';
  }

  function resumeBanner(cta) {
    const active = AT.currentSession();
    if (active) {
      const aq = AT.sessionQuestions(active);
      const answered = aq.filter((item) => {
        const r = active.results[item.id];
        return r && r.selected && r.selected.length;
      }).length;
      return '<a class="banner banner--resume" href="#/run">' +
        '<span class="banner__icon">' + icon(active.mode === 'exam' ? 'exam' : 'play') + '</span>' +
        '<span class="banner__body"><strong>' + (active.mode === 'exam' ? 'Незаконченный экзамен' : 'Незаконченная тренировка') + '</strong>' +
        '<span>Отвечено ' + answered + ' из ' + aq.length + ' · ' + esc(active.label || sessionLabel(active.topicIds)) + '</span></span>' +
        '<span class="banner__cta">' + esc(cta || 'Продолжить тест') + icon('chevronRight') + '</span></a>';
    }
    return '';
  }

  /* Единый вход в тесты: показываем только выбранную группу баз. */
  views.tests = function (params) {
    const select = document.getElementById('colloquiumSelect');
    const groups = Array.from(select.querySelectorAll('optgroup'));
    // Куда вести после выбора: ?next=skills — в навыки, иначе — в тесты.
    const next = params && ['skills', 'study', 'home'].includes(params.next) ? params.next : 'train';
    const onboarding = !!(params && AT.nextRoute(params.next));
    const intro = onboarding
      ? '<div class="banner banner--onboarding" role="status"><span class="banner__icon">' + icon(next === 'skills' ? 'anatomy' : 'tests') + '</span><span class="banner__body"><strong>Сначала выберите базу</strong><span>Тесты, экзамен и навыки привязаны к базе. После выбора ' + (next === 'skills' ? 'откроются практические навыки' : next === 'study' ? 'вы вернётесь в раздел «Учёба»' : next === 'home' ? 'вы вернётесь на главную' : 'откроются тесты') + '.</span></span></div>'
      : '';
    const reviewDue = {};
    if (AT.portfolio && AT.portfolio.reviewByModule) AT.portfolio.reviewByModule().forEach((r) => { if (r.due) reviewDue[r.id] = r.due; });
    const html = '<div class="view tests-view"><header class="tests-head"><div><span class="tests-head__eyebrow">АНАТОМИЯ</span><h1>Базы</h1></div><div class="tests-head__mark" aria-hidden="true">'+icon('book')+'</div></header>' + intro + (onboarding ? '' : resumeBanner()) + '<div class="test-groups">' + groups.map((group, index) =>
      '<details class="test-group"'+(group.contains(select.selectedOptions[0])?' open':'')+'><summary><span class="test-group__number" aria-hidden="true">'+utils.pad(index+1)+'</span><span class="test-group__heading"><strong>'+esc(group.label)+'</strong><small>'+group.children.length+' '+utils.plural(group.children.length,'раздел','раздела','разделов')+'</small></span><span class="test-group__chevron" aria-hidden="true">⌄</span></summary><div class="test-group__items">'+Array.from(group.children).map(option => {
        const module=window.COLLOQUIUM_MODULES && window.COLLOQUIUM_MODULES[option.value];
        const credit=option.value.startsWith('credit-'),parts=option.textContent.replace(/^Стом\s*·\s*/,'').split(' · ');
        const label=credit?'Зачёт':'Коллоквиум '+parts[0],title=parts.slice(1).join(' · '),total=module&&module.questions?module.questions.length:0;
        return '<button type="button" class="test-base'+(option.value===select.value&&!onboarding?' is-current':'')+(credit?' test-base--credit':'')+'" data-test-base="'+esc(option.value)+'"><span class="test-base__badge" aria-hidden="true">'+(credit?'✓':esc(parts[0]))+'</span><span class="test-base__text"><span class="test-base__label">'+esc(label)+'</span><strong>'+esc(title)+'</strong>'+(total?'<small>'+total+' '+utils.plural(total,'вопрос','вопроса','вопросов')+(onboarding&&next==='skills'&&AT.materialsFor(option.value).skills.length?' · есть навыки':'')+(reviewDue[option.value]?' · <span class="test-base__due">повторить: '+reviewDue[option.value]+'</span>':'')+'</small>':'')+'</span><span class="test-base__arrow" aria-hidden="true">→</span></button>';
      }).join('')+'</div></details>'
    ).join('')+'</div></div>';
    return {title:'Базы',html,mount(root){root.querySelectorAll('[data-test-base]').forEach(button=>button.addEventListener('click',()=>{
      const id=button.dataset.testBase;
      // Та же база: запоминаем осознанный выбор и сразу ведём дальше.
      if(id===select.value){if(AT.markBaseChosen)AT.markBaseChosen(id);AT.go(AT.nextRoute(next));return;}
      select.dataset.nextRoute=next;select.value=id;select.dispatchEvent(new Event('change',{bubbles:true}));
    }));}};
  };

  /* -------------------------------------------------------- настройка: тренировка */

  views.trainSetup = function () {
    const s = setup.train;
    const available = availableCount(s.topics, s.scope, s.favoritesOnly);
    const total = availableCount(s.topics, 'all');
    const favorites = availableCount(s.topics, 'all', true);

    let html = '<div class="view">';
    const active = AT.currentSession();
    html += pageHead('Тесты', AT.keyApi.count() === 0 ? 'Ключа у этой базы нет — работайте с самооценкой.' : '');
    html += resumeBanner('Продолжить тест');
    if (s.scope !== 'due') html += reviewBanner(false);
    html += '<div class="panel">' +
      '<div class="panel__block"><div class="panel__label">Темы</div>' +
      topicChips(s.topics, 'toggle-topic-train') +
      '<p class="muted small">Выбрано: ' + esc(sessionLabel(s.topics)) + ' · ' + total + ' ' +
      utils.plural(total, 'вопрос', 'вопроса', 'вопросов') + '</p></div>' +

      '<div class="panel__block"><div class="panel__label">Что тренировать</div>' + scopeCards(s.scope) + favoritesToggle(s, favorites) + '</div>' +

      '<div class="panel__block"><div class="panel__label">Сколько вопросов</div>' +
      limitPicker(s.limit, [10, 20, 30, 50, 0]) +
      (!available && s.scope === 'due' && !s.favoritesOnly ? dueEmptyHint(s) :
      '<p class="muted small" data-available role="status">' + (available ? 'Доступно по текущему фильтру: ' + available : emptyFilterText(s, favorites)) + '</p>') + '</div>' +

      '<div class="panel__footer panel__footer--train">' + memorizeToggle() +
      '<button class="btn btn--primary btn--lg" data-action="start-train"' + (available ? '' : ' disabled') + '>' +
      icon(active ? 'refresh' : 'play') + (active ? 'Начать новый тест' : 'Начать') + '</button>' +
      '</div></div>';
    html += '</div>';
    return { title: 'Тренировка', html, mount };
  };

  /* -------------------------------------------------------- настройка: экзамен */

  views.examSetup = function () {
    if (!AT.colloquium.examAvailable) {
      const credit = AT.colloquium.kind === 'credit';
      const title = credit ? 'Пробный зачёт' : 'Экзамен';
      return { title, html: '<div class="view">' +
        pageHead(title, courseLabel() + ' · ' + AT.colloquium.name) +
        emptyState('clock', 'Скоро добавится', credit ? 'Формат пробного зачёта пока не определён. А пока можно тренироваться по вопросам базы.' : 'Формат экзамена для этого коллоквиума пока не определён. А пока можно тренироваться по вопросам базы.',
          '<a class="btn btn--primary" href="#/train">Перейти к тренировке</a>') + '</div>' };
    }
    const plan = AT.examPlan;
    const per = Math.round((plan.minutes * 60) / Math.max(1, plan.total));

    let html = '<div class="view">';
    html += pageHead(AT.colloquium.kind === 'credit' ? 'Пробный зачёт' : 'Экзамен', examFormatText() + '. Число верных ответов не подсказывается, проверка — после завершения.');
    html += resumeBanner(AT.currentSession() && AT.currentSession().mode === 'exam' ? 'Продолжить экзамен' : 'Продолжить тест');

    html += '<div class="panel">' +
      '<div class="panel__block"><div class="panel__label">План экзамена</div>' +
      '<ol class="exam-plan">' +
      plan.sections.map((sec, i) => {
        return '<li class="exam-plan__row">' +
          '<span class="exam-plan__num">' + utils.pad(i + 1) + '</span>' +
          '<span class="exam-plan__title">' + esc(sec.title) + '</span>' +
          '<span class="badge' + (sec.count ? ' badge--soft' : ' badge--muted') + '">' +
          sec.count + ' ' + utils.plural(sec.count, 'вопрос', 'вопроса', 'вопросов') + '</span>' +
          '</li>';
      }).join('') +
      '</ol>' +
      '<p class="muted small">Итого ' + plan.total + ' ' + utils.plural(plan.total, 'вопрос', 'вопроса', 'вопросов') +
      ' — из каждого раздела случайно выбирается своё количество заданий, ' +
      'порядок вопросов совпадает с планом. На ответ — около ' + per + ' сек., таймер на ' + plan.minutes + ' мин.</p>' +
      '</div>' +

      '<div class="panel__footer">' +
      '<button class="btn btn--primary btn--lg" data-action="start-exam">' + icon('exam') + (AT.currentSession() ? 'Начать новый экзамен' : 'Начать экзамен') + '</button>' +
      '</div></div></div>';
    return { title: 'Экзамен', html, mount };
  };

  function pageHead(title, text, back) {
    return '<div class="page-head">' +
      (back ? '<a class="page-head__back" href="' + back + '">' + icon('arrowLeft') + 'Назад</a>' : '') +
      '<h1>' + esc(title) + '</h1>' +
      (text ? '<p>' + esc(text) + '</p>' : '') + '</div>';
  }

  /* --------------------------------------------------- обработчики настройки */

  function mount(root) {
    const view = root.querySelector('.view');
    if (!view) return;

    const memorize = view.querySelector('[data-memorize]');
    if (memorize) memorize.addEventListener('change', () => setMemorize(memorize.checked));
    const favoritesOnly = view.querySelector('[data-favorites-only]');
    if (favoritesOnly) favoritesOnly.addEventListener('change', () => {
      setup.train.favoritesOnly = favoritesOnly.checked;
      AT.rerender();
      root.querySelector('[data-favorites-only]')?.focus({ preventScroll: true });
    });
    const topicPicker = view.querySelector('[data-topic-picker]');
    if (topicPicker) topicPicker.addEventListener('toggle', () => { topicsOpen = topicPicker.open; });
    view.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const action = el.getAttribute('data-action');

      if (action === 'toggle-topic-train') {
        setup.train.topics = toggleTopic(setup.train.topics, el.getAttribute('data-topic'));
        topicsOpen = true;
        const topic = el.getAttribute('data-topic');
        AT.rerender();
        root.querySelector('[data-action="toggle-topic-train"][data-topic="'+topic+'"]')?.focus({preventScroll:true});
      } else if (action === 'set-scope') {
        setup.train.scope = el.getAttribute('data-scope');
        setup.train.extra = false;
        AT.rerender();
      } else if (action === 'review-more') {
        setup.train.scope = 'due';
        setup.train.extra = true;
        AT.rerender();
      } else if (action === 'set-limit') {
        setup.train.limit = parseInt(el.getAttribute('data-limit'), 10);
        AT.rerender();
      } else if (action === 'memorize-info') {
        const note = view.querySelector('#memorizeNote');
        note.hidden = !note.hidden;
        el.setAttribute('aria-expanded', String(!note.hidden));
      } else if (action === 'start-train') {
        startTraining();
      } else if (action === 'start-exam') {
        startExam();
      }
    });
  }

  // Начало новой тренировки при активной сессии = осознанный сброс текущей.
  async function confirmReplace(kind) {
    if (!AT.currentSession()) return true;
    return confirmDialog({ title: 'Начать ' + kind + ' заново?', text: 'Незаконченный тест будет сброшен. Ответы, которые уже засчитаны, останутся в статистике.', confirm: 'Начать заново', danger: true });
  }

  async function startTraining(scopeOverride) {
    if (!(await confirmReplace('тест'))) return;
    const s = setup.train;
    const scope = scopeOverride || s.scope;
    const favoritesOnly = !!s.favoritesOnly && !scopeOverride;
    const ids = AT.pickQuestions({
      topicIds: s.topics,
      scope,
      limit: s.limit || 0,
      shuffle: scope === 'all' || scope === 'favorites',
      extra: reviewExtra(scope),
      favoritesOnly,
    });
    if (!ids.length) {
      toast('По этому фильтру нет вопросов', 'warn');
      return;
    }
    const memorize = memorizeOn();
    AT.startSession({
      mode: 'train',
      ids,
      scope,
      topicIds: s.topics,
      memorize,
      label: (memorize ? 'Заучивание · ' : '') + (favoritesOnly || scope === 'favorites' ? 'Избранное · ' : '') + (scope === 'due' ? 'Повторение на сегодня · ' : '') + sessionLabel(s.topics),
    });
    AT.go('#/run');
  }

  async function startExam() {
    if (!AT.colloquium.examAvailable) return;
    if (!(await confirmReplace('экзамен'))) return;
    const built = AT.buildExam();
    if (!built) {
      toast('Не удалось собрать экзамен по плану: недостаточно вопросов', 'warn');
      return;
    }
    AT.startSession({
      mode: 'exam',
      ids: built.ids,
      scope: 'exam',
      topicIds: ['all'],
      label: examFormatText(),
      timerMinutes: AT.examPlan.minutes,
      sectionOf: built.sectionOf,
    });
    AT.go('#/run');
  }

  /* ------------------------------------------------------------- прохождение */

  function entryOf(session, qid) {
    // Повтор в режиме заучивания — отдельная попытка: первый ответ остаётся в results.
    const attempt = session.memo && session.memo.attempt;
    if (attempt && attempt.qid === qid) return attempt;
    if (!session.results[qid]) {
      session.results[qid] = { selected: [], revealed: false, correct: null, self: false };
    }
    return session.results[qid];
  }

  function answerLabel(list) {
    return list.length ? list.join(', ') : '—';
  }

  function displayNumber(session, q, originalIndex) {
    return AT.optionOrder(session, q).indexOf(originalIndex) + 1;
  }
  function inDisplayOrder(session, q, indices) {
    return indices.slice().sort((a, b) => displayNumber(session, q, a) - displayNumber(session, q, b));
  }

  function optionHtml(q, index, number, entry, revealed, disabled) {
    const selected = entry.selected.indexOf(index) !== -1;
    const answer = AT.keyApi.forQuestion(q);
    let cls = 'option';
    let mark = '';
    if (selected) cls += ' is-selected';

    if (revealed && answer) {
      const isCorrectOption = answer.answers.indexOf(index) !== -1;
      if (isCorrectOption && selected) {
        cls += ' is-correct';
        mark = '<span class="option__tag">верно</span>';
      } else if (isCorrectOption && !selected) {
        cls += ' is-missed';
        mark = '<span class="option__tag">пропущено</span>';
      } else if (!isCorrectOption && selected) {
        cls += ' is-wrong';
        mark = '<span class="option__tag">лишнее</span>';
      }
      cls += ' is-locked';
    } else if (revealed) {
      cls += ' is-locked';
    }

    return '<button type="button" class="' + cls + '" data-action="toggle-option" data-index="' + index + '"' +
      (disabled ? ' disabled' : '') + ' aria-pressed="' + (selected ? 'true' : 'false') + '">' +
      '<span class="option__key">' + number + '</span>' +
      '<span class="option__text">' + esc(q.options[index - 1]) + '</span>' +
      mark +
      '<span class="option__check">' + icon('check') + '</span>' +
      '</button>';
  }

  function feedbackHtml(session, q, entry) {
    const answer = AT.keyApi.forQuestion(q);
    if (!answer) {
      if (!entry.selected.length && entry.correct === null) {
        return '<div class="feedback feedback--self"><div class="feedback__head">' + icon('info') + '<strong>Вопрос пропущен</strong></div><p>Ключа нет, вопрос остаётся без оценки.</p></div>';
      }
      return '<div class="feedback feedback--self">' +
        '<div class="feedback__head">' + icon('info') + '<strong>Ключа для этого вопроса ещё нет</strong></div>' +
        '<p>Правильные варианты пока неизвестны. Сверьтесь с учебными материалами и оцените себя — результат пойдёт в статистику.</p>' +
        '<div class="feedback__actions">' +
        (entry.correct === null
          ? '<button class="btn btn--success" data-action="self-mark" data-value="1">' + icon('check') + 'Ответил верно</button>' +
          '<button class="btn btn--danger-ghost" data-action="self-mark" data-value="0">' + icon('x') + 'Ошибся</button>'
          : '<span class="feedback__self-done ' + (entry.correct ? 'is-good' : 'is-bad') + '">' +
          (entry.correct ? 'Отмечено: верно' : 'Отмечено: ошибка') + '</span>') +
        '</div></div>';
    }

    const C = window.MedzoChess;
    const chess = C && C.active() && entry.move;
    const mark = chess ? C.markHtml(entry.move) : '';
    const check = chess && entry.chessCheck ? '<p class="chess-check" role="status"><span aria-hidden="true">♚</span> Шах! ' + C.CHECK_EVERY + ' верных ходов подряд</p>' : '';
    if (entry.correct) {
      return '<div class="feedback feedback--ok">' +
        '<div class="feedback__head">' + icon('check') + '<strong>Верно</strong>' + mark + '</div>' + check +
        '<p>Правильный ответ: <b>' + answerLabel(inDisplayOrder(session, q, answer.answers).map(i => displayNumber(session, q, i))) + '</b></p>' +
        '</div>';
    }

    return '<div class="feedback feedback--bad">' +
      '<div class="feedback__head">' + icon('x') + '<strong>' + (chess && entry.move === 'skip' ? 'Пропущено' : 'Неверно') + '</strong>' + mark + '</div>' +
      '<div class="feedback__grid">' +
      '<div><span class="feedback__label">Правильный ответ</span><p>' +
      inDisplayOrder(session, q, answer.answers).map((i) => '<span class="answer-pill">' + displayNumber(session, q, i) + '. ' + esc(q.options[i - 1]) + '</span>').join('') +
      '</p></div>' +
      '<div><span class="feedback__label">Ваш ответ</span><p>' +
      (entry.selected.length ? inDisplayOrder(session, q, entry.selected).map((i) => '<span class="answer-pill answer-pill--muted">' + displayNumber(session, q, i) + '. ' + esc(q.options[i - 1]) + '</span>').join('') : '<span class="muted">ничего не выбрано</span>') +
      '</p></div>' +
      '</div></div>';
  }

  // «Сообщить об ошибке»: окно открывает js/feedback.js по data-feedback.
  function reportButton(q) {
    return '<button type="button" class="favorite-button report-button" data-feedback="question" data-qid="' + esc(q.id) + '" aria-label="Сообщить об ошибке в вопросе" title="Сообщить об ошибке в вопросе">' +
      icon('flag') + '</button>';
  }

  function favoriteButton(q) {
    const selected = AT.annotations.isFavorite(q.id);
    const text = selected ? 'Убрать из избранного' : 'В избранное';
    return '<button type="button" class="favorite-button' + (selected ? ' is-active' : '') + '" data-action="toggle-favorite" data-qid="' + esc(q.id) + '" aria-pressed="' + selected + '" aria-label="' + text + '" title="' + text + '">' +
      icon('star') + '</button>';
  }

  // Заметка свёрнута: она нужна редко и не должна отвлекать от вопроса.
  function commentField(q) {
    const id = 'question-comment-' + q.id;
    const text = AT.annotations.comment(q.id);
    return '<details class="question-comment"' + (text ? ' open' : '') + '><summary>Заметка</summary>' +
      '<label class="visually-hidden" for="' + esc(id) + '">Заметка к вопросу</label>' +
      '<textarea class="textarea question-comment__input" id="' + esc(id) + '" data-comment-qid="' + esc(q.id) + '" maxlength="5000" rows="2" placeholder="Заметка к вопросу…">' + esc(text) + '</textarea>' +
      '<span class="question-comment__status" aria-live="polite"></span></details>';
  }

  // Не перерисовываем вопрос при вводе: курсор и текст остаются на месте.
  function mountAnnotations(host) {
    host.addEventListener('click', (e) => {
      const button = e.target.closest('[data-action="toggle-favorite"]');
      if (!button || !host.contains(button)) return;
      const qid = button.getAttribute('data-qid');
      const saved = AT.annotations.toggleFavorite(qid);
      const selected = AT.annotations.isFavorite(qid);
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
      const text = selected ? 'Убрать из избранного' : 'В избранное';
      button.setAttribute('aria-label', text);
      button.title = text;
      if (!saved) toast('Не удалось сохранить избранное на устройстве', 'warn');
    });
    host.addEventListener('input', (e) => {
      const field = e.target.closest('[data-comment-qid]');
      if (!field || !host.contains(field)) return;
      const saved = AT.annotations.setComment(field.getAttribute('data-comment-qid'), field.value);
      field.parentElement.querySelector('.question-comment__status').textContent = saved
        ? '' : 'Не удалось сохранить заметку на устройстве';
    });
  }

  function questionCard(session, q, entry) {
    const isExam = session.mode === 'exam';
    const answer = AT.keyApi.forQuestion(q);
    const revealed = !!entry.revealed && !isExam;
    const section = session.sectionOf ? session.sectionOf[q.id] : '';
    const topic = dataset.topic(q.topic);
    const hint = !isExam && AT.getState().settings.hintCount && answer && !revealed;

    let html = '<article class="question">' +
      '<div class="question__meta">' +
      '<span class="badge">№ ' + esc(q.num) + '</span>' +
      (q.sourcePage ? '<span class="badge">PDF: стр. ' + esc(q.sourcePage) + ', № ' + esc(q.sourceNumber) + '</span>' : '') +
      '<span class="badge badge--soft">' + esc(section || topic.title) + '</span>' +
      (hint ? '<span class="badge badge--accent">верных: ' + answer.answers.length + '</span>' : '') +
      (session.memo && session.memo.attempt && session.memo.attempt.qid === q.id ? '<span class="badge badge--accent" title="Повтор не влияет на статистику">Повтор</span>' : '') +
      keyWarningBadge(q) + favoriteButton(q) + reportButton(q) + '</div>' +
      '<h2 class="question__text">' + esc(q.text) + '</h2>' +
      '<div class="options">';

    AT.optionOrder(session, q).forEach((originalIndex, i) => {
      if (!revealed && entry.hiddenOptions && entry.hiddenOptions.includes(originalIndex)) return;
      html += optionHtml(q, originalIndex, i + 1, entry, revealed, revealed);
    });

    html += '</div>';
    if (!isExam) {
      html += '<div class="question__actions">';
      // Порядок как в книге: «Назад» слева, движение вперёд (пропустить,
      // проверить, далее) — справа. На узком экране подписи заменяются
      // стрелками, skip и галочкой (см. .btn-text / .btn-text-mobile).
      // В заучивании порядок меняется на ходу — возврата назад нет.
      const prev = session.memo ? '' : '<button class="btn btn--ghost btn--nav" data-action="prev"' + (session.index === 0 ? ' disabled' : '') + ' aria-label="Назад">' + icon('arrowLeft') + '<span class="btn-text">Назад</span></button>';
      if (!revealed) {
        html += prev;
        html += '<button class="btn btn--ghost btn--nav" data-action="skip" aria-label="Пропустить"><span class="btn-text">Пропустить</span><span class="btn-text-mobile" aria-hidden="true">skip</span></button>';
        html += '<button class="btn btn--primary btn--nav" data-action="check"' + (entry.selected.length ? '' : ' disabled') + ' aria-label="' + (answer ? 'Проверить' : 'К самооценке') + '">' +
          icon('check') + '<span class="btn-text">' + (answer ? 'Проверить' : 'К самооценке') + '</span></button>';
        html += (session.index === 0 && !coarsePointer ? '<span class="question__kb kbd-hint"><kbd>1</kbd>–<kbd>' + q.options.length + '</kbd> выбор, <kbd>Enter</kbd> проверить</span>' : '');
      } else {
        const last = session.memo ? window.MedzoMemorize.done(session.memo) : !!session.ids && session.index >= session.ids.length - 1;
        html += prev;
        html += '<button class="btn btn--primary btn--nav" data-action="next" aria-label="' + (last ? 'Завершить' : 'Далее') + '"><span class="btn-text">' + (last ? 'Завершить' : 'Далее') + '</span>' + icon(last ? 'flag' : 'arrowRight') + '</button>';
        html += (session.index === 0 && !coarsePointer ? '<span class="question__kb kbd-hint"><kbd>Enter</kbd> далее</span>' : '');
      }
      html += '</div>';
    }

    const C = window.MedzoChess;
    if (revealed && entry.move && C && C.active()) html += C.stampHtml(entry.move);
    html += commentField(q) + '</article>';

    if (!isExam && revealed) html += feedbackHtml(session, q, entry);
    return html;
  }

  // Подсказка после ответа в режиме заучивания: что будет с вопросом дальше.
  function memoNote(last) {
    const text = last.state === 'wrong' ? 'Вернётся через ' + last.gap + ' ' + utils.plural(last.gap, 'вопрос', 'вопроса', 'вопросов')
      : last.state === 'again' ? 'Ещё раз верно — и выучен'
      : last.state === 'kept' ? 'Помните — отлично'
      : 'Выучен' + (last.reward ? ' · +' + last.reward.coins + ' валюты и +' + last.reward.rating + ' рейтинга' : '');
    return '<p class="memo-note memo-note--' + last.state + '" role="status">' + icon(last.state === 'wrong' ? 'refresh' : 'check') + '<span>' + esc(text) + '</span></p>';
  }

  views.run = function () {
    const session = AT.currentSession();
    if (!session) {
      return {
        title: 'Тренировка',
        html: '<div class="view">' + emptyState('train', 'Активной сессии нет',
          'Выберите темы и количество вопросов, чтобы начать.',
          '<a class="btn btn--primary" href="#/train">К настройке тренировки</a>') + '</div>',
      };
    }

    const qs = AT.sessionQuestions(session);
    const settings = AT.getState().settings;
    const isExam = session.mode === 'exam';
    const stats = AT.sessionStats(session);
    // Режим заучивания: текущую карточку выбирает карусель (js/memorize.js).
    const M = window.MedzoMemorize;
    const memo = !isExam && session.memo && M && M.valid(session.memo) ? session.memo : null;
    if (session.memo && !memo) delete session.memo;
    if (memo) {
      const known = new Set(qs.map((q) => q.id));
      M.prune(memo, (id) => known.has(id));
      if (memo.attempt && memo.attempt.qid !== memo.current) memo.attempt = null;
      if (!memo.attempt && memo.current && !memo.answered && M.isRepeat(memo, memo.current)) memo.attempt = newAttempt(memo.current);
      session.index = Math.max(0, qs.findIndex((q) => q.id === memo.current));
    }
    function newAttempt(qid) {
      AT.reshuffleOptions(session, qid);
      return { qid, selected: [], revealed: false, correct: null, self: false };
    }

    function render() {
      const q = qs[session.index];
      if (!q) return '';
      const entry = entryOf(session, q.id);
      const answeredCount = Object.keys(session.results).filter((id) => {
        const r = session.results[id];
        return r && r.selected && r.selected.length && r.correct !== undefined;
      }).length;

      let dotGrid = '';
      if (isExam && qs.length <= 80) {
        dotGrid = '<div class="dot-grid">' + qs.map((item, i) => {
          const r = session.results[item.id];
          const cls = 'dot' + (i === session.index ? ' is-current' : '') + (r && r.selected.length ? ' is-filled' : '');
          return '<button class="' + cls + '" data-action="jump" data-index="' + i + '" title="Вопрос ' + (i + 1) + '">' + (i + 1) + '</button>';
        }).join('') + '</div>';
      }

      return '<div class="runner">' +
        '<div class="runner__top">' +
        '<button class="btn btn--ghost btn--sm" data-action="exit">' + icon('arrowLeft') + '<span class="btn-text">Выйти</span></button>' +
        '<span class="runner__label">' + (isExam ? 'Экзамен' : 'Тренировка') + ' · ' + esc(session.label || sessionLabel(session.topicIds)) + '</span>' +
        (isExam && session.limitSeconds ? '<span class="runner__timer" id="examTimer">' + utils.formatDuration(session.limitSeconds - elapsed()) + '</span>' : '') +
        '<span class="runner__counter">' + (memo ? 'Выучено ' + memo.learned.length + ' из ' + qs.length : (session.index + 1) + ' из ' + qs.length) + '</span>' +
        (memo ? '<button class="btn btn--ghost btn--sm" data-action="memo-finish">' + icon('flag') + '<span class="btn-text">Завершить</span></button>' : '') +
        '</div>' +
        // В «Шахматах» полоски «сколько пройдено» нет: её место заняла шкала преимущества, счёт — текстом выше.
        (window.MedzoChess && window.MedzoChess.active() ? '' : progressBar(((memo ? memo.learned.length : session.index + 1) / qs.length) * 100, 'thin')) +
        dotGrid +
        chessBoard(questionCard(session, q, entry) +
        (memo && entry.revealed && memo.last ? memoNote(memo.last) : '')) +
        (isExam
          ? '<div class="question__actions question__actions--exam">' +
            '<button class="btn btn--ghost btn--nav" data-action="prev"' + (session.index === 0 ? ' disabled' : '') + ' aria-label="Назад">' + icon('arrowLeft') + '<span class="btn-text">Назад</span></button>' +
            '<span class="question__kb">Отвечено: ' + answeredCount + ' из ' + qs.length + '</span>' +
            (session.index === qs.length - 1
              ? '<button class="btn btn--primary" data-action="finish">' + icon('flag') + 'Завершить</button>'
              : '<button class="btn btn--primary btn--nav" data-action="next" aria-label="Далее"><span class="btn-text">Далее</span>' + icon('arrowRight') + '</button>') +
            '</div>'
          : '') +
        '</div>';
    }

    // «Шахматы»: шкала преимущества слева от вопроса (на телефоне — над ним).
    // В экзамене её нет: она выдала бы правильность ответов до конца.
    let lastShare = null;
    function chessBoard(inner) {
      const C = window.MedzoChess;
      if (isExam || !C || !C.active()) return inner;
      const moves = qs.map((item) => session.results[item.id]).filter((r) => r && r.move).map((r) => r.move);
      const html = C.barHtml(moves, lastShare === null ? undefined : lastShare);
      lastShare = C.whiteShare(C.evaluate(moves));
      return '<div class="chess-runner">' + html + '<div class="chess-runner__main">' + inner + '</div></div>';
    }

    // Шкала рисуется с прежним значением и плавно переезжает к новому.
    function animateEval(host) {
      const fill = host.querySelector('.eval-bar__white[data-to]');
      if (!fill || typeof requestAnimationFrame !== 'function') return;
      requestAnimationFrame(() => requestAnimationFrame(() => fill.style.setProperty('--eval', fill.getAttribute('data-to'))));
    }

    function elapsed() {
      return (Date.now() - session.startedAt) / 1000;
    }

    function persist() {
      // Карусель заучивания сохраняется сразу, чтобы после перезагрузки не застрять на отвеченной карточке.
      AT.save(isExam || !!memo);
    }

    let squad = null;
    function go(index) {
      if (squad) squad.leave();
      session.index = utils.clamp(index, 0, qs.length - 1);
      AT.save(true);
      renderInto(true);
      if (squad) squad.enter();
    }

    function renderInto(scroll) {
      const host = document.getElementById('runnerHost');
      if (!host) return;
      host.innerHTML = render();
      animateEval(host);
      if (squad) squad.refresh();
      if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    const mount = (root) => {
      // Прохождение — фокус-режим. Выход ведёт к настройкам, сессия остаётся:
      // вернуться — «Продолжить тест», сбросить — «Начать новый тест».
      if (window.MedzoFocusMode) window.MedzoFocusMode.enter({ label: 'К настройкам', exit: isExam ? '#/exam' : '#/train' });
      const host = document.createElement('div');
      host.id = 'runnerHost';
      host.innerHTML = render();
      root.appendChild(host);
      mountAnnotations(host);
      if (AT.germSquad) {
        squad = AT.germSquad.mount({host, session, questions: qs, onChooseWrong: (index) => {
          const q = qs[session.index];
          const entry = q && entryOf(session, q.id);
          if (!entry || entry.revealed || entry.selected.includes(index) || (entry.hiddenOptions || []).includes(index)) return false;
          toggleOption(index);
          return true;
        }});
        squad.enter();
        if (AT.onCleanup) AT.onCleanup(() => squad.dispose());
      }

      let finished = false;

      const finishUp = () => {
        if (finished) return;
        finished = true;
        if (squad) squad.leave();
        // Заучивание можно завершить в любой момент: в итоги идут только показанные вопросы.
        if (memo) {
          memo.total = qs.length;
          session.ids = session.ids.filter((id) => session.results[id] && session.results[id].revealed);
        }
        session.limitSeconds = session.limitSeconds || 0;
        AT.gradeSession(session);
        const record = AT.finishSession();
        if (record) AT.go('#/summary');
      };

      if (memo && M.done(memo)) { finishUp(); return; }

      let tick = null;
      const checkDeadline = () => {
        if (!isExam || !session.limitSeconds || elapsed() < session.limitSeconds) return false;
        if (tick) clearInterval(tick);
        if (!finished) {
          toast('Время вышло — экзамен завершён', 'warn');
          finishUp();
        }
        return true;
      };
      if (isExam && session.limitSeconds) {
        // При возврате к сохранённому экзамену истёкшее время не восстанавливается.
        if (elapsed() >= session.limitSeconds) {
          const timeout = setTimeout(checkDeadline, 0);
          if (window.AT.onCleanup) window.AT.onCleanup(() => clearTimeout(timeout));
        } else tick = setInterval(() => {
          const left = session.limitSeconds - elapsed();
          const el = document.getElementById('examTimer');
          if (el) {
            el.textContent = utils.formatDuration(left);
            el.classList.toggle('is-low', left <= 60);
          }
          checkDeadline();
        }, 500);
        if (window.AT.onCleanup) window.AT.onCleanup(() => clearInterval(tick));
      }

      const onKey = (e) => {
        if (checkDeadline() || finished) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        // Enter и пробел на кнопках и ссылках должны активировать элемент, а не проверку ответа.
        if ((tag === 'button' || tag === 'a' || tag === 'summary') && (e.key === 'Enter' || e.key === ' ')) return;
        const q = qs[session.index];
        const entry = entryOf(session, q.id);

        if (/^[1-6]$/.test(e.key)) {
          const position = parseInt(e.key, 10);
          const originalIndex = AT.optionOrder(session, q)[position - 1];
          if (originalIndex) {
            e.preventDefault();
            toggleOption(originalIndex);
          }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (isExam) {
            if (session.index === qs.length - 1) finishUp();
            else go(session.index + 1);
          } else if (!entry.revealed) {
            check();
          } else {
            next();
          }
        } else if (e.key === 'ArrowRight' && !isExam) {
          if (entry.revealed) next();
        }
      };
      document.addEventListener('keydown', onKey);
      if (window.AT.onCleanup) window.AT.onCleanup(() => document.removeEventListener('keydown', onKey));

      function toggleOption(idx) {
        const q = qs[session.index];
        const entry = entryOf(session, q.id);
        if ((!isExam && entry.revealed) || (entry.hiddenOptions && entry.hiddenOptions.includes(idx)) || idx < 1 || idx > q.options.length) return;
        const pos = entry.selected.indexOf(idx);
        if (pos === -1) entry.selected.push(idx);
        else entry.selected.splice(pos, 1);
        entry.selected.sort((a, b) => a - b);
        AT.save(true);
        // При выборе не пересоздаём вопрос: сохраняем фокус, прокрутку и анимации.
        const host = document.getElementById('runnerHost');
        if (!host) return;
        const button = host.querySelector('[data-action="toggle-option"][data-index="' + idx + '"]');
        if (button) {
          const selected = entry.selected.includes(idx);
          button.classList.toggle('is-selected', selected);
          button.setAttribute('aria-pressed', String(selected));
        }
        const checkButton = host.querySelector('[data-action="check"]');
        if (checkButton) checkButton.disabled = !entry.selected.length;
        if (isExam) {
          const dot = host.querySelector('[data-action="jump"][data-index="' + session.index + '"]');
          if (dot) dot.classList.toggle('is-filled', entry.selected.length > 0);
          const counter = host.querySelector('.question__actions--exam .question__kb');
          if (counter) {
            const count = Object.values(session.results).filter(r => r && r.selected && r.selected.length && r.correct !== undefined).length;
            counter.textContent = 'Отвечено: ' + count + ' из ' + qs.length;
          }
        }
        if (squad) squad.refresh();
      }

      function check() {
        const q = qs[session.index];
        const entry = entryOf(session, q.id);
        if (!entry.selected.length || entry.revealed) return;
        entry.revealed = true;
        if (squad) squad.leave();
        const answer = keyApi.forQuestion(q);
        // Повтор в заучивании не идёт ни в статистику, ни в награды за ответы.
        const repeat = isRepeatEntry(entry);
        if (answer) {
          const res = AT.gradeQuestion(q, entry.selected);
          entry.correct = res.correct;
          entry.self = false;
          rateMove(q, entry, answer, false);
          if (!repeat) {
            const previouslyMastered = (AT.progressOf(q.id).streak || 0) >= 2;
            AT.recordAttempt(q, res.correct, entry.selected);
            if (AT.game) AT.game.awardTraining(session, q, entry, previouslyMastered);
          }
          if (memo) memoAnswer(q, entry, res.correct);
        } else {
          entry.correct = null;
        }
        persist();
        renderInto(true);
      }

      // Оценка хода для «Шахмат»: пишется всегда, показывается только в этом оформлении.
      function rateMove(q, entry, answer, skipped) {
        const C = window.MedzoChess;
        if (!C || !answer) return;
        entry.move = C.classify({ before: AT.progressOf(q.id), answers: answer.answers, selected: skipped ? [] : entry.selected, skipped });
        session.chessRun = C.nextRun(session.chessRun, entry.move);
        entry.chessCheck = C.isCheck(session.chessRun) || undefined;
      }

      function isRepeatEntry(entry) {
        return !!(memo && memo.attempt && memo.attempt === entry);
      }

      function memoAnswer(q, entry, correct) {
        const res = M.answer(memo, q.id, correct);
        if (res && res.earned && AT.game) memo.last.reward = AT.game.awardLearned(session, q);
      }

      function skip() {
        const q = qs[session.index];
        const entry = entryOf(session, q.id);
        entry.revealed = true;
        if (squad) squad.leave();
        if (keyApi.has(q)) {
          entry.correct = false;
          entry.self = false;
          rateMove(q, entry, keyApi.forQuestion(q), true);
          if (!isRepeatEntry(entry)) AT.recordAttempt(q, false, []);
        } else {
          entry.correct = null;
          entry.self = false;
        }
        // «Пропустить» в заучивании — как ошибка: вопрос вернётся.
        if (memo) memoAnswer(q, entry, false);
        persist();
        renderInto(true);
      }

      function next() {
        if (memo) {
          if (!memo.answered) return;
          if (M.done(memo)) { finishUp(); return; }
          if (squad) squad.leave();
          M.next(memo);
          memo.attempt = M.isRepeat(memo, memo.current) ? newAttempt(memo.current) : null;
          session.index = Math.max(0, qs.findIndex((x) => x.id === memo.current));
          AT.save(true);
          renderInto(true);
          if (squad) squad.enter();
          return;
        }
        if (session.index >= qs.length - 1) {
          finishUp();
          return;
        }
        go(session.index + 1);
      }

      host.addEventListener('click', (e) => {
        if (checkDeadline() || finished) return;
        const el = e.target.closest('[data-action]');
        if (!el || el.disabled) return;
        const action = el.getAttribute('data-action');
        const q = qs[session.index];
        const entry = entryOf(session, q.id);

        if (action === 'toggle-option') toggleOption(parseInt(el.getAttribute('data-index'), 10));
        else if (action === 'check') check();
        else if (action === 'skip') skip();
        else if (action === 'next') next();
        else if (action === 'prev' && !memo) go(session.index - 1);
        else if (action === 'jump' && !memo) go(parseInt(el.getAttribute('data-index'), 10));
        else if (action === 'memo-finish') {
          const learned = memo.learned.length;
          confirmDialog({
            title: 'Завершить заучивание?',
            text: 'Выучено ' + learned + ' из ' + qs.length + '. В статистику уже попали первые ответы на показанные вопросы.',
            confirm: 'Завершить',
          }).then((ok) => { if (ok) finishUp(); });
        } else if (action === 'self-mark') {
          if (entry.revealed && entry.correct === null) {
            entry.correct = el.getAttribute('data-value') === '1';
            entry.self = true;
            entry.revealed = true;
            if (!isRepeatEntry(entry)) AT.recordAttempt(q, entry.correct, entry.selected);
            if (memo) memoAnswer(q, entry, entry.correct);
            persist();
            renderInto(false);
          }
        } else if (action === 'finish') {
          const unanswered = qs.filter((item) => {
            const r = session.results[item.id];
            return !r || !r.selected.length;
          }).length;
          confirmDialog({
            title: 'Завершить экзамен?',
            text: unanswered ? 'Без ответа осталось вопросов: ' + unanswered + '. Они будут засчитаны как ошибки.' : 'Все вопросы отвечены. Покажем результат.',
            confirm: 'Завершить',
          }).then((ok) => {
            if (checkDeadline()) return;
            if (ok) finishUp();
          });
        } else if (action === 'exit') {
          // Выход к настройкам без сброса: сессия остаётся активной, к ней можно
          // вернуться баннером «Продолжить». Сброс — через начало новой тренировки.
          AT.go(isExam ? '#/exam' : '#/train');
        }
      });
    };

    return { title: isExam ? 'Экзамен' : 'Тренировка', html: '<div class="view"></div>', mount, bare: true, stats };
  };

  /* ----------------------------------------------------------------- итоги */

  // «Шахматы»: модель для анализа партии — ходы в порядке теста, варианты в показанном порядке.
  function chessReviewHtml(session, qs, actions) {
    const C = window.MedzoChess, R = window.MedzoChessReview;
    if (!C || !R || !C.active()) return '';
    const moves = qs.map((q) => ({ q, r: session.results[q.id], answer: AT.keyApi.forQuestion(q) }))
      .filter((x) => x.r && x.r.move && x.answer && C.MOVES[x.r.move])
      .map(({ q, r, answer }) => ({
        qid: q.id, num: q.num, text: q.text, move: r.move,
        best: inDisplayOrder(session, q, answer.answers).map((i) => displayNumber(session, q, i)).join(', '),
        options: AT.optionOrder(session, q).map((idx, pos) => ({ number: pos + 1, text: q.options[idx - 1], correct: answer.answers.indexOf(idx) !== -1, selected: (r.selected || []).indexOf(idx) !== -1 })),
      }));
    if (!moves.length) return '';
    const full = AT.baseShortLabel ? AT.baseShortLabel(AT.colloquium) : (AT.colloquium.name || 'Тест');
    return R.html({ moves, player: 'Вы', opponent: full.split(' · ')[0] || 'Тест', opponentFull: full, actions });
  }

  views.summary = function () {
    const state = AT.getState();
    const session = state.session;
    if (!session || !session.finished) {
      return {
        title: 'Итоги',
        html: '<div class="view">' + emptyState('flag', 'Итогов пока нет', 'Завершите тренировку или экзамен, чтобы увидеть результат.',
          '<a class="btn btn--primary" href="#/train">Начать тренировку</a>') + '</div>',
      };
    }

    const qs = AT.sessionQuestions(session);
    const stats = AT.sessionStats(session);
    const isExam = session.mode === 'exam';
    const duration = Math.round((session.finishedAt - session.startedAt) / 1000);
    const ungraded = qs.filter((q) => {
      const r = session.results[q.id];
      return !r || r.correct === null || r.correct === undefined;
    });
    const ungradedWithAnswers = ungraded.filter((q) => {
      const r = session.results[q.id];
      return r && r.selected && r.selected.length;
    });
    const wrongQs = qs.filter((q) => {
      const r = session.results[q.id];
      return !r || r.correct === false || r.correct === null;
    });

    const scorePct = utils.pct(stats.correct, stats.answered);
    // Режим заучивания: сколько выучено и какие вопросы дались труднее всего.
    const memo = session.memo && window.MedzoMemorize && window.MedzoMemorize.valid(session.memo) ? window.MedzoMemorize.stats(session.memo) : null;
    const hardIds = memo ? memo.hard.filter((id) => qs.some((q) => q.id === id)) : [];

    const actions = (memo ? (hardIds.length ? '<button class="btn btn--primary" data-action="retry-hard">' + icon('refresh') + 'Заучить трудные ещё раз (' + hardIds.length + ')</button>' : '')
        : wrongQs.length ? '<button class="btn btn--primary" data-action="retry-wrong">' + icon('refresh') + 'Разобрать ' + wrongQs.length + '</button>' : '') +
      '<button class="btn btn--ghost" data-action="retry-all">' + icon('play') + 'Пройти заново</button>' +
      '<a class="btn btn--ghost" href="#/">На главную</a>';
    // «Шахматы»: вместо шапки и карточек — анализ партии как на chess.com (js/chess-review.js).
    const chessReview = chessReviewHtml(session, qs, actions);

    let html = '<div class="view view--summary' + (chessReview ? ' view--chess-review' : '') + '">';
    if (chessReview) html += chessReview;
    else html += '<section class="result-hero' + (isExam ? ' result-hero--exam' : '') + '">' +
      '<div class="result-hero__ring">' + ring(scorePct, 156, stats.answered ? scorePct + '%' : '—', isExam ? 'результат' : 'верных') + '</div>' +
      '<div class="result-hero__body">' +
      '<span class="eyebrow"><span class="eyebrow__dot"></span>' + (isExam ? 'Экзамен завершён' : 'Тренировка завершена') + '</span>' +
      '<h1>' + (stats.answered ? resultTitle(scorePct, isExam) : 'Результат ещё не оценён') + '</h1>' +
      '<p>' + stats.correct + ' из ' + stats.answered + ' оценённых вопросов верно' + (ungraded.length ? ' · без оценки: ' + ungraded.length : '') +
      (duration ? ' · ' + utils.formatDuration(duration) : '') +
      (session.selfCheck || stats.self ? ' · с самопроверкой' : '') + '</p>' +
      '<div class="result-hero__actions">' + actions +
      '</div></div></section>';

    if (!chessReview) html += '<div class="stat-grid stat-grid--compact">' +
      statCard('Верно', stats.correct, 'вопросов', 'check') +
      statCard('Ошибки', stats.wrong, 'вопросов', 'x') +
      statCard('Точность', stats.answered ? stats.accuracy + '%' : '—', 'по оценённым вопросам', 'target') +
      statCard('Время', duration ? utils.formatDuration(duration) : '—', isExam && session.limitSeconds ? 'лимит ' + utils.formatDuration(session.limitSeconds) : 'без лимита', 'clock') +
      '</div>';

    if (memo) {
      html += '<div class="game-result memo-result"><div><strong>Заучивание</strong><span>Выучено ' + memo.learned + ' из ' + (session.memo.total || qs.length) +
        ' · повторов: ' + memo.repeats + (qs.length > memo.learned ? ' · не доучены: ' + (qs.length - memo.learned) : '') + '</span></div><p>Точность и статистика — по первому ответу на каждый вопрос.' +
        (hardIds.length ? ' Труднее всего: ' + hardIds.slice(0, 3).map((id) => '№ ' + esc(dataset.byId.get(id).num)).join(', ') + '.' : '') + '</p></div>';
    }

    if (AT.game && session.game) {
      const game = AT.game.sessionGame(session);
      const sign = n => (n > 0 ? '+' : '') + n;
      html += '<div class="game-result"><div><strong>Игровой результат</strong><span>Валюта: ' + sign(game.coinsChange) + ' · Рейтинг: ' + sign(game.ratingChange) + '</span></div>' +
        (isExam ? '<p>Начислено за ответы: ' + game.coinsEarned + ' валюты и ' + game.ratingEarned + ' рейтинга; штраф за ошибки: −' + game.coinsPenalty + ' и −' + game.ratingPenalty + '. Баланс и рейтинг не опускаются ниже нуля.</p>' : '') +
        (session.memo ? '<p>+' + (game.coinsEarned - game.learnCoins) + ' валюты за ответы' +
          (game.learnedCount ? ' · +' + game.learnCoins + ' валюты за выучивание (' + game.learnedCount + ' ' + utils.plural(game.learnedCount, 'вопрос', 'вопроса', 'вопросов') + ')' : '') + '.</p>' : '') +
        (game.germsPopped ? '<p>Микробы: ' + game.germsPopped + ' · +' + game.germCoins + ' валюты.</p>' : '') +
        (game.hintsUsed || game.bonusUsed ? '<p>Использованы усиления' + (game.hintsUsed ? ': подсказок — ' + game.hintsUsed : '') + (game.bonusUsed ? ' · ' + game.bonusEffects.map(effect => effect === 'currency' ? '×2 валюта' : '×2 рейтинг').join(', ') : '') + '.</p>' : '') + '</div>';
    }

    if (ungraded.length) {
      html += '<div class="banner banner--info"><span class="banner__icon">' + icon('info') + '</span>' +
        '<span class="banner__body"><strong>' + ungraded.length + ' ' + utils.plural(ungraded.length, 'вопрос', 'вопроса', 'вопросов') + ' без оценки</strong>' +
        '<span>Отметьте, ответили ли вы верно — так они попадут в статистику.</span></span></div>';
    }

    if (isExam && session.sectionOf) {
      const groups = new Map();
      qs.forEach((q) => {
        const title = session.sectionOf[q.id] || 'Без раздела';
        if (!groups.has(title)) groups.set(title, { total: 0, correct: 0 });
        const g = groups.get(title);
        g.total += 1;
        const r = session.results[q.id];
        if (r && r.correct === true) g.correct += 1;
      });
      html += '<section class="section"><div class="section__head"><h2>По разделам экзамена</h2></div>' +
        '<div class="topic-progress">' +
        [...groups.entries()].map(([title, g]) =>
          '<div class="tp-row">' +
          '<div class="tp-row__head"><span class="tp-row__name">' + esc(title) + '</span>' +
          '<span class="tp-row__num">' + g.correct + ' / ' + g.total + '</span></div>' +
          progressBar(utils.pct(g.correct, g.total)) +
          '</div>').join('') +
        '</div></section>';
    }

    html += '<section class="section"><div class="section__head"><h2>Разбор</h2>' +
      '<span class="section__hint">' + qs.length + ' ' + utils.plural(qs.length, 'вопрос', 'вопроса', 'вопросов') + '</span></div>' +
      '<div class="review-list">';

    qs.forEach((q, i) => {
      const r = session.results[q.id] || { selected: [], correct: null };
      const answer = keyApi.forQuestion(q);
      const topic = dataset.topic(q.topic);
      const status = r.correct === true ? 'ok' : r.correct === false ? 'bad' : 'unknown';
      const icons = { ok: icon('check'), bad: icon('x'), unknown: icon('info') };
      const C = window.MedzoChess;
      const moveMark = C && C.active() && r.move ? C.markHtml(r.move, true) : '';

      html += '<details class="review review--' + status + '">' +
        '<summary>' +
        '<span class="review__num">' + (i + 1) + '</span>' +
        '<span class="review__text">' + esc(q.text) + '</span>' +
        moveMark +
        '<span class="review__status">' + icons[status] + '</span>' +
        '</summary>' +
        '<div class="review__body">' +
        '<div class="review__meta"><span class="badge badge--soft">' + esc((session.sectionOf && session.sectionOf[q.id]) || topic.title) + '</span>' +
        '<span class="badge">№ ' + esc(q.num) + '</span>' + keyWarningBadge(q) + favoriteButton(q) + reportButton(q) + '</div>' +
        '<div class="review__cols">' +
        '<div><span class="feedback__label">Правильный ответ</span>' +
        (answer
          ? '<ul class="review__answers">' + inDisplayOrder(session, q, answer.answers).map((idx) => '<li class="is-correct">' + displayNumber(session, q, idx) + '. ' + esc(q.options[idx - 1]) + '</li>').join('') + '</ul>'
          : '<p class="muted">Ключа нет — вопрос в режиме самопроверки</p>') +
        '</div>' +
        '<div><span class="feedback__label">Ваш ответ</span>' +
        (r.selected && r.selected.length
          ? '<ul class="review__answers">' + inDisplayOrder(session, q, r.selected).map((idx) => '<li class="' + (answer && answer.answers.indexOf(idx) !== -1 ? 'is-ok' : answer ? 'is-bad' : '') + '">' +
            displayNumber(session, q, idx) + '. ' + esc(q.options[idx - 1]) + '</li>').join('') + '</ul>'
          : '<p class="muted">Нет ответа</p>') +
        '</div></div>' +
        (r.correct === null || r.correct === undefined
          ? '<div class="review__self"><span class="muted small">Ваша оценка:</span>' +
            '<button class="btn btn--sm btn--success-ghost" data-action="mark-self" data-qid="' + q.id + '" data-value="1">' + icon('check') + 'Верно</button>' +
            '<button class="btn btn--sm btn--danger-ghost" data-action="mark-self" data-qid="' + q.id + '" data-value="0">' + icon('x') + 'Ошибся</button>' +
            '</div>'
          : '') +
        commentField(q) + '</div></details>';
    });

    html += '</div></section></div>';
    return { title: 'Итоги', html, mount: mountSummary };
  };

  function resultTitle(pct, isExam) {
    if (pct >= 90) return 'Отличный результат';
    if (pct >= 75) return isExam ? 'Экзамен сдан уверенно' : 'Хороший прогресс';
    if (pct >= 50) return 'Есть над чем поработать';
    return 'Стоит повторить материал';
  }

  function mountSummary(root) {
    const host = root.querySelector('.view--summary');
    if (!host) return;
    mountAnnotations(host);
    if (window.MedzoChessReview) window.MedzoChessReview.mount(host, AT.onCleanup);
    host.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const action = el.getAttribute('data-action');
      const session = AT.getState().session;
      if (!session) return;

      if (action === 'mark-self') {
        const qid = el.getAttribute('data-qid');
        const value = el.getAttribute('data-value') === '1';
        const q = AT.dataset.byId.get(qid);
        const entry = session.results[qid] || (session.results[qid] = { selected: [], revealed: true, correct: null, self: true });
        if (entry.correct === null || entry.correct === undefined) {
          entry.correct = value;
          entry.self = true;
          AT.recordAttempt(q, value, entry.selected);
          const rec = AT.getState().sessions.find((item) => item.id === session.id);
          if (rec) {
            const fresh = AT.sessionStats(session);
            rec.correct = fresh.correct;
            rec.answered = fresh.answered;
            rec.accuracy = fresh.accuracy;
          }
          AT.save(true);
          AT.rerender();
        }
      } else if (action === 'retry-wrong' || action === 'retry-all' || action === 'retry-hard') {
        const all = AT.sessionQuestions(session);
        const memorize = !!session.memo;
        const hard = memorize && window.MedzoMemorize ? window.MedzoMemorize.stats(session.memo).hard : [];
        const ids = action === 'retry-all'
          ? all.map((q) => q.id)
          : action === 'retry-hard' ? all.filter((q) => hard.includes(q.id)).map((q) => q.id)
          : all.filter((q) => {
            const r = session.results[q.id];
            return !r || r.correct !== true;
          }).map((q) => q.id);
        if (!ids.length) return;
        AT.startSession({
          mode: 'train',
          ids: utils.shuffle(ids),
          scope: 'review',
          topicIds: session.topicIds,
          memorize,
          label: 'Разбор: ' + (session.label || 'сессия'),
        });
        AT.go('#/run');
      }
    });
  }

  views.questionCard = questionCard;
  views.mountSetup = mount;
})();
