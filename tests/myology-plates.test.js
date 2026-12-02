/* Планшеты навыков: данные (plates/skills/pins) согласованы, представления
   используют их вместо фото-сверки, точка подсвечивает метку навыка. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/myology-plates.js'), 'utf8');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(source, ctx);
const P = ctx.window.MedzoMyologyPlates;

test('данные планшетов: plates, skills и pins согласованы между собой', () => {
  assert.ok(P && P.plates && P.skills && P.pins, 'три части данных на месте');
  for (const [id, m] of Object.entries(P.skills)) {
    assert.ok(P.plates[m.plate], 'навык ' + id + ' ссылается на существующий планшет');
    for (const n of m.pins) {
      assert.ok(P.plates[m.plate].labels[n], 'метка ' + n + ' навыка ' + id + ' есть в легенде планшета ' + m.plate);
    }
  }
  for (const [plate, pts] of Object.entries(P.pins)) {
    assert.ok(P.plates[plate], 'координаты только для существующих планшетов');
    for (const [num, c] of Object.entries(pts)) {
      assert.ok(P.plates[plate].labels[Number(num)], 'координата ' + num + ' планшета ' + plate + ' есть в легенде');
      assert.ok(c[0] > 0 && c[0] < 100 && c[1] > 0 && c[1] < 100, 'координаты в процентах');
    }
  }
});

test('файлы планшетов лежат в ассетах и не весят слишком много', () => {
  let total = 0;
  for (const plate of Object.values(P.plates)) {
    const file = path.join(root, 'assets/anatomy/myology/plates', plate.file);
    assert.ok(fs.existsSync(file), plate.file + ' существует');
    total += fs.statSync(file).size;
  }
  assert.ok(total < 5 * 1024 * 1024, 'все планшеты суммарно меньше 5 МБ');
  // Неиспользуемые страницы-легенды из PDF не попали в ассеты.
  const extra = fs.readdirSync(path.join(root, 'assets/anatomy/myology/plates'))
    .filter(f => !Object.values(P.plates).some(p => p.file === f));
  assert.deepEqual(extra, [], 'лишних файлов в plates нет');
});

test('представление показывает планшет с точкой вместо фото-сверки', () => {
  const myology = fs.readFileSync(path.join(root, 'js/views-myology.js'), 'utf8');
  assert.match(myology, /function plateView\(item\)/);
  assert.match(myology, /MedzoMyologyPlates/);
  assert.match(myology, /plate-dot/);
  // Планшет не открывается в лайтбоксе: точка важнее чистого зума.
  assert.match(myology, /data-zoom-skip/);
  // Навык без планшета получает прежний скан.
  assert.match(myology, /if \(plate\) return plate;/);
  assert.match(myology, /variant-' \+ r\.variant \+ '-pages\//);
});

test('подключение: скрипт планшетов загружается и кэшируется, стили точки есть', () => {
  const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css/anatomy-skills.css'), 'utf8');
  assert.match(app, /js\/myology-plates\.js\?v=/);
  assert.match(sw, /'\.\/js\/myology-plates\.js\?v=/);
  assert.match(css, /\.plate \{ position: relative/);
  assert.match(css, /\.plate-dot \{/);
  assert.match(css, /@keyframes plate-pulse/);
});

test('сколько навыков закрыто планшетами — фиксированный контракт', () => {
  const mapped = Object.keys(P.skills).length;
  assert.ok(mapped >= 140, 'сопоставлено больше 140 навыков, сейчас: ' + mapped);
  const withDots = Object.entries(P.skills)
    .filter(([, m]) => m.pins.every(n => P.pins[m.plate] && P.pins[m.plate][n])).length;
  assert.ok(withDots >= 60, 'навыков с точками больше 60, сейчас: ' + withDots);
});
