/* Материалы строго по выбранной базе (AT.baseMaterials в js/app.js):
     1 коллоквиум → конспект, навыки, карточки и билеты 1-го коллоквиума;
     2 коллоквиум → конспект и навыки 2-го — без билетов 1-го;
     зачёт «Остеология и миология» → всё для 1 и 2;
     остальные базы → только тесты.
   «Теория», навыки и лента тренировки читают только этот источник; чужие
   материалы не открываются даже по прямой ссылке. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const app = read('js/app.js');

// MATERIALS и baseMaterials() вырезаются из app.js и исполняются как есть.
function baseMaterialsFor(colloquium) {
  const start = app.indexOf('  const MATERIALS = {');
  const end = app.indexOf('  AT.baseMaterials = baseMaterials;');
  assert.ok(start > -1 && end > start, 'MATERIALS и baseMaterials на месте');
  const AT = { colloquium };
  vm.runInNewContext(app.slice(start, end) + '\nAT.baseMaterials = baseMaterials;', { AT });
  // Массивы из другого vm-контекста: сравниваем как данные.
  return JSON.parse(JSON.stringify(AT.baseMaterials()));
}

function fakeAT(materials, extra) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return Object.assign({
    utils: { esc },
    views: {},
    baseMaterials: () => materials,
    ui: { emptyState: (icon, title, text, actions) => '<div class="empty"><h3>' + title + '</h3><p>' + text + '</p>' + (actions || '') + '</div>', icon: () => '' },
  }, extra || {});
}

test('база определяет материалы: 1 → остеология, 2 → миология, зачёт → оба, остальные — ничего', () => {
  const one = baseMaterialsFor({ id: '1', examAvailable: true });
  assert.deepEqual([one.notes, one.skills, one.cards, one.tickets, one.exam, one.theory], [['1'], ['1'], true, true, true, true]);
  const two = baseMaterialsFor({ id: '2', examAvailable: true });
  assert.deepEqual([two.notes, two.skills, two.cards, two.tickets], [['2'], ['2'], false, false]);
  const credit = baseMaterialsFor({ id: 'credit-1', kind: 'credit', examAvailable: false });
  assert.deepEqual([credit.notes, credit.skills, credit.cards, credit.tickets, credit.exam], [['1', '2'], ['1', '2'], true, true, false]);
  const other = baseMaterialsFor({ id: '7', examAvailable: false });
  assert.deepEqual([other.notes, other.skills, other.cards, other.tickets, other.theory], [[], [], false, false, false]);
});

test('навыки базы «2 коллоквиум» — только миология: ни ?colloquium=1, ни память части не открывают 1-й', () => {
  const store = { 'medzo-skills-part-v1': '1' };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const AT = fakeAT({ skills: ['2'] });
  vm.runInNewContext(read('js/views-skills-hub.js'), { window: { AT }, localStorage, location: { hash: '#/anatomy-skills' }, console });
  const pick = AT.views.anatomySkillsAll.pickBank;
  assert.equal(pick(['2'], { colloquium: '1' }), '2');
  assert.equal(pick(['2'], {}), '2');
  // В зачёте доступны обе части: ссылка выбирает, иначе — запомненная часть.
  assert.equal(pick(['1', '2'], { colloquium: '2' }), '2');
  assert.equal(pick(['1', '2'], {}), '1');
  assert.equal(pick([], { colloquium: '1' }), null);
  const html = AT.views.anatomySkillsAll({ colloquium: '1' }).html;
  assert.doesNotMatch(html, /skills-parts/, 'у одной части переключателя нет');
});

test('переключатель частей навыков есть только у зачёта; база без навыков — пустое состояние', () => {
  const run = (skills) => {
    const AT = fakeAT({ skills });
    vm.runInNewContext(read('js/views-skills-hub.js'), { window: { AT }, localStorage: { getItem: () => null, setItem() {} }, location: { hash: '' }, console });
    return AT.views.anatomySkillsAll({}).html;
  };
  assert.match(run(['1', '2']), /data-skills-part="1"[\s\S]*data-skills-part="2"/);
  const empty = run([]);
  assert.match(empty, /Навыков в этой базе нет/);
  assert.match(empty, /href="#\/tests"/);
});

test('«Теория» показывает только материалы базы: у 2 коллоквиума нет билетов и конспекта 1-го', () => {
  const render = (m, params) => {
    const AT = fakeAT(m);
    vm.runInNewContext(read('js/views-theory.js'), { window: { AT }, console });
    return AT.views.theory(params || {}).html;
  };
  const two = render({ notes: ['2'], skills: ['2'], cards: false, tickets: false, theory: true });
  assert.match(two, /#\/myology\?section=questions/);
  assert.doesNotMatch(two, /#\/anatomy-oral/);
  assert.doesNotMatch(two, /Карточки и билеты/);
  assert.doesNotMatch(two, /colloquium=/, 'база не передаётся в адресе — её знает AT.baseMaterials');
  const credit = render({ notes: ['1', '2'], skills: ['1', '2'], cards: true, tickets: true, theory: true }, { section: 'cards' });
  assert.match(credit, /#\/anatomy-oral\?section=tickets/);
  const none = render({ notes: [], skills: [], cards: false, tickets: false, theory: false });
  assert.match(none, /В этой базе только тесты/);
  assert.match(none, /href="#\/tests"/);
});

test('прямая ссылка на чужой материал закрыта: «Нет в выбранной базе» и путь в «Базы»', () => {
  assert.match(app, /function materialGuard\(route\)/);
  assert.match(app, /route\.name === 'anatomy-skills' && !m\.skills\.length/);
  assert.match(app, /section === 'tickets' && !m\.tickets/);
  assert.match(app, /route\.name === 'myology' && m\.notes\.indexOf\('2'\) === -1/);
  assert.match(app, /const guard = materialGuard\(route\);/);
  // Старый адрес навыков миологии ведёт в общий хаб навыков базы.
  assert.match(app, /myology\?section=skills|section === 'skills'/);
});

test('лента тренировки и мобильное меню: только разделы, которые есть у базы', () => {
  assert.match(app, /if \(m\.exam\) \{/);
  assert.match(app, /if \(m\.skills\.length\) \{/);
  assert.match(app, /if \(m\.tickets\) \{/);
  assert.match(app, /--mobile-nav-count/);
  assert.match(app, /\[data-sidebar-route="theory"\][\s\S]{0,80}link\.hidden = !baseMaterials\(\)\.theory/);
});

test('база выбирается только в «Базах»: портфель и теория базу не меняют', () => {
  const pages = read('js/views-pages.js');
  assert.doesNotMatch(pages, /open-favorite-base|Выбрать эту базу/);
  assert.doesNotMatch(read('js/views-theory.js'), /colloquiumSelect|anatomy-colloquium-selected/);
  assert.doesNotMatch(read('js/views-skills-hub.js'), /colloquiumSelect|anatomy-colloquium-selected/);
  // Переключение базы — только кнопками раздела «Базы».
  const study = read('js/views-study.js');
  assert.match(study, /data-test-base/);
});
