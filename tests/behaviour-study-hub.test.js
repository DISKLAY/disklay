/* Раздел «Учёба»: выбор предмета и переходы к существующим учебным сценариям. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('хаб «Учёба» показывает предметы и доступные форматы анатомии', async () => {
  const app = await bootApp({ hash: '#/study' });
  try {
    await app.waitFor(() => app.$('.view--study-hub'), { message: 'хаб Учёба' });
    assert.match(app.text('.view--study-hub'), /Анатомия/);
    assert.match(app.text('.view--study-hub'), /Гистология/);
    assert.ok(app.$('.view--study-hub a[href="#/tests"]'), 'есть выбор базы');
    assert.ok(app.$('.view--study-hub a[href="#/train"]'), 'есть тестовая тренировка');
    assert.ok(app.$('.view--study-hub a[href="#/theory"]'), 'есть теория');
    assert.equal(app.$('#mainNav [data-route="study"]').getAttribute('href'), '#/study');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('хаб «Учёба» открывается на гистологии и ведёт в её внутренние разделы', async () => {
  const app = await bootApp({ hash: '#/study?subject=histology' });
  try {
    await app.waitFor(() => app.$('.view--study-hub'), { message: 'хаб гистологии' });
    assert.equal(app.$('.study-hub__subject[aria-current="page"]').getAttribute('href'), '#/study?subject=histology');
    assert.ok(app.$('.view--study-hub a[href="#/histology?section=setup"]'));
    assert.ok(app.$('.view--study-hub a[href="#/histology?section=atlas"]'));
    assert.ok(app.$('.view--study-hub a[href="#/histology?section=structures"]'));
    assert.ok(app.$('.view--study-hub a[href="#/histology?section=theory"]'));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
