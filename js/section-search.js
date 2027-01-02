/* Поиск только по навигационным разделам Medzo. Учебный контент не индексируется. */
(function () {
  'use strict';

  const entries = [
    { title: 'Главная', href: '#/', terms: ['главная', 'домой', 'домашняя', 'старт', 'начало'] },
    { title: 'Учёба', href: '#/study', terms: ['учеба', 'учёба', 'учиться', 'обучение', 'занятия', 'учебный раздел'] },
    { title: 'Тесты', href: '#/train', terms: ['тесты', 'тест', 'проверка знаний', 'проверить знания', 'тренировка', 'вопросы', 'задания'] },
    { title: 'Базы', href: '#/tests', terms: ['базы', 'база', 'сменить базу', 'выбрать базу', 'коллоквиум', 'курс', 'предмет'] },
    { title: 'Теория', href: '#/theory', terms: ['теория', 'конспект', 'конспекты', 'лекции', 'материал лекций'] },
    { title: 'Навыки', href: '#/anatomy-skills', terms: ['навыки', 'практические навыки', 'практика'] },
    { title: 'Экзамен', href: '#/exam', terms: ['экзамен', 'пробный экзамен', 'зачет', 'зачёт', 'контрольная'] },
    { title: 'Билеты', href: '#/anatomy-tickets', terms: ['билеты', 'устные билеты', 'устный ответ', 'ответ по билету'] },
    { title: 'Мой прогресс', href: '#/progress', terms: ['прогресс', 'успеваемость', 'результаты', 'достижения', 'статистика'] },
    { title: 'Портфель', href: '#/portfolio', terms: ['портфель', 'избранное', 'мои вопросы', 'закладки'] },
    { title: 'Награды', href: '#/rewards', terms: ['награды', 'магазин', 'оформление', 'оформления', 'монеты'] },
    { title: 'Сообщество', href: '#/community', terms: ['сообщество', 'соревнования', 'участники'] },
    { title: 'Рейтинг', href: '#/rating', terms: ['рейтинг', 'лидеры', 'таблица лидеров'] },
    { title: 'Профиль', href: '#/profile', terms: ['профиль', 'аккаунт', 'учетная запись', 'учётная запись'] },
    { title: 'Настройки', href: '#/settings', terms: ['настройки', 'параметры', 'оформление настроек'] },
    { title: 'Гистология', href: '#/histology', terms: ['гистология', 'препараты', 'микропрепараты', 'атлас'] },
    { title: 'Отзывы преподавателей', href: '#/teachers', terms: ['отзывы преподавателей', 'преподаватели', 'оценки преподавателей'] }
  ];

  const normalize = value => String(value || '').toLocaleLowerCase('ru')
    .replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, ' ').trim().replace(/\s+/g, ' ');

  function score(entry, query) {
    const q = normalize(query);
    if (!q) return 0;
    const words = q.split(' ');
    const candidates = [entry.title].concat(entry.terms).map(normalize);
    let best = 0;
    candidates.forEach(term => {
      if (term === q) best = Math.max(best, 100 + term.length);
      else if (term.startsWith(q)) best = Math.max(best, 70 + q.length);
      else if (term.includes(q) || q.includes(term)) best = Math.max(best, 45 + Math.min(term.length, q.length));
      else {
        const matched = words.filter(word => word.length > 1 && term.includes(word)).length;
        if (matched) best = Math.max(best, 15 + matched * 12);
      }
    });
    return best;
  }

  const toggle = document.getElementById('sectionSearchToggle');
  const dialog = document.getElementById('sectionSearchDialog');
  const input = document.getElementById('sectionSearchInput');
  const results = document.getElementById('sectionSearchResults');
  if (!toggle || !dialog || !input || !results) return;

  function render() {
    const query = normalize(input.value);
    results.replaceChildren();
    if (!query) {
      const hint = document.createElement('p');
      hint.className = 'section-search__hint';
      hint.textContent = 'Например: «настройки», «проверка знаний», «лекции». Поиск выполняется только по разделам.';
      results.appendChild(hint);
      return;
    }
    const matches = entries.map(entry => ({ entry, rank: score(entry, query) }))
      .filter(item => item.rank > 0).sort((a, b) => b.rank - a.rank || a.entry.title.localeCompare(b.entry.title, 'ru')).slice(0, 7);
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'section-search__hint';
      empty.textContent = 'Раздел не найден. Попробуйте другое название.';
      results.appendChild(empty);
      return;
    }
    matches.forEach(({ entry }) => {
      const link = document.createElement('a');
      link.className = 'section-search__result';
      link.href = entry.href;
      link.textContent = entry.title;
      link.addEventListener('click', () => { if (dialog.open) dialog.close(); });
      results.appendChild(link);
    });
  }

  function open() {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    input.value = '';
    render();
    input.focus();
  }
  toggle.addEventListener('click', open);
  const closeButton = dialog.querySelector('[data-search-close]');
  if (closeButton) closeButton.addEventListener('click', () => dialog.close());
  input.addEventListener('input', render);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (!dialog.open) open();
      else dialog.close();
    }
  });

  window.MedzoSectionSearch = { entries: entries.map(entry => ({ title: entry.title, href: entry.href, terms: entry.terms.slice() })), normalize, score };
})();
