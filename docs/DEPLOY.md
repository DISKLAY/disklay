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

### 2. Edge Functions

```bash
npm run check:functions              # сборка актуальна
supabase functions deploy medzo-study-sync
supabase functions deploy medzo-credentials   # entrypoint = bundle.js (config.toml)
supabase functions deploy medzo-oral-sync
supabase functions deploy medzo-myology-sync
supabase functions deploy medzo-promo
supabase functions deploy medzo-bot
```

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

## Выкладка изменений декабря 2026 (ревью)

1. `supabase db push` — миграция `20261203120000_medzo_hardening.sql`:
   - лимиты входа v2 по обезличенному ключу клиента; успешный вход сбрасывает счётчик; общий счётчик больше не блокирует;
   - `medzo_delete_account_data` — удаление облачных данных самим пользователем;
   - рейтинг ограничен 30 очками за каждый верный ответ (максимум с прежним усилением ×2);
   - `medzo_dev_all_ratings` без Telegram ID.
   Прежние сигнатуры сохранены, развёрнутые функции продолжают работать.
2. `supabase secrets set MEDZO_SESSION_SECRET="$(openssl rand -base64 48)"` и `MEDZO_DEV_IDS=<ID разработчиков>` (без него режим разработчика выключится).
3. Выложить все шесть функций (см. выше).
4. Выложить фронтенд. Разработчику нужно один раз выйти и войти снова: признак `dev` теперь приходит с сервера при входе.
5. Через 90 дней: `supabase secrets set MEDZO_SESSION_LEGACY=off`.
6. Удалить устаревшую функцию `medzo-auth-probe` (её нет в репозитории, клиент её не вызывает): `supabase functions delete medzo-auth-probe`.

## Откат

- Функции: повторно выложить предыдущий коммит (`git checkout <commit> -- supabase/functions && supabase functions deploy …`).
- Фронтенд: revert в `main` и `npm run version:bump`, иначе service worker оставит новую версию.
- Миграции не откатываются автоматически. `20261203120000_medzo_hardening.sql` добавляет функции и заменяет тела существующих; единственное изменение формы — `medzo_dev_all_ratings` отдаёт `account_ref` вместо `user_id` (старая панель разработчика покажет «Участник» вместо ID). Остальной старый код с ней совместим.

## Данные и приватность

- Все таблицы с включённым RLS, доступ только у `service_role` через функции `SECURITY DEFINER`; `anon` и `authenticated` прав не имеют (проверяет `npm run test:sql`).
- Пользователь может сам удалить облачные данные: Профиль → «Удалить данные из облака». Удаляются снимки и история, оценки, фото, участие в рейтинге и все сессии; аккаунт с паролем удаляется вместе с пользователем Supabase Auth.
- В режиме разработчика видны только обезличенные ссылки (`u_…`); имена и фото — только у тех, кто сам вступил в рейтинг.
