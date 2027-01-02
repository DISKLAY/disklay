const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('поиск по синонимам ведёт только к разделам приложения', async () => {
  const app = await bootApp({ hash: '#/', navigation: 'new' });
  try {
    app.click('#sectionSearchOpen');
    let input = app.$('.section-search input');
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
  const histology = await bootApp({ hash: '#/histology', navigation: 'new' });
  try {
    await histology.waitFor(() => histology.$('.histo-home'), { message: 'гистология' });
    histology.click('#sectionSearchOpen');
    const input = histology.$('.section-search input');
    input.value = 'учеба';
    input.dispatchEvent(new histology.window.Event('input', { bubbles: true }));
    assert.equal(histology.$('.section-search__result').getAttribute('href'), '#/study?subject=histology');
    assert.deepEqual(histology.errors, []);
  } finally { histology.close(); }

  const legacy = await bootApp({ hash: '#/', navigation: 'legacy' });
  try {
    legacy.click('#sectionSearchOpen');
    const input = legacy.$('.section-search input');
    input.value = 'учеба';
    input.dispatchEvent(new legacy.window.Event('input', { bubbles: true }));
    assert.equal(legacy.$('.section-search__result').getAttribute('href'), '#/tests');
    assert.deepEqual(legacy.errors, []);
  } finally { legacy.close(); }
});

test('поиск: теория ведёт прямо в конспект, анатомия находит учёбу, Escape закрывает диалог', async () => {
  const app = await bootApp({ hash: '#/', navigation: 'new' });
  try {
    app.click('#sectionSearchOpen');
    const dialog = app.$('.section-search');
    assert.equal(dialog.open, true);
    const input = app.$('.section-search input');
    const run = (q) => { input.value = q; input.dispatchEvent(new app.window.Event('input', { bubbles: true })); };
    run('конспект');
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/anatomy-oral?section=notes');
    run('анатомия');
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/study');
    // Слово из названия специализированного раздела важнее того же синонима у общего.
    run('награды');
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/rewards');
    // Точная фраза важнее объединения слов из разных синонимов.
    run('отзывы преподавателей');
    assert.equal(app.$('.section-search__result').getAttribute('href'), '#/teachers');
    app.window.document.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(dialog.open, false);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
