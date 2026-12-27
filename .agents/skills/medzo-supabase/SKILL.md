---
name: medzo-supabase
description: Use when changing anything under supabase/ (migrations, Edge Functions, shared server code, config) or when asked to deploy, apply migrations, or read production data. Covers migration naming and idempotency, test:sql, the shared-code build step, deploy order, the production project, and which actions require explicit user permission.
---

# Medzo: Supabase (база и функции)

Сервер — проект Supabase `pgkimwwxoxizlmncdevq` (ЕС): PostgreSQL 17 с RLS и Edge Functions на Deno. Полное описание — `docs/DEPLOY.md` (выкладка, секреты, откат) и `docs/DEVELOPMENT.md` (общий код, коды ответов).

## Границы полномочий

Без отдельного явного разрешения пользователя на конкретное действие **нельзя**:

- применять миграции к продовой базе (`supabase db push`, `apply_migration` через коннектор);
- выкладывать Edge Functions (`supabase functions deploy`, `deploy_edge_function`);
- менять секреты, настройки Auth, RLS-политики в проде;
- писать, править или удалять данные в продовых таблицах, в том числе «чтобы проверить».

Чтение (список функций и миграций, логи, `select` без персональных данных) допустимо, если оно нужно для задачи. Персональные данные пользователей (Telegram ID, имена, фото, прогресс) в отчёты и чат не выводи.

Если доступен коннектор Supabase, это тот же прод. К его вызовам применяются те же правила.

## Миграции

- Новый файл: `supabase/migrations/<UTC YYYYMMDDHHMMSS>_medzo_<что>.sql`. Имена совпадают с историей прода, существующие файлы не переименовывай и не правь.
- Миграции идемпотентны: `create or replace`, `if not exists`, `drop … if exists`. Сигнатуры функций, которые вызывает уже развёрнутый код, не удаляй.
- RLS включён на всех таблицах. Для `anon` и `authenticated` таблицы закрыты, доступ — через функции `security definer` с проверкой сессии. Открыты `anon` только `medzo_sync_get` / `medzo_sync_put`. Не ослабляй это ради удобства.
- Проверка: `npm run test:sql` — временный PostgreSQL 17, сеть и Supabase не нужны. Новую функцию базы покрой там же (`scripts/check-migrations.mjs`).

## Edge Functions

- Общий код — только в `supabase/functions/_shared/medzo-common.js`. Затем `npm run build:functions`: код встраивается между маркерами `// <medzo-shared>` в каждую функцию и собирается в `medzo-credentials/bundle.js`. Правки внутри маркеров в `index.js` затрутся.
- `npm run check:functions` и `tests/functions-shared.test.js` падают, если сборка устарела.
- `verify_jwt = false` у всех функций (`supabase/config.toml`): функции сами проверяют подпись Telegram и сессию Medzo. Не убирай эти проверки.
- Коды ответов и их обработка клиентом — таблица в `docs/DEVELOPMENT.md`. Новые ошибки отдавай через `errorResponse`.
- Тесты: `tests/medzo-*.test.js`, `tests/study-sync-server.test.js`. После выкладки (с разрешения) — `npm run smoke:functions`.

## Порядок выкладки

Всегда **миграции → функции → фронтенд**. Новые функции вызывают новые функции базы, новый фронтенд — новые действия функций. Каждый шаг должен быть совместим со старой версией следующего. Подробности и команды — `docs/DEPLOY.md`.

Если в задаче есть и клиент, и сервер:
1. Подготовь всё в ветке.
2. Проверь `npm run test:sql`, `npm run check`.
3. Опиши пользователю, что и в каком порядке выкладывать.
4. Сам выкладывай только после его явного «да» на каждый шаг.

## Секреты

- Список — `.env.example` и таблица в `docs/DEPLOY.md`. Значения никогда не печатай и не коммить.
- Публичный ключ `sb_publishable_…` в `js/study-sync.js` — не секрет.
- `MEDZO_DEV_IDS` не задан — режим разработчика выключен у всех (fail closed). Не меняй это поведение.

## Синхронизация

Белые списки ключей снимков продублированы в клиенте, функциях и SQL. Порядок их изменения — в скилле `medzo-study-sync`.
