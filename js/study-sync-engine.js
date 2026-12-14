/* Conflict-safe, study-only sync. All network and storage are injected for testing. */
(function (root) {
  'use strict';
  const META = 'medzo-study-sync-meta-v1';
  const canonical = value => JSON.stringify(sort(value));
  function sort(value) {
    if (Array.isArray(value)) return value.map(sort);
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, sort(value[k])]));
    return value;
  }
  async function digest(value) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)));
    return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  }
  function makeEngine({store, snapshot, request, userId, isActive=()=>true, metaKey=META}) {
    const getMeta = () => {
      try { const x = JSON.parse(store.getItem(metaKey) || 'null'); return x && x.userId === userId ? x : null; }
      catch (_) { return null; }
    };
    const setMeta = (revision, hash) => {try {store.setItem(metaKey, JSON.stringify({userId, revision, hash}));} catch (_) {throw Error('metadata_storage');}};
    /* Последний известный облачный снимок (в памяти). Сервер с ревизией
       клиента может ответить {revision, unchanged:true} без снимка: ревизия
       растёт при каждой записи, значит снимок тот же, что уже есть здесь. */
    let known = null;
    // Копия в виде строки: слияние и применение не могут незаметно изменить кэш.
    const remember = (revision, snap, hash) => { known = {revision, text:JSON.stringify(snap), hash}; };
    async function inspect() {
      if (!isActive()) throw Error('changed');
      const cached = known;
      const answer = await request(cached ? {action:'get', revision:cached.revision} : {action:'get'});
      const same = !!answer && answer.unchanged === true && !!cached && answer.revision === cached.revision;
      const remote = same ? {revision:cached.revision, snapshot:JSON.parse(cached.text)} : answer;
      if (!remote || !Number.isSafeInteger(remote.revision) || remote.revision < 0 || !snapshot.validate(remote.snapshot)) throw Error('invalid_remote');
      const local = snapshot.capture(store);
      const [localHash, remoteHash] = await Promise.all([digest(local), same ? cached.hash : digest(remote.snapshot)]);
      if (!isActive()) throw Error('changed');
      remember(remote.revision, remote.snapshot, remoteHash);
      const meta = getMeta();
      let state;
      if (remote.revision > 0 && localHash === remoteHash) { setMeta(remote.revision, localHash); state = 'equal'; }
      else if (remote.revision === 0) state = 'initial';
      else if (meta && meta.revision === remote.revision && meta.hash === remoteHash) state = 'local-changed';
      else if (meta && meta.hash === localHash && meta.revision !== remote.revision) state = 'remote-changed';
      else state = 'conflict';
      return {state, remote, local, localHash, remoteHash, hasBaseline:!!meta};
    }
    /* Отправка без повторного чтения облака: сервер сам сверяет ревизию
       (compare-and-swap, 409 → 'changed'), а локальные данные сверяем с планом.
       Так одна отправка — один запрос вместо трёх. */
    async function push(plan, beforeCommit=()=>true) {
      if (!isActive()) throw Error('changed');
      if (!beforeCommit() || canonical(snapshot.capture(store)) !== canonical(plan.local)) throw Error('changed');
      const result = await request({action:'put', revision:plan.remote.revision, snapshot:plan.local});
      if (!Number.isSafeInteger(result.revision) || result.revision !== plan.remote.revision + 1) throw Error('invalid_response');
      remember(result.revision, plan.local, plan.localHash);
      if (!isActive() || !beforeCommit()) throw Error('changed');
      setMeta(result.revision, plan.localHash);
      return result;
    }
    // Состояние сразу после успешной отправки — без лишнего запроса в облако.
    function pushed(plan, result) {
      return {state:'equal', remote:{revision:result.revision, snapshot:plan.local}, local:plan.local, localHash:plan.localHash, remoteHash:plan.localHash, hasBaseline:true};
    }
    async function pull(plan, beforeApply=()=>true, options={}) {
      const current = await inspect();
      if (current.remote.revision !== plan.remote.revision || current.localHash !== plan.localHash || current.remoteHash !== plan.remoteHash) throw Error('changed');
      // Recheck storage after the last asynchronous operation, immediately before writing.
      if (!await beforeApply()) throw Error('changed');
      const latest = snapshot.capture(store);
      if (canonical(latest) !== canonical(current.local)) throw Error('changed');
      const backup = snapshot.apply(store, current.remote.snapshot);
      let metaSaved = true;
      try { setMeta(current.remote.revision, current.remoteHash); } catch (_) { metaSaved = false; }
      // Only remove a temporary backup once data and metadata have both been
      // written. First-contact and manual restores always retain their backup.
      if(metaSaved && options.ephemeralBackup){try{store.removeItem(backup.backupKey);}catch(_){/* retaining it is safe */}}
      return {backup, metaSaved};
    }
    /* Слияние: обе стороны менялись. combine(local, remote) → {snapshot, summary}.
       Порядок важен: сначала объединённая версия уходит в облако (с проверкой ревизии),
       и только потом — без единого await — пишется на устройство. Иначе сохранение
       из памяти страницы во время сетевого запроса затёрло бы слитые данные.
       Если устройство уже содержит всё из облака, писать на устройство не нужно. */
    async function merge(plan, combine, beforeApply=()=>true, options={}) {
      const current = await inspect();
      if (current.remote.revision !== plan.remote.revision || current.localHash !== plan.localHash || current.remoteHash !== plan.remoteHash) throw Error('changed');
      const result = combine(current.local, current.remote.snapshot);
      const merged = result && result.snapshot;
      if (!snapshot.validate(merged)) throw Error('invalid_merge');
      const mergedHash = await digest(merged);
      if (!await beforeApply()) throw Error('changed');
      if (canonical(snapshot.capture(store)) !== canonical(current.local)) throw Error('changed');
      let revision = current.remote.revision;
      if (mergedHash !== current.remoteHash) {
        const response = await request({action:'put', revision:current.remote.revision, snapshot:merged});
        if (!Number.isSafeInteger(response.revision) || response.revision !== current.remote.revision + 1) throw Error('invalid_response');
        revision = response.revision;
        remember(revision, merged, mergedHash);
      }
      if (mergedHash === current.localHash) { setMeta(revision, mergedHash); return {applied:false, revision, summary:result.summary}; }
      // Облако уже обновлено; устройство могло измениться за время запроса — тогда
      // не трогаем его: следующая проверка сольёт облако с новыми ответами.
      if (!isActive() || canonical(snapshot.capture(store)) !== canonical(current.local)) throw Error('changed');
      const backup = snapshot.apply(store, merged);
      try { setMeta(revision, mergedHash); } catch (_) { /* следующая проверка сольёт заново */ }
      if (options.ephemeralBackup) { try { store.removeItem(backup.backupKey); } catch (_) { /* копия не мешает */ } }
      return {applied:true, revision, backup, summary:result.summary};
    }
    function forget() { known = null; store.removeItem(metaKey); }
    return {inspect, push, pushed, pull, merge, forget};
  }
  const api = {makeEngine, canonical, digest, META};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MedzoSyncEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
