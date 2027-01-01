/* Тренировка — строго по выбранной базе (AT.baseMaterials в js/app.js):
     1 коллоквиум → навыки и билеты 1-го коллоквиума;
     2 коллоквиум → навыки 2-го — без билетов 1-го;
     зачёт «Остеология и миология» → всё для 1 и 2;
     остальные базы → только тесты.
   Навыки чужой базы в тренировке не открываются даже по прямой ссылке.
   «Теория» — справочник: от базы не зависит и всегда показывает всё. */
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
  assert.deepEqual([one.notes, one.skills, one.tickets, one.exam, one.theory], [['1'], ['1'], true, true, true]);
  assert.equal('cards' in one, false, 'карточек 1 коллоквиума больше нет');
  const two = baseMaterialsFor({ id: '2', examAvailable: true });
  assert.deepEqual([two.notes, two.skills, two.tickets, two.ticketSets], [['2'], ['2'], true, ['2']]);
  assert.deepEqual(baseMaterialsFor({ id: 'credit-1', kind: 'credit' }).ticketSets, ['1', '2']);
  const credit = baseMaterialsFor({ id: 'credit-1', kind: 'credit', examAvailable: false });
  assert.deepEqual([credit.notes, credit.skills, credit.tickets, credit.exam], [['1', '2'], ['1', '2'], true, false]);
  const three = baseMaterialsFor({ id: '3', examAvailable: false });
  assert.deepEqual([three.notes, three.skills, three.tickets, three.theory], [['3'], ['3'], false, true]);
  const credit2 = baseMaterialsFor({ id: 'credit-2', kind: 'credit', examAvailable: false });
  assert.deepEqual([credit2.notes, credit2.skills], [['3', '4'], ['3', '4']]);
  const four = baseMaterialsFor({ id: '4', examAvailable: false });
  assert.deepEqual([four.notes, four.skills, four.tickets, four.theory], [['4'], ['4'], false, true]);
  const other = baseMaterialsFor({ id: '7', examAvailable: false });
  assert.deepEqual([other.notes, other.skills, other.tickets, other.theory], [[], [], false, false]);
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

test('«Теория» не зависит от базы: всегда все конспекты и навыки (билеты — в тренировке, карточек больше нет)', () => {
  const src = read('js/views-theory.js');
  assert.doesNotMatch(src, /baseMaterials|colloquiumSelect/, 'теория не читает базу');
  const AT = fakeAT({ notes: [], skills: [], tickets: false, theory: false });
  vm.runInNewContext(src, { window: { AT }, console });
  const notes = AT.views.theory({}).html;
  assert.match(notes, /#\/anatomy-oral\?section=notes/);
  assert.match(notes, /#\/myology\?section=questions/);
  assert.match(notes, /#\/cns-theory/, 'конспект ЦНС');
  assert.match(notes, /#\/splanch-theory/, 'конспект спланхнологии');
  assert.match(notes, /section=notes[\s\S]*section=skills/, 'обе вкладки на месте');
  assert.doesNotMatch(notes, /section=cards|Карточки/, 'вкладки «Карточки» нет');
  const skills = AT.views.theory({ section: 'skills' }).html;
  assert.match(skills, /#\/anatomy-skills\?colloquium=1&from=theory/);
  assert.match(skills, /#\/anatomy-skills\?colloquium=2&from=theory/);
  assert.match(skills, /#\/anatomy-skills\?colloquium=3&from=theory/);
  assert.match(skills, /#\/anatomy-skills\?colloquium=4&from=theory/);
  // Старая ссылка на вкладку карточек открывает конспекты.
  const cards = AT.views.theory({ section: 'cards' }).html;
  assert.match(cards, /#\/anatomy-oral\?section=notes/);
  assert.doesNotMatch(cards, /section=cards|tickets/, 'ни карточек, ни билетов');
});

test('навыки из теории открывают запрошенный коллоквиум при любой базе', () => {
  const AT = fakeAT({ skills: [] });
  vm.runInNewContext(read('js/views-skills-hub.js'), { window: { AT }, localStorage: { getItem: () => null, setItem() {} }, location: { hash: '' }, console });
  const one = AT.views.anatomySkillsAll({ colloquium: '1', from: 'theory' }).html;
  assert.doesNotMatch(one, /Навыков в этой базе нет/);
  assert.match(one, /data-skills-host/);
  assert.match(one, /href="#\/theory\?section=skills"/);
  assert.doesNotMatch(one, /skills-parts/);
  assert.equal(AT.views.anatomySkillsAll.fromTheory({ colloquium: '4', from: 'theory' }), true, 'навыки ЦНС (4 коллоквиум)');
  assert.equal(AT.views.anatomySkillsAll.fromTheory({ colloquium: '5', from: 'theory' }), false);
  // Без from=theory база по-прежнему решает.
  assert.match(AT.views.anatomySkillsAll({ colloquium: '1' }).html, /Навыков в этой базе нет/);
});

test('прямая ссылка на навыки чужой базы в тренировке закрыта; теория открывается всегда', () => {
  assert.match(app, /function isTheoryRoute\(route\)/);
  assert.match(app, /route\.name === 'anatomy-skills' && route\.params\.from === 'theory'/);
  assert.match(app, /function materialGuard\(route\) \{\n    if \(isTheoryRoute\(route\)\) return null;/);
  assert.match(app, /route\.name === 'anatomy-skills' && !m\.skills\.length/);
  assert.doesNotMatch(app, /section === 'tickets' && !m\.tickets/, 'билеты в теории не закрываются');
  assert.match(app, /const guard = materialGuard\(route\);/);
  assert.match(app, /if \(isTheoryRoute\(route\)\) return false;/, 'навыки из теории — не тренировка');
});

test('лента тренировки: только разделы, которые есть у базы', () => {
  assert.match(app, /if \(m\.exam\) \{/);
  assert.match(app, /if \(m\.skills\.length\) \{/);
  assert.match(app, /if \(m\.tickets\) \{/);
  assert.match(app, /--mobile-nav-count/);
  // «Теория» в меню есть всегда — она от базы не зависит.
  assert.doesNotMatch(app, /item\.key !== 'theory' \|\| baseMaterials\(\)\.theory/);
  assert.doesNotMatch(app, /link\.hidden = !baseMaterials\(\)\.theory/);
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
