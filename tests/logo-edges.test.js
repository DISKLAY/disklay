/* Логотип в шапке, на заставке и во вкладке — один PNG с прозрачным фоном.
   Его когда-то вырезали с белого фона: полупрозрачные краевые пиксели хранили
   цвет, смешанный с белым, и в тёмной теме по контуру шла светлая рваная
   кайма, а нижнюю нить ДНК, касавшуюся контура, вырезали вместе с фоном.
   Тест читает PNG сам (zlib) и проверяет края и нить. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const FILE = path.join(__dirname, '..', 'assets', 'medzo-mark-transparent.png');

/** RGBA 8 бит без чередования строк → { width, height, pixels }. */
function decodePng(buffer) {
  assert.equal(buffer.toString('latin1', 1, 4), 'PNG');
  let offset = 8, width = 0, height = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset), type = buffer.toString('latin1', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      assert.deepEqual([data[8], data[9], data[12]], [8, 6, 0], 'RGBA, 8 бит, без чередования строк');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * 4, pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? pixels[y * stride + x - 4] : 0, b = y ? pixels[(y - 1) * stride + x] : 0, c = x >= 4 && y ? pixels[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      pixels[y * stride + x] = (line[x] + predictor) & 255;
    }
  }
  return { width, height, pixels };
}

test('логотип: у полупрозрачного края нет светлой каймы (тёмная тема)', () => {
  const { width, height, pixels } = decodePng(fs.readFileSync(FILE));
  assert.deepEqual([width, height], [256, 256]);
  let edge = 0, light = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3];
    if (alpha === 0 || alpha === 255) continue;
    edge++;
    if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 600) light++;
  }
  // Край сглажен узкой полосой полупрозрачных пикселей (около 1px). Прежняя
  // вырезка давала размытую неровную полосу: 5764 таких пикселя.
  assert.ok(edge > 600 && edge < 2000, `полупрозрачных краевых пикселей ${edge}`);
  // Светлыми остаются только места, где к краю выходят белые линии самого
  // рисунка (ДНК, кончики сосудов). До исправления было 60%.
  assert.ok(light / edge < 0.05, `светлых краевых пикселей ${light} из ${edge}`);
});

test('логотип: нижняя нить ДНК на месте — непрозрачная и белая', () => {
  const { width, pixels } = decodePng(fs.readFileSync(FILE));
  // Точки вдоль нити от верха щели до устья у контура сердца; в прежней
  // вырезке все они были прозрачными (в тёмной теме — тёмная щель).
  for (const [x, y] of [[146, 195], [147, 205], [140, 220], [130, 228], [122, 235], [117, 240]]) {
    const i = (y * width + x) * 4;
    assert.equal(pixels[i + 3], 255, `нить в (${x}; ${y}) непрозрачна`);
    assert.ok(pixels[i] + pixels[i + 1] + pixels[i + 2] > 720, `нить в (${x}; ${y}) белая`);
  }
});
