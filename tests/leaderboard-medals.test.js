/* Рейтинг: первые три места — золото, серебро и бронза. Список приходит
   отсортированным, поэтому медаль даёт номер строки (nth-child), без JS. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'styles.css'), 'utf8');
const sync = fs.readFileSync(path.join(__dirname, '..', 'js', 'study-sync.js'), 'utf8');

test('первые три строки рейтинга — золото, серебро, бронза; остальные без медали', () => {
  assert.match(css, /\.leaderboard__list li:nth-child\(1\) \{ --medal: #e3b224;/);
  assert.match(css, /\.leaderboard__list li:nth-child\(2\) \{ --medal: #a9b2be;/);
  assert.match(css, /\.leaderboard__list li:nth-child\(3\) \{ --medal: #c98247;/);
  assert.match(css, /\.leaderboard__list li:nth-child\(-n\+3\) \.leaderboard__place \{/);
  // Место — номер строки отсортированного списка.
  assert.match(sync, /number\.className='leaderboard__place';number\.textContent=String\(index\+1\);/);
});
