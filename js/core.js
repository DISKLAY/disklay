/* ============================================================================
   core.js — состояние, ключ ответов, подсчёт результатов
   ========================================================================== */
(function () {
  'use strict';

  const COLLOQUIUM = window.ACTIVE_COLLOQUIUM || { id: '1', name: 'Остеология и артросиндесмология', source: 'База теста 1 коллоквиум', examAvailable: true };
  // Ключ первого коллоквиума не меняется: старый прогресс и правки сохраняются.
  const STORAGE_KEY = COLLOQUIUM.id === '1' ? 'anatomy-colloquium-v1' : 'anatomy-colloquium-v1-' + COLLOQUIUM.id;
  // User preferences are device-wide, not part of an individual question bank.
  const GLOBAL_SETTINGS_KEY = 'medzo-global-settings-v1';
  const MAX_SESSIONS = 60;

  /* ------------------------------------------------------------------ utils */

  const utils = {
    esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    clamp(n, min, max) {
      return Math.max(min, Math.min(max, n));
    },
    pct(part, total) {
      if (!total) return 0;
      return Math.round((part / total) * 100);
    },
    plural(n, one, few, many) {
      const abs = Math.abs(n) % 100;
      const last = abs % 10;
      if (abs > 10 && abs < 20) return many;
      if (last > 1 && last < 5) return few;
      if (last === 1) return one;
      return many;
    },
    pad(n) {
      return String(n).padStart(2, '0');
    },
    formatDuration(sec) {
      sec = Math.max(0, Math.round(sec));
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      if (h > 0) return h + ':' + utils.pad(m) + ':' + utils.pad(s);
      return utils.pad(m) + ':' + utils.pad(s);
    },
    formatDate(ts) {
      const d = new Date(ts);
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }) +
        ', ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    },
    clone(o) {
      return JSON.parse(JSON.stringify(o));
    },
  };

  /* ---------------------------------------------------------------- dataset */

  const QUESTIONS = (window.QUESTIONS || []).slice();
  const TOPICS = (window.TOPICS || []).slice();
  const byId = new Map();
  const byNum = new Map();
  const byPos = new Map();
  QUESTIONS.forEach((q) => {
    byId.set(q.id, q);
    byNum.set(String(q.num), q);
    byPos.set(q.pos, q);
  });

  const dataset = {
    questions: QUESTIONS,
    topics: TOPICS,
    byId,
    byNum,
    byPos,
    topic(id) {
      return TOPICS.find((t) => t.id === id) || { id: 'all', title: 'Все вопросы', subtitle: '' };
    },
    topicQuestions(topicId) {
      if (!topicId || topicId === 'all') return QUESTIONS.slice();
      return QUESTIONS.filter((q) => q.topic === topicId);
    },
    topicIndex(id) {
      return TOPICS.findIndex((t) => t.id === id);
    },
    total: QUESTIONS.length,
  };

  /* ------------------------------------------------------------- exam plan */

  function examPoolFor(section) {
    const pool = (section && section.pool) || {};
    let out = [];
    (pool.topics || []).forEach((id) => { out = out.concat(dataset.topicQuestions(id)); });
    (pool.nums || []).forEach((n) => {
      const q = byNum.get(String(n));
      if (q) out.push(q);
    });
    const uniq = new Map();
    out.forEach((q) => uniq.set(q.id, q));
    return [...uniq.values()];
  }

  // Свой план у базы (миология — modules.js) или общий план первого коллоквиума (js/data/exam.js).
  const RAW_EXAM_SECTIONS = COLLOQUIUM.examSections || window.EXAM_SECTIONS || [];

  const examPlan = {
    minutes: COLLOQUIUM.examMinutes || window.EXAM_MINUTES || 20,
    total: 0,
    sections: RAW_EXAM_SECTIONS.map((sec) => {
      const questions = examPoolFor(sec);
      return { id: sec.id, title: sec.title, questions, count: sec.count };
    }),
  };
  examPlan.total = examPlan.sections.reduce((s, sec) => s + sec.count, 0);

  /** Собирает экзамен: случайные вопросы в пределах квоты каждого раздела. */
  function buildExam() {
    const ids = [];
    const sectionOf = {};
    for (const sec of examPlan.sections) {
      const available = sec.questions.filter((q) => !Object.prototype.hasOwnProperty.call(sectionOf, q.id));
      if (available.length < sec.count) return null;
      utils.shuffle(available).slice(0, sec.count).forEach((q) => {
        ids.push(q.id);
        sectionOf[q.id] = sec.title;
      });
    }
    return ids.length === 20 ? { ids, sectionOf } : null;
  }

  /* ---------------------------------------------------------------- storage */

  const DEFAULT_STATE = {
    version: 1,
    settings: {
      theme: 'auto',
      strict: true,
      hintCount: false,
      shuffleAnswers: true,
    },
    key: {},          // правки/импорт: { "1": [1,2] }
    keyMeta: { updatedAt: null, source: '' },
    progress: {},     // { q1: {attempts, correct, wrong, streak, last, lastAt} }
    favorites: {},    // личные закладки вопросов текущей базы
    comments: {},     // личные комментарии к вопросам текущей базы
    sessions: [],     // история
    session: null,    // текущая/незавершённая сессия
    seen: {},         // служебное
  };

  function mergeDefaults(base, incoming) {
    const out = utils.clone(base);
    if (!incoming || typeof incoming !== 'object') return out;
    Object.keys(incoming).forEach((k) => {
      const v = incoming[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
        out[k] = mergeDefaults(out[k], v);
      } else if (v !== undefined) {
        out[k] = v;
      }
    });
    return out;
  }

  function loadState() {
    let loaded;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      loaded = raw ? mergeDefaults(DEFAULT_STATE, JSON.parse(raw)) : utils.clone(DEFAULT_STATE);
    } catch (e) {
      console.warn('Не удалось прочитать сохранение', e);
      loaded = utils.clone(DEFAULT_STATE);
    }
    // One-time migration: preserve the preferences from the first opened bank,
    // then use the same settings for every bank on this device.
    try {
      const globalRaw = localStorage.getItem(GLOBAL_SETTINGS_KEY);
      loaded.settings = globalRaw
        ? mergeDefaults(DEFAULT_STATE.settings, JSON.parse(globalRaw))
        : mergeDefaults(DEFAULT_STATE.settings, loaded.settings);
      if (!globalRaw) localStorage.setItem(GLOBAL_SETTINGS_KEY, JSON.stringify(loaded.settings));
    } catch (_) {
      loaded.settings = mergeDefaults(DEFAULT_STATE.settings, loaded.settings);
    }
    return loaded;
  }

  let state = loadState();
  let saveTimer = null;

  function saveSettings() {
    try {
      localStorage.setItem(GLOBAL_SETTINGS_KEY, JSON.stringify(state.settings || DEFAULT_STATE.settings));
      return true;
    } catch (e) {
      console.warn('Не удалось сохранить настройки', e);
      return false;
    }
  }

  function save(immediate) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const write = () => {
      try {
        // Учитываем покупки из других вкладок, прежде чем сохранить локальный кошелёк.
        if (window.AT && window.AT.game) window.AT.game.ensure();
        saveSettings();
        const bankState = utils.clone(state);
        delete bankState.settings;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(bankState));
        if (window.MedzoStudySync) window.MedzoStudySync.changed();
        return true;
      } catch (e) {
        console.warn('Не удалось сохранить прогресс', e);
        return false;
      }
    };
    if (immediate) return write();
    saveTimer = setTimeout(write, 200);
  }

  // Flush only a pending debounced save. Writing an unchanged in-memory state
  // here could overwrite a newer update made in another tab.
  function flushPending() { return saveTimer ? save(true) : true; }

  /* -------------------------------------------------------------- key logic */

  const baseKey = window.ANSWER_KEY || {};
  const baseMeta = window.ANSWER_KEY_META || {};

  function normalizeAnswers(raw, optCount) {
    if (raw == null) return [];
    let arr;
    if (Array.isArray(raw)) arr = raw;
    else if (typeof raw === 'number') arr = [raw];
    else if (typeof raw === 'string') arr = raw.split(/[\s,;./|]+/).filter(Boolean);
    else return [];
    const set = new Set();
    arr.forEach((v) => {
      let n = typeof v === 'number' ? v : parseInt(String(v).trim(), 10);
      if (!isNaN(n) && n >= 1 && n <= optCount) set.add(n);
    });
    return [...set].sort((a, b) => a - b);
  }

  const keyApi = {
    /** Правильный ответ для вопроса: локальная правка → база. */
    forQuestion(q) {
      if (!q) return null;
      const num = String(q.num);
      let raw = null;
      let source = null;
      if (Object.prototype.hasOwnProperty.call(state.key, num)) {
        raw = state.key[num];
        source = 'local';
      } else if (Object.prototype.hasOwnProperty.call(baseKey, num)) {
        raw = baseKey[num];
        source = 'base';
      }
      if (raw == null) return null;
      const answers = normalizeAnswers(raw, q.options.length);
      if (!answers.length) return null;
      return { answers, source };
    },
    has(q) {
      return !!keyApi.forQuestion(q);
    },
    count() {
      return QUESTIONS.filter((q) => keyApi.forQuestion(q)).length;
    },
    isComplete() {
      return keyApi.count() === QUESTIONS.length;
    },
    sourceLabel(source) {
      if (source === 'base') return 'из базы';
      if (source === 'local') return 'мой ответ';
      return '';
    },
    set(q, answers) {
      const clean = normalizeAnswers(answers, q.options.length);
      if (!clean.length) {
        delete state.key[String(q.num)];
      } else {
        state.key[String(q.num)] = clean;
      }
      state.keyMeta.updatedAt = Date.now();
      save();
      return clean;
    },
    clear(q) {
      delete state.key[String(q.num)];
      save();
    },
    /** Значения для экспорта: локальные правки поверх базы. */
    exportMap() {
      const out = {};
      QUESTIONS.forEach((q) => {
        const a = keyApi.forQuestion(q);
        if (a) out[String(q.num)] = a.answers;
      });
      return out;
    },
    exportText() {
      const map = keyApi.exportMap();
      return Object.keys(map)
        .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
        .map((num) => num + ': ' + map[num].join(', '))
        .join('\n');
    },
  };

  /* ------------------------------------------------------------ key parser */

  const CYR_LETTERS = { 'а': 1, 'б': 2, 'в': 3, 'г': 4, 'д': 5, 'е': 6 };
  const LAT_LETTERS = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };

  function letterToIndex(tok) {
    const ch = tok.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(LAT_LETTERS, ch)) return LAT_LETTERS[ch];
    if (Object.prototype.hasOwnProperty.call(CYR_LETTERS, ch)) return CYR_LETTERS[ch];
    return null;
  }

  function parseAnswerTokens(payload, optCount) {
    const out = new Set();
    const problems = [];
    const cleaned = payload
      .replace(/[()\[\]{}]/g, ' ')
      .replace(/\s*(?:и|and)\s+/gi, ' ')
      .trim();
    const tokens = cleaned.split(/[\s,;.|/]+/).filter(Boolean);

    tokens.forEach((rawTok) => {
      let tok = rawTok.replace(/^[№#]+/, '').replace(/[.:;]+$/, '').replace(/^[-–—]+/, '');
      if (!tok) return;

      // диапазон 1-3 / 1–3
      const range = tok.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
      if (range) {
        let a = parseInt(range[1], 10);
        let b = parseInt(range[2], 10);
        if (a > b) [a, b] = [b, a];
        for (let i = a; i <= b; i++) if (i >= 1 && i <= optCount) out.add(i);
        return;
      }

      if (/^\d+$/.test(tok)) {
        const n = parseInt(tok, 10);
        if (n >= 1 && n <= optCount) {
          out.add(n);
          return;
        }
        // слитная запись вида 135 или 24
        const digits = tok.split('').map(Number);
        if (digits.every((d) => d >= 1 && d <= optCount)) {
          digits.forEach((d) => out.add(d));
          return;
        }
        problems.push(tok);
        return;
      }

      // буквы, возможно слитно: «авд»
      const chars = tok.split('');
      const mapped = chars.map(letterToIndex);
      if (mapped.every((v) => v != null && v >= 1 && v <= optCount)) {
        mapped.forEach((v) => out.add(v));
        return;
      }
      problems.push(tok);
    });

    return { answers: [...out].sort((a, b) => a - b), problems };
  }

  function normalizeNumToken(tok) {
    let t = String(tok).trim().toLowerCase().replace(/^№/, '');
    t = t.replace(/[.)]+$/, '');
    if (/^\d+[аaбb]$/.test(t)) {
      const n = t.slice(0, -1);
      return n + 'а';
    }
    if (/^\d+\.\d+$/.test(t)) return t;
    return t;
  }

  const keyParser = {
    /**
     * Разбирает текст ключа. Поддерживаются:
     *   1: 1, 3, 5       1. 135       1 — а,в,д       1 = 2 4
     *   {"1": [1,2]}     [{ "num": 1, "answers": [1,2] }]
     * Возвращает { entries: [{num, answers, question}], unknownNums, problems }
     */
    parse(text, options) {
      const byPosition = !!(options && options.byPosition);
      const result = { entries: [], unknownNums: [], problems: [], json: false };
      if (!text || !text.trim()) return result;
      const trimmed = text.trim();

      if (trimmed[0] === '{' || trimmed[0] === '[') {
        let parsed;
        try {
          parsed = JSON.parse(trimmed);
        } catch (e) {
          result.problems.push('JSON не распознан: ' + e.message);
          return result;
        }
        result.json = true;
        const items = [];
        if (Array.isArray(parsed)) {
          parsed.forEach((it) => {
            if (it && typeof it === 'object') {
              const num = it.num != null ? it.num : it.number != null ? it.number : it.qnum;
              const ans = it.answers || it.correct || it.keys || it.values;
              if (num != null) items.push([num, ans]);
            }
          });
        } else if (parsed && typeof parsed === 'object') {
          const container = Array.isArray(parsed.questions) ? parsed.questions : null;
          if (container) {
            container.forEach((it) => {
              if (it && typeof it === 'object') {
                const num = it.num != null ? it.num : it.number != null ? it.number : it.qnum;
                const ans = it.answers || it.correct || it.keys || it.values;
                if (num != null) items.push([num, ans]);
              }
            });
          } else {
            Object.keys(parsed).forEach((k) => items.push([k, parsed[k]]));
          }
        }
        items.forEach(([num, ans]) => {
          const q = lookupQuestion(num, byPosition);
          if (!q) {
            result.unknownNums.push(String(num));
            return;
          }
          const answers = normalizeAnswers(ans, q.options.length);
          if (!answers.length) {
            result.problems.push('№' + num + ': нет корректных вариантов');
            return;
          }
          result.entries.push({ num: String(q.num), answers, question: q });
        });
        return result;
      }

      // текстовый формат
      let body = trimmed.replace(/\r/g, '');
      // несколько записей в одной строке: "1: 2,3  2: 1,4" / "1:23 2:14"
      body = body.replace(/(\d{1,3}[аaб]?)\s*[:=]\s*([^\n]*?)(?=\s+\d{1,3}[аaб]?\s*[:=]|$)/g, (m, n, a) => '\n' + n + ': ' + a);

      const lines = body.split('\n');
      lines.forEach((lineRaw) => {
        let line = lineRaw.trim();
        if (!line) return;
        if (/^(#|\/\/)/.test(line)) return;
        line = line.replace(/^[•\-–—*]\s*/, '');
        line = line.replace(/^(вопрос|вопр\.?|q)\s*/i, '');
        const m = line.match(/^(\d{1,3}[аaбb]?(?:\.\d+)?)\s*(?:[).:\-–—=]|\s)\s*(.+)$/);
        if (!m) {
          if (/^\d+$/.test(line)) {
            result.problems.push('Строка без ответа: «' + line + '»');
          }
          return;
        }
        const numTok = normalizeNumToken(m[1]);
        const q = lookupQuestion(numTok, byPosition);
        if (!q) {
          result.unknownNums.push(numTok);
          return;
        }
        const parsedAns = parseAnswerTokens(m[2], q.options.length);
        if (!parsedAns.answers.length) {
          result.problems.push('№' + numTok + ': не удалось разобрать «' + m[2] + '»');
          return;
        }
        result.entries.push({ num: String(q.num), answers: parsedAns.answers, question: q });
      });

      return result;
    },
  };

  function lookupQuestion(token, byPosition) {
    const t = String(token).trim().toLowerCase().replace(/^№/, '').replace(/^вопрос\s*/, '');
    // явная позиция: "p92" или "поз.92"
    const posMatch = t.match(/^(?:p|поз\.?|позиция)\s*(\d+)$/);
    if (posMatch && byPos.has(parseInt(posMatch[1], 10))) return byPos.get(parseInt(posMatch[1], 10));
    if (byPosition && /^\d+$/.test(t) && byPos.has(parseInt(t, 10))) {
      return byPos.get(parseInt(t, 10));
    }
    if (byNum.has(t)) return byNum.get(t);
    const noZero = t.replace(/^0+/, '');
    if (byNum.has(noZero)) return byNum.get(noZero);
    // 58.2 → дубль 58
    if (/^\d+\.2$/.test(t)) {
      const q = byNum.get(t.replace(/\.2$/, 'а'));
      if (q) return q;
    }
    return null;
  }

  /* --------------------------------------------------------------- grading */

  function gradeQuestion(q, selected) {
    const answer = keyApi.forQuestion(q);
    const sel = [...new Set(selected)].sort((a, b) => a - b);
    const base = {
      selected: sel,
      answered: sel.length > 0,
      hasKey: !!answer,
      answer: answer ? answer.answers : null,
      source: answer ? answer.source : null,
      correct: null,
      hit: [],
      extra: [],
      missed: [],
      score: 0,
    };
    if (!answer) return base;
    const correctSet = new Set(answer.answers);
    const selSet = new Set(sel);
    base.hit = sel.filter((i) => correctSet.has(i));
    base.extra = sel.filter((i) => !correctSet.has(i));
    base.missed = answer.answers.filter((i) => !selSet.has(i));
    const recall = base.hit.length / answer.answers.length;
    const precision = sel.length ? base.hit.length / sel.length : 0;
    base.score = Math.max(0, Math.min(1, recall - (1 - precision)));
    if (state.settings.strict) {
      base.correct = sel.length === answer.answers.length && base.extra.length === 0;
    } else {
      base.correct = base.extra.length === 0 && recall >= 0.6;
    }
    return base;
  }

  /* -------------------------------------------------------------- progress */

  function progressOf(qid) {
    return state.progress[qid] || { attempts: 0, correct: 0, wrong: 0, streak: 0, last: null, lastAt: 0 };
  }

  // Интервальное повторение (js/review-schedule.js); без модуля прогресс пишется как раньше.
  const review = () => (typeof window !== 'undefined' && window.MedzoReview) || null;
  const reviewCache = new Map();

  function recordAttempt(q, isCorrect, selected) {
    const p = progressOf(q.id);
    const now = Date.now();
    // Срок следующего повтора считается по состоянию ДО этого ответа.
    if (review()) p.srs = review().next(p, !!isCorrect, now);
    p.attempts += 1;
    p.lastAt = now;
    p.lastSelected = Array.isArray(selected) ? selected.slice() : [];
    if (isCorrect) {
      p.correct += 1;
      p.streak = (p.streak || 0) + 1;
      p.last = 'correct';
    } else {
      p.wrong += 1;
      p.streak = 0;
      p.last = 'wrong';
    }
    state.progress[q.id] = p;
    if (window.AT && window.AT.game) window.AT.game.syncAchievements();
    save();
  }

  function mastery(q) {
    const p = progressOf(q.id);
    if (!p.attempts) return 'new';
    if (p.streak >= 2) return 'mastered';
    return 'learning';
  }

  const analytics = {
    progressOf,
    mastery,
    overall() {
      let attempts = 0;
      let correct = 0;
      let mastered = 0;
      let started = 0;
      QUESTIONS.forEach((q) => {
        const p = progressOf(q.id);
        attempts += p.attempts;
        correct += p.correct;
        if (p.attempts) started += 1;
        if (p.streak >= 2) mastered += 1;
      });
      return {
        attempts,
        correct,
        accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
        mastered,
        started,
        total: QUESTIONS.length,
        untouched: QUESTIONS.length - started,
      };
    },
    byTopic() {
      return TOPICS.map((t) => {
        const qs = dataset.topicQuestions(t.id);
        let attempts = 0;
        let correct = 0;
        let started = 0;
        let mastered = 0;
        qs.forEach((q) => {
          const p = progressOf(q.id);
          attempts += p.attempts;
          correct += p.correct;
          if (p.attempts) started += 1;
          if (p.streak >= 2) mastered += 1;
        });
        return {
          topic: t,
          total: qs.length,
          attempts,
          correct,
          started,
          mastered,
          accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
          coverage: qs.length ? Math.round((started / qs.length) * 100) : 0,
          mastery: qs.length ? Math.round((mastered / qs.length) * 100) : 0,
          keyed: qs.filter((q) => keyApi.has(q)).length,
        };
      });
    },
    mistakes() {
      return QUESTIONS.filter((q) => {
        const p = progressOf(q.id);
        return p.wrong > 0 && p.streak < 2;
      });
    },
    // «На сегодня»: вопросы текущей базы, чей срок повторения наступил.
    due(now) {
      return review() ? review().dueList(QUESTIONS, (q) => progressOf(q.id), now) : [];
    },
    // Дневная порция текущей базы: due — сколько повторить сегодня, queue — всего пора, backlog — ждут следующих дней.
    reviewSummary(now, opts) {
      if (!review()) return { due: 0, queue: 0, backlog: 0, reviewed: 0, tomorrow: 0, studied: 0, minutes: 0 };
      const out = review().plan(QUESTIONS, (q) => progressOf(q.id), now, opts);
      delete out.items;
      return out;
    },
    weakestTopics(limit) {
      return analytics
        .byTopic()
        .filter((t) => t.attempts > 0)
        .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
        .slice(0, limit || 3);
    },
  };

  // Закладки и заметки привязаны к ID вопроса и не влияют на ответы или прогресс.
  const annotations = {
    isFavorite(qid) { return !!(state.favorites && state.favorites[qid]); },
    toggleFavorite(qid) {
      if (!byId.has(qid)) return false;
      if (!state.favorites || typeof state.favorites !== 'object' || Array.isArray(state.favorites)) state.favorites = {};
      if (state.favorites[qid]) delete state.favorites[qid];
      else state.favorites[qid] = true;
      return save(true);
    },
    comment(qid) {
      const value = state.comments && state.comments[qid];
      return typeof value === 'string' ? value : '';
    },
    setComment(qid, text) {
      if (!byId.has(qid) || typeof text !== 'string') return false;
      if (!state.comments || typeof state.comments !== 'object' || Array.isArray(state.comments)) state.comments = {};
      if (text) state.comments[qid] = text.slice(0, 5000);
      else delete state.comments[qid];
      return save(true);
    },
  };

  // Портфель объединяет закладки, но сами данные остаются в своих базах.
  const portfolio = {
    allFavorites() {
      const modules = window.COLLOQUIUM_MODULES || { [COLLOQUIUM.id]: COLLOQUIUM };
      const groups = [];
      Object.keys(modules).forEach(id => {
        const module = modules[id];
        let saved;
        try { saved = id === COLLOQUIUM.id ? state : JSON.parse(localStorage.getItem(id === '1' ? 'anatomy-colloquium-v1' : 'anatomy-colloquium-v1-' + id) || '{}'); }
        catch (e) { return; }
        if (!saved || !saved.favorites || typeof saved.favorites !== 'object') return;
        const questions = (module.questions || []).filter(q => saved.favorites[q.id]).map(q => ({
          question: q,
          comment: saved.comments && typeof saved.comments[q.id] === 'string' ? saved.comments[q.id] : '',
        }));
        if (questions.length) groups.push({ module, questions });
      });
      return groups;
    },
    // Очередь повторения по всем базам: сколько вопросов пора повторить в каждой.
    reviewByModule(now) {
      const R = review();
      if (!R) return [];
      // Список баз берём из выбора базы: банки других баз подгружаются позже,
      // а для подсчёта достаточно сохранённого прогресса.
      const select = document.getElementById('colloquiumSelect');
      const options = select ? Array.from(select.options).map((o) => ({ id: o.value, text: o.textContent })) : [{ id: COLLOQUIUM.id, text: COLLOQUIUM.name || '' }];
      const t = typeof now === 'number' ? now : Date.now();
      return options.map(({ id, text }) => {
        let s;
        if (id === COLLOQUIUM.id) s = R.summary(state.progress, t);
        else {
          // Сохранения других баз бывают по сотне КБ, а экран тренировки
          // перерисовывается на каждый клик — парсим заново, только если
          // запись изменилась или прошла минута (сроки сдвигаются со временем).
          let raw;
          try { raw = localStorage.getItem(id === '1' ? 'anatomy-colloquium-v1' : 'anatomy-colloquium-v1-' + id); } catch (e) { return null; }
          const cached = reviewCache.get(id);
          if (cached && cached.raw === raw && Math.abs(t - cached.at) < 60000) s = cached.summary;
          else {
            let saved;
            try { saved = JSON.parse(raw || '{}'); } catch (e) { return null; }
            s = R.summary(saved && saved.progress, t);
            reviewCache.set(id, { raw, at: t, summary: s });
          }
        }
        const clean = String(text).replace(/^Стом\s*·\s*/, '');
        const label = (id.startsWith('stom-') ? 'Стом. ' : '') + (id.startsWith('credit-') ? 'Зачёт ' + clean.replace(/^Зачёт\s*·\s*/, '') : 'Коллоквиум ' + clean.split(' · ')[0]);
        return s.studied ? { id, label, current: id === COLLOQUIUM.id, ...s } : null;
      }).filter(Boolean);
    },
    removeFavorite(id, qid) {
      const modules = window.COLLOQUIUM_MODULES || { [COLLOQUIUM.id]: COLLOQUIUM };
      const module = modules[id];
      if (!module || !(module.questions || []).some(q => q.id === qid)) return false;
      if (id === COLLOQUIUM.id) return !annotations.isFavorite(qid) || annotations.toggleFavorite(qid);
      const key = id === '1' ? 'anatomy-colloquium-v1' : 'anatomy-colloquium-v1-' + id;
      try {
        const saved = JSON.parse(localStorage.getItem(key) || '{}');
        if (!saved || typeof saved !== 'object' || !saved.favorites || typeof saved.favorites !== 'object') return false;
        delete saved.favorites[qid];
        localStorage.setItem(key, JSON.stringify(saved));
        if (window.MedzoStudySync) window.MedzoStudySync.changed();
        return true;
      } catch (e) { return false; }
    },
  };

  /* --------------------------------------------------------------- sessions */

  function pickQuestions(opts) {
    const topicIds = opts.topicIds && opts.topicIds.length ? opts.topicIds : ['all'];
    let pool = [];
    topicIds.forEach((id) => {
      pool = pool.concat(dataset.topicQuestions(id));
    });
    const uniq = new Map();
    pool.forEach((q) => uniq.set(q.id, q));
    pool = [...uniq.values()];

    const scope = opts.scope || 'smart';
    if (scope === 'favorites') {
      pool = pool.filter((q) => annotations.isFavorite(q.id));
    } else if (scope === 'unseen') {
      pool = pool.filter((q) => progressOf(q.id).attempts === 0);
    } else if (scope === 'due') {
      // Дневная порция считается по всей базе (лимит — на день, а не на тему),
      // затем остаются вопросы выбранных тем. Порядок — приоритет порции.
      const R = review();
      if (!R) pool = [];
      else {
        const inPool = new Set(pool.map((q) => q.id));
        pool = R.plan(QUESTIONS, (q) => progressOf(q.id), Date.now(), { extra: !!opts.extra }).items.filter((q) => inPool.has(q.id));
      }
    }

    // «Только избранные» — фильтр поверх любого режима: очередь, порция
    // повторения и расписание считаются как обычно, остаются отмеченные.
    if (opts.favoritesOnly) pool = pool.filter((q) => annotations.isFavorite(q.id));

    if (opts.shuffle) pool = utils.shuffle(pool);

    if (scope === 'smart' && !opts.shuffle) {
      pool = utils.shuffle(pool).sort((a, b) => {
        const pa = progressOf(a.id);
        const pb = progressOf(b.id);
        // Ошибки → пора повторить → новые → в работе → закреплённые.
        const R = review(), now = Date.now();
        const weight = (p) => p.last === 'wrong' ? 0 : R && p.attempts && R.isDue(p, now) ? 1 : p.attempts === 0 ? 2 : p.streak >= 2 ? 4 : 3;
        const wa = weight(pa);
        const wb = weight(pb);
        if (wa !== wb) return wa - wb;
        return pa.attempts - pb.attempts;
      });
    }

    if (opts.limit && opts.limit > 0) pool = pool.slice(0, opts.limit);
    return pool.map((q) => q.id);
  }

  // Внутренние номера вариантов всегда соответствуют исходной базе и ключу.
  // Только отображаемый порядок записывается в сессию и не меняется при возврате к вопросу.
  function optionOrder(session, q) {
    const count = q.options.length;
    const identity = Array.from({ length: count }, (_, i) => i + 1);
    const saved = session && session.optionOrders && session.optionOrders[q.id];
    if (!Array.isArray(saved) || saved.length !== count ||
        saved.some(i => !Number.isInteger(i) || i < 1 || i > count) || new Set(saved).size !== count) return identity;
    return saved.slice();
  }

  // Обобщающие варианты вроде «все перечисленное» оставляем в исходном порядке.
  function optionsAreOrderDependent(q) {
    return q.options.some(text => /(?:вс[её]|ничего|ни\s+один)[^.!?]{0,40}перечислен|вышеперечислен|нижеперечислен|предыдущ(?:ий|ие|их)\s+(?:вариант|ответ)|(?:вариант|ответ)[а-я]*\s*(?:№|номер)\s*\d/i.test(text));
  }

  function startSession(config) {
    const mode = config.mode === 'exam' ? 'exam' : 'train';
    const ids = config.ids || pickQuestions(config);
    if (!ids.length) return null;
    const limitSeconds = mode === 'exam' && config.timerMinutes ? Math.round(config.timerMinutes * 60) : 0;
    const optionOrders = {};
    if (state.settings.shuffleAnswers) ids.forEach(id => {
      const q = byId.get(id);
      if (q && !optionsAreOrderDependent(q)) optionOrders[id] = utils.shuffle(Array.from({ length: q.options.length }, (_, i) => i + 1));
    });
    const session = {
      id: 's' + Date.now(),
      mode,
      scope: config.scope || 'smart',
      topicIds: config.topicIds && config.topicIds.length ? config.topicIds : ['all'],
      ids,
      optionOrders,
      index: 0,
      results: {},
      startedAt: Date.now(),
      elapsed: 0,
      limitSeconds,
      finished: false,
      selfCheck: false,
      label: config.label || '',
      sectionOf: config.sectionOf || null,
    };
    // Режим заучивания (js/memorize.js): карусель вопросов внутри сеанса тренировки.
    const M = window.MedzoMemorize;
    if (config.memorize && mode === 'train' && M) {
      session.memo = M.create(ids);
      session.index = ids.indexOf(session.memo.current);
    }
    state.session = session;
    save(true);
    return session;
  }

  // Повтор в режиме заучивания — с новым порядком вариантов, чтобы не запоминать позицию ответа.
  function reshuffleOptions(session, qid) {
    const q = byId.get(qid);
    if (!session || !q || optionsAreOrderDependent(q)) return;
    if (!session.optionOrders) session.optionOrders = {};
    session.optionOrders[qid] = utils.shuffle(Array.from({ length: q.options.length }, (_, i) => i + 1));
  }

  // Награда за выучивание в режиме заучивания — не чаще раза в день на вопрос.
  // Отметка хранится в записи прогресса и синхронизируется вместе с ней;
  // попытки, серия и интервалы повторения от неё не меняются.
  function markLearned(qid) {
    const p = state.progress[qid];
    if (!p) return false;
    const d = new Date(Date.now());
    const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (p.learnedOn === day) return false;
    p.learnedOn = day;
    save();
    return true;
  }

  function currentSession() {
    return state.session && !state.session.finished ? state.session : null;
  }

  function sessionQuestions(session) {
    return (session.ids || []).map((id) => byId.get(id)).filter(Boolean);
  }

  function sessionStats(session) {
    const qs = sessionQuestions(session);
    let answered = 0;
    let correct = 0;
    let self = 0;
    qs.forEach((q) => {
      const r = session.results[q.id];
      if (!r) return;
      if (r.self) self += 1;
      if (r.correct !== null && r.correct !== undefined) {
        answered += 1;
        if (r.correct) correct += 1;
      }
    });
    return {
      total: qs.length,
      answered,
      correct,
      wrong: answered - correct,
      accuracy: answered ? Math.round((correct / answered) * 100) : 0,
      self,
    };
  }

  /**
   * Проверяет ответы сессии перед подведением итогов.
   * В экзамене проверка отложенная: считаем всё сразу при завершении.
   */
  function gradeSession(session) {
    if (!session || session.graded) return 0;
    // В тренировке каждая попытка уже записана при проверке или пропуске.
    if (session.mode !== 'exam') {
      session.graded = true;
      save(true);
      return 0;
    }
    const qs = sessionQuestions(session);
    let graded = 0;
    qs.forEach((q) => {
      const answer = keyApi.forQuestion(q);
      if (!answer) return;                     // без ключа — остаётся самооценка
      let entry = session.results[q.id];
      const selected = entry && entry.selected ? entry.selected.slice() : [];
      const res = gradeQuestion(q, selected);
      if (!entry) {
        entry = session.results[q.id] = { selected: [], revealed: true, correct: null, self: false };
      }
      entry.gamePreviouslyMastered = (progressOf(q.id).streak || 0) >= 2;
      // Оценка хода для «Шахмат» — по истории до этого ответа (js/chess-moves.js).
      if (window.MedzoChess) entry.move = window.MedzoChess.classify({ before: progressOf(q.id), answers: answer.answers, selected });
      entry.correct = res.correct;
      entry.revealed = true;
      entry.self = false;
      entry.graded = true;
      recordAttempt(q, res.correct, selected);
      graded += 1;
    });
    if (window.AT.game) window.AT.game.awardExam(session, qs);
    session.graded = true;
    save(true);
    return graded;
  }

  function finishSession() {
    const session = state.session;
    if (!session) return null;
    session.finished = true;
    session.finishedAt = Date.now();
    const stats = sessionStats(session);
    const record = {
      id: session.id,
      mode: session.mode,
      scope: session.scope,
      label: session.label,
      date: session.finishedAt,
      startedAt: session.startedAt,
      total: stats.total,
      answered: stats.answered,
      correct: stats.correct,
      accuracy: stats.accuracy,
      duration: Math.round((session.finishedAt - session.startedAt) / 1000),
      topicIds: session.topicIds,
      selfCheck: stats.self > 0,
      assisted: !!(session.game && (session.game.hintsUsed || session.game.bonusUsed)),
    };
    if (session.memo && window.MedzoMemorize) {
      const memo = window.MedzoMemorize.stats(session.memo);
      record.memorize = true;
      record.learned = memo.learned;
      record.repeats = memo.repeats;
    }
    state.sessions.unshift(record);
    state.sessions = state.sessions.slice(0, MAX_SESSIONS);
    if (window.AT.game) window.AT.game.syncAchievements();
    save(true);
    return record;
  }

  function discardSession() {
    state.session = null;
    save(true);
  }

  function resetProgress() {
    // Валюта общая и не должна исчезать при сбросе отдельной базы.
    const walletPart = window.AT.game ? window.AT.game.ensure() : state.game;
    const coins = walletPart && walletPart.coins || 0;
    const cosmeticSpentApplied = walletPart && walletPart.cosmeticSpentApplied || 0;
    state.progress = {};
    state.sessions = [];
    state.session = null;
    state.game = { coins, cosmeticSpentApplied };
    if (window.AT.game) window.AT.game.ensure();
    save(true);
  }

  /* ------------------------------------------------------------------- api */

  window.AT = {
    utils,
    dataset,
    colloquium: COLLOQUIUM,
    keyApi,
    keyParser,
    gradeQuestion,
    recordAttempt,
    progressOf,
    analytics,
    annotations,
    portfolio,
    pickQuestions,
    optionOrder,
    examPlan,
    buildExam,
    startSession,
    reshuffleOptions,
    markLearned,
    currentSession,
    sessionQuestions,
    sessionStats,
    gradeSession,
    finishSession,
    discardSession,
    resetProgress,
    getState: () => state,
    save,
    saveSettings,
    flushPending,
    normalizeAnswers,
    lookupQuestion,
  };
})();
