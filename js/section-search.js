/* Поиск по разделам приложения. Индекс намеренно состоит только из экранов и их синонимов. */
(function (root) {
  'use strict';

  const entries = [
    { id: 'home', title: 'Главная', description: 'Стартовая страница приложения.', aliases: ['главная', 'домой', 'начало', 'старт', 'домашняя страница'], href: () => '#/' },
    { id: 'study', title: 'Учёба', description: 'Тренировка, тесты и учебная теория.', aliases: ['учеба', 'учиться', 'заниматься', 'занятия', 'обучение', 'подготовка', 'учебный раздел', 'материалы', 'учебный процесс', 'анатомия'], href: (mode, subject) => mode === 'new' ? (subject === 'histology' ? '#/study?subject=histology' : '#/study') : '#/tests' },
    { id: 'tests', title: 'Тесты и тренировка', description: 'Базы, темы и режимы проверки знаний.', aliases: ['тест', 'тесты', 'тестирование', 'тренировка', 'тренироваться', 'практика', 'проверка', 'проверка знаний', 'контроль знаний', 'задания', 'экзамен', 'зачет', 'коллоквиум', 'базы', 'вопросы', 'пройти тест'], href: (mode, subject) => mode === 'new' ? (subject === 'histology' ? '#/study?subject=histology' : '#/study') : '#/tests' },
    { id: 'theory', title: 'Теория и конспекты', description: 'Теоретические материалы и конспекты.', aliases: ['теория', 'конспект', 'конспекты', 'лекции', 'учебник', 'материал', 'спланхнология', 'цнс'], href: (mode, subject) => subject === 'histology' ? '#/histology?section=theory' : mode === 'new' ? '#/anatomy-oral?section=notes' : '#/theory' },
    { id: 'progress', title: 'Мой прогресс', description: 'Статистика, ошибки и награды.', aliases: ['прогресс', 'статистика', 'результаты', 'успеваемость', 'ошибки', 'повторение', 'достижения', 'награды'], href: (mode, subject) => mode === 'new' ? (subject === 'histology' ? '#/progress?subject=histology' : '#/progress') : '#/stats' },
    { id: 'community', title: 'Сообщество', description: 'Рейтинг, отзывы и обратная связь.', aliases: ['сообщество', 'общение', 'рейтинг', 'отзывы', 'преподаватели', 'обратная связь', 'сообщить об ошибке', 'предложение'], href: (mode) => mode === 'new' ? '#/community' : '#/teachers' },
    { id: 'profile', title: 'Профиль', description: 'Аккаунт и синхронизация между устройствами.', aliases: ['профиль', 'аккаунт', 'учетная запись', 'войти', 'регистрация', 'синхронизация', 'вход'], href: () => '#/profile' },
    { id: 'settings', title: 'Настройки', description: 'Оформление и параметры приложения.', aliases: ['настройки', 'настройка', 'настроить', 'параметры', 'конфигурация', 'персонализация', 'внешний вид', 'оформление', 'тема', 'полный экран', 'установка pwa', 'установить приложение'], href: () => '#/settings' },
    { id: 'rewards', title: 'Награды и оформление', description: 'Достижения, темы и цветовые оформления.', aliases: ['награды', 'оформления', 'магазин', 'достижения', 'цвет', 'скины', 'темы'], href: () => '#/rewards' },
    { id: 'histology', title: 'Гистология', description: 'Препараты, атлас, структуры и теория.', aliases: ['гистология', 'препараты', 'микропрепараты', 'атлас', 'структуры', 'микроскопия'], href: () => '#/histology' },
    { id: 'teachers', title: 'Отзывы о преподавателях', description: 'Отзывы студентов и источники.', aliases: ['отзывы преподавателей', 'преподаватели', 'препод', 'преподы', 'мнения о преподавателях'], href: () => '#/teachers' }
  ];

  const normalize = (value) => String(value || '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

  // Уровни релевантности (меньше — лучше): 0 — точное название, 1 — все слова запроса
  // точно в названии, 2 — точный синоним целиком, 3 — все слова точно в одной фразе-синониме,
  // 4 — все слова по частям в одной фразе, 5 — слова собраны из разных синонимов, -1 — нет совпадения.
  function rank(entry, query) {
    const q = normalize(query);
    if (!q) return -1;
    const title = normalize(entry.title);
    const aliases = entry.aliases.map(normalize);
    if (q === title) return 0;
    const queryWords = q.split(' ');
    const titleWords = title.split(' ').filter(Boolean);
    if (queryWords.every((w) => titleWords.includes(w))) return 1;
    if (aliases.includes(q)) return 2;
    if (aliases.some((a) => { const ws = a.split(' ').filter(Boolean); return queryWords.every((part) => ws.includes(part)); })) return 3;
    const partIn = (ws, part) => ws.some((word) => word.startsWith(part) || (part.length >= 3 && word.includes(part)));
    const phrases = [titleWords].concat(aliases.map((a) => a.split(' ').filter(Boolean)));
    if (phrases.some((ws) => queryWords.every((part) => partIn(ws, part)))) return 4;
    const words = phrases.flat();
    return queryWords.every((part) => partIn(words, part)) ? 5 : -1;
  }
  function matches(entry, query) { return rank(entry, query) >= 0; }

  function create() {
    const dialog = root.document.createElement('dialog');
    dialog.className = 'section-search';
    dialog.setAttribute('aria-labelledby', 'sectionSearchTitle');
    dialog.innerHTML = '<div class="section-search__head"><div><h2 id="sectionSearchTitle">Поиск по разделам</h2><p>Найдите нужный экран приложения</p></div><button type="button" class="section-search__close" aria-label="Закрыть поиск">×</button></div>' +
      '<label class="section-search__field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><input type="search" autocomplete="off" spellcheck="false" placeholder="Например, настройки или тесты" aria-label="Поиск по разделам"></label>' +
      '<div class="section-search__results" aria-live="polite"><p class="section-search__empty">Начните вводить название раздела</p></div>';
    root.document.body.appendChild(dialog);
    return dialog;
  }

  function init() {
    const trigger = root.document.getElementById('sectionSearchOpen');
    if (!trigger) return;
    let dialog = create();
    const input = dialog.querySelector('input');
    const results = dialog.querySelector('.section-search__results');

    function close() {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    function render() {
      const query = input.value;
      const mode = root.document.documentElement.dataset.navigation || 'legacy';
      const subject = root.document.body.dataset.subject || 'anatomy';
      const found = query.trim() ? entries.map((entry, i) => ({ entry, i, r: rank(entry, query) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, 7).map((x) => x.entry) : [];
      results.replaceChildren();
      if (!query.trim()) {
        const empty = root.document.createElement('p');
        empty.className = 'section-search__empty';
        empty.textContent = 'Начните вводить название раздела';
        results.appendChild(empty);
        return;
      }
      if (!found.length) {
        const empty = root.document.createElement('p');
        empty.className = 'section-search__empty';
        empty.textContent = 'Раздел не найден. Попробуйте другое название.';
        results.appendChild(empty);
        return;
      }
      found.forEach((entry) => {
        const link = root.document.createElement('a');
        link.className = 'section-search__result';
        link.href = entry.href(mode, subject);
        const title = root.document.createElement('strong');
        title.textContent = entry.title;
        const description = root.document.createElement('span');
        description.textContent = entry.description;
        link.append(title, description);
        link.addEventListener('click', close);
        results.appendChild(link);
      });
    }

    trigger.addEventListener('click', () => {
      input.value = '';
      render();
      try {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      } catch (_) { dialog.setAttribute('open', ''); }
      input.focus();
    });
    input.addEventListener('input', render);
    dialog.querySelector('.section-search__close').addEventListener('click', close);
    dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
    root.document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dialog.open) close();
    });
  }

  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  root.MedzoSectionSearch = { entries, normalize, matches, rank };
})(window);
