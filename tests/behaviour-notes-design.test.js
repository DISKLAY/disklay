/* Общий вид конспектов 1–4 коллоквиумов (js/notes-kit.js + css/notes.css):
   разделы с оглавлением, номер вопроса кружком, маркеры списков значками
   (текст маркера остаётся в разметке), латынь в скобках курсивом,
   «Развернуть всё», число найденного и подсветка совпадений. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
function kit() {
  const window = {};
  new Function('window', 'document', fs.readFileSync(path.join(root, 'js/notes-kit.js'), 'utf8'))(window, {});
  return window.MedzoNotes;
}

test('notes-kit: латынь, маркеры, ведущий термин, разделы — без изменения текста', () => {
  const N = kit();
  assert.equal(N.lat('Серое вещество (substantia grisea)'), 'Серое вещество (<i class="note-lat" lang="la">substantia grisea</i>)');
  assert.equal(N.lat('(m. epicranius)'), '(<i class="note-lat" lang="la">m. epicranius</i>)');
  for (const plain of ['(C8-L2)', '(S2-S4)', '(XII)', '(VII, IX, X)', '(рог)', '(Н)']) assert.equal(N.lat(plain), plain, plain + ' — не латынь');
  assert.deepEqual(N.splitMarker('1. Передний столб'), { mark: '1.', rest: 'Передний столб' });
  assert.deepEqual(N.splitMarker('• хрящевую'), { mark: '•', rest: 'хрящевую' });
  assert.deepEqual(N.splitMarker('без маркера'), { mark: '', rest: 'без маркера' });

  const li = N.para({ type: 'list', runs: [{ text: '2. ', bold: false }, { text: 'Задний рог:', bold: true }, { text: ' вставочные', bold: false }] });
  assert.equal(li.list, true);
  assert.match(li.html, /class="note-mark note-mark--num" data-n="2">2\. <\/span>/, 'маркер остался текстом, номер — в значке');
  assert.match(li.html, /<strong class="note-term">Задний рог:<\/strong> вставочные/);
  const lead = N.para({ type: 'text', runs: [{ text: 'Функция:', bold: true }, { text: ' сокращение', bold: false }] });
  assert.match(lead.html, /^<p class="note-lead">/);
  assert.match(N.para({ type: 'text', runs: [{ text: 'Источник развития', bold: true }] }).html, /^<p class="note-sub">/);
  assert.match(N.para({ type: 'heading', runs: [{ text: 'Мост', bold: false }] }).html, /^<h3 class="note-h">Мост<\/h3>$/);

  const grouped = N.group([{ list: false, html: '<p>a</p>' }, { list: true, html: '<p>1</p>' }, { list: true, html: '<p>2</p>' }, { list: false, html: '<p>b</p>' }]);
  assert.equal(grouped, '<p>a</p><div class="note-ul"><p>1</p><p>2</p></div><p>b</p>');
  assert.equal(N.summary(5, 'Тема').replace(/<[^>]+>/g, ''), '5. Тема', 'текст заголовка: «N. Название»');
  assert.equal(N.summary('', 'Селезенка').replace(/<[^>]+>/g, ''), 'Селезенка');

  const html = N.chapters([['А', 1, 2], ['Б', 3, 3]], [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 'x1' }], e => '<i>' + e.id + '</i>');
  assert.match(html, /data-chapter="0".*<i>1<\/i><i>2<\/i>.*data-chapter="1".*№ 3.*<i>3<\/i><\/div><\/section><i>x1<\/i>$/);

  const table = N.table({ caption: 'Ядра', headers: ['Ядро', 'Природа'], rows: [['XII', 'Двигательное'], ['', 'Чувствительное']] });
  assert.match(table, /note-table--c2/);
  assert.match(table, /<div class="note-table__head" aria-hidden="true"><span>Ядро<\/span><span>Природа<\/span><\/div>/);
  assert.match(table, /<div class="is-empty"><\/div><div><dt>Природа<\/dt><dd>Чувствительное<\/dd><\/div>/, 'пустая ячейка держит колонку');
});

async function checkNotes(app, opts) {
  await app.go(opts.hash);
  await app.waitFor(() => app.$('.note-list .note-q'), { message: opts.name });
  const chapters = app.$$('.note-chapter');
  assert.equal(chapters.length, opts.chapters, opts.name + ': разделы');
  assert.equal(app.$$('.note-toc [data-note-chapter]').length, opts.chapters, opts.name + ': оглавление');
  const items = app.$$(opts.item);
  assert.equal(items.length, opts.total, opts.name + ': все вопросы на месте');
  assert.equal(items[0].querySelector('summary .note-num').textContent, '1.', opts.name + ': номер вопроса');
  // Разделы покрывают официальный список подряд, без пропусков и повторов.
  const inChapters = chapters.flatMap(ch => [...ch.querySelectorAll(opts.item)].map(el => el.dataset.topic || el.dataset.question));
  assert.deepEqual(inChapters, Array.from({ length: opts.main }, (_, i) => String(i + 1)), opts.name + ': разделы по порядку');

  const expand = app.$('[data-note-expand]');
  expand.click();
  assert.ok(app.$$(opts.item).every(el => el.open), opts.name + ': «Развернуть всё»');
  assert.equal(expand.textContent, 'Свернуть всё');
  expand.click();
  assert.ok(app.$$(opts.item).every(el => !el.open), opts.name + ': «Свернуть всё»');

  const search = app.$(opts.search);
  search.value = opts.query;
  search.dispatchEvent(new app.window.Event('input', { bubbles: true }));
  await app.settle(250);
  const shown = app.$$(opts.item).filter(el => !el.hidden);
  assert.ok(shown.length > 0 && shown.length < opts.total, opts.name + ': поиск отфильтровал');
  assert.equal(app.text('[data-note-found]'), 'Найдено: ' + shown.length);
  assert.ok(app.$$('.note-chapter').some(ch => ch.hidden), opts.name + ': пустые разделы скрыты');
  assert.ok(app.$('mark.note-hit'), opts.name + ': совпадение подсвечено');
  search.value = '';
  search.dispatchEvent(new app.window.Event('input', { bubbles: true }));
  await app.settle(250);
  assert.ok(!app.$('mark.note-hit'), opts.name + ': подсветка снята');
  assert.ok(app.$$('.note-chapter').every(ch => !ch.hidden));
}

test('конспекты 1–4: общий вид — разделы, «Развернуть всё», поиск с подсветкой', async () => {
  const app = await bootApp({ hash: '#/theory?section=notes', storage: { 'anatomy-colloquium-selected': '1' } });
  try {
    await checkNotes(app, { name: 'остеология', hash: '#/anatomy-oral?section=notes', item: '[data-oral-note]', search: '[data-oral-search]', chapters: 8, total: 72, main: 72, query: 'лисфранк' });
    // Маркер «•» исходника — значком, текст маркера на месте; латынь — курсивом.
    assert.ok(app.$('.note-body .note-ul .note-mark--dot'), 'пункты списка собраны в блок');
    await checkNotes(app, { name: 'спланхнология', hash: '#/splanch-theory', item: '[data-oral-note]', search: '[data-oral-search]', chapters: 11, total: 89, main: 84, query: 'желуд' });
    await checkNotes(app, { name: 'ЦНС', hash: '#/cns-theory', item: '[data-oral-note]', search: '[data-oral-search]', chapters: 9, total: 92, main: 92, query: 'ликвор' });
    const q21 = app.$('[data-topic="21"]');
    assert.match(q21.querySelector('.note-num').textContent, /^21\.$/);
    await app.go('#/splanch-theory?topic=15');
    await app.waitFor(() => app.$('.cns-view[data-notes="splanch-theory"] [data-topic="15"]'), { message: 'вопрос 15 спланхнологии с нумерованным списком' });
    assert.ok(app.$('.cns-view[data-notes="splanch-theory"] [data-topic="15"] .note-mark--num[data-n="1"]'), 'нумерованный пункт — значок с номером');
    assert.ok(q21.querySelector('.note-lat'), 'латынь в скобках выделена');
    assert.ok(q21.querySelector('.note-term'), 'ведущий термин выделен');
    await app.go('#/cns-theory?topic=68');
  await app.waitFor(() => app.$('[data-topic="68"] .note-table__head'), { message: 'таблица с шапкой в вопросе 68 ЦНС' });
  assert.ok(app.$('[data-topic="68"] .note-table__head'), 'таблица с шапкой в вопросе 68 ЦНС');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }

  const myo = await bootApp({ hash: '#/theory?section=notes', storage: { 'anatomy-colloquium-selected': '2' } });
  try {
    await checkNotes(myo, { name: 'миология', hash: '#/myology?section=questions', item: '[data-question]', search: '[data-myo-question-search]', chapters: 8, total: 66, main: 66, query: 'бедр' });
    assert.ok(myo.$('[data-question="11"] .note-ul .note-li'), 'списки миологии в общем виде');
    assert.deepEqual(myo.errors, []);
  } finally { myo.close(); }
});
