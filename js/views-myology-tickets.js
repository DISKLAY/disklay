/* Билеты второго коллоквиума (миология): адаптер общего движка js/tickets-view.js.
   #/myology-tickets — плитка билетов, ?n=7 — билет, ?n=7&mode=drill — проверка.
   Оценки не свои: пункт практики = навык миологии, вопрос = вопрос из списка к
   коллоквиуму (js/myology-skills.js, тот же экземпляр — AT.myologyGame). Поэтому
   они общие с тренажёром навыков, одинаковы во всех билетах с этой структурой
   и уезжают в синхронизацию. Локально (medzo-myology-tickets-v1) — только
   последний открытый билет и пункты без навыка/номера вопроса. */
(function () {
  'use strict';
  const AT = window.AT;
  const atlas = window.MedzoMyologyAtlas, extra = window.MedzoMyologyTickets;
  const data = window.MedzoMyologyData, AV = window.MedzoMyologyAtlasView;
  const KEY = 'medzo-myology-tickets-v1';
  const skillsOf = {};
  Object.entries(atlas.skills).forEach(([id, keys]) => keys.forEach(key => { (skillsOf[key] = skillsOf[key] || []).push(Number(id)); }));
  const skillById = Object.fromEntries(data.skills.map(item => [item.id, item]));
  const questionById = Object.fromEntries(data.questions.map(q => [q.id, q]));

  // --- локальные оценки пунктов без навыка или номера вопроса
  function readLocal() {
    try { const v = JSON.parse(window.localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; }
  }
  const localMarks = () => { const v = readLocal(); return v.marks && typeof v.marks === 'object' ? v.marks : {}; };
  function saveLocalMark(id, status) {
    const v = readLocal(), marks = v.marks && typeof v.marks === 'object' ? v.marks : {};
    if (status) marks[id] = status; else delete marks[id];
    v.marks = marks;
    try { window.localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch (_) { return false; }
  }

  function warnings(n, i, key) {
    const id = n + '.' + i, list = [];
    if (extra.dubious.includes(id)) list.push('Чтение пункта предположительное — сверьте с фото билета.');
    if (extra.notes[id]) list.push(extra.notes[id]);
    if (extra.keyNotes[key]) list.push(extra.keyNotes[key]);
    return list;
  }
  // --- модель билета: 10 пунктов практики, затем вопросы теории
  function entries(n) {
    const practical = (atlas.tickets[n] || []).map((key, i) => {
      const s = atlas.structures[key] || { l: key, r: '', t: '', pics: [] }, ids = skillsOf[key] || [];
      const item = ids.length ? skillById[ids[0]] : null;
      const ru = (item && window.MedzoSkillsRu && window.MedzoSkillsRu.of('2', item)) || s.r || '';
      return {
        kind: 'p', n, i: i + 1, key, ids, title: s.l, ru, warn: warnings(n, i + 1, key),
        hint: s.t || '', hintLabel: 'Как найти', photoKey: key,
        localOnly: ids.length ? '' : 'Этой структуры нет в списке навыков — оценка хранится только на этом устройстве.',
        search: s.l + ' ' + s.r + ' ' + (item ? item.latin : '')
      };
    });
    const theory = (extra.theory[n] || []).map((q, i) => ({
      kind: 't', n, i: i + 1, title: q.t, qs: q.q || [], hint: q.n || '', hintLabel: 'Подсказка',
      answers: (q.q || []).filter(id => questionById[id]).map(id => ({ href: '#/myology?q=myology-q-' + id, label: 'Ответ в конспекте: № ' + id + ' · ' + questionById[id].text })),
      localOnly: (q.q || []).length ? '' : 'Оценка хранится только на этом устройстве.'
    }));
    return practical.concat(theory);
  }
  const localKey = entry => entry.kind === 'p' ? 'k:' + entry.key : 't:' + entry.n + '.' + entry.i;
  const combine = marks => marks.includes('again') ? 'again' : marks.length && marks.every(m => m === 'known') ? 'known' : '';
  function markOf(entry) {
    const game = AT.myologyGame;
    if (entry.kind === 'p' && entry.ids.length && game) return combine(entry.ids.map(id => game.markOf(id)));
    if (entry.kind === 't' && entry.qs.length && game) return combine(entry.qs.map(id => game.questionMark(id)));
    const v = localMarks()[localKey(entry)];
    return v === 'known' || v === 'again' ? v : '';
  }
  function setMark(entry, status) {
    const game = AT.myologyGame;
    let ok;
    if (entry.kind === 'p' && entry.ids.length && game) ok = game.rate(entry.ids, status);
    else if (entry.kind === 't' && entry.qs.length && game) ok = game.rateQuestions(entry.qs, status);
    else ok = saveLocalMark(localKey(entry), status);
    return ok && !(game && game.storageFailed());
  }
  const pics = entry => entry.kind === 'p' && AV ? AV.picsForKey(entry.key).length : 0;
  const PV = () => window.MedzoSkillsPhotoView;
  const tyki = entry => entry.kind === 'p' && PV() && entry.ids ? PV().photosForMany(entry.ids, '2').length : 0;

  const tickets = window.MedzoTicketsView.create({
    id: '2', route: '#/myology-tickets', label: '2 коллоквиум', storageKey: KEY,
    numbers: Object.keys(atlas.tickets).map(Number), theoryCount: 2,
    photoSrc: n => extra.photos + String(n).padStart(2, '0') + '.webp',
    intro: count => count + ' билетов: 10 структур на препаратах и 2 вопроса. Оценки общие с навыками миологии — одна и та же мышца отмечается во всех билетах сразу.',
    searchPlaceholder: 'Мышца, канал, вопрос или номер',
    legendNote: 'точка — пункт билета, последние две — вопросы',
    practicalNote: 'Нажмите на пункт: фото с меткой, подсказка по желанию и оценка.',
    practicalTask: 'Найдите и покажите на препарате. Затем проверьте себя по фото.',
    emptyTheory: 'На фото этого билета только практическая часть — вопросы неизвестны.',
    entries, markOf, setMark,
    // Снимки атласа структуры, затем фото «тыков» базы 2 для её навыков.
    hasPhoto: entry => pics(entry) + tyki(entry) > 0,
    photoCount: entry => pics(entry) + tyki(entry),
    openPhoto: (entry, opener) => {
      const list = (AV ? AV.itemsForKey(entry.key) : []).concat(PV() && entry.ids ? PV().itemsForMany(entry.ids, '2') : []);
      if (window.MedzoImageZoom && list.length) window.MedzoImageZoom.open(list.map(item => Object.assign(item, { opener })), 0);
    },
    updatedEvent: 'medzo-myology-updated',
    adopt: () => !!(AT.myologyGame && AT.myologyGame.adopt())
  });

  AT.views.myologyTickets = tickets.view;
  window.MedzoMyologyTicketsView = { entries: tickets.entries, stats: tickets.stats, search: tickets.search };
})();
