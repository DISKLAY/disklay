/* Конспект 4 коллоквиума (ЦНС): js/cns-theory-data.js (scripts/extract_cns_theory.py)
   и экран #/cns-theory (js/views-cns-theory.js). 92 вопроса официального списка,
   отображаются проверенные ответы; редакторские пометки хранятся во внутренних метаданных. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
function data() {
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/cns-theory-data.js'), 'utf8'))(window);
  return window.CnsTheoryData;
}

test('данные конспекта ЦНС: 92 вопроса по порядку, у каждого есть ответ, рисунки на месте', () => {
  const rows = data();
  assert.deepEqual(rows.map(q => q.id), Array.from({ length: 92 }, (_, i) => i + 1));
  const ids = new Set(rows.map(q => q.id));
  for (const q of rows) {
    assert.ok(q.title && q.title.length > 10, 'заголовок ' + q.id);
    assert.ok(q.pages.length && q.pages.every(p => p >= 6 && p <= 69), 'страницы исходника ' + q.id + ' (без рекламной 70-й)');
    assert.ok(q.blocks.length > 0 || (q.refs && q.refs.length), 'вопрос ' + q.id + ' без ответа и без ссылки');
    for (const id of q.refs || []) assert.ok(ids.has(id) && id !== q.id, 'ссылка ' + q.id + ' → ' + id);
    for (const b of q.blocks) {
      assert.ok(['text', 'list', 'heading', 'table', 'figure'].includes(b.type), b.type);
      if (b.type === 'figure') {
        assert.match(b.src, /^assets\/anatomy\/cns-theory\/p\d\d-\d\.webp$/);
        assert.ok(fs.existsSync(path.join(root, b.src)), b.src);
        assert.ok(b.w > 0 && b.h > 0);
      } else if (b.type === 'table') {
        assert.ok(b.rows.length > 0, 'таблица в вопросе ' + q.id);
        const width = b.headers.length || b.rows[0].length;
        for (const row of b.rows) assert.equal(row.length, width, 'ширина строк таблицы в вопросе ' + q.id);
      } else {
        assert.ok(b.runs.length && b.runs.every(r => typeof r.text === 'string' && typeof r.bold === 'boolean'));
      }
    }
  }
  const files = fs.readdirSync(path.join(root, 'assets/anatomy/cns-theory'));
  const used = new Set(rows.flatMap(q => q.blocks.filter(b => b.type === 'figure').map(b => path.basename(b.src))));
  assert.deepEqual(files.sort(), [...used].sort(), 'лишних рисунков нет');
  const text = JSON.stringify(rows);
  assert.doesNotMatch(text, /lechfidor|t\.me\//i, 'реклама канала не перенесена');
});

test('метаталамус: коленчатые тела проводят зрительную и слуховую информацию раздельно', () => {
  const q56 = data().find(q => q.id === 56);
  const text = q56.blocks.map(b => b.runs?.map(r => r.text).join('') || '').join(' ');
  assert.match(text, /латеральное коленчатое тело.*зрительного пути/);
  assert.match(text, /медиальное коленчатое тело.*слухового пути/);
  assert.match(text, /нижнего холмика среднего мозга/);
  assert.match(text, /первичной слуховой коре/);
});

test('периферическая часть обонятельного мозга: луковица, тракт, треугольник и полоски', () => {
  const q63 = data().find(q => q.id === 63);
  const text = q63.blocks.map(b => b.runs?.map(r => r.text).join('') || '').join(' ');
  assert.match(text, /обонятельная луковица/);
  assert.match(text, /обонятельный тракт/);
  assert.match(text, /обонятельного треугольника/);
  assert.match(text, /латеральную и медиальную/);
  assert.match(text, /переднее продырявленное вещество/);
});

test('внешнее строение продолговатого мозга: поверхности, борозды и выход корешков', () => {
  const q31 = data().find(q => q.id === 31);
  const text = q31.blocks.map(b => b.runs?.map(r => r.text).join('') || '').join(' ');
  assert.match(text, /предоливная борозда.*корешки подъязычного нерва/);
  assert.match(text, /позадиоливная борозда.*корешки IX, X и краниальной части XI/);
  assert.match(text, /нижнюю часть дна IV желудочка/);
  assert.match(text, /перекрёст пирамид/);
});

test('нижний рог бокового желудочка: гиппокамп образует медиальную часть дна, а не медиальную стенку', () => {
  const q91 = data().find(q => q.id === 91);
  const text = q91.blocks.map(b => b.runs?.map(r => r.text).join('') || '').join(' ');
  assert.match(text, /дно образуют латерально collateral eminence .*медиально гиппокамп/);
  assert.match(text, /fimbria hippocampi/);
  assert.match(text, /сосудистое сплетение, входящее через сосудистую щель/);
  assert.doesNotMatch(text, /гиппокамп образует значительную часть медиального отдела дна .*и медиальной стенки/);
});

test('редакторские заметки остаются в генераторе, но не попадают в клиентские данные; вопросы 51 и 76 получили ответы', () => {
  const rows = data();
  const byId = Object.fromEntries(rows.map(q => [q.id, q]));
  const generated = JSON.stringify(rows);
  assert.doesNotMatch(generated, /editorial_notes|DeepSeek/, 'внутренние заметки не входят в клиентский payload');
  const source = fs.readFileSync(path.join(root, 'scripts/extract_cns_theory.py'), 'utf8');
  const noticeStart = source.indexOf('NOTICES = {');
  const noticeEnd = source.indexOf('\n}', noticeStart);
  assert.ok(noticeStart >= 0 && noticeEnd > noticeStart, 'редакторская история хранится в генераторе');
  const noticeBlock = source.slice(noticeStart, noticeEnd);
  const noticeIds = [...noticeBlock.matchAll(/^\s*(\d+):/gm)].map(m => Number(m[1]));
  assert.ok(noticeIds.includes(19) && noticeIds.includes(33) && noticeIds.includes(84));
  assert.ok(noticeIds.length >= 50, 'заметки сохранены для редакторского аудита');
  assert.match(JSON.stringify(byId[33].blocks), /Промежуточный мозг/);
  assert.doesNotMatch(JSON.stringify(byId[33].blocks), /Сверху: Продолговатый мозг/, 'ошибочная формулировка не показывается');
  assert.ok(byId[51].blocks.length > 0);
  assert.ok(byId[76].blocks.length > 0);
  assert.equal(byId[51].refs, undefined);
  assert.equal(byId[76].refs, undefined);
});

test('экран конспекта ЦНС: раскрытие ответа, скрытые пометки, поиск и слайды', async () => {
  const app = await bootApp({ hash: '#/theory?section=notes' });
  try {
    assert.ok(app.$('.theory-card[href="#/cns-theory"]'), 'карточка в «Теории · Конспекты»');
    await app.go('#/cns-theory?topic=33');
    await app.waitFor(() => app.$('.cns-view'), { message: 'конспект ЦНС' });
    assert.equal(app.$$('[data-oral-note]').length, 92);
    const q33 = app.$('[data-topic="33"]');
    assert.equal(q33.open, true, 'вопрос из адреса раскрыт');
    assert.equal(q33.querySelector('.cns-notice'), null, 'редакторские предупреждения не показываются студенту');
    assert.match(q33.textContent, /Промежуточный мозг/);
    assert.match(app.text('#contextPage'), /Теория · 4 коллоквиум/);

    const search = app.$('[data-oral-search]');
    search.value = 'пластинки рекседа';
    search.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    const visible = app.$$('[data-oral-note]').filter(d => !d.hidden).map(d => d.dataset.topic);
    assert.ok(visible.includes('24'), 'поиск находит вопрос 24');
    assert.ok(visible.length < 92);

    search.value = '';
    search.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    app.$('[data-topic="51"]').open = true;
    assert.match(app.$('[data-topic="51"]').textContent, /Мозжечок соединён со стволом/);
    app.$('[data-topic="34"]').open = true;
    assert.equal(app.$('[data-topic="34"]').open, true, 'вопрос 34 раскрывается самостоятельно');
    assert.equal(app.$('[data-topic="34"]').hidden, false, 'поиск сброшен');
    app.$('[data-topic="44"]').open = true;
    assert.ok(app.$('[data-topic="44"] .cns-figure img[loading="lazy"]'), 'схемы грузятся лениво');
    const slides = app.$('[data-topic="77"] [data-slides]');
    assert.ok(slides, 'под ответом — «Из презентации»');
    assert.equal(slides.open, false, 'слайды свёрнуты');
    assert.match(slides.querySelector('summary').textContent, /Из презентации · \d+ слайд/);
    assert.ok(slides.querySelector('.cns-slide__src').textContent.includes('слайд'));
    assert.ok(!app.$('[data-extra-title]'), 'в ЦНС нет «Дополнительно»');
    await app.go('#/cns-theory?topic=22');
    await app.waitFor(() => app.$('[data-topic="22"]'), { message: 'вопрос 22' });
    assert.equal(app.$('[data-topic="22"]').querySelector('img[src*="spinal-053"]'), null, 'ошибочный слайд не отображается');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Из презентации»: слайды лекций привязаны к вопросам ЦНС, рисунки на месте, лишних нет', () => {
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/cns-slides-data.js'), 'utf8'))(window);
  const { decks, slides } = window.CnsSlidesData;
  assert.deepEqual(Object.keys(decks).sort(), ['dien', 'paths', 'spinal', 'tel']);
  assert.ok(slides.length > 300, 'слайдов ' + slides.length);
  const used = new Set();
  const topics = new Set();
  for (const s of slides) {
    assert.ok(decks[s.deck] && s.n > 0, s.deck + ' ' + s.n);
    assert.ok(s.topics.length > 0 && s.topics.every(t => Number.isInteger(t) && t >= 1 && t <= 92), 'вопросы слайда ' + s.deck + ' ' + s.n);
    s.topics.forEach(t => topics.add(t));
    assert.ok(s.blocks.length > 0);
    for (const b of s.blocks) {
      assert.ok(['text', 'list', 'heading', 'figure'].includes(b.type), b.type);
      if (b.type === 'figure') {
        assert.match(b.src, /^assets\/anatomy\/cns-slides\/(dien|tel|paths|spinal)-\d{3}-\d+\.webp$/);
        assert.ok(fs.existsSync(path.join(root, b.src)), b.src);
        used.add(path.basename(b.src));
      } else {
        assert.ok(b.runs.every(r => typeof r.text === 'string'));
        assert.doesNotMatch(b.runs.map(r => r.text).join(''), /^\s*[•▪●➢]\s*[•▪●➢]/, 'маркер списка не задвоен');
      }
    }
  }
  assert.ok(topics.size > 70, 'слайды есть у большинства вопросов: ' + topics.size);
  const sensitivityOverview = slides.find(s => s.deck === 'paths' && s.n === 43);
  assert.ok(sensitivityOverview.topics.includes(11), 'слайд 43 привязан к вопросу 11 о видах чувствительной иннервации');
  const files = fs.readdirSync(path.join(root, 'assets/anatomy/cns-slides'));
  assert.deepEqual(files.sort(), [...used].sort(), 'лишних рисунков нет');
});

test('ошибочный слайд о вторичных мозговых пузырях исключён, верный ответ остаётся в конспекте', () => {
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/cns-slides-data.js'), 'utf8'))(window);
  assert.ok(!window.CnsSlidesData.slides.some(s => s.deck === 'dien' && s.n === 4));
  const q18 = data().find(q => q.id === 18);
  const text = q18.blocks.map(b => b.runs?.map(r => r.text).join('') || '').join(' ');
  assert.match(text, /metencephalon \\(задний мозг: мост и мозжечок\\)/);
  assert.match(text, /myelencephalon \\(продолговатый мозг\\)/);
  assert.match(text, /анэнцефалии/);
  assert.match(text, /spina bifida/);
  assert.match(text, /голопрозэнцефалию/);
  assert.match(text, /мальформации Денди—Уокера/);
});



test('внутренняя капсула: зрительная лучистость не ограничена ретролентикулярной частью', () => {
  const q75 = data().find(q => q.id === 75);
  const text = q75.blocks.map(b => b.runs?.map(r => r.text).join('') || '').join(' ');
  assert.match(text, /основную часть зрительной лучистости/);
  assert.match(text, /передняя височная петля Мейера.*сублентикулярную область/);
});

test('редакторские пометки по топографии и содержанию вопросов 30, 39–41, 47, 49, 57, 59', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  for (const id of [30, 39, 40, 41, 47, 49, 57, 59]) {
    assert.ok(byId[id].editorial_notes?.length, 'пометка вопроса ' + id);
  }
  assert.match(byId[30].editorial_notes[0].text, /собственные ядра моста/);
  assert.match(byId[39].editorial_notes[0].text, /первичных чувствительных псевдоуниполярных нейронов/);
  assert.match(byId[40].editorial_notes[0].text, /лицевой холмик/);
  assert.match(byId[41].editorial_notes[0].text, /ресничный узел/);
  assert.match(byId[47].editorial_notes[0].text, /не совпадает полностью/);
  assert.match(byId[49].editorial_notes[0].text, /ядро шатра/);
  assert.match(byId[57].editorial_notes[0].text, /zona incerta/);
  assert.match(byId[59].editorial_notes[0].text, /портальную систему/);
});

test('расхождения между ответами ЦНС и лекционными слайдами: вопросы 20 и 86', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  assert.match(byId[20].editorial_notes[0].text, /всего 31 сегмент/);
  assert.match(byId[20].editorial_notes[0].text, /копчиковый 1/);
  assert.match(byId[86].editorial_notes[0].text, /диапазон 80–90%/);
  assert.match(byId[86].editorial_notes[0].text, /слайде 70.*90%/);
});


test('дополнительные редакторские пометки по нейроглии, сегментарной анатомии и стволу', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  for (const id of [2, 3, 7, 21, 22, 27, 28, 42, 45]) {
    assert.ok(byId[id].editorial_notes?.length, 'пометка вопроса ' + id);
  }
  assert.match(byId[2].editorial_notes[0].text, /желточного мешка/);
  assert.match(byId[3].editorial_notes[0].text, /в задних корешках/);
  assert.match(byId[7].editorial_notes[0].text, /комплекс подкорковых ядер/);
  assert.match(byId[21].editorial_notes[0].text, /T1–L2/);
  assert.match(byId[22].editorial_notes[0].text, /спинальных пограничных клеток/);
  assert.match(byId[27].editorial_notes[0].text, /субарахноидальном пространстве/);
  assert.match(byId[28].editorial_notes[0].text, /кармана Ратке/);
  assert.match(byId[42].editorial_notes[0].text, /чрезмерно категорична/);
  assert.match(byId[45].editorial_notes[0].text, /руброоливарные связи/);
});

test('дополнительные редакторские пометки по коре и проводящим путям', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  for (const id of [69, 71, 74, 75, 79, 80, 81, 82, 83, 88, 90, 91, 92]) {
    assert.ok(byId[id].editorial_notes?.length, 'пометка вопроса ' + id);
  }
  assert.match(byId[69].editorial_notes[0].text, /парацентральная долька/);
  assert.match(byId[71].editorial_notes[0].text, /островке/);
  assert.match(byId[74].editorial_notes[0].text, /зона Экнера/);
  assert.match(byId[75].editorial_notes[0].text, /ретролентикулярную часть/);
  for (const id of [79, 80, 82]) assert.match(byId[id].editorial_notes[0].text, /три нейрона/);
  assert.match(byId[81].editorial_notes[0].text, /не следует обозначать мозжечковую кору как третий нейрон/);
  assert.match(byId[83].editorial_notes[0].text, /перекрещивания слуховых волокон происходят в мосту/);
  assert.match(byId[88].editorial_notes[0].text, /переднем \(вентральном\) канатике/);
  assert.match(byId[90].editorial_notes[0].text, /субдуральном пространстве/);
  assert.match(byId[91].editorial_notes[0].text, /часть дна/);
  assert.match(byId[92].editorial_notes[0].text, /активного транспорта/);
});

test('ранее пустые письменные ответы теперь полные, а происхождение сохранено внутри', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  assert.match(byId[51].editorial_notes[0].text, /самостоятельного ответа не было/);
  assert.match(byId[51].editorial_notes[0].text, /Q34/);
  assert.match(byId[76].editorial_notes[0].text, /самостоятельного ответа не было/);
  assert.match(byId[76].editorial_notes[0].text, /слайду 74/);
  assert.match(byId[76].editorial_notes[0].text, /вопросами 77 и 78/);
});

test('новые материалы по стволу, таламусу и базальным ядрам имеют редакторские предостережения', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  for (const id of [28, 34, 53, 55, 66, 67]) {
    assert.ok(byId[id].editorial_notes?.length, 'пометка вопроса ' + id);
  }
  assert.match(byId[28].editorial_notes.map(n => n.text).join(' '), /12 пар/);
  assert.match(byId[34].editorial_notes[0].text, /не исчерпывает состав ножек/);
  assert.match(byId[53].editorial_notes[0].text, /VPL\/VPM/);
  assert.match(byId[55].editorial_notes[0].text, /чрезмерное упрощение/);
  assert.match(byId[66].editorial_notes[0].text, /основной вход базальных ганглиев/);
  assert.match(byId[67].editorial_notes[0].text, /прямого\/непрямого путей/);
});

test('additional lecture slides flag thalamic, limbic and cortical-association inaccuracies', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  assert.match(byId[53].editorial_notes.map(n => n.text).join(' '), /вкусовая и вестибулярная информация/);
  assert.match(byId[65].editorial_notes.map(n => n.text).join(' '), /ретикулярная формация ствола ошибочно включена/);
  assert.match(byId[73].editorial_notes.map(n => n.text).join(' '), /корковую афферентацию/);
});

test('additional spinal-cord slide does not reverse posterior-horn nucleus functions', () => {
  const q22 = data().find(q => q.id === 22);
  assert.match(q22.editorial_notes.map(n => n.text).join(' '), /substantia gelatinosa и nucleus proprius/);
});


test('дополнительные уточнения по мозжечку, таламусу, корковым центрам и проводящим путям', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  assert.match(byId[47].editorial_notes.map(n => n.text).join(' '), /archicerebellum соответствует преимущественно клочково-узелковой доле/);
  assert.match(byId[53].editorial_notes.map(n => n.text).join(' '), /латеральное коленчатое тело/);
  assert.match(byId[57].editorial_notes.map(n => n.text).join(' '), /ошибочно помещено в заднюю область гипоталамуса/);
  assert.match(byId[59].editorial_notes.map(n => n.text).join(' '), /круга Пейпца/);
  assert.match(byId[65].editorial_notes.map(n => n.text).join(' '), /сосцевидных тел в круге Пейпца/);
  assert.match(byId[71].editorial_notes.map(n => n.text).join(' '), /пириформной корой/);
  assert.match(byId[72].editorial_notes.map(n => n.text).join(' '), /полю 4/);
  assert.match(byId[73].editorial_notes.map(n => n.text).join(' '), /теменно-островковая вестибулярная кора/);
  assert.match(byId[74].editorial_notes.map(n => n.text).join(' '), /только по ведущей руке/);
  assert.match(byId[80].editorial_notes.map(n => n.text).join(' '), /Не приписывать переднему спиноталамическому пути стереогнозию/);
  assert.match(byId[84].editorial_notes.map(n => n.text).join(' '), /не следует представлять как простой тракт/);
  assert.match(byId[88].editorial_notes.map(n => n.text).join(' '), /преимущественно в верхнем холмике/);
  assert.match(byId[88].editorial_notes.map(n => n.text).join(' '), /существование как отдельного нисходящего пути остаётся спорным/);
});


test('исправления по первичным чувствительным нейронам, рефлекторной дуге и рецепторам', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  assert.match(byId[3].editorial_notes.map(n => n.text).join(' '), /ветвями одного аксона/);
  assert.match(byId[4].editorial_notes.map(n => n.text).join(' '), /моносинаптический рефлекс растяжения/);
  assert.match(byId[4].editorial_notes.map(n => n.text).join(' '), /электрические синапсы.*в обе стороны/);
  assert.match(byId[11].editorial_notes.map(n => n.text).join(' '), /тельца Пачини.*глубокого давления/);
  assert.match(byId[11].editorial_notes.map(n => n.text).join(' '), /каротидном синусе и дуге аорты/);
});


test('уточнения по эмбриональным мозговым пузырям и резорбции ликвора', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  assert.match(byId[18].editorial_notes.map(n => n.text).join(' '), /metencephalon и myelencephalon/);
  assert.match(byId[90].editorial_notes.map(n => n.text).join(' '), /непосредственно в венозные синусы/);
});


test('Q81 включает клино-мозжечковый путь для верхней конечности', () => {
  const q81 = data().find(q => q.id === 81);
  assert.match(q81.editorial_notes.map(n => n.text).join(' '), /клино-мозжечковый путь/);
  assert.match(q81.editorial_notes.map(n => n.text).join(' '), /добавочном клиновидном ядре/);
});


test('уточнения топографии ядер черепных нервов продолговатого мозга и моста', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  assert.match(byId[36].editorial_notes.map(n => n.text).join(' '), /Спинномозговое ядро добавочного нерва расположено в верхних шейных сегментах/);
  assert.match(byId[36].editorial_notes.map(n => n.text).join(' '), /Двойное ядро.*не проецируется на треугольник блуждающего нерва/);
  assert.match(byId[37].editorial_notes.map(n => n.text).join(' '), /вестибулярные и улитковые ядра.*отдельные комплексы/);
});


test('спинальная петля остаётся отдельной от медиальной петли', () => {
  const q83 = data().find(q => q.id === 83);
  assert.match(q83.editorial_notes.map(n => n.text).join(' '), /как отдельный пучок рядом с медиальной петлёй/);
});


test('чёрная субстанция отделяет покрышку от основания ножки мозга', () => {
  const q45 = data().find(q => q.id === 45);
  assert.match(q45.editorial_notes.map(n => n.text).join(' '), /ошибочно включена в основание ножек мозга/);
});


test('Q88 различает латеральный и медиальный вестибулоспинальные пути', () => {
  const q88 = data().find(q => q.id === 88);
  assert.match(q88.editorial_notes.map(n => n.text).join(' '), /Разделять латеральный и медиальный вестибулоспинальные пути/);
  assert.match(q88.editorial_notes.map(n => n.text).join(' '), /двусторонне в составе медиального продольного пучка/);
});


test('латерализация праксиса не определяется строго ведущей рукой', () => {
  const q72 = data().find(q => q.id === 72);
  assert.match(q72.editorial_notes.map(n => n.text).join(' '), /распределённой фронтопариетальной сетью доминантного полушария/);
});


test('Q86 не сводит происхождение кортикоспинального пути к клеткам Беца', () => {
  const q86 = data().find(q => q.id === 86);
  assert.match(q86.editorial_notes.map(n => n.text).join(' '), /клетки Беца составляют лишь небольшую часть/);
  assert.match(q86.editorial_notes.map(n => n.text).join(' '), /спинальные интернейроны/);
});

test('проверенные ответы заменяют ошибочные формулировки по базовой нейроанатомии', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(2), /желточного мешка/);
  assert.doesNotMatch(plain(2), /из моноцитов крови/);
  assert.match(plain(3), /сером веществе ЦНС/);
  assert.doesNotMatch(plain(3), /В задних корешках спинного мозга/);
  assert.match(plain(7), /комплекс подкорковых ядер/);
  assert.doesNotMatch(plain(7), /миндалину/);
  assert.match(plain(20), /31 сегмент/);
  assert.doesNotMatch(plain(20), /31-33 сегмента|1-3 пары/);
  assert.match(plain(21), /T1–L2/);
  assert.match(plain(27), /эпидуральное пространство.*жировую клетчатку/s);
  assert.doesNotMatch(plain(27), /Небольшое количество спинномозговой жидкости/);
  assert.match(plain(34), /мосто-мозжечковые волокна/);
});

test('проверенные ответы по ядрам ствола и гипоталамусу не сохраняют опасные топографические ошибки', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(36), /верхних шейных сегментах спинного мозга/);
  assert.doesNotMatch(plain(36), /trigonum n\. hypoglossi.*нижнее слюноотделительное/s);
  assert.match(plain(37), /Ядро отводящего нерва \(VI\).*лицевой холмик/);
  assert.match(plain(39), /псевдоуниполярных нейронов/);
  assert.doesNotMatch(plain(39), /вставочные нейроны.*среднемозговое ядро/s);
  assert.match(plain(40), /не проецируется на треугольник блуждающего нерва/);
  assert.match(plain(41), /крылонёбному узлу/);
  assert.doesNotMatch(plain(42), /мгновенную смерть/);
  assert.match(plain(45), /красного ядра к нижнему оливному комплексу/);
  assert.match(plain(47), /клочково-узелковой доле/);
  assert.match(plain(49), /промежуточной зоны/);
  assert.doesNotMatch(plain(55), /тормозит развитие половых желез в детстве/);
  assert.match(plain(57), /zona incerta/);
  assert.match(plain(59), /портальную систему гипофиза/);
});

test('проверенные ответы по коре и внутренней капсуле заменяют ошибочные локализации', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(65), /Ретикулярная формация ствола взаимодействует/);
  assert.doesNotMatch(plain(65), /Периферический отдел обонятельного мозга включает ретикулярную формацию/i);
  assert.match(plain(66), /субталамическое ядро/);
  assert.doesNotMatch(plain(66), /ингибитор|активатор/);
  assert.match(plain(67), /Прямой путь.*Непрямой путь/s);
  assert.match(plain(69), /нижней конечности находится преимущественно медиально/);
  assert.doesNotMatch(plain(69), /проксимальнее - в ноге/);
  assert.match(plain(71), /пириформную кору/);
  assert.match(plain(71), /передней островковой коре/);
  assert.match(plain(72), /поле 4/);
  assert.match(plain(73), /корковую афферентацию/);
  assert.match(plain(74), /зона Экнера.*средней лобной извилины/);
  assert.match(plain(75), /Ретролентикулярная часть/);
  assert.match(plain(75), /Сублентикулярная часть/);
  assert.match(plain(83), /остаётся отдельной системой волокон/);
  assert.match(plain(84), /вестибулярные ядра/);
});

test('ошибочные изображения лекций не попадают в клиентские данные', () => {
  const slideSource = fs.readFileSync(path.join(root, 'scripts/extract_cns_slides.py'), 'utf8');
  const section = slideSource.match(/HIDDEN_SLIDES = \{([\s\S]*?)\n\}/)?.[1] || '';
  const hiddenIds = [...section.matchAll(/^\s+\("([^"]+)", (\d+)\):/gm)].map(m => [m[1], Number(m[2])]);
  assert.equal(hiddenIds.length, 38);
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/cns-slides-data.js'), 'utf8'))(window);
  for (const [deck, n] of hiddenIds) {
    assert.ok(!window.CnsSlidesData.slides.some(s => s.deck === deck && s.n === n), deck + '-' + n + ' не должен попадать в данные приложения');
  }
  const imageDir = path.join(root, 'assets/anatomy/cns-slides');
  const imageFiles = fs.readdirSync(imageDir).filter(name => name.endsWith('.webp')).sort();
  const usedImages = [...new Set(window.CnsSlidesData.slides.flatMap(s => s.blocks.filter(b => b.type === 'figure').map(b => path.basename(b.src))))].sort();
  assert.deepEqual(imageFiles, usedImages, 'в клиентском каталоге не должно оставаться неиспользуемых изображений слайдов');
});

test('проверенные ответы по общим принципам ЦНС и классификации путей не используют универсальные упрощения', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(1), /зрительный нерв.*производными ЦНС/);
  assert.match(plain(5), /вялый парез/);
  assert.doesNotMatch(plain(6), /нет отчетливых симптомов/);
  assert.match(plain(8), /внутриутробном периоде/);
  assert.match(plain(9), /несколько функционально разных ядер/);
  assert.match(plain(10), /среднемозговом ядре тройничного нерва/);
  assert.match(plain(13), /центральный парез/);
  assert.match(plain(14), /Ассоциативные волокна/);
  assert.match(plain(15), /не является универсальным правилом/);
  assert.match(plain(16), /Универсального правила/);
  assert.match(plain(17), /сенсорные плакоды/);
  assert.match(plain(23), /C5–T1/);
  assert.match(plain(25), /существование и значение остаются спорными/);
  assert.match(plain(43), /распределённой сети/);
  assert.match(plain(52), /Субталамус и гипоталамус — разные части/);
  assert.match(plain(54), /fasciculus retroflexus/);
  assert.match(plain(62), /частично перекрываются/);
  assert.match(plain(64), /передней островковой коре/);
  assert.match(plain(85), /историческое деление/);
  assert.match(plain(87), /современная нейроанатомия/);
  assert.match(plain(89), /не является двухнейронной цепью/);
});

test('проверенные ответы закрывают топографию спинного мозга и пустые вопросы', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(19), /мозговым конусом на уровне тел L1–L2/);
  assert.match(plain(19), /продолжение мягкой оболочки/);
  assert.match(plain(38), /тела первичных чувствительных псевдоуниполярных нейронов/);
  assert.doesNotMatch(plain(38), /Вставочные нейроны \(или псевдоуниполярные\)/);
  assert.match(plain(51), /средние мозжечковые ножки/i);
  assert.match(plain(76), /Комиссуральные волокна соединяют структуры двух полушарий/);
});

test('восходящие и ассоциативные пути описаны без ошибочных схем слайдов', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(77), /короткие дугообразные/i);
  assert.match(plain(77), /мозолистое тело/);
  assert.match(plain(78), /заднему и переднему спинно-мозжечковым путям/);
  assert.match(plain(78), /обонятельная — к первичной обонятельной коре/);
  assert.doesNotMatch(plain(78), /передний спиноталамический путь.*стереогноз/);
});

test('проверенные ответы уточняют ствол мозга, желудочки и базальные ядра', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(24), /Пластинка X окружает центральный канал/);
  assert.match(plain(24), /substantia gelatinosa/);
  assert.match(plain(29), /ретикулярная формация/);
  assert.doesNotMatch(plain(29), /Вся серая масса ствола представлена ядрами/);
  assert.match(plain(32), /понтомезэнцефалической борозде/);
  assert.match(plain(35), /срединную апертуру.*Мажанди/s);
  assert.match(plain(35), /активного транспорта ионов и воды/);
  assert.match(plain(60), /гемато-ликворный барьер/);
  assert.match(plain(61), /выборе, запуске и подавлении двигательных программ/);
});

test('проверенные ответы по двигательным ядрам, сегментарному аппарату и гипоталамусу', () => {
  const byId = Object.fromEntries(data().map(q => [q.id, q]));
  const plain = id => JSON.stringify(byId[id].blocks);
  assert.match(plain(12), /Нижний мотонейрон — конечный общий путь/);
  assert.match(plain(12), /фасцикуляции/);
  assert.match(plain(26), /нисходящие системы постоянно изменяют возбудимость/);
  assert.match(plain(58), /супрахиазматическое/);
  assert.match(plain(58), /нейроэндокринной и вегетативной регуляции гомеостаза/);
});
