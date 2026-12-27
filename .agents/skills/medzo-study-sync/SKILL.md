---
name: medzo-study-sync
description: Use when adding or changing anything stored in localStorage that holds user progress, when deciding whether data should sync to the cloud, or when touching snapshots, merge rules or sync functions. Lists the three sync channels, where key whitelists live (client and server), and the compatibility rules that protect existing user progress.
---

# Medzo: прогресс пользователя и синхронизация

Прогресс — это данные людей. Потеря или порча оценок недопустима, поэтому любые изменения форматов хранения требуют обратной совместимости и согласования с пользователем (`AGENTS.md`, разделы 2 и 7).

## Три канала синхронизации

| Канал | Что везёт | Клиент | Сервер |
|---|---|---|---|
| `study` | базы тестов (`anatomy-colloquium-v1[-id]`), награды, гистология, навыки 1 коллоквиума (`anatomy-practical-skills-1-v1`) | `js/study-snapshot.js`, `js/study-sync.js`, `js/study-sync-engine.js`, `js/study-merge.js` | `supabase/functions/medzo-study-sync/index.js` (+ собранный `medzo-credentials/bundle.js`) |
| `oral` | оценки билетов и карточек 1 коллоквиума (`anatomy-oral-1-v1`) | `js/oral-snapshot.js` | `medzo-oral-sync` |
| `myology` | оценки навыков и вопросов миологии (`medzo-myology-practice-v1`; избранное, заметки и сессия в `medzo-myology-skills-v1` — только устройство) | `js/myology-snapshot.js`, `js/myology-skills.js` | `medzo-myology-sync` |

Частые get/put идут напрямую в REST: `rpc/medzo_sync_get` и `rpc/medzo_sync_put` (миграция `…_medzo_direct_sync.sql`). SQL проверяет только верхний уровень снимка. Состав ключей и полей проверяют клиент и функции.

**Жёсткие пределы.** Проверки снимков знают размеры списков. Для `myology` это id навыков ≤ 222 и вопросов ≤ 66, а для `oral` — пункты билета: практика ≤ 10, теория ≤ 3 (`medzo_rating_map`). Пределы прописаны одновременно в клиентском снимке, в функции и в SQL (`medzo_sync_valid`). Если список вырос, нужна согласованная правка всех трёх мест и новая миграция. Иначе новые оценки молча не сохранятся в облако.

Только на устройстве (не синхронизируются), например:
- `anatomy-practical-skills-3-v1` — навыки 3 коллоквиума (`local: true` в `js/app.js`);
- `medzo-anatomy-tickets-v1`, `medzo-myology-tickets-v1` — последний открытый билет;
- настройки, текущие сессии тренировки, служебные флаги.

## Добавить синхронизируемый ключ или поле (канал `study`)

Белый список ключей и полей продублирован, и обе копии должны совпадать:

1. `js/study-snapshot.js` — `otherFields` (или `anatomyFields` / `rewardFields`).
2. `supabase/functions/medzo-study-sync/index.js` — объект `allowed` с тем же составом.
3. `npm run build:functions` — пересобрать `medzo-credentials/bundle.js`. Иначе `npm run check:functions` и `tests/functions-shared.test.js` упадут.
4. `js/study-merge.js` — правило слияния для нового поля (кто побеждает при конфликте) и тест в `tests/study-merge.test.js`.
5. Тесты `tests/study-snapshot.test.js`, `tests/offline-mode.test.js`, поведенческие — по месту.
6. Порядок выкладки: **функции → фронтенд**. Старый сервер отклонит снимок с неизвестным ключом. Выкладка в прод — только с явного разрешения пользователя (скилл `medzo-supabase`).

Если данные можно и потерять (последний открытый экран, UI-состояние), храни их только на устройстве и не трогай сервер.

## Правила совместимости

- Ключ хранения с версией (`…-v1`) не переименовывай и не меняй смысл его полей. Новый несовместимый формат — новый ключ плюс однократный перенос из старого. Старый ключ не удаляй сразу.
- Новое поле читай с безопасным значением по умолчанию: у старых пользователей его нет.
- Номера навыков и вопросов — это ключи оценок. Перенумерация списка навыков или билетов ломает прогресс. Новые элементы добавляй с новыми id, а удаление и переименование согласуй.
- У разных коллоквиумов номера навыков свои: id `168` в 1 и 2 коллоквиуме — разные навыки. Данные и фото, привязанные к id, проверяй по банку (`bank === '1'`).
- Запись в `localStorage` может бросить исключение (переполнение, приватный режим). Оборачивай её в `try` и показывай предупреждение, как `game.storageFailed()` в навыках.
- После изменения данных, которые синхронизируются, клиент должен вызвать уведомление синхронизации: `MedzoStudySync.changed()`, `oralChanged()` или аналог в модуле.

## Слияние и конфликты

`docs/DEVELOPMENT.md`, раздел «Синхронизация прогресса и слияние». Коротко:
- изменилась одна сторона — побеждает она;
- изменились обе — автоматическое слияние: сначала облако с проверкой ревизии, потом устройство с резервной копией и перезагрузкой;
- без общей точки решение принимает пользователь.

Меняя правила, сохраняй главное: не терять ответы и не складывать кошелёк дважды.

## Проверка

- `npm test` (в том числе `study-*`, `oral-sync`, `myology-sync`, `offline-mode`).
- `npm run check:functions` после правок функций.
- Аудиты синхронизации (`audit-auto-sync`, `audit-oral-sync`, `audit-myology-sync`) подменяют Supabase и не ходят в прод. Без Chromium они BLOCKED.
