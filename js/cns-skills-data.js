/* Практические навыки 4 коллоквиума «Центральная нервная система»: номера и
   латынь из перечня кафедры (143 пункта), русские названия и группы —
   редакционные. Генерирует scripts/import_cns_skills.py — руками не править.
   Исправлены опечатки: 79 Capsula extrena → Capsula externa, 84 Cisterna cerebellomedularis posterior (cisterna magna) → Cisterna cerebellomedullaris posterior (cisterna magna), 98 Gyris temporalis superior → Gyrus temporalis superior.
   Повторы исходника (98 = 110, 99 = 108) сохранены, чтобы номера совпадали со
   списком кафедры; № 101 и 122 — как в списке, с пояснением в подсказке. */
window.CnsSkillsData = {
 "groups": [
  {
   "id": "spinal",
   "name": "Спинной мозг"
  },
  {
   "id": "meninges",
   "name": "Оболочки, цистерны, синусы"
  },
  {
   "id": "stem",
   "name": "Ствол мозга и IV желудочек"
  },
  {
   "id": "nerves",
   "name": "Черепные нервы"
  },
  {
   "id": "cerebellum",
   "name": "Мозжечок"
  },
  {
   "id": "dien",
   "name": "Промежуточный мозг и III желудочек"
  },
  {
   "id": "tel",
   "name": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": "deep",
   "name": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  }
 ],
 "sections": [
  {
   "id": "spinal",
   "name": "Спинной мозг и оболочки",
   "from": 1,
   "to": 21
  },
  {
   "id": "stem",
   "name": "Ствол мозга и черепные нервы",
   "from": 22,
   "to": 58
  },
  {
   "id": "cerebellum",
   "name": "Мозжечок",
   "from": 59,
   "to": 65
  },
  {
   "id": "dien",
   "name": "Промежуточный мозг",
   "from": 66,
   "to": 78
  },
  {
   "id": "rest",
   "name": "Конечный мозг и другие структуры (по алфавиту)",
   "from": 79,
   "to": 143
  }
 ],
 "items": [
  {
   "id": 1,
   "latin": "Aqueductus cerebri",
   "ru": "Водопровод мозга",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 2,
   "latin": "Arachnoidea mater spinalis",
   "ru": "Паутинная оболочка спинного мозга",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 3,
   "latin": "Conus medullaris",
   "ru": "Мозговой конус",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 4,
   "latin": "Cauda equina",
   "ru": "Конский хвост",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 5,
   "latin": "Filum terminale",
   "ru": "Концевая нить",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 6,
   "latin": "Sulcus centralis",
   "ru": "Центральная борозда",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 7,
   "latin": "Sulcus medianus posterior",
   "ru": "Задняя срединная борозда",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 8,
   "latin": "Intumescentia cervicalis",
   "ru": "Шейное утолщение",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 9,
   "latin": "Intumescentia lumbosacralis",
   "ru": "Пояснично-крестцовое утолщение",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 10,
   "latin": "Commissura anterior",
   "ru": "Передняя спайка",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 11,
   "latin": "Commissura posterior",
   "ru": "Задняя спайка",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 12,
   "latin": "Funiculus anterior",
   "ru": "Передний канатик",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 13,
   "latin": "Funiculus lateralis",
   "ru": "Боковой канатик",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 14,
   "latin": "Funiculus posterior",
   "ru": "Задний канатик",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 15,
   "latin": "Fasciculus cuneatus",
   "ru": "Клиновидный пучок",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 16,
   "latin": "Fasciculus gracilis",
   "ru": "Тонкий пучок",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 17,
   "latin": "Radix anterior",
   "ru": "Передний корешок",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 18,
   "latin": "Radix posterior",
   "ru": "Задний корешок",
   "group": "spinal",
   "hint": "Спинной мозг"
  },
  {
   "id": 19,
   "latin": "Dura mater encephali",
   "ru": "Твёрдая оболочка головного мозга",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 20,
   "latin": "Arachnoidea mater encephali",
   "ru": "Паутинная оболочка головного мозга",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 21,
   "latin": "Falx cerebri",
   "ru": "Серп большого мозга",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 22,
   "latin": "Truncus encephali",
   "ru": "Ствол головного мозга",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 23,
   "latin": "Fissura mediana anterior medullae oblongatae",
   "ru": "Передняя срединная щель продолговатого мозга",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 24,
   "latin": "Fossa rhomboidea",
   "ru": "Ромбовидная ямка",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 25,
   "latin": "Colliculus facialis",
   "ru": "Лицевой бугорок",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 26,
   "latin": "Eminentia medialis fossae rhomboideae",
   "ru": "Медиальное возвышение ромбовидной ямки",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 27,
   "latin": "Area vestibularis fossae rhomboideae",
   "ru": "Вестибулярное поле ромбовидной ямки",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 28,
   "latin": "Trigonum n. vagi",
   "ru": "Треугольник блуждающего нерва",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 29,
   "latin": "Trigonum nervi hypoglossi",
   "ru": "Треугольник подъязычного нерва",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 30,
   "latin": "Medulla oblongata",
   "ru": "Продолговатый мозг",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 31,
   "latin": "Pyramis medullae oblongatae",
   "ru": "Пирамида продолговатого мозга",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 32,
   "latin": "Oliva",
   "ru": "Олива",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 33,
   "latin": "Tuberculum cuneatum",
   "ru": "Клиновидный бугорок",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 34,
   "latin": "Tuberculum gracile",
   "ru": "Бугорок тонкого ядра",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 35,
   "latin": "Pons",
   "ru": "Мост",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 36,
   "latin": "Tegmentum pontis",
   "ru": "Покрышка моста",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 37,
   "latin": "Corpus trapezoideum",
   "ru": "Трапециевидное тело",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 38,
   "latin": "Mesencephalon",
   "ru": "Средний мозг",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 39,
   "latin": "Tectum mesencephali",
   "ru": "Крыша среднего мозга",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 40,
   "latin": "Tegmentum mesencephali",
   "ru": "Покрышка среднего мозга",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 41,
   "latin": "Colliculus inferior",
   "ru": "Нижний холмик",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 42,
   "latin": "Colliculus superior",
   "ru": "Верхний холмик",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 43,
   "latin": "Brachium colliculi inferioris",
   "ru": "Ручка нижнего холмика",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 44,
   "latin": "Nucleus ruber",
   "ru": "Красное ядро",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 45,
   "latin": "Substantia perforata posterior",
   "ru": "Заднее продырявленное вещество",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 46,
   "latin": "Substantia nigra",
   "ru": "Чёрное вещество",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 47,
   "latin": "N. abducens",
   "ru": "Отводящий нерв (VI пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 48,
   "latin": "N. facialis",
   "ru": "Лицевой нерв (VII пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 49,
   "latin": "N. hypoglossus",
   "ru": "Подъязычный нерв (XII пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 50,
   "latin": "N. oculomotorius",
   "ru": "Глазодвигательный нерв (III пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 51,
   "latin": "N. trigeminus",
   "ru": "Тройничный нерв (V пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 52,
   "latin": "N. trochlearis",
   "ru": "Блоковый нерв (IV пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 53,
   "latin": "N. vestibulocochlearis",
   "ru": "Преддверно-улитковый нерв (VIII пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 54,
   "latin": "Tela choroidea ventriculi IV",
   "ru": "Сосудистая основа IV желудочка",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 55,
   "latin": "Trigonum lemnisci",
   "ru": "Треугольник петли",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 56,
   "latin": "Velum medullare superius",
   "ru": "Верхний мозговой парус",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 57,
   "latin": "Ventriculus quartus (IV)",
   "ru": "Четвёртый желудочек",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 58,
   "latin": "Ventriculus quartus (IV), recessus lateralis",
   "ru": "Латеральный карман IV желудочка",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 59,
   "latin": "Hemispheria cerebelli",
   "ru": "Полушария мозжечка",
   "group": "cerebellum",
   "hint": "Мозжечок"
  },
  {
   "id": 60,
   "latin": "Cortex cerebelli",
   "ru": "Кора мозжечка",
   "group": "cerebellum",
   "hint": "Мозжечок"
  },
  {
   "id": 61,
   "latin": "Vermis",
   "ru": "Червь мозжечка",
   "group": "cerebellum",
   "hint": "Мозжечок"
  },
  {
   "id": 62,
   "latin": "Fastigium",
   "ru": "Шатёр IV желудочка",
   "group": "cerebellum",
   "hint": "Мозжечок"
  },
  {
   "id": 63,
   "latin": "Flocculus",
   "ru": "Клочок",
   "group": "cerebellum",
   "hint": "Мозжечок"
  },
  {
   "id": 64,
   "latin": "Nodulus",
   "ru": "Узелок",
   "group": "cerebellum",
   "hint": "Мозжечок"
  },
  {
   "id": 65,
   "latin": "Tentorium cerebelli",
   "ru": "Намёт мозжечка",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 66,
   "latin": "Thalamus",
   "ru": "Таламус",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 67,
   "latin": "Pulvinar thalami",
   "ru": "Подушка таламуса",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 68,
   "latin": "Tuberculum anterius thalami",
   "ru": "Передний бугорок таламуса",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 69,
   "latin": "Corpus geniculatum laterale",
   "ru": "Латеральное коленчатое тело",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 70,
   "latin": "Corpus mammillare",
   "ru": "Сосцевидное тело",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 71,
   "latin": "Epithalamus",
   "ru": "Эпиталамус",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 72,
   "latin": "Glandula pinealis (corpus pineale)",
   "ru": "Шишковидная железа (эпифиз)",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 73,
   "latin": "Tuber cinereum",
   "ru": "Серый бугор",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 74,
   "latin": "Infundibulum",
   "ru": "Воронка",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 75,
   "latin": "N. opticus",
   "ru": "Зрительный нерв (II пара)",
   "group": "nerves",
   "hint": "Черепные нервы"
  },
  {
   "id": 76,
   "latin": "Tractus opticus",
   "ru": "Зрительный тракт",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 77,
   "latin": "Tela choroidea ventriculi III",
   "ru": "Сосудистая основа III желудочка",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 78,
   "latin": "Ventriculus tertius (ventriculus III)",
   "ru": "Третий желудочек",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 79,
   "latin": "Capsula externa",
   "ru": "Наружная капсула",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 80,
   "latin": "Capsula interna",
   "ru": "Внутренняя капсула",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 81,
   "latin": "Crus posterius capsulae internae",
   "ru": "Задняя ножка внутренней капсулы",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 82,
   "latin": "Genu capsulae internae",
   "ru": "Колено внутренней капсулы",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 83,
   "latin": "Genu corporis callosi",
   "ru": "Колено мозолистого тела",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 84,
   "latin": "Cisterna cerebellomedullaris posterior (cisterna magna)",
   "ru": "Задняя мозжечково-мозговая (большая) цистерна",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 85,
   "latin": "Cisterna fossae lateralis cerebri",
   "ru": "Цистерна латеральной ямки большого мозга",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 86,
   "latin": "Cisterna interpeduncularis",
   "ru": "Межножковая цистерна",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 87,
   "latin": "Claustrum",
   "ru": "Ограда",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 88,
   "latin": "Columna fornicis",
   "ru": "Столб свода",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 89,
   "latin": "Cornu anterius (cornu frontale) ventriculi lateralis",
   "ru": "Передний (лобный) рог бокового желудочка",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 90,
   "latin": "Cornu occipitale (cornu posterius)",
   "ru": "Затылочный (задний) рог бокового желудочка",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 91,
   "latin": "Cuneus",
   "ru": "Клин",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 92,
   "latin": "Fissura transversa cerebri",
   "ru": "Поперечная щель большого мозга",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 93,
   "latin": "Foramen interventriculare",
   "ru": "Межжелудочковое отверстие",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 94,
   "latin": "Fornix",
   "ru": "Свод",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 95,
   "latin": "Bulbus olfactorius",
   "ru": "Обонятельная луковица",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 96,
   "latin": "Globus pallidus",
   "ru": "Бледный шар",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 97,
   "latin": "Granulationes arachnoideae",
   "ru": "Грануляции паутинной оболочки",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 98,
   "latin": "Gyrus temporalis superior",
   "ru": "Верхняя височная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины. Повторяется в списке кафедры под № 110."
  },
  {
   "id": 99,
   "latin": "Gyrus precentralis",
   "ru": "Предцентральная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины. Повторяется в списке кафедры под № 108."
  },
  {
   "id": 100,
   "latin": "Gyrus angularis",
   "ru": "Угловая извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 101,
   "latin": "Gyrus centralis",
   "ru": "",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины. Так в списке кафедры: «центральной извилины» в анатомической номенклатуре нет — уточните у преподавателя."
  },
  {
   "id": 102,
   "latin": "Gyrus fornicatus",
   "ru": "Сводчатая извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 103,
   "latin": "Gyrus frontalis inferior, pars triangularis",
   "ru": "Нижняя лобная извилина, треугольная часть",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 104,
   "latin": "Gyrus frontalis medius",
   "ru": "Средняя лобная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 105,
   "latin": "Gyrus frontalis superior",
   "ru": "Верхняя лобная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 106,
   "latin": "Gyrus parahippocampalis",
   "ru": "Парагиппокампальная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 107,
   "latin": "Gyrus postcentralis",
   "ru": "Постцентральная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 108,
   "latin": "Gyrus precentralis",
   "ru": "Предцентральная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины. Повторяется в списке кафедры под № 99."
  },
  {
   "id": 109,
   "latin": "Gyrus supramarginalis",
   "ru": "Надкраевая извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 110,
   "latin": "Gyrus temporalis superior",
   "ru": "Верхняя височная извилина",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины. Повторяется в списке кафедры под № 98."
  },
  {
   "id": 111,
   "latin": "Hippocampus",
   "ru": "Гиппокамп",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 112,
   "latin": "Insula",
   "ru": "Островок",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 113,
   "latin": "Lamina terminalis",
   "ru": "Концевая пластинка",
   "group": "dien",
   "hint": "Промежуточный мозг и III желудочек"
  },
  {
   "id": 114,
   "latin": "Lobulus paracentralis",
   "ru": "Парацентральная долька",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 115,
   "latin": "Lobulus parietalis superior",
   "ru": "Верхняя теменная долька",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 116,
   "latin": "Lobus occipitalis",
   "ru": "Затылочная доля",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 117,
   "latin": "Metencephalon",
   "ru": "Задний мозг",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 118,
   "latin": "Nuclei basales",
   "ru": "Базальные ядра",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 119,
   "latin": "Nucleus caudatus",
   "ru": "Хвостатое ядро",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 120,
   "latin": "Nucleus dentatus",
   "ru": "Зубчатое ядро мозжечка",
   "group": "cerebellum",
   "hint": "Мозжечок"
  },
  {
   "id": 121,
   "latin": "Nucleus lentiformis",
   "ru": "Чечевицеобразное ядро",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 122,
   "latin": "Pars angularis gyri frontalis inferior",
   "ru": "",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины. Так в списке кафедры: обычно у нижней лобной извилины выделяют покрышечную, треугольную и глазничную части."
  },
  {
   "id": 123,
   "latin": "Pars centralis ventriculi lateralis",
   "ru": "Центральная часть бокового желудочка",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 124,
   "latin": "Pars opercularis",
   "ru": "Покрышечная часть нижней лобной извилины",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 125,
   "latin": "Pedunculi cerebellares inferiores",
   "ru": "Нижние мозжечковые ножки",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 126,
   "latin": "Pedunculus cerebellaris medius",
   "ru": "Средняя мозжечковая ножка",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 127,
   "latin": "Pedunculus cerebri",
   "ru": "Ножка мозга",
   "group": "stem",
   "hint": "Ствол мозга и IV желудочек"
  },
  {
   "id": 128,
   "latin": "Polus frontalis",
   "ru": "Лобный полюс",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 129,
   "latin": "Polus occipitalis",
   "ru": "Затылочный полюс",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 130,
   "latin": "Polus temporalis",
   "ru": "Височный полюс",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 131,
   "latin": "Putamen",
   "ru": "Скорлупа",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 132,
   "latin": "Septum pellucidum",
   "ru": "Прозрачная перегородка",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 133,
   "latin": "Sinus sagittalis superior",
   "ru": "Верхний сагиттальный синус",
   "group": "meninges",
   "hint": "Оболочки, цистерны, синусы"
  },
  {
   "id": 134,
   "latin": "Splenium corporis callosi",
   "ru": "Валик мозолистого тела",
   "group": "deep",
   "hint": "Конечный мозг: ядра, белое вещество, боковые желудочки"
  },
  {
   "id": 135,
   "latin": "Substantia perforata anterior",
   "ru": "Переднее продырявленное вещество",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 136,
   "latin": "Sulcus calcarinus",
   "ru": "Шпорная борозда",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 137,
   "latin": "Sulcus frontalis inferior",
   "ru": "Нижняя лобная борозда",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 138,
   "latin": "Sulcus intraparietalis",
   "ru": "Внутритеменная борозда",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 139,
   "latin": "Sulcus lateralis cerebri",
   "ru": "Латеральная борозда большого мозга",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 140,
   "latin": "Sulcus parietooccipitalis",
   "ru": "Теменно-затылочная борозда",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 141,
   "latin": "Sulcus postcentralis",
   "ru": "Постцентральная борозда",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 142,
   "latin": "Sulcus precentralis",
   "ru": "Предцентральная борозда",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  },
  {
   "id": 143,
   "latin": "Uncus",
   "ru": "Крючок",
   "group": "tel",
   "hint": "Конечный мозг: доли, борозды, извилины"
  }
 ]
};
