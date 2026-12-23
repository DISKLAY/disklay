/* Фото с меткой в карточке навыка миологии: «Показать на
   фото» сразу даёт ответ, «Найти самому» прячет метку до «Показать метку» или
   до самооценки. Блок перерисовывает только себя. */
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

test('«Найти самому»: метка скрыта до самооценки, страница не перерисовывается', async () => {
  const app = await openCard();
  try {
    const { window } = app;
    let rerender = 0;
    const original = window.AT.rerender;
    window.AT.rerender = (...args) => { rerender++; return original(...args); };
    const card = app.$('.ps-card');
    assert.ok(app.$('[data-atlas="show"]') && app.$('[data-atlas="find"]'), 'две кнопки на выбор');
    assert.equal(app.$('[data-atlas-scene]'), null, 'снимок не грузится, пока не попросили');

    app.click('[data-atlas="find"]');
    assert.ok(app.$('[data-atlas-scene] img').getAttribute('src').startsWith('assets/anatomy/myology/atlas/'));
    assert.ok(app.$('[data-atlas="reveal"]'), 'есть «Показать метку»');
    assert.equal(app.$('.myo-atlas__name'), null, 'ответ скрыт');
    assert.match(app.$('[data-atlas-scene] img').getAttribute('alt'), /найдите/);

    app.click('[data-ps="mark"][data-value="known"]');
    assert.ok(app.$('.myo-atlas__name'), 'после самооценки метка и название открыты');
    assert.equal(app.$('[data-atlas="reveal"]'), null);
    assert.equal(rerender, 0, 'без перерисовки страницы');
    assert.equal(app.$('.ps-card'), card, 'карточка та же');

    // Режим сохраняется: на следующей карточке с фото снова «найти самому».
    app.click('[data-ps="next"]');
    await app.settle();
    if (app.$('[data-myo-atlas]')) {
      assert.ok(app.$('[data-atlas="reveal"]'), 'на новой карточке метка снова скрыта');
      app.click('[data-atlas="reveal"]');
      assert.ok(app.$('.myo-atlas__name'));
    }
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Показать на фото»: ответ сразу, переключение снимков и закрытие блока', async () => {
  const app = await openCard();
  try {
    app.click('[data-atlas="show"]');
    assert.ok(app.$('.myo-atlas__name'), 'название и подсказка видны сразу');
    assert.equal(app.$('[data-atlas="reveal"]'), null);
    const tabs = app.$$('[data-atlas="pic"]');
    if (tabs.length > 1) {
      app.click('[data-atlas="pic"][data-index="1"]');
      assert.equal(app.$('[data-atlas="pic"][data-index="1"]').getAttribute('aria-pressed'), 'true');
    }
    app.click('[data-atlas-zoom="plus"]');
    app.click('[data-atlas="close"]');
    assert.equal(app.$('[data-atlas-scene]'), null);
    assert.ok(app.$('[data-atlas="show"]'));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
