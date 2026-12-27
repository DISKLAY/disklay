/* Билеты первого коллоквиума (остеология и артрология): адаптер общего движка
   js/tickets-view.js — тот же вид, что у билетов 2 коллоквиума.
   #/anatomy-tickets — плитка билетов, ?n=7 — билет, ?n=7&mode=drill — проверка.
   Практика — window.AnatomyTicketSkills (термин билета + навык 1 коллоквиума:
   русское название и подсказка), теория — window.AnatomyTicketsTheory со
   ссылками на темы конспекта. Оценки — прежние оценки билетов
   (js/anatomy-oral.js, ключ anatomy-oral-1-v1): у каждого билета свои,
   синхронизируются вместе с карточками (medzo-oral-sync). */
(function () {
  'use strict';
  const AT = window.AT;
  const ticketSkills = window.AnatomyTicketSkills, extra = window.AnatomyTicketsTheory;
  const skillById = Object.fromEntries(window.AnatomySkillsData.items.map(item => [item.id, item]));
  const topicById = Object.fromEntries(window.AnatomyOralData.map(row => [row.id, row]));
  let store;
  try { store = window.localStorage; } catch (_) { store = { getItem() { return null; }, setItem() { throw Error('storage'); } }; }
  const game = window.AnatomyOral.create(store, () => window.MedzoStudySync && window.MedzoStudySync.oralChanged());

  // Образования билетов, которых нет в списке навыков: русское название здесь.
  const RU_EXTRA = {
    'Foramen jugulare': 'яремное отверстие',
    'Os zygomaticum': 'скуловая кость',
    'Fossa sphenopalatina': 'крыловидно-нёбная ямка',
    'Lig. coracohumerale': 'клювовидно-плечевая связка',
    'Incisura vertebralis inferior': 'нижняя позвоночная вырезка',
    'Processus styloideus radii': 'шиловидный отросток лучевой кости',
    'Margo coronalis ossis parietalis': 'венечный край теменной кости',
    'Os hyoideum': 'подъязычная кость',
    'Os hamatum': 'крючковидная кость',
    'Canalis incisivus': 'резцовый канал',
    'Apertura sinus maxillaris': 'отверстие верхнечелюстной пазухи',
    'Lig. transversum acetabuli': 'поперечная связка вертлужной впадины',
    'Apertura ossis frontalis': 'апертура лобной пазухи',
    'Artt. interphalangeae pedis': 'межфаланговые суставы стопы'
  };
  function entries(n) {
    const practical = (ticketSkills[n - 1] || []).map((entry, i) => {
      const skill = entry.skillId ? skillById[entry.skillId] : null;
      const warn = [];
      if (skill && entry.related) warn.push('В навыках нет отдельного пункта — связанный навык № ' + skill.id + ': ' + skill.latin + '.');
      if (!skill) warn.push('Этого образования нет в списке практических навыков — сверьтесь с фото билета.');
      return {
        kind: 'p', n, i: i + 1, title: entry.term,
        ru: (skill && window.MedzoSkillsRu && window.MedzoSkillsRu.of('1', skill)) || RU_EXTRA[entry.term] || '',
        warn, hint: skill ? skill.hint || '' : '', hintLabel: 'Подсказка',
        // Фото «тыков» базы 1 — только у точного навыка: у связанного (related) подпись о другой структуре.
        photoKey: 'p' + (i + 1), photoIds: skill && !entry.related ? [skill.id] : [],
        search: entry.term + ' ' + (skill ? skill.latin + ' ' + ((window.MedzoSkillsRu && window.MedzoSkillsRu.of('1', skill)) || '') : '')
      };
    });
    const theory = (extra.theory[n] || []).map((q, i) => ({
      kind: 't', n, i: i + 1, title: q.t,
      answers: q.q.filter(id => topicById[id]).map(id => ({ href: '#/anatomy-oral?section=notes&topic=' + id, label: 'Ответ в конспекте: тема ' + id + ' · ' + topicById[id].title }))
    }));
    return practical.concat(theory);
  }
  const group = entry => entry.kind === 'p' ? 'practical' : 'theory';
  const PV = () => window.MedzoSkillsPhotoView;
  const photoCount = entry => entry.kind === 'p' && PV() ? PV().photosForMany(entry.photoIds, '1').length : 0;
  function markOf(entry) {
    const v = ((game.read().tickets[entry.n] || {})[group(entry)] || {})[entry.i];
    return v === 'known' || v === 'again' ? v : '';
  }
  const setMark = (entry, status) => game.markTicket(entry.n, group(entry), entry.i, status || '');

  const tickets = window.MedzoTicketsView.create({
    id: '1', route: '#/anatomy-tickets', label: '1 коллоквиум', storageKey: 'medzo-anatomy-tickets-v1',
    numbers: ticketSkills.map((_, i) => i + 1), theoryCount: 3,
    sourceLink: n => ({ href: 'assets/anatomy/colloquium-1-tickets.pdf#page=' + n, label: 'PDF · стр. ' + n + ' ↗' }),
    photoSrc: n => extra.photos + String(n).padStart(2, '0') + '.webp',
    intro: count => count + ' билетов: 10 образований на костях и препаратах и 3 вопроса со ссылкой на тему конспекта.',
    searchPlaceholder: 'Кость, отверстие, сустав, вопрос или номер',
    legendNote: 'точка — пункт билета, последние три — вопросы',
    practicalNote: 'Нажмите на пункт: русское название, подсказка по желанию и оценка.',
    practicalTask: 'Найдите и покажите на кости или препарате.',
    emptyTheory: 'Вопросы этого билета неизвестны — смотрите фото билета.',
    entries, markOf, setMark,
    hasPhoto: entry => photoCount(entry) > 0,
    photoCount,
    openPhoto: (entry, opener) => {
      const list = PV() ? PV().itemsForMany(entry.photoIds, '1') : [];
      if (window.MedzoImageZoom && list.length) window.MedzoImageZoom.open(list.map(item => Object.assign(item, { opener })), 0);
    },
    // Оценки из другой вкладки; из облака экран перерисовывает study-sync.
    updatedEvent: 'storage',
    adopt: event => !event || !event.key || event.key === window.AnatomyOral.KEY
  });

  AT.views.anatomyTickets = tickets.view;
  window.AnatomyTicketsView = { entries: tickets.entries, stats: tickets.stats, search: tickets.search };
})();
