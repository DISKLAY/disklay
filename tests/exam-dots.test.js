/* Номера вопросов в экзамене: у текущего вопроса с сохранённым ответом номер не сливается с заливкой в тёмной теме. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'styles.css'), 'utf8');

test('тёмная тема: цвет «отвеченного» номера не перебивает цвет текущего', () => {
  assert.match(css, /\.dot\.is-current \{ background: var\(--primary\); border-color: var\(--primary\); color: var\(--on-primary\); \}/);
  assert.match(css, /\[data-theme="dark"\] \.dot\.is-filled:not\(\.is-current\) \{ color: var\(--primary\); \}/);
  assert.doesNotMatch(css, /\[data-theme="dark"\] \.dot\.is-filled \{/, 'без :not(.is-current) номер красится в цвет заливки');
});
