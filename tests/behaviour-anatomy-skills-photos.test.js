/* Фото «тыков» (js/anatomy-skills-photos-*.js): снимки лежат по базам
   (коллоквиумам), номера навыков у баз свои. У снимка две версии — подписи
   закрыты / с подписями; «Показать метку» открывает подписи на том же снимке и
   обводит нужную. Фото видны в карточке навыка и в пункте билета своей базы. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
const BANK_FILES = { 1: ['js/anatomy-skills-data.js', 'AnatomySkillsData', 'items'], 2: ['js/myology-data.js', 'MedzoMyologyData', 'skills'], 3: ['js/splanchnology-skills-data.js', 'SplanchnologySkillsData', 'items'], 4: ['js/cns-skills-data.js', 'CnsSkillsData', 'items'] };
function load(data) {
  const window = {};
  for (const file of ['js/anatomy-skills-data.js', 'js/anatomy-skills-photos-data.js'])
    new Function('window', fs.readFileSync(path.join(root, file), 'utf8'))(window);
  if (data) window.AnatomySkillsPhotos = data;
  new Function('window', fs.readFileSync(path.join(root, 'js/anatomy-skills-photos-view.js'), 'utf8'))(window);
  return window;
}

test('данные фото: базы известны, оба файла снимка на месте, плашки в долях, навыки есть в своей базе', () => {
  const { AnatomySkillsPhotos: data } = load();
  assert.equal(data.base, 'assets/anatomy/skills/');
  assert.equal(data.banks['1'].length, 12);
  const names = new Set();
  for (const [bank, photos] of Object.entries(data.banks)) {
    assert.ok(BANK_FILES[bank], 'база ' + bank);
    const [file, glob, field] = BANK_FILES[bank];
    const w = {};
    new Function('window', fs.readFileSync(path.join(root, file), 'utf8'))(w);
    const ids = new Set(w[glob][field].map(item => item.id));
    for (const photo of photos) {
      assert.ok(!names.has(photo.f), 'имя снимка уникально: ' + photo.f);
      names.add(photo.f);
      for (const suffix of ['', '-l']) assert.ok(fs.existsSync(path.join(root, data.base + photo.f + suffix + '.webp')), photo.f + suffix);
      assert.ok(photo.t && photo.labels.length > 0);
      for (const [name, x1, y1, x2, y2, skills] of photo.labels) {
        assert.ok(name && typeof name === 'string');
        assert.ok(x1 >= 0 && y1 >= 0 && x2 <= 1 && y2 <= 1 && x1 < x2 && y1 < y2, photo.f + ' ' + name);
        for (const id of skills || []) assert.ok(ids.has(id), photo.f + ' / ' + name + ': навык ' + id + ' есть в базе ' + bank);
      }
    }
  }
  for (const file of fs.readdirSync(path.join(root, 'assets/anatomy/skills')))
    assert.ok(names.has(file.replace(/(-l)?\.webp$/, '')), 'лишний файл ' + file);
});

test('снимки навыка: по одному на препарат, оригинал с подписями по метке, рамка вокруг нужной подписи', () => {
  const { MedzoSkillsPhotoView: view } = load();
  const list = view.items(168, '1'); // Foramen ovale — на обоих основаниях черепа
  assert.equal(list.length, 2, 'по одному элементу на снимок, без дубля с подписями');
  assert.match(list[0].src, /sk-base-ext\.webp$/);
  assert.match(list[0].markSrc, /sk-base-ext-l\.webp$/);
  assert.match(list[1].src, /sk-base-int\.webp$/);
  assert.match(list[0].caption, /подписи закрыты/);
  assert.match(list[0].markCaption, /Foramen ovale/);
  assert.doesNotMatch(list[0].caption, /Foramen ovale/, 'ответ не в подписи до метки');
  assert.equal(list[0].marks[0].poly.length, 4);
  assert.equal(view.items(123, '1').length, 0, 'Patella — без фото');
  assert.equal(view.html(123, '1'), '');
  assert.equal(view.galleryItems('1').length, 12);
  assert.ok(view.galleryItems('1').every(item => /-l\.webp$/.test(item.markSrc)));
  assert.equal(view.itemsForMany([168, 169], '1').length, 2, 'одинаковые снимки нескольких навыков не повторяются');
});

test('базы не смешиваются: фото базы 1 не видны у того же номера в базах 2 и 3', () => {
  const { MedzoSkillsPhotoView: view } = load();
  assert.ok(view.has(168, '1'));
  assert.equal(view.has(168, '2'), false);
  assert.equal(view.has(168, '3'), false);
  assert.equal(view.html(168, '2'), '');
  assert.equal(view.galleryHtml('2'), '', 'у базы без снимков нет галереи');
  // Снимок, добавленный в базу 2, виден только там.
  const fake = { base: 'assets/anatomy/skills/', banks: { 2: [{ f: 'x', t: 'Мышцы', labels: [['M. sartorius', 0.1, 0.1, 0.2, 0.15, [168]]] }] } };
  const other = load(fake).MedzoSkillsPhotoView;
  assert.ok(other.has(168, '2'));
  assert.equal(other.has(168, '1'), false);
  assert.match(other.html(168, '2'), /data-bank="2"/);
});

test('карточка 1 коллоквиума и галерея: снимок без подписей, по метке — с подписями', async () => {
  const storage = { 'anatomy-colloquium-selected': '1' };
  const app = await bootApp({ hash: '#/anatomy-skills', storage });
  try {
    await app.waitFor(() => app.$('[data-ps="start"]:not([disabled])'), { message: 'кнопка «Начать»' });
    assert.ok(app.$('[data-skills-photo-gallery][data-bank="1"]'), 'галерея на экране настройки');
    app.click('[data-skills-photo-gallery]');
    const img = () => app.$('.img-viewer__stage img').getAttribute('src');
    assert.match(img(), /^assets\/anatomy\/skills\/sk-base-ext\.webp$/);
    assert.equal(app.$('[data-iv="marks"]').hidden, false, 'кнопка подписей есть и без рамок');
    assert.equal(app.text('[data-iv="marks"]'), 'Показать подписи');
    app.click('[data-iv="marks"]');
    assert.match(img(), /sk-base-ext-l\.webp$/, 'открыты подписи');
    app.click('[data-iv="marks"]');
    assert.match(img(), /sk-base-ext\.webp$/);
    app.click('[data-iv="close"]');

    const { window } = app;
    const host = window.document.createElement('div');
    host.innerHTML = window.MedzoSkillsPhotoView.html(168, '1');
    window.document.body.append(host);
    window.MedzoSkillsPhotoView.mount(host);
    host.querySelector('[data-skills-photo-open]').click();
    const dialog = app.$('dialog.img-viewer');
    assert.match(img(), /sk-base-ext\.webp$/);
    assert.ok(!dialog.classList.contains('show-marks'));
    app.click('[data-iv="marks"]');
    assert.match(img(), /sk-base-ext-l\.webp$/, 'вместе с меткой открыты все подписи');
    assert.ok(app.$('.img-viewer__stage .img-viewer__area'), 'рамка вокруг нужной подписи');
    assert.match(app.text('[data-iv-caption]'), /Foramen ovale/);
    app.click('[data-iv="next"]');
    assert.match(img(), /sk-base-int\.webp$/, 'следующий снимок — снова без подписей');
    app.click('[data-iv="close"]');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('билет 1 коллоквиума: у пункта с фото навыка есть «Показать на фото», снимок открывается без подписей', async () => {
  const app = await bootApp({ hash: '#/anatomy-tickets?n=1' });
  try {
    await app.waitFor(() => app.$('.mt-ticket'), { message: 'билет' });
    const items = app.$$('.mt-item');
    // Билет 1, пункт 4 — Os cuboideum (навык № 144, снимок стопы); пункт 1 — без фото.
    assert.match(items[3].textContent, /Os cuboideum/);
    items[3].querySelector('[data-mt="toggle"]').click();
    const button = items[3].querySelector('[data-mt="photo"]');
    assert.ok(button, 'кнопка фото у пункта');
    assert.ok(button.querySelector('svg'), 'значок фото без модуля миологии');
    items[0].querySelector('[data-mt="toggle"]').click();
    assert.equal(items[0].querySelector('[data-mt="photo"]'), null, 'у пункта без фото кнопки нет');
    button.click();
    assert.match(app.$('.img-viewer__stage img').getAttribute('src'), /ty-foot\.webp$/);
    app.click('[data-iv="marks"]');
    assert.match(app.$('.img-viewer__stage img').getAttribute('src'), /ty-foot-l\.webp$/);
    assert.match(app.text('[data-iv-caption]'), /Os cuboideum/);
    app.click('[data-iv="close"]');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

const FAKE = { base: 'assets/anatomy/skills/', banks: {
  2: [{ f: 'my-test', t: 'Жевательные мышцы', labels: [['M. pterygoideus medialis', 0.1, 0.1, 0.3, 0.15, [17]]] }],
  3: [{ f: 'sp-test', t: 'Полость рта', labels: [['Vestibulum oris', 0.5, 0.5, 0.7, 0.55, [1]]] }],
} };

test('снимок базы 2 виден в навыках миологии и в билете 2 коллоквиума после снимков атласа', async () => {
  const app = await bootApp({ hash: '#/', storage: { 'anatomy-colloquium-selected': '2' } });
  try {
    // Подменяем данные до загрузки модуля фото: база 2 — навык № 17 (m. pterygoideus medialis, билет 1 пункт 1), база 3 — № 1.
    app.window.AnatomySkillsPhotos = FAKE;
    await app.go('#/myology-tickets?n=1');
    await app.waitFor(() => app.$('.mt-ticket'), { message: 'билет' });
    const first = app.$('.mt-item');
    first.querySelector('[data-mt="toggle"]').click();
    first.querySelector('[data-mt="photo"]').click();
    const img = () => app.$('.img-viewer__stage img').getAttribute('src');
    assert.doesNotMatch(img(), /my-test/, 'сначала снимок атласа');
    app.click('[data-iv="next"]');
    assert.match(img(), /my-test\.webp$/, 'затем фото «тыка» базы 2');
    app.click('[data-iv="marks"]');
    assert.match(img(), /my-test-l\.webp$/);
    assert.match(app.text('[data-iv-caption]'), /M\. pterygoideus medialis/);
    app.click('[data-iv="close"]');

    await app.go('#/anatomy-skills?colloquium=2');
    await app.waitFor(() => app.$('[data-skills-photo-gallery][data-bank="2"]'), { message: 'галерея базы 2' });
    assert.equal(app.$$('[data-skills-photo-gallery]').length, 1);

    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('снимок базы 3 виден в навыках 3 коллоквиума, а снимки базы 1 — нет', async () => {
  const app = await bootApp({ hash: '#/', storage: { 'anatomy-colloquium-selected': '3' } });
  try {
    app.window.AnatomySkillsPhotos = FAKE;
    await app.go('#/anatomy-skills');
    await app.waitFor(() => app.$('[data-skills-photo-gallery][data-bank="3"]'), { message: 'галерея базы 3' });
    assert.equal(app.$$('[data-skills-photo-gallery]').length, 1);
    app.click('[data-skills-photo-gallery]');
    assert.match(app.$('.img-viewer__stage img').getAttribute('src'), /sp-test\.webp$/);
    app.click('[data-iv="close"]');
    app.click('[data-ps="start"]');
    await app.waitFor(() => app.$('.ps-card'), { message: 'карточка' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('подпись навыка ЦНС №84 совпадает с латинским названием в списке', () => {
  const { AnatomySkillsPhotos: data } = load();
  const photo = data.banks['4'].find(p => p.f === 'cns-02');
  assert.ok(photo, 'снимок cns-02 существует');
  assert.ok(photo.labels.some(([name, x1, y1, x2, y2, skills]) =>
    name === 'Cisterna cerebellomedullaris posterior (cisterna magna)' && skills.includes(84)));
  assert.ok(!photo.labels.some(([name]) => name === 'Cisterna cerebellomedularis posterior (cisterna magna)'));
});

