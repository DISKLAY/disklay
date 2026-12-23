#!/usr/bin/env node
/* Импорт снимков и координат меток для навыков миологии.

   node scripts/import_atlas.cjs /путь/к/папке-атласа   (data.js + media/)

   Берём только то, что нужно навыкам 2 коллоквиума: для каждой структуры атласа —
   изображения с координатами метки (data.js → A), плюс данные билетов (T) на будущее
   для раздела «Билеты». Видео (v*.mp4) и фото билетов (t*.webp) не копируются.
   Результат: js/myology-atlas-data.js и assets/anatomy/myology/atlas/*.webp. */
'use strict';
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, 'data.js'))) {
  console.error('Укажите путь к папке атласа (data.js и media/)');
  process.exit(1);
}
const root = path.resolve(__dirname, '..');
const { A, T } = new Function(fs.readFileSync(path.join(src, 'data.js'), 'utf8') + ';return {A,T}')();

global.window = {};
require(path.join(root, 'js/myology-data.js'));
const skills = window.MedzoMyologyData.skills;

// Сравнение латыни: регистр, точки, скобки и порядок «m./mm.» не важны.
const norm = s => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\bmm?\.\s*/g, '').replace(/[^a-z]+/g, ' ').trim();
const byLatin = new Map();
for (const skill of skills) {
  const key = norm(skill.latin);
  if (!byLatin.has(key)) byLatin.set(key, skill.id);
}

/* Структуры, у которых латынь в атласе и в нашем списке записана по-разному
   (или в списке навыков одна позиция на несколько мышц). Сверено вручную. */
const MANUAL = {
  ocu: [4, 5], col: [28], rhmin: [41], rhmaj: [41], lum: [196], cost: [66], dia: [65],
  ax: [197], bicl: [89], tria: [92], tric: [92], trm: [92], rad: [200], wrist: [205],
  sol: [153], pb: [150], plg: [149], tg: [151, 152]
};
// В нашем списке навыков 2 коллоквиума этих мышц нет.
const SKIP = new Set(['sho', 'sar']);

/* Дополнительные точки для меток с несколькими номерами (как в app.js атласа). */
const EXTRA = {
  'p3|3,2': [[198 / 480, 156 / 676]],
  'p5|12,11': [[313 / 496, 322 / 666]],
  'p18|6,5,7': [[100 / 391, 135 / 676], [128 / 391, 249 / 676]],
  'p24|8,7,9': [[396 / 844, 453 / 2048], [410 / 844, 675 / 2048]]
};
const round = n => Math.round(n * 100000) / 100000;
/* Подсказки атласа, переписанные под свои метки. */
const TEXT_FIX = {
  sm: 'Вверху — край нижней челюсти, снизу — оба брюшка двубрюшной мышцы: переднее № 3 и заднее № 2. Задний угол треугольника скрыт за шилоподъязычной мышцей № 1 — он обведён пунктиром и заштрихован.'
};
/* Метки атласа, заменённые своими (ключ структуры и билеты не меняются).
   car — сонный треугольник на p3: контур снят с образца пользователя, где треугольник
   обведён зелёным на фото той же модели (масштаб 0,592 и сдвиг найдены сравнением фрагментов). */
const PIC_FIX = {
  // sm — поднижнечелюстной треугольник на p3 по образцу пользователя (масштаб 0,592, сдвиг найден
  // сравнением фрагментов): видимая часть — обычная область, задний угол за шилоподъязычной
  // мышцей № 1 — pic[7], рисуется пунктиром со штриховкой. Граница частей — край мышцы № 1.
  sm: [['p3', 0.59878, 0.1966, 0.79232, '-', [], [[0.48678, 0.19426], [0.74605, 0.15015], [0.65742, 0.23461], [0.60716, 0.23086]], [[0.39287, 0.20505], [0.48678, 0.19426], [0.60716, 0.23086]]]],
  car: [['p3', 0.53264, 0.31657, 0.71517, '-', [], [[0.37699, 0.23742], [0.64419, 0.24869], [0.57673, 0.46359]]]]
};

const structures = {}, bySkill = {}, used = new Set(), unmatched = [];
for (const [key, item] of Object.entries(A)) {
  const pics = item.pics.map(([file, x, y, sw, tag]) => {
    const pic = [file, round(x), round(y), round(sw), String(tag)];
    const extra = EXTRA[file + '|' + tag];
    if (extra) pic.push(extra.map(([px, py]) => [round(px), round(py)]));
    used.add(file);
    return pic;
  });
  if (PIC_FIX[key]) pics.splice(0, pics.length, ...PIC_FIX[key].map(([file, x, y, sw, tag, extra, poly, hidden]) => {
    const pic = [file, round(x), round(y), round(sw), tag, extra, poly.map(([px, py]) => [round(px), round(py)])];
    if (hidden) pic.push(hidden.map(([px, py]) => [round(px), round(py)]));
    return pic;
  }));
  structures[key] = { l: item.l, r: item.r, t: TEXT_FIX[key] || item.t, g: item.g, pics };
  if (SKIP.has(key)) continue;
  const ids = MANUAL[key] || (byLatin.has(norm(item.l)) ? [byLatin.get(norm(item.l))] : null);
  if (!ids) { unmatched.push(key + ' ' + item.l); continue; }
  for (const id of ids) (bySkill[id] = bySkill[id] || []).push(key);
}
/* Свои рисунки (d*.webp лежат прямо в assets/anatomy/myology/atlas/, скрипт их
   не трогает): структура → навык, координаты меток в долях рисунка. */
const W1 = 887, H1 = 671; // d1.webp — подзатылочные мышцы, вид сзади, цифры 1–4 на рисунке
const LOCAL = {
  'sub-ocs': { skill: 37, l: 'M. obliquus capitis superior', r: 'Верхняя косая мышца головы', t: 'Самая латеральная пара: от поперечного отростка атланта вверх и медиально к затылочной кости над нижней выйной линией.', g: 1, pics: [['d1', 253 / W1, 202 / H1, 0.2, '1', [[644 / W1, 180 / H1]]]] },
  'sub-rcpmin': { skill: 36, l: 'M. rectus capitis posterior minor', r: 'Малая задняя прямая мышца головы', t: 'Самая медиальная пара: от заднего бугорка атланта вверх к медиальной части нижней выйной линии.', g: 1, pics: [['d1', 391 / W1, 214 / H1, 0.2, '2', [[499 / W1, 207 / H1]]]] },
  'sub-oci': { skill: 38, l: 'M. obliquus capitis inferior', r: 'Нижняя косая мышца головы', t: 'Нижняя пара: от остистого отростка осевого позвонка латерально и вверх к поперечному отростку атланта.', g: 1, pics: [['d1', 340 / W1, 374 / H1, 0.2, '3', [[543 / W1, 377 / H1]]]] },
  'sub-rcpmaj': { skill: 35, l: 'M. rectus capitis posterior major', r: 'Большая задняя прямая мышца головы', t: 'От остистого отростка осевого позвонка вверх и латерально к нижней выйной линии, латеральнее малой прямой.', g: 1, pics: [['d1', 375 / W1, 296 / H1, 0.2, '4', [[529 / W1, 292 / H1]]]] }
};
// d2.webp — задняя стенка передней брюшной стенки изнутри (425 × 528), метка у латеральной паховой ямки справа на рисунке.
LOCAL['fil'] = { skill: 194, l: 'Fossa inguinalis lateralis', r: 'Латеральная паховая ямка', t: 'Соответствует расположению глубокого (внутреннего) пахового кольца; лежит латеральнее латеральной пупочной складки.', g: 2, pics: [['d2', 314 / 425, 379 / 528, 0.15, '-'], ['d3', 144 / 458, 192 / 430, 0.15, '13']] };
// d3.webp — малый таз и передняя брюшная стенка изнутри сверху (458 × 430), № 13 — латеральная паховая ямка.
// d4.webp — поверхностное паховое кольцо снаружи (697 × 533); латеральная ножка — обведённая область
// (контур снят с образца пользователя с зелёной обводкой, сдвиг рисунков −14, −3 px).
LOCAL['crl'] = { skill: 189, l: 'Crus laterale anuli inguinalis superficialis', r: 'Латеральная ножка поверхностного пахового кольца', t: 'Нижне-латеральный край поверхностного пахового кольца: часть апоневроза наружной косой мышцы живота, прикрепляется к лобковому бугорку.', g: 2,
  pics: [['d4', 0.44542, 0.51907, 0.2, '-', [], [[0.36585, 0.43152], [0.40029, 0.43152], [0.41033, 0.43715], [0.4132, 0.47092], [0.42181, 0.48593], [0.44189, 0.50844], [0.46772, 0.51782], [0.50502, 0.54597], [0.5208, 0.54784], [0.54089, 0.55722], [0.54376, 0.56285], [0.52941, 0.60225], [0.52798, 0.61538], [0.52798, 0.63039], [0.52224, 0.64728], [0.49928, 0.606], [0.46628, 0.56285], [0.42611, 0.51782], [0.39885, 0.49156], [0.37446, 0.48218], [0.36011, 0.46341], [0.3429, 0.45216], [0.34003, 0.44841], [0.3429, 0.4409]]]] };
// d5.webp — подошва, поверхностный слой мышц (386 × 688). Борозды — линии по краям мышц
// (по разметке пользователя, уточнены по рисунку): у медиальной — край отводящей большой палец
// и медиальный край короткого сгибателя пальцев, у латеральной — латеральный край короткого
// сгибателя и край отводящей мизинец; сверху общий шов, где мышцы прилегают друг к другу.
LOCAL['spm'] = { skill: 221, l: 'Sulcus plantaris medialis', r: 'Медиальная подошвенная борозда', t: 'Границы: медиально — мышца, отводящая большой палец; латерально — короткий сгибатель пальцев.', g: 4,
  pics: [['d5', 0.32444, 0.42698, 0.2, '-', [], [[[0.3601, 0.30814], [0.35492, 0.34302], [0.34974, 0.37209], [0.34456, 0.38663], [0.34456, 0.40698], [0.34197, 0.42442], [0.34456, 0.45058], [0.34456, 0.47965], [0.34715, 0.50291]], [[0.34456, 0.38663], [0.33161, 0.40988], [0.31865, 0.42733], [0.3057, 0.44186], [0.28756, 0.4564], [0.27461, 0.47093], [0.26425, 0.48837], [0.25648, 0.50291]]]]] };
LOCAL['spl'] = { skill: 222, l: 'Sulcus plantaris lateralis', r: 'Латеральная подошвенная борозда', t: 'Границы: медиально — короткий сгибатель пальцев; латерально — мышца, отводящая мизинец.', g: 4,
  pics: [['d5', 0.57032, 0.39151, 0.2, '-', [], [[[0.5285, 0.29797], [0.53886, 0.32558], [0.54663, 0.34884], [0.55699, 0.37209], [0.55181, 0.40698], [0.54922, 0.43605], [0.5544, 0.46512], [0.56477, 0.48837]], [[0.54663, 0.34884], [0.56477, 0.35756], [0.59067, 0.37791], [0.6114, 0.39826], [0.63212, 0.42151], [0.64767, 0.43605]]]]] };
const localFiles = new Set();
for (const [key, item] of Object.entries(LOCAL)) {
  const pics = item.pics.map(([file, x, y, sw, tag, extra, poly]) => {
    localFiles.add(file);
    const pic = [file, round(x), round(y), round(sw), tag];
    if (extra || poly) pic.push((extra || []).map(([px, py]) => [round(px), round(py)]));
    const pt = ([px, py]) => [round(px), round(py)];
    if (poly) pic.push(Array.isArray(poly[0][0]) ? poly.map(line => line.map(pt)) : poly.map(pt));
    return pic;
  });
  structures[key] = { l: item.l, r: item.r, t: item.t, g: item.g, pics };
  (bySkill[item.skill] = bySkill[item.skill] || []).push(key);
}
if (unmatched.length) {
  console.error('Нет соответствия в навыках:\n  ' + unmatched.join('\n  '));
  process.exit(1);
}
for (const ticket of Object.values(T)) for (const key of ticket) {
  if (!structures[key]) { console.error('Билет ссылается на неизвестную структуру ' + key); process.exit(1); }
}

const out = path.join(root, 'assets/anatomy/myology/atlas');
fs.mkdirSync(out, { recursive: true });
for (const name of fs.readdirSync(out)) if (name.endsWith('.webp') && !name.startsWith('d')) fs.unlinkSync(path.join(out, name));
for (const file of localFiles) {
  if (!fs.existsSync(path.join(out, file + '.webp'))) { console.error('Нет своего рисунка ' + file + '.webp'); process.exit(1); }
}
let bytes = 0;
for (const file of [...used].sort()) {
  const from = path.join(src, 'media', file + '.webp');
  if (!fs.existsSync(from)) { console.error('Нет файла ' + from); process.exit(1); }
  fs.copyFileSync(from, path.join(out, file + '.webp'));
  bytes += fs.statSync(from).size;
}

const data = {
  base: 'assets/anatomy/myology/atlas/',
  regions: ['Голова', 'Шея', 'Туловище', 'Верхняя конечность', 'Нижняя конечность'],
  // Навык 2 коллоквиума (id из myology-data.js) → структуры атласа.
  skills: bySkill,
  // pics: [файл, x, y, доля ширины структуры, номер на планшете/рисунке | '~' примерно | '-', доп. точки?,
  //        область [[x, y], …] или линии [[[x, y], …], …]?, скрытая часть области [[x, y], …]?]
  // Файлы: p — планшеты, f — препараты, v — кадры видео, a — атлас Грея, d — свои рисунки.
  structures,
  // Билеты 2 коллоквиума: 10 структур атласа на билет — для будущего раздела «Билеты».
  tickets: T,
  // Пункты билетов «номер.позиция», прочитанные с фото предположительно.
  dubious: ['13.7', '15.7', '26.6', '26.8', '26.9', '28.6']
};
const banner = '/* Сгенерировано scripts/import_atlas.cjs — не править вручную. */\n';
fs.writeFileSync(path.join(root, 'js/myology-atlas-data.js'), banner + 'window.MedzoMyologyAtlas = ' + JSON.stringify(data) + ';\n');
console.log('структур: ' + Object.keys(structures).length + ', навыков с фото: ' + Object.keys(bySkill).length +
  ', изображений: ' + (used.size + localFiles.size) + ' (' + (bytes / 1048576).toFixed(1) + ' МБ), билетов: ' + Object.keys(T).length);
process.exit(0);
