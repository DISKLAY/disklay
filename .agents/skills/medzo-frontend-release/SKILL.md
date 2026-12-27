---
name: medzo-frontend-release
description: Use whenever a change touches files the browser loads (index.html, js/, css/, sw.js, assets used offline) and before committing or opening a PR. Covers the cache version bump, .cache-fingerprint, PRECACHE in sw.js, the bot version-bump PR, files that must never be committed, and the checks to run.
---

# Medzo: выпуск изменений фронтенда

Сайт — статическое PWA на GitHub Pages из `main`, без сборки. Браузер и service worker кэшируют файлы по меткам `?v=` и имени кэша `VERSION` в `sw.js`. Если версию не поднять, пользователи останутся на старом коде.

## Перед коммитом

1. **Новый файл, нужный офлайн или при первом запуске** (скрипт, стиль, данные), добавь в `PRECACHE` в `sw.js` рядом с соседями: `'./js/имя.js?v=<текущая версия>'`. `tests/sw.test.js` проверит, что файл существует. Тяжёлые ленивые модули и картинки в `PRECACHE` обычно не кладут, они попадают в runtime-кэш (лимит 120 записей).
2. **Ссылки на новый файл** в `index.html` или в ленивом загрузчике `js/app.js` пиши сразу с текущей меткой `?v=…`. Её значение — `const VERSION` в `sw.js`.
3. **Подними версию:** `npm run version:bump`. Скрипт меняет `VERSION` и все `?v=` в `index.html`, `sw.js`, `js/**`, `css/**` и пересчитывает `.cache-fingerprint`. Метки вручную не правь.
4. **Закоммить `.cache-fingerprint`** вместе с остальным: это sha256 файлов `PRECACHE` и `sw.js`. Без него `npm run check:fresh` после мержа будет считать версию устаревшей.
5. **Проверки** (подробности — скилл `medzo-tests`):
   - `npm run check:version`, `npm run check:syntax` — быстро;
   - `npm test` — около 2 минут, запускай с запасом по таймауту (`timeout 400 npm test`);
   - `npm run check` — всё вместе, кроме SQL и аудитов.

Если версию в PR не поднять, после мержа workflow «Версия кэша» (`.github/workflows/`) сам откроет PR `automation/version-bump-*`. Он не мержится автоматически. Проще поднять версию в своём PR.

Формат версии — `ГГГГММДД-N`, дата берётся из часов машины. В песочнице часы могут не совпадать с реальной датой, это нормально: важно только, что версия меняется.

## Что никогда не коммитить

- `screens/`, `.arena/`, скриншоты аудитов (`audit-*.png`), `test-results/`, `playwright-report/`.
- Исходные PDF, архивы и фото, присланные пользователем, если их не просили положить в репозиторий. В репозиторий идут только готовые ресурсы (`assets/**/*.webp`) и данные (`js/*-data.js`).
- `.env*` (кроме `.env.example`), ключи, токены, выгрузки из прода.
- Временные рабочие файлы (`/tmp/...`, `*.tmp`, черновые json разметки).

Добавляй файлы явным списком (`git add путь …`), а не `git add -A`. Перед коммитом посмотри `git status --short`.

## Ветки и PR

- Работай в своей ветке, в `main` не коммить (`AGENTS.md`).
- Перед новой работой проверь, не слит ли уже PR этой ветки: `gh pr view <N> --json state`. Если слит, новые коммиты в `main` не попадут — нужен новый PR с той же ветки. Перед этим подтяни `main`: `git fetch origin && git merge --ff-only origin/main` (или обычный merge, если ff невозможен).
- `gh pr edit` может падать с ошибкой GraphQL про Projects (classic). Тогда меняй описание через REST: `gh api -X PATCH repos/<owner>/<repo>/pulls/<N> -F body=@файл.md`.
- Мерж PR — только по прямой просьбе пользователя (`pull-request`).

## Чек-лист

- [ ] Новые файлы есть в `PRECACHE`/загрузчике с текущей `?v=`.
- [ ] `npm run version:bump` выполнен, `.cache-fingerprint` в коммите.
- [ ] `npm test` прошёл, точное число тестов указано в отчёте.
- [ ] В коммите нет `screens/`, `.arena/`, исходников пользователя и секретов.
- [ ] В `docs/README.md` или `docs/DEVELOPMENT.md` описано новое поведение, если оно заметно пользователю или разработчику.
