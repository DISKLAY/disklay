#!/usr/bin/env python3
"""Фото «тыков» для практических навыков: снимок препарата с подписями →
две версии (подписи закрыты плашками / оригинал) и запись в
js/anatomy-skills-photos-data.js под нужной базой (коллоквиумом).

Нужен Pillow (requirements.txt):
    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt

Команды (пути к исходникам — где угодно, например /tmp; в репозиторий они не идут):

  grid SRC OUT.png [--width W] [--step 40]
      Сетка с координатами поверх снимка (того же размера, что пойдёт в сайт):
      по ней вручную выписывают рамки подписей.

  detect SRC OUT.json [--width W] [--max-h 30] [--gap 22] [--min-w 30]
      Черновик рамок для чёрного текста на светлом фоне + OUT.json.png с
      номерами. Ложные рамки удалить, двухстрочные подписи — одинаковое "l".

  build --bank 1 --name sk-orbit --title "Глазница" --src SRC --labels L.json
        [--width W] [--refine] [--pad N]
      Закрывает подписи, пишет assets/anatomy/skills/<name>.webp и
      <name>-l.webp, обновляет снимок <name> в базе --bank (или добавляет).
      Навыки подбираются по латыни из списка этой базы; "skills": [id, …] в
      подписи задаёт их явно, "skills": [] — без привязки.
      Превью закрытой версии — /tmp/skill-photos/<name>.png.

  pdf PDF PAGE OUT.png OUT.json [--width 1400] [--crop]
      Страница PDF, где подписи — текстовый слой поверх фото (например,
      «Расписанные практические навыки»): OUT.png — страница с подписями,
      OUT.json — рамки подписей прямо из PDF, без ручной сетки. Многострочные
      подписи склеиваются, если продолжение начинается со строчной буквы или «(».
      Подписи, впечатанные в саму картинку, текстом не видны — допиши их рамки
      вручную (по grid) с "skills": [] или номерами.

  check
      Проверка данных: файлы на месте, размеры версий совпадают, доли в [0, 1],
      номера навыков есть в списке своей базы. Печатает сводку по базам.

  remove --bank 1 --name sk-orbit
      Убирает снимок из данных и удаляет его файлы.

Формат L.json:
  {"space": [W, H],                      # в каких пикселях даны рамки
   "labels": [{"l": "Foramen ovale", "box": [x1, y1, x2, y2]},
              {"l": "Alveoli dentales", "box": [...], "skills": []}, …],
   "erase": [[[x, y], [x, y], [x, y], …], …]}   # необязательно
  "erase" — многоугольники (в тех же пикселях) для повёрнутого текста,
  впечатанного прямо в препарат или рисунок атласа: замазываются цветом
  окружения только в закрытой версии и не становятся подписями.

Базы: 1 — остеология (js/anatomy-skills-data.js), 2 — миология
(js/myology-data.js), 3 — спланхнология (js/splanchnology-skills-data.js),
4 — ЦНС (js/cns-skills-data.js).
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'js/anatomy-skills-photos-data.js'
ASSETS = ROOT / 'assets/anatomy/skills'
BASE = 'assets/anatomy/skills/'
PREVIEW = Path('/tmp/skill-photos')
BANKS = {
    '1': ('js/anatomy-skills-data.js', 'AnatomySkillsData', 'items', 'Остеология (1 коллоквиум)'),
    '2': ('js/myology-data.js', 'MedzoMyologyData', 'skills', 'Миология (2 коллоквиум)'),
    '3': ('js/splanchnology-skills-data.js', 'SplanchnologySkillsData', 'items', 'Спланхнология (3 коллоквиум)'),
    '4': ('js/cns-skills-data.js', 'CnsSkillsData', 'items', 'ЦНС (4 коллоквиум)'),
}
FILL, EDGE = (244, 240, 231), (150, 142, 128)
LABEL_FIXES = {
    'Cisterna cerebellomedularis posterior (cisterna magna)':
        'Cisterna cerebellomedullaris posterior (cisterna magna)',
}
HEADER = """/* Фото «тыков» для практических навыков — генерирует scripts/skill_photos.py,
   вручную не править (кроме подписей снимков t).
   banks: база (коллоквиум) → снимки. У снимка f два файла в base: <f>.webp —
   подписи закрыты плашками, <f>-l.webp — оригинал с подписями (тот же размер).
   labels: [латинская подпись, x1, y1, x2, y2, [номера навыков базы]?] — плашка
   в долях снимка. Показывается в навыках и билетах своей базы
   (js/anatomy-skills-photos-view.js). */
window.AnatomySkillsPhotos = """


def need_pil():
    try:
        from PIL import Image, ImageDraw, ImageFont, ImageOps  # noqa: F401
    except ImportError:
        sys.exit('Нужен Pillow: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt')


def load_data():
    text = DATA.read_text(encoding='utf8') if DATA.exists() else ''
    if not text:
        return {'base': BASE, 'banks': {}}
    return json.loads(text[text.index('{'):text.rindex('}') + 1])


def save_data(data):
    banks = {k: data['banks'][k] for k in sorted(data['banks']) if data['banks'][k]}
    body = json.dumps({'base': data.get('base', BASE), 'banks': banks}, ensure_ascii=False, separators=(',', ':'))
    DATA.write_text(HEADER + body + ';\n', encoding='utf8')


def bank_skills(bank):
    if bank not in BANKS:
        sys.exit('Неизвестная база %s; есть: %s' % (bank, ', '.join(BANKS)))
    file, glob, field, _ = BANKS[bank]
    code = ("global.window={};require(%s);process.stdout.write(JSON.stringify(window[%s][%s].map(s=>[s.id,s.latin])))"
            % (json.dumps(str(ROOT / file)), json.dumps(glob), json.dumps(field)))
    out = subprocess.run(['node', '-e', code], capture_output=True, text=True, check=True).stdout
    return {int(i): latin for i, latin in json.loads(out)}


ABBR = {'for': 'foramen', 'proc': 'processus', 'pr': 'processus', 'lig': 'ligamentum', 'ligg': 'ligamenta',
        'm': 'musculus', 'mm': 'musculi', 'a': 'arteria', 'n': 'nervus', 'sulc': 'sulcus', 'lam': 'lamina',
        'tub': 'tuberculum', 'fiss': 'fissura', 'art': 'articulatio', 'artt': 'articulationes', 'v': 'vena'}


def norm(s):
    words = re.findall(r'[a-z]+\.?', s.lower().replace('(', ' ').replace(')', ' '))
    words = [ABBR.get(w[:-1], w[:-1]) if w.endswith('.') else w for w in words]
    return ''.join(w for w in words if w not in ('os', 'ossis'))


def open_image(src, width):
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    if width and im.width != width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    return im


def font(size):
    from PIL import ImageFont
    for path in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/Library/Fonts/Arial Bold.ttf'):
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def cmd_grid(a):
    need_pil()
    from PIL import ImageDraw
    im = open_image(a.src, a.width)
    d = ImageDraw.Draw(im, 'RGBA')
    f = font(max(10, a.step // 4))
    for x in range(0, im.width, a.step):
        d.line([(x, 0), (x, im.height)], fill=(0, 200, 255, 140 if x % (a.step * 2) == 0 else 70))
    for y in range(0, im.height, a.step):
        d.line([(0, y), (im.width, y)], fill=(0, 200, 255, 140 if y % (a.step * 2) == 0 else 70))
    for x in range(0, im.width, a.step * 2):
        for y in range(0, im.height, a.step * 4):
            d.text((x + 2, y + 2), '%d,%d' % (x, y), fill=(255, 0, 255, 230), font=f)
    im.save(a.out)
    print('сетка %dx%d, шаг %d → %s' % (im.width, im.height, a.step, a.out))


def cmd_detect(a):
    need_pil()
    from PIL import ImageDraw
    im = open_image(a.src, a.width)
    W, H = im.size
    light = im.convert('L').tobytes()
    sat = im.convert('HSV').split()[1].tobytes()
    mask = bytearray(1 if light[i] < a.dark * 255 and sat[i] < a.sat * 255 else 0 for i in range(W * H))
    comps = []
    for start in range(W * H):
        if not mask[start]:
            continue
        mask[start] = 0
        stack, area = [start], 0
        x0 = x1 = start % W
        y0 = y1 = start // W
        while stack:
            p = stack.pop()
            area += 1
            px, py = p % W, p // W
            x0, x1, y0, y1 = min(x0, px), max(x1, px), min(y0, py), max(y1, py)
            for yy in (py - 1, py, py + 1):
                if 0 <= yy < H:
                    for xx in (px - 1, px, px + 1):
                        if 0 <= xx < W and mask[yy * W + xx]:
                            mask[yy * W + xx] = 0
                            stack.append(yy * W + xx)
        if area >= 2:
            comps.append((x0, y0, x1 - x0 + 1, y1 - y0 + 1, area))
    mh = a.max_h
    letters = sorted((c for c in comps if c[3] <= mh and not (c[2] > 3 * mh and c[3] < mh / 3)
                      and not (max(c[2], c[3]) > mh and c[4] / (c[2] * c[3]) < 0.10)), key=lambda c: c[0])
    boxes = []
    for x, y, w, h, _ in letters:
        for b in boxes:
            if min(b[1] + b[3], y + h) - max(b[1], y) >= 0.35 * min(h, b[3]) and x - (b[0] + b[2]) <= a.gap and x + w >= b[0] - a.gap:
                nx, ny = min(b[0], x), min(b[1], y)
                b[2], b[3] = max(b[0] + b[2], x + w) - nx, max(b[1] + b[3], y + h) - ny
                b[0], b[1] = nx, ny
                break
        else:
            boxes.append([x, y, w, h])
    boxes = sorted((b for b in boxes if b[2] >= a.min_w and b[3] >= mh * 0.35), key=lambda b: (b[1], b[0]))
    labels = [{'l': '?', 'box': [x, y, x + w, y + h]} for x, y, w, h in boxes]
    Path(a.out).write_text(json.dumps({'space': [W, H], 'labels': labels}, ensure_ascii=False, indent=1), encoding='utf8')
    d = ImageDraw.Draw(im)
    f = font(max(14, mh // 2 + 8))
    for i, (x, y, w, h) in enumerate(boxes):
        d.rectangle([x, y, x + w, y + h], outline=(255, 0, 0), width=2)
        d.text((max(0, x - 4), y + h), str(i), fill=(255, 230, 0), font=f, anchor='rt', stroke_width=3, stroke_fill=(0, 0, 0))
    im.save(a.out + '.png')
    print('%d рамок → %s (оверлей %s.png). Впиши латынь в "l", удали ложные.' % (len(boxes), a.out, a.out))


def cmd_pdf(a):
    need_pil()
    try:
        import pymupdf as fitz
    except ImportError:
        sys.exit('Нужен PyMuPDF: .venv/bin/pip install -r requirements.txt')
    doc = fitz.open(a.pdf)
    if not 1 <= a.page <= len(doc):
        sys.exit('В PDF %d страниц' % len(doc))
    page = doc[a.page - 1]
    clip = page.rect
    if a.crop:                                      # только фото и подписи, без белых полей страницы
        parts = [fitz.Rect(i['bbox']) & page.rect for i in page.get_image_info()]
        parts += [fitz.Rect(l['bbox']) for b in page.get_text('dict')['blocks'] if not b['type'] for l in b['lines']
                  if ''.join(s['text'] for s in l['spans']).strip()]
        parts = [r for r in parts if not r.is_empty]
        if parts:
            clip = fitz.Rect(parts[0])
            for r in parts[1:]:
                clip |= r
            clip = (clip + (-6, -6, 6, 6)) & page.rect
    zoom = a.width / clip.width if a.width else 2.0  # --width 0 — вдвое (≈144 dpi)
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=clip, alpha=False)
    pix.save(a.out_png)
    lines = []
    for block in page.get_text('dict')['blocks']:
        if block['type']:
            continue
        for line in block['lines']:
            text = re.sub(r'\s+', ' ', ''.join(s['text'] for s in line['spans'])).strip()
            if line['dir'] != (1.0, 0.0) or not text:
                continue
            # без латыни — только продолжение подписи («(он здесь оторван)»), не новая подпись
            lines.append({'text': text, 'box': list(line['bbox']), 'latin': len(re.findall(r'[A-Za-z]', text)) >= 3})
    lines.sort(key=lambda l: (l['box'][1], l['box'][0]))
    labels = []
    for line in lines:
        x1, y1, x2, y2 = line['box']
        h = y2 - y1
        for lab in reversed(labels):
            lx1, ly1, lx2, ly2 = lab['box']
            near_y = -0.5 * h <= y1 - lab['last'] < 0.8 * h
            same_col = abs(x1 - lx1) < 25 or abs(x2 - lx2) < 25 or (x1 < lx2 and x2 > lx1)
            if near_y and same_col and (line['text'][0].islower() or line['text'][0] == '('):
                lab['l'] += ' ' + line['text']
                lab['box'] = [min(lx1, x1), ly1, max(lx2, x2), y2]
                lab['last'] = y2
                break
        else:
            if line['latin']:
                labels.append({'l': line['text'], 'box': [x1, y1, x2, y2], 'last': y2})
    out = [{'l': lab['l'], 'box': [round((v - (clip.x0 if k % 2 == 0 else clip.y0)) * zoom) for k, v in enumerate(lab['box'])]}
           for lab in labels]
    Path(a.out_json).write_text(json.dumps({'space': [pix.width, pix.height], 'labels': out}, ensure_ascii=False, indent=1), encoding='utf8')
    print('Страница %d: %dx%d, подписей %d → %s, %s' % (a.page, pix.width, pix.height, len(out), a.out_png, a.out_json))
    for lab in out:
        print('   ', lab['l'])


def refine(gray, W, H, box, wx=9, wy=4, thr=80):
    """Подогнать рамку к тёмным пикселям текста в небольшом окне."""
    x1, y1, x2, y2 = box
    X1, Y1, X2, Y2 = max(0, x1 - wx), max(0, y1 - wy), min(W, x2 + wx), min(H, y2 + wy)
    rows, cols = [0] * (Y2 - Y1), [0] * (X2 - X1)
    for y in range(Y1, Y2):
        line = gray[y * W + X1:y * W + X2]
        for i, v in enumerate(line):
            if v < thr:
                rows[y - Y1] += 1
                cols[i] += 1
    r = [i for i, v in enumerate(rows) if v >= 3]
    c = [i for i, v in enumerate(cols) if v >= 2]
    if sum(rows) < 20 or not r or not c:
        return box
    return [X1 + c[0], Y1 + r[0], X1 + c[-1] + 1, Y1 + r[-1] + 1]


def overlay_px(c):
    """Пиксель линий и обводок разметки (красный, зелёный, синий, оранжевый) — их не замазывать."""
    r, g, b = c[:3]
    return (r > 170 and g < 110 and b < 90) or (g > 130 and r < 110 and b < 140) or (b > 170 and r < 120) or (r > 200 and 90 < g < 170 and b < 60)


def erase(im, poly, grow=4):
    """Замазать многоугольник (+grow px) цветом окружения — медианой кольца вокруг;
    линии и обводки разметки внутри остаются."""
    from PIL import Image, ImageDraw, ImageFilter
    W, H = im.size
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    m = grow + 10
    box = (max(0, int(min(xs)) - m), max(0, int(min(ys)) - m), min(W, int(max(xs)) + m + 1), min(H, int(max(ys)) + m + 1))
    inner = Image.new('L', (box[2] - box[0], box[3] - box[1]), 0)
    ImageDraw.Draw(inner).polygon([(x - box[0], y - box[1]) for x, y in poly], fill=255)
    inner = inner.filter(ImageFilter.MaxFilter(2 * grow + 1))
    ring = inner.filter(ImageFilter.MaxFilter(13)).load()
    rgb = im.convert('RGB').crop(box)
    src, ins = rgb.load(), inner.load()
    w, h = rgb.size
    px = [src[x, y] for y in range(h) for x in range(w) if ring[x, y] and not ins[x, y] and not overlay_px(src[x, y])]
    if not px:
        return
    color = tuple(sorted(c[i] for c in px)[len(px) // 2] for i in range(3))
    out = rgb.copy()
    dst = out.load()
    for y in range(h):
        for x in range(w):
            if ins[x, y] and not overlay_px(src[x, y]):
                dst[x, y] = color
    soft = inner.filter(ImageFilter.GaussianBlur(1))
    im.paste(Image.composite(out, rgb, soft).convert(im.mode), box[:2])


def cmd_build(a):
    need_pil()
    from PIL import ImageDraw
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', a.name) or a.name.endswith('-l'):
        sys.exit('--name: латиница, цифры и дефис, без окончания -l')
    data = load_data()  # до записи файлов: не затереть снимок другой базы
    for other, photos in data['banks'].items():
        if other != a.bank and any(p['f'] == a.name for p in photos):
            sys.exit('Снимок %s уже есть в базе %s — дай другое имя или сначала remove' % (a.name, other))
    skills = bank_skills(a.bank)
    by_norm = {}
    for i, latin in skills.items():
        by_norm.setdefault(norm(latin), []).append(i)
    spec = json.loads(Path(a.labels).read_text(encoding='utf8'))
    im = open_image(a.src, a.width)
    W, H = im.size
    sw, sh = spec.get('space') or [W, H]
    kx, ky = W / sw, H / sh
    gray = im.convert('L').tobytes() if a.refine else None
    merged = {}
    for entry in spec['labels']:
        name = LABEL_FIXES.get(str(entry['l']).strip(), str(entry['l']).strip())
        if not name or name == '?':
            sys.exit('Подпись без латыни: %s' % entry)
        box = [round(entry['box'][0] * kx), round(entry['box'][1] * ky), round(entry['box'][2] * kx), round(entry['box'][3] * ky)]
        if gray:
            box = refine(gray, W, H, box)
        m = merged.setdefault(name, {'box': box, 'skills': entry.get('skills')})
        m['box'] = [min(m['box'][0], box[0]), min(m['box'][1], box[1]), max(m['box'][2], box[2]), max(m['box'][3], box[3])]
        if entry.get('skills') is not None:
            m['skills'] = entry['skills']
    ASSETS.mkdir(parents=True, exist_ok=True)
    im.save(ASSETS / (a.name + '-l.webp'), quality=82, method=6)
    masked = im.copy()
    for poly in spec.get('erase', []):
        erase(masked, [(x * kx, y * ky) for x, y in poly])
    d = ImageDraw.Draw(masked)
    labels, auto, manual, none = [], [], [], []
    for name, m in merged.items():
        x1, y1, x2, y2 = m['box']
        r = [max(0, x1 - a.pad), max(0, y1 - a.pad), min(W - 1, x2 + a.pad), min(H - 1, y2 + a.pad)]
        d.rounded_rectangle(r, radius=max(3, a.pad), fill=FILL, outline=EDGE, width=1)
        if m['skills'] is not None:
            ids = [int(i) for i in m['skills']]
            bad = [i for i in ids if i not in skills]
            if bad:
                sys.exit('%s: навыков %s нет в базе %s' % (name, bad, a.bank))
            (manual if ids else none).append((name, ids))
        else:
            ids = by_norm.get(norm(name), [])
            (auto if ids else none).append((name, ids))
        label = [name, round(r[0] / W, 4), round(r[1] / H, 4), round(r[2] / W, 4), round(r[3] / H, 4)]
        if ids:
            label.append(sorted(ids))
        labels.append(label)
    labels.sort(key=lambda l: (l[2], l[1]))
    masked.save(ASSETS / (a.name + '.webp'), quality=82, method=6)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    masked.save(PREVIEW / (a.name + '.png'))
    photos = data['banks'].setdefault(a.bank, [])
    photo = {'f': a.name, 't': a.title, 'labels': labels}
    for i, p in enumerate(photos):
        if p['f'] == a.name:
            photos[i] = photo
            break
    else:
        photos.append(photo)
    save_data(data)
    print('База %s · %s · %dx%d · подписей %d' % (BANKS[a.bank][3], a.name, W, H, len(labels)))
    for title, rows in (('по латыни', auto), ('явно указаны', manual), ('без навыка', none)):
        print('  %s: %d' % (title, len(rows)))
        for name, ids in rows:
            print('    %s%s' % (name, ' → ' + ', '.join('%d %s' % (i, skills[i]) for i in ids) if ids else ''))
    print('Превью: %s — проверь глазами, что текст закрыт, а линии видны.' % (PREVIEW / (a.name + '.png')))


def cmd_check(_a):
    need_pil()
    from PIL import Image
    data = load_data()
    problems = []
    names = set()
    for bank, photos in data['banks'].items():
        if bank not in BANKS:
            problems.append('неизвестная база %s' % bank)
            continue
        skills = bank_skills(bank)
        linked = set()
        for p in photos:
            if p['f'] in names:
                problems.append('%s встречается дважды' % p['f'])
            names.add(p['f'])
            sizes = []
            for suffix in ('', '-l'):
                path = ROOT / (data['base'] + p['f'] + suffix + '.webp')
                if not path.exists():
                    problems.append('нет файла %s' % path.relative_to(ROOT))
                else:
                    sizes.append(Image.open(path).size)
            if len(sizes) == 2 and sizes[0] != sizes[1]:
                problems.append('%s: размеры версий различаются %s' % (p['f'], sizes))
            for label in p['labels']:
                x1, y1, x2, y2 = label[1:5]
                if not (0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1):
                    problems.append('%s / %s: плашка вне снимка' % (p['f'], label[0]))
                for i in (label[5] if len(label) > 5 else []):
                    if i not in skills:
                        problems.append('%s / %s: навыка %s нет в базе %s' % (p['f'], label[0], i, bank))
                    linked.add(i)
        print('База %s — %s: снимков %d, навыков с фото %d из %d' % (bank, BANKS[bank][3], len(photos), len(linked), len(skills)))
    for name in sorted(p.stem for p in ASSETS.glob('*.webp')):
        if name.removesuffix('-l') not in names:
            problems.append('лишний файл assets/anatomy/skills/%s.webp' % name)
    if problems:
        print('\n'.join('ОШИБКА: ' + p for p in problems))
        sys.exit(1)
    print('Данные в порядке.')


def cmd_remove(a):
    data = load_data()
    photos = data['banks'].get(a.bank, [])
    if not any(p['f'] == a.name for p in photos):
        sys.exit('В базе %s нет снимка %s' % (a.bank, a.name))
    data['banks'][a.bank] = [p for p in photos if p['f'] != a.name]
    save_data(data)
    for suffix in ('', '-l'):
        (ASSETS / (a.name + suffix + '.webp')).unlink(missing_ok=True)
    print('Удалено: %s из базы %s' % (a.name, a.bank))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    g = sub.add_parser('grid'); g.add_argument('src'); g.add_argument('out'); g.add_argument('--width', type=int); g.add_argument('--step', type=int, default=40)
    t = sub.add_parser('detect'); t.add_argument('src'); t.add_argument('out'); t.add_argument('--width', type=int)
    t.add_argument('--max-h', type=int, default=30); t.add_argument('--gap', type=int, default=22); t.add_argument('--min-w', type=int, default=30)
    t.add_argument('--dark', type=float, default=0.30); t.add_argument('--sat', type=float, default=0.35)
    b = sub.add_parser('build'); b.add_argument('--bank', required=True); b.add_argument('--name', required=True); b.add_argument('--title', required=True)
    b.add_argument('--src', required=True); b.add_argument('--labels', required=True); b.add_argument('--width', type=int)
    b.add_argument('--refine', action='store_true'); b.add_argument('--pad', type=int, default=5)
    f = sub.add_parser('pdf'); f.add_argument('pdf'); f.add_argument('page', type=int); f.add_argument('out_png'); f.add_argument('out_json')
    f.add_argument('--width', type=int, default=1400, help='ширина OUT.png; 0 — масштаб 2')
    f.add_argument('--crop', action='store_true', help='обрезать белые поля: только картинки и подписи')
    sub.add_parser('check')
    r = sub.add_parser('remove'); r.add_argument('--bank', required=True); r.add_argument('--name', required=True)
    a = ap.parse_args()
    {'grid': cmd_grid, 'detect': cmd_detect, 'pdf': cmd_pdf, 'build': cmd_build, 'check': cmd_check, 'remove': cmd_remove}[a.cmd](a)


if __name__ == '__main__':
    main()
