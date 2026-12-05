/* Офлайн-режим Medzo. Два случая.
   1) Сессия началась ОНЛАЙН, сеть пропала посреди работы: состояние уже загружено
      в память, поэтому прогресс продолжает сохраняться на устройстве как обычно, а при
      возврате сети облачная синхронизация (study-sync.js) сама отправит изменения.
      Расхождение с облаком, если оно возникло, разрешается штатным выбором версии.
   2) Сессия началась ОФЛАЙН (scratch): приложение стартует с пустого состояния, поэтому
      запись синхронизируемых ключей подавляется, иначе пустое состояние затёрло бы
      настоящий прогресс. Дальше описан этот случай.
   Синхронизируемый с облаком прогресс в офлайн-старте не читается и не сохраняется:
   приложение стартует с нуля и живёт вхолостую до перезагрузки. Когда сеть
   появляется, а пользователь в офлайне ничего не делал, страница тихо перезагружается
   и состояние приходит из облака. Если же он уже работал (нажимал, отвечал),
   страница НЕ перезагружается сама — чтобы не оборвать тест или экзамен: вверху
   остаётся предупреждение с кнопкой «Обновить», запись прогресса остаётся отключённой
   до перезагрузки (иначе пустое офлайн-состояние затёрло бы настоящий прогресс).
   Сохраняются только локальные, несинхронизируемые данные: тема, настройки,
   выбранный коллоквиум, экскурсия, флаги Telegram. */
(function () {
  'use strict';

  var MODULES = ['1', '2', '3', '4', '5', '6', '7', 'credit-1', 'credit-2', 'stom-2', 'stom-3'];
  var SYNCABLE_KEYS = {};
  MODULES.forEach(function (id) { SYNCABLE_KEYS[id === '1' ? 'anatomy-colloquium-v1' : 'anatomy-colloquium-v1-' + id] = true; });
  ['histology-prototype-v1', 'histology-structures-v1', 'histology-theory-v1',
    'anatomy-practical-skills-1-v1', 'anatomy-colloquium-rewards-shared-v1',
    'anatomy-oral-1-v1', 'medzo-myology-practice-v1'
  ].forEach(function (key) { SYNCABLE_KEYS[key] = true; });

  var state = { active: typeof navigator !== 'undefined' ? !navigator.onLine : false };
  /* Была ли на этой странице офлайн-сессия: перезагружаемся только после реального офлайна,
     чтобы случайные события «online» не дёргали страницу у онлайн-пользователей. */
  var wasOffline = state.active;
  /* Сессия началась без сети (scratch): состояние пустое, запись подавляется. Если сессия
     началась онлайн, подавления нет вовсе — всё пишется на устройство и уходит в облако позже. */
  var scratch = state.active;
  /* Пользователь работал в офлайн-сессии: были подавлены записи или он что-то нажимал.
     Тогда автоматическая перезагрузка при появлении сети недопустима. */
  var dirty = false, interacted = false;
  /* Сеть вернулась, но перезагрузка отложена до решения пользователя. Запись остаётся
     подавленной до перезагрузки. */
  var pendingReload = false;

  function syncable(key) { return Object.prototype.hasOwnProperty.call(SYNCABLE_KEYS, String(key)); }
  function inScope(selfObj) { try { return selfObj === window.localStorage; } catch (_) { return false; } }

  // В офлайне чтение синхронизируемого ключа → null (чистый старт),
  // запись и удаление → no-op (офлайн-заметки никуда не попадают).
  if (typeof Storage !== 'undefined' && Storage.prototype && !Storage.prototype.__medzoOfflineWrapped) {
    var proto = Storage.prototype;
    var origGet = proto.getItem, origSet = proto.setItem, origRemove = proto.removeItem;
    if (typeof origGet === 'function' && typeof origSet === 'function' && typeof origRemove === 'function') {
      proto.getItem = function (key) {
        if (scratch && (state.active || pendingReload) && inScope(this) && syncable(key)) return null;
        return origGet.call(this, key);
      };
      proto.setItem = function (key, value) {
        if (scratch && (state.active || pendingReload) && inScope(this) && syncable(key)) { dirty = true; return; }
        return origSet.call(this, key, value);
      };
      proto.removeItem = function (key) {
        if (scratch && (state.active || pendingReload) && inScope(this) && syncable(key)) { dirty = true; return; }
        return origRemove.call(this, key);
      };
      try { Object.defineProperty(proto, '__medzoOfflineWrapped', { value: true, configurable: false }); } catch (_) { /* не критично */ }
    }
  }

  var OFFLINE_TITLE = 'Офлайн-режим.';
  var OFFLINE_TEXT = ' Прогресс этой сессии не сохраняется и пропадёт после перезагрузки.';
  var LOCAL_TEXT = ' Прогресс сохраняется на устройстве и отправится в облако, когда появится сеть.';
  var PENDING_TITLE = 'Сеть появилась.';
  var PENDING_TEXT = ' Ответы этой сессии пока не сохраняются. Завершите текущее задание и нажмите «Обновить» — прогресс загрузится из облака, а результаты офлайн-сессии будут потеряны.';

  function byId(id) {
    return typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById(id) : null;
  }
  function renderBanner() {
    var el = byId('offlineBanner'); if (!el) return;
    el.hidden = !(state.active || pendingReload);
    var title = byId('offlineBannerTitle'), text = byId('offlineBannerText'), button = byId('offlineReload');
    if (title) title.textContent = pendingReload && !state.active ? PENDING_TITLE : OFFLINE_TITLE;
    if (text) text.textContent = pendingReload && !state.active ? PENDING_TEXT : (scratch ? OFFLINE_TEXT : LOCAL_TEXT);
    if (button) button.hidden = !(pendingReload && !state.active);
  }

  function reloadNow() {
    try { window.location.reload(); } catch (_) { /* navigator без reload */ }
  }

  /* Любое действие пользователя в офлайн-сессии делает её «рабочей». */
  function markInteraction() { if (state.active || pendingReload) interacted = true; }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ['pointerdown', 'keydown', 'input', 'touchstart'].forEach(function (type) {
      document.addEventListener(type, markInteraction, true);
    });
    document.addEventListener('click', function (event) {
      var target = event && event.target;
      if (target && typeof target.closest === 'function' && target.closest('#offlineReload')) reloadNow();
    });
  }

  window.addEventListener('offline', function () { state.active = true; wasOffline = true; renderBanner(); });
  window.addEventListener('online', function () {
    if (!wasOffline) { state.active = false; renderBanner(); return; }
    state.active = false;
    if (!scratch) {
      /* Сессия началась онлайн: всё сохранено на устройстве, перезагрузка не нужна.
         Синхронизацию с облаком запускает study-sync.js по событию online. */
      renderBanner();
      return;
    }
    if (dirty || interacted) {
      /* Пользователь работал офлайн: не перезагружаем страницу сами, чтобы не оборвать
         тест или экзамен. Запись остаётся подавленной до перезагрузки. */
      pendingReload = true;
      renderBanner();
      return;
    }
    /* Офлайн-сессия была пустой: безопасно перезагрузиться, чтобы прогресс пришёл из облака. */
    reloadNow();
  });

  window.MedzoOffline = {
    get active() { return state.active; },
    get pendingReload() { return pendingReload; },
    get scratch() { return scratch; },
    reload: reloadNow,
    isSyncableKey: syncable,
    syncableKeys: function () { return Object.keys(SYNCABLE_KEYS); }
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderBanner);
    else renderBanner();
  }
})();
