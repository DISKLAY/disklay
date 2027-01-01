/* Сообщество и профиль: единые точки входа без дублирования существующих функций. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('сообщество ведёт к существующим отзывам, рейтингу и форме обратной связи', async () => {
  const app = await bootApp({ hash: '#/community' });
  try {
    await app.waitFor(() => app.$('.view--community-hub'), { message: 'хаб сообщества' });
    assert.ok(app.$('.view--community-hub a[href="#/teachers"]'));
    assert.ok(app.$('.view--community-hub a[href="#/stats?rating=1"]'));
    assert.ok(app.$('.view--community-hub a[href="#/settings?section=feedback"]'));
    assert.equal(app.$('#mainNav [data-route="community"]').getAttribute('aria-current'), 'page');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('профиль даёт доступ к настройкам и сообществу', async () => {
  const app = await bootApp({ hash: '#/profile' });
  try {
    await app.waitFor(() => app.$('.view'));
    assert.ok(app.$('.view a[href="#/settings"]'));
    assert.ok(app.$('.view a[href="#/community"]'));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
