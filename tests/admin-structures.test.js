/* Модель редактора структур: разбор вариантов, проверка, черновики, перенос меток. */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/admin-structures.js');

const plain = (v) => JSON.parse(JSON.stringify(v));

test('parseAliases: строки, запятые и «;», без пустых и повторов (без учёта регистра)', () => {
  assert.deepEqual(S.parseAliases('медулла\n  мозговое   вещество , Медулла;;\n\n'), ['медулла', 'мозговое вещество']);
  assert.deepEqual(S.parseAliases(''), []);
});

test('groupKey: у группы на общем снимке ключ — её id', () => {
  assert.equal(S.groupKey({ id: 'bloodfield004', slideId: 'h01' }), 'bloodfield004');
  assert.equal(S.groupKey({ slideId: 'p117' }), 'p117');
});

test('listGroups: без дублей, с названием препарата и снимком', () => {
  const H = { byId: { h01: { name: 'Мазок крови', image: 'a.webp' }, p1: { name: 'Тимус', image: 'b.webp' } }, structureSlides: [
    { slideId: 'p1', points: [] }, { id: 'f1', slideId: 'h01', image: 'f1.webp', points: [] }, { id: 'f2', slideId: 'h01', points: [] }, { slideId: 'p1', points: [] },
  ] };
  const groups = S.listGroups(H);
  assert.deepEqual(groups.map((g) => [g.key, g.name, g.image, g.sub]), [['p1', 'Тимус', 'b.webp', ''], ['f1', 'Мазок крови', 'f1.webp', 'f1'], ['f2', 'Мазок крови', 'a.webp', 'f2']]);
});

test('validate: пустое название, повтор ID, метка вне снимка, лимиты сервера', () => {
  const pts = [
    { id: 'a', name: 'А', aliases: [], x: 10, y: 10 },
    { id: 'a', name: ' ', aliases: [], x: 10, y: 120 },
  ];
  const errors = S.validate(pts).map((e) => [e.index, e.field]);
  assert.deepEqual(errors, [[1, 'name'], [1, 'id'], [1, 'position']]);
  const many = Array.from({ length: S.LIMITS.points + 1 }, (_, i) => ({ id: 'p' + i, name: 'n', aliases: [], x: 1, y: 1 }));
  assert.equal(S.validate(many)[0].field, 'points');
  assert.equal(S.validate([{ id: 'x', name: 'n', aliases: ['a'.repeat(S.LIMITS.alias + 1)], x: 1, y: 1 }])[0].field, 'aliases');
});

test('toPayload: обрезка пробелов, пустые варианты → название, координаты в пределах', () => {
  const out = S.toPayload([{ id: ' a ', name: ' Капсула ', aliases: [], x: 101, y: -3, extent: [[1, 2], [3, 4]] }]);
  assert.deepEqual(plain(out), [{ id: 'a', name: 'Капсула', aliases: ['Капсула'], x: 100, y: 0, extent: [[1, 2], [3, 4]] }]);
});

test('movePoint: отрезок переносится вместе с меткой и не выходит за снимок', () => {
  const p = { id: 'a', name: 'n', aliases: [], x: 50, y: 50, extent: [[50, 40], [50, 60]] };
  S.movePoint(p, 60, 45);
  assert.deepEqual(plain(p.extent), [[60, 35], [60, 55]]);
  S.movePoint(p, 99, 45);
  assert.equal(p.x, 99);
  assert.deepEqual(plain(p.extent), [[99, 35], [99, 55]]);
});

test('uniqueId и samePoints', () => {
  assert.equal(S.uniqueId([{ id: 'new2' }], 'new'), 'new3');
  assert.equal(S.samePoints([{ id: 'a', name: 'n', aliases: [], x: 1, y: 2 }], [{ id: 'a', name: 'n', aliases: [], x: 1, y: 2, extra: true }]), true);
  assert.equal(S.samePoints([{ id: 'a', name: 'n', aliases: [], x: 1, y: 2 }], [{ id: 'a', name: 'n2', aliases: [], x: 1, y: 2 }]), false);
});

test('createDrafts: запись, чтение, удаление; пустое хранилище очищается; сбой записи не роняет', () => {
  const map = new Map();
  const storage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  const d = S.createDrafts(storage);
  assert.equal(d.set('p1', [{ id: 'a', name: 'n', aliases: [], x: 1, y: 1 }], []), true);
  assert.equal(S.createDrafts(storage).get('p1').points[0].id, 'a');
  d.remove('p1');
  assert.equal(map.has(S.DRAFT_KEY), false);
  const broken = S.createDrafts({ getItem: () => '{bad', setItem() { throw new Error('quota'); }, removeItem() {} });
  assert.equal(broken.set('p1', [], []), false);
  assert.deepEqual(broken.keys(), ['p1'], 'в памяти правка остаётся');
});
