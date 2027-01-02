const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('поиск находит только разделы и понимает синонимичные формулировки', async () => {
  const app = await bootApp({ hash: '#/' });
  try {
    app.click('#sectionSearchToggle');
    assert.equal(app.$('#sectionSearchDialog').open, true);
    const input = app.$('#sectionSearchInput');
    input.value = 'проверка знаний';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.deepEqual(app.$$('.section-search__result').map(link => link.getAttribute('href')), ['#/train']);

    input.value = 'параметры';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.deepEqual(app.$$('.section-search__result').map(link => link.getAttribute('href')), ['#/settings']);

    input.value = 'нейрон';
    input.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.equal(app.$$('.section-search__result').length, 0, 'поиск не индексирует вопросы и учебный текст');
    app.click('[data-search-close]');
    assert.equal(app.$('#sectionSearchDialog').open, false);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('установка PWA динамически меняет состояние и скрывает действие после установки', async () => {
  const app = await bootApp({ hash: '#/settings' });
  try {
    const section = app.$('#pwaInstallSection');
    assert.ok(section);
    assert.equal(app.window.MedzoPWA.state().status, 'unavailable');

    const beforeInstall = new app.window.Event('beforeinstallprompt', { cancelable: true });
    beforeInstall.prompt = async () => {};
    beforeInstall.userChoice = Promise.resolve({ outcome: 'accepted' });
    app.window.dispatchEvent(beforeInstall);
    await app.waitFor(() => app.window.MedzoPWA.state().status === 'available');
    assert.equal(app.$('#pwaInstallAction').hidden, false);

    app.click('#pwaInstallAction');
    await app.waitFor(() => app.window.MedzoPWA.state().status === 'pending');
    app.window.dispatchEvent(new app.window.Event('appinstalled'));
    await app.waitFor(() => app.window.MedzoPWA.state().status === 'installed');
    assert.equal(app.$('#pwaInstallStatus').textContent, 'Приложение установлено');
    assert.equal(app.$('#pwaInstallAction').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
