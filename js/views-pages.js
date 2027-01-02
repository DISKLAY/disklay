/* ============================================================================
   views-pages.js — портфель, статистика, ключ ответов, настройки
   ========================================================================== */
(function () {
  'use strict';

  const AT = window.AT;
  const { utils, dataset, keyApi, analytics } = AT;
  const { icon, progressBar, ring, emptyState, toast, confirmDialog, keyWarning, keyWarningBadge } = AT.ui;
  const esc = utils.esc;
  const views = (AT.views = AT.views || {});

  const uiState = (AT.uiState = AT.uiState || {
    keySearch: '',
    keyFilter: 'all',
    lastImport: '',
    keyByPosition: false,
    keySectionOpen: false,
  });

  /* Портфель — обзор избранного из всех локальных баз. */
  views.portfolio = function () {
    const groups = AT.portfolio.allFavorites();
    const count = groups.reduce((n, group) => n + group.questions.length, 0);
    let html = '<div class="view view--portfolio"><div class="page-head"><h1>Портфель избранного</h1>' +
      '<p>Все отмеченные вопросы на этом устройстве, сгруппированные по базам. Варианты показаны в исходном порядке.</p></div>';
    if (!count) html += emptyState('star', 'Портфель пока пуст', 'Отметьте вопрос звёздочкой во время тренировки или в разборе.', '<a class="btn btn--primary" href="#/train">К тренировке</a>');
    else {
      html += '<p class="portfolio-total">Всего вопросов: <strong>' + count + '</strong></p>';
      groups.forEach(({module, questions}) => {
        const title = (module.faculty ? module.faculty + ' · ' : '') + (module.kind === 'credit' ? 'Зачёт' : 'Коллоквиум ' + (module.number || module.id)) + ' · ' + module.name;
        html += '<section class="portfolio-group"><div class="section__head"><h2>' + esc(title) + '</h2><span class="badge badge--soft">' + questions.length + '</span></div>';
        if (module.id === AT.colloquium.id) html += '<p class="muted small">Текущая база · <a class="link" href="#/train?scope=all&amp;favorites=1">Тренировать избранное по темам</a></p>';
        // База меняется только в разделе «Базы» — здесь лишь подсказка, где это сделать.
        else html += '<p class="muted small">Другая база · тренировать можно после выбора в <a class="link" href="#/tests">«Базах»</a></p>';
        html += '<div class="portfolio-list">';
        questions.forEach(({question:q, comment}) => {
          const topic = (module.topics || []).find(t => t.id === q.topic);
          html += '<details class="portfolio-item"><summary><span class="badge">№ ' + esc(q.num) + '</span><span class="portfolio-item__text">' + esc(q.text) + '</span>' + keyWarningBadge(q, module) + icon('chevronDown') + '</summary>' +
            '<div class="portfolio-item__body"><p class="muted small">' + esc(topic ? topic.title : '') + '</p>' +
            '<ol class="portfolio-options">' + q.options.map(opt => '<li>' + esc(opt) + '</li>').join('') + '</ol>' +
            (comment ? '<div class="portfolio-comment"><strong>Личный комментарий</strong><p>' + esc(comment) + '</p></div>' : '') +
            '<button class="btn btn--sm btn--ghost" data-action="remove-favorite" data-module="' + esc(module.id) + '" data-qid="' + esc(q.id) + '">' + icon('star') + 'Убрать из избранного</button></div></details>';
        });
        html += '</div></section>';
      });
    }
    html += '</div>';
    const mount = root => {
      const view = root.querySelector('.view--portfolio');
      view.addEventListener('click', e => {
        const el = e.target.closest('[data-action]');
        if (!el) return;
        const action = el.getAttribute('data-action'), id = el.getAttribute('data-module');
        if (action === 'remove-favorite') {
          if (AT.portfolio.removeFavorite(id, el.getAttribute('data-qid'))) { AT.rerender(); toast('Вопрос убран из избранного'); }
          else toast('Не удалось сохранить изменение', 'warn');
        }
      });
    };
    return {title: 'Портфель избранного', html, mount};
  };

  // Shared invitation on each subject's main screen. Participation remains opt-in.
  AT.leaderboardInviteMarkup = function (subject) {
    const ratingHref = window.MedzoNav && window.MedzoNav.isNew() ? '#/rating' : subject === 'histology' ? '#/histology?section=stats&rating=1' : '#/stats?rating=1';
    return '<section class="rating-invite" data-rating-invite aria-label="Общий рейтинг">' +
      '<span class="rating-invite__icon" aria-hidden="true">' + icon('stats') + '</span>' +
      '<div class="rating-invite__body">' +
      '<div data-if-signed-out><h2>Присоединяйтесь к общему рейтингу</h2>' +
      '<p>Войдите или создайте аккаунт, чтобы сохранить прогресс и по желанию участвовать в рейтинге. Имя выбираете вы, фото — только с вашего согласия. Учитываются очки анатомии.</p>' +
      '<div class="rating-invite__actions"><a class="btn btn--primary" href="#/profile">Войти или зарегистрироваться</a>' +
      '<a class="btn btn--ghost" href="' + ratingHref + '">О рейтинге</a></div></div>' +
      '<div data-if-signed-in hidden><h2>Общий рейтинг</h2>' +
      '<p>Посмотрите рейтинг или выберите имя для участия. Участие добровольное; фото показывается только по вашему выбору. Учитываются очки анатомии.</p>' +
      '<div class="rating-invite__actions"><a class="btn btn--primary" href="' + ratingHref + '">Открыть рейтинг</a></div></div>' +
      '</div></section>';
  };
  AT.focusLeaderboard = function (root) {
    const target = root.querySelector('[data-leaderboard]');
    if (!target) return;
    requestAnimationFrame(() => { if (!target.isConnected) return; target.focus({preventScroll:true}); target.scrollIntoView({block:'start'}); });
  };

  AT.leaderboardMarkup = function () {
    return '<section class="card card--pad leaderboard" data-leaderboard tabindex="-1"><h2 class="card__title">Общий рейтинг пользователей</h2>' +
      '<div class="leaderboard__personal"><span>Ваш рейтинг на устройстве</span><strong>' + (AT.game ? AT.game.totalRating().toLocaleString('ru-RU') : '0') + '</strong><small>Сумма очков анатомических баз</small></div>' +
      '<p class="muted small">Участие добровольное. Имя, рейтинг и, по желанию, фото будут видны другим пользователям. Учитываются очки, сохранённые в облаке. Результаты начисляются в браузере и сервером не проверяются.</p>' +
      '<div data-leaderboard-signed-out><p>Войдите в аккаунт, чтобы посмотреть таблицу и участвовать.</p><a class="btn btn--ghost" href="#/profile">Войти в профиль</a></div>' +
      '<div data-leaderboard-signed-in hidden><form data-leaderboard-form><label>Имя в рейтинге <input type="text" name="leaderboard-name" maxlength="48" required autocomplete="nickname" placeholder="Имя или никнейм"></label>' +
      '<label class="leaderboard__photo"><input type="checkbox" name="leaderboard-photo"> Показывать моё фото</label><div class="profile-photo__actions">' +
      '<button class="btn btn--primary" type="submit" data-leaderboard-save>Участвовать</button><button class="btn btn--ghost" type="button" data-leaderboard-leave hidden>Выйти из рейтинга</button></div></form>' +
      '<p class="muted small" data-leaderboard-status role="status" aria-live="polite"></p><ol class="leaderboard__list" data-leaderboard-list></ol></div></section>';
  };

  /* ------------------------------------------------------------ статистика */

  views.stats = function (params) {
    const overall = analytics.overall();
    const topics = analytics.byTopic().filter((t) => t.total > 0);
    const sessions = AT.getState().sessions;
    const keyed = keyApi.count();
    const best = topics.slice().sort((a, b) => b.accuracy - a.accuracy)[0];
    const worst = topics.filter((t) => t.attempts > 0).sort((a, b) => a.accuracy - b.accuracy)[0];

    let html = '<div class="view">';
    html += '<div class="page-head"><h1>Статистика</h1><p>Прогресс по всему банку и по каждой теме.</p></div>';

    html += '<div class="stat-grid">' +
      card('Освоено', overall.mastered + '<small>/' + overall.total + '</small>', 'два верных ответа подряд', 'sparkles') +
      card('Изучено', overall.started + '<small>/' + overall.total + '</small>', 'вопросов открыто', 'book') +
      card('Точность', overall.accuracy + '%', 'всего ' + overall.attempts + ' ' + utils.plural(overall.attempts, 'ответ', 'ответа', 'ответов'), 'target') +
      card('Ключ', utils.pct(keyed, overall.total) + '%', keyed + ' из ' + overall.total + ' вопросов', 'key') +
      '</div>';

    if (!window.MedzoNav || !window.MedzoNav.isNew()) html += AT.leaderboardMarkup();
    html += '<div class="split">';
    // Ошибки по темам — для кнопок «Разобрать ошибки» у каждой темы.
    const mistakesByTopic = new Map();
    analytics.mistakes().forEach((q) => mistakesByTopic.set(q.topic, (mistakesByTopic.get(q.topic) || 0) + 1));
    html += '<section class="card card--pad"><h2 class="card__title">Прогресс по темам</h2><div class="topic-progress">';
    topics.forEach((t) => {
      const topicMistakes = mistakesByTopic.get(t.topic.id) || 0;
      html += '<div class="tp-row">' +
        '<div class="tp-row__head"><a href="#/train?topic=' + t.topic.id + '" class="tp-row__name">' + esc(t.topic.title) + '</a>' +
        '<span class="tp-row__num">' + t.mastered + '/' + t.total + '</span></div>' +
        progressBar(t.mastery, t.mastery >= 70 ? 'ok' : t.mastery >= 30 ? 'mid' : 'low') +
        '<div class="tp-row__meta"><span>изучено ' + t.started + '</span>' +
        (topicMistakes ? '<button type="button" class="tp-row__mistakes" data-action="train-mistakes" data-topic="' + esc(t.topic.id) + '">Разобрать ошибки (' + topicMistakes + ')</button>' : '') +
        '<span>точность ' + (t.attempts ? t.accuracy + '%' : '—') + '</span></div>' +
        '</div>';
    });
    html += '</div></section>';

    html += '<section class="card card--pad"><h2 class="card__title">Что дальше</h2>';
    if (!overall.attempts) {
      html += '<p class="muted">Данных пока нет. Начните с тренировки — статистика появится сразу.</p>' +
        '<a class="btn btn--primary btn--block" href="#/train">Начать тренировку</a>';
    } else {
      html += '<div class="insight">' + icon('sparkles') + '<div><strong>Сильная тема</strong><span>' +
        esc(best ? best.topic.title : '—') + (best && best.attempts ? ' · ' + best.accuracy + '%' : ' · ещё нет данных') + '</span></div></div>';
      if (worst) {
        html += '<div class="insight insight--warn">' + icon('flag') + '<div><strong>Слабое место</strong><span>' +
          esc(worst.topic.title) + ' · ' + worst.accuracy + '%</span></div></div>' +
          '<a class="btn btn--ghost btn--block" href="#/train?topic=' + worst.topic.id + '">Повторить тему</a>';
      }
      // Разбор — ровно тех вопросов, что сейчас в ошибках, без добора из «Умной очереди».
      const mistakes = analytics.mistakes().length;
      if (mistakes) html += '<button type="button" class="btn btn--ghost btn--block" data-action="train-mistakes">Разобрать ошибки (' + mistakes + ')</button>';
    }
    html += '</section></div>';

    if (sessions.length) {
      html += '<section class="section"><div class="section__head"><h2>История</h2>' +
        '<span class="section__hint">' + sessions.length + ' ' + utils.plural(sessions.length, 'запись', 'записи', 'записей') + '</span></div>' +
        '<div class="history">' + sessions.map((s) =>
          '<div class="history__row">' +
          '<span class="history__badge history__badge--' + s.mode + '">' + icon(s.mode === 'exam' ? 'exam' : 'train') + '</span>' +
          '<div class="history__main"><strong>' + (s.mode === 'exam' ? 'Экзамен' : 'Тренировка') + '</strong>' +
          '<span>' + esc(utils.formatDate(s.date)) + ' · ' + esc(s.label || 'Все темы') + ' · ' + utils.formatDuration(s.duration) + (s.assisted ? ' · с усилениями' : '') + '</span></div>' +
          '<div class="history__bar">' + progressBar(s.accuracy, s.accuracy >= 70 ? 'ok' : s.accuracy >= 40 ? 'mid' : 'low') + '</div>' +
          '<div class="history__score"><strong>' + s.correct + '/' + s.total + '</strong><span>' + s.accuracy + '%</span></div>' +
          '</div>').join('') + '</div></section>';
    }

    html += '<div class="page-actions"><button class="btn btn--ghost btn--danger" data-action="reset-progress">' +
      icon('trash') + 'Сбросить статистику</button></div></div>';

    const mount = (root) => {
      const leaderboard = root.querySelector('[data-leaderboard]');
      if (leaderboard && window.MedzoStudySync) window.MedzoStudySync.mountLeaderboard(leaderboard);
      if (params && params.rating === '1') AT.focusLeaderboard(root);
      // Слушатель на самой странице, а не на общем #app: иначе он копится при каждом заходе.
      root.querySelector('.view').addEventListener('click', (e) => {
        const train = e.target.closest('[data-action="train-mistakes"]');
        if (train) {
          // Без темы — все ошибки базы, с темой — только её ошибки.
          const topicId = train.getAttribute('data-topic');
          const topic = topicId ? topics.find((t) => t.topic.id === topicId) : null;
          const ids = analytics.mistakes().filter((q) => !topicId || q.topic === topicId).map((q) => q.id);
          if (!ids.length) return;
          const ask = AT.currentSession() ? confirmDialog({ title: 'Начать тест заново?', text: 'Незаконченный тест будет сброшен. Ответы, которые уже засчитаны, останутся в статистике.', confirm: 'Начать заново', danger: true }) : Promise.resolve(true);
          ask.then((ok) => {
            if (!ok) return;
            AT.startSession({ mode: 'train', ids: utils.shuffle(ids), scope: 'review', topicIds: topic ? [topicId] : ['all'], label: 'Разбор ошибок' + (topic ? ' · ' + topic.topic.title : '') });
            AT.go('#/run');
          });
          return;
        }
        const el = e.target.closest('[data-action="reset-progress"]');
        if (!el) return;
        confirmDialog({
          title: 'Сбросить статистику?',
          text: 'Статистика, история, ошибки и рейтинг этой базы будут удалены. Общий кошелёк, избранное, комментарии, достижения, оформления и ключ ответов останутся.',
          confirm: 'Сбросить',
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          AT.resetProgress();
          toast('Статистика сброшена');
          AT.rerender();
        });
      });
    };

    return { title: 'Статистика', html, mount };
  };

  function card(label, value, sub, iconName) {
    return '<div class="stat-card"><span class="stat-card__icon">' + icon(iconName) + '</span>' +
      '<span class="stat-card__label">' + esc(label) + '</span>' +
      '<strong class="stat-card__value">' + value + '</strong>' +
      '<span class="stat-card__sub">' + esc(sub) + '</span></div>';
  }

  /* ----------------------------------------------------------- ключ ответов */

  function findKeyItems() {
    const search = uiState.keySearch.trim().toLowerCase();
    const filter = uiState.keyFilter;

    let list = dataset.questions.slice();
    if (search) {
      list = list.filter((q) =>
        q.text.toLowerCase().indexOf(search) !== -1 ||
        String(q.num).toLowerCase().indexOf(search) !== -1 ||
        q.options.some((o) => o.toLowerCase().indexOf(search) !== -1)
      );
    }
    if (filter === 'empty') list = list.filter((q) => !keyApi.has(q));
    if (filter === 'filled') list = list.filter((q) => keyApi.has(q));
    if (filter === 'flagged') list = list.filter((q) => !!keyWarning(q));
    if (filter === 'suspicious') {
      list = list.filter((q) => {
        const a = keyApi.forQuestion(q);
        return a && a.answers.length === q.options.length;
      });
    }

    return list;
  }

  function renderKeyItems(list) {
    let html = '';
    if (!list.length) {
      html += '<p class="muted center">Ничего не найдено.</p>';
    }
    list.forEach((q) => {
      const answer = keyApi.forQuestion(q);
      const topic = dataset.topic(q.topic);
      html += '<article class="key-item" data-qid="' + q.id + '">' +
        '<div class="key-item__head"><span class="badge">№ ' + esc(q.num) + '</span>' +
        '<span class="badge badge--soft">' + esc(topic.title) + '</span>' +
        keyWarningBadge(q) +
        (answer ? '<span class="badge badge--ok">' + (answer.source === 'local' ? 'мой ответ' : 'из базы') + '</span>'
          : '<span class="badge badge--muted">нет ответа</span>') +
        '<button type="button" class="key-reset" data-action="key-reset" data-qid="' + q.id + '"' + (answer && answer.source === 'local' ? '' : ' hidden') + '>Вернуть исходный</button></div>' +
        '<p class="key-item__text">' + esc(q.text) + '</p>' +
        (keyWarning(q) ? '<p class="key-warning">' + esc(keyWarning(q)) + '</p>' : '') +
        '<div class="key-item__options">' +
        q.options.map((opt, i) => {
          const on = answer && answer.answers.indexOf(i + 1) !== -1;
          return '<button type="button" class="opt-toggle' + (on ? ' is-on' : '') + '" data-action="key-toggle" data-qid="' + q.id + '" data-index="' + (i + 1) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
            '<span class="opt-toggle__key">' + (i + 1) + '</span><span>' + esc(opt) + '</span></button>';
        }).join('') +
        '</div></article>';
    });
    return html;
  }

  // Ключ ответов — часть настроек; отдельной страницы больше нет.
  function keySection() {
    const total = dataset.total;
    const keyed = keyApi.count();
    const pct = utils.pct(keyed, total);
    const filter = uiState.keyFilter;
    const list = findKeyItems();

    let html = '';
    html += '<p class="muted small">' + (AT.colloquium.hasBaseKey === false ? 'Ключ ответов пока не предоставлен. Найдите вопрос ниже и отметьте правильные варианты нажатием; до этого доступна самооценка.' : 'Найдите вопрос ниже и нажмите на правильные варианты. Выбранные варианты выделены; изменения сохраняются для этой базы.') + '</p>';

    html += '<div class="key-status">' +
      ring(pct, 96, pct + '%', 'заполнено') +
      '<div class="key-status__info"><strong>' + keyed + ' из ' + total + '</strong>' +
      '<span>' + (keyed === total ? 'Ключ полный — проверка работает автоматически.' :
        keyed ? 'Вопросы без ключа проверяются самооценкой.' : 'Ключа нет: вопросы доступны в режиме самооценки.') + '</span>' +
      '<button class="btn btn--sm btn--ghost" data-action="clear-key"' + (Object.keys(AT.getState().key).length ? '' : ' hidden') + '>' + icon('refresh') + (AT.colloquium.hasBaseKey === false ? 'Удалить свои ответы' : 'Вернуть исходный ключ') + '</button>'  +
      '</div></div>' +
      (keyApi.count() === total && AT.colloquium.hasBaseKey !== false
        ? '<p class="key-source">' + icon('info') + '<span>Ключ загружен из базы теста: верные варианты отмечены в PDF ' + (AT.colloquium.keyMark === 'галочками' ? 'галочками' : 'подсветкой') + '. ' +
          'Если ответ кажется спорным — снимите или поставьте галочку ниже, ваша правка будет главнее базы.' + (AT.colloquium.keyNote ? ' ' + esc(AT.colloquium.keyNote) : '') + '</span></p>'
        : '');

    let advanced = '<details class="key-advanced"' + (uiState.keyAdvancedOpen ? ' open' : '') + '><summary>Импорт, экспорт и нумерация</summary><div class="split split--key">';

    advanced += '<section class="card card--pad">' +
      '<h2 class="card__title">' + icon('upload') + 'Импорт</h2>' +
      '<p class="muted small">Вставьте ключ в любом удобном виде:</p>' +
      '<pre class="code-hint">1: 1, 2, 4\n2: 1 2 3 4\n3 — а, в, д\n4 = 135\n{"5": [1, 3]}</pre>' +
      '<textarea class="textarea" id="keyInput" rows="6" placeholder="1: 1, 3&#10;2: 1, 2, 3, 4&#10;..."></textarea>' +
      '<label class="check-row"><input type="checkbox" data-action="key-by-position"' + (uiState.keyByPosition ? ' checked' : '') + '>' +
      '<span>Нумерация по порядку (1…' + total + '), а не по номерам из PDF</span></label>' +
      '<div class="card__actions">' +
      '<button class="btn btn--primary" data-action="import-key">' + icon('upload') + 'Импортировать</button>' +
      '<label class="btn btn--ghost btn--file">' + icon('book') + 'Из файла' +
      '<input type="file" accept=".txt,.json,.csv" data-action="key-file"></label>' +
      '</div>' +
      '<div id="importResult">' + (uiState.lastImport || '') + '</div>' +
      '</section>';

    advanced += '<section class="card card--pad">' +
      '<h2 class="card__title">' + icon('download') + 'Экспорт</h2>' +
      '<p class="muted small">Выгрузите текущий ключ, чтобы передать его или сохранить копию.</p>' +
      '<div class="card__actions card__actions--col">' +
      '<button class="btn btn--ghost" data-action="copy-key">' + icon('copy') + 'Скопировать текстом</button>' +
      '<button class="btn btn--ghost" data-action="download-key-txt">' + icon('download') + 'Скачать .txt</button>' +
      '<button class="btn btn--ghost" data-action="download-key-json">' + icon('download') + 'Скачать .json</button>' +
      '<button class="btn btn--ghost" data-action="download-template">' + icon('book') + 'Пустой шаблон для заполнения</button>' +
      '</div>' +
      '<hr class="hr">' +
      '<h2 class="card__title">' + icon('info') + 'Про нумерацию</h2>' +
      '<p class="muted small">' + (AT.colloquium.renumbered ? 'В исходном PDF нумерация повторяется по разделам. Здесь вопросы пронумерованы по порядку; у каждого указаны страница и номер в PDF.' : AT.colloquium.id === '1' ? 'Номера совпадают с PDF. Вопрос № 58 встречается дважды — второй помечен «58а». Вопроса № 92 в файле нет.' : 'Номера вопросов совпадают с исходным PDF.') + '</p>' +
      '</section></div></details>';

    html += advanced;
    html += '<section class="section">' +
      '<div class="section__head"><h2>Задания</h2><span class="section__hint key-list-count" aria-live="polite">' + list.length + ' из ' + total + '</span></div>' +
      '<p class="key-edit-hint">Нажимайте на варианты, чтобы отметить или снять их. При замене единственного ответа сначала отметьте новый, затем снимите старый. Пометки описывают исходный ключ; ваши изменения имеют приоритет.</p>' +
      '<div class="toolbar toolbar--wrap">' +
      '<label class="search"><span class="search__icon">' + icon('search') + '</span>' +
      '<input type="search" placeholder="Поиск по номеру, тексту или варианту" value="' + esc(uiState.keySearch) + '" data-action="key-search"></label>' +
      '<div class="chips chips--sm">' +
      ['all', 'empty', 'filled', 'suspicious', 'flagged'].map((f) =>
        '<button class="chip' + (filter === f ? ' is-active' : '') + '" data-action="key-filter" data-filter="' + f + '">' +
        ({ all: 'Все', empty: 'Без ответа', filled: 'С ответом', suspicious: 'Все варианты', flagged: 'Проверьте ключ' })[f] + '</button>').join('') +
      '</div></div>';

    html += '<div class="key-list">' + renderKeyItems(list) + '</div></section>';

    const mount = (root) => {
      const advancedPanel = root.querySelector('.key-advanced');
      if (advancedPanel) advancedPanel.addEventListener('toggle', () => { uiState.keyAdvancedOpen = advancedPanel.open; });
      root.querySelector('.view').addEventListener('click', (e) => {
        const el = e.target.closest('[data-action]');
        if (!el) return;
        const action = el.getAttribute('data-action');

        if (action === 'key-toggle' || action === 'key-reset') {
          const q = dataset.byId.get(el.getAttribute('data-qid'));
          if (!q) return;
          if (action === 'key-reset') keyApi.clear(q);
          else {
            const idx = parseInt(el.getAttribute('data-index'), 10);
            const current = keyApi.forQuestion(q);
            const answers = current ? current.answers.slice() : [];
            const pos = answers.indexOf(idx);
            if (pos === -1) answers.push(idx);
            else answers.splice(pos, 1);
            keyApi.set(q, answers);
          }
          if (!AT.save(true)) toast('Не удалось сохранить ключ на устройстве', 'warn');
          const item = el.closest('.key-item');
          const answer = keyApi.forQuestion(q);
          item.querySelectorAll('.opt-toggle').forEach((btn) => {
            const index = parseInt(btn.getAttribute('data-index'), 10);
            const on = !!answer && answer.answers.indexOf(index) !== -1;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-pressed', String(on));
          });
          const badges = item.querySelector('.key-item__head');
          const old = badges.querySelector('.badge--ok, .badge--muted');
          if (old) old.remove();
          const span = document.createElement('span');
          span.className = 'badge ' + (answer ? 'badge--ok' : 'badge--muted');
          span.textContent = answer ? (answer.source === 'local' ? 'мой ответ' : 'из базы') : 'нет ответа';
          badges.appendChild(span);
          const reset = badges.querySelector('[data-action="key-reset"]');
          if (reset) reset.hidden = !(answer && answer.source === 'local');
          updateKeyStatus(root);
        } else if (action === 'key-filter') {
          uiState.keyFilter = el.getAttribute('data-filter');
          AT.rerender();
        } else if (action === 'import-key') {
          const text = (document.getElementById('keyInput') || {}).value || '';
          importKey(text, root);
        } else if (action === 'copy-key') {
          const text = keyApi.exportText() || '';
          if (!text) return toast('Ключ пуст', 'warn');
          copyText(text).then(() => toast('Ключ скопирован'));
        } else if (action === 'download-key-txt') {
          downloadFile('anatomy-key.txt', keyApi.exportText() || '', 'text/plain;charset=utf-8');
        } else if (action === 'download-key-json') {
          const map = keyApi.exportMap();
          downloadFile('anatomy-key.json', JSON.stringify(map, null, 2), 'application/json;charset=utf-8');
        } else if (action === 'download-template') {
          const lines = dataset.questions.map((q) => q.num + ': ');
          downloadFile('anatomy-key-template.txt',
            '# Ключ ответов: номер вопроса — номера верных вариантов\n' + lines.join('\n') + '\n',
            'text/plain;charset=utf-8');
        } else if (action === 'clear-key') {
          confirmDialog({
            title: AT.colloquium.hasBaseKey === false ? 'Удалить свои ответы?' : 'Вернуть исходный ключ?',
            text: AT.colloquium.hasBaseKey === false ? 'Ваши импортированные и отмеченные вручную ответы будут удалены. В этой базе исходного ключа нет.' : 'Ваши импортированные и отмеченные вручную ответы будут удалены. Вернутся ответы из исходной базы; учебный прогресс не изменится.',
            confirm: AT.colloquium.hasBaseKey === false ? 'Удалить' : 'Вернуть ключ',
            danger: true,
          }).then((ok) => {
            if (!ok) return;
            AT.getState().key = {};
            AT.save(true);
            AT.rerender();
            toast(AT.colloquium.hasBaseKey === false ? 'Ваши ответы удалены' : 'Исходный ключ восстановлен');
          });
        }
      });

      const search = root.querySelector('[data-action="key-search"]');
      let searchTimer = null;
      function scheduleSearch() {
        uiState.keySearch = search.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          searchTimer = null;
          const target = root.querySelector('.key-list');
          if (!target) return;
          const matches = findKeyItems();
          target.innerHTML = renderKeyItems(matches);
          const counter = root.querySelector('.key-list-count');
          if (counter) counter.textContent = matches.length + ' из ' + total;
        }, 150);
      }
      if (search) {
        search.addEventListener('input', (event) => {
          uiState.keySearch = search.value;
          if (!event.isComposing) scheduleSearch();
          else clearTimeout(searchTimer);
        });
        search.addEventListener('compositionend', scheduleSearch);
        if (AT.onCleanup) AT.onCleanup(() => clearTimeout(searchTimer));
      }

      const posCheck = root.querySelector('[data-action="key-by-position"]');
      if (posCheck) {
        posCheck.addEventListener('change', () => {
          uiState.keyByPosition = posCheck.checked;
        });
      }

      const file = root.querySelector('[data-action="key-file"]');
      if (file) {
        file.addEventListener('change', () => {
          const f = file.files && file.files[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            const area = document.getElementById('keyInput');
            if (area) area.value = String(reader.result || '');
            importKey(String(reader.result || ''), root);
          };
          reader.readAsText(f, 'utf-8');
        });
      }
    };

    return { html, mount };
  }

  // Совместимость: прежняя страница «Ключ» отдаёт ту же разметку.
  // Переход #/key → #/settings?section=key выполняет app.js.
  views.key = function () {
    const key = keySection();
    return {
      title: 'Ключ ответов',
      html: '<div class="view view--narrow"><section class="card card--pad" id="keySection">' + key.html + '</section></div>',
      mount(root) { key.mount(root); },
    };
  };

  function updateKeyStatus(root) {
    const total = dataset.total;
    const keyed = keyApi.count();
    const pct = utils.pct(keyed, total);
    const ringEl = root.querySelector('.key-status');
    if (!ringEl) return;
    const label = ringEl.querySelector('.ring__label strong');
    if (label) label.textContent = pct + '%';
    const circle = ringEl.querySelector('.ring__value');
    if (circle) {
      const r = parseFloat(circle.getAttribute('r'));
      const c = 2 * Math.PI * r;
      circle.setAttribute('stroke-dashoffset', (c - (pct / 100) * c).toFixed(1));
    }
    const info = ringEl.querySelector('.key-status__info strong');
    if (info) info.textContent = keyed + ' из ' + total;
    const resetAll = ringEl.querySelector('[data-action="clear-key"]');
    if (resetAll) resetAll.hidden = Object.keys(AT.getState().key).length === 0;
  }

  function importKey(text, root) {
    const box = document.getElementById('importResult');
    if (!text.trim()) {
      toast('Вставьте ключ в поле', 'warn');
      return;
    }
    const parsed = AT.keyParser.parse(text, { byPosition: uiState.keyByPosition });
    if (!parsed.entries.length) {
      uiState.lastImport = '<div class="notice notice--bad">' + icon('x') +
        '<div><strong>Не удалось распознать ключ</strong><span>' +
        (parsed.problems.length ? esc(parsed.problems.slice(0, 4).join('; ')) : 'Проверьте формат: «1: 1, 3, 5»') +
        '</span></div></div>';
      if (box) box.innerHTML = uiState.lastImport;
      return;
    }

    let applied = 0;
    const state = AT.getState();
    parsed.entries.forEach((entry) => {
      state.key[entry.num] = entry.answers;
      applied += 1;
    });
    state.keyMeta.updatedAt = Date.now();
    AT.save(true);

    const unknown = [...new Set(parsed.unknownNums)];
    uiState.lastImport = '<div class="notice notice--ok">' + icon('check') +
      '<div><strong>Импортировано: ' + applied + '</strong><span>' +
      (unknown.length ? 'Не найдены номера: ' + esc(unknown.slice(0, 12).join(', ')) + (unknown.length > 12 ? '…' : '') : 'Все номера распознаны') +
      (parsed.problems.length ? '. Замечания: ' + esc(parsed.problems.slice(0, 3).join('; ')) : '') +
      '</span></div></div>';
    toast('Ключ импортирован: ' + applied);
    uiState.keyAdvancedOpen = true;
    uiState.keySectionOpen = true;
    AT.rerender();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    area.remove();
  }

  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* -------------------------------------------------------------- настройки */

  /* Новая навигация: «Профиль» — вход в аккаунт и всё личное: настройки и
     тема, данные и копии, обратная связь, «Сообщество» (на телефоне нижняя
     панель ведёт сюда). В прежней навигации профиль не меняется. */
  function profileLinks() {
    if (!window.MedzoNav || !window.MedzoNav.isNew() || !AT.hubs) return '';
    return AT.hubs.section('Настройки и данные', [
      { id: 'settings', title: 'Настройки', text: 'Тема, правила проверки, ключ ответов, промокод, версия навигации.', icon: 'settings', href: '#/settings' },
      { id: 'data', title: 'Данные', text: 'Выгрузка прогресса и сброс статистики выбранной базы.', icon: 'download', tone: 'teal', href: '#/settings?section=data' },
      { id: 'community', title: 'Сообщество', text: 'Отзывы о преподавателях и общий рейтинг.', icon: 'users', tone: 'violet', href: '#/community' },
      { id: 'feedback', title: 'Обратная связь', text: 'Сообщить об ошибке или предложить идею.', icon: 'flag', tone: 'rose', feedback: 'general' }
    ], 'Учебная копия и синхронизация — в блоке «Вход и синхронизация» выше. Прежнюю навигацию можно вернуть в <a class="link" href="#/settings?section=navigation">настройках</a>.');
  }

  views.profile = function () {
    let html = '<div class="view view--narrow"><div class="page-head"><h1>Профиль</h1></div>';
    html += '<section class="card card--pad" id="studySync"><h2 class="card__title">Вход и синхронизация</h2>' +
      '<p class="muted small">Прогресс, достижения, кошелёк и оформления синхронизируются автоматически. При первом сохранении данные устройства отправятся в пустое облако; при входе в существующий аккаунт загрузится облачная копия. Оценки карточек и билетов первого коллоквиума и оценки миологии синхронизируются отдельно; если версии различаются, выберите нужную в профиле. Не синхронизируются: настройки и текущие сессии.</p>' +
      '<label class="profile-remember" data-if-signed-out><input type="checkbox" data-sync-remember checked><span><strong>Запомнить меня</strong><small>С галочкой — до 90 дней; без неё — в этой вкладке, которую браузер может восстановить после закрытия.</small></span></label>' +
      '<div class="profile-photo" data-if-signed-in hidden><div class="profile-photo__avatar"><img alt="Фото профиля" data-profile-photo hidden><span aria-hidden="true" data-profile-placeholder>☺</span></div>' +
      '<div><strong>Фото профиля</strong><p class="muted small">Фото сохраняется в аккаунте и доступно на других устройствах. JPG, PNG или WebP до 8 МБ; изображение будет обрезано по центру.</p>' +
      '<div class="profile-photo__actions"><label class="btn btn--ghost btn--file">Выбрать фото<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-file></label>' +
      '<button type="button" class="btn btn--ghost" data-sync="photo-delete" data-profile-delete hidden>Удалить фото</button></div>' +
      '<p class="muted small" data-profile-status role="status" aria-live="polite"></p></div></div>' +
      '<div data-if-signed-out class="password-entry"><details><summary>Войти по логину и паролю</summary><form data-password-login><label>Логин<input name="username" autocomplete="username" required minlength="4" maxlength="32" pattern="[A-Za-z0-9_]+"></label><label>Пароль<input type="password" name="password" autocomplete="current-password" required maxlength="72"></label><button type="submit" class="btn btn--primary">Войти</button></form></details>' +
      '<details><summary>Создать аккаунт без почты</summary><p class="muted small">Логин: 4–32 латинские буквы, цифры или _. Пароль: не менее 10 символов. Имя видно в профиле.</p><p class="muted small"><strong>Важно:</strong> привязка Telegram и восстановление пароля пока не доступны. Если забыть пароль, восстановить аккаунт сейчас нельзя. Сохраните пароль в надёжном месте. Парольный и Telegram-аккаунты пока раздельные; их прогресс не объединяется автоматически.</p>' +
      '<form data-password-register><label>Логин<input name="username" autocomplete="username" required minlength="4" maxlength="32" pattern="[A-Za-z0-9_]+"></label><label>Имя или никнейм<input name="nickname" autocomplete="nickname" required maxlength="48"></label><label>Пароль<input type="password" name="password" autocomplete="new-password" required minlength="10" maxlength="72"></label><label>Повторите пароль<input type="password" name="confirmation" autocomplete="new-password" required minlength="10" maxlength="72"></label><button type="submit" class="btn btn--primary">Создать аккаунт</button></form></details></div>' +
      '<p class="profile-account" data-sync-account hidden></p><p class="muted small" data-sync-status role="status" aria-live="polite"></p><div class="card__actions card__actions--col" data-sync-actions></div>' +
      '<div class="card__actions card__actions--col" data-if-signed-out><button type="button" class="btn btn--ghost" data-sync="backup">Скачать учебную копию</button>' +
      '<label class="btn btn--ghost btn--file">Восстановить учебную копию<input type="file" accept=".json,application/json" data-sync-file></label></div></section>';
    html += profileLinks();
    html += '</div>';
    return {title:'Профиль',html,mount(root){
      const node=root.querySelector('#studySync');
      if(node && window.MedzoStudySync)window.MedzoStudySync.mount(node);
    }};
  };

  /* Версия навигации: две версии интерфейса поверх одних данных. Выбор
     хранится на устройстве (js/navigation-rollout.js) и применяется сразу. */
  function navigationSettings() {
    if (!window.MedzoNav) return '';
    const mode = window.MedzoNav.mode();
    const option = (id, label) => '<button type="button" class="segmented__btn' + (mode === id ? ' is-active' : '') +
      '" role="radio" aria-checked="' + (mode === id) + '" data-action="set-navigation" data-navigation="' + id + '">' + label + '</button>';
    return '<section class="card card--pad" id="navigationSection"><h2 class="card__title">Навигация</h2>' +
      '<p class="muted small">Новая навигация собирает разделы в «Учёбу», «Мой прогресс», «Сообщество» и «Профиль». ' +
      'Прежняя — меню с тренировкой, теорией, портфелем и статистикой. Прогресс, избранное, история и синхронизация у обеих общие: переключение ничего не удаляет.</p>' +
      '<div class="segmented" role="radiogroup" aria-label="Версия навигации">' + option('new', 'Новая') + option('legacy', 'Прежняя') + '</div></section>';
  }

  function pwaInstallSection() {
    const state = window.MedzoPWA ? window.MedzoPWA.state() : {
      status: 'unavailable', label: 'Установка недоступна',
      description: 'Проверяем возможности браузера…'
    };
    return '<section class="card card--pad pwa-install" id="pwaInstallSection">' +
      '<h2 class="card__title">Установка приложения</h2>' +
      '<p class="muted small" id="pwaInstallDescription">' + esc(state.description) + '</p>' +
      '<div class="pwa-install__row"><strong id="pwaInstallStatus" role="status">' + esc(state.label) + '</strong>' +
      '<button type="button" class="btn btn--primary btn--sm" id="pwaInstallAction" data-action="pwa-install"' +
      (state.action ? '' : ' hidden') + '>' + esc(state.action || 'Установить приложение') + '</button></div>' +
      '<p class="muted small pwa-install__help" id="pwaInstallHelp" hidden>В меню Safari нажмите «Поделиться» → «На экран Домой» → «Добавить».</p>' +
      '</section>';
  }

  views.settings = function () {
    if (typeof window !== 'undefined' && /[?&]section=key(?:&|$)/.test((window.location && window.location.hash) || '')) uiState.keySectionOpen = true;
    const settings = AT.getState().settings;
    const theme = AT.ui.getThemePref();

    let html = '<div class="view view--narrow">';
    html += '<div class="page-head"><h1>Настройки</h1><p>Оформление и правила проверки.</p></div>';

    html += pwaInstallSection();

    html += '<section class="card card--pad"><h2 class="card__title">Оформление</h2>' +
      '<div class="segmented">' +
      ['auto', 'light', 'dark'].map((t) =>
        '<button class="segmented__btn' + (theme === t ? ' is-active' : '') + '" data-action="set-theme" data-theme="' + t + '">' +
        icon(t === 'dark' ? 'moon' : t === 'light' ? 'sun' : 'sparkles') +
        ({ auto: 'Как в системе', light: 'Светлая', dark: 'Тёмная' })[t] + '</button>').join('') +
      '</div>' +
      (fullscreenAvailable()
        ? '<div class="setting-row"><div class="setting-row__text"><strong>Автоматический полный экран</strong><span>Если полный экран слетел сам — шторка уведомлений, системный жест, перезагрузка, — следующее касание вернёт его. Включить или выключить режим можно кнопкой в шапке.</span></div>' +
          '<label class="switch"><input type="checkbox" data-fullscreen-pref' + (window.MedzoFullscreen.preferred() ? ' checked' : '') + '>' +
          '<span class="switch__track"><span class="switch__thumb"></span></span></label></div>'
        : '') +
      '<p class="settings-appearance-link"><a href="#/rewards">Цветовые оформления в магазине →</a></p></section>';

    html += navigationSettings();

    html += '<section class="card card--pad"><h2 class="card__title">Проверка</h2>' +
      '<p class="muted small">Общие параметры действуют во всех учебных базах на этом устройстве.</p>' +
      switchRow('strict', 'Строгая проверка',
        'Верно только при точном совпадении набора вариантов. Выключите — ответ засчитается, если выбрано не менее 60% верных и нет лишних.',
        settings.strict) +
      switchRow('hintCount', 'Подсказывать число верных ответов',
        'В тренировке показывать, сколько правильных вариантов в задании.', settings.hintCount) +
      switchRow('shuffleAnswers', 'Перемешивать варианты ответов',
        'В тренировке и экзамене варианты меняют порядок. Для новых сессий; зависимые от порядка варианты не перемешиваются.', settings.shuffleAnswers) +
      '</section>';

    html += '<section class="card card--pad"><h2 class="card__title">Промокод</h2>' +
      '<form id="promoForm" class="promo-form"><label for="promoCode">Промокод на оформление</label>' +
      '<div class="promo-form__row"><input id="promoCode" name="promoCode" type="text" maxlength="64" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Введите промокод">' +
      '<button class="btn btn--primary" type="submit">Применить</button></div><p class="muted small" role="status" aria-live="polite" id="promoStatus"></p></form></section>';

    const key = keySection();
    html += '<details class="card card--pad key-settings" id="keySection"' + (uiState.keySectionOpen ? ' open' : '') + '><summary class="card__title">Ключ ответов</summary>' + key.html + '</details>';

    html += '<section class="card card--pad" id="dataSection"><h2 class="card__title">Данные</h2>' +
      '<p class="muted small">Сброс относится к текущей базе; избранное, комментарии, общий кошелёк, достижения и оформления сохраняются.</p>' +
      '<div class="card__actions card__actions--col">' +
      '<button class="btn btn--ghost" data-action="export-progress" data-if-signed-out>' + icon('download') + 'Скачать прогресс</button>' +
      '<button class="btn btn--ghost btn--danger" data-action="reset-all">' + icon('trash') + 'Сбросить статистику</button>' +
      '</div></section>';

    html += '<section class="card card--pad" id="feedbackSection"><h2 class="card__title">Обратная связь</h2>' +
      '<p class="muted small">Нашли ошибку в вопросе или на сайте, хотите что-то предложить? Напишите — сообщение сразу получит автор Medzo. ' +
      'Об ошибке в конкретном вопросе удобнее сообщать флажком рядом с его номером.</p>' +
      '<div class="card__actions"><button type="button" class="btn btn--ghost" data-feedback="general">' + icon('flag') + 'Сообщить об ошибке или идее</button></div></section>';

    html += '<section class="card card--pad"><h2 class="card__title">Знакомство с Medzo</h2>' +
      '<p class="muted small">Краткая экскурсия по основным возможностям приложения.</p>' +
      '<div class="card__actions"><button type="button" class="btn btn--ghost" data-action="open-tour">Посмотреть экскурсию</button></div></section>';

    html += '<section class="card card--pad"><h2 class="card__title">О тренажёре</h2>' +
      '<p class="muted small">' + (AT.colloquium.semester ? esc(AT.colloquium.semester) + ' семестр · ' : '') + (AT.colloquium.kind === 'credit' ? 'Зачёт' : 'Коллоквиум ' + esc(AT.colloquium.number || AT.colloquium.id)) + ' · ' + esc(AT.colloquium.name) + (AT.colloquium.faculty ? ' · ' + esc(AT.colloquium.faculty) : '') + ' — ' + dataset.total + ' заданий. ' +
      (AT.colloquium.renumbered ? 'Вопросы пронумерованы по порядку; страница и исходный номер указаны в задании. ' : 'Нумерация сохранена как в PDF. ') +
      'Приложением можно пользоваться офлайн.</p>' +
      '<p class="muted small">' + (AT.colloquium.hasBaseKey === false ? 'База «' + esc(AT.colloquium.source) + '» предоставлена без ключа ответов. До его добавления используется самооценка.' : 'Ключ ответов взят из «' + esc(AT.colloquium.source) + '» — варианты, отмеченные в PDF ' + (AT.colloquium.keyMark === 'галочками' ? 'галочками' : 'подсветкой') + '. Спорные ответы можно поправить в разделе «Ключ ответов» ниже: приоритет всегда у вашей правки.') + '</p>' +
      '</section></div>';

    const mount = (root) => {
      const view = root.querySelector('.view--narrow') || root;
      if (window.MedzoStudySync) window.MedzoStudySync.mountVisibility(view);
      const pwaSection = view.querySelector('#pwaInstallSection');
      const syncPwaState = () => {
        if (!pwaSection || !window.MedzoPWA) return;
        const state = window.MedzoPWA.state();
        const status = pwaSection.querySelector('#pwaInstallStatus');
        const description = pwaSection.querySelector('#pwaInstallDescription');
        const action = pwaSection.querySelector('#pwaInstallAction');
        if (status) status.textContent = state.label;
        if (description) description.textContent = state.description;
        if (action) { action.hidden = !state.action; action.textContent = state.action || 'Установить приложение'; }
      };
      if (pwaSection && window.MedzoPWA) {
        window.addEventListener('medzo-pwa-state', syncPwaState);
        if (AT.onCleanup) AT.onCleanup(() => window.removeEventListener('medzo-pwa-state', syncPwaState));
      }
      const keyPanel = view.querySelector('#keySection');
      if (keyPanel) keyPanel.addEventListener('toggle', () => { uiState.keySectionOpen = keyPanel.open; });
      key.mount(root);
      if (/[?&]section=key/.test(location.hash)) {
        const section = view.querySelector('#keySection');
        if (section) requestAnimationFrame(() => section.scrollIntoView({ block: 'start' }));
      }
      view.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        if (action === 'pwa-install') {
          const state = window.MedzoPWA && window.MedzoPWA.state();
          if (state && state.status === 'manual') {
            const help = view.querySelector('#pwaInstallHelp');
            if (help) help.hidden = false;
          } else if (window.MedzoPWA) {
            window.MedzoPWA.install();
          }
        } else if (action === 'set-navigation') {
          const mode = btn.getAttribute('data-navigation');
          if (window.MedzoNav && window.MedzoNav.mode() !== mode && window.MedzoNav.setMode(mode, 'settings')) {
            toast(mode === 'new' ? 'Включена новая навигация' : 'Включена прежняя навигация');
          }
        } else if (action === 'open-tour') {
          if (window.MedzoTour) window.MedzoTour.open();
        } else if (action === 'set-theme') {
          AT.ui.applyTheme(btn.getAttribute('data-theme'));
          AT.rerender();
        } else if (action === 'reset-all') {
          confirmDialog({
            title: 'Сбросить статистику?',
            text: 'Статистика, история, ошибки и рейтинг этой базы будут удалены. Общий кошелёк, избранное, комментарии, достижения, оформления и ключ ответов останутся.',
            confirm: 'Сбросить',
            danger: true,
          }).then((ok) => {
            if (!ok) return;
            AT.resetProgress();
            toast('Прогресс сброшен');
            AT.rerender();
          });
        } else if (action === 'export-progress') {
          const state = AT.getState();
          downloadFile('anatomy-progress-' + AT.colloquium.id + '.json', JSON.stringify({
            colloquium: AT.colloquium.id,
            exportedAt: new Date().toISOString(),
            progress: state.progress,
            favorites: state.favorites,
            comments: state.comments,
            sessions: state.sessions,
            key: state.key,
            game: state.game,
            sharedRewards: AT.game.profile(),
          }, null, 2), 'application/json;charset=utf-8');
        }
      });

      const promoForm = view.querySelector('#promoForm');
      promoForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = view.querySelector('#promoCode'), status = view.querySelector('#promoStatus');
        const button = promoForm.querySelector('button');
        if (button.disabled) return;
        button.disabled = true;
        try {
          const redeem = () => window.MedzoPromoCodes.redeemWithServer(input.value, AT.game, fetch);
          const result = navigator.locks && navigator.locks.request
            ? await navigator.locks.request('anatomy-cosmetic-purchase', redeem) : redeem();
          status.textContent = result.message;
          if (result.ok) input.value = '';
        } catch (_) { status.textContent = 'Не удалось применить промокод.'; }
        finally { button.disabled = false; }
      });

      view.addEventListener('change', async (e) => {
        if (e.target.matches && e.target.matches('[data-fullscreen-pref]')) {
          window.MedzoFullscreen.setPreferred(e.target.checked);
          return;
        }
        const input = e.target.closest('[data-setting]');
        if (!input) return;
        const key = input.getAttribute('data-setting');
        AT.getState().settings[key] = input.checked;
        AT.saveSettings();
        AT.save(true);
        AT.rerender();
      });
    };

    return { title: 'Настройки', html, mount };
  };

  // Переключатель имеет смысл только там, где полный экран вообще возможен:
  // сенсорные устройства (и Telegram на телефоне), а не десктоп.
  function fullscreenAvailable() {
    const fs = window.MedzoFullscreen;
    if (!fs || !fs.supported()) return false;
    return !!window.MedzoTelegramLaunch || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function switchRow(key, title, text, checked) {
    return '<div class="setting-row"><div class="setting-row__text"><strong>' + esc(title) + '</strong><span>' + esc(text) + '</span></div>' +
      '<label class="switch"><input type="checkbox" data-setting="' + key + '"' + (checked ? ' checked' : '') + '>' +
      '<span class="switch__track"><span class="switch__thumb"></span></span></label></div>';
  }
})();
