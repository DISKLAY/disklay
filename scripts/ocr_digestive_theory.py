"""Распознавание страниц-картинок «Расписанной теории. Пищеварительная система, брюшина».

Исходник — сканы с текстовым слоем только у заголовков; тело ответа — картинки.
Скрипт распознаёт каждую картинку Tesseract (rus+eng, модели tessdata_best) и пишет
OUT_DIR/pNN.json + OUT_DIR/pNN-XREF.png; дальше их читает scripts/extract_splanch_theory.py.
Уже распознанные страницы пропускаются — прерванный запуск можно продолжить.

Жирный шрифт Tesseract не сообщает, поэтому он определяется по картинке: у каждого слова
меряется толщина штриха (средняя длина горизонтальных серий тёмных пикселей); слово
заметно толще остальных на картинке — жирное. Итог — у строки поле bold: 0/1 на каждое
слово её текста (по пробелам). Добавить жирный к уже распознанным страницам:
  python3 scripts/ocr_digestive_theory.py --bold OUT_DIR TESSDATA_DIR

Нужны: pip install pymupdf pillow tesserocr; каталог с rus/eng.traineddata (tessdata_best).
Запуск (части PDF — по порядку страниц):
  python3 scripts/ocr_digestive_theory.py OUT_DIR TESSDATA_DIR часть1.pdf [часть2.pdf …]
"""
import io
import json
import os
import sys

import pymupdf

BOLD_RATIO = 1.35        # жирные слова на пробе: 1,7–2,0 от медианы, обычные — 0,8–1,1


def stroke(a):
    """Средняя длина горизонтальных серий тёмных пикселей — толщина штриха."""
    import numpy as np
    tot = n = 0
    for row in a:
        d = np.diff(np.concatenate(([0], row.astype(np.int8), [0])))
        starts, ends = np.where(d == 1)[0], np.where(d == -1)[0]
        if len(starts):
            tot += int((ends - starts).sum())
            n += len(starts)
    return tot / n if n else 0.0


def bold_lines(api, im):
    """После api.Recognize(): {bbox строки: [0/1 на слово]}. Слова короче двух букв
    (предлоги, цифры, знаки) жирные, только если жирные оба соседа."""
    import re
    import numpy as np
    import tesserocr
    from tesserocr import RIL
    a = np.array(im) < 140
    lines, cur = [], None
    for w in tesserocr.iterate_level(api.GetIterator(), RIL.WORD):
        t, bb = w.GetUTF8Text(RIL.WORD), w.BoundingBox(RIL.WORD)
        if not t or not bb:
            continue
        if cur is None or w.IsAtBeginningOf(RIL.TEXTLINE):
            cur = []
            lines.append((w.BoundingBox(RIL.TEXTLINE), cur))
        x0, y0, x1, y1 = bb
        cur.append({'t': t, 'sw': stroke(a[y0:y1, x0:x1]), 'bb': bb, 'judge': len(re.findall(r'[^\W\d_]', t)) >= 2})
    sws = [w['sw'] for _, l in lines for w in l if w['judge'] and w['sw'] > 0]
    if len(sws) < 5:
        return {}
    med = float(np.median(sws))
    out = {}
    for box, l in lines:
        flags = [w['judge'] and w['sw'] > BOLD_RATIO * med for w in l]
        for i, w in enumerate(l):
            if not w['judge'] and 0 < i < len(l) - 1:
                flags[i] = flags[i - 1] and flags[i + 1]
        out[tuple(box)] = {'words': [w['t'] for w in l], 'bold': [int(f) for f in flags]}
    return out


def attach_bold(lines, found):
    """Перенести флаги слов на строки распознавания (по рамке строки и совпадению слов)."""
    for line in lines:
        x0, y0, x1, y1 = line['bbox']
        best = None
        for box, rec in found.items():
            if abs(box[0] - x0) <= 4 and abs(box[1] - y0) <= 4 and abs(box[2] - x1) <= 4 and abs(box[3] - y1) <= 4:
                best = rec
                break
        if best and best['words'] == line['text'].split():
            line['bold'] = best['bold']


def merged(paths):
    doc = pymupdf.open()
    for p in paths:
        doc.insert_pdf(pymupdf.open(p))
    return doc


def add_bold(out_dir, tessdata):
    """--bold: дописать жирный к уже распознанным страницам (картинки pNN-XREF.png рядом)."""
    import glob
    import tesserocr
    from PIL import Image
    with tesserocr.PyTessBaseAPI(path=tessdata.rstrip('/') + '/', lang='rus+eng') as api:
        for out in sorted(glob.glob(os.path.join(out_dir, 'p[0-9][0-9].json'))):
            rec = json.load(open(out, encoding='utf8'))
            if all(any('bold' in l for l in img['lines']) or not img['lines'] for img in rec['images']):
                continue
            stat = []
            for img in rec['images']:
                im = Image.open(os.path.join(out_dir, img['file'])).convert('L')
                api.SetImage(im)
                api.Recognize()
                attach_bold(img['lines'], bold_lines(api, im))
                stat.append((sum(1 for l in img['lines'] if 'bold' in l), len(img['lines']),
                             sum(sum(l.get('bold', [])) for l in img['lines'])))
            with open(out, 'w', encoding='utf8') as f:
                json.dump(rec, f, ensure_ascii=False)
            print(os.path.basename(out), stat, flush=True)
    print('done')


def main():
    if len(sys.argv) >= 2 and sys.argv[1] == '--bold':
        if len(sys.argv) != 4:
            sys.exit(__doc__)
        return add_bold(sys.argv[2], sys.argv[3])
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    import tesserocr
    from tesserocr import RIL, PT
    from PIL import Image
    out_dir, tessdata, pdfs = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(out_dir, exist_ok=True)
    doc = merged(pdfs)
    names = {getattr(PT, k): k for k in dir(PT) if not k.startswith('_') and isinstance(getattr(PT, k), int)}
    text_types = (PT.FLOWING_TEXT, PT.HEADING_TEXT, PT.PULLOUT_TEXT, PT.CAPTION_TEXT, PT.VERTICAL_TEXT, PT.TABLE)
    with tesserocr.PyTessBaseAPI(path=tessdata.rstrip('/') + '/', lang='rus+eng') as api:
        for pn in range(1, len(doc) + 1):
            out = os.path.join(out_dir, 'p%02d.json' % pn)
            if os.path.exists(out):
                continue
            page = doc[pn - 1]
            rec = {'page': pn, 'images': []}
            for info in page.get_image_info(xrefs=True):
                if not info['xref']:
                    continue
                pix = pymupdf.Pixmap(doc, info['xref'])
                if pix.n - pix.alpha >= 4:
                    pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
                path = os.path.join(out_dir, 'p%02d-%d.png' % (pn, info['xref']))
                pix.save(path)
                im = Image.open(path).convert('L')
                api.SetImage(im)
                api.Recognize()
                blocks, lines = [], []
                for r in tesserocr.iterate_level(api.GetIterator(), RIL.BLOCK):
                    bb = r.BoundingBox(RIL.BLOCK)
                    if bb:
                        blocks.append({'type': names.get(r.BlockType(), str(r.BlockType())), 'bbox': list(bb),
                                       'text': r.GetUTF8Text(RIL.BLOCK) if r.BlockType() in text_types else ''})
                for r in tesserocr.iterate_level(api.GetIterator(), RIL.TEXTLINE):
                    bb = r.BoundingBox(RIL.TEXTLINE)
                    t = r.GetUTF8Text(RIL.TEXTLINE)
                    if bb and t and t.strip():
                        lines.append({'bbox': list(bb), 'text': t.rstrip('\n'), 'conf': round(r.Confidence(RIL.TEXTLINE), 1)})
                attach_bold(lines, bold_lines(api, im))
                rec['images'].append({'xref': info['xref'], 'file': os.path.basename(path), 'size': [im.width, im.height],
                                      'bbox': list(info['bbox']), 'conf': api.MeanTextConf(), 'blocks': blocks, 'lines': lines})
            with open(out, 'w', encoding='utf8') as f:
                json.dump(rec, f, ensure_ascii=False)
            print(pn, [(i['conf'], len(i['lines'])) for i in rec['images']], flush=True)
    print('done')


if __name__ == '__main__':
    main()
