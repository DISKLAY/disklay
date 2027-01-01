/* Хаб «Мой прогресс»: объединяет существующие экраны и не возвращает отдельные ошибки/портфель. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('анатомия: повторение, умная очередь, статистика и достижения доступны из прогресса', async () => {
  const app = await bootApp({ hash: '#/progress' });
  try {
    await app.waitFor(() => app.$('.view--progress-hub'), { message: 'хаб прогресса' });
    assert.ok(app.$('.view--progress-hub a[href="#/train?scope=due"]'));
    assert.ok(app.$('.view--progress-hub a[href="#/train?scope=smart"]'));
    assert.ok(app.$('.view--progress-hub a[href="#/stats"]'));
    assert.ok(app.$('.view--progress-hub a[href="#/rewards"]'));
    assert.match(app.text('.progress-hub__hint'), /отдельной страницы ошибок нет/);
    assert.equal(app.$('#mainNav [data-route="progress"]').getAttribute('href'), '#/progress');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('избранное в прогрессе ведёт в тренировку с пояснением о фильтре, без отдельного портфеля', async () => {
  const app = await bootApp({ hash: '#/progress' });
  try {
    await app.waitFor(() => app.$('.view--progress-hub'));
    const favorite = app.$('.progress-hub__card').find(el => /Избранные вопросы/.test(el.textContent));
    assert.ok(favorite);
    assert.match(favorite.textContent, /Избранные вопросы/);
    assert.match(favorite.textContent, /Только избранные/);
    assert.equal(app.$('.view--progress-hub a[href="#/portfolio"]'), null);
  } finally { app.close(); }
});

test('гистология сохраняет собственные статистику и ошибки', async () => {
  const app = await bootApp({ hash: '#/progress?subject=histology' });
  try {
    await app.waitFor(() => app.$('.view--progress-hub'));
    assert.ok(app.$('.view--progress-hub a[href="#/histology?section=stats"]'));
    assert.ok(app.$('.view--progress-hub a[href="#/histology?section=errors"]'));
    assert.equal(app.$('.progress-hub__subject[aria-current="page"]').getAttribute('href'), '#/progress?subject=histology');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
