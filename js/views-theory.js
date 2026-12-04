/* Раздел «Теория» — единственная точка входа в материалы по коллоквиумам.
   Здесь нет дублей из тренировки: конспекты, навыки, карточки и билеты
   сгруппированы по коллоквиумам, а сами материалы открываются на своих
   страницах (они же используются в тренировке для навыков и билетов).
   Показываются только материалы выбранной базы (AT.baseMaterials): у базы
   без карточек и билетов вкладки нет, у базы без материалов — пустое
   состояние. Чужие материалы по прямой ссылке тоже не открываются. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;

  const TABS = [
    ['notes', 'Конспекты'],
    ['skills', 'Практические навыки'],
    ['cards', 'Карточки и билеты']
  ];

  // Каждая карточка — ссылка на готовую страницу материала; available(m)
  // решает по материалам выбранной базы (AT.baseMaterials), есть ли она.
  const GROUPS = {
    notes: [
      {
        badge: '1', title: 'Остеология и артрология', subtitle: '1 коллоквиум',
        text: 'Кости и их соединения: конспект по 72 темам с рисунками исходника.',
        href: '#/anatomy-oral?section=notes', available: m => m.notes.includes('1')
      },
      {
        badge: '2', title: 'Миология', subtitle: '2 коллоквиум',
        text: 'Мышцы, фасции и топография: 66 вопросов с рисунками.',
        href: '#/myology?section=questions', available: m => m.notes.includes('2')
      }
    ],
    skills: [
      {
        badge: '✦', title: 'Практические навыки', subtitle: 'Выбранная база',
        text: 'Латинские названия структур: подсказки, избранное и самооценка.',
        href: '#/anatomy-skills', available: m => m.skills.length > 0
      }
    ],
    cards: [
      {
        badge: '1', title: 'Карточки', subtitle: '1 коллоквиум',
        text: '72 темы: вопрос, ответ и самооценка.',
        href: '#/anatomy-oral?section=cards', available: m => m.cards
      },
      {
        badge: '1', title: 'Билеты', subtitle: '1 коллоквиум',
        text: '35 билетов: 10 навыков и 3 вопроса с фотографией оригинала.',
        href: '#/anatomy-oral?section=tickets', available: m => m.tickets
      }
    ]
  };

  function materials() {
    return AT.baseMaterials ? AT.baseMaterials() : { notes: [], skills: [], cards: false, tickets: false, theory: false };
  }

  const currentTab = value => (TABS.some(([id]) => id === value) ? value : 'notes');

  function card(item) {
    return '<a class="theory-card" href="' + item.href + '">' +
      '<span class="theory-card__badge" aria-hidden="true">' + esc(item.badge) + '</span>' +
      '<span class="theory-card__body">' +
        '<span class="theory-card__kicker">' + esc(item.subtitle) + '</span>' +
        '<strong>' + esc(item.title) + '</strong>' +
        '<span class="theory-card__text">' + esc(item.text) + '</span>' +
      '</span>' +
      '<span class="theory-card__arrow" aria-hidden="true">→</span>' +
    '</a>';
  }

  AT.views.theory = function (params) {
    const m = materials();
    const available = TABS.filter(([id]) => GROUPS[id].some(item => item.available(m)));
    if (!available.length) {
      const html = '<div class="view theory-view">' +
        '<header class="theory-head"><span class="theory-eyebrow">АНАТОМИЯ</span><h1>Теория</h1></header>' +
        AT.ui.emptyState('book', 'В этой базе только тесты',
          'Конспекты, навыки, карточки и билеты есть у баз 1 и 2 коллоквиума и у зачёта «Остеология и миология». Сменить базу можно в разделе «Базы».',
          '<a class="btn btn--primary" href="#/tests">Открыть «Базы»</a>') +
        '</div>';
      return { title: 'Теория', html };
    }
    const requested = currentTab(params.section);
    const tab = available.some(([id]) => id === requested) ? requested : available[0][0];
    const tabs = available.length > 1
      ? '<nav class="theory-tabs" aria-label="Материалы теории">' + available.map(([id, label]) =>
          '<a href="#/theory?section=' + id + '"' + (id === tab ? ' class="is-active" aria-current="page"' : '') + '>' + label + '</a>'
        ).join('') + '</nav>'
      : '';
    const items = GROUPS[tab].filter(item => item.available(m));
    const html = '<div class="view theory-view">' +
      '<header class="theory-head"><span class="theory-eyebrow">АНАТОМИЯ</span><h1>Теория</h1></header>' +
      tabs +
      '<div class="theory-grid">' + items.map(card).join('') + '</div>' +
      '</div>';
    return { title: 'Теория', html };
  };
})();
