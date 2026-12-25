/* Фото с меткой в карточке навыка миологии: одна кнопка «Показать на фото»
   открывает общий просмотрщик сайта; метка скрыта до «Показать метку» и лежит
   в долях картинки внутри сцены (не пересчитывается при движении). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
const atlasData = () => {
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/myology-atlas-data.js'), 'utf8'))(window);
  return window.MedzoMyologyAtlas;
};

test('данные атласа: все снимки на месте, навыки и билеты ссылаются на известные структуры', () => {
  const atlas = atlasData();
  const myo = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/myology-data.js'), 'utf8'))(myo);
  const skillIds = new Set(myo.MedzoMyologyData.skills.map((s) => String(s.id)));
  assert.ok(Object.keys(atlas.skills).length >= 100, 'фото есть больше чем у 100 навыков');
  for (const [id, keys] of Object.entries(atlas.skills)) {
    assert.ok(skillIds.has(id), 'навык ' + id + ' есть в миологии');
    for (const key of keys) assert.ok(atlas.structures[key], 'структура ' + key);
  }
  for (const structure of Object.values(atlas.structures)) {
    for (const [file, x, y] of structure.pics) {
      assert.ok(fs.existsSync(path.join(root, atlas.base, file + '.webp')), file + '.webp');
      assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, 'координаты в долях снимка');
    }
  }
  // Свой рисунок подзатылочных мышц: 1 — верхняя косая, 2 — малая задняя прямая,
  // 3 — нижняя косая, 4 — большая задняя прямая; метки на обеих сторонах.
  const sub = { 37: '1', 36: '2', 38: '3', 35: '4' };
  for (const [id, tag] of Object.entries(sub)) {
    const pics = atlas.skills[id].flatMap((key) => atlas.structures[key].pics).filter((pic) => pic[0] === 'd1');
    assert.equal(pics.length, 1, 'навык ' + id + ' на рисунке d1');
    assert.equal(pics[0][4], tag);
    assert.equal(pics[0][5].length, 1, 'вторая метка — на другой стороне');
  }
  // Латеральная паховая ямка — свой рисунок d2 и дополненная подсказка.
  const fil = atlas.skills['194'].flatMap((key) => atlas.structures[key].pics).find((pic) => pic[0] === 'd2');
  assert.ok(fil && Math.abs(fil[1] - 314 / 425) < 1e-4 && Math.abs(fil[2] - 379 / 528) < 1e-4, 'метка 194 на d2');
  const fil13 = atlas.skills['194'].flatMap((key) => atlas.structures[key].pics).find((pic) => pic[0] === 'd3');
  assert.ok(fil13 && fil13[4] === '13', 'второй рисунок 194: № 13');
  assert.match(myo.MedzoMyologyData.skills.find((s) => s.id === 194).hint, /глубокого \(внутреннего\) пахового кольца/);
  // Латеральная ножка поверхностного пахового кольца — обведённая область на d4.
  const crl = atlas.skills['189'].flatMap((key) => atlas.structures[key].pics).find((pic) => pic[0] === 'd4');
  assert.ok(crl && Array.isArray(crl[6]) && crl[6].length > 10, 'у 189 область вместо кружка');
  assert.ok(crl[6].every(([x, y]) => x > 0.3 && x < 0.6 && y > 0.35 && y < 0.7), 'контур в районе пахового кольца');
  // Подошвенные борозды — по две линии по краям мышц на d5, подсказки с границами.
  for (const [id, edge] of [['221', /медиально — мышца, отводящая большой палец/], ['222', /латерально — мышца, отводящая мизинец/]]) {
    const pic = atlas.skills[id].flatMap((key) => atlas.structures[key].pics).find((p) => p[0] === 'd5');
    assert.ok(pic && Array.isArray(pic[6]) && pic[6].length === 2, 'навык ' + id + ': два края мышц');
    assert.ok(pic[6].every((line) => line.length > 4 && line.every(([x, y]) => x > 0.2 && x < 0.7 && y > 0.25 && y < 0.55)));
    assert.match(myo.MedzoMyologyData.skills.find((s) => String(s.id) === id).hint, edge);
  }
  // Сонный треугольник: вместо примерной точки — обведённый треугольник на p3.
  const car = atlas.structures.car.pics[0];
  assert.equal(car[0], 'p3');
  assert.equal(car[4], '-', 'метка точная, не «примерно»');
  assert.equal(car[6].length, 3, 'три вершины');
  assert.deepEqual(atlas.skills['171'], ['car']);
  // Поднижнечелюстной треугольник: видимая часть + задний угол за шилоподъязычной мышцей.
  const sm = atlas.structures.sm.pics[0];
  assert.equal(sm[4], '-');
  assert.equal(sm[6].length, 4, 'видимая часть — четырёхугольник');
  assert.equal(sm[7].length, 3, 'скрытый угол — треугольник');
  assert.deepEqual(sm[7][1], sm[6][0], 'части стыкуются по краю мышцы № 1');
  assert.deepEqual(sm[7][2], sm[6][3]);
  assert.match(atlas.structures.sm.t, /шилоподъязычной мышцей № 1.*пунктиром/);
  // Лопаточно-трахеальный треугольник: своя обводка на снимке атласа p3.
  assert.deepEqual(atlas.skills['173'], ['omtr']);
  const omtr = atlas.structures.omtr.pics[0];
  assert.equal(omtr[0], 'p3');
  assert.ok(omtr[6].length > 8 && omtr[6].every(([x, y]) => x > 0.55 && x < 0.75 && y > 0.25 && y < 0.65));
  assert.match(atlas.structures.omtr.t, /срединная линия/);
  // Лопаточно-трапециевидный треугольник: обводка на p3, сзади от грудино-ключично-сосцевидной.
  assert.deepEqual(atlas.skills['174'], ['omtz']);
  const omtz = atlas.structures.omtz.pics[0];
  assert.equal(omtz[0], 'p3');
  assert.ok(omtz[6].length > 8 && omtz[6].every(([x, y]) => x > 0.15 && x < 0.5 && y > 0.2 && y < 0.65));
  // Лопаточно-ключичный треугольник (новое фото) и межлестничный промежуток (обводка вместо точки).
  assert.deepEqual(atlas.skills['175'], ['omcl']);
  assert.equal(atlas.structures.omcl.pics[0][6].length, 3);
  const isc = atlas.structures.isc.pics[0];
  assert.equal(isc[0], 'p5');
  assert.equal(isc[4], '-');
  assert.ok(isc[6].length > 8);
  // Ориентир у всех топографических образований — границы, а не название группы.
  const topo = myo.MedzoMyologyData.skills.filter((s) => s.group === 'topography');
  assert.equal(topo.length, 52);
  assert.deepEqual(topo.filter((s) => /Топографические образования/.test(s.hint)).map((s) => s.id), []);
  assert.match(topo.find((s) => s.id === 176).hint, /передней и средней лестничными/);
  // Ключично-грудной треугольник: обводка на p16 вместо примерной точки.
  const clav = atlas.structures.clav.pics[0];
  assert.deepEqual([clav[0], clav[4], clav[6].length], ['p16', '-', 3]);
  // Грудной треугольник — обводка на p16; подгрудной — новый рисунок d6 (III).
  const pet = atlas.structures.pet.pics[0];
  assert.deepEqual([pet[0], pet[4], pet[6].length], ['p16', '-', 3]);
  assert.deepEqual(atlas.skills['182'], ['subp']);
  const subp = atlas.structures.subp.pics[0];
  assert.deepEqual([subp[0], subp[4], subp[6].length], ['d6', 'III', 3]);
  assert.ok(fs.existsSync(path.join(root, atlas.base, 'd6.webp')));
  // Паховый канал: видимое отверстие + скрытая часть; кольцо и медиальная ножка — области.
  const ing = atlas.structures.ing.pics[0];
  assert.deepEqual([ing[0], ing[4], ing[7].length], ['p18', '-', 3]);
  assert.ok(ing[6].length > 8);
  assert.deepEqual([atlas.structures.ring.pics[0][0], atlas.structures.ring.pics[0][4]], ['p18', '12']);
  assert.ok(atlas.structures.ring.pics[0][6].length > 8);
  assert.deepEqual(atlas.skills['188'], ['crm']);
  assert.equal(atlas.structures.crm.pics[0][0], 'd4');
  assert.equal(Object.keys(atlas.tickets).length, 35);
  for (const ticket of Object.values(atlas.tickets)) for (const key of ticket) assert.ok(atlas.structures[key]);
});

async function openCard() {
  // По порядку: первый навык миологии (№ 1) есть в атласе.
  const storage = { 'medzo-myology-skills-v1': JSON.stringify({ group: 'all', scope: 'all', limit: 10, sequence: 'ordered', favorites: {}, stats: {}, notes: {}, session: null, questions: {} }) };
  const app = await bootApp({ hash: '#/anatomy-skills?colloquium=2&from=theory', storage });
  await app.waitFor(() => app.$('[data-ps="start"]:not([disabled])'), { message: 'кнопка «Начать»' });
  app.click('[data-ps="start"]');
  await app.waitFor(() => app.$('.ps-card [data-myo-atlas]'), { message: 'блок фото в карточке' });
  await app.settle();
  return app;
}

test('«Показать на фото» открывает общий просмотрщик, метка скрыта до «Показать метку»', async () => {
  const app = await openCard();
  try {
    const { window } = app;
    let rerender = 0;
    const original = window.AT.rerender;
    window.AT.rerender = (...args) => { rerender++; return original(...args); };
    assert.equal(app.$$('.myo-atlas button').length, 1, 'в карточке одна кнопка');
    assert.match(app.text('[data-atlas="open"]'), /Показать на фото/);

    app.click('[data-atlas="open"]');
    const dialog = app.$('dialog.img-viewer');
    assert.ok(dialog, 'открыт общий просмотрщик');
    assert.ok(app.$('.img-viewer__stage img').getAttribute('src').startsWith('assets/anatomy/myology/atlas/'));
    const button = app.$('[data-iv="marks"]');
    assert.equal(button.hidden, false, 'есть «Показать метку»');
    assert.equal(button.textContent, 'Показать метку');
    assert.ok(!dialog.classList.contains('show-marks'), 'метка скрыта');
    assert.match(app.text('[data-iv-caption]'), /найдите структуру/);
    const mark = app.$('.img-viewer__stage .img-viewer__marks .img-viewer__mark');
    assert.ok(mark, 'метка лежит внутри сцены');
    assert.match(mark.getAttribute('style'), /left:\s*[\d.]+%;\s*top:\s*[\d.]+%/, 'координаты в процентах');

    app.click('[data-iv="marks"]');
    assert.ok(dialog.classList.contains('show-marks'), 'метка открыта');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(button.textContent, 'Скрыть метку');
    assert.doesNotMatch(app.text('[data-iv-caption]'), /найдите структуру/, 'подпись с ответом');
    assert.equal(rerender, 0, 'страница не перерисована');

    app.click('[data-iv="close"]');
    assert.equal(app.$('dialog.img-viewer'), null);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('снимки навыка: метки в долях картинки и подписи; каждая картинка открывается со скрытой меткой', () => {
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/myology-atlas-data.js'), 'utf8'))(window);
  window.MedzoImageZoom = {};
  new Function('window', fs.readFileSync(path.join(root, 'js/myology-atlas-view.js'), 'utf8'))(window);
  const view = window.MedzoMyologyAtlasView;
  // Предлестничный промежуток: примерная метка на p3 и примерная область на p5.
  const preMarks = view.items('177').map((item) => item.marks[0]);
  assert.equal(preMarks.length, 2);
  assert.ok(preMarks[0].approx && !preMarks[0].poly, 'p3 — примерный кружок');
  assert.ok(preMarks[1].approx && preMarks[1].poly.length === 24, 'p5 — примерная область');
  assert.match(view.items('177')[1].markCaption, /Пунктир — примерная область/);
  // Белая линия и паховая связка: кружок у номера + линия вдоль структуры.
  for (const id of ['184', '185']) {
    const marks = view.items(id)[0].marks;
    assert.equal(marks.length, 2, id);
    assert.ok(Array.isArray(marks[0].lines) && marks[0].lines[0].length >= 2, id + ': линия');
    assert.ok(!marks[1].lines && !marks[1].poly && !marks[1].approx, id + ': кружок у номера');
  }
  assert.ok(view.items('221')[0].marks.length === 1, 'у борозд без номера кружка нет');
  const smId = Object.keys(window.MedzoMyologyAtlas.skills).find((id) => window.MedzoMyologyAtlas.skills[id].includes('sm'));
  const smMarks = view.items(smId).find((item) => item.src.endsWith('/p3.webp')).marks;
  assert.deepEqual(smMarks.map((m) => Boolean(m.hidden)), [true, false], 'скрытая часть рисуется под видимой');
  const multi = Object.keys(window.MedzoMyologyAtlas.skills).find((id) => view.picsFor(id).length > 1);
  const items = view.items(multi);
  assert.ok(items.length > 1);
  for (const item of items) {
    assert.ok(item.marks.length >= 1 && item.marks.every((m) => m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1));
    assert.ok(item.markCaption && item.caption);
  }
  const zoom = fs.readFileSync(path.join(root, 'js/image-zoom.js'), 'utf8');
  assert.match(zoom, /markButton\.hidden = !marks\.length && !item\.markSrc;[\s\S]{0,200}?setMarks\(false\);/, 'каждая картинка открывается со скрытой меткой');
});

test('область-метка: SVG в долях картинки внутри сцены, скрыта до «Показать метку»', async () => {
  const app = await bootApp({ hash: '#/theory' });
  try {
    const poly = [[0.2, 0.2], [0.6, 0.25], [0.5, 0.7]];
    app.window.MedzoImageZoom.open([{ src: 'assets/anatomy/myology/atlas/d4.webp', marks: [{ x: 0.43, y: 0.38, poly }], caption: 'найдите', markCaption: 'ответ' }], 0);
    const dialog = app.$('dialog.img-viewer');
    const svg = app.$('.img-viewer__stage .img-viewer__marks svg.img-viewer__area');
    assert.ok(svg, 'область внутри сцены');
    assert.equal(svg.getAttribute('viewBox'), '0 0 1 1');
    assert.equal(svg.getAttribute('preserveAspectRatio'), 'none');
    assert.equal(app.$('.img-viewer__area-line').getAttribute('points'), '0.2,0.2 0.6,0.25 0.5,0.7');
    assert.equal(app.$('.img-viewer__mark'), null, 'кружка нет');
    assert.equal(app.$('.img-viewer__area.is-hidden'), null);
    assert.equal(app.$('.img-viewer__area.is-approx'), null);
    assert.ok(!dialog.classList.contains('show-marks'));
    app.click('[data-iv="marks"]');
    assert.ok(dialog.classList.contains('show-marks'));
    assert.equal(app.text('[data-iv-caption]'), 'ответ');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('метка-линии: SVG-ломаные без заливки в долях картинки, скрыты до «Показать метку»', async () => {
  const app = await bootApp({ hash: '#/theory' });
  try {
    const lines = [[[0.3, 0.3], [0.35, 0.5]], [[0.3, 0.3], [0.25, 0.45], [0.2, 0.5]]];
    app.window.MedzoImageZoom.open([{ src: 'assets/anatomy/myology/atlas/d5.webp', marks: [{ x: 0.3, y: 0.4, lines }], caption: 'найдите', markCaption: 'ответ' }], 0);
    const svg = app.$('.img-viewer__stage .img-viewer__marks svg.img-viewer__area.is-lines');
    assert.ok(svg, 'линии внутри сцены');
    const drawn = [...svg.querySelectorAll('polyline.img-viewer__area-line')].map((l) => l.getAttribute('points'));
    assert.deepEqual(drawn, ['0.3,0.3 0.35,0.5', '0.3,0.3 0.25,0.45 0.2,0.5']);
    assert.equal(svg.querySelectorAll('polyline.img-viewer__area-halo').length, 2, 'тёмная подложка под каждой линией');
    assert.equal(svg.querySelector('polygon'), null);
    assert.ok(!app.$('dialog.img-viewer').classList.contains('show-marks'));
    app.click('[data-iv="marks"]');
    assert.ok(app.$('dialog.img-viewer').classList.contains('show-marks'));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('скрытая часть области: жёлтый пунктир со штриховкой под видимой частью', async () => {
  const app = await bootApp({ hash: '#/theory' });
  try {
    app.window.MedzoImageZoom.open([{ src: 'assets/anatomy/myology/atlas/p3.webp', marks: [
      { x: 0.5, y: 0.2, poly: [[0.39, 0.2], [0.49, 0.19], [0.6, 0.23]], hidden: true },
      { x: 0.5, y: 0.2, poly: [[0.49, 0.19], [0.75, 0.15], [0.66, 0.23], [0.6, 0.23]] }
    ], caption: 'найдите', markCaption: 'ответ' }], 0);
    const areas = [...app.window.document.querySelectorAll('.img-viewer__marks svg.img-viewer__area')];
    assert.deepEqual(areas.map((svg) => svg.classList.contains('is-hidden')), [true, false]);
    assert.ok(areas[0].querySelector('pattern#img-viewer-hatch'), 'штриховка');
    assert.equal(areas[1].querySelector('pattern'), null);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
