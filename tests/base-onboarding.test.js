/* Онбординг выбора базы: новичок, нажавший на главной «Тесты» или «Навыки»,
   сначала попадает в «Базы», выбирает базу и сразу оказывается там, куда шёл.
   Режим «Тренировка» на главной переименован в «Тесты» и получил свою иконку. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const app = read('js/app.js');
const study = read('js/views-study.js');

// Кусок app.js с BASE_KEY / NEXT_ROUTES / baseChosen / markBaseChosen исполняется как есть.
function onboardingApi({ stored = null, sessions = [], storageThrows = false } = {}) {
  const start = app.indexOf("  const BASE_KEY = 'anatomy-colloquium-selected';");
  const stop = app.indexOf('  function materialGuard(route)');
  assert.ok(start > -1 && stop > start, 'блок онбординга на месте');
  const store = stored ? { 'anatomy-colloquium-selected': stored } : {};
  const localStorage = {
    getItem(k) { if (storageThrows) throw new Error('blocked'); return k in store ? store[k] : null; },
    setItem(k, v) { if (storageThrows) throw new Error('blocked'); store[k] = String(v); },
  };
  const AT = { colloquium: { id: '1' }, getState: () => ({ sessions }) };
  vm.runInNewContext(app.slice(start, stop), { AT, localStorage });
  return { AT, store };
}

test('новичок — без сохранённой базы и без прохождений; занимавшийся на базе по умолчанию — уже выбрал', () => {
  assert.equal(onboardingApi().AT.baseChosen(), false);
  assert.equal(onboardingApi({ stored: '2' }).AT.baseChosen(), true);
  assert.equal(onboardingApi({ sessions: [{ id: 's1' }] }).AT.baseChosen(), true);
  // Хранилище недоступно — не держим человека в «Базах» бесконечно.
  assert.equal(onboardingApi({ storageThrows: true }).AT.baseChosen(), true);
});

test('после выбора база запоминается; маршрут «дальше» — только тесты или навыки', () => {
  const { AT, store } = onboardingApi();
  assert.equal(AT.markBaseChosen('credit-1'), true);
  assert.equal(store['anatomy-colloquium-selected'], 'credit-1');
  assert.equal(AT.baseChosen(), true);
  assert.equal(AT.nextRoute('train'), '#/train');
  assert.equal(AT.nextRoute('skills'), '#/anatomy-skills');
  assert.equal(AT.nextRoute('javascript:alert(1)'), null);
  assert.equal(AT.nextRoute(undefined), null);
  assert.equal(AT.baseSwitchTarget('#/study', undefined), '#/study', 'обычная смена базы сохраняет текущий раздел');
  assert.equal(AT.baseSwitchTarget('#/settings?section=data', null), '#/settings?section=data', 'сохраняются параметры текущего маршрута');
  assert.equal(AT.baseSwitchTarget('#/tests?next=train', 'train'), '#/train', 'первый выбор базы из онбординга ведёт в запрошенный раздел');
  assert.equal(AT.baseSwitchTarget('/', undefined), '#/', 'некорректный адрес безопасно заменяется главной');
  assert.equal(AT.baseSwitchTarget('#/tests', undefined, '#/stats'), '#/stats', 'после смены базы в «Базах» возвращаемся туда, откуда пришли по бейджу');
  assert.equal(AT.baseSwitchTarget('#/tests', 'train', '#/stats'), '#/train', 'явный next онбординга важнее возврата');
  assert.equal(AT.baseSwitchTarget('#/tests', undefined, '#/tests'), '#/tests', 'возврат в сами «Базы» не нужен');
  assert.equal(AT.baseSwitchTarget('#/theory', undefined, null), '#/theory', 'без возврата сохраняем текущий экран');
});

test('главная: у новичка «Тесты» и «Навыки» ведут в «Базы» с ?next=, у остальных — сразу в раздел', () => {
  assert.match(study, /const chosen = !AT\.baseChosen \|\| AT\.baseChosen\(\);/);
  assert.match(study, /modeCard\('Тесты', [^\n]*'tests', chosen \? '#\/train' : '#\/tests\?next=train', 'primary'\)/);
  assert.match(study, /\(!chosen \|\| materials\.skills\.length \? modeCard\('Навыки', [^\n]*chosen \? '#\/anatomy-skills' : '#\/tests\?next=skills'/);
  assert.doesNotMatch(study, /modeCard\('Тренировка'/, 'режим «Тренировка» на главной переименован');
});

test('«Базы» объясняют, зачем человек здесь, и после выбора ведут туда, куда он шёл', () => {
  assert.match(study, /views\.tests = function \(params\)/);
  assert.match(study, /const next = params && \['skills', 'study', 'home'\]\.includes\(params\.next\) \? params\.next : 'train';/);
  assert.match(study, /Сначала выберите базу/);
  // Та же база: выбор запоминается и сразу переход; другая — через смену базы с перезагрузкой.
  assert.match(study, /const back=!onboarding&&AT\.takeBankReturn\?AT\.takeBankReturn\(\):null;/);
  assert.match(study, /if\(back\)AT\.go\(back\);/);
  assert.match(study, /else if\(onboarding\)AT\.go\(AT\.nextRoute\(next\)\);/);
  assert.match(study, /if\(onboarding\|\|!\(AT\.bankReturnHash&&AT\.bankReturnHash\(\)\)\)select\.dataset\.nextRoute=next;else delete select\.dataset\.nextRoute;/);
  assert.match(app, /location\.hash = AT\.baseSwitchTarget\(location\.hash, moduleSelect\.dataset\.nextRoute, AT\.takeBankReturn\(\)\);/);
  // Для навыков подсказываем, у каких баз они есть.
  assert.match(study, /AT\.materialsFor\(option\.value\)\.skills\.length\?' · есть навыки'/);
});

test('у «Тестов» своя иконка — лист с отметками, не мишень «Тренировки»', () => {
  const ui = read('js/ui.js');
  assert.match(ui, /\n    tests: '<rect /);
  assert.match(ui, /\n    train: '/, 'иконка «Тренировки» в меню осталась');
  assert.match(read('js/onboarding.js'), /icon: 'tests', title: 'Тесты и устная подготовка'/);
});
