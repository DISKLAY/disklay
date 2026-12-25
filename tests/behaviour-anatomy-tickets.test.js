/* Билеты 1 коллоквиума в новом виде (js/views-anatomy-tickets.js на общем
   движке js/tickets-view.js): плитка → билет → проверка, теория дословно с
   фото, ответ в конспекте и возврат к тому же билету. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
const load = (...files) => { const window = {}; files.forEach((file) => new Function('window', fs.readFileSync(path.join(root, file), 'utf8'))(window)); return window; };

test('данные: 35 билетов по 3 вопроса, у каждого вопроса — тема конспекта', () => {
  const w = load('js/anatomy-tickets-data.js', 'js/anatomy-oral-data.js', 'js/anatomy-ticket-skills.js');
  const topics = new Set(w.AnatomyOralData.map((row) => row.id));
  assert.equal(w.AnatomyTicketSkills.length, 35);
  for (let n = 1; n <= 35; n++) {
    const list = w.AnatomyTicketsTheory.theory[n];
    assert.equal(list.length, 3, 'билет ' + n);
    list.forEach((q) => { assert.ok(q.t.length > 10); assert.ok(q.q.length); q.q.forEach((id) => assert.ok(topics.has(id), 'тема ' + id)); });
    assert.ok(fs.existsSync(path.join(root, w.AnatomyTicketsTheory.photos, String(n).padStart(2, '0') + '.webp')));
  }
  assert.equal(w.AnatomyTicketsTheory.theory[1][1].t, 'Задняя черепная ямка: границы, сообщения, содержимое');
  assert.equal(w.AnatomyTicketsTheory.theory[25][2].t, 'Сустав Шопара и сустав Лисфранка: определение, строение, биомеханика, «ключи»');
});

test('билет 1 коллоквиума: пункт раскрывается, подсказка по кнопке, оценка в прежнем хранилище', async () => {
  const app = await bootApp({ hash: '#/anatomy-tickets' });
  try {
    await app.waitFor(() => app.$('.mt-grid'), { message: 'плитка' });
    assert.equal(app.$$('.mt-tile').length, 35);
    assert.equal(app.$$('.mt-tile')[0].querySelectorAll('.mt-dots i').length, 13, '10 пунктов + 3 вопроса');
    const input = app.$('[data-mt-search]');
    input.value = 'Шопара';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.match(app.text('.mt-results'), /Билет № 25/);

    await app.go('#/anatomy-tickets?n=1');
    await app.waitFor(() => app.$('.mt-ticket'), { message: 'билет' });
    assert.equal(app.$$('.mt-item').length, 13);
    const first = app.$('.mt-item');
    assert.match(first.textContent, /Arcus anterior atlantis/);
    first.querySelector('[data-mt="toggle"]').click();
    assert.ok(first.querySelector('[data-ps-ru]'), 'русское название под размытием');
    const hint = first.querySelector('[data-mt-hint]');
    assert.ok(hint && hint.hidden, 'подсказка скрыта');
    first.querySelector('[data-mt="hint"]').click();
    assert.equal(hint.hidden, false);
    first.querySelector('[data-mt-rate="known"]').click();
    const saved = JSON.parse(app.window.localStorage.getItem('anatomy-oral-1-v1'));
    assert.equal(saved.tickets[1].practical[1], 'known');
    // Теория: дословный текст и ссылка на тему конспекта.
    const q2 = app.$$('.mt-item')[11];
    assert.match(q2.textContent, /Задняя черепная ямка/);
    q2.querySelector('[data-mt-rate="again"]').click();
    assert.equal(JSON.parse(app.window.localStorage.getItem('anatomy-oral-1-v1')).tickets[1].theory[2], 'again');
    const href = q2.querySelector('.mt-answers a').getAttribute('href');
    assert.match(href, /^#\/anatomy-oral\?section=notes&topic=35&ticket=1&tickets=1&item=11$/);
    await app.go(href);
    await app.waitFor(() => app.$('[data-ticket-return]'), { message: 'кнопка «К билету»' });
    assert.ok(app.$('[data-topic="35"]').open, 'тема раскрыта');
    assert.equal(app.$('[data-ticket-return]').getAttribute('href'), '#/anatomy-tickets?n=1&item=11');
    await app.go(app.$('[data-ticket-return]').getAttribute('href'));
    await app.waitFor(() => app.$('.mt-ticket'), { message: 'снова билет' });
    assert.equal(app.$$('.mt-item')[11].querySelector('.mt-item__body').hidden, false, 'тот же вопрос раскрыт');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('проверка билета 1 коллоквиума по одному пункту и возврат к ней из конспекта', async () => {
  const app = await bootApp({ hash: '#/anatomy-tickets?n=3&mode=drill' });
  try {
    await app.waitFor(() => app.$('.mt-card'), { message: 'карточка' });
    assert.match(app.text('.mt-drill__top'), /1 \/ 13/);
    for (let i = 1; i <= 10; i++) { app.click('[data-mt-answer="known"]'); await app.settle(5); }
    await app.waitFor(() => /11 \/ 13/.test(app.text('.mt-drill__top')));
    assert.match(app.text('.mt-card'), /Строение скелета пояса верхней конечности/);
    const href = app.$('.mt-card .mt-answers a').getAttribute('href');
    assert.match(href, /drill=1/);
    await app.go(href);
    await app.waitFor(() => app.$('[data-ticket-return]'));
    assert.match(app.text('[data-ticket-return]'), /К проверке билета № 3/);
    await app.go(app.$('[data-ticket-return]').getAttribute('href'));
    await app.waitFor(() => app.$('.mt-card'), { message: 'проверка продолжается' });
    assert.match(app.text('.mt-drill__top'), /11 \/ 13/, 'с того же места');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
