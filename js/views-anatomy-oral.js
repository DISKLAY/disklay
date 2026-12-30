/* Подготовка к устной части первого коллоквиума: конспект и карточки.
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
  let store;
  try{store=window.localStorage;}catch(_){store={getItem(){return null;},setItem(){throw Error('storage');}};}
  const game=window.AnatomyOral.create(store,()=>window.MedzoStudySync?.oralChanged());
  let card=1, showAnswer=false;
  // Порядок карточек: по порядку или вперемешку; выбор запоминается на устройстве.
  const cardOrderKey='medzo-oral-cards-order-v1';
  const shuffleIds=list=>{const copy=list.slice();for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;};
  let cardOrder=(()=>{try{return window.localStorage.getItem(cardOrderKey)==='random'?'random':'ordered';}catch(_){return 'ordered';}})();
  let cardDeck=null;
  function cardIds(){const all=rows.map(r=>r.id);if(cardOrder==='ordered')return all;if(!cardDeck||cardDeck.length!==all.length)cardDeck=shuffleIds(all);return cardDeck;}
  function cardPosition(){const list=cardIds();const index=list.indexOf(card);return index<0?0:index;}
  function setCardOrder(value){cardOrder=value==='random'?'random':'ordered';try{window.localStorage.setItem(cardOrderKey,cardOrder);}catch(_){}cardDeck=cardOrder==='random'?shuffleIds(rows.map(r=>r.id)):null;showAnswer=false;}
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

  function cardView(){const item=rows.find(x=>x.id===card)||rows[0],mark=game.read().cards[card],list=cardIds(),position=cardPosition();return '<section class="oral-panel"><h2>Карточки для заучивания</h2><div class="oral-toolbar"><label for="oral-card">Тема</label><select class="oral-select" id="oral-card">'+rows.map(x=>'<option value="'+x.id+'"'+(x.id===card?' selected':'')+'>'+x.id+'. '+esc(x.title)+'</option>').join('')+'</select><div class="oral-order" role="group" aria-label="Порядок карточек"><button type="button" data-oral="order-ordered" aria-pressed="'+(cardOrder==='ordered')+'">По порядку</button><button type="button" data-oral="order-random" aria-pressed="'+(cardOrder==='random')+'">Вперемешку</button></div>'+(cardOrder==='random'?'<button class="btn btn--ghost btn--sm" type="button" data-oral="shuffle-cards">Перемешать</button>':'')+'<span>Карточка '+(position+1)+' / '+list.length+'</span></div><div class="oral-card"><span class="overline">ВОПРОС '+card+'</span><h2>'+esc(item.title)+'</h2><button class="btn btn--primary" type="button" data-oral="reveal" aria-expanded="'+showAnswer+'">'+(showAnswer?'Скрыть ответ':'Показать ответ')+'</button><div class="oral-answer"'+(showAnswer?'':' hidden')+'>'+answerContent(item)+'<div class="oral-card-actions">'+[['again','Повторить'],['known','Знаю']].map(([value,label])=>'<button type="button" data-card-rate="'+value+'" aria-pressed="'+(mark===value)+'">'+label+'</button>').join('')+'</div></div></div><div class="oral-pagination"><button class="btn btn--ghost" type="button" data-oral="previous-card"'+(position===0?' disabled':'')+'>← Назад</button><button class="btn btn--ghost" type="button" data-oral="next-card"'+(position===list.length-1?' disabled':'')+'>Далее →</button></div></section>';}
  AT.views.anatomyOral=function(params){
    const section=['notes','cards'].includes(params.section)?params.section:'notes';
    const TV=window.MedzoTicketsView, ticketBack=section==='notes'&&TV?TV.returnHref(params):null;
    const html='<div class="view oral-view"><header class="oral-head"><span class="overline">1 коллоквиум</span><h1>'+(section==='notes'?'Остеология · конспект':'Карточки')+'</h1></header>'+(section==='notes'?notes(ticketBack?TV.returnBar(params):''):cardView())+'</div>';
    return {title:'Устная подготовка',html,mount(root){const view=root.querySelector('.oral-view');
      // Чтение конспекта и карточки — фокус-режим; выход — туда, откуда пришли.
      // Конспект, открытый из билета, возвращает к тому же билету.
      // Адрес считается в момент нажатия и никогда не ведёт обратно в этот же раздел.
      if(window.MedzoFocusMode)window.MedzoFocusMode.enter(ticketBack?{label:'К билету',exit:ticketBack}:{label:'Назад',exit:()=>{const last=AT.lastPlainHash&&AT.lastPlainHash();AT.go(last&&last.indexOf('#/anatomy-oral')!==0?last:(section==='notes'?'#/theory?section=notes':'#/theory?section=cards'));}});
      // Тема из адреса (?topic=N): раскрыть и показать.
      if(section==='notes'&&/^\d+$/.test(params.topic||'')){const topic=view.querySelector('[data-topic="'+Number(params.topic)+'"]');if(topic){topic.open=true;setTimeout(()=>{if(topic.isConnected&&topic.scrollIntoView)topic.scrollIntoView({block:'start'});},60);}}
      view.addEventListener('input',e=>{if(!e.target.matches('[data-oral-search]'))return;const q=e.target.value.trim().toLowerCase();let count=0;view.querySelectorAll('[data-oral-note]').forEach(item=>{item.hidden=!!q&&!item.dataset.search.includes(q);if(!item.hidden)count++;});view.querySelector('[data-oral-empty]').hidden=count>0;});
      // Разделы, «Развернуть всё», подсветка найденного — после собственного поиска экрана.
      if(section==='notes')N.bind(view,{item:'[data-oral-note]',search:'[data-oral-search]'});
      view.addEventListener('change',e=>{if(e.target.id==='oral-card'){card=Number(e.target.value);showAnswer=false;AT.rerender();}});
      view.addEventListener('click',e=>{
        const ratedCard=e.target.closest('[data-card-rate]');if(ratedCard){const value=ratedCard.dataset.cardRate,current=game.read().cards[card];if(!game.markCard(card,current===value?'':value)){AT.ui.toast('Не удалось сохранить оценку','warn');return;}const updated=game.read().cards[card];ratedCard.closest('.oral-card-actions').querySelectorAll('[data-card-rate]').forEach(button=>button.setAttribute('aria-pressed',String(updated===button.dataset.cardRate)));return;}
        const btn=e.target.closest('[data-oral]');if(!btn)return;
        switch(btn.dataset.oral){case'reveal':showAnswer=!showAnswer;break;case'previous-card':{const list=cardIds();card=list[Math.max(0,cardPosition()-1)];showAnswer=false;break;}case'next-card':{const list=cardIds();card=list[Math.min(list.length-1,cardPosition()+1)];showAnswer=false;break;}case'order-ordered':setCardOrder('ordered');break;case'order-random':setCardOrder('random');break;case'shuffle-cards':cardDeck=shuffleIds(rows.map(r=>r.id));showAnswer=false;break;default:return;}AT.rerender();
      });
    }};
  };
})();
