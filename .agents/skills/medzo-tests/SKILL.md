---
name: medzo-tests
description: Use when writing, running or fixing tests in Medzo. Explains the jsdom behaviour harness (bootApp), source-regex tests that break on refactors, real localStorage keys, cross-realm arrays, timing, and what to do when Chromium for audits is unavailable. Complements the generic testing skill.
---

# Medzo: тесты

Общие правила выбора проверок — в скилле `testing`. Здесь — особенности именно этого репозитория.

## Виды тестов

| Что | Где | Как запускать |
|---|---|---|
| Модульные (`node:test`) | `tests/*.test.js` | `node --test tests/<файл>` или `npm test` |
| Поведенческие (jsdom, весь `index.html`) | `tests/behaviour-*.test.js` | так же, браузер не нужен |
| SQL-миграции | `scripts/check-migrations.mjs` | `npm run test:sql` (временный PostgreSQL 17, без сети) |
| Браузерные аудиты (Playwright) | `scripts/audit-*.cjs` | `npm run audit [-- слово]`, нужен Chromium |

`npm test` целиком идёт около 2 минут. Давай команде таймаут с запасом (`timeout 400 npm test`). Для итерации запускай один файл.

## Поведенческий тест

Помощник — `tests/helpers/app-dom.cjs`, подробный пример — `docs/DEVELOPMENT.md` («Поведенческие тесты»). Коротко:

```js
const app = await bootApp({ hash: '#/anatomy-skills', storage: { 'anatomy-colloquium-selected': '1' } });
try {
  await app.waitFor(() => app.$('[data-ps="start"]:not([disabled])'), { message: 'кнопка «Начать»' });
  app.click('[data-ps="start"]');
  assert.deepEqual(app.errors, []);
} finally { app.close(); }
```

- Всегда закрывай приложение в `finally`.
- Картинки и шрифты не грузятся: проверяй `src` и атрибуты, а не пиксели и размеры.
- Сеть кроме `/functions/v1/<имя>` падает. Заглушки функций передавай через `functions: {...}`.
- Массивы из страницы принадлежат другому realm: перед `assert.deepEqual` оборачивай в `Array.from`.
- Ленивые разделы грузятся асинхронно: жди элемент через `app.waitFor`, а не сразу после `bootApp`.
- Модули, которые сами по себе — чистые функции или данные, проще проверять без jsdom: `new Function('window', fs.readFileSync(file, 'utf8'))(window)` (см. `tests/behaviour-anatomy-skills-photos.test.js`, `tests/behaviour-myology-atlas.test.js`).

## Ключи localStorage — бери настоящие

Неверный ключ в `storage` не даст ошибку: тест просто запустится с пустым состоянием и может проверять не то. Ищи ключ в коде (`grep -n "v1'" js/<модуль>.js`). Частые:

- `anatomy-colloquium-selected` — выбранная база (`'1'`, `'2'`, `'3'`, …);
- `anatomy-practical-skills-1-v1`, `anatomy-practical-skills-3-v1` — навыки 1 и 3 коллоквиума;
- `medzo-myology-skills-v1` — состояние навыков миологии (избранное, заметки, сессия), `medzo-myology-practice-v1` — их оценки (синхронизируются);
- `anatomy-oral-1-v1` — оценки билетов и карточек 1 коллоквиума;
- `medzo-anatomy-tickets-v1`, `medzo-myology-tickets-v1` — последний открытый билет (только устройство).

## Тесты, которые читают исходники регулярками

Многие тесты делают `fs.readFileSync('js/…')` и `assert.match(src, /…/)`, то есть проверяют текст кода, а не поведение. Узкий рефакторинг ломает их без реальной регрессии. Найти такие: `grep -l "readFileSync" tests/*.js`. Особенно часто задевают:

- `tests/focus-mode.test.js` — роутер и фокус-режим (`js/app.js`, `js/focus-mode.js`);
- `tests/behaviour-myology-atlas.test.js` — фрагменты `js/image-zoom.js` (например, строка с `markButton.hidden`);
- `tests/anatomy-skills.test.js`, `tests/csp.test.js`, `tests/sw.test.js`, `tests/version-fresh.test.js`.

Если такой тест упал после твоей правки:
1. Убедись, что поведение действительно сохранено.
2. Обнови регулярку так, чтобы она проверяла тот же смысл, а не удаляй assertion.
3. Скажи об этом в отчёте.

## Браузерные аудиты

Нужен Chromium (`npx playwright-core install chromium` или `CHROMIUM_PATH=…`, см. `docs/DEVELOPMENT.md`). В песочнице агента его часто нет, а скачать нельзя. Тогда аудит — **BLOCKED**, а не PASS: так и пиши в отчёте и предложи пользователю проверить вручную или в CI (аудиты идут в CI для каждого PR).

Упавший аудит чини. Если сразу нельзя — добавь его в `scripts/audits-known-broken.txt` с причиной и скажи об этом.

## Новый функционал — новый тест

- Данные (json/js): целостность — ссылки на существующие id, файлы на месте, координаты в долях `[0, 1]`.
- Поведение: поведенческий тест на основной сценарий и один-два граничных.
- Менял общий модуль (`js/image-zoom.js`, `js/tickets-view.js`, движок навыков) — прогони тесты всех его пользователей: `grep -l "<имя модуля>" tests/*.js`.
