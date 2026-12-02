/* Раздел «Теория» — единственная точка входа в материалы по коллоквиумам.
   Здесь нет дублей из тренировки: конспекты, навыки, карточки и билеты
   сгруппированы по коллоквиумам, а сами материалы открываются на своих
   страницах (они же используются в тренировке для навыков и билетов).
   После выбора базы показываются только материалы этой базы: у базы без
   карточек и билетов вкладка не появляется, у баз без материалов — пустое
   состояние. Прямые ссылки продолжают работать. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;

  const TABS = [
    ['notes', 'Конспекты'],
    ['skills', 'Практические навыки'],
    ['cards', 'Карточки и билеты']
  ];

  // Каждая карточка — ссылка на готовую страницу материала. Новый коллоквиум
  // добавляется строкой в этот список и не занимает отдельный пункт в тренировке.
  const GROUPS = {
    notes: [
      {
        id: '1',
        title: 'Остеология и артрология',
        subtitle: '1 коллоквиум',
        text: 'Кости и их соединения: весь расписанный конспект по 72 темам и все рисунки исходника.',
        href: '#/anatomy-oral?section=notes'
      },
      {
        id: '2',
        title: 'Миология',
        subtitle: '2 коллоквиум',
        text: 'Мышцы, фасции и топография: 66 вопросов и весь текст конспекта с рисунками.',
        href: '#/myology?section=questions'
      }
    ],
    skills: [
      {
        id: '1',
        title: 'Практические навыки',
        subtitle: '1 коллоквиум',
        text: 'Названия структур на латыни с подсказками, избранным и самооценкой.',
        href: '#/anatomy-skills?colloquium=1'
      },
      {
        id: '2',
        title: 'Практические навыки',
        subtitle: '2 коллоквиум',
        text: 'Мышцы и фасции: тот же тренажёр, что у первого коллоквиума.',
        href: '#/anatomy-skills?colloquium=2'
      }
    ],
    cards: [
      {
        id: '1',
        title: 'Карточки',
        subtitle: '1 коллоквиум',
        text: 'Повторение по 72 темам: вопрос, ответ и самооценка, порядок можно перемешать.',
        href: '#/anatomy-oral?section=cards'
      },
      {
        id: '1',
        title: 'Билеты',
        subtitle: '1 коллоквиум',
        text: '35 билетов: 10 навыков и 3 вопроса с фотографией оригинала.',
        href: '#/anatomy-oral?section=tickets'
      }
    ]
  };

  // База практических материалов: 1 коллоквиум → «1», 2 → «2», зачёт
  // «ОстеоАртроМио» охватывает оба коллоквиума → материалы обоих. Остальные
  // базы материалов теории не имеют вовсе.
  function bankFilter() {
    const id = AT.colloquium.id;
    if (id === '1') return ['1'];
    if (id === '2') return ['2'];
    if (id === 'credit-1') return ['1', '2'];
    return [];
  }

  const currentTab = value => (TABS.some(([id]) => id === value) ? value : 'notes');

  function card(item) {
    return '<a class="theory-card" href="' + item.href + '">' +
      '<span class="theory-card__badge" aria-hidden="true">' + esc(item.id) + '</span>' +
      '<span class="theory-card__body">' +
        '<span class="theory-card__kicker">' + esc(item.subtitle) + '</span>' +
        '<strong>' + esc(item.title) + '</strong>' +
        '<span class="theory-card__text">' + esc(item.text) + '</span>' +
      '</span>' +
      '<span class="theory-card__arrow" aria-hidden="true">→</span>' +
    '</a>';
  }

  AT.views.theory = function (params) {
    const bank = bankFilter();
    if (!bank.length) {
      const emptyName = (AT.colloquium && AT.colloquium.name) || 'эта база';
      const html = '<div class="view theory-view">' +
        '<header class="theory-head"><span class="theory-eyebrow">АНАТОМИЯ</span><h1>Теория</h1></header>' +
        AT.ui.emptyState('book', 'Материалов теории у этой базы нет',
          'Конспекты, навыки, карточки и билеты есть у баз 1 и 2 коллоквиумов и зачёта «ОстеоАртроМио». ' + esc(emptyName) + ' не входит в этот список.',
          '<a class="btn btn--primary" href="#/tests">К выбору базы</a>') +
        '</div>';
      return { title: 'Теория', html };
    }
    const available = TABS.filter(([id]) => GROUPS[id].some(item => bank.includes(item.id)));
    const requested = currentTab(params.section);
    const tab = available.some(([id]) => id === requested) ? requested : available[0][0];
    const tabs = available.length > 1
      ? '<nav class="theory-tabs" aria-label="Материалы теории">' + available.map(([id, label]) =>
          '<a href="#/theory?section=' + id + '"' + (id === tab ? ' class="is-active" aria-current="page"' : '') + '>' + label + '</a>'
        ).join('') + '</nav>'
      : '';
    const items = GROUPS[tab].filter(item => bank.includes(item.id));
    const html = '<div class="view theory-view">' +
      '<header class="theory-head"><span class="theory-eyebrow">АНАТОМИЯ</span><h1>Теория</h1>' +
      '<p>Конспекты, практические навыки, карточки и билеты выбранной базы.</p></header>' +
      tabs +
      '<div class="theory-grid">' + items.map(card).join('') + '</div>' +
      '</div>';
    return { title: 'Теория', html };
  };
})();
