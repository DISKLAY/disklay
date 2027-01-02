const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

test('настройки показывают состояние установки PWA', async () => {
  const app = await bootApp({ hash: '#/settings' });
  try {
    assert.ok(app.$('#pwaInstallSection'));
    assert.equal(app.$('[data-pwa-install]').hidden, true, 'пока браузер не предложил установку — кнопка скрыта');
    assert.ok(app.$('[data-pwa-status]').textContent);
    assert.ok(app.$('[data-pwa-help]').textContent);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('кнопка установки появляется только после beforeinstallprompt и запускает нативный запрос', async () => {
  const app = await bootApp({ hash: '#/settings' });
  try {
    let prompted = 0;
    const event = new app.window.Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { prompted++; };
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    app.window.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(app.$('[data-pwa-install]').hidden, false);
    app.click('[data-pwa-install]');
    await app.waitFor(() => prompted === 1, { message: 'нативный диалог установки' });
    await app.settle();
    assert.notEqual(app.$('[data-pwa-status]').textContent, 'Установлено', 'принятие диалога ещё не доказывает завершение установки');
    app.window.dispatchEvent(new app.window.Event('appinstalled'));
    assert.equal(app.$('[data-pwa-install]').hidden, true);
    assert.equal(app.$('[data-pwa-status]').textContent, 'Установлено');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});


test('установленное приложение показывает статус и не предлагает повторную установку', async () => {
  const app = await bootApp({ hash: '#/settings' });
  try {
    app.window.MedzoFullscreen.installed = () => true;
    app.window.MedzoPwaInstall.refresh();
    assert.equal(app.$('[data-pwa-status]').textContent, 'Установлено');
    assert.equal(app.$('[data-pwa-install]').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('отклонение нативного диалога скрывает кнопку и не оставляет ожидание', async () => {
  const app = await bootApp({ hash: '#/settings' });
  try {
    const event = new app.window.Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    app.window.dispatchEvent(event);
    assert.equal(app.$('[data-pwa-install]').hidden, false);
    app.click('[data-pwa-install]');
    await app.waitFor(() => app.$('[data-pwa-status]').textContent !== 'Ожидает подтверждения', { message: 'состояние после отказа' });
    assert.equal(app.$('[data-pwa-install]').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('признак установки сохраняется между запусками и снимается новым beforeinstallprompt', async () => {
  const app = await bootApp({ hash: '#/settings' });
  try {
    app.window.localStorage.setItem('medzo-pwa-installed', '1');
    app.window.MedzoPwaInstall.refresh();
    assert.equal(app.$('[data-pwa-status]').textContent, 'Установлено');
    assert.equal(app.$('[data-pwa-install]').hidden, true);
    const event = new app.window.Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    app.window.dispatchEvent(event);
    assert.equal(app.window.localStorage.getItem('medzo-pwa-installed'), null, 'браузер снова предлагает установку — признак снят');
    assert.equal(app.$('[data-pwa-install]').hidden, false);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('встроенный браузер показывает причину недоступности установки', async () => {
  const app = await bootApp({ hash: '#/settings' });
  try {
    app.window.MedzoTelegramLaunch = {};
    app.window.MedzoPwaInstall.refresh();
    assert.equal(app.$('[data-pwa-status]').textContent, 'Недоступно здесь');
    assert.match(app.$('[data-pwa-help]').textContent, /встроенный браузер/);
    assert.equal(app.$('[data-pwa-install]').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
