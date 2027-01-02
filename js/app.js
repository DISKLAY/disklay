/* ============================================================================
   app.js — маршрутизация и запуск приложения
   ========================================================================== */
(function () {
  'use strict';

  const AT = window.AT;
  const ui = AT.ui;
  const root = document.getElementById('app');
  const nav = document.getElementById('mainNav');
  const profileWrap = document.getElementById('topbarProfileWrap');
  const profileMenu = document.getElementById('topbarProfileMenu');
  const profileMenuToggle = document.getElementById('topbarProfileMenuToggle');
  const profileUnread = document.getElementById('topbarProfileUnread');
  const profileAdminLink = profileMenu && profileMenu.querySelector('[data-profile-admin]');
  const profileAdminFeedbackLink = profileMenu && profileMenu.querySelector('[data-profile-admin-feedback]');
  const desktopProfileMenu = () => window.innerWidth > 700 &&
    !(window.matchMedia && window.matchMedia('(max-width: 700px)').matches);
  function closeProfileMenu() {
    if (!profileMenu || !profileMenuToggle || !profileWrap) return;
    profileMenu.hidden = true;
    profileMenuToggle.setAttribute('aria-expanded', 'false');
    profileWrap.classList.remove('is-menu-open');
  }
  if (profileMenuToggle && profileMenu && profileWrap) {
    profileMenuToggle.addEventListener('click', () => {
      // On phones the chevron navigates to Profile instead of opening a dropdown.
      if (!desktopProfileMenu()) {
        window.location.hash = '#/profile';
        return;
      }
      const open = profileMenu.hidden;
      profileMenu.hidden = !open;
      profileMenuToggle.setAttribute('aria-expanded', String(open));
      profileWrap.classList.toggle('is-menu-open', open);
    });
    profileMenu.addEventListener('click', (event) => {
      if (event.target.closest('a, button')) closeProfileMenu();
    });
    document.addEventListener('click', (event) => {
      if (!profileWrap.contains(event.target)) closeProfileMenu();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !profileMenu.hidden) {
        closeProfileMenu();
        profileMenuToggle.focus();
      }
    });
  }
  let feedbackUnread = false;
  function updateFeedbackUnread(unread) {
    feedbackUnread = !!unread;
    if (profileUnread) profileUnread.hidden = !feedbackUnread;
    const destinations = [
      profileAdminFeedbackLink,
      root.querySelector('[data-hub-card="admin-feedback"]')
    ].filter(Boolean);
    destinations.forEach((link) => {
      let dot = link.querySelector('.settings-dot');
      if (feedbackUnread && !dot) {
        dot = document.createElement('span');
        dot.className = 'settings-dot';
        dot.setAttribute('aria-hidden', 'true');
        link.appendChild(dot);
      } else if (!feedbackUnread && dot) {
        dot.remove();
      }
      if (feedbackUnread) link.setAttribute('aria-label', 'Входящие отзывы (есть новые сообщения)');
      else link.removeAttribute('aria-label');
    });
  }
  window.addEventListener('medzo-feedback-unread', (event) => {
    updateFeedbackUnread(event.detail && event.detail.unread);
  });
  // feedback.js загружается раньше app.js и мог опубликовать событие до регистрации слушателя.
  if (window.MedzoFeedback && window.MedzoFeedback.refreshUnread) window.MedzoFeedback.refreshUnread();
  const updateProfileAdminLink = () => {
    const isAdmin = !!(window.MedzoStudySync && window.MedzoStudySync.isDev && window.MedzoStudySync.isDev());
    if (profileAdminLink) profileAdminLink.hidden = !isAdmin;
    if (profileAdminFeedbackLink) profileAdminFeedbackLink.hidden = !isAdmin;
  };
  window.addEventListener('medzo-admin-access', updateProfileAdminLink);
  updateProfileAdminLink();

  let cleanups = [];
  let currentRoute = { name: 'dashboard', params: {} };
  let lastRenderedHash = null;
  let lastRouteKey = null;

  AT.onCleanup = function (fn) {
    if (typeof fn === 'function') cleanups.push(fn);
  };

  function runCleanups() {
    cleanups.forEach((fn) => {
      try { fn(); } catch (e) { /* ignore */ }
    });
    cleanups = [];
  }

  function safeDecode(value) {
    try { return decodeURIComponent(value); } catch (e) { return value; }
  }

  function parseHash() {
    const hash = /^#tgWebApp/.test(location.hash) || /^#tgAuthResult/.test(location.hash) || location.hash.includes('tgAuthResult=') ? '/' : (location.hash.replace(/^#/, '') || '/');
    const [path, query] = hash.split('?');
    const segments = path.split('/').filter(Boolean);
    const params = {};
    (query || '').split('&').filter(Boolean).forEach((pair) => {
      const [k, v] = pair.split('=');
      // Кривая percent-последовательность не должна ломать роутер: показываем значение как есть.
      params[safeDecode(k)] = safeDecode(v || '');
    });
    let name = segments[0] || 'dashboard';
    // «Навыки» — один пункт для всех коллоквиумов: старые ссылки на отдельные
    // страницы навыков ведут на общую страницу. Какие навыки показать, решает
    // только выбранная база (AT.baseMaterials), а не адрес.
    if (name === 'myology' && params.section === 'skills') { name = 'anatomy-skills'; delete params.section; }
    return { name, params };
  }

  const ROUTES = {
    dashboard: 'dashboard',
    tests: 'tests',
    train: 'trainSetup',
    exam: 'examSetup',
    run: 'run',
    summary: 'summary',
    portfolio: 'portfolio',
    stats: 'stats',
    rewards: 'rewards',
    key: 'key',
    settings: 'settings',
    profile: 'profile',
    histology: 'histology',
    // «Навыки» — одна страница на все коллоквиумы (см. parseHash).
    'anatomy-skills': 'anatomySkillsAll',
    'anatomy-oral': 'anatomyOral',
    'cns-theory': 'cnsTheory',
    'splanch-theory': 'splanchTheory',
    'anatomy-tickets': 'anatomyTickets',
    myology: 'myology',
    'myology-tickets': 'myologyTickets',
    teachers: 'teacherReviews',
    theory: 'theory',
    admin: 'admin',
    // Разделы новой навигации (js/views-hubs.js) — оглавления существующих экранов.
    study: 'studyHub',
    progress: 'progressHub',
    community: 'communityHub',
    rating: 'ratingHub',
  };

  // Тяжёлые разделы подключают свои скрипты и стили по требованию.
  function resource(tag, url) {
      return new Promise((resolve, reject) => {
        const el = document.createElement(tag);
        if (tag === 'link') { el.rel = 'stylesheet'; el.href = url; }
        else { el.src = url; }
        el.onload = resolve;
        el.onerror = () => { el.remove(); reject(new Error('Не удалось загрузить ' + url)); };
        document.head.appendChild(el);
      });
  }
  let histologyLoad = null, histologyCss = null, histologyReady = false;
  function loadHistology() {
    if (histologyLoad) return histologyLoad;
    if (!histologyCss) histologyCss = resource('link', 'css/histology.css?v=20270102-16').catch(err => { histologyCss = null; throw err; });
    const script = (window.HistologyOverrides ? Promise.resolve() : resource('script', 'js/histology-overrides.js?v=20270102-16'))
      .then(() => window.HistologyPracticePhotos ? undefined : resource('script', 'js/histology-practice-data.js?v=20270102-16'))
      .then(() => window.HistologyFirstData ? undefined : resource('script', 'js/histology-first-data.js?v=20270102-16'))
      .then(() => window.HistologyTissueData ? undefined : resource('script', 'js/histology-tissues-data.js?v=20270102-16'))
      .then(() => window.HistologyElectronPages ? undefined : resource('script', 'js/histology-electron-data.js?v=20270102-16'))
      .then(() => window.HistologyElectronIndividual ? undefined : resource('script', 'js/histology-electron-individual-data.js?v=20270102-16'))
      .then(() => window.HistologyAdditionalPhotos ? undefined : resource('script', 'js/histology-additional-data.js?v=20270102-16'))
      .then(() => window.HistologyBloodFields ? undefined : resource('script', 'js/histology-blood-data.js?v=20270102-16'))
      .then(() => window.HistologyRecoveryTheory ? undefined : resource('script', 'js/histology-theory-recovery.js?v=20270102-16'))
      .then(() => window.HistologyExpandedTheory ? undefined : resource('script', 'js/histology-theory-expanded.js?v=20270102-16'))
      .then(() => window.HistologyStructureExtra ? undefined : resource('script', 'js/histology-structure-extra.js?v=20270102-16'))
      .then(() => window.HistologyTheoryHard ? undefined : resource('script', 'js/histology-theory-hard.js?v=20270102-16'))
      .then(() => window.HistologyFifthAnswer ? undefined : resource('script', 'js/histology-fifth-answer.js?v=20270102-16'))
      .then(() => window.HistologyPrototype ? undefined : resource('script', 'js/histology.js?v=20270102-16'))
      .then(() => window.HistologyAtlasPhotos ? undefined : resource('script', 'js/histology-atlas-data.js?v=20270102-16'))
      .then(() => AT.views.histology ? undefined : resource('script', 'js/views-histology.js?v=20270102-16'));
    histologyLoad = Promise.all([histologyCss, script]).then(() => { histologyReady = true; }).catch(err => { histologyLoad = null; throw err; });
    return histologyLoad;
  }
  let anatomySkillsLoad = null, anatomySkillsCss = null;
  function loadAnatomySkills() {
    if (anatomySkillsLoad) return anatomySkillsLoad;
    if (!anatomySkillsCss) anatomySkillsCss = resource('link', 'css/anatomy-skills.css?v=20270102-16').catch(err => { anatomySkillsCss = null; throw err; });
    const script = (window.AnatomySkillsData ? Promise.resolve() : resource('script', 'js/anatomy-skills-data.js?v=20270102-16'))
      .then(() => window.AnatomySkills ? undefined : resource('script', 'js/anatomy-skills.js?v=20270102-16'))
      .then(() => window.MedzoSkillsRu ? undefined : resource('script', 'js/skills-ru.js?v=20270102-16'))
      .then(() => window.AnatomySkillsPhotos ? undefined : resource('script', 'js/anatomy-skills-photos-data.js?v=20270102-16'))
      .then(() => window.MedzoSkillsPhotoView ? undefined : resource('script', 'js/anatomy-skills-photos-view.js?v=20270102-16'))
      .then(() => AT.views.anatomySkills ? undefined : resource('script', 'js/views-anatomy-skills.js?v=20270102-16'));
    anatomySkillsLoad = Promise.all([anatomySkillsCss, script]).catch(err => { anatomySkillsLoad = null; throw err; });
    return anatomySkillsLoad;
  }
  AT.loadAnatomySkills = loadAnatomySkills;
  /* Навыки 3 коллоквиума (спланхнология): тот же движок и экран, что у 1-го,
     свой список и своё хранилище. Прогресс пока живёт только на устройстве —
     ключа нет в серверном списке синхронизации. */
  let splanchnologySkillsLoad = null;
  function loadSplanchnologySkills() {
    if (splanchnologySkillsLoad) return splanchnologySkillsLoad;
    splanchnologySkillsLoad = loadAnatomySkills()
      .then(() => window.SplanchnologySkillsData ? undefined : resource('script', 'js/splanchnology-skills-data.js?v=20270102-16'))
      .then(() => {
        if (!window.SplanchnologySkills) window.SplanchnologySkills = window.MedzoSkillsEngine(window.SplanchnologySkillsData, 'anatomy-practical-skills-3-v1');
        if (!AT.views.splanchnologySkills) AT.views.splanchnologySkills = AT.views.buildPracticalSkills(window.SplanchnologySkills, { colloquium: '3', local: true });
      })
      .catch(err => { splanchnologySkillsLoad = null; throw err; });
    return splanchnologySkillsLoad;
  }
  AT.loadSplanchnologySkills = loadSplanchnologySkills;
  /* Навыки 4 коллоквиума (ЦНС): тот же движок и экран, свой список и ключ.
     Прогресс тоже только на устройстве — ключа нет в серверном списке. */
  let cnsSkillsLoad = null;
  function loadCnsSkills() {
    if (cnsSkillsLoad) return cnsSkillsLoad;
    cnsSkillsLoad = loadAnatomySkills()
      .then(() => window.CnsSkillsData ? undefined : resource('script', 'js/cns-skills-data.js?v=20270102-16'))
      .then(() => {
        if (!window.CnsSkills) window.CnsSkills = window.MedzoSkillsEngine(window.CnsSkillsData, 'anatomy-practical-skills-4-v1');
        if (!AT.views.cnsSkills) AT.views.cnsSkills = AT.views.buildPracticalSkills(window.CnsSkills, { colloquium: '4', local: true });
      })
      .catch(err => { cnsSkillsLoad = null; throw err; });
    return cnsSkillsLoad;
  }
  AT.loadCnsSkills = loadCnsSkills;
  AT.loadHistology = loadHistology;
  // Админ-панель грузится только у администраторов и только при открытии.
  let adminLoad = null, adminStructuresLoad = null;
  function loadAdmin() {
    if (adminLoad) return adminLoad;
    adminLoad = Promise.all([
      resource('link', 'css/admin.css?v=20270102-16'),
      AT.views.admin ? Promise.resolve() : resource('script', 'js/views-admin.js?v=20270102-16')
    ]).catch(err => { adminLoad = null; throw err; });
    return adminLoad;
  }
  AT.loadAdminStructures = function () {
    if (adminStructuresLoad) return adminStructuresLoad;
    adminStructuresLoad = (window.MedzoAdminStructures ? Promise.resolve() : resource('script', 'js/admin-structures.js?v=20270102-16'))
      .catch(err => { adminStructuresLoad = null; throw err; });
    return adminStructuresLoad;
  };
  // Пункт меню «Админ-панель» виден только администраторам (права проверяет сервер).
  function isAdmin() {
    try { return !!(window.MedzoStudySync && window.MedzoStudySync.isDev()); } catch (e) { return false; }
  }
  function syncAdminAccess() {
    const admin = isAdmin();
    document.querySelectorAll('[data-admin-only]').forEach(el => { el.hidden = !admin; });
  }
  window.addEventListener('medzo-admin-access', () => {
    syncAdminAccess();
    if (currentRoute.name === 'admin') render();
  });
  let anatomyOralLoad = null, anatomyOralCss = null, anatomyOralReady = false;
  function loadAnatomyOral() {
    if (anatomyOralLoad) return anatomyOralLoad;
    // Общий вид конспектов 1–4 (css/notes.css + js/notes-kit.js) — после стилей экрана.
    if (!anatomyOralCss) anatomyOralCss=resource('link','css/anatomy-oral.css?v=20270102-16').then(()=>resource('link','css/notes.css?v=20270102-16')).catch(err=>{anatomyOralCss=null;throw err;});
    const script=(window.AnatomyOralData?Promise.resolve():resource('script','js/anatomy-oral-data.js?v=20270102-16'))
      .then(()=>window.AnatomyOralSource?undefined:resource('script','js/anatomy-oral-source.js?v=20270102-16'))
      .then(()=>window.AnatomyOral?undefined:resource('script','js/anatomy-oral.js?v=20270102-16'))
      // Плашка «← К билету» в конспекте, открытом из билета.
      .then(()=>window.MedzoTicketsView?undefined:resource('script','js/tickets-view.js?v=20270102-16'))
      .then(()=>window.MedzoNotes?undefined:resource('script','js/notes-kit.js?v=20270102-16'))
      .then(()=>AT.views.anatomyOral?undefined:resource('script','js/views-anatomy-oral.js?v=20270102-16'));
    anatomyOralLoad=Promise.all([anatomyOralCss,script]).then(()=>{anatomyOralReady=true;}).catch(err=>{anatomyOralLoad=null;throw err;});
    return anatomyOralLoad;
  }
  // Конспекты 4 (ЦНС + слайды презентаций) и 3 (спланхнология) коллоквиумов: данные + общий экран
  // (js/views-cns-theory.js), стили — общие с конспектом 1.
  const NOTES_SETS = {
    cnsTheory: { route: 'cns-theory', title: 'Конспект · ЦНС', data: [['CnsTheoryData', 'js/cns-theory-data.js?v=20270102-16'], ['CnsSlidesData', 'js/cns-slides-data.js?v=20270102-16']] },
    splanchTheory: { route: 'splanch-theory', title: 'Конспект · спланхнология', data: [['SplanchTheoryData', 'js/splanch-theory-data.js?v=20270102-16']] }
  };
  const notesLoad = {}, notesReady = {};
  function loadNotes(viewName) {
    if (notesLoad[viewName]) return notesLoad[viewName];
    const css = resource('link', 'css/anatomy-oral.css?v=20270102-16').then(() => resource('link', 'css/notes.css?v=20270102-16'));
    const data = Promise.all(NOTES_SETS[viewName].data.map(([key, src]) => window[key] ? undefined : resource('script', src)));
    const script = data.then(() => window.MedzoNotes ? undefined : resource('script', 'js/notes-kit.js?v=20270102-16'))
      .then(() => AT.views[viewName] ? undefined : resource('script', 'js/views-cns-theory.js?v=20270102-16'));
    notesLoad[viewName] = Promise.all([css, script]).then(() => { notesReady[viewName] = true; }).catch(err => { notesLoad[viewName] = null; throw err; });
    return notesLoad[viewName];
  }
  // Билеты 1 коллоквиума: данные устной подготовки + общий движок билетов
  // (js/tickets-view.js) и его стили (css/myology.css — .mt-*).
  let anatomyTicketsLoad = null, anatomyTicketsReady = false;
  function loadAnatomyTickets() {
    if (anatomyTicketsLoad) return anatomyTicketsLoad;
    const css = resource('link', 'css/myology.css?v=20270102-16').then(() => resource('link', 'css/anatomy-skills.css?v=20270102-16'));
    const script = loadAnatomyOral()
      .then(() => window.AnatomySkillsData ? undefined : resource('script', 'js/anatomy-skills-data.js?v=20270102-16'))
      .then(() => window.AnatomyTicketSkills ? undefined : resource('script', 'js/anatomy-ticket-skills.js?v=20270102-16'))
      .then(() => window.MedzoSkillsRu ? undefined : resource('script', 'js/skills-ru.js?v=20270102-16'))
      .then(() => window.AnatomyTicketsTheory ? undefined : resource('script', 'js/anatomy-tickets-data.js?v=20270102-16'))
      .then(() => window.AnatomySkillsPhotos ? undefined : resource('script', 'js/anatomy-skills-photos-data.js?v=20270102-16'))
      .then(() => window.MedzoSkillsPhotoView ? undefined : resource('script', 'js/anatomy-skills-photos-view.js?v=20270102-16'))
      .then(() => AT.views.anatomyTickets ? undefined : resource('script', 'js/views-anatomy-tickets.js?v=20270102-16'));
    anatomyTicketsLoad = Promise.all([css, script]).then(() => { anatomyTicketsReady = true; }).catch(err => { anatomyTicketsLoad = null; throw err; });
    return anatomyTicketsLoad;
  }

  let myologyLoad = null, myologyCss = null, myologyReady = false;
  function loadMyology() {
    if (myologyLoad) return myologyLoad;
    if (!myologyCss) myologyCss = resource('link', 'css/myology.css?v=20270102-16').then(() => resource('link', 'css/anatomy-skills.css?v=20270102-16')).then(() => resource('link', 'css/notes.css?v=20270102-16')).catch(err => { myologyCss = null; throw err; });
    const css = myologyCss;
    const script = (window.MedzoMyologyData ? Promise.resolve() : resource('script', 'js/myology-data.js?v=20270102-16'))
      .then(() => window.MedzoMyologySource ? undefined : resource('script', 'js/myology-source.js?v=20270102-16'))
      .then(() => window.MedzoMyologySupplement ? undefined : resource('script', 'js/myology-supplement.js?v=20270102-16'))
      .then(() => window.MedzoMyologySkills ? undefined : resource('script', 'js/myology-skills.js?v=20270102-16'))
      .then(() => window.MedzoMyologyAtlas ? undefined : resource('script', 'js/myology-atlas-data.js?v=20270102-16'))
      .then(() => window.MedzoMyologyAtlasView ? undefined : resource('script', 'js/myology-atlas-view.js?v=20270102-16'))
      .then(() => window.MedzoSkillsRu ? undefined : resource('script', 'js/skills-ru.js?v=20270102-16'))
      .then(() => window.AnatomySkillsPhotos ? undefined : resource('script', 'js/anatomy-skills-photos-data.js?v=20270102-16'))
      .then(() => window.MedzoSkillsPhotoView ? undefined : resource('script', 'js/anatomy-skills-photos-view.js?v=20270102-16'))
      .then(() => window.MedzoNotes ? undefined : resource('script', 'js/notes-kit.js?v=20270102-16'))
      .then(() => AT.views.myology ? undefined : resource('script', 'js/views-myology.js?v=20270102-16'))
      .then(() => window.MedzoTicketsView ? undefined : resource('script', 'js/tickets-view.js?v=20270102-16'))
      .then(() => window.MedzoMyologyTickets ? undefined : resource('script', 'js/myology-tickets-data.js?v=20270102-16'))
      .then(() => AT.views.myologyTickets ? undefined : resource('script', 'js/views-myology-tickets.js?v=20270102-16'));
    myologyLoad = Promise.all([css, script]).then(() => { myologyReady = true; }).catch(err => { myologyLoad = null; throw err; });
    return myologyLoad;
  }
  AT.loadMyology = loadMyology;

  // Лёгкие страницы разделов грузятся по требованию.
  let theoryLoad = null;
  function loadTheory() {
    if (theoryLoad) return theoryLoad;
    theoryLoad = (AT.views.theory ? Promise.resolve() : resource('script', 'js/views-theory.js?v=20270102-16'))
      .catch(err => { theoryLoad = null; throw err; });
    return theoryLoad;
  }
  let skillsHubLoad = null;
  function loadSkillsHub() {
    if (skillsHubLoad) return skillsHubLoad;
    skillsHubLoad = (AT.views.anatomySkillsAll ? Promise.resolve() : resource('script', 'js/views-skills-hub.js?v=20270102-16'))
      .catch(err => { skillsHubLoad = null; throw err; });
    return skillsHubLoad;
  }
  // Отзывы о преподавателях: лёгкая страница, но тяжёлая база данных (около 1,9 МБ),
  // поэтому и данные, и представление грузятся только при открытии раздела.
  let teacherReviewsLoad = null;
  function loadTeacherReviews() {
    if (teacherReviewsLoad) return teacherReviewsLoad;
    teacherReviewsLoad = resource('script', 'js/teacher-reviews-data.js?v=20270102-16')
      .then(() => AT.views.teacherReviews ? undefined : resource('script', 'js/views-teacher-reviews.js?v=20270102-16'))
      .catch(err => { teacherReviewsLoad = null; throw err; });
    return teacherReviewsLoad;
  }

  // Раздел приложения: anatomy, histology или admin — от него зависят меню и шапка.
  // section — раздел гистологии на её экране (null на остальных экранах).
  function syncSubject(histology, section, admin) {
    const subject = admin ? 'admin' : histology ? 'histology' : 'anatomy';
    document.body.dataset.subject = subject;
    const brand = document.getElementById('subjectBrand');
    const brandLabel = document.getElementById('subjectBrandLabel');
    const sidebarLabel = document.getElementById('subjectSidebarLabel');
    const label = admin ? 'Админ-панель' : histology ? 'Гистология' : 'Анатомия';
    // Логотип и «MEDZO» из любого раздела (гистология, админка) ведут на главную анатомии.
    // В новой навигации — на главную текущего предмета (главная гистологии есть только в ней).
    const home = newNavigation() && histology && !admin ? '#/histology' : '#/';
    if (brand) { brand.setAttribute('href', home); brand.setAttribute('aria-label', 'Medzo — на главную'); }
    if (brandLabel) brandLabel.textContent = label;
    if (sidebarLabel) sidebarLabel.textContent = label;
    document.querySelectorAll('[data-histo-sidebar]').forEach(link => {
      const active = histology && !!section && link.getAttribute('data-histo-sidebar') === section;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-subject-link]').forEach(link => {
      if (link.getAttribute('data-subject-link') === subject) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
  }

  // Пункты нижней мобильной панели. Элементы в index.html статичны (четыре ссылки),
  // а их содержимое и семантический ключ data-mobile-nav подставляются здесь,
  // поэтому разметка до запуска скриптов и после смены предмета остаётся честной.
  const MOBILE_NAV_ITEMS = {
    anatomy: [
      { key: 'home', label: 'Главная', icon: 'home', href: '#/' },
      { key: 'tests', label: 'Тренировка', icon: 'train', href: '#/tests' },
      { key: 'theory', label: 'Теория', icon: 'book', href: '#/theory' },
      // Ошибки отрабатываются в «Тестах» (режим «Только ошибки»).
      { key: 'stats', label: 'Статистика', icon: 'stats', href: '#/stats' },
    ],
    // Верхней ленты разделов у гистологии нет: здесь четыре основных режима,
    // «Ошибки» и «Статистика» — в боковой панели.
    histology: [
      { key: 'setup', label: 'Препараты', icon: 'slide', href: '#/histology?section=setup' },
      { key: 'atlas', label: 'Атлас', icon: 'atlas', href: '#/histology?section=atlas' },
      { key: 'structures', label: 'Структуры', icon: 'structures', href: '#/histology?section=structures' },
      { key: 'theory', label: 'Тесты', icon: 'book', href: '#/histology?section=theory' },
    ],
  };

  /* Новая навигация (js/navigation-rollout.js, window.MedzoNav) — отдельная
     модель интерфейса поверх тех же данных и маршрутов. Четыре раздела —
     Главная, Учёба, Мой прогресс, Сообщество: на широком экране с мышью — в
     шапке, на телефоне, планшете и узком окне — в нижней панели (одно
     медиаусловие в css/styles.css, панели никогда не видны вместе). Профиль —
     значок в правом верхнем углу. Боковое меню — только выбор предмета.
     Все разделы сохраняют последний выбранный предмет. */
  const newNavigation = () => !!(window.MedzoNav && window.MedzoNav.isNew());
  let lastSubject = 'anatomy';
  // Экраны вне предмета: предмет для ссылок остаётся прежним.
  const NEUTRAL_ROUTES = ['profile', 'settings', 'community', 'rating', 'teachers', 'rewards', 'key', 'admin'];
  function routeSubject(route, viewName) {
    if (viewName === 'histology' || route.name === 'histology') return 'histology';
    if (route.name === 'study' || route.name === 'progress') return route.params.subject === 'histology' ? 'histology' : 'anatomy';
    if (!ROUTES[route.name] || NEUTRAL_ROUTES.includes(route.name)) return null;
    return 'anatomy';
  }
  function primaryHref(section, subject) {
    const histology = subject === 'histology';
    if (section === 'dashboard') return histology ? '#/histology' : '#/';
    if (section === 'study') return histology ? '#/study?subject=histology' : '#/study';
    if (section === 'progress') return histology ? '#/progress?subject=histology' : '#/progress';
    if (section === 'community') return '#/community';
    if (section === 'profile') return '#/profile';
    return '#/';
  }
  // Какой из пяти разделов подсвечен на этом экране (null — ни один).
  function primarySection(route) {
    const name = route.name;
    if (name === 'dashboard') return 'dashboard';
    if (name === 'study') return 'study';
    if (name === 'histology') return !route.params.section ? 'dashboard' : ['stats', 'errors'].includes(route.params.section) ? 'progress' : 'study';
    if (['progress', 'stats', 'rewards', 'portfolio'].includes(name)) return 'progress';
    if (name === 'community' || name === 'teachers' || name === 'rating') return 'community';
    if (['profile', 'settings', 'key'].includes(name)) return 'profile';
    if (isTheoryRoute(route) || trainingRoute(route)) return 'study';
    return null;
  }
  const NEW_MOBILE_NAV_ITEMS = [
    { key: 'home', section: 'dashboard', label: 'Главная', icon: 'home' },
    { key: 'study', section: 'study', label: 'Учёба', icon: 'book' },
    { key: 'progress', section: 'progress', label: 'Прогресс', icon: 'stats' },
    { key: 'community', section: 'community', label: 'Сообщество', icon: 'users' },
  ];

  /* «Теория» — справочник, не зависящий от базы: конспекты, а
     также навыки, открытые из теории (?from=theory). Те же навыки из ленты
     тренировки остаются тренировкой: лента не пропадает, подсвечена
     «Тренировка». Билеты — только тренировка (лента «Билеты»), в теории их нет. */
  function isTheoryRoute(route) {
    return route.name === 'theory' || route.name === 'myology' || route.name === 'anatomy-oral' || route.name === 'cns-theory' || route.name === 'splanch-theory' ||
      (route.name === 'anatomy-skills' && route.params.from === 'theory');
  }
  AT.isTheoryRoute = isTheoryRoute;

  function updateMobileNav(route, histology) {
    const admin = route.name === 'admin';
    const adminItems = admin && AT.admin && AT.admin.isAdmin() ? AT.admin.navItems() : null;
    const fresh = !adminItems && newNavigation();
    const items = adminItems || (fresh
      ? NEW_MOBILE_NAV_ITEMS.map(item => Object.assign({}, item, { href: primaryHref(item.section, lastSubject) }))
      : histology ? MOBILE_NAV_ITEMS.histology : MOBILE_NAV_ITEMS.anatomy);
    // «Теория» — самостоятельный раздел: в нём живут оба конспекта, навыки,
    // билеты, поэтому он не подсвечивает «Тренировку».
    const theoryRoute = isTheoryRoute(route);
    let active;
    if (adminItems) active = route.params.section && items.some(item => item.key === route.params.section) ? route.params.section : 'overview';
    else if (fresh) {
      const section = primarySection(route);
      const item = NEW_MOBILE_NAV_ITEMS.find(entry => entry.section === section);
      active = item ? item.key : null;
    } else active = histology ? (route.params.section || 'setup') : (theoryRoute ? 'theory' : trainingRoute(route) ? 'tests' : route.name);
    const links = document.querySelectorAll('[data-mobile-nav]');
    links.forEach((link, i) => { link.hidden = i >= items.length; });
    const bar = links[0] && links[0].parentElement;
    if (bar) bar.style.setProperty('--mobile-nav-count', String(items.length));
    items.forEach((item, i) => {
      const link = links[i];
      if (!link) return;
      link.dataset.mobileNav = item.key;
      link.href = item.href;
      link.innerHTML = ui.icon(item.icon) + '<span>' + item.label + '</span>';
      link.setAttribute('aria-label', item.label);
      link.title = item.label;
      const isActive = active === item.key;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
  }

  /* Короткое имя выбранной базы для строки пути: «Коллоквиум 2 · Миология»,
     «Зачёт · Остеология и миология», «Стом. Коллоквиум 2 · Спланхнология». */
  function baseShortLabel(module) {
    if (!module) return '';
    const unit = module.kind === 'credit' ? 'Зачёт' : 'Коллоквиум ' + (module.number || module.id);
    return (String(module.id).indexOf('stom-') === 0 ? 'Стом. ' : '') + unit + (module.name ? ' · ' + module.name : '');
  }
  AT.baseShortLabel = baseShortLabel;

  // Бейдж с выбранной базой после пути: только в анатомии, ведёт в «Базы».
  function updateContextBase(route, histology) {  // histology — предмет гистология
    const badge = document.getElementById('contextBase');
    if (!badge) return;
    // Ушли с «Баз» вручную — исходный раздел больше не актуален.
    if (route.name !== 'tests') {
      try { sessionStorage.removeItem(BANK_RETURN_KEY); } catch (e) { /* ignore */ }
    }
    const label = histology || route.name === 'admin' ? '' : baseShortLabel(AT.colloquium);
    badge.hidden = !label;
    if (!label) return;
    badge.textContent = label;
    badge.title = 'Выбранная база: ' + label + '. Сменить — в «Базах»';
    badge.setAttribute('aria-label', 'Выбранная база: ' + label + '. Открыть «Базы»');
  }

  // histology — экран гистологии; subjectName — предмет в пути (на общих
  // экранах новой навигации — последний выбранный).
  function updateContext(route, histology, subjectName) {
    const subject = document.getElementById('contextSubject');
    const page = document.getElementById('contextPage');
    const histologySubject = subjectName ? subjectName === 'histology' : histology;
    updateContextBase(route, histologySubject);
    // Путь под шапкой одинаковый в обеих навигациях: предмет, текущий раздел
    // и бейдж базы — иначе на вложенных экранах непонятно, где находишься.
    const labels = {dashboard:'Главная', tests:'Тренировка · Базы', train:'Тренировка · Тесты', exam:'Экзамен', run:'Задания', summary:'Результат', portfolio:'Портфель', stats:'Статистика', rating:'Общий рейтинг', rewards:'Награды и оформление', settings:'Настройки', profile:'Профиль', 'anatomy-skills':'Практические навыки', 'anatomy-oral':'Теория · 1 коллоквиум', myology:'Теория · 2 коллоквиум', 'cns-theory':'Теория · 4 коллоквиум', 'splanch-theory':'Теория · 3 коллоквиум', theory:'Теория', teachers:'Отзывы о преподавателях', admin:'Админ-панель', study:'Учёба', progress:'Мой прогресс', community:'Сообщество'};
    const histologyLabels = {setup:'Препараты', atlas:'Атлас', structures:'Структуры', theory:'Тесты по теории', errors:'Ошибки', stats:'Статистика'};
    if (route.name === 'admin') {
      const section = AT.admin && (AT.admin.get(route.params.section) || AT.admin.list()[0]);
      subject.textContent = 'Админ-панель';
      subject.href = '#/admin';
      subject.title = 'Админ-панель';
      page.textContent = section ? section.label : 'Обзор';
      return;
    }
    subject.textContent = histologySubject ? 'Гистология' : 'Анатомия';
    subject.href = histologySubject ? '#/histology' : '#/';
    // База выбирается в разделе «Базы»; здесь — путь и бейдж-ссылка на «Базы».
    subject.title = histologySubject ? 'Гистология' : 'Анатомия';
    const theorySkills = route.name === 'anatomy-skills' && route.params.from === 'theory'
      ? 'Теория · Навыки · ' + (['2', '3', '4'].includes(route.params.colloquium) ? route.params.colloquium : '1') + ' коллоквиум' : '';
    const myologyTickets = route.name === 'myology-tickets' ? 'Тренировка · Билеты · 2 коллоквиум' : route.name === 'anatomy-tickets' ? 'Тренировка · Билеты · 1 коллоквиум' : '';
    page.textContent = histology ? (histologyLabels[route.params.section] || 'Препараты') : (theorySkills || myologyTickets || labels[route.name] || 'Страница');
  }

  /* Что есть у выбранной базы для ТРЕНИРОВКИ, кроме тестов: лента
     «Тесты · Экзамен · Навыки · Билеты», навыки тренировки и главная.
     «Теория» от базы не зависит и показывает всё (см. views-theory.js):
       1 коллоквиум      → конспект, навыки и билеты 1-го коллоквиума;
       2 коллоквиум      → конспект и навыки 2-го коллоквиума;
       3 коллоквиум      → конспект и навыки спланхнологии;
       4 коллоквиум      → конспект и навыки ЦНС;
       зачёт «Спланхнология и ЦНС» → конспекты и навыки спланхнологии и ЦНС;
       зачёт «Остеология и миология» → всё перечисленное для 1 и 2;
       остальные базы    → только тесты (и экзамен, если он есть).
     Навыки другой базы в тренировке не открываются даже по прямой ссылке. */
  const MATERIALS = {
    '1': { notes: ['1'], skills: ['1'], tickets: ['1'] },
    '2': { notes: ['2'], skills: ['2'], tickets: ['2'] },
    '3': { notes: ['3'], skills: ['3'], tickets: [] },
    '4': { notes: ['4'], skills: ['4'], tickets: [] },
    'credit-1': { notes: ['1', '2'], skills: ['1', '2'], tickets: ['1', '2'] },
    'credit-2': { notes: ['3', '4'], skills: ['3', '4'], tickets: [] }
  };
  function baseMaterials() {
    const m = MATERIALS[AT.colloquium.id] || { notes: [], skills: [], tickets: [] };
    return {
      notes: m.notes.slice(), skills: m.skills.slice(), tickets: m.tickets.length > 0, ticketSets: m.tickets.slice(),
      exam: !!AT.colloquium.examAvailable,
      theory: m.notes.length > 0 || m.skills.length > 0 || m.tickets.length > 0
    };
  }
  AT.baseMaterials = baseMaterials;
  /** Навыки и билеты конкретной базы — для подсказок в разделе «Базы». */
  AT.materialsFor = id => {
    const m = MATERIALS[id];
    return { skills: m ? m.skills.slice() : [], tickets: !!(m && m.tickets.length) };
  };

  /* Онбординг: базу выбрал сам человек или ещё нет. Новичок (нет сохранённого
     выбора и ни одного прохождения) с главной попадает сначала в «Базы», а
     после выбора — туда, куда шёл (#/tests?next=train|skills|study|home). Тот, кто уже
     занимался на базе по умолчанию, считается выбравшим её. */
  const BASE_KEY = 'anatomy-colloquium-selected';
  const NEXT_ROUTES = { train: '#/train', skills: '#/anatomy-skills', study: '#/study', home: '#/' };
  AT.nextRoute = key => NEXT_ROUTES[key] || null;
  // При обычной смене базы сохраняем текущий экран; NEXT_ROUTES используется
  // только для явного первого выбора из онбординга. returnHash — исходный раздел,
  // откуда человек пришёл в «Базы» по бейджу в строке пути: после смены базы
  // возвращаемся туда, а не остаёмся в «Тестах».
  AT.baseSwitchTarget = (currentHash, nextRoute, returnHash) => NEXT_ROUTES[nextRoute] ||
    (typeof returnHash === 'string' && /^#\//.test(returnHash) && !/^#\/tests(?:\?|$)/.test(returnHash) ? returnHash :
    (typeof currentHash === 'string' && currentHash.charAt(0) === '#' ? currentHash : '#/'));
  const BANK_RETURN_KEY = 'medzo-bank-return';
  AT.storeBankReturn = function (hash) {
    try { sessionStorage.setItem(BANK_RETURN_KEY, hash); return true; } catch (e) { return false; }
  };
  AT.bankReturnHash = function () {
    try {
      const h = sessionStorage.getItem(BANK_RETURN_KEY);
      return (typeof h === 'string' && /^#\//.test(h) && !/^#\/tests(?:\?|$)/.test(h)) ? h : null;
    } catch (e) { return null; }
  };
  AT.takeBankReturn = function () {
    const h = AT.bankReturnHash();
    try { sessionStorage.removeItem(BANK_RETURN_KEY); } catch (e) { /* ignore */ }
    return h;
  };
  AT.baseChosen = function () {
    try { if (localStorage.getItem(BASE_KEY)) return true; } catch (e) { return true; }
    const state = AT.getState();
    return !!(state && state.sessions && state.sessions.length);
  };
  AT.markBaseChosen = function (id) {
    try { localStorage.setItem(BASE_KEY, id || AT.colloquium.id); return true; } catch (e) { return false; }
  };

  // Тренировочные навыки — строго по базе: прямая ссылка на навыки, которых
  // у базы нет, объясняет, где они есть. Теория (конспекты, билеты,
  // навыки из теории) открывается всегда.
  function materialGuard(route) {
    if (isTheoryRoute(route)) return null;
    const m = baseMaterials();
    let missing = '';
    if (route.name === 'anatomy-skills' && !m.skills.length) missing = 'Практических навыков';
    const ticketSet = route.name === 'anatomy-tickets' ? '1' : route.name === 'myology-tickets' ? '2' : '';
    if (ticketSet && !m.ticketSets.includes(ticketSet)) {
      // Билеты открываются только из тренировки базы, у которой они есть.
      const where = ticketSet === '1' ? '«1 коллоквиум» или зачёт «Остеология и миология»' : '«2 коллоквиум» или зачёт «Остеология и миология»';
      return {
        title: 'Нет в выбранной базе',
        html: '<div class="view">' + ui.emptyState('info', 'Билетов ' + ticketSet + ' коллоквиума нет в базе «' + AT.utils.esc(AT.colloquium.name) + '»',
          'Билеты — часть тренировки: выберите базу ' + where + ', и в ленте тренировки появится «Билеты».',
          '<a class="btn btn--primary" href="#/tests">Открыть «Базы»</a>') + '</div>'
      };
    }
    if (!missing) return null;
    return {
      title: 'Нет в выбранной базе',
      html: '<div class="view">' + ui.emptyState('info', missing + ' нет в базе «' + AT.utils.esc(AT.colloquium.name) + '»',
        'Тренировка привязана к базе. Навыки обоих коллоквиумов всегда есть в «Теории».',
        '<a class="btn btn--primary" href="#/theory?section=skills">Навыки в «Теории»</a><a class="btn btn--ghost" href="#/tests">Открыть «Базы»</a>') + '</div>'
    };
  }

  // Лента тренировки — короткая и постоянная: тесты, экзамен, навыки, билеты
  // (если они есть у базы), ошибки. Теория сюда не дублируется — для неё есть
  // отдельный раздел «Теория». Экзамен показывается только у баз, у которых он есть.
  function trainingSections() {
    const sections = [
      { key: 'tests', label: 'Базы', href: '#/tests' },
      { key: 'train', label: 'Тесты', href: '#/train' }
    ];
    const m = baseMaterials();
    if (m.exam) {
      sections.push({ key: 'exam', label: AT.colloquium.kind === 'credit' ? 'Пробный зачёт' : 'Экзамен', href: '#/exam' });
    }
    if (m.skills.length) {
      sections.push({ key: 'skills', label: 'Навыки', href: '#/anatomy-skills', match: r => r.name === 'anatomy-skills' });
    }
    // Билеты: 1 коллоквиум — #/anatomy-tickets, 2 коллоквиум — #/myology-tickets; у зачёта оба.
    if (m.tickets) {
      const both = m.ticketSets.length > 1;
      if (m.ticketSets.includes('1')) {
        sections.push({ key: 'tickets', label: both ? 'Билеты · 1' : 'Билеты', href: '#/anatomy-tickets', match: r => r.name === 'anatomy-tickets' });
      }
      if (m.ticketSets.includes('2')) {
        sections.push({ key: 'tickets-2', label: both ? 'Билеты · 2' : 'Билеты', href: '#/myology-tickets', match: r => r.name === 'myology-tickets' });
      }
    }
    return sections;
  }
  // Экраны, которые относятся к тренировке: у них общая лента разделов.
  function trainingRoute(route) {
    if (isTheoryRoute(route)) return false;
    return ['tests', 'train', 'exam', 'anatomy-skills', 'anatomy-tickets', 'myology-tickets', 'run', 'summary'].includes(route.name) ||
      trainingSections().some(section => section.match && section.match(route));
  }
  function trainingNav(route) {
    const nav = document.createElement('nav');
    if (newNavigation()) {
      nav.className = 'training-back-nav';
      nav.setAttribute('aria-label', 'Вернуться к разделу Учёба');
      nav.innerHTML = '<a href="#/study"><span aria-hidden="true">←</span> Назад к учёбе</a>';
      return nav;
    }
    nav.className = 'anatomy-training-nav';
    nav.setAttribute('aria-label', 'Разделы тренировки по анатомии');
    nav.innerHTML = trainingSections().map(section => {
      const active = section.match ? section.match(route) : route.name === section.key;
      return '<a href="' + section.href + '"' + (active ? ' class="is-active" aria-current="page"' : '') + '>' + section.label + '</a>';
    }).join('');
    // На телефоне лента прокручивается — активный раздел должен быть виден.
    requestAnimationFrame(() => {
      const active = nav.querySelector('.is-active');
      if (active && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, active.offsetLeft - 8);
    });
    return nav;
  }

  /* Компактные кнопки: если подпись («Проверить», «Далее», «Пропустить»…)
     переносится на вторую строку — на маленьком экране или в узком футере —
     остаётся только иконка или символ (галочка, skip, стрелка). */
  function compactButtons(root) {
    if (!root || !root.querySelectorAll) return;
    // Сначала все записи, потом все чтения, потом снова записи: иначе каждая
    // кнопка заставляет браузер заново пересчитывать раскладку всей страницы.
    const buttons = Array.prototype.filter.call(root.querySelectorAll('.btn'), function (btn) { return btn.querySelector('.btn-text'); });
    if (!buttons.length) return;
    buttons.forEach(function (btn) { btn.classList.remove('btn--compact'); });
    const wrapped = buttons.map(function (btn) {
      const cs = window.getComputedStyle(btn);
      const lh = cs.lineHeight === 'normal' ? parseFloat(cs.fontSize) * 1.25 : parseFloat(cs.lineHeight);
      const single = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) +
        (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0) + lh;
      return btn.offsetHeight > single + 2;
    });
    buttons.forEach(function (btn, i) { if (wrapped[i]) btn.classList.add('btn--compact'); });
  }
  // На телефоне и в Telegram resize приходит при каждом показе/скрытии панели
  // браузера или клавиатуры; подписи кнопок зависят только от ширины.
  let compactTimer = 0, compactWidth = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth === compactWidth) return;
    compactWidth = window.innerWidth;
    clearTimeout(compactTimer);
    compactTimer = setTimeout(function () { compactButtons(root); }, 120);
  });

  // Фокус-режим собирается за одну отрисовку: экран упражнения сам просит его
  // в mount (MedzoFocusMode.enter), всё остальное — обычные страницы.
  // Последняя обычная (не фокусная) страница — туда ведёт «Назад» из чтения.
  let lastPlainHash = null;
  AT.lastPlainHash = () => lastPlainHash;
  function render() {
    const focus = window.MedzoFocusMode;
    if (focus) focus.begin();
    let shown = true;
    try { shown = renderRoute() !== false; } finally {
      // Первый настоящий экран готов — убираем заставку загрузки (js/boot.js).
      // Заглушка ленивого раздела («Загружаем…») — ещё не экран: ждём следующей отрисовки.
      if (shown && window.MedzoBoot) window.MedzoBoot.ready();
      if (focus) {
        focus.commit();
        // Заглушка «Загружаем…» перед ленивой загрузкой — не страница: иначе
        // «Назад» из билетов или конспекта вёл бы на тот же адрес.
        if (shown && !focus.isRequested()) lastPlainHash = location.hash || '#/';
      }
      // Плашки навигации (предложение, знакомство, отзыв) — после фокус-режима:
      // внутри упражнения их нет.
      if (window.MedzoNav) window.MedzoNav.renderPrompt(currentRoute.name);
    }
  }

  function renderRoute() {
    runCleanups();
    // Свежая навигация (смена хэша) — сигнал применить параметры из URL.
    // Перерисовки по кликам (AT.rerender) состояние настройки не затирают.
    const freshNavigation = location.hash !== lastRenderedHash;
    lastRenderedHash = location.hash;
    const route = parseHash();
    currentRoute = route;
    if (newNavigation() && (route.name === 'stats' && route.params.rating === '1' || route.name === 'histology' && route.params.section === 'stats' && route.params.rating === '1')) {
      location.replace('#/rating');
      return false;
    }
    // Отдельной страницы «Ошибки» больше нет: старые ссылки и закладки ведут
    // в «Тесты» с «Умной очередью» — ошибки в ней идут первыми.
    if (route.name === 'mistakes') {
      location.replace('#/train?scope=smart');
      return false;
    }
    // Билеты 1 коллоквиума переехали из устной подготовки в свой раздел.
    if (route.name === 'anatomy-oral' && route.params.section === 'tickets') {
      location.replace('#/anatomy-tickets');
      return false;
    }
    // Карточек 1 коллоквиума больше нет (в обеих навигациях): старые ссылки —
    // в конспект. Сохранённые самооценки карточек не удаляются и синхронизируются.
    if (route.name === 'anatomy-oral' && route.params.section === 'cards') {
      location.replace('#/anatomy-oral?section=notes');
      return false;
    }

    // В новой навигации корень гистологии (#/histology) — её главная:
    // её рисует сам экран гистологии (js/views-histology.js).
    let viewName = ROUTES[route.name] || 'notFound';
    if (viewName !== 'histology' && AT.views.histology && AT.views.histology.onLeave) AT.views.histology.onLeave();
    const histologyView = viewName === 'histology';
    const subject = routeSubject(route, viewName);
    const histologySubject = subject === 'histology';
    if (subject) lastSubject = subject;
    // В новой навигации общие экраны (профиль, сообщество…) остаются в предмете,
    // с которым работали; в прежней всё, кроме гистологии, — анатомия.
    const shownSubject = newNavigation() && viewName !== 'admin' ? (subject || lastSubject) : (histologySubject ? 'histology' : 'anatomy');
    syncSubject(shownSubject === 'histology', histologyView ? (route.params.section || 'setup') : null, viewName === 'admin');
    syncAdminAccess();
    updateMobileNav(route, shownSubject === 'histology');
    updateContext(route, shownSubject === 'histology', shownSubject);

    const guard = materialGuard(route);
    if (guard) {
      root.innerHTML = guard.html;
      if (trainingRoute(route)) { const el = root.querySelector('.view'); if (el) el.prepend(trainingNav(route)); }
      document.title = guard.title + ' · Medzo';
      updateNav(route.name);
      return;
    }

    // Параметры тренировки остаются в адресе: ссылками с темой и избранным
    // можно делиться, и они переживают перезагрузку страницы.
    // «Избранные» теперь фильтр, а не режим: старая ссылка ?scope=favorites
    // открывает то же, что раньше, — все избранные выбранных тем вперемешку.
    const urlScope = ['favorites', 'due', 'smart', 'unseen', 'all'].includes(route.params.scope) ? route.params.scope : '';
    const urlFavorites = route.params.favorites === '1' || urlScope === 'favorites';
    if (viewName === 'trainSetup' && freshNavigation && (route.params.topic || urlScope || route.params.favorites)) {
      if (route.params.topic) AT.setup.train.topics = route.params.topic === 'all' ? ['all'] : [route.params.topic];
      if (urlScope) AT.setup.train.scope = urlScope === 'favorites' ? 'all' : urlScope;
      // Ссылка с параметрами тренировки задаёт фильтр явно: «На сегодня» из
      // «Моего прогресса» — по всем вопросам, «Избранные» — только по отмеченным.
      AT.setup.train.favoritesOnly = urlFavorites;
      // Повторение на сегодня и работа над ошибками — по всем темам базы.
      if ((urlScope === 'due' || urlScope === 'smart') && !route.params.topic) AT.setup.train.topics = ['all'];
      // «Ещё порция» сверх дневной (#/train?scope=due&more=1).
      AT.setup.train.extra = route.params.scope === 'due' && route.params.more === '1';
    }

    if (viewName === 'histology' && !histologyReady) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Гистология</h1><p>Загружаем тренажёр…</p></div></div>';
      updateNav(route.name);
      loadHistology().then(() => { if (parseHash().name === 'histology') render(); }).catch(err => {
        console.error(err);
        if (parseHash().name !== 'histology') return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить гистологию</h1><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn btn--primary" id="histologyRetry">Повторить</button></div></div>';
        root.querySelector('#histologyRetry').addEventListener('click', render);
      });
      return false;
    }

    if (viewName === 'teacherReviews' && !AT.views.teacherReviews) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Отзывы о преподавателях</h1><p>Загружаем материалы…</p></div></div>';
      updateNav(route.name);
      loadTeacherReviews().then(() => { if (parseHash().name === 'teachers') render(); }).catch(err => {
        console.error(err);
        if (parseHash().name !== 'teachers') return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить отзывы</h1><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn btn--primary" id="teacherReviewsRetry">Повторить</button></div></div>';
        root.querySelector('#teacherReviewsRetry').addEventListener('click', render);
      });
      return false;
    }

    if (viewName === 'anatomyOral' && !anatomyOralReady) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Устная подготовка</h1><p>Загружаем материалы…</p></div></div>';
      updateNav(route.name);
      loadAnatomyOral().then(() => { if (parseHash().name === 'anatomy-oral') render(); }).catch(err => {
        console.error(err); if (parseHash().name !== 'anatomy-oral') return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить материалы</h1><button class="btn btn--primary" id="oralRetry">Повторить</button></div></div>';
        root.querySelector('#oralRetry').addEventListener('click', render);
      }); return false;
    }

    if (NOTES_SETS[viewName] && !notesReady[viewName]) {
      const set = NOTES_SETS[viewName];
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>' + set.title + '</h1><p>Загружаем материалы…</p></div></div>';
      updateNav(route.name);
      loadNotes(viewName).then(() => { if (parseHash().name === set.route) render(); }).catch(err => {
        console.error(err); if (parseHash().name !== set.route) return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить конспект</h1><button class="btn btn--primary" id="cnsTheoryRetry">Повторить</button></div></div>';
        root.querySelector('#cnsTheoryRetry').addEventListener('click', render);
      }); return false;
    }

    if (viewName === 'anatomyTickets' && !anatomyTicketsReady) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Билеты · 1 коллоквиум</h1><p>Загружаем материалы…</p></div></div>';
      updateNav(route.name);
      loadAnatomyTickets().then(() => { if (parseHash().name === 'anatomy-tickets') render(); }).catch(err => {
        console.error(err); if (parseHash().name !== 'anatomy-tickets') return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить билеты</h1><button class="btn btn--primary" id="ticketsRetry">Повторить</button></div></div>';
        root.querySelector('#ticketsRetry').addEventListener('click', render);
      }); return false;
    }

    if (viewName === 'anatomySkillsAll' && !AT.views.anatomySkillsAll) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Практические навыки</h1><p>Загружаем тренировку…</p></div></div>';
      updateNav(route.name);
      // Хаб сам подтягивает ресурсы нужного коллоквиума; здесь достаточно самого модуля.
      loadSkillsHub().then(() => { if (parseHash().name === 'anatomy-skills') render(); }).catch(err => {
        console.error(err);
        if (parseHash().name !== 'anatomy-skills') return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить навыки</h1><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn btn--primary" id="skillsHubRetry">Повторить</button></div></div>';
        root.querySelector('#skillsHubRetry').addEventListener('click', render);
      });
      return false;
    }

    if (viewName === 'theory' && !AT.views.theory) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Теория</h1><p>Загружаем материалы…</p></div></div>';
      updateNav(route.name);
      loadTheory().then(() => { if (parseHash().name === 'theory') render(); }).catch(err => {
        console.error(err);
        if (parseHash().name !== 'theory') return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить теорию</h1><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn btn--primary" id="theoryRetry">Повторить</button></div></div>';
        root.querySelector('#theoryRetry').addEventListener('click', render);
      });
      return false;
    }

    if ((viewName === 'myology' || viewName === 'myologyTickets') && !myologyReady) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>' + (viewName === 'myology' ? 'Миология' : 'Билеты') + ' · 2 коллоквиум</h1><p>Загружаем материалы…</p></div></div>';
      updateNav(route.name);
      loadMyology().then(() => {if (parseHash().name === route.name) render();}).catch(err => {
        console.error(err);if(parseHash().name !== route.name)return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить материалы</h1><button class="btn btn--primary" id="myologyRetry">Повторить</button></div></div>';
        root.querySelector('#myologyRetry').addEventListener('click', render);
      });
      return false;
    }

    // Старая «Панель разработчика» стала админ-панелью.
    if (route.name === 'dev') {
      location.replace('#/admin');
      return false;
    }

    if (viewName === 'admin' && !AT.views.admin) {
      root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Админ-панель</h1><p>Загружаем…</p></div></div>';
      updateNav(route.name);
      loadAdmin().then(() => { if (parseHash().name === 'admin') render(); }).catch(err => {
        console.error(err);
        if (parseHash().name !== 'admin') return;
        root.innerHTML = '<div class="view"><div class="card card--pad"><h1>Не удалось загрузить админ-панель</h1><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn btn--primary" id="adminRetry">Повторить</button></div></div>';
        root.querySelector('#adminRetry').addEventListener('click', render);
      });
      return false;
    }

    // Ключ ответов переехал в настройки: старые ссылки и закладки ведут туда.
    if (route.name === 'key') {
      location.replace('#/settings?section=key');
      return false;
    }

    const view = AT.views[viewName];
    let result;
    try {
      result = view ? view(route.params) : notFound();
    } catch (err) {
      console.error(err);
      result = errorView(err);
    }

    root.innerHTML = result.html;
    if (trainingRoute(route) && !['run','summary'].includes(route.name)) { const view=root.querySelector('.view'); if (view) view.prepend(trainingNav(route)); }
    if (result.mount) {
      try {
        result.mount(root);
      } catch (err) {
        console.error(err);
      }
    }
    document.title = subject === 'histology' ? (result.title || 'Гистология') + ' · Medzo' : viewName === 'admin' ? (result.title || 'Админ-панель') + ' · Medzo' : (result.title || 'Тренажёр') + ' · Анатомия — ' + (AT.colloquium.kind === 'credit' ? 'зачёт' : 'коллоквиум') + ' · Medzo';
    compactButtons(root);
    updateNav(route.name);
    ui.newYearGift(route.name);
    ui.settingsTip(route.name);
    // Событие о новых отзывах может прийти до или после отрисовки профиля.
    updateFeedbackUnread(feedbackUnread);
    const routeKey = route.name + ':' + JSON.stringify(route.params);
    if (routeKey !== lastRouteKey) {
      window.scrollTo(0, 0);
      lastRouteKey = routeKey;
    }
    // Ссылки на блок настроек: ?section=key|data|feedback|navigation.
    const settingsSection = route.name === 'settings' && SETTINGS_SECTIONS[route.params.section];
    if (settingsSection) {
      const sec = root.querySelector('#' + settingsSection);
      if (sec) requestAnimationFrame(() => sec.scrollIntoView({ block: 'start' }));
    }

    const viewEl = root.querySelector('.view');
    if (viewEl) viewEl.classList.add('is-entering');
  }

  const SETTINGS_SECTIONS = { key: 'keySection', data: 'dataSection', feedback: 'feedbackSection', navigation: 'navigationSection', pwa: 'pwaInstallSection' };

  function updateNav(name) {
    if (!nav) return;
    const hash = parseHash();
    const theoryRoute = isTheoryRoute(hash);
    const active = theoryRoute ? 'theory' : trainingRoute(hash) ? 'tests' : name;
    nav.querySelectorAll('[data-route]').forEach((link) => {
      const r = link.getAttribute('data-route');
      const isActive = r === active || (active === 'dashboard' && r === 'dashboard');
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-sidebar-route]').forEach((link) => {
      const isActive = link.getAttribute('data-sidebar-route') === active;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    // Четыре раздела новой навигации: ссылки зависят от предмета.
    const section = primarySection(hash);
    // Профиль в новой навигации — значок в шапке: он и подсвечивается.
    if (profileWrap) {
      profileWrap.classList.toggle('is-new-nav', newNavigation());
      if (!newNavigation()) closeProfileMenu();
    }
    if (profileMenuToggle) {
      profileMenuToggle.setAttribute('aria-label', desktopProfileMenu() ? 'Открыть меню профиля' : 'Открыть профиль');
      profileMenuToggle.setAttribute('aria-haspopup', desktopProfileMenu() ? 'true' : 'false');
    }
    updateProfileAdminLink();
    const profile = document.getElementById('topbarProfile');
    if (profile) {
      const onProfile = newNavigation() && section === 'profile';
      profile.classList.toggle('is-active', onProfile);
      if (onProfile) profile.setAttribute('aria-current', 'page'); else profile.removeAttribute('aria-current');
    }
    document.querySelectorAll('[data-primary-route]').forEach((link) => {
      const key = link.getAttribute('data-primary-route');
      link.setAttribute('href', primaryHref(key, lastSubject));
      const isActive = key === section;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function notFound() {
    return {
      title: 'Страница не найдена',
      html: '<div class="view">' + ui.emptyState('info', 'Такой страницы нет',
        'Возможно, ссылка устарела.', '<a class="btn btn--primary" href="#/">На главную</a>') + '</div>',
    };
  }

  function errorView(err) {
    return {
      title: 'Ошибка',
      html: '<div class="view">' + ui.emptyState('info', 'Что-то пошло не так',
        String(err && err.message ? err.message : err),
        '<a class="btn btn--primary" href="#/">На главную</a>') + '</div>',
    };
  }

  AT.rerender = render;
  AT.route = () => currentRoute.name;
  /** Переход без ожидания hashchange (и без двойной отрисовки). */
  AT.go = function (hash) {
    if (location.hash === hash) {
      render();
    } else {
      location.hash = hash;
      render();
    }
  };

  /* ------------------------------------------------------------- глобальные */

  document.addEventListener('click', (e) => {
    const link=e.target.closest('[data-mobile-nav]');
    if(link && link.getAttribute('href').startsWith('#/histology?') && location.hash===link.getAttribute('href') && !e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&e.button===0 && AT.views.histology?.openSection){
      const section=new URLSearchParams(link.hash.split('?')[1]||'').get('section');if(section){e.preventDefault();AT.views.histology.openSection(section);}
    }
    const el = e.target.closest('[data-action="toggle-theme"]');
    if (!el) return;
    const next = ui.toggleTheme();
    ui.toast(next === 'dark' ? 'Тёмная тема' : 'Светлая тема');
  });

  // Версию навигации меняет сам человек (плашка, настройки): перерисовываем
  // меню и текущий экран на месте, без перезагрузки и без потери состояния.
  window.addEventListener('medzo-navigation-change', () => render());

  window.addEventListener('hashchange', () => {
    if (location.hash === lastRenderedHash) return;
    render();
    // При смене страницы переносим фокус в контент: скринридер объявляет новое
    // место, клавиатура продолжает с начала раздела. Программные переходы AT.go
    // (например, старт тренировки) фокус не трогают — событие уже погашено.
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
  });

  // Бейдж базы в пути: запоминаем текущий раздел, чтобы после смены базы в
  // «Базах» вернуться сюда, а не остаться в «Тестах».
  const contextBase = document.getElementById('contextBase');
  if (contextBase) contextBase.addEventListener('click', () => {
    const h = location.hash || '#/';
    if (!/^#\/tests(?:\?|$)/.test(h)) AT.storeBankReturn(h);
  });

  const moduleSelect = document.getElementById('colloquiumSelect');
  if (moduleSelect) {
    moduleSelect.value = AT.colloquium.id;
    moduleSelect.addEventListener('change', () => {
      try {
        // Сохраняем незавершённую сессию до перезагрузки и переключения банка.
        AT.save(true);
        localStorage.setItem(BASE_KEY, moduleSelect.value);
        // При обычной смене базы остаёмся на текущем экране. Переход в
        // выбранный раздел выполняется только при явном nextRoute онбординга.
        location.hash = AT.baseSwitchTarget(location.hash, moduleSelect.dataset.nextRoute, AT.takeBankReturn());
        delete moduleSelect.dataset.nextRoute;
        // Иначе браузер вернёт прокрутку списка баз и раздел откроется с середины.
        window.scrollTo(0, 0);
        location.reload();
      } catch (e) {
        delete moduleSelect.dataset.nextRoute;
        moduleSelect.value = AT.colloquium.id;
        ui.toast('Не удалось переключить раздел: проверьте доступ к хранилищу браузера', 'warn');
      }
    });
    // Разделы новой навигации в шапке: значок и подпись.
    document.querySelectorAll('#primaryNav [data-nav-icon]').forEach(link => {
      const label = link.textContent.trim();
      link.innerHTML = ui.icon(link.dataset.navIcon) + '<span class="primary-nav__label"></span>';
      link.querySelector('.primary-nav__label').textContent = label;
    });
    const sidebar = document.getElementById('courseSidebar');
    sidebar.querySelectorAll('[data-nav-icon]').forEach(link => {
      const label = link.textContent.trim();
      link.innerHTML = ui.icon(link.dataset.navIcon) + '<span class="course-nav-label"></span>';
      link.querySelector('.course-nav-label').textContent = label;
      link.setAttribute('aria-label', label); link.title = label;
    });
    window.initCourseDrawer(sidebar, document.getElementById('courseToggle'), document.getElementById('courseBackdrop'));
  }

  /* ---------------------------------------------------------------- запуск */

  if (AT.colloquium.kind === 'credit') {
    const examLink = nav.querySelector('[data-route="exam"]');
    if (examLink) examLink.textContent = 'Пробный зачёт';
    document.querySelectorAll('[data-sidebar-route="exam"]').forEach(link => { link.querySelector('.course-nav-label').textContent = 'Пробный зачёт'; link.setAttribute('aria-label', 'Пробный зачёт'); link.title = 'Пробный зачёт'; });
  }
  ui.applyTheme();
  ui.claimNewYearGift();
  AT.game.applyAppearance();
  render();

  // Остальные базы подгружаются в фоне; когда все на месте — досинхронизируем
  // достижения и перерисуем текущий экран, если он зависит от всех баз сразу.
  if (window.MedzoBanks && typeof window.MedzoBanks.ensure === 'function') {
    window.MedzoBanks.ensure().then(() => {
      try {
        if (window.AT && window.AT.game && typeof window.AT.game.syncAchievements === 'function') window.AT.game.syncAchievements();
        const route = typeof window.AT.route === 'function' ? window.AT.route() : null;
        if (route && ['portfolio', 'rewards', 'tests'].includes(route) && typeof window.AT.rerender === 'function') window.AT.rerender();
      } catch (_) { /* фоновая подгрузка баз не должна ломать страницу */ }
    }).catch(() => { /* без остальных баз страница работает */ });
  }

})();
