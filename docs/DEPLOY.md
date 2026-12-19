# Выкладка Medzo

Фронтенд — GitHub Pages из ветки `main` (`https://disklay.github.io/disklay/`). Сервер — проект Supabase `pgkimwwxoxizlmncdevq` (регион ЕС): база PostgreSQL 17 и Edge Functions. Разработка и проверки описаны в [docs/DEVELOPMENT.md](DEVELOPMENT.md).

## Секреты

Задаются в Supabase → Project Settings → Edge Functions → Secrets (или `supabase secrets set …`). Шаблон — `.env.example`; файлы `.env*` в git не попадают.

| Переменная | Кому нужна | Назначение |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | всем функциям | Задаются Supabase автоматически. |
| `TELEGRAM_BOT_TOKEN` | всем, кроме promo | Проверка входа через Telegram, бот. Пока нет `MEDZO_SESSION_SECRET`, из токена выводится и ключ подписи сессий. |
| `MEDZO_SESSION_SECRET` | sync-функциям, credentials | Ключ подписи сессий, ≥ 32 символов (`openssl rand -base64 48`). Отвязывает сессии от токена бота: перевыпуск токена больше не разлогинивает всех. |
| `MEDZO_SESSION_LEGACY` | то же | `off` — перестать принимать сессии, подписанные ключом из токена бота. Ставить через 90 дней после ввода `MEDZO_SESSION_SECRET`. |
| `MEDZO_DEV_IDS` | medzo-study-sync | Telegram ID разработчиков через запятую. Не задан — режим разработчика выключен у всех (fail closed). |
| `MEDZO_STATS_ADMIN_TELEGRAM_ID` | medzo-feedback | Telegram ID администратора: сюда приходят уведомления «Сообщить об ошибке». Бот должен быть запущен этим аккаунтом (/start). |
| `MEDZO_FEEDBACK_CHAT_ID` | medzo-feedback | Необязательно. Отдельный чат или группа для уведомлений (ID группы начинается с `-100`); если задан — важнее `MEDZO_STATS_ADMIN_TELEGRAM_ID`. Нет обоих — сообщения только сохраняются в базе. |
| `MEDZO_BOT_INSTALL_KEY` | medzo-bot | Временный ключ (≥ 32 символов) для установки webhook; после установки удалить. |
| `MEDZO_PRIVATE_PROMO`, `MEDZO_FUTURE_PROMO` | medzo-promo | Личные промокоды. |

## Порядок выкладки

Всегда в этом порядке: **миграции → функции → фронтенд**. Новые функции вызывают новые функции базы, а новый фронтенд — новые действия функций; старые версии остаются совместимыми с новой схемой.

### 1. Миграции

Файлы в `supabase/migrations/` названы версиями, под которыми они записаны в `supabase_migrations.schema_migrations` прода (с декабря 2026 история репозитория и прода совпадает). Новая миграция — новый файл с текущей меткой времени UTC.

```bash
npm run test:sql                     # локально, на временном PostgreSQL 17
supabase link --project-ref pgkimwwxoxizlmncdevq
supabase db push --dry-run           # должен показать только новые файлы
supabase db push
```

Миграции должны быть идемпотентными или безопасными для повторного запуска (`create or replace`, `if not exists`) и не удалять сигнатуры, которые вызывает уже развёрнутый код.

Частая синхронизация (get/put учёбы, устных билетов, миологии) идёт не через Edge Functions, а напрямую в REST API: `rpc/medzo_sync_get` и `rpc/medzo_sync_put` с публичным ключом `sb_publishable_…` (он в `js/study-sync.js`, это не секрет). Только эти две функции открыты роли `anon`; сессию они проверяют по `medzo_study_sessions`, как `requireLiveSession`. Таблицы закрыты. Пока миграции `…_medzo_direct_sync.sql` нет в базе, клиент получает 404 и до перезагрузки ходит через функции, так что порядок выкладки не важен. Старые функции get/put остаются для старых клиентов и токенов без `sid`.

### 2. Edge Functions

```bash
npm run check:functions              # сборка актуальна
supabase functions deploy medzo-study-sync
supabase functions deploy medzo-credentials   # entrypoint = bundle.js (config.toml)
supabase functions deploy medzo-oral-sync
supabase functions deploy medzo-myology-sync
supabase functions deploy medzo-promo
supabase functions deploy medzo-bot
supabase functions deploy medzo-feedback
```

После выкладки — `npm run smoke:functions` (см. «Проверка после выкладки»).

`verify_jwt = false` у всех функций задан в `supabase/config.toml`: функции сами проверяют подписи Telegram и сессии Medzo. `medzo-credentials` выкладывается **собранным** `bundle.js`; загрузчик с GitHub (`deploy-loader.js`) удалён, сборка больше не зависит от доступности GitHub при холодном старте.

### 3. Фронтенд

```bash
npm run version:bump && npm run check
git commit -am "Версия …" && git push   # после merge в main GitHub Pages обновится сам
```

Открытые вкладки увидят «Доступна новая версия» и обновятся по кнопке.

### Бот

Webhook ставится отдельно, один раз, с временным ключом:

```bash
supabase secrets set MEDZO_BOT_INSTALL_KEY="$(openssl rand -hex 32)"
curl -X POST "$SUPABASE_URL/functions/v1/medzo-bot" \
  -H "x-medzo-install-key: <ключ>" -H 'content-type: application/json' -d '{"action":"install"}'
supabase secrets unset MEDZO_BOT_INSTALL_KEY
```

Функция откажется (409), если у бота уже стоит чужой webhook. Секрет webhook выводится из токена бота: после перевыпуска токена установку нужно повторить.

## Выкладка изменений декабря 2026 (ревью) — выполнена 2026-12-04

Что сделано в проде `pgkimwwxoxizlmncdevq` (около 19:00 UTC, в порядке выкладки):

1. Миграция `20261204185813_medzo_hardening.sql` (в репозитории файл переименован под версию, которую записал прод; раньше назывался `20261203120000_…`):
   - лимиты входа v2 по обезличенному ключу клиента; успешный вход сбрасывает счётчик; общий счётчик больше не блокирует;
   - `medzo_delete_account_data` — удаление облачных данных самим пользователем;
   - рейтинг ограничен 30 очками за каждый верный ответ (максимум с прежним усилением ×2);
   - `medzo_dev_all_ratings` без Telegram ID.
   Прежние сигнатуры сохранены. Тела всех семи SQL-функций в проде побайтно совпадают с файлом (сверка `md5(prosrc)`), права — только у `service_role`.
2. Секрет `MEDZO_SESSION_SECRET` (64 символа, случайный) добавлен. `MEDZO_DEV_IDS` уже был задан с 2026-11-22 и не менялся.
3. Выложены все шесть функций из собранных файлов (`index.js`, для credentials — `bundle.js`), у всех `verify_jwt = false`: medzo-study-sync v23, medzo-credentials v10, medzo-oral-sync v6, medzo-myology-sync v4, medzo-promo v9, medzo-bot v18.
4. Функция `medzo-auth-probe` удалена.
5. Фронтенд уже был в `main` (PR #67).

Осталось вручную:

- **Разработчику — один раз выйти и войти снова**: признак `dev` теперь приходит с сервера при входе, старая сессия его не содержит.
- **После 2027-03-04** (90 дней): `supabase secrets set MEDZO_SESSION_LEGACY=off` — перестать принимать сессии, подписанные ключом из токена бота. До этого старые сессии работают, новые подписываются `MEDZO_SESSION_SECRET`.

## Выкладка обратной связи — выполнена 2026-12-04

Порядок важен: сначала миграция, потом функция (иначе `submit` отвечает 503).

1. Миграция `20261204212204_medzo_feedback.sql` (версию назначил прод, файл переименован под неё): таблица `medzo_feedback` с RLS, RPC `medzo_feedback_submit` с лимитами, `medzo_delete_account_data` обезличивает сообщения. Тела SQL-функций сверены с файлом по `md5(prosrc)`, доступ только у `service_role`.
2. Новая функция `medzo-feedback` v1, `verify_jwt = false`.
3. Фронтенд — после мержа PR (форма в вопросах, в настройках и в подвале; входящие — в админ-панели, действия `list`/`resolve`).

Уведомления приходят в Telegram на `MEDZO_STATS_ADMIN_TELEGRAM_ID` (или в `MEDZO_FEEDBACK_CHAT_ID`, если задан). Бот может писать только тем, кто сам нажал у него /start; если уведомление не дошло, сообщение всё равно сохранено, в ответе `notified: false`.

## Ключ клиента по cf-connecting-ip — выложено 2026-12-19

PR #107. Выложены только функции, которые вызывают `clientKey`: medzo-feedback v3 и medzo-credentials v14 (`bundle.js`), `verify_jwt = false`. Остальные пять функций содержат тот же общий блок, но `clientKey` не используют — поведение у них не меняется, обновятся при следующей выкладке. Миграций нет. После выкладки дымовая проверка (`smoke-functions.yml`) прошла.

## Проверка после выкладки

```bash
npm run smoke:functions
```

Скрипт `scripts/smoke-functions.mjs` шлёт в прод только безопасные запросы (CORS, чужой Origin, битый JSON, запросы без сессии и с поддельной сессией, публичные `config`/`challenge`/`histology-get`, неверный промокод, webhook без секрета) и падает на любом ответе 5xx или неожиданном статусе. Ничего не пишет в базу и не расходует лимиты входа. В GitHub Actions та же проверка — workflow «Prod Edge Functions smoke»: запускается вручную (Run workflow) и в PR, которые меняют `supabase/**`.

## Пауза бесплатного проекта

Supabase ставит бесплатный проект на паузу, если за неделю в базу почти не было запросов (каникулы, время после коллоквиумов). Workflow «Supabase keep-alive» (`scripts/keep-alive.mjs`, `npm run keep-alive`) каждые 4 часа делает один запрос к базе без записи (~180 в месяц; Supabase просит «несколько запросов в день», а GitHub иногда пропускает запуски по расписанию): `medzo_sync_get` с публичным ключом и заведомо чужой сессией. Красный запуск — проект уже на паузе (HTTP 540): панель Supabase → Resume project; данные при паузе сохраняются. GitHub отключает расписание, если в репозитории 60 дней не было коммитов, — тогда включить workflow заново во вкладке Actions.

## Откат

- Функции: повторно выложить предыдущий коммит (`git checkout <commit> -- supabase/functions && supabase functions deploy …`).
- Фронтенд: revert в `main` и `npm run version:bump`, иначе service worker оставит новую версию.
- Миграции не откатываются автоматически. `20261204185813_medzo_hardening.sql` добавляет функции и заменяет тела существующих; единственное изменение формы — `medzo_dev_all_ratings` отдаёт `account_ref` вместо `user_id` (старая панель разработчика покажет «Участник» вместо ID). Остальной старый код с ней совместим.

## Данные и приватность

- Все таблицы с включённым RLS, доступ только у `service_role` через функции `SECURITY DEFINER`; `anon` и `authenticated` прав не имеют (проверяет `npm run test:sql`).
- Пользователь может сам удалить облачные данные: Профиль → «Удалить данные из облака». Удаляются снимки и история, оценки, фото, участие в рейтинге и все сессии; аккаунт с паролем удаляется вместе с пользователем Supabase Auth.
- Обратная связь (`medzo_feedback`): текст, экран, база и номер вопроса, тип аккаунта отправителя и обезличенный хэш IP (только для лимитов: 5 сообщений за 10 минут и 20 за сутки с одного клиента, 300 в час всего). Telegram ID отправителя не показывается ни в админ-панели, ни в уведомлении; при удалении данных аккаунта сообщения обезличиваются (текст остаётся).
- Ключ клиента для лимитов (вход, регистрация, обратная связь) — `sha256('medzo-client/v1:' + адрес)`, первые 32 символа; сам адрес не хранится. Адрес берётся из `cf-connecting-ip` (его ставит Cloudflare перед Supabase, клиент подделать не может), и только если его нет — из первого адреса `x-forwarded-for`, затем `x-real-ip`. IPv6 считается по сети `/64` (у одного абонента обычно вся сеть), `::ffff:a.b.c.d` — как IPv4. Для IPv4 ключ совпадает с прежним, поэтому счётчики при выкладке не сбрасываются.
- В режиме разработчика видны только обезличенные ссылки (`u_…`); имена и фото — только у тех, кто сам вступил в рейтинг.
