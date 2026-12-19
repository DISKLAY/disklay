/* Оформление «Шахматы»: «особое» (как сериалы и «Патриотическое») за 1500, последним в каталоге.
   Фото-фон и фото-шапка, клетчатые кромки как «шапки» у новогоднего, без анимации и filter. */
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

test('в каталоге: «Шахматы», 1500, особое, сразу после «Патриотического»', () => {
  assert.match(game, /patriotic: \{[^\n]*\n\s*chess: \{ title: 'Шахматы', description: '[^']+', price: 1500, color: '#6b4423', premium: true \},/);
  assert.equal(fs.existsSync(path.join(root, 'assets', 'season-chess.svg')), false, 'сезонный рисунок первой версии удалён');
  assert.doesNotMatch(css, /season-chess/);
});

test('фото: локальные лёгкие webp, используются в фоне, шапке и карточке магазина', () => {
  for (const name of ['chess-hero.webp', 'chess-background.webp']) {
    const file = fs.readFileSync(path.join(root, 'assets', name));
    assert.equal(file.subarray(0, 4).toString(), 'RIFF');
    assert.equal(file.subarray(8, 12).toString(), 'WEBP');
    assert.ok(file.length < 80 * 1024, name + ' весит меньше 80 КБ');
  }
  assert.match(css, /\[data-accent="chess"\] body::before \{[^}]*url\('\.\.\/assets\/chess-background\.webp'\)/);
  assert.match(css, /\[data-theme="dark"\]\[data-accent="chess"\] body::before \{[^}]*chess-background\.webp/);
  assert.match(css, /\[data-accent="chess"\] \.hero:not\(\.hero--credit\) \{[^}]*url\('\.\.\/assets\/chess-hero\.webp'\)/);
  assert.match(css, /\.appearance-preview--chess \{[^}]*chess-hero\.webp/);
});

test('клетчатые детали: полоса под шапкой, кромки карточек и полосы прогресса', () => {
  assert.match(css, /\[data-accent="chess"\] \{ --chess-edge: repeating-conic-gradient\(var\(--chess-dark\) 0 25%, var\(--chess-light\) 0 50%\)/);
  assert.match(css, /\[data-accent="chess"\] \.topbar::after \{[^}]*background: var\(--chess-edge\)/);
  assert.match(css, /\[data-accent="chess"\] :is\([^)]*\.card[^)]*\)::before \{[^}]*background: var\(--chess-edge\)/);
  assert.match(css, /\[data-accent="chess"\] :is\(\.progress[^{]*span \{ background: repeating-linear-gradient/);
  assert.match(css, /:not\(\[data-accent="newyear"\]\):not\(\[data-accent="chess"\]\) \.progress/, 'общая заливка прогресса не перебивает клетку');
});

test('цвета: текст и кнопки контрастны в светлой и тёмной теме; без анимации и filter', () => {
  const light = css.match(/\[data-accent="chess"\] \{ --primary: (#[0-9a-f]{6}); --primary-strong: (#[0-9a-f]{6}); --primary-soft: (#[0-9a-f]{6});/);
  const dark = css.match(/\[data-theme="dark"\]\[data-accent="chess"\] \{ --primary: (#[0-9a-f]{6});[^}]*--primary-soft: (#[0-9a-f]{6});[^}]*--surface: (#[0-9a-f]{6});[^}]*--surface-3: (#[0-9a-f]{6});[^}]*--text: (#[0-9a-f]{6}); --text-2: (#[0-9a-f]{6}); --muted: (#[0-9a-f]{6});/);
  assert.ok(light && dark);
  assert.ok(contrast(light[1], '#ffffff') >= 4.5);
  assert.ok(contrast(light[1], light[3]) >= 4.5);
  const [, primary, soft, surface, surface3, text, text2, muted] = dark;
  for (const fg of [primary, text, text2, muted]) assert.ok(contrast(fg, surface) >= 4.5 && contrast(fg, surface3) >= 4.5, fg);
  assert.ok(contrast(primary, soft) >= 4.5);
  const button = css.match(/\[data-accent="chess"\] \.btn--primary:not\(\.btn--credit\) \{ --btn-bg: linear-gradient\(135deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})\)/);
  assert.ok(contrast('#ffffff', button[1]) >= 4.5 && contrast('#ffffff', button[2]) >= 4.5);
  const heroButton = css.match(/\[data-accent="chess"\] \.hero:not\(\.hero--credit\) \.btn--primary \{ --btn-bg: linear-gradient\(135deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})\); --btn-fg: (#[0-9a-f]{6})/);
  assert.ok(contrast(heroButton[3], heroButton[1]) >= 4.5 && contrast(heroButton[3], heroButton[2]) >= 4.5);
  assert.ok(contrast('#f1e6d6', '#1d130b') >= 4.5, 'подписи в шапке читаются на тёмной стороне фото');
  const rules = css.match(/\[data-accent="chess"\][^{]*\{[^}]*\}/g).join('\n');
  assert.doesNotMatch(rules, /filter:|animation:|@keyframes/);
  assert.doesNotMatch(css, /\[data-accent="chess"\][^{]*body::after/, 'без падающих частиц');
});
