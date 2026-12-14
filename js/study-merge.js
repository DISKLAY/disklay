/* Слияние учебных данных устройства и облака по вопросам (study-sync, schema 2).

   Когда прогресс менялся и на этом устройстве, и в облаке (другой телефон,
   вкладка, Telegram), раньше приходилось выбирать одну версию целиком и терять
   ответы второй. Теперь прогресс сливается по каждому вопросу:

   - progress: у каждого вопроса берётся запись с более поздним ответом (lastAt),
     при равенстве — с бо́льшим числом попыток; так интервал повторения
     и серия ответов остаются согласованными внутри вопроса;
   - статистика гистологии и навыков (без времени ответа): запись с бо́льшим
     числом попыток;
   - закладки, «просмотрено», комментарии и заметки: объединение; если один и тот же
     комментарий отличается — остаётся вариант этого устройства;
   - история тренировок: объединение по id, новые сверху, не больше 60;
   - ключ ответов: версия с более поздним keyMeta.updatedAt;
   - кошелёк, рейтинг и покупки берутся целиком с одной стороны — где общий
     рейтинг выше (при равенстве — с устройства). Складывать монеты двух версий
     нельзя: без общей исходной точки это либо удвоило бы их, либо позволило бы
     «вернуть» потраченное. Достижения объединяются (это только отметки).

   Модуль чистый: на вход два снимка (capture), на выход новый снимок и сводка. */
(function (root) {
  'use strict';
  const SHARED = 'anatomy-colloquium-rewards-shared-v1';
  const MAX_SESSIONS = 60;
  const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const num = (x) => (Number.isFinite(x) ? x : 0);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // Какая из двух записей по одному вопросу новее.
  function newer(a, b) {
    const la = object(a) ? num(a.lastAt) : 0, lb = object(b) ? num(b.lastAt) : 0;
    if (la !== lb) return la > lb ? 'a' : 'b';
    const ta = object(a) ? num(a.attempts) : 0, tb = object(b) ? num(b.attempts) : 0;
    if (ta !== tb) return ta > tb ? 'a' : 'b';
    return 'a';
  }

  /** Поэлементное слияние словаря записей; считает, сколько взято из облака. */
  function mergeEntries(local, remote, stats) {
    const out = {};
    const a = object(local) ? local : {}, b = object(remote) ? remote : {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!has(b, key)) { out[key] = clone(a[key]); continue; }
      if (!has(a, key)) { out[key] = clone(b[key]); if (stats) stats.fromCloud++; continue; }
      const pick = newer(a[key], b[key]);
      out[key] = clone(pick === 'a' ? a[key] : b[key]);
      if (stats && pick === 'b' && JSON.stringify(a[key]) !== JSON.stringify(b[key])) stats.fromCloud++;
      if (stats && pick === 'a' && JSON.stringify(a[key]) !== JSON.stringify(b[key])) stats.fromDevice++;
    }
    return out;
  }

  /** Объединение словарей: при расхождении значения — вариант устройства. */
  function union(local, remote) {
    const out = object(remote) ? clone(remote) : {};
    if (object(local)) for (const key of Object.keys(local)) out[key] = clone(local[key]);
    return out;
  }

  function sessionKey(s) {
    if (!object(s)) return JSON.stringify(s);
    if (s.id !== undefined && s.id !== null && s.id !== '') return 'id:' + String(s.id);
    return 'at:' + num(s.date) + ':' + String(s.mode || '') + ':' + num(s.total);
  }
  function mergeSessions(local, remote) {
    const seen = new Set(), out = [];
    for (const s of [...(Array.isArray(local) ? local : []), ...(Array.isArray(remote) ? remote : [])]) {
      const key = sessionKey(s);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clone(s));
    }
    out.sort((x, y) => num(object(y) ? y.date : 0) - num(object(x) ? x.date : 0));
    return out.slice(0, MAX_SESSIONS);
  }

  function keyTime(record) {
    const meta = object(record) && object(record.keyMeta) ? record.keyMeta : null;
    if (!meta || meta.updatedAt === null || meta.updatedAt === undefined) return 0;
    const t = typeof meta.updatedAt === 'number' ? meta.updatedAt : Date.parse(meta.updatedAt);
    return Number.isFinite(t) ? t : 0;
  }

  function totalRating(snapshot) {
    let sum = 0;
    for (const [key, value] of Object.entries((snapshot && snapshot.records) || {})) {
      if (key !== SHARED && object(value) && object(value.game)) sum += num(value.game.rating);
    }
    return sum;
  }

  // Поля, которые сливаются по записям, объединяются или берутся по правилу.
  const ENTRY_FIELDS = new Set(['progress', 'stats', 'imageStats']);
  const UNION_FIELDS = new Set(['favorites', 'seen', 'comments', 'notes']);

  function mergeRecord(local, remote, wallet, stats) {
    const out = {};
    const fields = new Set([...Object.keys(local), ...Object.keys(remote)]);
    for (const field of fields) {
      if (field === 'game') continue;
      if (field === 'key' || field === 'keyMeta') continue;
      const a = local[field], b = remote[field];
      if (!has(remote, field)) { out[field] = clone(a); continue; }
      if (!has(local, field)) { out[field] = clone(b); if (field === 'progress' && object(b)) stats.fromCloud += Object.keys(b).length; continue; }
      if (ENTRY_FIELDS.has(field)) out[field] = mergeEntries(a, b, field === 'progress' ? stats : null);
      else if (UNION_FIELDS.has(field)) out[field] = union(a, b);
      else if (field === 'sessions') out[field] = mergeSessions(a, b);
      else out[field] = clone(a);
    }
    // Ключ ответов и его метка — одной парой, с более поздней правкой.
    if (has(local, 'key') || has(local, 'keyMeta') || has(remote, 'key') || has(remote, 'keyMeta')) {
      const from = keyTime(remote) > keyTime(local) ? remote : local;
      const other = from === local ? remote : local;
      for (const field of ['key', 'keyMeta']) {
        if (has(from, field)) out[field] = clone(from[field]);
        else if (has(other, field)) out[field] = clone(other[field]);
      }
    }
    const game = (wallet === 'remote' ? remote : local).game;
    if (object(game)) out.game = clone(game);
    return out;
  }

  /**
   * Слить снимок устройства (local) и облака (remote).
   * Возвращает {snapshot, summary:{fromCloud, fromDevice, wallet}}.
   */
  function merge(local, remote) {
    const a = object(local) && object(local.records) ? local.records : {};
    const b = object(remote) && object(remote.records) ? remote.records : {};
    const remoteHasRewards = !!(remote && remote.schema === 2);
    // Облачная копия старого формата (schema 1) не содержит наград — кошелёк остаётся с устройства.
    const wallet = remoteHasRewards && totalRating(remote) > totalRating(local) ? 'remote' : 'local';
    const stats = { fromCloud: 0, fromDevice: 0 };
    const records = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (key === SHARED) continue;
      const x = object(a[key]) ? a[key] : null, y = object(b[key]) ? b[key] : null;
      let value;
      if (x && y) value = mergeRecord(x, y, wallet, stats);
      else if (x) {
        value = clone(x);
        if (wallet === 'remote') delete value.game;
      } else {
        value = clone(y);
        if (object(value.progress)) stats.fromCloud += Object.keys(value.progress).length;
        if (wallet === 'local') delete value.game;
      }
      if (object(value) && Object.keys(value).length) records[key] = value;
    }
    // Общие награды: кошелёк и покупки — со стороны кошелька, достижения — объединение.
    const sa = object(a[SHARED]) ? a[SHARED] : null, sb = remoteHasRewards && object(b[SHARED]) ? b[SHARED] : null;
    if (sa || sb) {
      const base = clone((wallet === 'remote' ? sb : sa) || {});
      delete base.achievements;
      const achievements = {};
      for (const source of [sb, sa]) {
        if (!source || !object(source.achievements)) continue;
        for (const [id, at] of Object.entries(source.achievements)) {
          if (!has(achievements, id) || (Number.isFinite(at) && (!Number.isFinite(achievements[id]) || at < achievements[id]))) achievements[id] = at;
        }
      }
      if (Object.keys(achievements).length) base.achievements = achievements;
      // Подарок новогодней акции не теряется, даже если кошелёк взят с другой стороны.
      if ([sa, sb].some(source => source && object(source.appearances) && source.appearances.newyear === true)) {
        base.appearances = Object.assign({}, object(base.appearances) ? base.appearances : {}, { newyear: true });
      }
      // Оформление, выбранное на этом устройстве, остаётся, если оно куплено и там.
      if (sa && has(sa, 'appearance') && (sa.appearance === 'default' || (object(base.appearances) && base.appearances[sa.appearance]))) base.appearance = sa.appearance;
      if (Object.keys(base).length) records[SHARED] = base;
    }
    return { snapshot: { schema: 2, records }, summary: { fromCloud: stats.fromCloud, fromDevice: stats.fromDevice, wallet } };
  }

  const api = { merge, mergeEntries, mergeSessions, newer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MedzoStudyMerge = api;
})(typeof window !== 'undefined' ? window : globalThis);
