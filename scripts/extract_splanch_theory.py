"""Конспект 3 коллоквиума (спланхнология): 84 вопроса официального списка.

Ответы дословно из двух «Расписанных теорий»:
  • «Пищеварительная система, брюшина» — страницы почти целиком картинки, текст
    распознан scripts/ocr_digestive_theory.py (каталог с pNN.json) → вопросы 1–35;
  • «Дыхательная, мочеполовая, эндокринная системы» — текстовый PDF → вопросы 36–83.
Вопрос 84 в исходниках не расписан — ссылки на 56–58.
Разделы исходников, которых нет в официальном списке, — в конце, «Дополнительно».

Запуск:
  python3 scripts/extract_splanch_theory.py OCR_DIR ДЫХАТ.pdf "Теория. Коллоквиум 3.pdf" ПИЩЕВАР-часть1.pdf [часть2.pdf …]
(части пищеварительной — те же, что давались scripts/ocr_digestive_theory.py)
Пишет js/splanch-theory-data.js и рисунки в assets/anatomy/splanch-theory/.
"""
import json
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'js/splanch-theory-data.js'
FIGS = ROOT / 'assets/anatomy/splanch-theory'
FIG_BASE = 'assets/anatomy/splanch-theory/'
FIG_MAX_W = 900

# Пищеварительная: номер раздела исходника → вопрос официального списка (или «x…» — дополнительно).
DIGEST_MAP = {**{n: n for n in range(1, 29)}, 29: 'x1', 30: 'x2', 31: 'x3',
              32: 29, 33: 30, 34: 31, 35: 32, 36: 33, 37: 34, 38: 35}
DIGEST_EXTRA_TITLES = {
    'x1': 'Селезенка: характер органа, внешнее строение, топография, отношение к брюшине',
    'x2': 'План строения слизистой оболочки полого органа. Динамика анатомических особенностей слизистой на протяжении пищеварительного тракта',
    'x3': 'План строения мышечной оболочки полого органа. Динамика анатомических особенностей мышечной оболочки на протяжении пищеварительного тракта',
}
# Дыхательная/мочеполовая: (вопрос, стр., y строки-начала, как поступить со строкой).
#   'title' — строка повторяет официальный заголовок, выбрасываем (с продолжением до y+dy);
#   'keep'  — строка — начало текста, убираем только номер раздела;
#   третий элемент-строка — раздел начинается с середины строки, с этой фразы.
RESP_ANCHORS = [
    (36, 1, 66, 'title'), (37, 1, 313, 'title'), (38, 1, 572, 'title', 12), (39, 3, 105, 'title', 12),
    (40, 4, 351, 'title'), (41, 4, 434, 'title', 12), (42, 6, 432, 'title'), (43, 7, 296, 'title', 12),
    (44, 8, 516, 'title'), (45, 9, 53, 'title'), (46, 9, 264, 'title', 12), (47, 10, 604, 'title', 12),
    (48, 13, 394, 'keep'), (49, 14, 68, 'keep'), (50, 14, 172, 'Строение ацинуса'), (51, 14, 523, 'keep'),
    (52, 15, 292, 'keep'), (53, 16, 195, 'keep'), (56, 16, 444, 'keep'), (57, 17, 224, 'keep'),
    (58, 17, 494, 'keep'), (59, 18, 530, 'keep'), (60, 19, 435, 'keep'), (61, 20, 109, 'keep'),
    (62, 21, 297, 'keep'), (63, 21, 454, 'keep'), (64, 21, 647, 'keep'), (65, 22, 552, 'keep'),
    (66, 23, 543, 'keep'), (67, 24, 47, 'keep'), (68, 26, 36, 'keep'), (69, 27, 47, 'keep'),
    (70, 27, 556, 'keep'), (71, 28, 108, 'title', 14), (72, 29, 132, 'title'), (73, 30, 171, 'title'),
    (74, 31, 617, 'title', 26), ('x4', 33, 332, 'title'), ('x5', 34, 53, 'title'), (75, 34, 475, 'title', 14),
    (76, 35, 655, 'title', 26), (77, 38, 486, 'title'), (78, 39, 217, 'title'), (79, 39, 373, 'title'),
    (80, 39, 681, 'title', 14), (81, 40, 627, 'title'), (82, 41, 490, 'title', 12), (83, 42, 453, 'title', 12),
]
RESP_EXTRA_TITLES = {
    'x4': 'Сагиттальный срез таза женщины: положение органов и ход брюшины (схема)',
    'x5': 'Сагиттальный срез таза мужчины: положение органов и ход брюшины (схема)',
}
NOTICES = {
    54: [('info', 'Отдельно в «Расписанной теории» не разобран: выдох описан вместе со вдохом в вопросе 53.')],
    55: [('info', 'В «Расписанной теории» этот вопрос не разобран.')],
    33: [('info', 'В «Расписанной теории» есть только заголовок этого вопроса, без ответа. Этажи брюшинной полости — в вопросе 32.')],
    34: [('info', 'В «Расписанной теории» есть только заголовок этого вопроса, без ответа. Этажи брюшинной полости — в вопросе 32.')],
    83: [('info', 'В «Расписанной теории» есть только заголовок этого вопроса, без ответа. Седалищно-анальная ямка и общий план промежности — в вопросе 82.')],
    84: [('info', 'Эндокринные железы отдельным вопросом в «Расписанной теории» не разобраны; бранхиогенная группа — в вопросах 56–58.')],
}
REFS = {7: [5], 33: [32], 34: [32], 54: [53], 83: [82], 84: [56, 57, 58]}
OCR_NOTE = ('Текст распознан с картинок исходника автоматически — возможны опечатки распознавания. '
            'Сверяйтесь с исходным конспектом.')
ITEM = re.compile(r'^(•|●|▪|-\s|–|—|\d+\s*[.)]\s*\S|[IVX]+\.\s|[а-яa-z]\)\s)')
JUNK = re.compile(r'(https?://|userapi\.com|^\d\d\.\d\d\.\d{4}|^Стр\.\s*\d+ из \d+)')


def clean(s):
    return re.sub(r'\s+', ' ', s).strip()


def official_titles(pdf):
    text = clean(' '.join(p.get_text() for p in pymupdf.open(pdf)))
    titles = {}
    for n in range(1, 85):
        nxt = r'(?= %d\. )' % (n + 1) if n < 84 else r'$'
        m = re.search(r'(?<![\d.])%d\. (.+?)%s' % (n, nxt), text)
        if not m:
            sys.exit('В официальном списке не найден вопрос %d' % n)
        titles[n] = m.group(1).strip().rstrip('.')
    return titles


class Builder:
    """Собирает блоки вопроса из потока строк: абзацы, пункты, подзаголовки, рисунки."""

    def __init__(self):
        self.questions = {}
        self.cur = None
        self.para = None
        self.prev = None
        self.pending = []      # рисунки посреди незаконченного абзаца — встанут после него

    def start(self, qid, title, source, page):
        self.close()
        self.cur = self.questions.setdefault(qid, {'id': qid, 'title': title, 'source': source, 'pages': [], 'blocks': []})
        self.prev = None
        self.touch(page)

    def touch(self, page):
        if self.cur is not None and page not in self.cur['pages']:
            self.cur['pages'].append(page)

    def close(self):
        p = self.para
        self.para = None
        pending, self.pending = self.pending, []
        if self.cur is not None and p:
            self.close_para(p)
        if self.cur is not None:
            self.cur['blocks'].extend(pending)

    def open_sentence(self):
        """Открытый абзац оборван не на конце предложения (рисунок или новая страница посреди фразы)."""
        p = self.para
        if not p or not p['lines']:
            return False
        last = ''.join(r['text'] for r in p['lines'][-1]).rstrip()
        return bool(last) and not re.search(r'[.!?:;»)]$', last)

    def close_para(self, p):
        runs = []
        for line in p['lines']:
            for i, r in enumerate(line):
                t = r['text']
                if i == 0 and runs:
                    last = runs[-1]
                    prev = last['text'].rstrip()
                    t = t.lstrip()
                    if re.search(r'[а-яёa-z]-$', prev) and re.match(r'^[а-яёa-z]', t):
                        last['text'] = prev[:-1]              # перенос «сло-/во»
                    else:
                        last['text'] = prev + ' '
                bold = r['bold'] and bool(re.search(r'\w', t))  # жирная точка/запятая — обычным шрифтом
                if runs and (runs[-1]['bold'] == bold or not t.strip()):
                    runs[-1]['text'] += t
                else:
                    runs.append({'text': t, 'bold': bold})
        for r in runs:
            r['text'] = re.sub(r' {2,}', ' ', r['text'])
        runs = [r for r in runs if r['text'].strip()]
        if not runs:
            return
        runs[0]['text'] = runs[0]['text'].lstrip()
        runs[-1]['text'] = runs[-1]['text'].rstrip()
        kind = p['type']
        if kind == 'heading' and len(''.join(r['text'] for r in runs)) > 140:
            kind = 'text'                                   # длинный жирный абзац — не заголовок
        if kind == 'heading':
            runs = [{'text': ''.join(r['text'] for r in runs), 'bold': False}]
        self.cur['blocks'].append({'type': kind, 'page': p['page'], 'runs': runs})

    def line(self, page, runs, x, y0, y1, gap_new, indent, ocr=False):
        """runs — [{'text','bold'}]; gap_new — большой отступ сверху; indent — красная строка.
        ocr — строка распознана с картинки: целиком жирная строка — подзаголовок, только если
        она начинает абзац (иначе это перенос жирной фразы)."""
        if self.cur is None:
            return
        text = ''.join(r['text'] for r in runs).strip()
        if not text:
            return
        self.touch(page)
        bold = all(r['bold'] for r in runs if r['text'].strip())
        heading = bold and len(text) < 120
        item = bool(ITEM.match(text))
        # Продолжение фразы: абзац оборван не на конце предложения, строка — со строчной буквы.
        # Тогда абзац не рвётся ни рисунком, ни новой страницей, ни отступом.
        cont = not item and self.open_sentence() and bool(re.match(r'[а-яёa-z]', text))
        if ocr and heading and not cont and self.para is not None and not (gap_new or indent) \
                and self.para['type'] != 'heading' and self.open_sentence():
            heading = False
        kind = 'heading' if heading else 'list' if item else 'text'
        if cont:
            if self.para['type'] == 'heading':
                self.para['type'] = 'text'                    # жирная фраза с продолжением — не заголовок
            self.para['lines'].append([dict(r) for r in runs])
            self.prev = page
            return
        new = (self.para is None or gap_new or indent or item or heading != (self.para['type'] == 'heading')
               or (self.prev and self.prev != page))
        if new:
            self.close()
            self.para = {'type': kind, 'page': page, 'lines': []}
        self.para['lines'].append([dict(r) for r in runs])
        self.prev = page

    def figure(self, page, src, w, h, alt):
        if self.cur is None:
            return
        self.touch(page)
        fig = {'type': 'figure', 'page': page, 'src': src, 'w': w, 'h': h}
        if alt:
            fig['text'] = alt
        if self.open_sentence():
            self.pending.append(fig)                          # фраза продолжится после рисунка
            return
        self.close()
        self.cur['blocks'].append(fig)


def save_fig(img, name):
    from PIL import Image
    if img.width > FIG_MAX_W:
        img = img.resize((FIG_MAX_W, round(img.height * FIG_MAX_W / img.width)), Image.LANCZOS)
    img.convert('RGB').save(FIGS / name, quality=72, method=6)
    return FIG_BASE + name, img.width, img.height


# ---------- текстовый PDF ----------

def page_lines(page):
    out = []
    for b in page.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            spans = [s for s in l['spans'] if s['font'] != 'GlyphLessFont']   # невидимый слой чужого OCR
            if not spans:
                continue
            if len(spans) != len(l['spans']):
                l = dict(l, spans=spans, bbox=pymupdf.Rect(spans[0]['bbox']).include_rect(spans[-1]['bbox']))
            runs = [{'text': s['text'], 'bold': 'Bold' in s['font'] or bool(s['flags'] & 16)} for s in l['spans']]
            text = ''.join(r['text'] for r in runs)
            if not text.strip() or JUNK.search(text.strip()):
                continue
            size = max(s['size'] for s in l['spans'])
            out.append({'runs': runs, 'text': text, 'bbox': pymupdf.Rect(l['bbox']), 'size': size})
    # строки одной высоты (обрывки по шрифтам) — в одну
    out.sort(key=lambda l: (round(l['bbox'].y0), l['bbox'].x0))
    merged = []
    for l in out:
        m = merged[-1] if merged else None
        if m and abs(m['bbox'].y0 - l['bbox'].y0) < 2 and l['bbox'].x0 >= m['bbox'].x1 - 2:
            m['runs'] += ([{'text': ' ', 'bold': False}] if l['bbox'].x0 - m['bbox'].x1 > 2 else []) + l['runs']
            m['text'] += l['text']
            m['bbox'] |= l['bbox']
        else:
            merged.append(l)
    return merged


def page_figures(page):
    rects = []
    for info in page.get_image_info():
        r = pymupdf.Rect(info['bbox']) & page.rect
        if r.width >= 40 and r.height >= 30:
            rects.append(r)
    merged = True
    while merged:
        merged = False
        for i in range(len(rects)):
            for j in range(i + 1, len(rects)):
                if rects[i].intersects(rects[j]):
                    rects[i] |= rects.pop(j)
                    merged = True
                    break
            if merged:
                break
    return rects


def flow_text_pdf(doc, anchors, titles, extra_titles, b, source):
    from PIL import Image
    starts = sorted(anchors, key=lambda a: (a[1], a[2]))
    first_page = starts[0][1]
    fig_no, hit = {}, set()
    for pn in range(first_page, len(doc) + 1):
        page = doc[pn - 1]
        figs = page_figures(page)
        lines = page_lines(page)
        items = []
        for l in lines:
            c = (l['bbox'].tl + l['bbox'].br) / 2
            host = next((f for f in figs if c in f), None)
            if host is not None:
                continue
            items.append(('line', l['bbox'].y0, l))
        for f in figs:
            alt = clean(' '.join(l['text'] for l in lines if ((l['bbox'].tl + l['bbox'].br) / 2) in f))
            items.append(('figure', f.y0, (f, alt)))
        items.sort(key=lambda it: it[1])
        prev = None
        for kind, y, obj in items:
            # начало нового вопроса?
            for a in starts:
                if a[1] == pn and abs(a[2] - y) < 1.5 and kind == 'line':
                    qid, mode = a[0], a[3]
                    title = extra_titles.get(qid) or titles[qid]
                    if isinstance(mode, str) and mode not in ('title', 'keep'):
                        cut = obj['text'].find(mode)
                        if cut < 0:
                            sys.exit('Вопрос %s: на стр. %d нет фразы «%s»' % (qid, pn, mode))
                        head = obj['text'][:cut]
                        if head.strip():
                            b.line(pn, [{'text': head, 'bold': False}], obj['bbox'].x0, y, obj['bbox'].y1, False, False)
                        b.start(qid, title, source, pn)
                        obj = dict(obj, runs=[{'text': obj['text'][cut:], 'bold': False}], text=obj['text'][cut:])
                        prev = None
                    else:
                        b.start(qid, title, source, pn)
                        b.skip_until = (pn, y + (a[4] if len(a) > 4 else 2)) if mode == 'title' else None
                        if mode == 'keep':                     # убрать «18. » (может быть разбит по фрагментам)
                            cut = len(re.match(r'^\s*(\d{1,2}\s*\.\s*)?', obj['text']).group(0))
                            runs = []
                            for r in obj['runs']:
                                t = r['text'][cut:] if cut < len(r['text']) else ''
                                cut = max(0, cut - len(r['text']))
                                if t:
                                    runs.append(dict(r, text=t))
                            obj = dict(obj, runs=runs)
                        prev = None
                    hit.add((pn, a[2]))
                    break
            skip = getattr(b, 'skip_until', None)
            if skip and kind == 'line' and skip[0] == pn and y <= skip[1]:
                continue
            if kind == 'figure':
                f, alt = obj
                fig_no[pn] = fig_no.get(pn, 0) + 1
                pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), clip=f)
                img = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
                src, w, h = save_fig(img, '%s-p%02d-%d.webp' % (source, pn, fig_no[pn]))
                b.figure(pn, src, w, h, alt)
                prev = None
                continue
            l = obj
            r = l['bbox']
            gap = prev is not None and r.y0 - prev['bbox'].y1 > 0.75 * max(r.height, 6)
            indent = prev is not None and r.x0 - prev['bbox'].x0 > 8 and prev['bbox'].x1 > 400
            b.line(pn, l['runs'], r.x0, r.y0, r.y1, gap, indent)
            prev = l
    b.close()
    missed = [a for a in anchors if (a[1], a[2]) not in hit]
    if missed:
        sys.exit('Не найдены строки-начала вопросов: %s' % missed)


# ---------- пищеварительная: текстовый слой + распознанные картинки ----------

LAT2CYR = str.maketrans('ABCEHKMOPTXYaceopxy', 'АВСЕНКМОРТХУасеорху')


def fix_ocr(text):
    """Типичные ошибки распознавания: «®» вместо маркера, латиница в русских словах («HO B» → «НО В»)."""
    text = re.sub(r'^\s*(?:[®©@»]|[еe](?= [а-яё]))\s*', '• ', text)
    text = re.sub(r'(?<=\S) [еe©®] (?=[а-яё])', ' • ', text)     # маркер списка посреди строки
    words = re.findall(r'\w+', text)
    cyr = sum(1 for w in words if re.search(r'[а-яё]', w, re.I))
    if words and cyr / len(words) > 0.5:
        text = re.sub(r'(?<![\w.])([ABCEHKMOPTXYaceopxy]{1,3}(?:-[ABCEHKMOPTXYaceopxy]{1,3})?)(?![\w.])',
                      lambda m: m.group(1).translate(LAT2CYR) if not re.fullmatch(r'[IVX]+', m.group(1)) else m.group(1), text)
    return text


def ocr_runs(raw, text, flags):
    """Прогоны строки с картинки: жирные слова — по флагам распознавания (scripts/ocr_digestive_theory.py).
    Флаги относятся к словам исходной строки; fix_ocr меняет слова на месте, не меняя их числа.
    Точка, запятая или точка с запятой после жирного слова — обычным шрифтом, как в исходнике."""
    words = text.split()
    if not flags or not any(flags) or len(flags) != len(raw.split()) or len(flags) != len(words):
        return [{'text': text, 'bold': False}]
    runs = []
    def put(t, bold):
        if not t:
            return
        if runs and runs[-1]['bold'] == bold:
            runs[-1]['text'] += t
        else:
            runs.append({'text': t, 'bold': bold})
    for i, (wd, f) in enumerate(zip(words, flags)):
        sep = ' ' if i else ''
        if f and re.search(r'\w', wd):                       # одиночный знак препинания — не жирный
            m = re.match(r'^(.*?)([.,;]*)$', wd)
            put(sep, bool(runs and runs[-1]['bold']))
            put(m.group(1), True)
            if m.group(2):
                put(m.group(2), False)
        else:
            put(sep + wd, False)
    return runs


def ink_figures(path, lines, conf):
    """Области рисунков на картинке-странице: «чернила», не закрытые распознанными строками."""
    import numpy as np
    from PIL import Image
    im = Image.open(path).convert('RGB')
    if conf < 60:
        return im, [(0, 0, im.width - 1, im.height - 1)]   # плакат/атлас — картинка целиком
    a = np.asarray(im).astype(int)
    ink = (a.mean(axis=2) < 225) | ((a.max(axis=2) - a.min(axis=2)) > 40)
    mask = ink.copy()
    for l in lines:
        x0, y0, x1, y1 = [int(v) for v in l['bbox']]
        if l['conf'] >= 60 and sum(ch.isalpha() for ch in l['text']) >= 3:
            mask[max(0, y0 - 2):y1 + 2, max(0, x0 - 2):x1 + 2] = False
    H, W = mask.shape
    on = mask.sum(axis=1) > max(6, 0.01 * W)
    bands, start, gap, end = [], None, 0, 0
    for y in range(H):
        if on[y]:
            if start is None:
                start = y
            gap, end = 0, y
        elif start is not None:
            gap += 1
            if gap > 18:
                bands.append((start, end))
                start = None
    if start is not None:
        bands.append((start, end))
    figs = []
    for y0, y1 in bands:
        if y1 - y0 < 50:
            continue
        xs = np.where(mask[y0:y1 + 1].sum(axis=0) > 1)[0]
        if len(xs) == 0 or xs.max() - xs.min() < 60:
            continue
        x0, x1 = int(xs.min()), int(xs.max())
        if mask[y0:y1 + 1, x0:x1 + 1].mean() < 0.03:
            continue
        figs.append([x0, y0, x1, y1])
    # Подписи схем и таблицы-картинки: строки бок о бок, строки далеко от левого поля, неуверенные.
    xs = sorted(l['bbox'][0] for l in lines)
    left = xs[len(xs) // 10] if xs else 0
    diag = []
    for i, l in enumerate(lines):
        x0, y0, x1, y1 = l['bbox']
        h = y1 - y0
        side = any(j != i and min(y1, m['bbox'][3]) - max(y0, m['bbox'][1]) > 0.5 * h
                   and (m['bbox'][0] > x1 or m['bbox'][2] < x0) for j, m in enumerate(lines))
        if side or x0 > left + 0.25 * W or l['conf'] < 60:
            diag.append([x0, y0, x1, y1, side])
    grown = True
    while grown:
        grown = False
        for f in figs:
            for d in diag:
                if d[1] < f[3] + 40 and d[3] > f[1] - 40 and not (f[0] <= d[0] and d[2] <= f[2] and f[1] <= d[1] and d[3] <= f[3]):
                    f[0], f[1], f[2], f[3] = min(f[0], int(d[0])), min(f[1], int(d[1])), max(f[2], int(d[2])), max(f[3], int(d[3]))
                    grown = True
    # Таблица-картинка без линий: цепочка из ≥4 строк «бок о бок».
    side = sorted((d for d in diag if d[4] and not any(f[1] - 3 <= d[1] and d[3] <= f[3] + 3 for f in figs)), key=lambda d: d[1])
    group = []
    for d in side + [None]:
        if d is not None and (not group or d[1] < max(g[3] for g in group) + 40):
            group.append(d)
            continue
        if len(group) >= 4:
            figs.append([int(min(g[0] for g in group)), int(min(g[1] for g in group)), int(max(g[2] for g in group)), int(max(g[3] for g in group))])
        group = [d] if d is not None else []
    figs.sort(key=lambda f: f[1])
    out = []
    for f in figs:                                        # перекрывшиеся — в одну
        if out and f[1] <= out[-1][3] + 40:
            o = out[-1]
            o[0], o[2], o[3] = min(o[0], f[0]), max(o[2], f[2]), max(o[3], f[3])
        else:
            out.append(list(f))
    area = sum((f[2] - f[0]) * (f[3] - f[1]) for f in out)
    if area > 0.45 * W * H:
        return im, [(0, 0, W - 1, H - 1)]                  # картинка почти вся — схема/плакат целиком
    return im, out


def flow_digest(doc, ocr_dir, titles, b):
    expect, fig_no, in_title = 1, {}, False
    for pn in range(1, len(doc) + 1):
        page = doc[pn - 1]
        rec = json.loads((Path(ocr_dir) / ('p%02d.json' % pn)).read_text(encoding='utf8'))
        items = [('line', l['bbox'].y0, l) for l in page_lines(page)]
        for img in rec['images']:
            bb = pymupdf.Rect(img['bbox'])
            items.append(('image', bb.y0, img))
        items.sort(key=lambda it: it[1])
        prev = None
        for kind, y, obj in items:
            if kind == 'line':
                l = obj
                m = re.match(r'^\s*(\d{1,2})\s*\.\s*[А-ЯЁ]', l['text'])
                title_font = abs(l['size'] - 11) < 0.3 and all(r['bold'] for r in l['runs'][:1]) and l['bbox'].x0 < 80
                if m and title_font and int(m.group(1)) == expect:
                    qid = DIGEST_MAP[expect]
                    expect += 1
                    b.start(qid, DIGEST_EXTRA_TITLES.get(qid) or titles[qid], 'digest', pn)
                    in_title, prev = True, None
                    continue
                if in_title and title_font:
                    continue                                  # продолжение заголовка
                in_title = False
                r = l['bbox']
                gap = prev is not None and r.y0 - prev[1] > 0.75 * max(r.height, 6)
                b.line(pn, l['runs'], r.x0, r.y0, r.y1, gap, False)
                prev = (r.x0, r.y1)
                continue
            in_title = False
            img = obj
            bb = pymupdf.Rect(img['bbox'])
            sx = bb.width / img['size'][0]
            sy = bb.height / img['size'][1]
            path = Path(ocr_dir) / Path(img['file']).name
            im, figs = ink_figures(path, img['lines'], img['conf'])
            lines = [l for l in img['lines'] if l['conf'] >= 30 and l['text'].strip()]
            def inside(l, f):
                cx, cy = (l['bbox'][0] + l['bbox'][2]) / 2, (l['bbox'][1] + l['bbox'][3]) / 2
                return f[0] - 3 <= cx <= f[2] + 3 and f[1] - 3 <= cy <= f[3] + 3
            seq = [('fig', f[1], f) for f in figs] + [('l', l['bbox'][1], l) for l in lines if not any(inside(l, f) for f in figs)]
            seq.sort(key=lambda s: s[1])
            xs = sorted(l['bbox'][0] for _, _, l in [s for s in seq if s[0] == 'l'])
            left = xs[len(xs) // 10] if xs else 0
            prev_l = None
            tl = [o['bbox'] for k, _, o in seq if k == 'l']
            pitches = sorted(b2[1] - b1[1] for b1, b2 in zip(tl, tl[1:]) if 0 < b2[1] - b1[1] < 3 * (b1[3] - b1[1]))
            pitch = pitches[len(pitches) // 2] if pitches else 30
            for k, _, o in seq:
                if k == 'fig':
                    fig_no[pn] = fig_no.get(pn, 0) + 1
                    pad = 4
                    crop = im.crop((max(0, o[0] - pad), max(0, o[1] - pad), min(im.width, o[2] + pad), min(im.height, o[3] + pad)))
                    alt = clean(' '.join(l['text'] for l in lines if inside(l, o)))
                    src, w, h = save_fig(crop, 'digest-p%02d-%d.webp' % (pn, fig_no[pn]))
                    b.figure(pn, src, w, h, alt[:600])
                    prev_l = None
                    continue
                x0, y0, x1, y1 = o['bbox']
                hgt = y1 - y0
                gap = prev_l is not None and y0 - prev_l[1] > 1.4 * pitch
                indent = prev_l is not None and x0 - left > 18 and not ITEM.match(o['text'].strip())
                raw = o['text'].replace('\n', ' ')
                text = fix_ocr(raw)
                b.line(pn, ocr_runs(raw, text, o.get('bold')), bb.x0 + x0 * sx, bb.y0 + y0 * sy, bb.y0 + y1 * sy, gap, indent, ocr=True)
                prev_l = o['bbox']
            prev = None
    b.close()
    if expect != 39:
        sys.exit('В пищеварительной найдено %d разделов из 38' % (expect - 1))



def apply_editorial_ocr_fixes(rows):
    """Точечная очистка подтверждённых OCR-ошибок; не заменяет сверку с исходником."""
    by_id = {q['id']: q for q in rows}

    def replace_in_runs(qid, old, new):
        found = 0
        for block in by_id[qid]['blocks']:
            for run in block.get('runs', []):
                if old in run['text']:
                    run['text'] = run['text'].replace(old, new)
                    found += 1
        if found != 1:
            raise RuntimeError('OCR-правка вопроса %s: %r — найдено %d раз' % (qid, old, found))

    q15 = by_id[15]['blocks']
    for i, block in enumerate(q15):
        joined = ''.join(run['text'] for run in block.get('runs', []))
        marker = '; ас селубка | 3 Тело, corpus ventriculi, — простирается от свода до привратника; Части желудка . Я'
        if marker in joined:
            first = joined.split(marker, 1)[0].replace('влево ОТ', 'влево от') + ';'
            block['runs'] = [{'text': first, 'bold': False}]
            q15.insert(i + 1, {'type': 'list', 'page': block.get('page', 31),
                               'runs': [{'text': '3. Тело, corpus ventriculi, — простирается от свода до привратника;',
                                         'bold': False}]})
            break
    else:
        text = ' '.join(run['text'] for block in q15 for run in block.get('runs', []))
        if '3. Тело, corpus ventriculi' not in text:
            raise RuntimeError('Не найден OCR-фрагмент таблицы частей желудка (вопрос 15)')

    for old, new in [
        ('лод диафрагмой', 'под диафрагмой'),
        ('лупочную область', 'пупочную область'),
        ('• передняя, paries anterior, Стенки редняя, + оо', '• передняя, paries anterior.'),
        ('• малая, curvatura ventriculi minor; Кривизны a', '• малая, curvatura ventriculi minor;'),
    ]:
        replace_in_runs(15, old, new)
    for block in q15:
        block['runs'] = [run for run in block.get('runs', []) if run['text'] != 'Wars наса']

    replace_in_runs(19, 'BOPCHHOK', 'ворсинок')
    replace_in_runs(26, 'Teno, corpus', 'тело, corpus')
    replace_in_runs(26, 'Ha внутренней', 'на внутренней')
    replace_in_runs(26, 'открывается На медиальной', 'открывается на медиальной')
    replace_in_runs(26, 'ductus — рапсгеайси    if len(sys.argv) < 5:
        sys.exit(__doc__)
    ocr_dir, resp_pdf, list_pdf, digest_pdfs = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
    digest = pymupdf.open()
    for part in digest_pdfs:
        digest.insert_pdf(pymupdf.open(part))
    titles = official_titles(list_pdf)
    FIGS.mkdir(parents=True, exist_ok=True)
    for old in FIGS.glob('*.webp'):
        old.unlink()
    b = Builder()
    flow_digest(digest, ocr_dir, titles, b)
    b.cur = None
    flow_text_pdf(pymupdf.open(resp_pdf), RESP_ANCHORS, titles, RESP_EXTRA_TITLES, b, 'resp')

    rows = []
    for qid in range(1, 85):
        q = b.questions.get(qid) or {'id': qid, 'title': titles[qid], 'source': None, 'pages': [], 'blocks': []}
        if q['id'] in NOTICES:
            q['notices'] = [{'type': k, 'text': v} for k, v in NOTICES[q['id']]]
        if q['id'] in REFS:
            q['refs'] = REFS[q['id']]
        if not q['blocks'] and q['id'] not in REFS and q['id'] not in NOTICES:
            sys.exit('Вопрос %d без текста' % q['id'])
        rows.append(q)
    for qid in ('x1', 'x2', 'x3', 'x4', 'x5'):
        q = b.questions[qid]
        q['extra'] = True
        rows.append(q)
    for q in rows:
        if q['source'] == 'digest' and q['blocks']:
            q.setdefault('notices', []).insert(0, {'type': 'ocr', 'text': OCR_NOTE})
        if not q['source']:
            q.pop('source')
        if not q['pages']:
            q.pop('pages')
    header = ('/* Сгенерировано scripts/extract_splanch_theory.py — не править вручную.\n'
              '   Конспект 3 коллоквиума (спланхнология): 84 вопроса официального списка + «Дополнительно».\n'
              '   Ответы дословно из «Расписанной теории»; вопросы 1–35 распознаны с картинок (OCR);\n'
              '   рисунки — assets/anatomy/splanch-theory/. */\n')
    OUT.write_text(header + 'window.SplanchTheoryData = ' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf8')
    count = lambda t: sum(1 for q in rows for x in q['blocks'] if x['type'] == t)
    print('Вопросов %d (+%d доп.), блоков %d, рисунков %d → %s' % (
        84, len(rows) - 84, sum(len(q['blocks']) for q in rows), count('figure'), OUT.relative_to(ROOT)))


if __name__ == '__main__':
    main()
, 'ductus pancreaticus')
    replace_in_runs(32, 'MOYETOYHUKM', 'мочеточники')


def main():
    if len(sys.argv) < 5:
        sys.exit(__doc__)
    ocr_dir, resp_pdf, list_pdf, digest_pdfs = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
    digest = pymupdf.open()
    for part in digest_pdfs:
        digest.insert_pdf(pymupdf.open(part))
    titles = official_titles(list_pdf)
    FIGS.mkdir(parents=True, exist_ok=True)
    for old in FIGS.glob('*.webp'):
        old.unlink()
    b = Builder()
    flow_digest(digest, ocr_dir, titles, b)
    b.cur = None
    flow_text_pdf(pymupdf.open(resp_pdf), RESP_ANCHORS, titles, RESP_EXTRA_TITLES, b, 'resp')

    rows = []
    for qid in range(1, 85):
        q = b.questions.get(qid) or {'id': qid, 'title': titles[qid], 'source': None, 'pages': [], 'blocks': []}
        if q['id'] in NOTICES:
            q['notices'] = [{'type': k, 'text': v} for k, v in NOTICES[q['id']]]
        if q['id'] in REFS:
            q['refs'] = REFS[q['id']]
        if not q['blocks'] and q['id'] not in REFS and q['id'] not in NOTICES:
            sys.exit('Вопрос %d без текста' % q['id'])
        rows.append(q)
    for qid in ('x1', 'x2', 'x3', 'x4', 'x5'):
        q = b.questions[qid]
        q['extra'] = True
        rows.append(q)
    for q in rows:
        if q['source'] == 'digest' and q['blocks']:
            q.setdefault('notices', []).insert(0, {'type': 'ocr', 'text': OCR_NOTE})
        if not q['source']:
            q.pop('source')
        if not q['pages']:
            q.pop('pages')
    apply_editorial_ocr_fixes(rows)
    header = ('/* Сгенерировано scripts/extract_splanch_theory.py — не править вручную.\n'
              '   Конспект 3 коллоквиума (спланхнология): 84 вопроса официального списка + «Дополнительно».\n'
              '   Ответы дословно из «Расписанной теории»; вопросы 1–35 распознаны с картинок (OCR);\n'
              '   рисунки — assets/anatomy/splanch-theory/. */\n')
    OUT.write_text(header + 'window.SplanchTheoryData = ' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf8')
    count = lambda t: sum(1 for q in rows for x in q['blocks'] if x['type'] == t)
    print('Вопросов %d (+%d доп.), блоков %d, рисунков %d → %s' % (
        84, len(rows) - 84, sum(len(q['blocks']) for q in rows), count('figure'), OUT.relative_to(ROOT)))


if __name__ == '__main__':
    main()
