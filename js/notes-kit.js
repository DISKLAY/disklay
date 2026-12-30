/* Общее оформление конспектов 1–4 коллоквиумов (css/notes.css). Его используют
   js/views-anatomy-oral.js, js/views-myology.js и js/views-cns-theory.js.
   Текст исходника не меняется, меняется только вид:
   • номер вопроса — кружок, заголовок — отдельной строкой;
   • маркеры списков («•», «-», «1.») — оформленные точки и номера; сам маркер
     остаётся в разметке (для поиска и копирования); подряд идущие пункты — одним блоком;
   • латынь в скобках — курсивом и приглушённо;
   • ведущий жирный «Термин:» — акцентом;
   • разделы по темам с оглавлением-чипами, «Развернуть всё / Свернуть всё»,
     подсветка найденного при поиске (подключается к поиску самого экрана). */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // Латынь в скобках: (substantia grisea), (m. epicranius), (columna ventralis, cornu anterius).
  // Только латинские буквы и знаки между ними — без цифр, чтобы не трогать (C8-L2), (S2-S4).
  // Работает по уже экранированному тексту без тегов.
  const LATIN = /\(([A-Za-z][A-Za-z.,;:'’\- ]*[A-Za-z.])\)/g;
  const ROMAN = /^[IVXLC]+(?:[\s,;.\-–]+[IVXLC]+)*\.?$/; // (XII), (VII, IX, X) — номера нервов, не латынь
  function lat(html) {
    return String(html).replace(LATIN, (all, inner) => /[A-Za-z]{3}/.test(inner) && !ROMAN.test(inner) ? '(<i class="note-lat" lang="la">' + inner + '</i>)' : all);
  }
  const text = s => lat(esc(s));

  // Маркер пункта списка в начале строки исходника.
  const MARK = /^(\s*)(•|●|▪|◦|·|-|–|—|>|\d{1,2}[.)]|[а-яa-z][)])(\s+)/;
  function splitMarker(str) {
    const m = String(str).match(MARK);
    return m ? { mark: m[2], rest: String(str).slice(m[0].length) } : { mark: '', rest: String(str) };
  }
  // Номерной маркер — кружок с номером; остальные — точка (тире — короткая черта).
  // Текст маркера остаётся в разметке, точку рисует CSS.
  function markHtml(mark) {
    if (!mark) return '';
    const kind = /^\d/.test(mark) ? 'num' : /^[а-яa-z]/.test(mark) ? 'letter' : /^[-–—]$/.test(mark) ? 'dash' : 'dot';
    const label = kind === 'num' ? mark.replace(/[.)]$/, '') : kind === 'letter' ? mark.replace(/\)$/, '') : '';
    return '<span class="note-mark note-mark--' + kind + '"' + (label ? ' data-n="' + esc(label) + '"' : '') + '>' + esc(mark) + ' </span>';
  }

  // Прогоны исходника [{ text, bold }] → HTML. Для пункта списка маркер выносится в отдельный значок.
  // Ведущий жирный прогон (после маркера) — «термин» (акцентный цвет).
  function runs(list, opts) {
    const items = (list || []).map(r => ({ text: String(r.text), bold: !!r.bold }));
    let mark = '';
    if (opts && opts.list && items.length) {
      const first = splitMarker(items[0].text);
      if (first.mark) { mark = first.mark; items[0].text = first.rest; }
      if (!items[0].text && items.length > 1) items.shift();
    }
    const lead = items.length > 1 && items[0].bold && items[0].text.trim();
    const html = items.map((r, i) => !r.text ? '' : r.bold
      ? '<strong' + (i === 0 && lead ? ' class="note-term"' : '') + '>' + text(r.text) + '</strong>'
      : text(r.text)).join('');
    return { mark, html, wholeBold: items.length > 0 && items.every(r => r.bold || !r.text.trim()) };
  }

  // Пункт списка: значок + текст в две колонки (ровный отступ переноса).
  function item(mark, html, cls) {
    return '<p class="note-li' + (cls ? ' ' + cls : '') + '">' + markHtml(mark) + '<span class="note-li__text">' + html + '</span></p>';
  }

  // Блок исходника с прогонами (heading / text / list / note) → { list, html }; attrs — доп. атрибуты тега.
  // Целиком жирная короткая строка — подзаголовок; абзац с ведущим «Термин:» — с отступом сверху.
  function para(b, attrs) {
    attrs = attrs || '';
    const r = runs(b.runs, { list: b.type === 'list' });
    if (b.type === 'heading') return { list: false, html: '<h3 class="note-h"' + attrs + '>' + r.html + '</h3>' };
    if (b.type === 'list') {
      return { list: true, html: '<p class="note-li"' + attrs + '>' + (r.mark ? markHtml(r.mark) : '<span class="note-mark note-mark--dot"></span>') +
        '<span class="note-li__text">' + r.html + '</span></p>' };
    }
    const plain = (b.runs || []).map(x => x.text).join('').trim();
    const cls = b.type === 'note' ? 'oral-source-footnote' : r.wholeBold && plain.length <= 140 ? 'note-sub' : /class="note-term"/.test(r.html) ? 'note-lead' : '';
    return { list: false, html: '<p' + (cls ? ' class="' + cls + '"' : '') + attrs + '>' + r.html + '</p>' };
  }

  // Подряд идущие пункты списка → один блок .note-ul. parts: [{ list: bool, html }].
  function group(parts) {
    let out = '', open = false;
    parts.forEach(p => {
      if (p.list && !open) { out += '<div class="note-ul">'; open = true; }
      if (!p.list && open) { out += '</div>'; open = false; }
      out += p.html;
    });
    return out + (open ? '</div>' : '');
  }

  // Таблица исходника: на широком экране — настоящая сетка с шапкой, на телефоне — карточки
  // «заголовок: значение» (5–6 колонок не влезают). Пустые ячейки держат колонку на месте.
  // block: { caption?, headers: [], rows: [[]] }.
  function table(block, extraClass) {
    const headers = block.headers || [];
    const cols = Math.max(headers.length, ...block.rows.map(r => r.length), 1);
    const hasHead = headers.some(h => String(h || '').trim());
    return '<div class="note-table note-table--c' + Math.min(cols, 6) + (extraClass ? ' ' + extraClass : '') + '">' +
      (block.caption ? '<h4 class="note-table__caption">' + text(block.caption) + '</h4>' : '') +
      (hasHead ? '<div class="note-table__head" aria-hidden="true">' + Array.from({ length: cols }, (_, i) => '<span>' + text(headers[i] || '') + '</span>').join('') + '</div>' : '') +
      block.rows.map(row => '<dl class="note-table__row">' + Array.from({ length: cols }, (_, i) => {
        const cell = row[i];
        return cell ? '<div>' + (headers[i] ? '<dt>' + text(headers[i]) + '</dt>' : '') + '<dd>' + text(cell) + '</dd></div>' : '<div class="is-empty"></div>';
      }).join('') + '</dl>').join('') + '</div>';
  }

  // Номер вопроса в заголовке: «21.» — кружок «21» (точка остаётся в тексте, скрыта визуально).
  function summary(num, title) {
    return (num === '' || num == null ? '' : '<span class="note-num">' + esc(num) + '<span class="note-num__dot">.</span></span> ') +
      '<span class="note-title">' + text(title) + '</span>';
  }

  // Разделы: [[название, первый номер, последний номер], …]. Элементы вне разделов идут как есть.
  function chapters(sections, entries, render) {
    const used = new Set();
    let html = '';
    sections.forEach(([title, from, to], i) => {
      const list = entries.filter(e => { const n = Number(e.id); return n >= from && n <= to; });
      if (!list.length) return;
      list.forEach(e => used.add(e));
      html += '<section class="note-chapter" data-chapter="' + i + '"><h3 class="note-chapter__title"><span>' + esc(title) +
        '</span><small>' + (from === to ? '№ ' + from : '№ ' + from + '–' + to) + '</small></h3><div class="note-chapter__list">' +
        list.map(render).join('') + '</div></section>';
    });
    const rest = entries.filter(e => !used.has(e));
    return html + rest.map(render).join('');
  }

  // Оглавление-чипы и «Развернуть всё». Ставится над списком вопросов.
  function toolbar(sections) {
    const chips = sections.map(([title, from, to], i) =>
      '<button type="button" class="note-chip" data-note-chapter="' + i + '"><span>' + esc(title) + '</span><small>' +
      (from === to ? from : from + '–' + to) + '</small></button>').join('');
    return '<div class="note-tools">' +
      (chips ? '<nav class="note-toc" aria-label="Разделы конспекта">' + chips + '</nav>' : '') +
      '<div class="note-actions"><button type="button" class="note-btn" data-note-expand aria-pressed="false">Развернуть всё</button>' +
      '<span class="note-found" data-note-found aria-live="polite" hidden></span></div></div>';
  }

  // Подсветка найденного: обернуть совпадения в видимых вопросах в <mark>.
  function clearMarks(root) {
    root.querySelectorAll('mark.note-hit').forEach(m => {
      const parent = m.parentNode;
      parent.replaceChild(document.createTextNode(m.textContent), m);
      parent.normalize();
    });
  }
  function markText(root, q) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.nodeValue.toLowerCase().includes(q) && !(n.parentNode.closest && n.parentNode.closest('.note-mark, mark, script, style'))
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const value = node.nodeValue, low = value.toLowerCase(), frag = document.createDocumentFragment();
      let at = 0, i;
      while ((i = low.indexOf(q, at)) !== -1) {
        if (i > at) frag.appendChild(document.createTextNode(value.slice(at, i)));
        const m = document.createElement('mark');
        m.className = 'note-hit';
        m.textContent = value.slice(i, i + q.length);
        frag.appendChild(m);
        at = i + q.length;
      }
      if (at < value.length) frag.appendChild(document.createTextNode(value.slice(at)));
      node.parentNode.replaceChild(frag, node);
    });
  }

  // Поведение: чипы прокручивают к разделу, «Развернуть всё», после поиска экрана —
  // скрыть пустые разделы, показать число найденных и подсветить совпадения.
  // opts: { item: селектор вопроса, search: селектор поля поиска }.
  function bind(view, opts) {
    const items = () => [...view.querySelectorAll(opts.item)];
    const expand = view.querySelector('[data-note-expand]');
    const syncExpand = () => {
      if (!expand) return;
      const visible = items().filter(el => !el.hidden), all = visible.length > 0 && visible.every(el => el.open);
      expand.textContent = all ? 'Свернуть всё' : 'Развернуть всё';
      expand.setAttribute('aria-pressed', String(all));
    };
    view.addEventListener('click', e => {
      const chip = e.target.closest('[data-note-chapter]');
      if (chip) {
        const chapter = view.querySelector('.note-chapter[data-chapter="' + chip.dataset.noteChapter + '"]');
        if (chapter && chapter.scrollIntoView) chapter.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      if (e.target.closest('[data-note-expand]')) {
        const visible = items().filter(el => !el.hidden), open = !visible.every(el => el.open);
        visible.forEach(el => { el.open = open; });
        syncExpand();
      }
    });
    // toggle не всплывает — ловим на погружении.
    view.addEventListener('toggle', e => { if (e.target.matches && e.target.matches(opts.item)) syncExpand(); }, true);
    let timer = 0;
    view.addEventListener('input', e => {
      if (!e.target.matches(opts.search)) return;
      const q = e.target.value.trim().toLowerCase();
      // Поиск экрана уже проставил hidden у вопросов (его обработчик зарегистрирован раньше).
      view.querySelectorAll('.note-chapter').forEach(ch => {
        ch.hidden = ![...ch.querySelectorAll(opts.item)].some(el => !el.hidden);
      });
      const found = view.querySelector('[data-note-found]');
      const shown = items().filter(el => !el.hidden).length;
      if (found) { found.hidden = !q; found.textContent = q ? 'Найдено: ' + shown : ''; }
      syncExpand();
      clearTimeout(timer);
      timer = setTimeout(() => {
        clearMarks(view);
        if (q.length < 2) return;
        items().filter(el => !el.hidden).forEach(el => markText(el, q));
      }, 150);
    });
    syncExpand();
  }

  window.MedzoNotes = { esc, lat, text, splitMarker, markHtml, runs, item, para, group, table, summary, chapters, toolbar, bind };
})();
