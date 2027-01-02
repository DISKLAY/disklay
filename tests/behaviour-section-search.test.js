const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('поиск по синонимам ведёт только к разделам приложения', async () => {
  const app = await bootApp({ hash: '#/', navigation: 'new' });
  try {
    app.click('#sectionSearchOpen');
    const input = app.$('.section-search input');
    input.value = 'параметры';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/settings');
    assert.match(app.text('.section-search__results'), /Настройки/);

    input.value = 'проверка знаний';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/study');
    assert.match(app.text('.section-search__results'), /Тесты и тренировка/);

    input.value = 'фемур';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.equal(app.$('.section-search__result'), null, 'учебные вопросы не индексируются');
    assert.match(app.text('.section-search__results'), /Раздел не найден/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('поиск учитывает предмет и версию навигации', async () => {
  const app = await bootApp({ hash: '#/histology', navigation: 'new' });
  try {
    await app.waitFor(() => app.$('.histo-home'), { message: 'гистология' });
    app.click('#sectionSearchOpen');
    const input = app.$('.section-search input');
    input.value = 'учеба';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/study?subject=histology');

    input.value = 'учеба';
    await app.go('#/settings');
    app.click('#sectionSearchOpen');
    input.value = 'учеба';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/study');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
