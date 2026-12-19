/* Оформление «Шахматы»: обычное (не «особое») за 1500, после «Весны»;
   деревянная доска и фигуры, рисунок — маска, цвет задаёт тема. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
const game = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');

function lum(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('в каталоге: «Шахматы», 1500, не особое, сразу после «Весны»', () => {
  assert.match(game, /spring: \{[^\n]*\n\s*chess: \{ title: 'Шахматы', description: '[^']+', price: 1500, color: '#6b4423' \},/);
});

test('рисунок: фигуры и доска, без скриптов, анимации и внешних ссылок', () => {
  const svg = fs.readFileSync(path.join(root, 'assets', 'season-chess.svg'), 'utf8');
  for (const id of ['pawn', 'rook', 'knight', 'king', 'queen', 'board']) assert.match(svg, new RegExp('id="' + id + '"'));
  assert.doesNotMatch(svg, /<(?:script|animate|foreignObject)\b|https?:\/\/(?!www\.w3\.org)/i);
});

test('цвета: текст и кнопки контрастны в светлой и тёмной теме, фигуры — маска без filter', () => {
  const light = css.match(/\[data-accent="chess"\] \{ --primary: (#[0-9a-f]{6}); --primary-strong: (#[0-9a-f]{6}); --primary-soft: (#[0-9a-f]{6});/);
  const dark = css.match(/\[data-theme="dark"\]\[data-accent="chess"\] \{ --primary: (#[0-9a-f]{6});[^}]*--primary-soft: (#[0-9a-f]{6});/);
  assert.ok(light && dark);
  assert.ok(contrast(light[1], '#ffffff') >= 4.5);
  assert.ok(contrast(light[1], light[3]) >= 4.5);
  assert.ok(contrast(dark[1], '#111728') >= 4.5);
  assert.ok(contrast(dark[1], dark[2]) >= 4.5);
  const button = css.match(/\[data-accent="chess"\] \.btn--primary:not\(\.btn--credit\) \{ --btn-bg: linear-gradient\(135deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})\)/);
  assert.ok(contrast('#ffffff', button[1]) >= 4.5 && contrast('#ffffff', button[2]) >= 4.5);
  assert.match(css, /\[data-accent="chess"\] body::before \{ background: var\(--chess-ink\); -webkit-mask: var\(--season-art\)/);
  assert.doesNotMatch(css, /data-accent="chess"[^{]*\{[^}]*filter:/);
  assert.doesNotMatch(css, /\[data-accent="chess"\][^{]*body::after/, 'без падающих частиц и анимации');
});
