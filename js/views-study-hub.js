/* Хаб раздела «Учёба»: выбор предмета и быстрые переходы к материалам. */
(function () {
  'use strict';
  const AT = window.AT;
  const { icon } = AT.ui;
  const esc = AT.utils.esc;
  const views = AT.views = AT.views || {};

  function card(item) {
    return '<a class="study-hub__card" href="' + item.href + '">' +
      '<span class="study-hub__card-icon">' + icon(item.icon) + '</span>' +
      '<span class="study-hub__card-copy"><strong>' + esc(item.title) + '</strong><span>' + esc(item.text) + '</span></span>' +
      '<span class="study-hub__card-arrow">' + icon('chevronRight') + '</span></a>';
  }

  views.studyHub = function (params) {
    const subject = params && params.subject === 'histology' ? 'histology' : 'anatomy';
    let html = '<div class="view view--study-hub">' +
      '<div class="page-head"><p class="eyebrow">Раздел обучения</p><h1>Учёба</h1><p>Выберите предмет и откройте нужный формат занятий.</p></div>' +
      '<nav class="study-hub__subjects" aria-label="Выбрать предмет">' +
      '<a class="study-hub__subject' + (subject === 'anatomy' ? ' is-active' : '') + '" href="#/study" ' + (subject === 'anatomy' ? 'aria-current="page"' : '') + '>' + icon('anatomy') + 'Анатомия</a>' +
      '<a class="study-hub__subject' + (subject === 'histology' ? ' is-active' : '') + '" href="#/study?subject=histology" ' + (subject === 'histology' ? 'aria-current="page"' : '') + '>' + icon('microscope') + 'Гистология</a>' +
      '</nav>';

    if (subject === 'anatomy') {
      const module = AT.colloquium;
      const materials = AT.baseMaterials ? AT.baseMaterials() : { exam: false, skills: [], tickets: false, cards: false };
      const label = AT.baseShortLabel ? AT.baseShortLabel(module) : module.name;
      html += '<section class="study-hub__section"><div class="study-hub__section-head"><div><h2>Анатомия</h2><p>Текущая база: ' + esc(label) + '</p></div><a class="link" href="#/tests">Сменить базу</a></div><div class="study-hub__grid">';
      html += card({ icon: 'tests', title: 'Базы', text: 'Выбрать коллоквиум или зачёт', href: '#/tests' });
      html += card({ icon: 'tests', title: 'Тесты', text: 'Тренировка по выбранным темам', href: '#/train' });
      if (materials.exam) html += card({ icon: 'exam', title: module.kind === 'credit' ? 'Пробный зачёт' : 'Пробный экзамен', text: 'Проверить подготовку в формате экзамена', href: '#/exam' });
      if (materials.skills && materials.skills.length) html += card({ icon: 'skills', title: 'Практические навыки', text: 'Отработать действия и последовательности', href: '#/anatomy-skills' });
      if (materials.ticketSets && materials.ticketSets.includes('1')) html += card({ icon: 'book', title: materials.ticketSets.length > 1 ? 'Билеты · 1 коллоквиум' : 'Билеты', text: 'Подготовка по билетам первого коллоквиума', href: '#/anatomy-tickets' });
      if (materials.ticketSets && materials.ticketSets.includes('2')) html += card({ icon: 'book', title: materials.ticketSets.length > 1 ? 'Билеты · 2 коллоквиум' : 'Билеты', text: 'Подготовка по билетам второго коллоквиума', href: '#/myology-tickets' });
      if (materials.cards) html += card({ icon: 'tests', title: 'Карточки', text: 'Повторение материала в формате карточек', href: '#/theory?section=cards' });
      html += card({ icon: 'book', title: 'Теория', text: 'Конспекты, справочники и материалы', href: '#/theory' });
      html += '</div></section>';
    } else {
      html += '<section class="study-hub__section"><div class="study-hub__section-head"><div><h2>Гистология</h2><p>Препараты, атлас и теоретические материалы.</p></div></div><div class="study-hub__grid">';
      html += card({ icon: 'microscope', title: 'Препараты', text: 'Изучение и распознавание препаратов', href: '#/histology?section=setup' });
      html += card({ icon: 'atlas', title: 'Атлас', text: 'Иллюстрации и ориентиры', href: '#/histology?section=atlas' });
      html += card({ icon: 'structures', title: 'Структуры', text: 'Изучение структур на изображениях', href: '#/histology?section=structures' });
      html += card({ icon: 'book', title: 'Тесты по теории', text: 'Проверка знаний по теоретическим темам', href: '#/histology?section=theory' });
      html += '</div></section>';
    }
    html += '</div>';
    return { title: 'Учёба', html };
  };
})();
