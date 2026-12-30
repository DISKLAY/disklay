/* Раздел «Теория» — справочник по анатомии: конспекты, практические навыки
   и карточки. Билеты — часть тренировки (лента «Билеты»), здесь их нет.
   Выбор базы на теорию не влияет — здесь всегда видно всё. К базе привязана только тренировка (лента
   «Тесты · Навыки · Билеты», главная): там материалы строго по базе. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;

  const TABS = [
    ['notes', 'Конспекты'],
    ['skills', 'Практические навыки'],
    ['cards', 'Карточки']
  ];

  // Каждая карточка — ссылка на готовую страницу материала.
  const GROUPS = {
    notes: [
      {
        badge: '1', title: 'Остеология и артрология', subtitle: '1 коллоквиум',
        text: 'Кости и их соединения: конспект по 72 темам с рисунками исходника.',
        href: '#/anatomy-oral?section=notes'
      },
      {
        badge: '2', title: 'Миология', subtitle: '2 коллоквиум',
        text: 'Мышцы, фасции и топография: 66 вопросов с рисунками.',
        href: '#/myology?section=questions'
      },
      {
        badge: '3', title: 'Спланхнология', subtitle: '3 коллоквиум',
        text: 'Внутренние органы и брюшина: 84 вопроса с рисунками исходника.',
        href: '#/splanch-theory'
      },
      {
        badge: '4', title: 'Центральная нервная система', subtitle: '4 коллоквиум',
        text: 'Головной и спинной мозг, проводящие пути: 92 вопроса со схемами, таблицами и слайдами лекций.',
        href: '#/cns-theory'
      }
    ],
    skills: [
      {
        badge: '1', title: 'Навыки остеологии', subtitle: '1 коллоквиум',
        text: 'Латинские названия костей и их частей: подсказки, избранное и самооценка.',
        href: '#/anatomy-skills?colloquium=1&from=theory'
      },
      {
        badge: '2', title: 'Навыки миологии', subtitle: '2 коллоквиум',
        text: 'Мышцы, фасции и топография: подсказки, избранное и самооценка.',
        href: '#/anatomy-skills?colloquium=2&from=theory'
      },
      {
        badge: '3', title: 'Навыки спланхнологии', subtitle: '3 коллоквиум',
        text: 'Внутренние органы: 292 навыка, латынь с русским названием, самооценка.',
        href: '#/anatomy-skills?colloquium=3&from=theory'
      },
      {
        badge: '4', title: 'Навыки ЦНС', subtitle: '4 коллоквиум',
        text: 'Головной и спинной мозг: 143 навыка, латынь с русским названием, фото для сверки.',
        href: '#/anatomy-skills?colloquium=4&from=theory'
      }
    ],
    cards: [
      {
        badge: '1', title: 'Карточки', subtitle: '1 коллоквиум',
        text: '72 темы: вопрос, ответ и самооценка.',
        href: '#/anatomy-oral?section=cards'
      }
    ]
  };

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
    const tab = currentTab(params && params.section);
    const tabs = '<nav class="theory-tabs" aria-label="Материалы теории">' + TABS.map(([id, label]) =>
      '<a href="#/theory?section=' + id + '"' + (id === tab ? ' class="is-active" aria-current="page"' : '') + '>' + label + '</a>'
    ).join('') + '</nav>';
    const html = '<div class="view theory-view">' +
      '<header class="theory-head"><span class="theory-eyebrow">АНАТОМИЯ</span><h1>Теория</h1></header>' +
      tabs +
      '<div class="theory-grid">' + GROUPS[tab].map(card).join('') + '</div>' +
      '</div>';
    return { title: 'Теория', html };
  };
})();
