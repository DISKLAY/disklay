#!/usr/bin/env python3
"""Убирает белую кайму у логотипа, вырезанного с белого фона.
Полупрозрачные краевые пиксели хранят цвет, смешанный с белым: на тёмном фоне
это светлая рваная обводка. Прозрачность не меняется, меняется только цвет:
1) вычитаем белый фон: C = a·F + (1−a)·255 → F = (C − (1−a)·255) / a;
2) где это не сработало (малая a или цвет всё ещё светлый, а соседи — нет),
   берём средний цвет ближайших плотных пикселей.
Запуск: python3 scripts/defringe_logo.py вход.png выход.png (нужен Pillow)."""
from PIL import Image
import sys
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA'); W, H = im.size; px = im.load()
out = im.copy(); po = out.load()
light = lambda c: c[0] + c[1] + c[2] > 600

def neighbours(x, y):
    for rad in (1, 2, 3, 4):
        acc = [0, 0, 0, 0]
        for dy in range(-rad, rad + 1):
            for dx in range(-rad, rad + 1):
                xx, yy = x + dx, y + dy
                if 0 <= xx < W and 0 <= yy < H:
                    R, G, B, A = px[xx, yy]
                    if A == 255: acc[0] += R; acc[1] += G; acc[2] += B; acc[3] += 1
        if acc[3]: return tuple(round(v / acc[3]) for v in acc[:3])
    return None

for y in range(H):
    for x in range(W):
        r, g, b, a = px[x, y]
        if not 0 < a < 255: continue
        k = a / 255
        f = tuple(max(0, min(255, round((c - (1 - k) * 255) / k))) for c in (r, g, b)) if k >= 0.2 else None
        n = neighbours(x, y)
        if f is None or (light(f) and n and not light(n)): f = n or (r, g, b)
        po[x, y] = f + (a,)
out.save(dst, optimize=True)
