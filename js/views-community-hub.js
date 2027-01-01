/* Сообщество: общие точки входа к отзывам, рейтингу и обратной связи. */
(function () {
  'use strict';
  const AT = window.AT;
  const icon = AT.ui.icon;
  const esc = AT.utils.esc;
  const views = AT.views = AT.views || {};

  function card(item) {
    return '<a class="community-hub__card" href="' + item.href + '">' +
      '<span class="community-hub__icon">' + icon(item.icon) + '</span>' +
      '<span class="community-hub__copy"><strong>' + esc(item.title) + '</strong><span>' + esc(item.text) + '</span></span>' +
      '<span class="community-hub__arrow">' + icon('chevronRight') + '</span></a>';
  }

  views.communityHub = function () {
    const html = '<div class="view view--community-hub">' +
      '<div class="page-head"><p class="eyebrow">Студенческое сообщество</p><h1>Сообщество</h1><p>Делитесь опытом, знакомьтесь с отзывами и помогайте улучшать Medzo.</p></div>' +
      '<section class="community-hub__grid">' +
      card({ icon: 'profile', title: 'Отзывы о преподавателях', text: 'Опыт и впечатления студентов', href: '#/teachers' }) +
      card({ icon: 'stats', title: 'Общий рейтинг', text: 'Добровольное участие и результаты других студентов', href: '#/stats?rating=1' }) +
      card({ icon: 'flag', title: 'Обратная связь', text: 'Сообщить об ошибке, предложить идею или улучшение', href: '#/settings?section=feedback' }) +
      '</section>' +
      '<p class="community-hub__note">' + icon('info') + '<span>Участие в рейтинге добровольное. Имя и фото в рейтинге показываются только в соответствии с выбранными настройками.</span></p>' +
      '</div>';
    return { title: 'Сообщество', html };
  };
})();
