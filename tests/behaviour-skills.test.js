/* Карточка навыка: «Повторить», «Знаю и покажу», «Подсказка» и «Избранное»
   меняют только свою карточку — без перерисовки страницы (AT.rerender), с тем же
   корнем, прокруткой и сохранением прогресса. Проверяется в настоящем
   приложении (tests/helpers/app-dom.cjs) для остеологии и миологии. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const BANKS = [
  { name: 'остеология (вход из тренировки)', hash: '#/anatomy-skills', storage: { 'anatomy-colloquium-selected': '1' }, key: 'anatomy-practical-skills-1-v1', sync: 'changed' },
  { name: 'миология (вход из теории)', hash: '#/anatomy-skills?colloquium=2&from=theory', storage: {}, key: 'medzo-myology-skills-v1', sync: 'myologyChanged' }
];

/** Открывает подборку и подменяет счётчики: перерисовки, прокрутки, синхронизации. */
async function openRun(bank) {
  const app = await bootApp({ hash: bank.hash, storage: bank.storage });
  await app.waitFor(() => app.$('[data-ps="start"]:not([disabled])'), { message: 'кнопка «Начать»' });
  app.click('[data-ps="start"]');
  await app.waitFor(() => app.$('.ps-card [data-ps="mark"]'), { message: 'карточка навыка' });
  await app.settle();
  const { window } = app, spy = { rerender: 0, scroll: 0, sync: 0 };
  const rerender = window.AT.rerender;
  window.AT.rerender = (...args) => { spy.rerender++; return rerender(...args); };
  window.scrollTo = () => { spy.scroll++; };
  window.HTMLElement.prototype.scrollIntoView = () => { spy.scroll++; };
  window.document.documentElement.scrollTop = 640;
  const original = window.MedzoStudySync[bank.sync];
  window.MedzoStudySync[bank.sync] = (...args) => { spy.sync++; return original.apply(window.MedzoStudySync, args); };
  return { app, spy, root: app.$('#app .view'), card: app.$('.ps-card') };
}

const saved = (app, key) => JSON.parse(app.window.localStorage.getItem(key) || '{}');

for (const bank of BANKS) {
  test('навыки, ' + bank.name + ': оценка меняет только карточку, фокус на «Далее»', async () => {
    const { app, spy, root, card } = await openRun(bank);
    try {
      const id = app.window.document.querySelector('[data-ps="favorite"]').dataset.id;
      app.click('[data-ps="mark"][data-value="again"]');
      assert.equal(spy.rerender, 0, 'страница не перерисована');
      assert.equal(spy.scroll, 0, 'прокрутка не тронута');
      assert.equal(app.window.document.documentElement.scrollTop, 640);
      assert.equal(app.$('#app .view'), root, 'корень страницы тот же');
      assert.equal(app.$('.ps-card'), card, 'карточка та же');
      assert.equal(app.$('[data-value="again"]').getAttribute('aria-pressed'), 'true');
      assert.ok(app.$('[data-value="again"]').classList.contains('is-active'));
      assert.equal(app.$('[data-value="known"]').getAttribute('aria-pressed'), 'false');
      assert.match(app.text('[data-value="again"]'), /^✓/);
      assert.equal(app.text('[data-ps-live]'), 'Отмечено: повторить');
      assert.equal(app.window.document.activeElement, app.$('.ps-pagination [data-ps="next"], .ps-pagination [data-ps="finish"]'), 'фокус на следующей кнопке');
      assert.equal(saved(app, bank.key).session.answers[id], 'again', 'оценка сохранена');
      assert.ok(spy.sync > 0, 'облачная синхронизация уведомлена');

      // Горячая клавиша 1 — «Знаю и покажу» — тоже без перерисовки.
      const sync = spy.sync;
      app.window.document.body.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }));
      assert.equal(spy.rerender, 0);
      assert.equal(app.$('[data-value="known"]').getAttribute('aria-pressed'), 'true');
      assert.equal(app.$('[data-value="again"]').getAttribute('aria-pressed'), 'false');
      assert.equal(app.$$('.ps-mark__tick').length, 1, 'галочка только у выбранной оценки');
      assert.equal(app.text('[data-ps-live]'), 'Отмечено: знаю и покажу');
      assert.equal(app.window.document.activeElement.closest('.ps-pagination') !== null, true);
      assert.equal(saved(app, bank.key).session.answers[id], 'known');
      assert.ok(spy.sync > sync);

      // «Далее» по-прежнему переходит к следующему навыку.
      app.click('.ps-pagination [data-ps="next"], .ps-pagination [data-ps="finish"]');
      assert.equal(spy.rerender, 1);
      assert.deepEqual(app.errors, []);
    } finally { app.close(); }
  });

  test('навыки, ' + bank.name + ': подсказка и избранное без перерисовки', async () => {
    const { app, spy, root, card } = await openRun(bank);
    try {
      const id = app.$('[data-ps="favorite"]').dataset.id;
      app.click('[data-ps="hint"]');
      assert.equal(app.$('[data-ps="hint"]'), null, 'кнопка подсказки сменилась ориентиром');
      assert.equal(app.window.document.activeElement, app.$('[data-ps-hint-result]'));
      assert.equal(saved(app, bank.key).session.hints[id], true);

      app.click('[data-ps="favorite"]');
      const star = app.$('[data-ps="favorite"]');
      assert.equal(star.getAttribute('aria-pressed'), 'true');
      assert.equal(star.getAttribute('aria-label'), 'Убрать из избранного');
      assert.equal(star.textContent, '★');
      assert.equal(app.text('[data-ps-live]'), 'Добавлено в избранное');
      assert.equal(saved(app, bank.key).favorites[id], true);
      app.click(star);
      assert.equal(star.getAttribute('aria-pressed'), 'false');
      assert.equal(star.textContent, '☆');
      assert.equal(app.text('[data-ps-live]'), 'Убрано из избранного');
      assert.equal(saved(app, bank.key).favorites[id], undefined);

      assert.equal(spy.rerender, 0);
      assert.equal(spy.scroll, 0);
      assert.equal(app.window.document.documentElement.scrollTop, 640);
      assert.equal(app.$('#app .view'), root);
      assert.equal(app.$('.ps-card'), card);
      assert.ok(spy.sync >= 3);
      assert.deepEqual(app.errors, []);
    } finally { app.close(); }
  });
}

for (const bank of BANKS) {
  test('навыки, ' + bank.name + ': кнопки листания со стрелками подписаны для скринридера', async () => {
    const { app } = await openRun(bank);
    try {
      const prev = app.$('.ps-pagination [data-ps="prev"]'), next = app.$('.ps-pagination [data-ps="next"]');
      assert.equal(prev.getAttribute('aria-label'), 'Назад');
      assert.equal(next.getAttribute('aria-label'), 'Далее');
      // На телефоне подпись скрыта — стрелка декоративная, имя кнопке даёт aria-label.
      for (const button of [prev, next]) {
        assert.equal(button.querySelector('.ps-pagination__arrow').getAttribute('aria-hidden'), 'true');
        assert.ok(button.querySelector('.btn-text'), 'подпись для широких экранов');
      }
      // «К итогам» — обычная подпись без стрелки и без лишнего aria-label.
      while (app.$('.ps-pagination [data-ps="next"]')) app.click('.ps-pagination [data-ps="next"]');
      const finish = app.$('.ps-pagination [data-ps="finish"]');
      assert.equal(finish.textContent, 'К итогам');
      assert.equal(finish.hasAttribute('aria-label'), false);
      assert.deepEqual(app.errors, []);
    } finally { app.close(); }
  });
}

test('навыки 3 коллоквиума: латынь с русским названием, свой ключ, без облачной синхронизации', async () => {
  const app = await bootApp({ hash: '#/anatomy-skills', storage: { 'anatomy-colloquium-selected': '3' } });
  try {
    await app.waitFor(() => app.$('[data-ps="start"]:not([disabled])'), { message: 'кнопка «Начать»' });
    assert.match(app.text('.ps-stats'), /\/ 292/);
    assert.match(app.text('.ps-catalog'), /Vestibulum oris\s*Преддверие рта/);
    const original = app.window.MedzoStudySync.changed;
    let sync = 0;
    app.window.MedzoStudySync.changed = (...args) => { sync++; return original.apply(app.window.MedzoStudySync, args); };
    app.click('[data-ps="start"]');
    await app.waitFor(() => app.$('.ps-card [data-ps="mark"]'), { message: 'карточка навыка' });
    assert.ok(app.text('.ps-term-ru').length > 2, 'русское название на карточке');
    assert.equal(app.$('.ps-term-ru').getAttribute('aria-pressed'), 'false', 'сначала размыто');
    app.click('[data-ps="mark"][data-value="known"]');
    const id = app.$('[data-ps="favorite"]').dataset.id;
    assert.equal(saved(app, 'anatomy-practical-skills-3-v1').session.answers[id], 'known');
    assert.equal(app.window.localStorage.getItem('anatomy-practical-skills-1-v1'), null, 'остеология не тронута');
    assert.equal(sync, 0, 'ключа нет на сервере — синхронизацию не дёргаем');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

for (const bank of BANKS) {
  test('навыки, ' + bank.name + ': русское название размыто, нажатие и R открывают', async () => {
    const { app, spy } = await openRun(bank);
    try {
      const ru = app.$('.ps-card [data-ps-ru].ps-term-ru');
      assert.ok(ru, 'русское название на карточке');
      assert.ok(app.text('.ps-card .ps-ru__text').length > 2);
      assert.equal(ru.getAttribute('aria-pressed'), 'false');
      assert.ok(!ru.classList.contains('is-shown'), 'сначала размыто');
      assert.equal(ru.getAttribute('aria-label'), 'Показать русское название', 'диктор не читает перевод заранее');
      app.click('.ps-card [data-ps-ru]');
      assert.ok(ru.classList.contains('is-shown'), 'нажатие открывает');
      assert.equal(ru.getAttribute('aria-pressed'), 'true');
      assert.equal(ru.hasAttribute('aria-label'), false);
      app.window.document.body.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true }));
      assert.ok(!ru.classList.contains('is-shown'), 'R снова прячет');
      assert.equal(spy.rerender, 0, 'без перерисовки страницы');
      // Новая карточка — снова размыто.
      app.window.document.body.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true }));
      app.click('[data-ps="next"]');
      await app.settle();
      assert.equal(app.$('.ps-card [data-ps-ru]').getAttribute('aria-pressed'), 'false');
      assert.deepEqual(app.errors, []);
    } finally { app.close(); }
  });
}

test('русские названия есть у каждого навыка 1, 2 и 3 коллоквиума', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const window = {};
  for (const file of ['anatomy-skills-data.js', 'myology-data.js', 'splanchnology-skills-data.js', 'skills-ru.js']) {
    new Function('window', fs.readFileSync(path.join(root, 'js', file), 'utf8'))(window);
  }
  const R = window.MedzoSkillsRu;
  const check = (bank, items) => {
    for (const item of items) {
      const ru = R.of(bank, item);
      assert.ok(ru && /[а-яё]/i.test(ru) && !/[a-z]{3}/i.test(ru), bank + ' № ' + item.id + ' ' + item.latin + ': ' + ru);
    }
  };
  check('1', window.AnatomySkillsData.items);
  check('2', window.MedzoMyologyData.skills);
  check('3', window.SplanchnologySkillsData.items);
  assert.equal(Object.keys(R.names['1']).length, window.AnatomySkillsData.items.length);
  assert.equal(Object.keys(R.names['2']).length, window.MedzoMyologyData.skills.length);
});

test('навыки ЦНС (4 коллоквиум): русское название у каждого, кроме двух спорных пунктов списка кафедры', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const window = {};
  for (const file of ['cns-skills-data.js', 'skills-ru.js']) new Function('window', fs.readFileSync(path.join(root, 'js', file), 'utf8'))(window);
  const data = window.CnsSkillsData, R = window.MedzoSkillsRu;
  assert.equal(data.items.length, 143);
  assert.deepEqual(data.items.map(i => i.id), Array.from({ length: 143 }, (_, i) => i + 1), 'нумерация как в списке кафедры');
  const groups = new Set(data.groups.map(g => g.id));
  for (const item of data.items) {
    assert.ok(groups.has(item.group), '№ ' + item.id + ': группа ' + item.group);
    const ru = R.of('4', item);
    if (item.id === 101 || item.id === 122) {
      assert.equal(ru, '', '№ ' + item.id + ' — как в списке, без перевода');
      assert.match(item.hint, /Так в списке кафедры/, '№ ' + item.id + ': пояснение в подсказке');
      continue;
    }
    assert.ok(/[а-яё]/i.test(ru) && !/[a-z]{3}/i.test(ru.replace(/\b[IVX]+\b/g, '')), '№ ' + item.id + ' ' + item.latin + ': ' + ru);
  }
});
