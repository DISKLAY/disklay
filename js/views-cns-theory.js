/* Конспект 4 коллоквиума (ЦНС): 92 вопроса официального списка с ответами из
   «Расписанной теории» (js/cns-theory-data.js, scripts/extract_cns_theory.py).
   Адрес: #/cns-theory, вопрос — ?topic=N (раскрыть и показать).
   Над ответом — пометки: ошибки исходника и примечания автора конспекта.
   Вопросы без ответа в исходнике ведут ссылками туда, где этот материал есть.
   Оформление — общие классы конспекта (css/anatomy-oral.css). */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;
  const rows = window.CnsTheoryData || [];
  const byId = Object.fromEntries(rows.map(q => [q.id, q]));

  function runs(list) {
    return list.map(r => r.bold ? '<strong>' + esc(r.text) + '</strong>' : esc(r.text)).join('');
  }

  function table(block) {
    const caption = block.caption ? '<h4>' + esc(block.caption) + '</h4>' : '';
    // С шапкой — карточки «заголовок: значение» (5–6 колонок не влезают в телефон);
    // без шапки (пары «признак — значение») — те же карточки без подписей.
    return '<div class="oral-source-table">' + caption + block.rows.map(row =>
      '<dl class="oral-source-table__row">' + row.map((cell, i) => cell
        ? '<div>' + (block.headers[i] ? '<dt>' + esc(block.headers[i]) + '</dt>' : '') + '<dd>' + esc(cell) + '</dd></div>'
        : '').join('') + '</dl>').join('') + '</div>';
  }

  function block(b) {
    const page = ' data-source-page="' + b.page + '"';
    if (b.type === 'table') return '<div' + page + '>' + table(b) + '</div>';
    if (b.type === 'figure') {
      return '<figure class="cns-figure"' + page + '><img src="' + esc(b.src) + '" width="' + b.w + '" height="' + b.h +
        '" loading="lazy" alt="' + esc(b.text ? 'Схема: ' + b.text : 'Рисунок из конспекта') + '"></figure>';
    }
    if (b.type === 'heading') return '<h3' + page + '>' + runs(b.runs) + '</h3>';
    return '<p' + page + (b.type === 'list' ? ' class="oral-source-list"' : '') + '>' + runs(b.runs) + '</p>';
  }

  function notices(q) {
    return (q.notices || []).map(n => '<p class="cns-notice cns-notice--' + (n.type === 'warning' ? 'warning' : 'info') + '" role="note">' +
      '<strong>' + (n.type === 'warning' ? 'Внимание.' : 'Примечание.') + '</strong> ' + esc(n.text) + '</p>').join('');
  }

  function refs(q) {
    if (!q.refs) return '';
    return '<p class="cns-refs">Смотрите: ' + q.refs.map(id => '<a href="#/cns-theory?topic=' + id + '" data-cns-topic="' + id + '">' +
      id + '. ' + esc(byId[id] ? byId[id].title : '') + '</a>').join(' · ') + '</p>';
  }

  function searchText(q) {
    return (q.id + ' ' + q.title + ' ' + q.blocks.map(b => b.runs ? b.runs.map(r => r.text).join('')
      : b.type === 'table' ? [b.caption || '', ...b.headers, ...b.rows.flat()].join(' ') : (b.text || '')).join(' ')).toLowerCase();
  }

  function list() {
    return '<section class="oral-panel"><h2 class="oral-panel__title">Конспект</h2>' +
      '<label><span>Поиск по теории: </span><input type="search" class="oral-search" data-oral-search placeholder="Найти вопрос, структуру или путь"></label>' +
      '<div class="oral-list">' + rows.map(q => '<details data-oral-note data-topic="' + q.id + '" data-search="' + esc(searchText(q)) + '">' +
        '<summary>' + q.id + '. ' + esc(q.title) + '</summary>' + notices(q) + refs(q) +
        '<div class="oral-source-text">' + q.blocks.map(block).join('') + '</div></details>').join('') +
      '</div><p data-oral-empty hidden>Ничего не найдено.</p></section>';
  }

  function open(view, id) {
    const topic = view.querySelector('[data-topic="' + Number(id) + '"]');
    if (!topic) return;
    topic.open = true;
    setTimeout(() => { if (topic.isConnected && topic.scrollIntoView) topic.scrollIntoView({ block: 'start' }); }, 60);
  }

  AT.views.cnsTheory = function (params) {
    const html = '<div class="view oral-view cns-view"><header class="oral-head"><span class="overline">4 коллоквиум</span>' +
      '<h1>ЦНС · конспект</h1><p class="oral-note">' + rows.length + ' вопросов официального списка. Ответы — из «Расписанной теории», дословно; ' +
      'замеченные ошибки исходника отмечены над ответом.</p></header>' + list() + '</div>';
    return {
      title: 'Конспект · ЦНС',
      html,
      mount(root) {
        const view = root.querySelector('.cns-view');
        // Чтение конспекта — фокус-режим; выход — туда, откуда пришли (но не в этот же раздел).
        if (window.MedzoFocusMode) window.MedzoFocusMode.enter({ label: 'Назад', exit: () => {
          const last = AT.lastPlainHash && AT.lastPlainHash();
          AT.go(last && last.indexOf('#/cns-theory') !== 0 ? last : '#/theory?section=notes');
        } });
        if (/^\d+$/.test(params.topic || '')) open(view, params.topic);
        view.addEventListener('input', e => {
          if (!e.target.matches('[data-oral-search]')) return;
          const q = e.target.value.trim().toLowerCase();
          let count = 0;
          view.querySelectorAll('[data-oral-note]').forEach(item => { item.hidden = !!q && !item.dataset.search.includes(q); if (!item.hidden) count++; });
          view.querySelector('[data-oral-empty]').hidden = count > 0;
        });
        // Ссылка на другой вопрос — раскрыть его здесь же, не перерисовывая экран.
        view.addEventListener('click', e => {
          const link = e.target.closest('[data-cns-topic]');
          if (!link) return;
          e.preventDefault();
          const search = view.querySelector('[data-oral-search]');
          if (search && search.value) { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); }
          open(view, link.dataset.cnsTopic);
        });
      }
    };
  };
})();
