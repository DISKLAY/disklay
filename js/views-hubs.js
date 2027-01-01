/* ============================================================================
   views-hubs.js — разделы новой навигации: «Учёба», «Мой прогресс»,
   «Сообщество». Это оглавления: каждая карточка ведёт на уже существующий
   экран, собственной логики и данных у разделов нет. Открываются по прямой
   ссылке в любой версии навигации; в меню — только в новой.
   Предмет — ?subject=histology (по умолчанию анатомия).
   ========================================================================== */
(function () {
  'use strict';

  const AT = window.AT;
  const { icon } = AT.ui;
  const esc = AT.utils.esc;
  const views = (AT.views = AT.views || {});

  const subjectOf = (params) => (params && params.subject === 'histology' ? 'histology' : 'anatomy');

  /* Карточка раздела — тот же вид, что «Режимы» на главной (.mode-card).
     meta — короткая строка состояния (число вопросов и т. п.). */
  function hubCard(c) {
    const tag = c.feedback ? 'button' : 'a';
    const target = c.feedback ? ' type="button" data-feedback="' + esc(c.feedback) + '"' : ' href="' + esc(c.href) + '"';
    return '<' + tag + ' class="mode-card mode-card--' + (c.tone || 'primary') + ' hub-card"' + target + (c.id ? ' data-hub-card="' + esc(c.id) + '"' : '') + '>' +
      '<span class="mode-card__icon">' + icon(c.icon) + '</span>' +
      '<strong>' + esc(c.title) + '</strong>' +
      '<span class="mode-card__text">' + esc(c.text) + '</span>' +
      (c.meta ? '<span class="hub-card__meta">' + esc(c.meta) + '</span>' : '') +
      '<span class="mode-card__arrow">' + icon('arrowRight') + '</span></' + tag + '>';
  }
  function hubSection(title, cards, note) {
    if (!cards.length && !note) return '';
    return '<section class="section hub-section"><div class="section__head"><h2>' + esc(title) + '</h2></div>' +
      (cards.length ? '<div class="mode-grid hub-grid">' + cards.map(hubCard).join('') + '</div>' : '') +
      (note ? '<p class="muted small hub-section__note">' + note + '</p>' : '') + '</section>';
  }
  function hubHead(title, text) {
    return '<div class="page-head"><h1>' + esc(title) + '</h1>' + (text ? '<p>' + esc(text) + '</p>' : '') + '</div>';
  }
  // Переключатель предмета: тот же раздел для анатомии или гистологии.
  function subjectTabs(route, subject) {
    const tab = (id, label) => '<a href="#/' + route + (id === 'histology' ? '?subject=histology' : '') + '"' +
      (subject === id ? ' class="is-active" aria-current="page"' : '') + '>' + label + '</a>';
    return '<nav class="hub-subjects" aria-label="Предмет">' + tab('anatomy', 'Анатомия') + tab('histology', 'Гистология') + '</nav>';
  }
  AT.hubs = { card: hubCard, section: hubSection, head: hubHead, subjectTabs, subjectOf };

  /* ----------------------------------------------------------------- Учёба */

  // Конспекты по номеру коллоквиума — те же адреса, что в «Теории».
  const NOTES = {
    '1': { title: 'Конспект · 1 коллоквиум', text: 'Остеология и артрология: 72 темы с рисунками.', href: '#/anatomy-oral?section=notes' },
    '2': { title: 'Конспект · 2 коллоквиум', text: 'Миология: вопросы с рисунками.', href: '#/myology?section=questions' },
    '3': { title: 'Конспект · 3 коллоквиум', text: 'Спланхнология: вопросы с рисунками исходника.', href: '#/splanch-theory' },
    '4': { title: 'Конспект · 4 коллоквиум', text: 'ЦНС: вопросы со схемами и слайдами лекций.', href: '#/cns-theory' }
  };
  const TICKETS = {
    '1': { href: '#/anatomy-tickets', text: 'Билеты 1 коллоквиума: вопросы и самопроверка.' },
    '2': { href: '#/myology-tickets', text: 'Билеты 2 коллоквиума: вопросы и самопроверка.' }
  };

  function anatomyStudy() {
    const m = AT.baseMaterials();
    const chosen = !AT.baseChosen || AT.baseChosen();
    const credit = AT.colloquium.kind === 'credit';
    const label = AT.baseShortLabel ? AT.baseShortLabel(AT.colloquium) : AT.colloquium.name;
    let html = '<section class="hub-base" aria-label="Выбранная база">' +
      '<span class="hub-base__icon" aria-hidden="true">' + icon('anatomy') + '</span>' +
      '<div class="hub-base__body"><span class="hub-base__label">' + (chosen ? 'Выбранная база' : 'База ещё не выбрана') + '</span>' +
      '<strong>' + esc(label) + '</strong>' +
      '<span class="muted small">Тесты, экзамен, навыки и билеты — по этой базе.</span></div>' +
      '<a class="btn ' + (chosen ? 'btn--ghost' : 'btn--primary') + '" href="#/tests?next=study">' + (chosen ? 'Сменить базу' : 'Выбрать базу') + '</a>' +
      '</section>';

    const train = [{ id: 'tests', title: 'Тесты', text: 'Темы, режимы повторения, избранное.', icon: 'tests', href: chosen ? '#/train' : '#/tests?next=study' }];
    if (m.exam) train.push({ id: 'exam', title: credit ? 'Пробный зачёт' : 'Пробный экзамен', text: 'По плану и с таймером, проверка после завершения.', icon: 'exam', tone: 'violet', href: '#/exam' });
    if (m.skills.length) train.push({ id: 'skills', title: 'Практические навыки', text: 'Навыки выбранной базы: латынь, фото, самооценка.', icon: 'anatomy', tone: 'teal', href: chosen ? '#/anatomy-skills' : '#/tests?next=skills' });
    const both = m.ticketSets.length > 1;
    m.ticketSets.forEach((set) => {
      const t = TICKETS[set];
      if (t) train.push({ id: 'tickets-' + set, title: both ? 'Билеты · ' + set + ' коллоквиум' : 'Билеты', text: t.text, icon: 'book', tone: 'rose', href: t.href });
    });

    const theory = m.notes.filter((id) => NOTES[id]).map((id) => Object.assign({ id: 'notes-' + id, icon: 'book', tone: 'violet' }, NOTES[id]));
    if (m.cards) theory.push({ id: 'cards', title: 'Карточки · 1 коллоквиум', text: 'Вопрос, ответ и самооценка по 72 темам.', icon: 'sparkles', tone: 'teal', href: '#/anatomy-oral?section=cards' });

    html += hubSection('Тренировка', train);
    html += hubSection('Теория по базе', theory,
      (theory.length ? '' : 'У этой базы своих конспектов пока нет. ') + 'Все конспекты и навыки 1–4 коллоквиумов — в <a class="link" href="#/theory">«Теории»</a>.');
    return html;
  }

  function histologyStudy() {
    return hubSection('Гистология', [
      { id: 'histo-setup', title: 'Препараты', text: 'Узнавайте препараты по снимку.', icon: 'slide', href: '#/histology?section=setup' },
      { id: 'histo-atlas', title: 'Атлас', text: 'Карточки препаратов с описанием и галереей.', icon: 'atlas', tone: 'violet', href: '#/histology?section=atlas' },
      { id: 'histo-structures', title: 'Структуры', text: 'Метки на снимках: найдите структуру.', icon: 'structures', tone: 'teal', href: '#/histology?section=structures' },
      { id: 'histo-theory', title: 'Тесты по теории', text: 'Вопросы с одним ответом и объяснением.', icon: 'book', tone: 'rose', href: '#/histology?section=theory' }
    ], 'Ошибки и статистика гистологии — в «Моём прогрессе». Данные анатомии и гистологии не смешиваются.');
  }

  /* ----------------------------------------------------------- Мой прогресс */

  // Счётчики — теми же функциями, что и тренировка: числа совпадают с экраном тестов.
  const count = (opts) => AT.pickQuestions(Object.assign({ topicIds: ['all'], limit: 0 }, opts)).length;
  const plural = (n, one, few, many) => n + ' ' + AT.utils.plural(n, one, few, many);

  function anatomyProgress() {
    const due = count({ scope: 'due' });
    const mistakes = AT.analytics.mistakes().length;
    const favorites = count({ scope: 'all', favoritesOnly: true });
    const sessions = AT.getState().sessions.length;
    const label = AT.baseShortLabel ? AT.baseShortLabel(AT.colloquium) : AT.colloquium.name;
    const overview = '<div class="progress-overview" aria-label="Краткая сводка">' +
      '<div class="progress-overview__item"><strong>' + due + '</strong><span>к повторению сегодня</span></div>' +
      '<div class="progress-overview__item"><strong>' + mistakes + '</strong><span>вопросов с ошибками</span></div>' +
      '<div class="progress-overview__item"><strong>' + favorites + '</strong><span>в избранном</span></div>' +
      '</div>';
    return overview + hubSection('Результаты', [
      { id: 'stats', title: 'Статистика и история', text: 'Прогресс по темам, точность ответов и последние прохождения.', icon: 'stats', tone: 'teal', href: '#/stats',
        meta: sessions ? plural(sessions, 'тренировка', 'тренировки', 'тренировок') + ' в истории' : 'История пока пуста' },
      rewardsCard()
    ], 'Сводка по базе «' + esc(label) + '». Режимы повторения запускаются из раздела «Учёба».');
  }
  function rewardsCard() {
    return { id: 'rewards', title: 'Награды и оформление', text: 'Достижения, общий кошелёк и оформления.', icon: 'sparkles', tone: 'primary', href: '#/rewards',
      meta: AT.game ? 'Кошелёк: ' + AT.game.walletBalance() : '' };
  }
  function histologyProgress() {
    return hubSection('Гистология', [
      { id: 'histo-stats', title: 'Статистика', text: 'Ответы, точность и прогресс по препаратам, структурам и теории.', icon: 'stats', tone: 'teal', href: '#/histology?section=stats' },
      { id: 'histo-errors', title: 'Ошибки', text: 'Задания, в которых вы ошиблись, — для повторения.', icon: 'mistakes', tone: 'rose', href: '#/histology?section=errors' },
      rewardsCard()
    ], 'Статистика и ошибки гистологии хранятся отдельно от анатомии.');
  }

  views.progressHub = function (params) {
    const subject = subjectOf(params);
    const html = '<div class="view view--hub">' +
      hubHead('Мой прогресс', subject === 'histology' ? 'Статистика и ошибки по гистологии.' : 'Повторение, статистика и награды.') +
      subjectTabs('progress', subject) +
      (subject === 'histology' ? histologyProgress() : anatomyProgress()) +
      '</div>';
    return { title: 'Мой прогресс', html };
  };

  /* ------------------------------------------------------------ Сообщество */

  /* Только то, что уже есть: отзывы о преподавателях, общий рейтинг и
     обычная форма обратной связи (js/feedback.js). Анонимность не
     обещается сверх того, что действительно делает система. */
  views.ratingHub = function () {
    const html = '<div class="view view--hub">' +
      hubHead('Общий рейтинг', 'Добровольное участие в рейтинге Medzo.') +
      (AT.leaderboardMarkup ? AT.leaderboardMarkup() : '<section class="card card--pad"><p>Рейтинг временно недоступен.</p></section>') +
      '</div>';
    return { title: 'Общий рейтинг', html, mount(root) {
      const board = root.querySelector('[data-leaderboard]');
      if (board && window.MedzoStudySync) window.MedzoStudySync.mountLeaderboard(board);
      if (AT.focusLeaderboard) AT.focusLeaderboard(root);
    }};
  };

  views.communityHub = function () {
    const html = '<div class="view view--hub">' +
      hubHead('Сообщество', 'Опыт других студентов, общий рейтинг и связь с автором Medzo.') +
      hubSection('Разделы', [
        { id: 'teachers', title: 'Отзывы о преподавателях', text: 'Отзывы студентов из открытых источников — у каждого указан источник и год.', icon: 'users', href: '#/teachers' },
        { id: 'rating', title: 'Общий рейтинг', text: 'Таблица по очкам анатомии. Участие добровольное, нужен вход в аккаунт.', icon: 'stats', tone: 'teal', href: '#/rating' },
        { id: 'feedback', title: 'Обратная связь', text: 'Ошибка в вопросе, идея или замечание — сообщение получит автор Medzo.', icon: 'flag', tone: 'rose', feedback: 'general' }
      ]) +
      '<section class="card card--pad hub-privacy" aria-labelledby="communityPrivacy"><h2 class="card__title" id="communityPrivacy">' + icon('shield') + 'Что видят другие</h2>' +
      '<ul class="hub-privacy__list">' +
      '<li>В рейтинге — только если вы сами решили участвовать: выбранное вами имя, очки и фото, если вы его включили. Выйти из рейтинга можно в любой момент.</li>' +
      '<li>Сообщения обратной связи видит только автор Medzo. Если вы вошли в аккаунт, сообщение связано с ним; вместе с текстом отправляются экран, база и номер вопроса.</li>' +
      '<li>Отзывы о преподавателях перенесены из открытых источников; ваших данных в этом разделе нет.</li>' +
      '</ul></section>' +
      '</div>';
    return { title: 'Сообщество', html };
  };

  views.studyHub = function (params) {
    const subject = subjectOf(params);
    const html = '<div class="view view--hub">' +
      hubHead('Учёба', subject === 'histology' ? 'Препараты, атлас, структуры и тесты по теории.' : 'Тренировка и теория по выбранной базе.') +
      subjectTabs('study', subject) +
      (subject === 'histology' ? histologyStudy() : anatomyStudy()) +
      '</div>';
    return { title: 'Учёба', html };
  };
})();
