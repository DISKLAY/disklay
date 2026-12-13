#!/usr/bin/env python3
"""Чистовая сборка логотипа с прозрачным фоном из прежней вырезки.

Запуск: python3 scripts/clean_logo.py вырезка.png исходник-на-белом.png выход.png
(нужен Pillow). Вырезка — прежний assets/medzo-mark-transparent.png (до PR #84),
исходник — assets/medzo-mark.png.

Что исправляется:
1. Ровные края. Маска прозрачности сглаживается на сетке в 4 раза крупнее
   (размытие и порог), затем уменьшается усреднением — без «лесенки» и зубцов.
2. Без белой каймы. Фон когда-то вырезали с белого, и краевые пиксели
   сохранили примесь белого. Цвет края берётся у ближайших плотных пикселей.
3. Нижняя нить ДНК. Она касается контура сердца и при вырезке ушла вместе
   с белым фоном (в тёмной теме на её месте была тёмная щель). Щель
   заливается по контуру (DNA_GAP), цвет берётся из исходника.
"""
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

CUT, SOURCE, OUT = sys.argv[1:4]
S = 4                         # во сколько раз крупнее сетка сглаживания

cut = Image.open(CUT).convert('RGBA')
src = Image.open(SOURCE).convert('RGB')
W, H = cut.size
alpha = cut.getchannel('A')

# 1. Сглаженная маска на крупной сетке.
big = alpha.resize((W * S, H * S), Image.LANCZOS).filter(ImageFilter.GaussianBlur(S * 0.75))
mask = big.point(lambda v: 255 if v >= 128 else 0)

# 3. Щель нижней нити ДНК: заливаем её многоугольником, который идёт внутри
#    плотных краёв щели, а снизу закрывает устье отрезком по внешнему контуру
#    сердца (от края левой половины (113.5; 241.5) к правой (121.5; 242.7)).
DNA_GAP = [(113.5, 241.5), (115, 236), (124, 229), (132, 222), (136, 216), (140, 207), (139, 190), (140, 183),
           (152, 183), (153, 190), (155, 198), (155, 208), (153, 216), (149, 222), (146, 226), (140, 232),
           (132, 238), (125.5, 241.8), (121.5, 242.7)]
gap = Image.new('L', (W * S, H * S), 0)
ImageDraw.Draw(gap).polygon([(x * S, y * S) for x, y in DNA_GAP], fill=255)
mask = ImageChops.lighter(mask, gap)
new_alpha = mask.resize((W, H), Image.BOX)
added = gap.resize((W, H), Image.BOX)

# 2. Цвет: плотные пиксели вырезки как есть; восстановленная нить — из исходника;
#    остальные краевые — средний цвет ближайших плотных пикселей.
cp, sp, ap, np_, dp = cut.load(), src.load(), alpha.load(), new_alpha.load(), added.load()
out = Image.new('RGBA', (W, H)); op = out.load()

def bleed(x, y):
    for rad in range(1, 6):
        acc = [0, 0, 0, 0]
        for dy in range(-rad, rad + 1):
            for dx in range(-rad, rad + 1):
                xx, yy = x + dx, y + dy
                if 0 <= xx < W and 0 <= yy < H and ap[xx, yy] == 255 and not dp[xx, yy]:
                    r, g, b, _ = cp[xx, yy]; acc[0] += r; acc[1] += g; acc[2] += b; acc[3] += 1
        if acc[3]:
            return tuple(round(v / acc[3]) for v in acc[:3])
    return cp[x, y][:3]

for y in range(H):
    for x in range(W):
        a = np_[x, y]
        if not a:
            op[x, y] = (0, 0, 0, 0)
        elif dp[x, y]:
            op[x, y] = sp[x, y] + (a,)
        elif ap[x, y] == 255:
            op[x, y] = cp[x, y][:3] + (a,)
        else:
            op[x, y] = bleed(x, y) + (a,)
out.save(OUT, optimize=True)
