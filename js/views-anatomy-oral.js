/* Подготовка к устной части первого коллоквиума: конспект. Карточек больше
   нет — старый адрес ?section=cards ведёт сюда же (js/app.js); их сохранённые
   самооценки не удаляются и по-прежнему синхронизируются (js/oral-snapshot.js).
   Билеты 1 коллоквиума — отдельный раздел тренировки (js/views-anatomy-tickets.js);
   старый адрес #/anatomy-oral?section=tickets перенаправляется туда (js/app.js).
   Конспект открывается на теме: ?section=notes&topic=N; из билета ещё и
   &ticket=N&tickets=1 — тогда вверху «← К билету № N», и «Назад» ведёт туда же. */
(function(){
  'use strict';
  const AT=window.AT, esc=AT.utils.esc, rows=window.AnatomyOralData, N=window.MedzoNotes;
  // Разделы конспекта — по темам (общий вид конспектов: js/notes-kit.js): [название, с, по].
  const SECTIONS=[['Общая остеология',1,8],['Скелет туловища',9,13],['Скелет конечностей и крестец',14,22],['Череп',23,40],
    ['Общая артрология',41,47],['Соединения черепа и позвоночника',48,54],['Соединения груди и верхней конечности',55,62],
    ['Соединения таза и нижней конечности',63,72]];
  const sourceById=Object.fromEntries(window.AnatomyOralSource.map(section=>[section.id,section]));
  function answerContent(item){return '<div class="oral-explanation"><p><strong>Кратко.</strong> '+N.text(item.answer)+'</p><p><strong>Подробнее.</strong> '+N.text(item.detail)+'</p><p><strong>Примеры и ориентиры.</strong> '+N.text(item.examples)+'</p></div>'; }
  function sourceText(section){
    return section.blocks.map(block=>block.type==='table'?[block.caption||'',...block.headers,...block.rows.flat()].join(' '):block.runs.map(run=>run.text).join('')).join(' ');
  }
  // Выделить короткое определение или ярлык в начале абзаца («Остеогенез – …», «Функция: …»):
  // его часть до разделителя становится жирной. Весь текст исходника сохраняется.
  function sourceRuns(runs){
    const plain=runs.map(run=>run.text).join('');
    const match=plain.match(/^(?:•\s*)?(?:\d+[.)]\s*)?([^.!?;]{2,110}?)(?:\s+[–—-]\s+|:\s+)/);
    const end=match?match[0].length:0;let position=0;const out=[];
    runs.forEach(run=>{const before=Math.max(0,Math.min(run.text.length,end-position));position+=run.text.length;
      if(before)out.push({text:run.text.slice(0,before),bold:true});
      if(run.text.length>before)out.push({text:run.text.slice(before),bold:run.bold});
    });
    // Соседние прогоны одного начертания — вместе, иначе «термин» дробится на куски.
    return out.reduce((acc,run)=>{const last=acc[acc.length-1];if(last&&last.bold===run.bold)last.text+=run.text;else acc.push({text:run.text,bold:run.bold});return acc;},[]);
  }
  function fullSource(section){
    // Служебных подписей «Страница N оригинала» на экране нет: текст и рисунки
    // идут подряд, а страница исходника остаётся в разметке как data-атрибут.
    // Страница исходника — атрибутом самого блока, чтобы соседние пункты списка собрались в один блок.
    const body=N.group(section.blocks.map(block=>{const page=' data-source-page="'+block.page+'"';
      if(block.type==='table')return {list:false,html:'<div'+page+'>'+N.table(block)+'</div>'};
      return N.para({type:block.type,runs:sourceRuns(block.runs)},page);
    }));
    // Рисунки исходника показаны прямо на странице, без перехода в PDF:
    // ссылок на оригинал в материале не держим.
    const pages=section.pages.map(page=>'<figure><img src="assets/anatomy/oral-source-pages/'+String(page).padStart(2,'0')+'.jpg" loading="lazy" alt="Страница '+page+' исходной теории: рисунки и оригинальный текст"></figure>').join('');
    return '<div class="oral-source-text note-body">'+body+'</div><details class="oral-pages"><summary>Иллюстрации · '+section.pages.length+'</summary><div class="oral-pages__grid">'+pages+'</div></details>';
  }
  function notes(returnBar){return '<section class="oral-panel">'+returnBar+'<h2 class="oral-panel__title">Конспект</h2><label> <span>Поиск по теории: </span><input type="search" class="oral-search" data-oral-search placeholder="Найти тему, определение или пример"></label>'+N.toolbar(SECTIONS)+'<div class="oral-list note-list">'+N.chapters(SECTIONS,rows,x=>{const full=sourceById[x.id];return '<details class="note-q" data-oral-note data-topic="'+x.id+'" data-search="'+esc((x.id+' '+x.title+' '+x.answer+' '+x.detail+' '+x.examples+' '+sourceText(full)).toLowerCase())+'"><summary>'+N.summary(x.id,x.title)+'</summary><details class="oral-brief"><summary>Краткое повторение · примеры и ориентиры</summary>'+answerContent(x)+'</details>'+fullSource(full)+'</details>';})+'</div><p data-oral-empty hidden>Ничего не найдено.</p></section>';}

  AT.views.anatomyOral=function(params){
    const TV=window.MedzoTicketsView, ticketBack=TV?TV.returnHref(params):null;
    const html='<div class="view oral-view"><header class="oral-head"><span class="overline">1 коллоквиум</span><h1>Остеология · конспект</h1></header>'+notes(ticketBack?TV.returnBar(params):'')+'</div>';
    return {title:'Устная подготовка',html,mount(root){const view=root.querySelector('.oral-view');
      // Чтение конспекта — фокус-режим; выход — туда, откуда пришли.
      // Конспект, открытый из билета, возвращает к тому же билету.
      // Адрес считается в момент нажатия и никогда не ведёт обратно в этот же раздел.
      if(window.MedzoFocusMode)window.MedzoFocusMode.enter(ticketBack?{label:'К билету',exit:ticketBack}:{label:'Назад',exit:()=>{const last=AT.lastPlainHash&&AT.lastPlainHash();AT.go(last&&last.indexOf('#/anatomy-oral')!==0?last:'#/theory?section=notes');}});
      // Тема из адреса (?topic=N): раскрыть и показать.
      if(/^\d+$/.test(params.topic||'')){const topic=view.querySelector('[data-topic="'+Number(params.topic)+'"]');if(topic){topic.open=true;setTimeout(()=>{if(topic.isConnected&&topic.scrollIntoView)topic.scrollIntoView({block:'start'});},60);}}
      view.addEventListener('input',e=>{if(!e.target.matches('[data-oral-search]'))return;const q=e.target.value.trim().toLowerCase();let count=0;view.querySelectorAll('[data-oral-note]').forEach(item=>{item.hidden=!!q&&!item.dataset.search.includes(q);if(!item.hidden)count++;});view.querySelector('[data-oral-empty]').hidden=count>0;});
      // Разделы, «Развернуть всё», подсветка найденного — после собственного поиска экрана.
      N.bind(view,{item:'[data-oral-note]',search:'[data-oral-search]'});
    }};
  };
})();
