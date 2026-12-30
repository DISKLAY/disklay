#!/usr/bin/env python3
"""Презентации кафедры к 4 коллоквиуму (ЦНС) → js/cns-slides-data.js
(window.CnsSlidesData) и рисунки assets/anatomy/cns-slides/<колода>-NNN-K.webp.

Слайды раскладываются по 92 вопросам официального списка таблицей MAP ниже —
это редакционное решение, а не разметка презентаций. Слайды-заставки (только
название раздела) не переносятся. На экране конспекта слайды показываются под
ответом в блоке «Из презентации».

Текст слайда — дословно; цветное и жирное выделение становится жирным. Рисунки
(картинки слайда вместе с подписями поверх них) вырезаются из страницы; текст
внутри рисунка в абзацы не идёт, но остаётся в поиске.

    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
    .venv/bin/python scripts/extract_cns_slides.py "Промежуточный мозг.pdf" "Конечный мозг.pdf" \\
        "Проводящие пути.pdf" "Спинной мозг, ствол-compressed.pdf"
    .venv/bin/python scripts/extract_cns_slides.py --dump ... > /tmp/slides.txt   # текст для сверки MAP

PDF в репозитории не хранятся. Ручные правки js/cns-slides-data.js затрутся.
"""
import io
import json
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
OUT_JS = ROOT / 'js' / 'cns-slides-data.js'
FIGS = ROOT / 'assets' / 'anatomy' / 'cns-slides'

HIDDEN_SLIDES = {
    ("spinal", 53): "Неверное распределение функций substantia gelatinosa и nucleus proprius на изображении слайда.",
    ("spinal", 54): "Неверно указан диапазон симпатических преганглионарных нейронов.",
    ("spinal", 98): "Ошибочная схема проекций ядер черепных нервов на ромбовидную ямку.",
    ("spinal", 99): "Ошибочная схема проекций и топографии ядер черепных нервов.",
    ("dien", 4): "В исходном изображении перепутаны названия вторичных мозговых пузырей.",
    ("dien", 7): "Чрезмерно абсолютная формулировка о переключении всех сознательных чувствительных путей в таламус.",
    ("dien", 12): "Неверное обобщение функций ядер таламуса как единого центра всех чувствительных и экстрапирамидных путей.",
    ("dien", 13): "Устаревшее и чрезмерно упрощённое описание функциональных групп ядер таламуса.",
    ("dien", 14): "Ошибочная функциональная классификация ядер таламуса.",
    ("dien", 15): "Ошибочная схема переключения обонятельного пути.",
    ("dien", 16): "Подушка таламуса ошибочно указана как основной релейный центр зрения вместо латерального коленчатого тела.",
    ("dien", 17): "Смешаны моторные ядра VA/VL и соматосенсорное переключение VPL/VPM.",
    ("dien", 18): "Ошибочно приписана обработка слуховой и вестибулярной информации срединным ядрам таламуса.",
    ("dien", 20): "Смешаны медиальная, спинальная, тригеминальная и латеральная петли.",
    ("dien", 55): "Неверно указано, что ликвор оттекает из субарахноидального пространства в субдуральное.",
    ("tel", 56): "Праксис ошибочно локализован в одной извилине и жёстко привязан к ведущей руке.",
    ("tel", 58): "Корковая вестибулярная сеть чрезмерно узко и неточно локализована в средней и нижней височных извилинах.",
    ("tel", 60): "Неверная локализация первичной вкусовой коры.",
    ("tel", 61): "Неверная локализация первичной обонятельной коры.",
    ("tel", 68): "Ошибочно объединены поля 4–9 Бродмана в одну двигательную зону.",
    ("paths", 6): "Ошибочно распределены афферентные и эфферентные волокна по отделам внутренней капсулы.",
    ("paths", 46): "Устаревшая и неверная жёсткая привязка температурных рецепторов к тельцам Руффини и Краузе.",
    ("paths", 47): "Стереогноз ошибочно приписан переднему спиноталамическому тракту.",
    ("paths", 48): "Использован неверный термин «задний спиноталамический путь» и смешаны разные петли ствола.",
    ("paths", 63): "Спинальная и другие петли ошибочно представлены как части медиальной петли.",
    ("paths", 64): "Неточно описан ход и конечные переключения латеральной петли слухового пути.",
    ("paths", 70): "Кортикоспинальный путь ошибочно сведён только к клеткам Беца и универсальной двухнейронной схеме.",
    ("paths", 71): "Передний кортикоспинальный путь ошибочно назван полностью перекрещённым.",
    ("paths", 72): "Слишком категорично описана исключительно контралатеральная корковая иннервация всего ядра XII.",
    ("paths", 92): "Смешаны латеральный и медиальный преддверно-спинномозговые пути.",
    ("paths", 94): "Оливо-спинномозговой путь у человека представлен как установленный стандартный тракт, хотя его существование спорно.",
    ("paths", 95): "Оливо-спинномозговой путь у человека представлен как установленный стандартный тракт, хотя его существование спорно.",
    ("paths", 97): "Медиальный продольный пучок ошибочно представлен как начинающийся исключительно в ядрах Кахаля и Даркшевича.",
    ("spinal", 8): "Устаревшая жёсткая привязка температурных модальностей к тельцам Руффини и Краузе.",
    ("paths", 45): "Передний спиноталамический путь ошибочно представлен как проводник стереогноза.",
    ("paths", 67): "Оливо-спинномозговой путь включён в стандартный перечень установленных путей человека.",
    ("paths", 136): "На схеме оливо-спинномозговой путь представлен как установленный нисходящий тракт человека.",
    ("paths", 100): "Медиальный продольный пучок ошибочно описан как простая двухнейронная цепь.",
}

# Колода определяется по тексту первого слайда.
DECKS = [
    ('spinal', 'ВВЕДЕНИЕ В НЕЙРОАНАТОМИЮ', 'Введение в нейроанатомию. Спинной мозг, ствол и мозжечок', 135),
    ('dien', 'ПРОМЕЖУТОЧНОГО МОЗГА', 'Анатомия промежуточного мозга', 55),
    ('tel', 'КОНЕЧНОГО МОЗГА', 'Анатомия конечного мозга', 76),
    ('paths', 'ПРОВОДЯЩИЕ ПУТИ', 'Проводящие пути головного и спинного мозга', 136),
]

# колода → [(первый слайд, последний слайд, [вопросы])]. Слайды вне таблицы не переносятся.
MAP = {
    'spinal': [
        (2, 5, [2]), (6, 8, [3]), (9, 9, [2, 4]), (10, 14, [3]), (15, 19, [1]), (20, 20, [28]), (21, 21, [19, 28]),
        (22, 24, [4]), (25, 25, [5, 6]), (26, 27, [6, 13]), (28, 28, [5, 9]), (29, 37, [1]),
        (39, 39, [19]), (40, 40, [20]), (41, 45, [19]), (46, 48, [21]), (49, 49, [21, 25]), (50, 51, [21]),
        (52, 52, [23]), (53, 53, [22]), (54, 54, [21]), (55, 55, [22, 23]), (56, 59, [26]), (60, 60, [20, 26]),
        (61, 62, [20]), (63, 63, [26]), (64, 67, [27]),
        (69, 69, [28]), (70, 70, [29]), (71, 71, [28]), (73, 78, [31]), (79, 79, [43, 36]), (80, 80, [43, 42]),
        (81, 82, [43]), (84, 88, [32]), (89, 91, [44]), (92, 92, [44, 83]), (93, 97, [35]), (98, 99, [36, 37, 39, 40, 41]),
        (100, 101, [44]), (103, 107, [33]), (108, 108, [35]), (109, 109, [45, 30]), (110, 115, [45]), (116, 116, [45, 38]),
        (117, 120, [45]), (122, 128, [46]), (129, 129, [46, 47]), (130, 130, [46]), (131, 131, [47]), (132, 132, [34, 51]),
        (133, 134, [46, 47]), (135, 135, [35]),
    ],
    'dien': [
        (2, 2, [52]), (3, 5, [18]), (6, 6, [52]), (7, 20, [53]), (21, 21, [54]), (22, 22, [53]), (23, 23, [55, 54]),
        (24, 25, [56]), (26, 26, [58]), (27, 27, [58, 59]), (28, 30, [58]), (31, 32, [59]), (33, 34, [58]), (35, 35, [52]),
        (36, 37, [60]), (39, 40, [92]), (41, 43, [91]), (44, 44, [92]), (45, 46, [91]), (47, 48, [92]), (49, 49, [92, 90]),
        (50, 55, [90]),
    ],
    'tel': [
        (2, 3, [61]), (4, 5, [62]), (6, 8, [63]), (9, 10, [64]), (11, 11, [62, 65]), (12, 12, [65]), (13, 17, [66]),
        (18, 18, [67]), (19, 22, [61]), (23, 36, [68]), (37, 37, [68, 73]), (38, 39, [68]), (40, 43, [70]), (44, 45, [71]),
        (46, 47, [61]), (49, 52, [69]), (53, 53, [72, 69]), (54, 54, [73, 69]), (55, 56, [72]), (57, 59, [73]),
        (60, 61, [71, 73]), (62, 66, [74]), (67, 68, [69]), (70, 73, [69]), (74, 75, [76]), (76, 76, [75]),
    ],
    'paths': [
        (2, 4, [14, 76]), (5, 8, [75]), (10, 17, [77]), (19, 35, [77]), (37, 38, [14]), (39, 40, [14, 76]),
        (42, 42, [78]), (43, 43, [11, 78]), (44, 44, [78, 15]), (45, 45, [79, 80]), (46, 46, [79]), (47, 47, [80]), (48, 48, [79, 80]),
        (49, 52, [82]), (53, 53, [83]), (54, 55, [15, 78]), (56, 62, [81]), (63, 64, [83]), (66, 66, [85, 16]),
        (67, 67, [85]), (68, 73, [86]), (74, 76, [89]), (77, 77, [78, 85]), (79, 81, [87]), (83, 84, [88]),
        (86, 87, [88]), (89, 90, [88]), (92, 92, [88]), (94, 95, [88]), (97, 100, [84]), (102, 108, [43]),
        (109, 116, [44]), (118, 122, [45]), (124, 124, [83]), (125, 125, [81]), (126, 127, [86]), (129, 136, [25]),
    ],
}

BLACK = {0x000000, 0x444444, 0x202122, 0x202124, 0x333333, 0x222222, 0x404040, 0x595959, 0x262626, 0x3f3f3f, 0x7f7f7f}
BULLET = re.compile(r'^\s*(?:[•▪➢⎼◦●■□►]|-\s|\d{1,2}\s*[.)]\s|[IVX]{1,4}\.\s|[а-я]\)\s)')


def clean(s):
    return re.sub(r'[ \t\u00a0]+', ' ', s.replace('\uf0b7', '•').replace('\uf0a7', '•').replace('\uf0d8', '➢').replace('\u2010', '-'))


def deck_of(doc):
    first = re.sub(r'\s+', ' ', doc[0].get_text()).upper()
    for key, mark, title, pages in DECKS:
        if mark in first:
            if len(doc) != pages:
                sys.exit('Колода «%s»: ожидалось %d слайдов, в PDF %d' % (title, pages, len(doc)))
            return key, title
    sys.exit('Не узнал презентацию по первому слайду: ' + first[:80])


def near(a, b, gap):
    return b.x0 < a.x1 + gap and b.x1 > a.x0 - gap and b.y0 < a.y1 + gap and b.y1 > a.y0 - gap


def figures(page):
    """Картинки слайда (без мелких значков), склеенные с соседними и с линиями-выносками."""
    area = page.rect.width * page.rect.height
    groups = []
    for info in page.get_image_info():
        r = pymupdf.Rect(info['bbox']) & page.rect
        if r.is_empty or r.width < 40 or r.height < 40 or r.width * r.height < 0.004 * area:
            continue
        groups.append(r)
    if not groups:
        return []
    pool = [pymupdf.Rect(d['rect']) for d in page.get_drawings() if d['rect'].width * d['rect'].height < 0.25 * area]
    changed = True
    while changed:
        changed = False
        for i in range(len(groups)):
            j = next((j for j in range(i + 1, len(groups)) if near(groups[i], groups[j], 8)), None)
            if j is not None:
                groups[i] = groups[i] | groups.pop(j); changed = True; break
        if changed:
            continue
        for k, r in enumerate(pool):
            i = next((i for i, g in enumerate(groups) if near(g, r, 4)), None)
            if i is not None:
                groups[i] = groups[i] | pool.pop(k); changed = True; break
    return sorted(groups, key=lambda r: (r.y0, r.x0))


def lines_of(page):
    """Строки слайда; куски одной базовой линии (выравнивание по ширине режет строку по словам) склеены."""
    raw = _raw_lines(page)
    out = []
    for l in raw:
        last = out[-1] if out else None
        if (last and not l['rot'] and not last['rot'] and l['block'] == last['block']
                and abs(l['bbox'].y1 - last['bbox'].y1) < 0.3 * l['bbox'].height and l['bbox'].x0 >= last['bbox'].x1 - 2):
            gap = [{'text': ' ', 'font': '', 'flags': 0, 'color': 0}] if not (last['spans'][-1]['text'].endswith(' ') or l['spans'][0]['text'].startswith(' ')) else []
            last['spans'] = last['spans'] + gap + l['spans']
            last['bbox'] = last['bbox'] | l['bbox']
        else:
            out.append(l)
    return out


def _raw_lines(page):
    out = []
    for b in page.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            spans = [s for s in l['spans'] if s['text']]
            if not spans or not ''.join(s['text'] for s in spans).strip():
                continue
            if l['dir'][0] < 0.9:                       # повёрнутые подписи — только в рисунке
                out.append({'bbox': pymupdf.Rect(l['bbox']), 'spans': spans, 'block': b['number'], 'rot': True})
                continue
            out.append({'bbox': pymupdf.Rect(l['bbox']), 'spans': spans, 'block': b['number'], 'rot': False})
    return out


def emph(span):
    return 'Bold' in span['font'] or bool(span['flags'] & 16) or (span['color'] not in BLACK and span['color'] != 0xffffff)


def add_run(runs, text, bold):
    if not text:
        return
    if runs and (runs[-1]['bold'] == bold or not text.strip()):
        runs[-1]['text'] += text
    else:
        runs.append({'text': text, 'bold': bold})


def paragraphs(lines):
    """Строки вне рисунков → абзацы и пункты списка, с жирными кусками."""
    paras, cur, prev = [], None, None
    for l in lines:
        text = clean(''.join(s['text'] for s in l['spans']))
        h = l['bbox'].height
        new = (cur is None or BULLET.match(text) or l['block'] != prev['block'] and l['bbox'].y0 - prev['bbox'].y1 > 0.35 * h
               or l['bbox'].y0 - prev['bbox'].y1 > 0.9 * h or l['bbox'].y1 <= prev['bbox'].y0 + 2)
        if new:
            cur = {'type': 'list' if BULLET.match(text) else 'text', 'runs': []}
            paras.append(cur)
        else:
            tail = cur['runs'][-1]['text'] if cur['runs'] else ''
            if re.search(r'[A-Za-zА-Яа-яЁё]-\s*$', tail) and (re.match(r'\s*[a-zа-яё]', text)
                                                             or re.search(r'[A-ZА-ЯЁ]{2}-\s*$', tail) and re.match(r'\s*[A-ZА-ЯЁ]{2}', text)):
                cur['runs'][-1]['text'] = re.sub(r'-\s*$', '', tail)    # «продолже- нием»
            elif tail and not tail.endswith(' '):
                add_run(cur['runs'], ' ', False)
        for s in l['spans']:
            add_run(cur['runs'], clean(s['text']), emph(s))
        prev = l
    out = []
    for p in paras:
        runs = [r for r in p['runs'] if r['text']]
        if runs:
            runs[0]['text'] = runs[0]['text'].lstrip()
            runs[-1]['text'] = runs[-1]['text'].rstrip()
            runs = [r for r in runs if r['text']]
        if runs and ''.join(r['text'] for r in runs).strip():
            out.append({'type': p['type'], 'runs': runs})
    return out


def topics_of(deck, n):
    for a, b, ids in MAP.get(deck, []):
        if a <= n <= b:
            return ids
    return None



def correct_known_slide_text(slides):
    """Исправить подтверждённую терминологическую ошибку в слайде dien-004."""
    slide = next((s for s in slides if s['deck'] == 'dien' and s['n'] == 4), None)
    if slide is None:
        raise RuntimeError('Не найден слайд dien-004')

    def replace_in_slide(old, new):
        found = 0
        for block in slide['blocks']:
            for run in block.get('runs', []):
                if old in run['text']:
                    run['text'] = run['text'].replace(old, new, 1)
                    found += 1
        if found > 1:
            raise RuntimeError('Неоднозначная правка слайда dien-004: ' + old)
        if found == 0:
            text = ''.join(run['text'] for block in slide['blocks'] for run in block.get('runs', []))
            if new not in text:
                raise RuntimeError('Не найден фрагмент слайда dien-004: ' + old)

    replace_in_slide('prosencephalon', 'telencephalon')
    replace_in_slide('rhombencephalon', 'metencephalon')
    replace_in_slide('• промежуточный', '• промежуточный мозг')
    replace_in_slide('mesencephalon и', 'mesencephalon')
    replace_in_slide(
        'Передний мозг делится на конечный и промежуточный, а ромбовидный мозг – на задний и продолговатый, из заднего мозга формруются мост и мозжечок.',
        'Передний мозг (prosencephalon) делится на конечный мозг (telencephalon) и промежуточный мозг (diencephalon), а ромбовидный мозг (rhombencephalon) — на задний мозг (metencephalon) и продолговатый мозг (myelencephalon); из заднего мозга формируются мост и мозжечок.'
    )
    note = 'Уточнение: изображение исходного слайда сохраняет исходную ошибку; корректная терминология приведена в тексте выше.'
    all_text = ''.join(run['text'] for block in slide['blocks'] for run in block.get('runs', []))
    if note not in all_text:
        index = next((i for i, block in enumerate(slide['blocks']) if block['type'] == 'figure'), len(slide['blocks']))
        slide['blocks'].insert(index, {'type': 'text', 'runs': [{'text': note, 'bold': False}]})


def main():
    args = sys.argv[1:]
    dump = '--dump' in args
    args = [a for a in args if a != '--dump']
    if len(args) != 4:
        sys.exit(__doc__)
    from PIL import Image
    if not dump:
        FIGS.mkdir(parents=True, exist_ok=True)
        for old in FIGS.glob('*.webp'):
            old.unlink()
    decks, slides, skipped = {}, [], []
    for path in args:
        doc = pymupdf.open(path)
        key, title = deck_of(doc)
        decks[key] = title
        for n in range(1, len(doc) + 1):
            page = doc[n - 1]
            figs = figures(page)
            lines = lines_of(page)
            # Подписи, задевающие рисунок, — часть рисунка (иначе обрежутся краем картинки).
            for _ in range(2):
                for k, f in enumerate(figs):
                    for l in lines:
                        r = l['bbox']
                        if (r.width < 0.45 * page.rect.width or l['rot']) and r.intersects(f) and not f.contains(r):
                            figs[k] = figs[k] | r
                            f = figs[k]
            # Длинная строка текста, едва задевшая край рисунка, — край подрезаем по ней.
            for k, f in enumerate(figs):
                for l in lines:
                    r = l['bbox']
                    if r.width >= 0.45 * page.rect.width and not l['rot'] and r.intersects(f):
                        ov = min(r.y1, f.y1) - max(r.y0, f.y0)
                        if ov < 0.6 * r.height:
                            if r.y0 > (f.y0 + f.y1) / 2:
                                f.y1 = min(f.y1, r.y0)
                            elif r.y1 < (f.y0 + f.y1) / 2:
                                f.y0 = max(f.y0, r.y1)
                figs[k] = f
            flow, fig_text = [], [[] for _ in figs]
            for l in lines:
                c = pymupdf.Point((l['bbox'].x0 + l['bbox'].x1) / 2, (l['bbox'].y0 + l['bbox'].y1) / 2)
                k = next((i for i, f in enumerate(figs) if f.contains(c)), None)
                if k is None and not l['rot']:
                    flow.append(l)
                elif k is not None:
                    fig_text[k].append(clean(''.join(s['text'] for s in l['spans'])).strip())
            blocks = paragraphs(flow)
            if dump:
                print('\n=== %s %d %s' % (key, n, ' '.join('[FIG %dx%d]' % (f.width, f.height) for f in figs)))
                for b in blocks:
                    print(('  • ' if b['type'] == 'list' else '  ') + ''.join(('*' + r['text'] + '*') if r['bold'] else r['text'] for r in b['runs']))
                continue
            ids = topics_of(key, n)
            if ids is None:
                skipped.append((key, n, ' '.join(''.join(r['text'] for r in b['runs']) for b in blocks)[:70]))
                continue
            # рисунки — по вертикали между абзацами
            items = [(b, None) for b in blocks]
            for k, f in enumerate(figs):
                zoom = min(2.0, 900 / max(f.width, 1))
                pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=f, alpha=False)
                im = Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')
                name = '%s-%03d-%d.webp' % (key, n, k + 1)
                im.save(FIGS / name, 'WEBP', quality=72, method=6)
                fig = {'type': 'figure', 'src': 'assets/anatomy/cns-slides/' + name, 'w': im.width, 'h': im.height}
                t = re.sub(r'\s+', ' ', ' '.join(fig_text[k])).strip()
                if t:
                    fig['text'] = t
                items.append((fig, f))
            ordered = blocks[:]
            # рисунок справа от текста (бок о бок) — после текста; под текстом — по месту
            text_bottom = max((l['bbox'].y1 for l in flow), default=0)
            text_left = min((l['bbox'].x0 for l in flow), default=page.rect.width)
            text_right = max((l['bbox'].x1 for l in flow), default=0)
            before, after = [], []
            for (fig, f) in [(it, f) for it, f in items if f is not None]:
                side = f.x0 >= text_right - 10 or f.x1 <= text_left + 10
                (before if (not side and f.y1 <= min((l['bbox'].y0 for l in flow), default=1e9) + 5) else after).append(fig)
            slides.append({'deck': key, 'n': n, 'topics': ids, 'blocks': before + ordered + after})
    correct_known_slide_text(slides)
    hidden_slides = [s for s in slides if (s['deck'], s['n']) in HIDDEN_SLIDES]
    visible_slides = [s for s in slides if (s['deck'], s['n']) not in HIDDEN_SLIDES]
    if dump:
        return
    for key, n, t in skipped:
        print('не перенесён: %s %d %s' % (key, n, t))
    used_figures = {b['src'].rsplit('/', 1)[-1] for s in visible_slides for b in s['blocks'] if b['type'] == 'figure'}
    for figure in FIGS.glob('*.webp'):
        if figure.name not in used_figures:
            figure.unlink()
    data = {'decks': decks, 'slides': visible_slides}
    OUT_JS.write_text('/* Сгенерировано scripts/extract_cns_slides.py — не править вручную. */\n'
                      'window.CnsSlidesData = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    figs = sum(1 for s in visible_slides for b in s['blocks'] if b['type'] == 'figure')
    print('Слайдов %d, рисунков %d, скрыто %d, не перенесено %d → %s' % (len(visible_slides), figs, len(hidden_slides), len(skipped), OUT_JS.relative_to(ROOT)))


if __name__ == '__main__':
    main()
