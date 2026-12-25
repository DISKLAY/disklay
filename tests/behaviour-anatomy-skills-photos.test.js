/* Фото «тыков» в навыках 1 коллоквиума: у снимка две версии (подписи закрыты /
   с подписями), «Показать на фото» открывает сначала закрытую, «Показать метку»
   обводит плашку нужной подписи; на экране настройки — галерея всех снимков. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
function load() {
  const window = {};
  for (const file of ['js/anatomy-skills-data.js', 'js/anatomy-skills-photos-data.js', 'js/anatomy-skills-photos-view.js'])
    new Function('window', fs.readFileSync(path.join(root, file), 'utf8'))(window);
  return window;
}

test('данные фото: оба файла снимка на месте, плашки в долях, ссылки навыков верны', () => {
  const { AnatomySkillsPhotos: data, AnatomySkillsData: skills } = load();
  assert.equal(data.photos.length, 12);
  for (const photo of data.photos) {
    for (const suffix of ['', '-l']) assert.ok(fs.existsSync(path.join(root, data.base + photo.f + suffix + '.webp')), photo.f + suffix);
    assert.ok(photo.labels.length > 0);
    for (const [name, x1, y1, x2, y2] of photo.labels) {
      assert.ok(name && typeof name === 'string');
      assert.ok(x1 >= 0 && y1 >= 0 && x2 <= 1 && y2 <= 1 && x1 < x2 && y1 < y2, photo.f + ' ' + name);
    }
  }
  const ids = new Set(skills.items.map(item => String(item.id)));
  for (const [id, refs] of Object.entries(data.skills)) {
    assert.ok(ids.has(id), 'навык ' + id);
    for (const [pi, li] of refs) assert.ok(data.photos[pi] && data.photos[pi].labels[li], id + ' → ' + pi + ':' + li);
  }
  assert.ok(Object.keys(data.skills).length >= 80);
});

test('снимки навыка: подписи закрыты, по метке — оригинал с подписями и рамка вокруг нужной', () => {
  const { MedzoSkillsPhotoView: view } = load();
  const list = view.items(168); // Foramen ovale — на обоих основаниях черепа
  assert.equal(list.length, 2, 'по одному элементу на снимок, без дубля с подписями');
  assert.match(list[0].src, /sk-base-ext\.webp$/);
  assert.match(list[0].markSrc, /sk-base-ext-l\.webp$/);
  assert.match(list[1].src, /sk-base-int\.webp$/);
  assert.match(list[0].caption, /подписи закрыты/);
  assert.match(list[0].markCaption, /Foramen ovale/);
  assert.doesNotMatch(list[0].caption, /Foramen ovale/, 'ответ не в подписи до метки');
  assert.equal(list[0].marks[0].poly.length, 4);
  assert.equal(view.items(123).length, 0, 'Patella — без фото');
  assert.equal(view.html(123), '');
  assert.equal(view.galleryItems().length, 12);
  assert.ok(view.galleryItems().every(item => /-l\.webp$/.test(item.markSrc)));
});

test('карточка 1 коллоквиума: «Показать на фото» открывает снимок без подписей', async () => {
  const storage = { 'anatomy-colloquium-selected': '1', 'anatomy-practical-skills-v1': JSON.stringify({ group: 'all', scope: 'all', limit: 10, sequence: 'ordered', favorites: {}, stats: {}, notes: {}, session: null, hints: {} }) };
  const app = await bootApp({ hash: '#/anatomy-skills', storage });
  try {
    await app.waitFor(() => app.$('[data-ps="start"]:not([disabled])'), { message: 'кнопка «Начать»' });
    assert.ok(app.$('[data-skills-photo-gallery]'), 'галерея на экране настройки');
    app.click('[data-skills-photo-gallery]');
    assert.ok(app.$('dialog.img-viewer'), 'галерея открыта');
    const img = () => app.$('.img-viewer__stage img').getAttribute('src');
    assert.match(img(), /^assets\/anatomy\/skills\/sk-base-ext\.webp$/);
    assert.equal(app.$('[data-iv="marks"]').hidden, false, 'кнопка подписей есть и без рамок');
    assert.equal(app.text('[data-iv="marks"]'), 'Показать подписи');
    app.click('[data-iv="marks"]');
    assert.match(img(), /sk-base-ext-l\.webp$/, 'открыты подписи');
    assert.equal(app.text('[data-iv="marks"]'), 'Скрыть подписи');
    app.click('[data-iv="marks"]');
    assert.match(img(), /sk-base-ext\.webp$/);
    app.click('[data-iv="close"]');

    const { window } = app;
    const card = window.MedzoSkillsPhotoView.html(168);
    assert.match(card, /Показать на фото/);
    const host = window.document.createElement('div');
    host.innerHTML = card;
    window.document.body.append(host);
    window.MedzoSkillsPhotoView.mount(host);
    host.querySelector('[data-skills-photo-open]').click();
    const dialog = app.$('dialog.img-viewer');
    assert.ok(dialog);
    assert.match(app.$('.img-viewer__stage img').getAttribute('src'), /sk-base-ext\.webp$/);
    assert.ok(!dialog.classList.contains('show-marks'));
    app.click('[data-iv="marks"]');
    assert.ok(dialog.classList.contains('show-marks'));
    assert.match(app.$('.img-viewer__stage img').getAttribute('src'), /sk-base-ext-l\.webp$/, 'вместе с меткой открыты все подписи');
    assert.ok(app.$('.img-viewer__stage .img-viewer__area'), 'рамка вокруг нужной подписи');
    assert.match(app.text('[data-iv-caption]'), /Foramen ovale/);
    app.click('[data-iv="next"]');
    assert.match(app.$('.img-viewer__stage img').getAttribute('src'), /sk-base-int\.webp$/, 'следующий снимок — снова без подписей');
    assert.ok(!dialog.classList.contains('show-marks'));
    app.click('[data-iv="close"]');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
