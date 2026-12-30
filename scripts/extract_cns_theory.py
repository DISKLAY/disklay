#!/usr/bin/env python3
"""Конспект 4 коллоквиума (ЦНС) из «Расписанной теории» → js/cns-theory-data.js.

Нужны PyMuPDF и Pillow. Текст ответов переносится дословно: выравниваются только
переносы строк PDF (слово, разорванное в узкой ячейке таблицы без дефиса,
склеивается обратно). Заголовки вопросов — из официального списка «Теория.
Коллоквиум 4» (92 вопроса); зелёные заголовки исходника служат якорями.
Таблицы, разорванные страницей, склеиваются; схемы и рисунки вырезаются в
assets/anatomy/cns-theory/pNN-K.webp (подписи схем идут в поиск).
Пометки автора конспекта и найденные ошибки — в NOTICES (видны над ответом).
Последняя страница исходника (реклама канала) не переносится.

Запуск:
  python3 scripts/extract_cns_theory.py "Расписанная теория. Коллоквиум 4.pdf" "Теория. Коллоквиум 4.pdf"
Исходные PDF в репозитории не хранятся.
"""
import json, re, sys
from pathlib import Path
import pymupdf

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'js/cns-theory-data.js'
FIGS = ROOT / 'assets/anatomy/cns-theory'
FIG_BASE = 'assets/anatomy/cns-theory/'
GREEN = 0x00b050
FIRST_PAGE, LAST_PAGE = 6, 69   # стр. 1–5 — оглавление, стр. 70 — реклама канала
FIG_SCALE = 2.2                 # рендер схем ≈ 160 dpi

# Пометки над ответом: warning — ошибка или оговорка по содержанию, info — источник/отсылка.
NOTICES = {
    73: [("warning", "В слайде о вторичных корковых центрах есть внутреннее противоречие: сначала сказано, что они получают информацию от первичных полей по ассоциативным волокнам, затем — что они «не получают афферентной информации». Корректнее: у вторичных ассоциативных полей нет прямого специфического таламического входа, но они получают корковую афферентацию от первичных и других областей.")],
    65: [("warning", "На слайде «Лимбическая система» ретикулярная формация ствола ошибочно включена в периферический отдел обонятельного мозга. Периферический отдел обонятельного мозга представлен структурами обонятельного анализатора (луковица, тракт, треугольник, переднее продырявленное вещество); ретикулярную формацию следует рассматривать как отдельную структуру, функционально связанную с лимбическими сетями.")],
    67: [("warning", "Не использовать схему со слайда, где хвостатое ядро названо «ингибитором», а всё чечевицеобразное ядро — «активатором». Стриатум (хвостатое ядро + скорлупа) является основным входом базальных ганглиев; наружный и внутренний сегменты бледного шара функционально различаются, а баланс прямого/непрямого путей регулирует выбор и подавление двигательных программ.")],
    66: [("warning", "На обзорном слайде базальные ядра представлены через упрощённые ярлыки «хвостатое ядро — ингибитор» и «чечевицеобразное ядро — активатор». Это некорректно: хвостатое ядро и скорлупа образуют стриатум (основной вход базальных ганглиев), а бледный шар включает сегменты с разными ролями; функции определяются прямым и непрямым контурами, а не делением на один ингибитор и один активатор.")],
    55: [("info", "В дополнительном слайде эпифизу приписано прямое «подавление полового созревания». Это чрезмерное упрощение: мелатонин участвует в сезонной и циркадной регуляции, а влияние на репродуктивную ось зависит от вида и контекста; не формулировать как универсальную самостоятельную функцию эпифиза у человека.")],
    53: [("warning", "Слайд с группами ядер таламуса чрезмерно упрощает функциональную классификацию: латеральное коленчатое тело — зрительное, медиальное — слуховое; вентральные передние/латеральные ядра преимущественно участвуют в моторных контурах, а вентральные задние (VPL/VPM) — в соматосенсорной передаче. Не приписывать одной «центральной группе» универсальные слуховые и вестибулярные функции."), ("warning", "Слайд с функциональными группами ядер таламуса ошибочно относит слуховые и вестибулярные центры к одной «центральной группе». Не смешивать модальности: латеральное коленчатое тело связано со зрением, медиальное — со слухом; вкусовая и вестибулярная информация переключается в других таламических ядрах и комплексах.")],
    34: [("warning", "Таблица на новом слайде полезна как обзор, но не исчерпывает состав ножек. Нижние ножки проводят задний спинно-мозжечковый, оливо-мозжечковые и другие афферентные волокна; средние — преимущественно корково-мосто-мозжечковые; верхние — преимущественно мозжечково-красноядерные/таламические эфференты и передний спинно-мозжечковый путь. Не сводить верхнюю ножку только к «зубчато-красноядерному» пути.")],
    92: [('warning', "Уточнить механизм продукции ликвора: сосудистые сплетения секретируют его преимущественно за счёт активного транспорта ионов и воды эпителиальными клетками; это не просто ультрафильтрация плазмы через капилляры и эпендиму. Эпендима желудочков не является самостоятельным главным источником ликвора.")],
    91: [('info', "Уточнить стенки нижнего рога бокового желудочка: гиппокамп образует его медиальную часть дна (пол), а не медиальную стенку. Прозрачная перегородка формирует медиальную стенку переднего рога и тела бокового желудочка.")],
    90: [('warning', "В норме ликвор не находится в субдуральном пространстве: оно является потенциальной щелью между твёрдой и паутинной оболочками. Ликвор циркулирует в субарахноидальном пространстве; эпидуральное пространство черепа в норме отсутствует.")],
    88: [('warning', "Уточнить топографию нисходящих путей: латеральный преддверно-спинномозговой путь спускается преимущественно ипсилатерально в переднем (вентральном) канатике, а не в боковом. Руброспинальный путь, напротив, проходит в боковом канатике.")],
    83: [('warning', "Уточнить слуховой путь: основные перекрещивания слуховых волокон происходят в мосту (в том числе через трапециевидное тело); латеральная петля поднимается к нижнему холмику, а от него информация направляется через ручку нижнего холмика к медиальному коленчатому телу. Не описывать нижний холмик как место основного частичного перекреста.")],
    82: [('warning', "В пути задних канатиков — медиальной петли три нейрона: I — спинномозговой узел, II — тонкое и клиновидное ядра продолговатого мозга, III — таламус. Постцентральная извилина получает таламокортикальные проекции и не является отдельным «IV нейроном».")],
    81: [('warning', "Для спинно-мозжечковых путей не следует обозначать мозжечковую кору как третий нейрон. В стандартной схеме тела I нейрона находятся в спинномозговом узле, а нейроны второго порядка — в спинальных ядрах/пограничных клетках; их аксоны направляются в мозжечок.")],
    80: [('warning', "В классическом восходящем пути тактильной чувствительности к коре три нейрона, а не четыре: I — спинномозговой узел, II — спинной мозг или ядра задних канатиков (в зависимости от компонента), III — таламус. Кора является местом окончания таламокортикальных волокон, а не отдельным «IV нейроном».")],
    79: [('warning', "В классическом спиноталамическом пути три нейрона: I — в спинномозговом узле, II — в заднем роге спинного мозга, III — в таламусе. Кора получает проекцию от третьего нейрона; отдельного «IV нейрона» в постцентральной извилине в этой схеме нет. Выпадение боли и температуры при гемисекции также зависит от уровня и неполного перекрытия сегментарных зон.")],
    75: [('warning', "Не относить зрительную и слуховую лучистости к задней части задней ножки внутренней капсулы: зрительная лучистость проходит преимущественно через ретролентикулярную часть, слуховая — через сублентикулярную часть. В задней ножке проходят корково-спинномозговые и таламокортикальные волокна.")],
    74: [('warning', "Уточнить локализацию центра письма: классическая зона Экнера располагается в задних отделах средней лобной извилины доминантного полушария, а не в надкраевой извилине. Угловая извилина связана прежде всего с обработкой письменной речи и чтением.")],
    71: [('warning', "Не объединять обонятельный и вкусовой корковые центры в крючке. Первичная обонятельная кора связана с пириформной корой и областью крючка; первичная вкусовая кора располагается преимущественно в островке и лобном оперкулуме.")],
    69: [('warning', "Исправить описание соматотопии и симптомов поражения: формулировка «проксимальнее — в ноге, дистальнее — в лице» анатомически некорректна. Представительство ноги расположено преимущественно медиально (парацентральная долька), лица — латерально в нижней части постцентральной извилины.")],
    45: [('warning', "Центральный покрышечный путь не следует описывать как связь ядер олив с базальными ганглиями. В частности, он содержит нисходящие волокна от красного ядра к нижней оливе (руброоливарные связи); это не прямой путь к базальным ядрам.")],
    42: [('info', "Формулировка «поражение → мгновенная смерть» чрезмерно категорична. Повреждение жизненно важных дыхательных и сердечно-сосудистых нейронных сетей продолговатого мозга может быть смертельно опасным, но исход зависит от локализации, объёма и характера повреждения.")],
    28: [('warning', "Уточнить происхождение гипофиза: нейрогипофиз развивается из нейроэктодермы промежуточного мозга (воронки), а аденогипофиз — из эктодермального выпячивания первичной ротовой полости (кармана Ратке). Нельзя представлять весь гипофиз как производное промежуточного мозга."), ('warning', "На обзорном слайде указано 10 пар черепных нервов — это ошибка: у человека 12 пар. Не переносить это число в ответ; 31 пара спинномозговых нервов указана верно.")],
    27: [('warning', "Не указывать ликвор в эпидуральном или субдуральном пространстве: в норме эпидуральное пространство содержит жировую клетчатку и венозные сплетения, субдуральное является потенциальной щелью. Ликвор находится в субарахноидальном пространстве.")],
    22: [('warning', "Топография и происхождение путей описаны неточно: ядро Кларка располагается в промежуточной зоне серого вещества (пластинка VII), а передний спинно-мозжечковый путь начинается преимущественно от спинальных пограничных клеток; его не следует приписывать собственному ядру заднего рога."), ("warning", "В дополнительном слайде перепутаны функциональные характеристики substantia gelatinosa и nucleus proprius: желатинозное вещество заднего рога участвует прежде всего в обработке и модуляции болевой и температурной чувствительности, тогда как собственное ядро заднего рога связано преимущественно с обработкой тактильной информации. Не переносить на схему обратное соответствие «желатинозное вещество — давление/осязание, собственное ядро — боль/температура».")],
    21: [('warning', "Уточнить сегментарный диапазон симпатических преганглионарных нейронов: классически они расположены в боковых рогах T1–L2 (в некоторых источниках — до L3), а не C8–L2.")],
    7: [('warning', "В классификации коры не следует относить миндалевидное тело к коре: это комплекс подкорковых ядер. Не смешивать филогенетические типы коры с лимбическими структурами; поясная извилина и гиппокампальная формация имеют разный корковый тип.")],
    3: [('warning', "В таблице неверно указана локализация вставочных нейронов: они находятся в сером веществе ЦНС, а не в задних корешках. Задние корешки содержат центральные отростки псевдоуниполярных чувствительных нейронов. Также диапазон симпатических преганглионарных нейронов следует указывать как грудопоясничный отдел (обычно T1–L2), а не C8–L2.")],
    2: [('warning', "Уточнить происхождение микроглии: резидентная микроглия ЦНС в норме происходит преимущественно из макрофагов желточного мешка и поддерживает популяцию локальным самообновлением; формулировка «из моноцитов крови» некорректна как общее описание.")],
    20: [('warning', 'Для количественного распределения сегментов использовать версию лекционного слайда 61: всего 31 сегмент — шейных 8, грудных 12, поясничных 5, крестцовых 5 и копчиковый 1. Вариант «31–33» и диапазон 1–3 копчиковых сегмента из импортированного ответа не использовать.')],
    86: [('warning', 'Для доли волокон, перекрещивающихся на уровне перекреста пирамид, указывать диапазон 80–90%: в письменном ответе приведено 80%, на слайде 70 презентации «Проводящие пути» — 90%.')],
    30: [('warning', "В исходном ответе есть противоречие: сначала основание моста описано как содержащее только белое вещество, но далее перечислены собственные ядра моста. Собственные ядра действительно располагаются в основании моста между волокнами; формулировку «только белое вещество» не использовать.")],
    39: [('warning', "Требует анатомического уточнения: среднемозговое ядро тройничного нерва содержит тела первичных чувствительных псевдоуниполярных нейронов, а не вставочные нейроны. Его основная функция связана с проприоцептивной чувствительностью. Вестибулярные и улитковые ядра — разные функциональные группы, их не следует объединять.")],
    40: [('warning', "Требует топографического уточнения: лицевой холмик связан с ядром отводящего нерва и огибающими его волокнами лицевого нерва; двигательное ядро лицевого нерва лежит глубже. Двойное ядро (nucleus ambiguus) находится в продолговатом мозге и не проецируется на треугольник блуждающего нерва; последний связан с дорсальным ядром блуждающего нерва.")],
    41: [('info', "Уточнить связи вегетативных ядер с периферическими парасимпатическими узлами: III — ресничный узел; VII — крылонёбный и поднижнечелюстной; IX — ушной; X — интрамуральные и другие периферические ганглии. Не приписывать всем ядрам самостоятельную поверхностную проекцию на ромбовидную ямку.")],
    47: [('info', "Классификация в ответе упрощена. Филогенетическое деление мозжечка не совпадает полностью с делением на анатомические доли; компоненты archi-, paleo- и neocerebellum следует обозначать как преимущественные области, а не как строго изолированные части.")],
    49: [('info', "Эфферентные связи paleocerebellum в ответе чрезмерно обобщены. Следует различать выходы червя через ядро шатра к вестибулярным и ретикулярным структурам и выходы промежуточной зоны через промежуточные ядра мозжечка к красному ядру и таламусу.")],
    57: [('info', "Ответ раскрывает преимущественно субталамическое ядро. Для более полной краткой характеристики субталамической области следует отдельно упомянуть zona incerta и поля Фореля; это дополнительные анатомические сведения, а не подробное описание базальных ядер.")],
    59: [('info', "Описание нейросекреции неполное: необходимо различать крупноклеточную систему (вазопрессин и окситоцин, поступающие в нейрогипофиз) и мелкоклеточную систему (либерины и статины, поступающие через портальную систему к аденогипофизу). Термин «гипоталамо-гипофизарная система» точнее, чем «сеть».")],
    19: [('warning', 'Пометка автора конспекта: в вопросах такого типа дана краткая характеристика, '
                     'составленная нейросетью (DeepSeek); автор рекомендует читать материалы, по которым готовились к занятиям.')],
    33: [('warning', 'Ошибка в исходнике: «Сверху: Продолговатый мозг» — сверху средний мозг граничит не с продолговатым, '
                     'а с промежуточным мозгом (зрительные тракты, сосцевидные тела, задние края таламусов); снизу — мост. '
                     'Текст ниже оставлен как в исходнике.')],
    51: [('info', "Вопрос раскрывается через Q34 «Макроанатомия ножек мозжечка»: там приведены три пары ножек, их соединения со стволом и основные афферентные/эфферентные пути. Слайд 132 презентации «Спинной мозг» показывает топографические связи. Таблицу Q34 следует воспринимать как перечень основных, а не исчерпывающий состав всех волокон.")],
    76: [('info', "Самостоятельного письменного ответа нет, но классификация представлена на связанных слайдах: слайд 74 презентации «Конечный мозг» (ассоциативные, комиссуральные и проекционные волокна), слайды 2–4 и 39–40 презентации «Проводящие пути» (общая характеристика и деление проекционных путей). Подробности ассоциативных/комиссуральных путей даны на слайдах 10–35, проекционных — начиная со слайда 42; вопросы 77 и 78 раскрывают эти группы.")],
    84: [('info', 'Пометка автора конспекта: текст скопирован из учебника Гайворонского.')],
}
NOTICE_CHECK = {33: 'Сверху: Продолговатый мозг'}   # фраза, к которой относится пометка
REFS = {51: [34], 76: [77, 78]}                    # вопросы без ответа → где этот материал
# Шапка, которую страница разрезала посередине (верх — на прошлой странице, без рамки таблицы).
SPLIT_HEADERS = {(34, 31): ['Ножка (Pedunculus cerebellaris)', 'Соединяет мозжечок с...', 'Проходит в составе...', 'Основные проводящие пути']}


def clean(s):
    return re.sub(r'\s+', ' ', s.replace('\uf0b7', '•').replace('\uf0a7', '•').replace('\u00a0', ' '))


def official_titles(pdf):
    text = '\n'.join(p.get_text() for p in pymupdf.open(pdf))
    titles, cur = {}, None
    for raw in text.splitlines():
        line = clean(raw).strip()
        if not line:
            continue
        m = re.match(r'^(\d{1,2})\.\s*(.+)$', line)
        if m and int(m.group(1)) == (cur or 0) + 1:
            cur = int(m.group(1)); titles[cur] = m.group(2)
        elif cur and not re.match(r'^(Теория|Коллоквиум)', line):
            titles[cur] += ' ' + line
    titles = {k: re.sub(r'\s+', ' ', v).strip() for k, v in titles.items()}
    if sorted(titles) != list(range(1, 93)):
        sys.exit('Официальный список: ожидалось 92 вопроса, найдено %d' % len(titles))
    return titles


def glue(prev, nxt, broken=False):
    """Склейка двух строк. «корково-» + «спинномозговой» — без пробела; слово,
    разорванное узкой ячейкой (broken), — тоже; иначе через пробел."""
    if not prev:
        return nxt.lstrip()
    p = prev.rstrip()
    if re.search(r'[A-Za-zА-Яа-яЁё]-$', p) or (broken and re.match(r'[a-zа-яё]', nxt)):
        return p + nxt.lstrip()
    return p + ' ' + nxt.lstrip()


def join_cell(lines, right=None):
    """Строки ячейки [(text, x1)] → текст. Узкие ячейки рвут слова без дефиса
    («ромбовидн|ую», «Мотонейрон|ы»): у такой строки в PDF нет конечного пробела,
    а у обычного переноса по словам он есть («рогах |серого»)."""
    out = ''
    for text, _ in lines:
        broken = bool(out) and not out[-1].isspace() and re.search(r'[A-Za-zА-Яа-яЁё]$', out) and re.match(r'[a-zа-яё]', text.lstrip())
        out = glue(out, text, bool(broken))
        if text[-1:].isspace():
            out = out.rstrip() + ' '
    return re.sub(r'(\S) \)', r'\1)', out.strip())   # «внутренней |)» — скобка на своей строке


class PageChars:
    """Символы страницы: символ принадлежит той ячейке/рисунку, где его центр."""
    def __init__(self, page):
        self.lines = []
        for b in page.get_text('rawdict')['blocks']:
            if b['type'] != 0:
                continue
            for line in b['lines']:
                chars = []
                for sp in line['spans']:
                    for ch in sp['chars']:
                        x0, y0, x1, y1 = ch['bbox']
                        chars.append(((x0 + x1) / 2, (y0 + y1) / 2, ch['c'], sp['color'], 'Bold' in sp['font'], x1))
                if chars:
                    self.lines.append((line['dir'], line['bbox'], chars))

    def inside(self, rect, spaced=False):
        x0, y0, x1, y1 = rect
        for d, bb, chars in self.lines:
            idx = [i for i, c in enumerate(chars) if x0 <= c[0] <= x1 and y0 <= c[1] <= y1]
            got = [chars[i] for i in idx]
            if got and ''.join(c[2] for c in got).strip():
                if spaced:
                    # Конечный пробел строки мог выпасть за рамку ячейки: смотрим на сам PDF.
                    k = idx[-1]
                    end = chars[k][2].isspace() or (k + 1 < len(chars) and chars[k + 1][2].isspace())
                    got = got + [(0, 0, ' ', 0, False, 0)] if end and not chars[k][2].isspace() else got
                yield d, bb, got

    def cell_lines(self, rect):
        """Строки внутри прямоугольника: [(text, x1)] сверху вниз (повёрнутые — слева направо)."""
        got = [(d, bb, clean(''.join(c[2] for c in cs)), max(c[5] for c in cs if c[2].strip())) for d, bb, cs in self.inside(rect, True)]
        if got and all(d != (1.0, 0.0) for d, *_ in got):
            got.sort(key=lambda l: l[1][0])
        else:
            got.sort(key=lambda l: (round(l[1][3]), l[1][0]))
        merged = []
        for d, bb, t, x1 in got:                     # кусочки одной базовой линии
            if merged and d == (1.0, 0.0) and abs(merged[-1][0][3] - bb[3]) < 2.5:
                merged[-1] = (bb, merged[-1][1].rstrip() + ' ' + t.lstrip(), max(x1, merged[-1][2]))
            else:
                merged.append((bb, t, x1))
        return [(t, x1) for _, t, x1 in merged if t.strip()]

    def style(self, rect):
        """(зелёный?, весь жирный?, есть текст?) для прямоугольника."""
        cs = [c for _, _, got in self.inside(rect) for c in got if c[2].strip()]
        if not cs:
            return False, False, False
        return cs[0][3] == GREEN, all(c[4] for c in cs), True


def line_records(page, skip):
    """Строки вне таблиц и рисунков: одна запись на базовую линию, с жирным."""
    spans = []
    for b in page.get_text('dict')['blocks']:
        if b['type'] != 0:
            continue
        for line in b['lines']:
            if line['dir'] != (1.0, 0.0):
                continue
            for s in line['spans']:
                cx, cy = (s['bbox'][0] + s['bbox'][2]) / 2, (s['bbox'][1] + s['bbox'][3]) / 2
                if any(r.x0 - 2 <= cx <= r.x1 + 2 and r.y0 - 2 <= cy <= r.y1 + 2 for r in skip):
                    continue
                spans.append(s)
    spans.sort(key=lambda s: (round(s['origin'][1]), s['bbox'][0]))
    rows = []
    for s in spans:
        if rows and abs(rows[-1][0]['origin'][1] - s['origin'][1]) < 2.5:
            rows[-1].append(s)
        else:
            rows.append([s])
    out = []
    for row in rows:
        row.sort(key=lambda s: s['bbox'][0])
        runs, prev = [], None
        for s in row:
            t = clean(s['text'])
            if prev is not None and s['bbox'][0] - prev > 1.5 and runs and not runs[-1]['text'].endswith(' ') and not t.startswith(' '):
                t = ' ' + t
            bold = 'Bold' in s['font'] and bool(t.strip())
            if runs and (runs[-1]['bold'] == bold or not t.strip()):
                runs[-1]['text'] += t
            elif t.strip() or runs:
                runs.append({'text': t, 'bold': bold})
            prev = s['bbox'][2]
        text = ''.join(r['text'] for r in runs)
        if not text.strip():
            continue
        main = max(row, key=lambda s: len(s['text'].strip()))
        visible = [s for s in row if s['text'].strip()]
        out.append({'x': min(s['bbox'][0] for s in visible), 'y': min(s['bbox'][1] for s in visible),
                    'x1': max(s['bbox'][2] for s in visible), 'runs': runs, 'text': text,
                    'green': main['color'] == GREEN})
    return out


def near(a, b, gap):
    return b.x0 < a.x1 + gap and b.x1 > a.x0 - gap and b.y0 < a.y1 + gap and b.y1 > a.y0 - gap


def figures(page, tables):
    """Схемы и рисунки: картинки + линии-связки рядом с ними (вне таблиц)."""
    groups = [pymupdf.Rect(i['bbox']) for i in page.get_image_info()]
    if not groups:
        return []
    pool = [pymupdf.Rect(dr['rect']) for dr in page.get_drawings()
            if dr.get('fill') != (1.0, 1.0, 1.0) and not any(pymupdf.Rect(t.bbox).contains(pymupdf.Rect(dr['rect'])) for t in tables)]
    changed = True
    while changed:
        changed = False
        for i in range(len(groups)):
            j = next((j for j in range(i + 1, len(groups)) if near(groups[i], groups[j], 30)), None)
            if j is not None:
                groups[i] |= groups.pop(j); changed = True; break
        if changed:
            continue
        for k, r in enumerate(pool):
            i = next((i for i, g in enumerate(groups) if near(g, r, 12)), None)
            if i is not None:                         # Rect |= не меняет объект в списке — присваиваем
                groups[i] = groups[i] | pool.pop(k); changed = True; break
    return sorted(groups, key=lambda r: r.y0)


def table_rows(page, t, chars):
    """Сетка таблицы → строки ячеек [[[(text, x1)], …], …] с колонками по x.
    Строки find_tables, между которыми нет линейки во всю ширину, — одна строка таблицы."""
    width = t.bbox[2] - t.bbox[0]
    cover = {}                                       # y линейки → суммарная длина кусков
    for dr in page.get_drawings():
        r = dr['rect']
        if r.height < 2 and t.bbox[0] - 3 <= r.x0 and r.x1 <= t.bbox[2] + 3 and t.bbox[1] - 3 <= r.y0 <= t.bbox[3] + 3:
            y = next((k for k in cover if abs(k - r.y0) < 1.2), r.y0)
            cover[y] = cover.get(y, 0) + r.width
    rules = sorted(y for y, w in cover.items() if w > 0.6 * width)
    ncol = max(len(r.cells) for r in t.rows)
    # Обрывок внутри большой ячейки (p36: «Медиальное возвышение» — своя «колонка» внутри
    # третьей) дал бы текст дважды: символы берутся по центру, без исключения.
    every = [bb for r in t.rows for bb in r.cells if bb]
    inner = lambda bb: any(o != bb and o[0] - 1 <= bb[0] and o[1] - 1 <= bb[1] and bb[2] <= o[2] + 1 and bb[3] <= o[3] + 1
                           and (o[2] - o[0]) * (o[3] - o[1]) > (bb[2] - bb[0]) * (bb[3] - bb[1]) for o in every)
    bands = []
    for r in t.rows:
        r_cells = [None if bb and inner(bb) else bb for bb in r.cells]
        ys = [bb[1] for bb in r_cells if bb] + [bb[3] for bb in r_cells if bb]
        if not ys:
            continue
        mid = (min(ys) + max(ys)) / 2
        band = sum(1 for y in rules if y <= mid) if rules else len(bands)
        cells = [chars.cell_lines(bb) if bb else [] for bb in r_cells] + [[]] * (ncol - len(r_cells))
        boxes = list(r_cells) + [None] * (ncol - len(r_cells))
        if bands and bands[-1][0] == band:
            for k in range(ncol):
                if boxes[k] and tuple(boxes[k]) in bands[-1][3][k]:
                    continue                          # объединённая ячейка есть в обеих подстроках
                bands[-1][1][k] = bands[-1][1][k] + cells[k]
                if boxes[k]:
                    bands[-1][3][k].add(tuple(boxes[k]))
                if boxes[k] and not bands[-1][2][k]:
                    bands[-1][2][k] = boxes[k]
        else:
            bands.append([band, cells, boxes, [{tuple(b)} if b else set() for b in boxes]])
    # Границы колонок — самые частые x0/x1 по строкам (объединённые ячейки — исключение).
    mode = lambda vals: max(set(vals), key=vals.count)
    bounds = []
    for k in range(ncol):
        bbs = [r.cells[k] for r in t.rows if k < len(r.cells) and r.cells[k]]
        bounds.append((mode([round(b[0]) for b in bbs]), mode([round(b[2]) for b in bbs])) if bbs else None)
    return [(cells, boxes) for _, cells, boxes, _ in bands], bounds


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    from PIL import Image
    titles = official_titles(sys.argv[2])
    doc = pymupdf.open(sys.argv[1])
    if len(doc) != 70:
        sys.exit('Ожидался исходник на 70 страниц, в PDF %d' % len(doc))
    FIGS.mkdir(parents=True, exist_ok=True)
    for old in FIGS.glob('*.webp'):
        old.unlink()

    flow = []                                         # строки, таблицы, рисунки по порядку
    for pn in range(FIRST_PAGE, LAST_PAGE + 1):
        page = doc[pn - 1]
        tables = page.find_tables().tables
        figs = figures(page, tables)
        chars = PageChars(page)
        items = [('line', l['y'], l) for l in line_records(page, [pymupdf.Rect(t.bbox) for t in tables] + figs)]
        items += [('table', t.bbox[1], t) for t in tables] + [('figure', f.y0, f) for f in figs]
        for kind, _, obj in sorted(items, key=lambda it: it[1]):
            flow.append((pn, kind, obj, page, chars))

    questions, cur, expect, head, para, prev_line, fig_no, pending = [], None, 1, None, None, None, {}, []

    def close_para():
        nonlocal para
        if para and cur is not None:
            runs = []
            for line in para['lines']:
                line = [dict(r) for r in line]
                if runs:
                    joined = glue(''.join(r['text'] for r in runs), line[0]['text'])
                    prefix = ''.join(r['text'] for r in runs).rstrip()
                    runs[-1]['text'] = runs[-1]['text'].rstrip() + joined[len(prefix):len(joined) - len(line[0]['text'].lstrip())]
                    line[0]['text'] = line[0]['text'].lstrip()
                for r in line:
                    if runs and runs[-1]['bold'] == r['bold']:
                        runs[-1]['text'] += r['text']
                    else:
                        runs.append(r)
            for r in runs:
                r['text'] = re.sub(r' {2,}', ' ', r['text'])
            if runs:
                runs[0]['text'] = runs[0]['text'].lstrip(); runs[-1]['text'] = runs[-1]['text'].rstrip()
            runs = [r for r in runs if r['text']]
            if runs:
                cur['blocks'].append({'type': para['type'], 'page': para['page'], 'runs': runs})
        para = None
        if pending and cur is not None:
            cur['blocks'].extend(pending); pending.clear()

    def finish_head():
        nonlocal head, cur
        if head is not None:
            cur = {'id': head[0], 'title': titles[head[0]], 'pages': [head[1]], 'blocks': []}
            questions.append(cur)
            head = None

    for pn, kind, obj, page, chars in flow:
        if kind == 'line':
            l = obj
            m = re.match(r'^\s*(\d{1,2})\.\s*', l['text'])
            if l['green'] and m and int(m.group(1)) == expect and l['x'] < 95:
                close_para(); finish_head()
                head = [expect, pn, l['y']]; expect += 1; prev_line = None
                continue
            if head is not None and l['green'] and l['x'] > 95 and head[1] == pn and l['y'] - head[2] < 24:
                head[2] = l['y']; continue            # продолжение заголовка вопроса
            finish_head()
            if cur is None:
                continue
            if pn not in cur['pages']:
                cur['pages'].append(pn)
            text = l['text'].strip()
            item = bool(re.match(r'^(•|-|–|—|\d+[.)]\s|[IVX]+\.\s|[а-яa-z]\.\s|[а-я]\)\s)', text))
            new = (para is None or l['green'] != (para['type'] == 'heading') or item or
                   (prev_line[0] == pn and l['y'] - prev_line[1] > 23) or
                   (prev_line[0] != pn and prev_line[2] < 500) or
                   (prev_line[0] == pn and para['type'] != 'list' and l['x'] - prev_line[3] > 12))
            if new:
                close_para()
                para = {'type': 'heading' if l['green'] else 'list' if item else 'text', 'page': pn, 'lines': []}
            para['lines'].append(l['runs'])
            prev_line = (pn, l['y'], l['x1'], l['x'])
            continue
        finish_head()
        if cur is None:
            continue
        if pn not in cur['pages']:
            cur['pages'].append(pn)
        wrapped = kind == 'figure' and obj.width < 330 and para is not None
        if not wrapped:
            close_para(); prev_line = None
        if kind == 'figure':
            r = (obj + (-1, -1, 1, 1)) & page.rect
            fig_no[pn] = fig_no.get(pn, 0) + 1
            name = 'p%02d-%d.webp' % (pn, fig_no[pn])
            pix = page.get_pixmap(matrix=pymupdf.Matrix(FIG_SCALE, FIG_SCALE), clip=r)
            Image.frombytes('RGB', (pix.width, pix.height), pix.samples).save(FIGS / name, quality=80, method=6)
            fig = {'type': 'figure', 'page': pn, 'src': FIG_BASE + name, 'w': pix.width, 'h': pix.height}
            alt = re.sub(r'\s+', ' ', ' '.join(t for t, _ in chars.cell_lines(tuple(obj + (-2, -2, 2, 2))))).strip()
            if alt:
                fig['text'] = alt                       # подписи схемы — для поиска и alt
            if wrapped:
                pending.append(fig)                     # текст обтекает рисунок — рисунок после абзаца
            else:
                cur['blocks'].append(fig)
            continue

        rows, bounds = table_rows(page, obj, chars)
        last = cur['blocks'][-1] if cur['blocks'] else None
        cont = bool(last and last['type'] == 'table' and obj.bbox[1] < 75 and last.get('_page') == pn - 1)
        split = SPLIT_HEADERS.get((cur['id'], pn))
        if split and last and last['type'] == 'heading':
            cur['blocks'].pop(); last = None; cont = False  # верх разрезанной шапки
        def style(cells_boxes):
            boxes = [b for b in cells_boxes[1] if b]
            return chars.style((min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)))
        if cont:
            cols = last['_cols']
            block = last
            header = style(rows[0])[0]               # повтор шапки на новой странице
        else:
            block = {'type': 'table', 'page': pn, 'headers': [], 'rows': []}
            first = [join_cell(c, 1e9) for c in rows[0][0]]
            if len(rows) > 1 and sum(1 for x in first if x) == 1 and (sum(1 for b in rows[0][1] if b) == 1 or style(rows[1])[0]):
                block['caption'] = next(x for x in first if x); rows = rows[1:]
            green, _, _ = style(rows[0])
            row2 = rows[1] if len(rows) > 1 else None
            plain_head = (not any(chars.style(b)[1] for b in rows[0][1] if b) and row2 is not None
                          and row2[1][0] is not None and chars.style(row2[1][0])[1])
            # шапка одна внизу страницы, данные — на следующей (вопрос 90, p66)
            lone_head = (len(rows) == 1 and obj.bbox[3] > page.rect.height - 120
                         and all(join_cell(c, 1e9) for c in rows[0][0])
                         and not any(chars.style(b)[1] for b in rows[0][1] if b))
            header = bool(split) or green or plain_head or lone_head
            heads = [join_cell(c, 1e9) for c in rows[0][0]]
            cols = []
            for k, bnd in enumerate(bounds):        # колонка без заголовка — часть соседней слева
                if bnd is None or not any(r[0][k] for r in rows):
                    continue
                if cols and bnd[0] >= cols[-1][0] - 2 and bnd[1] <= cols[-1][1] + 2:
                    continue                          # обрывок внутри предыдущей колонки
                if header and not split and cols and not heads[k]:
                    cols[-1] = (cols[-1][0], max(cols[-1][1], bnd[1]))
                else:
                    cols.append(bnd)
            if split and len(split) != len(cols):
                sys.exit('Вопрос %d: шапка из SPLIT_HEADERS на %d колонок, в таблице %d' % (cur['id'], len(split), len(cols)))
            block['_cols'] = cols
            cur['blocks'].append(block)

        def place(cells, boxes):
            out = [[] for _ in cols]
            for lines, bb in zip(cells, boxes):
                if not bb or not lines:
                    continue
                cx = (bb[0] + bb[2]) / 2
                k = next((i for i, (a, b) in enumerate(cols) if a - 2 <= cx <= b + 2),
                         min(range(len(cols)), key=lambda i: abs((cols[i][0] + cols[i][1]) / 2 - cx)))
                out[k] += lines
            return out
        placed = [place(c, b) for c, b in rows]
        if header:
            if not cont:
                block['headers'] = split or [join_cell(c, cols[i][1]) for i, c in enumerate(placed[0])]
            placed = placed[1:]
        for i, row in enumerate(placed):
            if not any(row):
                continue
            tail = cont and i == 0 and row[0] and not any(row[1:])   # «Ядро подъязычного | нерва (XII)», p36→37
            if (not row[0] or tail) and block.get('_raw'):  # продолжение строки, разорванной страницей
                block['_raw'][-1] = [a + b for a, b in zip(block['_raw'][-1], row)]
            else:
                block.setdefault('_raw', []).append(row)
        block['_page'] = pn
    close_para(); finish_head()

    if [q['id'] for q in questions] != list(range(1, 93)):
        sys.exit('Найдены заголовки не всех 92 вопросов: …%s' % [q['id'] for q in questions][-5:])
    for q in questions:
        for b in q['blocks']:
            if b['type'] == 'table':
                b['rows'] = [[join_cell(c, b['_cols'][i][1]) for i, c in enumerate(r)] for r in b.pop('_raw', [])]
                b.pop('_cols'); b.pop('_page')
        plain = ' '.join(''.join(r['text'] for r in b.get('runs', [])) + ' '.join(sum(b.get('rows', []), [])) for b in q['blocks'])
        need = NOTICE_CHECK.get(q['id'])
        if need and need not in plain:
            sys.exit('Вопрос %d: в тексте нет «%s» — проверь пометку' % (q['id'], need))
        if q['id'] in NOTICES:
            q['notices'] = [{'type': k, 'text': v} for k, v in NOTICES[q['id']]]
        if not q['blocks'] and q['id'] not in REFS:
            sys.exit('Вопрос %d без текста' % q['id'])
        if q['blocks'] and q['id'] in REFS:
            sys.exit('Вопрос %d: в исходнике появился ответ — убери его из REFS' % q['id'])
        if q['id'] in REFS:
            q['refs'] = REFS[q['id']]
    header = ('/* Сгенерировано scripts/extract_cns_theory.py — не править вручную.\n'
              '   Конспект 4 коллоквиума (ЦНС): 92 вопроса официального списка, ответы дословно\n'
              '   из «Расписанной теории»; рисунки — assets/anatomy/cns-theory/. */\n')
    OUT.write_text(header + 'window.CnsTheoryData = ' + json.dumps(questions, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf8')
    count = lambda t: sum(1 for q in questions for b in q['blocks'] if b['type'] == t)
    print('Вопросов %d, блоков %d, таблиц %d, рисунков %d → %s' % (
        len(questions), sum(len(q['blocks']) for q in questions), count('table'), count('figure'), OUT.relative_to(ROOT)))


if __name__ == '__main__':
    main()
