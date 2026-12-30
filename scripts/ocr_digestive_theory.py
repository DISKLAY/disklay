"""Распознавание страниц-картинок «Расписанной теории. Пищеварительная система, брюшина».

Исходник — сканы с текстовым слоем только у заголовков; тело ответа — картинки.
Скрипт распознаёт каждую картинку Tesseract (rus+eng, модели tessdata_best) и пишет
OUT_DIR/pNN.json + OUT_DIR/pNN-XREF.png; дальше их читает scripts/extract_splanch_theory.py.
Уже распознанные страницы пропускаются — прерванный запуск можно продолжить.

Нужны: pip install pymupdf pillow tesserocr; каталог с rus/eng.traineddata (tessdata_best).
Запуск (части PDF — по порядку страниц):
  python3 scripts/ocr_digestive_theory.py OUT_DIR TESSDATA_DIR часть1.pdf [часть2.pdf …]
"""
import io
import json
import os
import sys

import pymupdf


def merged(paths):
    doc = pymupdf.open()
    for p in paths:
        doc.insert_pdf(pymupdf.open(p))
    return doc


def main():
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
                rec['images'].append({'xref': info['xref'], 'file': os.path.basename(path), 'size': [im.width, im.height],
                                      'bbox': list(info['bbox']), 'conf': api.MeanTextConf(), 'blocks': blocks, 'lines': lines})
            with open(out, 'w', encoding='utf8') as f:
                json.dump(rec, f, ensure_ascii=False)
            print(pn, [(i['conf'], len(i['lines'])) for i in rec['images']], flush=True)
    print('done')


if __name__ == '__main__':
    main()
