---
name: medzo-skills-and-tickets
description: Use when working on practical skills lists (colloquium 1, 2, 3), the skills hub, Russian names, hints, or exam tickets of colloquiums 1 and 2. Maps data files, engines, adapters, storage keys and grading rules so changes stay consistent across both colloquiums.
---

# Medzo: практические навыки и билеты

## Навыки — где что лежит

| Коллоквиум | Данные | Движок / экран | Ключ хранения |
|---|---|---|---|
| 1 — остеология и артрология, 330 пунктов | `js/anatomy-skills-data.js` (`groups`, `sections {from,to}`, `items {id, latin, group, hint, page}`) — генерирует `scripts/import_anatomy_skills.py` | `js/anatomy-skills.js` (`MedzoSkillsEngine(data, KEY)`), экран `js/views-anatomy-skills.js` (`AT.views.buildPracticalSkills`) | `anatomy-practical-skills-1-v1` (синхронизируется: избранное, оценки, заметки) |
| 2 — миология, 222 навыка + 66 вопросов | `js/myology-data.js` (генерирует `scripts/import_myology.py`), дополнения конспекта — `js/myology-supplement.js` (правится вручную) | `js/myology-skills.js`, экран `js/views-myology.js` | `medzo-myology-skills-v1` (локально), оценки — `medzo-myology-practice-v1` (синхронизируются) |
| 3 — спланхнология, 292 навыка | `js/splanchnology-skills-data.js` (русское название в `item.ru`) | тот же движок и экран, что у 1-го, с `{ colloquium: '3', local: true }` | `anatomy-practical-skills-3-v1` (только устройство) |

- Общая страница «Навыки» — `js/views-skills-hub.js` (`#/anatomy-skills?colloquium=1|2|3[&from=theory]`). Из тренировки открываются навыки выбранной базы, из «Теории» — любой коллоквиум.
- Русские названия 1 и 2 коллоквиума — `js/skills-ru.js` (`MedzoSkillsRu.of(bank, item)`). Они вынесены отдельно, потому что файлы данных генерируются скриптами и ручные правки в них потеряются. Название сначала размыто, открывается кликом или клавишей R.
- Фото к навыкам:
  - миология — `js/myology-atlas-view.js` + `js/myology-atlas-data.js`;
  - фото «тыков» любой базы — `js/anatomy-skills-photos-view.js` + `js/anatomy-skills-photos-data.js` (`banks: { "1": […], "2": […], "3": […] }`). Они показываются в карточке навыка, в галерее на экране настройки и в пунктах билетов своей базы. Добавлять снимки — только скриптом, см. скилл `medzo-skill-photos`.
  Подробности просмотрщика — скилл `medzo-image-marks`.

### Правила

- id навыка — ключ оценок пользователя. Не перенумеровывай и не удаляй пункты без согласования (скилл `medzo-study-sync`). У разных коллоквиумов id пересекаются: id `168` в 1 и во 2 коллоквиуме — разные навыки.
- Латынь — как в исходном списке преподавателя. Исправляй только очевидные опечатки и перечисляй их в `docs/README.md`, как сделано для № 198, 306, 325.
- Подсказки (`hint`) — редакционные ориентиры («кость / область»), а не экспертная проверка. Не выдумывай анатомические факты: если не уверен, спроси пользователя.
- Генерируемые файлы правь через их скрипт. Если исходник (PDF) недоступен, правь данные вручную, обновляй сам скрипт так, чтобы повторный запуск дал тот же результат, и предупреди пользователя.

## Билеты — где что лежит

Общий движок — `js/tickets-view.js`. Адаптер коллоквиума отдаёт данные и оценки, разметка и поведение общие. Описание полей адаптера — в шапке `js/tickets-view.js`.

| | 1 коллоквиум | 2 коллоквиум |
|---|---|---|
| Маршрут | `#/anatomy-tickets` | `#/myology-tickets` |
| Адаптер | `js/views-anatomy-tickets.js` | `js/views-myology-tickets.js` |
| Практика (10 пунктов) | `js/anatomy-ticket-skills.js` (`{term, skillId}`) | `MedzoMyologyAtlas.tickets` в `js/myology-atlas-data.js` |
| Теория | `js/anatomy-tickets-data.js` (`t` — дословно с фото, `q` — темы конспекта) | `js/myology-tickets-data.js` (`t`, `q` — вопросы списка) |
| Фото билетов | `assets/anatomy/tickets/NN.webp`, PDF `assets/anatomy/colloquium-1-tickets.pdf` | `assets/anatomy/myology/tickets/NN.webp` |
| Оценки | `anatomy-oral-1-v1` (`medzo-oral-sync`) | оценки навыков и вопросов миологии (`medzo-myology-sync`) |

- Экраны: `<route>` — плитка, `?n=7` — билет, `?n=7&mode=drill` — проверка по одному пункту. У каждого экрана свой адрес, поэтому «Назад» на телефоне работает.
- Ссылка «Ответ в конспекте» несёт `?ticket=N&tickets=<коллоквиум>`. Конспект показывает «← К билету № N», а возврат раскрывает тот же пункт: `#/anatomy-tickets?n=N&item=I`, подпись «К проверке билета № N».
- Общая отметка пункта, связанного с несколькими навыками или вопросами:
  - `again` — если хоть одна часть `again`;
  - `known` — только если все части `known`.
- Случайный выбор билета предпочитает незавершённые.
- Билеты есть только в «Тренировке». В «Теорию» их не добавляй.
- Формулировки билетов — дословно с фото. Если текста нет ни на одном фото (как теория билета 12 во 2 коллоквиуме), оставь пункт пустым и не сочиняй. Добавить текст можно только из материала, который прислал пользователь.

## Проверка

- `tests/anatomy-skills.test.js`, `tests/myology-skills.test.js`, `tests/behaviour-skills.test.js`, `tests/behaviour-anatomy-tickets.test.js`, `tests/behaviour-myology-tickets.test.js`, `tests/anatomy-oral.test.js`.
- После правок общего движка (`tickets-view.js`, `views-anatomy-skills.js`) прогони тесты обоих коллоквиумов, затем `npm test`.
