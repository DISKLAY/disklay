/* Конспекты коллоквиумов по официальным спискам вопросов — один экран на два набора:
   • 4 коллоквиум (ЦНС): #/cns-theory, js/cns-theory-data.js (scripts/extract_cns_theory.py)
     + «Из презентации» — текст и рисунки слайдов лекций (js/cns-slides-data.js, scripts/extract_cns_slides.py);
   • 3 коллоквиум (спланхнология): #/splanch-theory, js/splanch-theory-data.js
     (scripts/extract_splanch_theory.py); вопросы 1–35 распознаны с картинок — над ответом пометка.
   Вопрос — ?topic=N (раскрыть и показать). Над ответом — пометки: ошибки исходника,
   примечания автора конспекта. Вопросы без ответа ведут ссылками туда, где этот материал есть.
   Разделы исходника вне официального списка (extra) — в конце, «Дополнительно».
   Оформление — общие классы конспекта (css/anatomy-oral.css) и общий вид конспектов
   1–4 коллоквиумов (js/notes-kit.js + css/notes.css): разделы, списки, латынь. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc, N = window.MedzoNotes;

  const SETS = {
    cnsTheory: {
      route: 'cns-theory', data: 'CnsTheoryData', slides: 'CnsSlidesData',
      overline: '4 коллоквиум', heading: 'ЦНС · конспект', title: 'Конспект · ЦНС',
      note: n => n + ' вопросов официального списка. Ответы — из «Расписанной теории», дословно; ' +
        'замеченные ошибки исходника отмечены над ответом. Под ответом — материал презентаций лекций.',
      placeholder: 'Найти вопрос, структуру или путь',
      // Разделы — по темам вопросов (в официальном списке их нет): [название, с, по].
      sections: [
        ['Общая нейрология', 1, 16], ['Развитие ЦНС', 17, 18], ['Спинной мозг', 19, 27],
        ['Ствол головного мозга', 28, 45], ['Мозжечок', 46, 51], ['Промежуточный мозг', 52, 60],
        ['Конечный мозг', 61, 75], ['Проводящие пути', 76, 89], ['Оболочки, желудочки, ликвор', 90, 92]
      ]
    },
    splanchTheory: {
      route: 'splanch-theory', data: 'SplanchTheoryData',
      overline: '3 коллоквиум', heading: 'Спланхнология · конспект', title: 'Конспект · спланхнология',
      note: n => n + ' вопросов официального списка. Ответы — из «Расписанной теории», дословно. ' +
        'Вопросы 1–35 распознаны с картинок исходника — возможны опечатки распознавания.',
      placeholder: 'Найти вопрос, орган или структуру',
      sections: [
        ['Общие вопросы и развитие', 1, 7], ['Полость рта и глотка', 8, 13], ['Пищевод и кишечник', 14, 24],
        ['Печень, желчные пути, поджелудочная железа', 25, 29], ['Брюшина', 30, 35], ['Дыхательная система', 36, 55],
        ['Щитовидная, околощитовидные железы, тимус', 56, 58], ['Мочевая система', 59, 66],
        ['Женские половые органы', 67, 74], ['Мужские половые органы, промежность', 75, 83], ['Эндокринные железы', 84, 84]
      ]
    }
  };

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  }

  // Блок ответа → { list, html }: пункты списка собираются в один блок (N.group).
  function block(b, altPrefix) {
    const page = b.page ? ' data-source-page="' + b.page + '"' : '';
    if (b.type === 'table') return { list: false, html: '<div' + page + '>' + N.table(b) + '</div>' };
    if (b.type === 'figure') {
      return { list: false, html: '<figure class="cns-figure"' + page + '><img src="' + esc(b.src) + '" width="' + b.w + '" height="' + b.h +
        '" loading="lazy" alt="' + esc(b.text ? 'Схема: ' + b.text : altPrefix) + '"></figure>' };
    }
    return N.para(b, page);
  }
  const blocks = (list, altPrefix) => N.group(list.map(b => block(b, altPrefix)));

  const NOTICE_LABEL = { warning: 'Внимание.', ocr: 'Распознанный текст.' };
  function notices(q) {
    return (q.notices || []).map(n => '<p class="cns-notice cns-notice--' + (n.type === 'warning' ? 'warning' : 'info') + '" role="note"' +
      (n.type === 'ocr' ? ' data-ocr-notice' : '') + '><span><strong>' + (NOTICE_LABEL[n.type] || 'Примечание.') + '</strong> ' + N.text(n.text) + '</span></p>').join('');
  }

  const label = q => (q.extra ? '' : q.id + '. ') + q.title;

  function searchText(q, slides) {
    const text = blocks => blocks.map(b => b.runs ? b.runs.map(r => r.text).join('')
      : b.type === 'table' ? [b.caption || '', ...b.headers, ...b.rows.flat()].join(' ') : (b.text || '')).join(' ');
    return (label(q) + ' ' + text(q.blocks) + ' ' + slides.map(s => text(s.blocks)).join(' ')).toLowerCase();
  }

  // «Из презентации»: слайды лекций, относящиеся к вопросу (по порядку колод и номеров).
  function slidesBlock(list, decks) {
    if (!list.length) return '';
    return '<details class="cns-slides" data-slides><summary>Из презентации · ' + list.length + ' ' +
      plural(list.length, 'слайд', 'слайда', 'слайдов') + '</summary>' + list.map(s =>
        '<section class="cns-slide note-body" data-slide="' + esc(s.deck + '-' + s.n) + '"><p class="cns-slide__src">' +
        esc(decks[s.deck] || '') + ' · слайд ' + s.n + '</p>' +
        blocks(s.blocks, 'Рисунок из презентации') + '</section>').join('') + '</details>';
  }

  function build(name) {
    const set = SETS[name];
    return function (params) {
      const rows = window[set.data] || [];
      const byId = Object.fromEntries(rows.map(q => [String(q.id), q]));
      const deck = set.slides && window[set.slides];
      const slidesFor = {};
      if (deck) deck.slides.forEach(s => s.topics.forEach(t => (slidesFor[t] = slidesFor[t] || []).push(s)));

      const refs = q => !q.refs ? '' : '<p class="cns-refs">Смотрите: ' + q.refs.map(id =>
        '<a href="#/' + set.route + '?topic=' + id + '" data-note-topic="' + id + '">' +
        esc(byId[String(id)] ? label(byId[String(id)]) : String(id)) + '</a>').join(' · ') + '</p>';

      const item = q => {
        const slides = slidesFor[q.id] || [];
        return '<details class="note-q" data-oral-note data-topic="' + esc(String(q.id)) + '" data-search="' + esc(searchText(q, slides)) + '">' +
          '<summary>' + N.summary(q.extra ? '' : q.id, q.title) + '</summary>' + notices(q) + refs(q) +
          '<div class="oral-source-text note-body">' + blocks(q.blocks, 'Рисунок из конспекта') + '</div>' +
          slidesBlock(slides, deck ? deck.decks : {}) + '</details>';
      };
      const main = rows.filter(q => !q.extra), extra = rows.filter(q => q.extra);
      const html = '<div class="view oral-view cns-view" data-notes="' + set.route + '"><header class="oral-head"><span class="overline">' +
        esc(set.overline) + '</span><h1>' + esc(set.heading) + '</h1><p class="oral-note">' + esc(set.note(main.length)) + '</p></header>' +
        '<section class="oral-panel"><h2 class="oral-panel__title">Конспект</h2>' +
        '<label><span>Поиск по теории: </span><input type="search" class="oral-search" data-oral-search placeholder="' + esc(set.placeholder) + '"></label>' +
        N.toolbar(set.sections) +
        '<div class="oral-list note-list">' + N.chapters(set.sections, main, item) +
        (extra.length ? '<h3 class="cns-extra-title" data-extra-title>Дополнительно — разделы исходника вне официального списка</h3>' + extra.map(item).join('') : '') +
        '</div><p data-oral-empty hidden>Ничего не найдено.</p></section></div>';

      function open(view, id) {
        const topic = [...view.querySelectorAll('[data-topic]')].find(el => el.dataset.topic === String(id));
        if (!topic) return;
        topic.open = true;
        setTimeout(() => { if (topic.isConnected && topic.scrollIntoView) topic.scrollIntoView({ block: 'start' }); }, 60);
      }

      return {
        title: set.title,
        html,
        mount(root) {
          const view = root.querySelector('.cns-view');
          // Чтение конспекта — фокус-режим; выход — туда, откуда пришли (но не в этот же раздел).
          if (window.MedzoFocusMode) window.MedzoFocusMode.enter({ label: 'Назад', exit: () => {
            const last = AT.lastPlainHash && AT.lastPlainHash();
            AT.go(last && last.indexOf('#/' + set.route) !== 0 ? last : '#/theory?section=notes');
          } });
          if (/^(\d+|x\d+)$/.test(params.topic || '')) open(view, params.topic);
          view.addEventListener('input', e => {
            if (!e.target.matches('[data-oral-search]')) return;
            const q = e.target.value.trim().toLowerCase();
            let count = 0;
            view.querySelectorAll('[data-oral-note]').forEach(el => { el.hidden = !!q && !el.dataset.search.includes(q); if (!el.hidden) count++; });
            const extraTitle = view.querySelector('[data-extra-title]');
            if (extraTitle) extraTitle.hidden = !!q;
            view.querySelector('[data-oral-empty]').hidden = count > 0;
          });
          // Ссылка на другой вопрос — раскрыть его здесь же, не перерисовывая экран.
          view.addEventListener('click', e => {
            const link = e.target.closest('[data-note-topic]');
            if (!link) return;
            e.preventDefault();
            const search = view.querySelector('[data-oral-search]');
            if (search && search.value) { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); }
            open(view, link.dataset.noteTopic);
          });
          // Разделы, «Развернуть всё», подсветка найденного — после собственного поиска экрана.
          N.bind(view, { item: '[data-oral-note]', search: '[data-oral-search]' });
        }
      };
    };
  }

  AT.views.cnsTheory = build('cnsTheory');
  AT.views.splanchTheory = build('splanchTheory');
})();
