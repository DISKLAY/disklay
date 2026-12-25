/* Билеты 2 коллоквиума: плитка всех билетов, билет с раскрывающимися пунктами,
   проверка по одному пункту. Оценки — общие с навыками и вопросами миологии
   (уезжают в синхронизацию через medzo-myology-practice-v1). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
const BASE2 = { 'anatomy-colloquium-selected': '2' };
const load = (file) => { const window = {}; new Function('window', fs.readFileSync(path.join(root, file), 'utf8'))(window); return window; };

test('данные билетов: 35 билетов, у каждого 10 пунктов, вопросы ссылаются на список к коллоквиуму', () => {
  const { MedzoMyologyAtlas: atlas } = load('js/myology-atlas-data.js');
  const { MedzoMyologyTickets: tickets } = load('js/myology-tickets-data.js');
  const { MedzoMyologyData: data } = load('js/myology-data.js');
  const ids = new Set(data.questions.map((q) => q.id));
  assert.equal(Object.keys(atlas.tickets).length, 35);
  for (const [n, keys] of Object.entries(atlas.tickets)) {
    assert.equal(keys.length, 10, 'билет ' + n);
    keys.forEach((key) => assert.ok(atlas.structures[key], key));
    assert.ok(fs.existsSync(path.join(root, tickets.photos, String(n).padStart(2, '0') + '.webp')), 'фото билета ' + n);
  }
  for (const [n, list] of Object.entries(tickets.theory)) {
    assert.ok(atlas.tickets[n], 'билет ' + n + ' есть');
    assert.equal(list.length, 2, 'два вопроса в билете ' + n);
    list.forEach((q) => { assert.ok(q.t); assert.ok(q.q.length, 'вопрос билета ' + n + ' связан с конспектом'); q.q.forEach((id) => assert.ok(ids.has(id), 'вопрос ' + id)); });
  }
  // Формулировки — с фото настоящих билетов; билет 12 — на фото только практика.
  assert.equal(tickets.theory[12], undefined);
  assert.deepEqual(tickets.theory[17].map((q) => q.q), [[22], [13]]);
  assert.deepEqual(tickets.theory[24].map((q) => q.q), [[11], [48]]);
  assert.deepEqual(tickets.theory[7][1].q, [45, 48], 'слабые места + паховый канал');
  assert.equal(tickets.theory[22][1].t, 'Борозды предплечья: стенки, содержимое');
  assert.deepEqual(tickets.theory[22][1].q, [54]);
  assert.deepEqual(tickets.theory[21].map((q) => q.q), [[18], [60]], 'порядок как в билете');
});

test('плитка билетов → билет → оценка пункта уходит в общие оценки навыков', async () => {
  const app = await bootApp({ hash: '#/myology-tickets', storage: BASE2 });
  try {
    await app.waitFor(() => app.$('.mt-grid'), { message: 'плитка билетов' });
    assert.equal(app.$$('.mt-tile').length, 35);
    assert.equal(app.$$('.mt-tile')[0].querySelectorAll('.mt-dots i').length, 12, '10 пунктов + 2 вопроса');
    // Поиск по мышце показывает билеты и что совпало.
    const input = app.$('[data-mt-search]');
    input.value = 'sartorius';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.ok(app.$('[data-mt-browse]').hidden);
    assert.ok(app.$$('.mt-results li').length >= 3);
    assert.match(app.text('.mt-results'), /M\. sartorius/);
    input.value = '';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));

    await app.go('#/myology-tickets?n=1');
    await app.waitFor(() => app.$('.mt-ticket'), { message: 'билет' });
    assert.equal(app.text('.mt-switch h1'), 'Билет № 1');
    assert.equal(app.$$('.mt-item').length, 12);
    const first = app.$('.mt-item');
    assert.ok(first.querySelector('.mt-item__body').hidden, 'пункт свёрнут');
    first.querySelector('[data-mt="toggle"]').click();
    assert.equal(first.querySelector('.mt-item__body').hidden, false, 'пункт раскрыт');
    assert.ok(first.querySelector('[data-mt="photo"]'), 'есть фото с меткой');
    // Подсказка «Как найти» не видна, пока её не попросили.
    const hint = first.querySelector('[data-mt-hint]');
    assert.ok(hint && hint.hidden, 'подсказка скрыта');
    first.querySelector('[data-mt="hint"]').click();
    assert.equal(hint.hidden, false, 'подсказка по кнопке');
    assert.equal(first.querySelector('[data-mt="hint"]').getAttribute('aria-expanded'), 'true');
    first.querySelector('[data-mt-rate="known"]').click();
    assert.equal(first.querySelector('[data-mt-rate="known"]').getAttribute('aria-pressed'), 'true');
    assert.ok(first.querySelector('.mt-state--known'));
    assert.match(app.text('[data-mt-progress]'), /Оценено 1 из 12/);
    // m. pterygoideus medialis → навык миологии, оценка в синхронизируемом файле.
    const sync = JSON.parse(app.window.localStorage.getItem('medzo-myology-practice-v1'));
    const atlas = app.window.MedzoMyologyAtlas;
    const skill = Object.keys(atlas.skills).find((id) => atlas.skills[id].includes(atlas.tickets[1][0]));
    assert.equal(sync.skills[skill], 'known');
    // Теория: оценка вопроса → questions; ссылка на ответ в конспекте.
    const theory = app.$$('.mt-item')[11];
    theory.querySelector('[data-mt="toggle"]').click();
    assert.match(theory.querySelector('.mt-answers a').getAttribute('href'), /myology-q-27/);
    theory.querySelector('[data-mt-rate="again"]').click();
    assert.equal(JSON.parse(app.window.localStorage.getItem('medzo-myology-practice-v1')).questions['27'], 'again');
    // Повторное нажатие снимает оценку.
    first.querySelector('[data-mt-rate="known"]').click();
    assert.equal(JSON.parse(app.window.localStorage.getItem('medzo-myology-practice-v1')).skills[skill], undefined);
    // Пояснение к теоретическому вопросу — тоже только по кнопке.
    await app.go('#/myology-tickets?n=25');
    await app.waitFor(() => app.text('.mt-switch h1') === 'Билет № 25', { message: 'билет 25' });
    const lacunae = app.$$('.mt-item')[11];
    lacunae.querySelector('[data-mt="toggle"]').click();
    const note = lacunae.querySelector('[data-mt-hint]');
    assert.ok(note && note.hidden, 'пояснение скрыто');
    lacunae.querySelector('[data-mt="hint"]').click();
    assert.equal(note.hidden, false);
    // Ответ в конспекте → «← К билету» → тот же билет, пункт раскрыт.
    await app.go('#/myology-tickets?n=1');
    await app.waitFor(() => app.text('.mt-switch h1') === 'Билет № 1', { message: 'билет 1' });
    const answerHref = app.$$('.mt-item')[11].querySelector('.mt-answers a').getAttribute('href');
    assert.match(answerHref, /myology-q-27.*ticket=1&tickets=2&item=11/);
    await app.go(answerHref);
    await app.waitFor(() => app.$('[data-ticket-return]'), { message: 'кнопка возврата в конспекте' });
    assert.match(app.text('[data-ticket-return]'), /К билету № 1/);
    assert.ok(app.$('[data-question="27"]').open, 'вопрос раскрыт');
    await app.go(app.$('[data-ticket-return]').getAttribute('href'));
    await app.waitFor(() => app.$('.mt-ticket'), { message: 'снова билет' });
    assert.equal(app.$$('.mt-item')[11].querySelector('.mt-item__body').hidden, false, 'тот же пункт раскрыт');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('проверка по одному пункту: «Знаю/Повторить» ведут дальше, итог предлагает пройти ошибки', async () => {
  const app = await bootApp({ hash: '#/myology-tickets?n=12&mode=drill', storage: BASE2 });
  try {
    await app.waitFor(() => app.$('.mt-card'), { message: 'карточка проверки' });
    assert.match(app.text('.mt-drill__top'), /1 \/ 10/, 'у билета 12 только практика');
    app.click('[data-mt-answer="again"]');
    await app.waitFor(() => /2 \/ 10/.test(app.text('.mt-drill__top')));
    for (let i = 2; i <= 10; i++) { app.click('[data-mt-answer="known"]'); await app.settle(5); }
    await app.waitFor(() => app.$('.mt-done'), { message: 'итог' });
    assert.match(app.text('.mt-done h2'), /Знаю 9 из 10/);
    app.click('[data-mt="retry"]');
    await app.waitFor(() => /1 \/ 1/.test(app.text('.mt-drill__top')), { message: 'повтор ошибок' });
    // Плитка билета 12 помечена «повторить».
    await app.go('#/myology-tickets');
    await app.waitFor(() => app.$('.mt-grid'));
    assert.ok(app.$$('.mt-tile')[11].classList.contains('mt-tile--again'));
    assert.match(app.text('.mt-actions'), /Продолжить · № 12/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('лента тренировки 2 коллоквиума ведёт в билеты миологии, у зачёта — двое билетов', () => {
  const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  assert.match(app, /'2': \{ notes: \['2'\], skills: \['2'\], cards: false, tickets: \['2'\] \}/);
  assert.match(app, /'credit-1': \{[^}]*tickets: \['1', '2'\] \}/);
  assert.match(app, /href: '#\/myology-tickets'/);
  assert.match(app, /href: '#\/anatomy-tickets'/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'js/views-theory.js'), 'utf8'), /tickets/, 'в «Теории» билетов нет');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  for (const file of ['tickets-view', 'views-myology-tickets', 'views-anatomy-tickets', 'anatomy-tickets-data']) assert.match(sw, new RegExp(file + '\\.js'));
});
