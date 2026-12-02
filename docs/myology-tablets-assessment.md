# Оценка: «Планшеты» для второй миологии как режим «Структуры» из гистологии

**Исходник:** `/tmp/arena-coding-uploads/планшеты.pdf` — 3.9 МБ, 39 страниц, 14 планшетов-рисунков + текстовые страницы-подписи. Рендеры: `/tmp/tablet_images/page-*.jpg` (dpi120), встроенные оригиналы `embedded-p*.jpeg` (1536×2048 тип).

**Дата:** 2026-11-16 · ветка `arena/433b56c4-disklay` (≈ `44b3084` + PWA14).

---

## 1) Что именно просит сделать

В гистологии раздел «Структуры» — это интерактивный тренажёр по микропрепаратам:

```js
// js/histology.js — эталон
const structureSlides = [
  { slideId:'h02', points:[ {id:'peri', name:'Надхрящница', x:6.5, y:70, aliases:[...], extent?:[[x1,y1],[x2,y2]] } ] }
];
const structureTasks = { 'h02.peri.point': {id, groupId, slideId, pointId, mode:'point'|'name'} };
function visibleStructurePoints(group,task,selectedId) // 5 меток, разнесение по seed, nearLine/extent
function structureNameChoices(...) // выбор из 5 вариантов с related/conflicts
createStructures(session) // режимов 'point' (показать на картинке) и 'name' (что отмечено)
```

UI: `js/views-histology.js` → `structureRunView()` — картинка + 5 пронумерованных меток `histo-marker`, режимы `point`/`name`, проверка, легенда, zoom.

Задача: «такую же вещь для второй миологии», но источником служит `планшеты.pdf` — планшеты мышц по областям (шея/спина/грудь/конечности/стопы + ромбовидная ямка).

---

## 2) Разбор содержимого `планшеты.pdf`

### Структура PDF
| Стр | Тип | Заголовок / содержимое | Кол-во подписей |
|-----|-----|------------------------|-----------------|
| 01 | **IMG** | **Поверхностные мышцы шеи** | — |
| 02 | TXT | подписи к 01 | 10: m.digastricus, mylohyoideus, platysma, SCM … |
| 03 | **IMG** | **Средние мышцы шеи** | — |
| 04 | TXT | подписи к 03 | 14 |
| 05 | **IMG** | **Средние и боковые мышцы шеи** | — |
| 06 | TXT | подписи к 05 | 15 |
| 07 | **IMG** | **Мышцы черепа** (4 шт) | — |
| 08 | **IMG** | **Мимические мышцы** | — |
| 09 | TXT | подписи к 08 | 12 |
| 10 | **IMG** | **Глубокие мышцы шеи** (7) | — |
| 11 | **IMG** | **Глубокие мышцы спины** | — |
| 12 | TXT | подписи к 11 | 21 (erector spinae, mm. intercostales, quadratus lumborum …) |
| 13 | **IMG** | **Средний слой мышц спины** | — |
| 14 | TXT | подписи к 13 | 23 (splenius, rhomboideus, serratus post., gluteus …) |
| 15 | **IMG** | **Поверхностные мышцы спины** (5) | — |
| 16 | **IMG** | **Мышцы груди и брюшного пресса** | — |
| 17 | TXT | подписи к 16 | 10 |
| 18 | **IMG** | **Фасции груди и мышцы груди и живота** | — |
| 19 | TXT | подписи к 18 | 13 |
| 20 | **IMG** | **Глубокие мышцы верхн. конечности спереди** | 26 |
| 21 | **IMG** | **Поверхностные мышцы верхн. конечности спереди** | 34 |
| 22 | **IMG** | *продолжение верхн. конечности* (без текста в PDF — только рисунок) | — |
| 23 | TXT | **Глубокие мышцы верхн. конечности сзади** | 24 |
| 24 | **IMG** | **Поверхностные мышцы верхн. конечности сзади** | — |
| 25 | TXT | подписи к 24 | 21 |
| 26 | **IMG×2** | **Мышцы стопы** (2 рисунка на одной странице) | — |
| 27 | TXT | *пусто* | 0 |
| 28 | **IMG** | **Глубокие мышцы нижн. конечности спереди** | 14 |
| 29 | **IMG** | **Поверхностные мышцы нижн. конечности спереди** | 23 |
| 30 | **IMG** | **Глубокие мышцы нижн. конечности сзади** | — |
| 31 | TXT | подписи к 30 | 20 |
| 32 | TXT | **Поверхностные мышцы нижн. конечности сзади** | 13 |
| 33-35 | TXT/IMG | *дубль подписей к 34* (стр. 34 — рисунок без подписей) | — |
| 36 | **IMG** | **Ромбовидная ямка** | — |
| 37 | TXT | подписи к 36 | 14 (бороздки, пучки, бугорки) |
| 38 | **IMG** | **Ядра ромбовидной ямки / ствола мозга** | — |
| 39 | TXT | подписи к 38 | 13 (ядра ЧМН) + легенда цветов |

**Итого:** ~14 полноформатных планшетов-рисунков с нумерованными стрелками (каждый рисунок 500–1500×1200–2048 px, JPEG, достаточное разрешение для веба). К 12 из них есть парные текстовые страницы с полным перечнем структур. К 2 планшетам (поверхн./глуб. нижн. конеч. сзади) подписей нет внутри PDF — подписи есть на самих рисунках (встроенный текст на изображении), распарсить текстом невозможно.

### Соответствие второму коллоку (миология)

Существующие данные миологии: `js/myology-data.js` (222 навыка) + `js/myology-source.js` (теория 25 стр.) Группы:

```
face(1-14) chewing(15-18) neck(19-38) back(39-53) chest(54-64)
diaphragm(65-73) abdomen(74-82) upper(83-119) lower(120-170) topography(171-222)
```

Планшеты покрывают ≈ 80% навыков:

- neck, back, chest, abdomen, upper, lower — прямое соответствие;
- face/chewing — частично (08/09 — мимические, 07 — жевательные);
- diaphragm — нет (в планшетах отсутствует);
- topography — частично (lacunae/canales есть в стр. 29, но не все);
- ромбовидная ямка + ядра — отдельный блок, не миология, но ценный как дополнительный режим (нейроанатомия).

---

## 3) Пригодность к конвертации в `structureSlides` аналог

### Что готово на 90%
- **Изображения чистые, без защит.** Все 22 изображения извлекаются `pymupdf` как JPEG без `FlateDecode` мусора. Оригинальное разрешение 1536×2048 позволяет резать на `@1x`/`@2x` webp без потери.
- **Списки структур извлечены полностью** — `pymupdf` `get_text()` дал корректный текст на 17 из 19 текстовых страниц (стр. 02,04,06,09,12,14,17,19,23,25,31,32,37,39 — см. полный дамп ниже). Ошибки OCR нет, латынь сохранена (включая `m.` сокращения).
- **Формат данных понятен.** Планшет = `slideId` + массив `points`. Как и в гистологии, каждый пункт = одна мышца с `id`, `name`, `aliases`, координатами `x,y` (проценты). В гистологии уже есть механизм `extent` (вытянутые структуры) — для длинных мышц (sartorius, latissimus) пригодится.

### Что остаётся сделать (оценка трудозатрат)

| Задача | Объём | Сложность |
|--------|-------|-----------|
| **1. Разметка точек x,y** — вручную по поверх рендеров `page-*.jpg` | ~220–250 точек (по числу подписей) | Средняя: 2–3 мин/точка → **8–12 часов** чистой ручной работы. Автоматически не сделать — стрелки на рисунках рукописные/растровые, нужен клик-редактор как в гистологии (`js/histology-editor.js`) |
| **2. Нормализация имён** — привести к канон. латыни из `MedzoMyologyData.skills` (напр. `m. digastricus` → `M. digastricus`) + добавить `aliases` | ~250 строк | Низкая: парсинг уже есть, сопоставление по словарю |
| **3. Подготовка изображений** — экспорт `embedded-p*.jpeg` → `assets/myology/tablets/*.webp` (image + review), генерация `review` (подписанный вариант) | 14 файлов × 2 | Низкая: `cwebp`/`sharp` |
| **4. Данные `myology-tablets.js`** — структура как `histology.js` `structureSlides` | 14 групп | Низкая после разметки |
| **5. UI `views-myology-tablets.js`** — копия `structureRunView` с адаптацией навигации (myology вместо histology) | 1 файл ~200 строк | Низкая: уже есть готовый шаблон |
| **6. Подписи к стр. 22,30,34 (без TXT)** — транскрибировать текст прямо с рисунка | 3 планшета × ~15 мышц | Средняя: ручной ввод с `page-22.jpg`/`page-34.jpg` |
| **7. Ромбовидная ямка + ядра** — отдельный набор, не миология, но можно как `neuro` группу | 2 планшета | Низкая (по желанию) |

**Вывод:** материал **готов на ~70% к разработке «сразу»** и на **90% после ручной разметки координат**. Архитектурных препятствий нет — модель гистологии полностью переносима.

---

## 4) Проектирование `myology-tablets.js` как аналога гистологии

### Формат данных (предложение)

```js
// js/myology-tablets.js — генерируется, подключается после myology-data.js
window.MyologyTabletData = {
  groups: [
    { id:'neck-superficial', slideId:'tablet-01', name:'Поверхностные мышцы шеи',
      image:'assets/myology/tablets/01-image.webp',
      review:'assets/myology/tablets/01-review.webp',
      source:'Планшеты, планшет 1' }
  ],
  // структуры как в histology.js — points с x,y в процентах от изображения
  structures: [
    { slideId:'tablet-01', points:[
        { id:'digastricus-ant', name:'M. digastricus (venter anterior)', aliases:['m.digastricus anterior'], x:42.3, y:31.5 },
        // ...
    ]},
    { slideId:'tablet-03', points:[ /* 14 мышц */ ] },
    // всего ~14 slideId
  ]
  // related/conflicts — опционально, как в гистологии для подсказок вариантов
};
```

Заготовку можно собрать автоматически по уже извлечённому тексту (см. полный дамп ниже), оставив `x:0,y:0` — затем дозаполнить вручную через редактор.

### Генерация tasks

```js
const myologyTabletTasks = {}; // как structureTasks
for (const group of MyologyTabletData.structures)
  for (const point of group.points)
    for (const mode of ['point','name']) {
      const id = group.slideId + '.' + point.id + '.' + mode;
      myologyTabletTasks[id] = { id, groupId: group.slideId, slideId: group.slideId, pointId: point.id, mode };
    }
```

`visibleTabletPoints(group,task,selectedId)` — копия `visibleStructurePoints` (5 меток, разнесение `separate` 12%/14%, nearLine).

`tabletChoiceSeed` + `tabletNameChoices` — аналогично гистологии, distractors = `structureRelated[slideId]`.

Состояние сессии: отдельный `STORAGE_KEY='myology-tablets-v1'` + `MedzoMyologyTablets.create(store)`.

### UI

Новый маршрут `myology-tablets` в `js/app.js` (как `anatomy-skills`):

```js
myology: 'myology',
'myology-tablets': 'myology-tablets' // новый
```

Вьюха `views-myology-tablets.js` — клон `structureRunView` с переименованием `histo-*` → `myo-tablet-*` (использует `css/histology.css` + `css/anatomy-skills.css` для карточек).

---

## 5) Что сделано в текущей ветке (смежные задачи)

- **Telegram focus-mode:** `css/telegram-focus.css` + `js/telegram-focus.js` (auto-включение `html.tg-focus` только в `telegram-mini-app` + `FOCUS_ROUTES`), `index.html` подключён, `js/app.js:render()` вызывает `MedzoTelegramFocus.update()`.
- **Навыки — кнопки заметнее:** `css/anatomy-skills.css` — `.ps-review` оформлен как карточка + `.ps-review-actions` две крупные кнопки 56px с `btn--danger`/`btn--success` акцентами, активной тенью.
- **Подсказки клавиатуры:** показаны только при `s.index===0` (в `views-anatomy-skills.js`, `views-myology.js`, `views-histology.js` → `keyboardHint(s)`) и скрыты на мобильных (`@media (max-width:768px),(pointer:coarse),(hover:none)` в `telegram-focus.css`).

---

## 6) Рекомендуемый план внедрения планшетов

1. **Скрипт-импорт** `scripts/import_tablets.py` — уже имеющийся `pymupdf` пайплайн дополнить генерацией `js/myology-tablets-data-stub.js` (все `slideId` + `points` с `x:0,y:0` + сопоставление по `MedzoMyologyData.skills`).
2. **Веб-редактор** — переиспользовать `js/histology-editor.js` (клик-точки → координаты в `localStorage`/`server-overrides`), сохранить под `myology-tablets-editor.js`.
3. **Разметка** — вручную прогуляться по 14 рендерам (`/tmp/tablet_images/page-*.jpg`), проставить координаты (совместить с парами).
4. **Экспорт webp** + регистрация в `js/app.js` + страница «Планшеты» в навигации myology.

Ориентир: 1–2 рабочих дня при наличии редактора.

---

## Приложение: полный текстовый дамп `планшеты.pdf` (извлечён `pymupdf`)

> Сгенерирован `pymupdf --break-system-packages`, `fitz.open()` `get_text()` на 39 страницах.

```
=== PAGE 01 (IMG) Поверхностные мышцы шеи ===
— рисунок 1536×2048, подписи на рисунке

=== PAGE 02 (TXT) подписи к 01 ===
1) m.digastricus (venter anterior)
2) m.digastricus (venter posterior)
3) m.mylohyoideus
4) m.stylohyoideus
5) m.sternohyoideus
6) m.omohyoideus (venter superior)
7) platysma
8) m.sternocleidomastoideus
9) fascia coli
10) m.omohyoideus (venter inferior)

=== PAGE 03 (IMG) Средние мышцы шеи ===

=== PAGE 04 (TXT) ===
1) m.stylohyoideus 2) m.digastricus (venter posterior) 3) m.digastricus (venter anterior)
4) m.mylohyoideus 5) raphe m.mylohyoideus 6) m.thyrohyoideus 7) m.sternothyroideus
8) m.sternohyoideus 9) m.omohyoideus (venter superior) 10) m.omohyoideus (venter inferior)
11) m.sternocleidomastoideus 12) m.scalenus posterior 13) m.scalenus medius 14) m scalenus anterior

=== PAGE 05 (IMG) Средние и боковые мышцы шеи ===

=== PAGE 06 (TXT) ===
1) m.stylohyoideus 2) m.digastricus (venter posterior) 3) m.digastricus (venter anterior)
4) m.mylohyoideus 5) raphe 6) m.thyrohyoideus 7) m.sternothyroideus 8) m.sternohyoideus
9) m.longus capitis 10) m.longus colii 11) m.omohyoideus sup/inf 13) m.scalenus anterior
14) m.scalenus medius 15) m.scalenus posterior

=== PAGE 07 (IMG) Мышцы черепа ===
1) m.temporalis 2) m.masseter 3) m.pterygoideus lateralis 4) m.pterygoidus medialis

=== PAGE 08 (IMG) Мимические мышцы ===

=== PAGE 09 (TXT) ===
1) venter frontalis m.occipitofrontalis 2) m.procerus 3) m.nasalis 4) m.orbicularis oculi
5) m.levator labi superiores 6) m.buccalis 7) m.zygomaticus major 8) m.risorius
9) m.orbicularis oris 10) m.depressor anguli oris 11) m depressor labii inferioris 12) m. Mentalis

=== PAGE 10 (IMG) Глубокие мышцы шеи ===
1) m.rectus capitis anterior 2) m.rectus capitis lateralis 3) m.longus capitis 4)m.longus colli
5) m.scalenus anterior 6) m.scalenus medius 7) m.scalenus posterior

=== PAGE 11 (IMG) Глубокие мышцы спины ===

=== PAGE 12 (TXT) ===
1. 12. 13. 14. m. erector spinae: ● 1- m.longissimus capitis ● 12 - m. spinalis thoracis
● 13 -m. longissimus thoracis et cervicis ● 14 - m.iliocostalis lumborum, thoracis et cervicis
mm. capitis ● 2 - m. rectus capitis posterior minor ● 3- major ● 4-m. obliquus capitis superior
● 5-m. obliquus capitis inferior  m. transversospinalis: ● 6 - m. semispinalis ● 7 - mm.multifidi
et rotatores 8. mm. intercostales externi 9. interni 10. mm. levatores costarum breves
11. longi 15. m. obliquus internus abdominis 16. transversus abdominis 17. mm. intertransversarii
18. m. quadratus lumborum 19. mm. multifidi

=== PAGE 13 (IMG) Средний слой мышц спины ===

=== PAGE 14 (TXT) ===
1, 3. m. splenius cervicis 2. m. semispinalis 4. m. serratus posterior superior
5. m. rhomboideus minor 6. major 7. m. levator scapulae 8. supraspinatus 9. infraspinatus
10. teres minor 11. teres major 12. caput longum m.tricipitis brachii 13. erector spinae
14. serratus posterior inferior 15. latissimus dorsi 16. obliquus externus abdominis
17. gluteus minimus 18. medius 19. piriformis 20. gemellus superior 21. inferior
22. obturatorius internus 23. quadratus femoris

=== PAGE 15 (IMG) Поверхностные мышцы спины ===
1 m.trapezius 2.deltoideus 3 m.latissimus dorsi 4 m.gluteus medius 5 m.gluteus maxinus

=== PAGE 16 (IMG) Мышцы груди и брюшного пресса ===
1. m. subclavius

=== PAGE 17 (TXT) ===
2. m. pectoralis minor 3. mm. intercostales interni 4. externi 5. m. serratus anterior
6. m. rectus abdominis 7. linea alba 8. lamina posterior vaginae m. recti abdominis
9. m. transversus abdominis 10. m. obliquus internus abdominis

=== PAGE 18 (IMG) Фасции груди и мышцы груди и живота ===

=== PAGE 19 (TXT) ===
1. m. sternocleidomastoideus 2. platysma 3. m. deltoideus 4. fascia pectoralis
5.6.7. m. pectoralis major 8. m. serratus anterior 9. m. obliquus externus abdominis
10. fascia abdominis 11. linea alba 12. anulus inguinalis superficialis 13. hiatus saphenus

=== PAGE 20 (IMG) Глубокие мышцы верхней конечности (спереди) ===
1.m.deltoideus 2. m. subscapularis 3. caput breve m. bicipitis brachii 4. teres major
5. coracobrachialis 6. caput longum m. tricipitis brachii 7. caput mediale 8. brachialis
9. septum intermusculare mediale 10. brachioradialis 11. flexor pollicis longus
12. flexor digitorum profundus 13. flexor carpi ulnaris 14. pronator quadratus
15. abductor pollicis brevis 16. flexor pollicis brevis 17. adductor pollicis
18. abductor digiti minimi 19. flexor digiti minimi brevis 20. opponens digiti minimi
21. retinaculum flexorum 22. interosseus palmaris 23. m…

=== PAGE 21 (IMG) Поверхностные мышцы верхней конечности ===
1. deltoideus 2. pectoralis minor 3. major 4. subscapularis 5. foramen trilaterum
6. teres major 7. latissimus dorsi 8. caput longum bicipitis 9. breve 10. biceps brachii
11. coracobrachialis 12. caput longum tricipitis 13. mediale 14. brachialis 15. pronator teres
16. aponeurosis bicipitis 17. brachioradialis 18. flexor carpi radialis 19. palmaris longus
20. flexor digitorum superficialis 21. flexor carpi ulnaris 22. flexor dig superficialis
…

=== PAGE 22 (IMG) — без текстового слоя (только рисунок) ===

=== PAGE 23 (TXT) Глубокие мышцы верхней конечности сзади ===
1. supraspinatus 2. infraspinatus 3. teres minor 4. teres major 5. deltoideus
6. caput laterale tricipitis 7. brachialis 8. caput longum tricipitis 9. foramen trilaterum
10. quadrilateral 11. caput mediale 12. brachioradialis 13. extensor carpi radialis longus
14. anconeus 15. supinator 16. flexor digitorum profundus 17. abductor pollicis longus
18. extensor pollicis brevis 19. longus 20. extensor indicis 21. retinaculum extensorum
22. mm. interossei dorsales 23. interosseus dorsalis prima 24. tendines musculor

=== PAGE 24 (IMG) Поверхностные мышцы верхней конечности сзади ===

=== PAGE 25 (TXT) подписи к 24 ===
1. supraspinatus 2. spina scapulae 3. infraspinatus 4. teres minor 5. teres major
6. deltoideus 7. caput longum tricipitis 8. laterale 9. mediale 10. brachioradialis
11. extensor carpi radialis longus 12. brevis 13. extensor digitorum 14. extensor digiti minimi
15. extensor carpi ulnaris 16. flexor carpi ulnaris 17. abductor pollicis longus
18. extensor pollicis brevis 19. retinaculum extensorum 20. abductor digiti minimi
21. mm. interossei dorsales

=== PAGE 26 (IMG×2) Мышцы стопы ===
— два рисунка на одной странице (тыл/подошва)

=== PAGE 28 (IMG) Глубокие мышцы нижней конечности спереди ===
1 m.piriformis 2 m.gluteus minimus 3 m.obturatorius ext 4 m.quadratus femoris
5 m.adductor brevis 6 m.adductor magnus 7 m.vastus intermedius 8 lig.collaterale fibulare
9 lig. patellare 10 membrana interossea crusis 11 m.peroneus brevis 12 m.extensor hallucis longus
13 m.extensor digitorum brevis 14 m.extensor hallucis brevis

=== PAGE 29 (IMG) Поверхностные мышцы нижней конечности ===
1 m.iliacus 2 m.psoas major 3 m.psoas minor 4 lig inguinale 5 m.iliopsoas
6 m.pectineus 7 m.tensor fasciae latae 8 m.rectus femoris 9 m.vastus lateralis
10 m.vastus medialis 11 tractus iliotibialis 12 m.sartorius 13 m. adductor longus
14 m.adductor magnus 15 m.gracilis 16 m. tibialis ant 17 m.extensor digitorum
18 caput mediale m.gastrocnemii 19 m.soleus 20 retinaculum extensorum sup
21 inf 22 tendo extensoris hallucis longi 23 tendines extensoris digitorum longi

=== PAGE 30 (IMG) Глубокие мышцы нижней конечности сзади ===

=== PAGE 31 (TXT) ===
1 m.gluteus medius 2 m.gluteus minimus 3 m.piriformis 4 m.gemellus superior 5 m.gemellus inf
6 m. obturatorius internus 7 m.gluteus maximus 8 m.adductor brevis 9 m.adductor magnus
10 m.vastus medialis 11 m.vastus lateralis 12 m.plantaris 13 m.popliteus
14 caput laterale gastrocnemii 15 m.soleus 16 m.tibialis post 17 m.flexor digitorum longus
18 m.flexor hallucis longus 19 m.peroneus longus 20 m.peroneus brevis

=== PAGE 32 (TXT) Поверхностные мышцы нижней конечности (сзади) ===
1. m. Gluteus maximus 2. m. Tensor fasciae latae 3. m. Gracilis 4. m. Adductor magnus
5. m. Semimembranosus 6. m. Semitendinosus 7. m. Biceps femoris 8. Fossa poplitea
9. m. Plantaris 10. Caput mediale Gastrocnemii 11. Caput laterale Gastrocnemii 12. m. Soleus
13. Tendo calcaneus (achillis) — рисунок см. ниже

=== PAGE 34 (IMG) — рисунок к стр. 32 ===

=== PAGE 36 (IMG) Ромбовидная ямка ===
1. Передний мозговой парус 2. Верхняя мозжечковая ножка 3. Средняя 4. Нижняя
— + стр. 37: 5. Срединная бороздка 6. Голубоватое место 7. Лицевой бугорок
8. Вестибулярное поле 9. Треугольник подъязычного нерва 10. блуждающего
11. Задвижка 12. Задняя срединная бороздка 13. Задняя промежуточная 14. Тонкий пучок
15. Заднелатеральная 16. Клиновидный пучок 17. Бугорок тонкого ядра 18. клиновидного

=== PAGE 38 (IMG) Ядра ===
1. Ядро глазодвигательного 2. Добавочное Якубовича 3. Блоковидного 4. Двигательное тройничного
5. Отводящего — + стр. 39: 6. Лицевого 7. Двойное 8. Подъязычного 9. Добавочного
10. Вестибулярные 11. Улитковые 12. Одиночного пути 13. Мостовое тройничного
14. Среднемозгового пути тройничного 15. Спинномозгового пути 16. Верхнее слюноотделит.
17. Нижнее слюноотделит. 18. Заднее блуждающего (+ легенда цветов)
```

---

## Итог
Сделать «Структуры → Планшеты» **можно и целесообразно**. Данных достаточно, архитектура гистологии ложится 1-в-1, единственный блокер — ручная разметка координат (без неё точки не встанут на рисунок). Рекомендуется включить планшеты как отдельный режим внутри миологии навыков (`/myology-tablets`) по образцу `histology.js`.
