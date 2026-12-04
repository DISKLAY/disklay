# Разработка Medzo

Пути указаны относительно корня репозитория. Описание возможностей приложения — в [docs/README.md](README.md), выкладка сервера и секреты — в [docs/DEPLOY.md](DEPLOY.md).

## Требования

- Node.js ≥ 22 (CI проверяет 22 и 24). Для приложения сборка не нужна, `npm ci` ставит только инструменты разработки: `embedded-postgres` и `pg` (проверка миграций), `playwright-core` (браузерные аудиты).
- Python 3.10+ — только для скриптов импорта материалов из PDF (`scripts/*.py`):

  ```bash
  python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
  ```

## Команды

| Команда | Что делает |
| --- | --- |
| `npm run serve` | Статический сервер на `http://127.0.0.1:8001/` (`PORT=…` меняет порт). |
| `npm test` | Все модульные тесты (`node --test`, папка `tests/`). |
| `npm run test:sql` | Применяет все миграции к временному PostgreSQL 17 и проверяет функции базы: права, лимиты входа, удаление данных, подсчёт рейтинга. Сеть и Supabase не нужны. |
| `npm run build:functions` | Встраивает общий серверный код в Edge Functions и собирает `medzo-credentials/bundle.js`. |
| `npm run check:functions` | Код 1, если сборка функций устарела. |
| `npm run version:bump` | Поднимает версию фронтенда (имя кэша в `sw.js` и все метки `?v=`). |
| `npm run check:version` | Код 1, если метки `?v=` разошлись. |
| `npm run check:syntax` | `node --check` для всего JS; функции — ещё и как ES-модули. |
| `npm run check` | Всё перечисленное выше, кроме SQL и аудитов. |
| `npm run audit [-- слово…]` | Браузерные аудиты `scripts/audit-*.cjs` в настоящем Chromium. |

## Структура

- `index.html`, `css/`, `js/` — приложение (без сборки, обычные скрипты).
  - `js/data/*.js` — базы вопросов; `js/modules.js` выбирает банк, `js/bank-loader.js` подгружает остальные.
  - `js/core.js` — состояние и проверка ответов; `js/game.js` — награды; `js/views-*.js` — экраны.
  - `js/study-sync.js` — вход и синхронизация с облаком; `js/study-sync-engine.js` — протокол ревизий.
  - `js/sw-register.js` — регистрация service worker и полоса «Доступна новая версия».
- `sw.js` — service worker (см. ниже).
- `supabase/functions/` — Edge Functions (Deno), `supabase/migrations/` — схема базы, `supabase/config.toml` — настройки CLI.
- `scripts/` — сборка, проверки, аудиты и импорт материалов.
- `tests/` — тесты `node:test`.

## Общий серверный код

Edge Functions разворачиваются одним файлом, поэтому общий код хранится в `supabase/functions/_shared/medzo-common.js` и **встраивается** в каждую функцию между маркерами `// <medzo-shared>` и `// </medzo-shared>`. Там подписи и сессии (`sessionKeys`, `verifySession`), чтение тела с ограничением (`readJson`), CORS, ключ клиента для лимитов, единая обработка ошибок (`errorResponse`) и проверка прав разработчика (`isDev`).

- Меняйте только `_shared/medzo-common.js`, затем выполните `npm run build:functions`. Правки внутри маркеров в `index.js` затрутся.
- `medzo-credentials/bundle.js` — генерируемый файл: начало `medzo-study-sync/index.js` (общий код и действия синхронизации) плюс модули `core`, `database`, `gotrue`, `session`, `handler`, `index`. Его и выкладывают в прод.
- `tests/functions-shared.test.js` и шаг CI `check:functions` не дадут закоммитить устаревшую сборку.

### Коды ответов функций

| Код | Когда | Клиент (`js/study-sync.js`) |
| --- | --- | --- |
| 400 `invalid_input` | Битый JSON, неизвестное действие, неверные данные | `invalid`: данные отклонены, повтор не поможет |
| 401 `request_failed` / `unauthorized` | Подпись, срок или сессия недействительны | `auth` — нужен повторный вход; для входа — `rejected` |
| 403 `forbidden` | Нет прав (режим разработчика, чужой origin) | `forbidden` |
| 409 `changed` | Ревизия устарела | `changed` — повторная проверка |
| 413 / 429 | Слишком большой запрос / лимит попыток | `too_large` / `rate_limited` |
| 502 `upstream_failed` | Недоступен Telegram (JWKS) | `unavailable` — повтор позже |
| 503 `unavailable` | Недоступна база или Supabase Auth | `unavailable` |
| 500 `internal_error` | Ошибка в коде (пишется в лог функции) | `server` |

## Service worker и версии

- Предзагрузка атомарна (`cache.addAll`): если хоть один файл из `PRECACHE` не скачался, новая версия не устанавливается и остаётся старая.
- Новая версия ждёт: страница показывает «Доступна новая версия» и активирует её по кнопке, после чего вкладки перезагружаются. Старый код никогда не работает поверх новых файлов.
- Навигация к PDF и прочим файлам не перехватывается (раньше на неё отдавался `index.html`). Range-запросы идут мимо кэша. Кэш статики ограничен 120 записями.
- **Перед каждой выкладкой фронтенда** выполните `npm run version:bump`: скрипт меняет `VERSION` в `sw.js` и все `?v=` одновременно. Вручную метки не правьте.
- Новый файл, нужный офлайн, добавьте в `PRECACHE` — `tests/sw.test.js` проверит, что он существует.

## Content-Security-Policy

CSP задана в `<meta>` в `index.html`: свои скрипты и `https://telegram.org`, запросы — только к своему проекту Supabase. Инлайн-скриптов и обработчиков `on…=` быть не должно (проверяет `tests/csp.test.js`). Новому внешнему ресурсу нужна запись в CSP. Ссылки из данных выводите через проверку схемы (см. `safeUrl` в `js/views-teacher-reviews.js`): `esc()` не защищает от `javascript:`.

## Браузерные аудиты

`npm run audit` поднимает `scripts/serve.cjs` на свободном порту, передаёт адрес через `AUDIT_BASE_URL` и по очереди запускает каждый `scripts/audit-*.cjs`. Нужен Chromium:

```bash
npx playwright-core install chromium          # или
CHROMIUM_PATH=/путь/к/chrome npm run audit -- profile leaderboard
```

Аудиты запускают отдельные чистые профили браузера; те, что проверяют вход и синхронизацию, подменяют запросы к Supabase, поэтому секреты не нужны. В CI они выполняются для pull request отдельной задачей.

21 из 29 аудитов написаны под прежнюю разметку и падают и на `main`; они перечислены в `scripts/audits-known-broken.txt` и по умолчанию пропускаются (`npm run audit -- --all` запустит всё). Починили аудит — удалите его из списка, и CI начнёт его проверять. Запустить один аудит вручную: `npm run serve`, затем `node scripts/audit-mobile-layout.cjs` (адрес по умолчанию — `http://127.0.0.1:8001/`).

## Переменные окружения

Функциям нужны секреты из [docs/DEPLOY.md](DEPLOY.md#секреты); полный список — `.env.example`. Тестам секреты не нужны: они передают фиктивные значения.

## Импорт материалов

Скрипты `scripts/import_*.py` воспроизводимо переносят вопросы, атлас и теорию из предоставленных PDF; примеры запуска — в комментариях в начале каждого файла. `scripts/import_teacher_reviews.cjs отзывы.csv` пересобирает `js/teacher-reviews-data.js` и пропускает только https-ссылки.
