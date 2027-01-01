/* Конспект 3 коллоквиума (спланхнология): js/splanch-theory-data.js
   (scripts/extract_splanch_theory.py) и экран #/splanch-theory (общий с ЦНС,
   js/views-cns-theory.js). 84 вопроса официального списка + «Дополнительно»;
   1–35 распознаны с картинок (одна строка об этом в шапке). Плюс фото «тыков» базы 3
   из «Расписанных практических навыков. Пищеварительная система». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
function load(file) {
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, file), 'utf8'))(window);
  return window;
}
const data = () => load('js/splanch-theory-data.js').SplanchTheoryData;

test('данные конспекта спланхнологии: 84 вопроса по порядку + 5 дополнительных, ответ или ссылка, рисунки на месте', () => {
  const rows = data();
  const main = rows.filter(q => !q.extra), extra = rows.filter(q => q.extra);
  assert.deepEqual(main.map(q => q.id), Array.from({ length: 84 }, (_, i) => i + 1));
  assert.deepEqual(extra.map(q => q.id), ['x1', 'x2', 'x3', 'x4', 'x5']);
  assert.deepEqual(rows.slice(-5), extra, '«Дополнительно» — в конце');
  const ids = new Set(rows.map(q => q.id));
  const used = new Set();
  for (const q of rows) {
    assert.ok(q.title && q.title.length > 8, 'заголовок ' + q.id);
    assert.ok(q.blocks.length > 0 || (q.refs && q.refs.length) || q.id === 55, 'вопрос ' + q.id + ' пуст');
    for (const id of q.refs || []) assert.ok(ids.has(id) && id !== q.id, 'ссылка ' + q.id + ' → ' + id);
    for (const b of q.blocks) {
      assert.ok(['text', 'list', 'heading', 'figure'].includes(b.type), b.type);
      if (b.type === 'figure') {
        assert.match(b.src, /^assets\/anatomy\/splanch-theory\/(digest|resp)-p\d\d-\d+\.webp$/);
        assert.ok(fs.existsSync(path.join(root, b.src)), b.src);
        assert.ok(b.w > 0 && b.h > 0 && b.w <= 900);
        used.add(path.basename(b.src));
      } else {
        assert.ok(b.runs.length && b.runs.every(r => typeof r.text === 'string' && typeof r.bold === 'boolean'), 'текст в вопросе ' + q.id);
      }
    }
  }
  const files = fs.readdirSync(path.join(root, 'assets/anatomy/splanch-theory'));
  assert.deepEqual(files.sort(), [...used].sort(), 'лишних рисунков нет');
  const text = JSON.stringify(rows);
  assert.doesNotMatch(text, /userapi\.com|Стр\. \d+ из \d+/, 'колонтитулы браузера не перенесены');
  assert.doesNotMatch(text, /Файл подготовлен/, 'титульная строка с авторами файла не перенесена');
});

test('замечания к материалам удалены; ссылки на вопросы без отдельного ответа сохранены', () => {
  const rows = data();
  const byId = Object.fromEntries(rows.map(q => [q.id, q]));
  assert.ok(rows.every(q => !q.notices), 'в данных нет редакторских и OCR-пометок');
  assert.deepEqual(byId[7].refs, [5]);
  assert.deepEqual(byId[54].refs, [53]);
  assert.deepEqual(byId[84].refs, [56, 57, 58]);
  assert.deepEqual(byId[83].refs, [82]);
  assert.equal(byId[55].blocks.length, 0);
  assert.match(byId.x4.title, /таза женщины/);
});

test('распознанный текст (1–35): жирный шрифт исходника сохранён, абзац не рвётся рисунком', () => {
  const rows = data().filter(q => q.source === 'digest');
  const runs = rows.flatMap(q => q.blocks.flatMap(b => b.runs || []));
  const bold = runs.filter(r => r.bold && r.text.trim());
  assert.ok(bold.length > 150, 'жирных фрагментов из исходных картинок: ' + bold.length);
  assert.ok(bold.every(r => !/^[.,;]/.test(r.text)), 'знак препинания после жирного слова — обычным шрифтом');
  const q14 = rows.find(q => q.id === 14);
  const sph = q14.blocks.flatMap(b => b.runs || []).filter(r => r.bold).map(r => r.text.trim());
  assert.ok(sph.includes('Нижний сфинктер пищевода'), 'выделенные в исходнике термины — жирным');
  // Q15: фраза «…механическую обработку / [рисунок] / пищи, её проведение в тонкую кишку.» — один абзац, рисунок после
  const q15 = rows.find(q => q.id === 15).blocks;
  const i = q15.findIndex(b => b.runs && /механическую обработку пищи, её проведение в тонкую кишку\./.test(b.runs.map(r => r.text).join('')));
  assert.ok(i >= 0, 'абзац склеен через рисунок');
  assert.equal(q15[i + 1].type, 'figure', 'рисунок стоит после абзаца');
});

test('экран конспекта спланхнологии: карточка, вопрос по ссылке, пометка, «Дополнительно», поиск, ссылка', async () => {
  const app = await bootApp({ hash: '#/theory?section=notes' });
  try {
    assert.ok(app.$('.theory-card[href="#/splanch-theory"]'), 'карточка в «Теории · Конспекты»');
    await app.go('#/splanch-theory?topic=15');
    await app.waitFor(() => app.$('.cns-view[data-notes="splanch-theory"]'), { message: 'конспект спланхнологии' });
    assert.equal(app.$$('[data-oral-note]').length, 89);
    assert.match(app.text('.oral-head'), /3 коллоквиум/);
    assert.match(app.text('#contextPage'), /Теория · 3 коллоквиум/);
    const q15 = app.$('[data-topic="15"]');
    assert.equal(q15.open, true, 'вопрос из адреса раскрыт');
    // Одна строка в шапке вместо пометок у каждого ответа: 1–35 распознаны с картинок.
    assert.match(app.text('.oral-head'), /Вопросы 1–35 распознаны с картинок исходника — возможны опечатки распознавания/);
    assert.equal(app.$$('[data-ocr-notice], .cns-notice').length, 0, 'пометок у ответов нет');
    // Вопрос без ответа и без ссылки не раскрывается пустым.
    assert.match(app.$('[data-topic="55"] [data-unanswered]').textContent, /этот вопрос не разобран/);
    assert.deepEqual(app.$$('[data-unanswered]').map(p => p.closest('[data-topic]').dataset.topic), ['55'],
      'только у 55: у 33, 34, 54, 83, 84 есть ссылки');
    assert.ok(app.$('[data-extra-title]'), 'раздел «Дополнительно»');
    assert.match(app.$('[data-topic="x1"] summary').textContent, /^Селезенка/, 'у дополнительных нет номера');
    assert.ok(!app.$('[data-slides]'), 'слайдов у спланхнологии нет');

    const search = app.$('[data-oral-search]');
    search.value = 'мочеточник';
    search.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    const visible = app.$$('[data-oral-note]').filter(d => !d.hidden).map(d => d.dataset.topic);
    assert.ok(visible.includes('63'), 'поиск находит вопрос 63');
    assert.equal(app.$('[data-extra-title]').hidden, true, 'заголовок «Дополнительно» скрыт при поиске');

    app.$('[data-topic="84"]').open = true;
    app.$('[data-topic="84"] [data-note-topic="57"]').click();
    await app.settle(100);
    assert.equal(app.$('[data-topic="57"]').open, true, 'ссылка раскрывает вопрос 57');
    assert.equal(app.$('[data-topic="57"]').hidden, false, 'поиск сброшен');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('фото «тыков» базы 3: снимки пищеварительной, без титульной страницы, навыки привязаны', () => {
  const window = load('js/anatomy-skills-photos-data.js');
  new Function('window', fs.readFileSync(path.join(root, 'js/anatomy-skills-photos-view.js'), 'utf8'))(window);
  const photos = window.AnatomySkillsPhotos.banks['3'];
  assert.ok(photos.length >= 100, 'снимков ' + photos.length);
  assert.ok(photos.every(p => /^dig-\d{3}$/.test(p.f)));
  assert.ok(!photos.some(p => p.f === 'dig-001'), 'титульная страница с авторами не публикуется');
  const linked = new Set(photos.flatMap(p => p.labels.flatMap(l => l[5] || [])));
  assert.ok(linked.size >= 100, 'навыков с фото ' + linked.size);
  const view = window.MedzoSkillsPhotoView;
  assert.ok(view.has(1, '3'), 'Vestibulum oris (в исходнике «Vestibul oris») — с фото');
  assert.ok(view.has(36, '3'), 'Oesophagus — три снимка частей');
  assert.equal(view.items(36, '3').length, 3);
  assert.ok(view.has(35, '3'));
  assert.equal(view.has(35, '4'), false, 'снимки базы 3 не видны в базе 4 (у навыка 35 ЦНС фото нет)');
});

test('точечные OCR-исправления: желудок, толстая кишка, желчный пузырь и брюшная полость', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const text = id => byId[id].blocks.flatMap(b => b.runs || []).map(r => r.text).join(' ');
  const q15 = text(15);
  assert.match(q15, /3\. Тело, corpus ventriculi, — простирается от свода до привратника/);
  assert.match(q15, /передняя, paries anterior/);
  assert.match(q15, /малая, curvatura ventriculi minor/);
  assert.doesNotMatch(q15, /ас селубка|Стенки редняя|Кривизны a|Wars наса|лод диафрагмой|лупочную область/);
  assert.match(text(19), /отсутствием ворсинок/);
  assert.doesNotMatch(text(19), /BOPCHHOK/);
  assert.match(text(26), /тело, corpus/);
  assert.match(text(26), /ductus pancreaticus/);
  assert.doesNotMatch(text(26), /Teno|рапсгеайси\$|Ha внутренней|открывается На медиальной/);
  assert.match(text(32), /мочеточники/);
  assert.doesNotMatch(text(32), /MOYETOYHUKM/);
});

