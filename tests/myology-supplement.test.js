/* Дополнения к теории миологии из лекций: закрывают пробелы конспекта,
   не содержат иннервации и кровоснабжения, рисунки лёгкие и на месте. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const load = file => { const ctx = vm.createContext({ window: {} }); vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx); return ctx.window; };
const supplement = load('js/myology-supplement.js').MedzoMyologySupplement;
const questions = load('js/myology-data.js').MedzoMyologyData.questions;
const byId = new Map(questions.map(q => [q.id, q]));
const ids = Object.keys(supplement.questions).map(Number);

test('дополнены пробелы по голове, шее, туловищу, диафрагме и конечностям', () => {
  const expected = [11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42];
  assert.deepEqual(ids.slice().sort((a, b) => a - b), expected);
  for (const id of ids) {
    assert.ok(byId.has(id), `нет вопроса № ${id}`);
    assert.notEqual(byId.get(id).sourceStatus, 'text', `вопрос № ${id} и так полный`);
    const text = supplement.questions[id].map(b => b.text || (b.items || []).join(' ')).join(' ');
    assert.ok(text.length > 300, `вопрос № ${id}: слишком мало материала`);
  }
});

test('в дополнениях нет иннервации и кровоснабжения', () => {
  const raw = JSON.stringify(supplement.questions);
  for (const banned of [/иннерв/i, /кровоснаб/i, /пара ЧН/i, /\bЧН\b/, /СМН/, /\bнерв/i, /артери/i]) {
    assert.ok(!banned.test(raw), `лишнее: ${banned}`);
  }
});

test('блоки известных типов, рисунки существуют и не тяжёлые', () => {
  const types = new Set(['sub', 'text', 'list', 'figure']);
  for (const id of ids) {
    for (const block of supplement.questions[id]) {
      assert.ok(types.has(block.type), `неизвестный тип ${block.type} в № ${id}`);
      if (block.type === 'list') assert.ok(block.items.length > 0);
      if (block.type === 'figure') {
        const size = fs.statSync(path.join(root, block.file)).size;
        assert.ok(size > 0 && size < 120 * 1024, `${block.file}: ${size} байт`);
        assert.ok(block.alt.length > 20 && block.width > 0 && block.height > 0);
      }
    }
  }
  assert.ok(!/\.pdf/i.test(JSON.stringify(supplement)), 'ссылок на PDF лекций быть не должно');
});

test('представление показывает дополнение под вопросом', () => {
  const view = fs.readFileSync(path.join(root, 'js/views-myology.js'), 'utf8');
  assert.match(view, /MedzoMyologySupplement/);
  assert.match(view, /myo-supplement/);
  const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  assert.match(app, /js\/myology-supplement\.js\?v=/);
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(sw, /js\/myology-supplement\.js\?v=/);
});
