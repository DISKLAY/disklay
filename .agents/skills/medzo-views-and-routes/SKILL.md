---
name: medzo-views-and-routes
description: Use when adding or changing a screen, route, lazily loaded section, navigation entry or keyboard shortcut in the Medzo client. Describes the AT.views contract, ROUTES and lazy loaders in js/app.js, cleanup, rerender, focus mode, CSP limits and the files to update together.
---

# Medzo: экраны, маршруты и ленивые разделы

Клиент — обычные скрипты без сборки и фреймворка. Глобальный объект `window.AT`, экраны — функции в `AT.views`. Не вводи сборщик, модули ES или библиотеки ради локальной задачи (`AGENTS.md`).

## Контракт экрана

```js
AT.views.myView = function (params) {          // params — из ?a=1&b=2 в хэше
  return {
    title: 'Заголовок',                         // попадёт в document.title
    html: '<div class="view">…</div>',          // корневой элемент — .view
    mount(root) {                               // навесить обработчики
      const view = root.querySelector('.view');
      const onKey = e => { … };
      document.addEventListener('keydown', onKey);
      AT.onCleanup(() => document.removeEventListener('keydown', onKey));
    }
  };
};
```

- Роутер (`renderRoute` в `js/app.js`) перед каждой отрисовкой вызывает все `AT.onCleanup`. Всё, что вешается на `document` или `window`, снимай через `AT.onCleanup`, иначе обработчики накопятся.
- `AT.rerender()` перерисовывает текущий экран без смены адреса. Не вызывай его ради мелочи, которую можно обновить в DOM на месте: перерисовка сбрасывает фокус и прокрутку.
- Текст из данных выводи через `AT.utils.esc` (или локальный `esc`). Ссылки из данных — через проверку схемы (`safeUrl` в `js/views-teacher-reviews.js`): `esc` не спасает от `javascript:`.

## Новый маршрут

1. `ROUTES` в `js/app.js`: `'имя-в-хэше': 'имяВAT.views'`.
2. Если раздел тяжёлый — ленивый загрузчик по образцу `loadTeacherReviews` / `loadAnatomySkills`:
   - промис кэшируется в переменной и сбрасывается в `null` при ошибке (`.catch(err => { load = null; throw err; })`);
   - скрипты грузятся цепочкой `resource('script', 'js/….js?v=<версия>')`, стили — `resource('link', 'css/….css?v=…')`;
   - каждый шаг проверяет, не загружен ли уже модуль (`window.X ? undefined : resource(...)`).
3. В `renderRoute` — ветка-заглушка «Загружаем…» с кнопкой «Повторить» по образцу соседних. После загрузки перерисовывай, только если пользователь ещё на этом маршруте (`if (parseHash().name === '…') render()`).
4. Пункты меню и ленты:
   - прежнее меню остаётся в `#courseSidebar` только для legacy-режима;
   - новая навигация — четыре раздела (Главная, Учёба, Мой прогресс, Сообщество): в шапке `#primaryNav` на широком экране с мышью, в фиксированной нижней панели (`NEW_MOBILE_NAV_ITEMS`) на телефонах, планшетах (`(hover: none) and (pointer: coarse)`) и в окнах ≤ 960 px — панели сменяют друг друга одним media-условием в `css/styles.css`, шапка всегда в одну строку; профиль — значок `#topbarProfile` справа вверху; состав панелей не настраивается;
   - `trainingNav` в новой версии не рисует список режимов, а возвращает одну кнопку «Назад к учёбе».
   «Теория» и «Тренировка» — разные разделы, не дублируй пункты между ними (`docs/README.md`, раздел «Навигация»).
   Навигаций две (`js/navigation-rollout.js`, `docs/README.md` → «Две версии навигации»): верхняя панель и старая боковая разметка помечены `data-nav-variant="legacy|new"`; в новой версии боковое меню `#courseSidebar` сведено к выбору предмета (`.subject-switch`: анатомия/гистология, у админа — админ-панель), а в `.context-nav` остаётся только база (`#contextBase`; без базы строка получает `.is-empty`). Прежнюю навигацию не меняй — всё новое пишется под `html[data-navigation="new"]` / `newNavigation()`. Новый экран должен подсвечивать раздел новой навигации — `primarySection` в `js/app.js` (и `NEUTRAL_ROUTES`, если экран вне предмета). Вход в экран из новой навигации — карточка в разделе `js/views-hubs.js` через `AT.hubs.card/section` (только существующие адреса; рейтинг — отдельный маршрут `#/rating`, личная статистика — `#/stats`; обратная связь — `feedback: 'general'`, без новых форм). Корень гистологии `#/histology` в новой версии — «Главная» гистологии (`homeView` в `js/views-histology.js`, как главная анатомии); «Препараты» — `#/histology?section=setup` (компактная настройка); из режимов возвращайся на `#/study?subject=histology`. Переключателя предмета на страницах нет — только боковое меню. Карточек 1 коллоквиума нет ни в одной версии: `#/anatomy-oral?section=cards` перенаправляется на конспект. В «Моём прогрессе» не создавай карточки, которые просто запускают режимы тренировки: показывай сводку и реальные разделы статистики/наград. Плашки (`MedzoNav.prompt`) не показываются на `run`/`admin`, в режиме фокуса и поверх экскурсии; они должны быть закрываемыми.
5. Старые адреса не ломай: при переезде добавь `location.replace(...)` со старого хэша, как сделано для `mistakes`, `dev`, `key`.
6. Новые файлы — в `sw.js` `PRECACHE`, если они нужны офлайн; затем `npm run version:bump` (скилл `medzo-frontend-release`).
7. Конспект в «Теории» — карточка в `GROUPS.notes` (`js/views-theory.js`) и подпись маршрута в `js/app.js`. Новая карточка меняет счётчики в `tests/behaviour-navigation.test.js`, а новая ленивая ветка в `renderRoute` — число `return false;` в `tests/focus-mode.test.js`. Образец — конспекты по официальным спискам `#/cns-theory` и `#/splanch-theory`: один экран `js/views-cns-theory.js` (набор — `SETS`), загрузка — `NOTES_SETS` + `loadNotes` в `js/app.js`. Новый такой конспект — запись в оба словаря, без новой ветки в `renderRoute`. Тяжёлые данные (`js/*-theory-data.js`, `js/cns-slides-data.js`) и рисунки в `PRECACHE` не входят, сам модуль экрана — входит. Вид всех конспектов (1–4) — общий: `js/notes-kit.js` (`window.MedzoNotes`: `para`/`group`/`table`/`summary`/`chapters`/`toolbar`/`bind`) + `css/notes.css`; новый конспект строит ответ через них и задаёт свои разделы `[название, с, по]`, а `N.bind(view, { item, search })` вызывает после собственного обработчика поиска. Проверка — `tests/behaviour-notes-design.test.js`.

Встраивание в существующий экран (кнопка в карточке, блок в настройках) обычно не требует маршрута. Отдельный модуль с `html(...)` и `mount(view)`, подключённый из экрана, — так сделаны `js/myology-atlas-view.js` и `js/anatomy-skills-photos-view.js`.

## Фокус-режим

Упражнения (тест, навык, проверка билета, препарат) на телефоне и в Telegram идут в фокус-режиме: шапка и меню скрыты, есть кнопка выхода `#focusExit`. Экран включает его сам во время `mount`:

```js
if (window.MedzoFocusMode) window.MedzoFocusMode.enter({ label: 'К настройкам', exit: () => { screen = 'setup'; AT.rerender(); } });
```

Настройки, итоги и справочники остаются обычными страницами. `tests/focus-mode.test.js` проверяет код роутера и фокус-режима регулярками — обнови его, если меняешь эти места (скилл `medzo-tests`).

## Клавиатура и доступность

- Горячие клавиши вешай на `document` с проверками, как в `js/views-anatomy-skills.js`:
  - не срабатывать в полях ввода и `contenteditable`;
  - не срабатывать при открытых `dialog[open]` / `[aria-modal="true"]`;
  - пропускать модификаторы Ctrl/Alt/Meta.
- Принятые клавиши: `1` знаю, `2` повторить, `H` подсказка, `R` русское название, `F` фото, `M` метка в просмотрщике, `←`/`→`/`Enter` листание. Не переназначай их без согласования.
- Подсказки клавиш скрывай на сенсорных экранах (`matchMedia('(pointer: coarse)')`).
- У кнопок-переключателей ставь `aria-pressed` и `aria-expanded`, у динамических сообщений — `role="status"` / `aria-live`.

## Ограничения платформы

- **CSP** в `<meta>` `index.html`: никаких инлайн-скриптов и `on…=` (проверяет `tests/csp.test.js`). Новому внешнему домену нужна запись в CSP и согласование.
- **Телефоны и WebView** (`docs/DEVELOPMENT.md`, «Производительность на телефонах»):
  - не блокируй прокрутку через `body.style.overflow`;
  - никакого `backdrop-filter` на больших слоях;
  - анимируй только `transform` и `opacity`, без `transition: all`.
- **Стили раздела** — в его CSS-файле (`css/<раздел>.css`). Если раздел ленивый, этот файл грузится вместе с ним, и стили из чужого ленивого CSS там недоступны: например, `.myo-atlas` из `css/myology.css` не работает в навыках 1 коллоквиума.

## Проверка

- Поведенческий тест на открытие маршрута и основной сценарий (`tests/behaviour-*.test.js`).
- `npm test`; при заметных изменениях раскладки — `npm run audit -- <слово>` (если Chromium недоступен, это BLOCKED).
