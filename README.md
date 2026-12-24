# Мой твинк: https://github.com/D1sklay

# Medzo

Тренажёры по анатомии и гистологии для студентов-медиков: тесты по базам коллоквиумов и зачётов, атлас и тренировка структур по гистологии, устная подготовка, миология, награды и синхронизация между устройствами.

**Сайт:** https://disklay.github.io/disklay/ · **Бот:** Telegram Mini App

## Быстрый старт

```bash
npm ci            # инструменты разработки; приложению сборка не нужна
npm run serve     # http://127.0.0.1:8001/
npm test
```

## Документация

- [docs/README.md](docs/README.md) — возможности приложения, базы вопросов, ключи, гистология, награды.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — структура, команды, общий серверный код, service worker, CSP, аудиты.
- [docs/DEPLOY.md](docs/DEPLOY.md) — секреты, порядок выкладки миграций, Edge Functions и фронтенда, откат, приватность.

## Устройство

- Статическое PWA без сборки (`index.html`, `js/`, `css/`, `sw.js`) на GitHub Pages.
- Supabase (ЕС): PostgreSQL с RLS и Edge Functions на Deno (`supabase/`) — вход через Telegram или по логину и паролю, синхронизация, рейтинг, бот.
- Тесты на `node:test` (`tests/`), проверка миграций на временном PostgreSQL (`npm run test:sql`), браузерные аудиты на Playwright (`npm run audit`).
