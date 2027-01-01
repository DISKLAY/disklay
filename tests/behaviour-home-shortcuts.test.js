/* Главная: быстрые переходы к новым верхним разделам, без замены существующего прогресса. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('главная сохраняет текущие учебные блоки и показывает быстрый доступ к областям приложения', async () => {
  const app = await bootApp({ hash: '#/' });
  try {
    await app.waitFor(() => app.$('.view--dashboard'), { message: 'главная' });
    assert.ok(app.$('.view--dashboard .hero'), 'сохраняется основной учебный блок');
    assert.ok(app.$('.view--dashboard .dashboard-shortcuts a[href="#/study"]'));
    assert.ok(app.$('.view--dashboard .dashboard-shortcuts a[href="#/progress"]'));
    assert.ok(app.$('.view--dashboard .dashboard-shortcuts a[href="#/community"]'));
    assert.ok(app.$('.view--dashboard [data-review-banner]') || app.$('.view--dashboard .review-banner'), 'блок повторения остаётся доступен');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
