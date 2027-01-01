/* Хаб «Мой прогресс»: повторение, статистика, история и достижения. */
(function () {
  'use strict';
  const AT = window.AT;
  const icon = AT.ui.icon;
  const esc = AT.utils.esc;
  const views = AT.views = AT.views || {};

  function card(item) {
    return '<a class="progress-hub__card" href="' + item.href + '">' +
      '<span class="progress-hub__icon">' + icon(item.icon) + '</span>' +
      '<span class="progress-hub__copy"><strong>' + esc(item.title) + '</strong><span>' + esc(item.text) + '</span></span>' +
      '<span class="progress-hub__arrow">' + icon('chevronRight') + '</span></a>';
  }

  views.progressHub = function (params) {
    const subject = params && params.subject === 'histology' ? 'histology' : 'anatomy';
    let html = '<div class="view view--progress-hub">' +
      '<div class="page-head"><p class="eyebrow">Ваш учебный результат</p><h1>Мой прогресс</h1><p>Повторяйте материал, отслеживайте результаты и возвращайтесь к достижениям.</p></div>' +
      '<nav class="progress-hub__subjects" aria-label="Выбрать предмет">' +
      '<a class="progress-hub__subject' + (subject === 'anatomy' ? ' is-active' : '') + '" href="#/progress" ' + (subject === 'anatomy' ? 'aria-current="page"' : '') + '>' + icon('anatomy') + 'Анатомия</a>' +
      '<a class="progress-hub__subject' + (subject === 'histology' ? ' is-active' : '') + '" href="#/progress?subject=histology" ' + (subject === 'histology' ? 'aria-current="page"' : '') + '>' + icon('microscope') + 'Гистология</a>' +
      '</nav>';

    if (subject === 'anatomy') {
      html += '<section class="progress-hub__grid">';
      html += card({ icon: 'clock', title: 'На сегодня', text: 'Вопросы, которые пора повторить по графику', href: '#/train?scope=due' });
      html += card({ icon: 'sparkles', title: 'Умная очередь', text: 'Ошибки, повторение и новые вопросы — в полезном порядке', href: '#/train?scope=smart' });
      html += card({ icon: 'stats', title: 'Статистика и история', text: 'Точность, освоение тем и результаты занятий', href: '#/stats' });
      html += card({ icon: 'star', title: 'Награды и достижения', text: 'Достижения, кошелёк и оформление', href: '#/rewards' });
      html += card({ icon: 'star', title: 'Избранные вопросы', text: 'Откройте тренировку и включите фильтр «Только избранные»', href: '#/train?scope=smart' });
      html += '</section>';
      html += '<p class="progress-hub__hint">' + icon('info') + '<span>Отдельной страницы ошибок нет: вопросы, на которые вы отвечали неправильно, автоматически получают приоритет в «Умной очереди». Избранное — фильтр, который можно совместить с любым режимом тренировки.</span></p>';
    } else {
      html += '<section class="progress-hub__grid">';
      html += card({ icon: 'stats', title: 'Статистика', text: 'Ваши результаты по препаратам и теории', href: '#/histology?section=stats' });
      html += card({ icon: 'mistakes', title: 'Ошибки', text: 'Вернитесь к вопросам и структурам, которые требуют внимания', href: '#/histology?section=errors' });
      html += '</section>';
      html += '<p class="progress-hub__hint">' + icon('info') + '<span>Гистология сохраняет собственную структуру: статистика и ошибки остаются внутри раздела гистологии.</span></p>';
    }
    html += '</div>';
    return { title: 'Мой прогресс', html };
  };
})();
