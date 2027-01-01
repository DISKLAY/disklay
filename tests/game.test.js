const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function app(storage = {}, selected = '1') {
  storage['anatomy-colloquium-selected'] = selected;
  const ctx = vm.createContext({ window: {}, console, setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem: key => storage[key] || null, setItem: (key, value) => { storage[key] = value; } } });
  for (const f of ['js/data/questions.js','js/data/answers.js','js/data/exam.js','js/data/colloquium-2.js','js/data/colloquium-3.js','js/data/colloquium-4.js', 'js/data/colloquium-5.js', 'js/data/colloquium-6.js', 'js/data/colloquium-7.js','js/data/credit-1.js','js/data/credit-2.js','js/data/dental-2.js','js/data/dental-3.js','js/modules.js','js/core.js','js/game.js','js/ui.js','js/views-study.js','js/views-pages.js','js/views-rewards.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
  }
  return ctx.window.AT;
}
function attempt(AT, q) {
  const session = AT.startSession({ mode: 'train', ids: [q.id] });
  const selected = AT.keyApi.forQuestion(q).answers;
  const entry = session.results[q.id] = { selected, correct: true, revealed: true, self: false };
  const mastered = AT.progressOf(q.id).streak >= 2;
  AT.recordAttempt(q, true, selected);
  AT.game.awardTraining(session, q, entry, mastered);
  return {session, entry};
}

test('старый прогресс признаётся достижениями, но не выдаёт ретроочки', () => {
  const storage = { 'anatomy-colloquium-v1': JSON.stringify({ progress: { q1: {attempts: 2, correct: 2, streak: 2} }, sessions: [{ id: 'old', mode: 'train' }] }) };
  const AT = app(storage);
  assert.equal(AT.game.ensure().coins, 0);
  assert.equal(AT.game.totalRating(), 0);
  assert.equal(AT.game.achievements().find(a => a.id === 'explore-1').unlocked, true);
  assert.equal(AT.game.achievements().find(a => a.id === 'sessions-1').unlocked, true);
  assert.equal(AT.game.ensure().verified, 0);
});

test('награды за проверенные ответы однократны и ниже за освоенный вопрос', () => {
  const AT = app(), q = AT.dataset.questions[0];
  const {session, entry} = attempt(AT, q);
  assert.equal(AT.game.ensure().coins, 10);
  AT.game.awardTraining(session, q, entry, false);
  assert.equal(AT.game.ensure().coins, 10);
  attempt(AT, q);
  attempt(AT, q);
  assert.equal(AT.game.ensure().coins, 22);
  assert.equal(AT.game.ensure().rating, 11);
  assert.equal(AT.game.ensure().verified, 3);
});

test('самооценка без ключа не начисляет награду', () => {
  const AT = app({}, 'stom-2'), q = AT.dataset.questions[0];
  const session = AT.startSession({mode:'train', ids:[q.id]});
  const entry = {selected:[1], correct:true, self:true, revealed:true};
  AT.recordAttempt(q, true, [1]);
  AT.game.awardTraining(session, q, entry, false);
  assert.equal(AT.game.ensure().coins, 0);
  assert.equal(AT.game.ensure().rating, 0);
  assert.equal(AT.game.achievements().find(a => a.id === 'explore-1').unlocked, true);
});

test('экзамен даёт больше очков, ошибки штрафуются и расчёт не повторяется', () => {
  const AT = app();
  const [q1,q2] = AT.dataset.questions;
  const session = AT.startSession({mode:'exam', ids:[q1.id,q2.id]});
  session.results[q1.id] = { selected: AT.keyApi.forQuestion(q1).answers, revealed: false };
  session.results[q2.id] = { selected: [], revealed: false };
  AT.gradeSession(session);
  assert.equal(AT.game.ensure().coins, 20);
  assert.equal(AT.game.ensure().rating, 12);
  assert.equal(session.game.coinsEarned, 25);
  assert.equal(session.game.coinsPenalty, 5);
  AT.gradeSession(session);
  assert.equal(AT.game.ensure().coins, 20);
  const record = AT.finishSession();
  assert.equal(record.assisted, false);
});

test('штрафы не опускают баланс и рейтинг ниже нуля, недоступные экзамены не продаются', () => {
  let AT = app(), q = AT.dataset.questions[0];
  const session = AT.startSession({mode:'exam', ids:[q.id]});
  AT.gradeSession(session);
  assert.equal(AT.game.ensure().coins, 0);
  assert.equal(AT.game.ensure().rating, 0);
  AT = app({}, 'credit-1'); AT.game.ensure().coins = 500;
  assert.equal(AT.game.walletBalance(), 500);
  assert.match(AT.views.examSetup().html, /Скоро добавится/);
});

test('штрафы вычитаются из существующих очков и сохраняют отрицательное изменение', () => {
  const AT = app(), q = AT.dataset.questions[0];
  AT.game.ensure().coins = 10; AT.game.ensure().rating = 8;
  const session = AT.startSession({mode:'exam', ids:[q.id]});
  AT.gradeSession(session); AT.finishSession();
  assert.equal(AT.game.ensure().coins, 5);
  assert.equal(AT.game.ensure().rating, 5);
  assert.equal(AT.game.sessionGame(session).coinsChange, -5);
  assert.match(AT.views.summary().html, /Валюта: -5/);
});

test('достижения рейтинга используют общую сумму из разных баз', () => {
  const storage = {};
  let AT = app(storage, '1'); AT.game.ensure().rating = 350; AT.save(true);
  AT = app(storage, '2'); AT.game.ensure().rating = 150; AT.game.syncAchievements(); AT.save(true);
  assert.equal(AT.game.totalRating(), 500);
  assert.equal(AT.game.achievements().find(a => a.id === 'rating-500').unlocked, true);
  assert.equal(AT.game.achievements().find(a => a.id === 'rating-2000').unlocked, false);
  AT = app(storage, '1');
  assert.equal(AT.game.achievements().find(a => a.id === 'rating-500').unlocked, true);
});

test('абсолютное освоение требует всю любую базу', () => {
  const AT = app({}, 'stom-2');
  const qs = AT.dataset.questions;
  for (const q of qs.slice(0, -1)) AT.getState().progress[q.id] = { attempts: 2, correct: 2, streak: 2 };
  let badge = AT.game.achievements().find(a => a.id === 'absolute-mastery');
  assert.equal(badge.goal, 1); assert.equal(badge.current, 0); assert.equal(badge.unlocked, false);
  AT.getState().progress[qs.at(-1).id] = { attempts: 2, correct: 2, streak: 2 };
  badge = AT.game.achievements().find(a => a.id === 'absolute-mastery');
  assert.equal(badge.unlocked, true);
});

test('абсолютный экзамен требует 20 из 20 без усилений', () => {
  for (const assisted of [false, true]) {
    const AT = app(), qs = AT.dataset.questions.slice(0, 20);
    const session = AT.startSession({mode:'exam', ids: qs.map(q => q.id)});
    qs.forEach(q => { session.results[q.id] = { selected: AT.keyApi.forQuestion(q).answers }; });
    if (assisted) session.game = { hintsUsed: 1 };
    AT.gradeSession(session); AT.finishSession();
    assert.equal(AT.game.achievements().find(a => a.id === 'absolute-exam').unlocked, !assisted);
  }
  assert.equal(app({}, 'credit-1').game.achievements().some(a => a.id === 'absolute-exam'), true);
});

test('достижения суммируются по всем базам и одинаково видны в каждой', () => {
  const storage = {}; let AT = app(storage, '1');
  for (const q of AT.dataset.questions.slice(0, 5)) AT.getState().progress[q.id] = {attempts:1, streak:1};
  AT.save(true);
  AT = app(storage, '2');
  for (const q of AT.dataset.questions.slice(0, 5)) AT.getState().progress[q.id] = {attempts:1, streak:1};
  AT.save(true);
  let badge = AT.game.achievements().find(a => a.id === 'explore-10');
  assert.equal(badge.current, 10); assert.equal(badge.unlocked, true);
  AT = app(storage, 'stom-3');
  badge = AT.game.achievements().find(a => a.id === 'explore-10');
  assert.equal(badge.current, 10); assert.equal(badge.unlocked, true);
});

test('старые достижения разных баз объединяются и остаются после сброса базы', () => {
  const storage = {
    'anatomy-colloquium-v1': JSON.stringify({game:{achievements:{'explore-50':123}}}),
    'anatomy-colloquium-v1-2': JSON.stringify({game:{achievements:{'master-50':456}}}),
  };
  let AT = app(storage, '1');
  assert.equal(AT.game.achievements().find(a => a.id === 'explore-50').unlocked, true);
  assert.equal(AT.game.achievements().find(a => a.id === 'master-50').unlocked, true);
  AT.resetProgress();
  AT = app(storage, '2'); AT.resetProgress();
  AT = app(storage, 'credit-2');
  assert.equal(AT.game.achievements().find(a => a.id === 'explore-50').unlocked, true);
  assert.equal(AT.game.achievements().find(a => a.id === 'master-50').unlocked, true);
  assert.equal(AT.game.profile().achievements['master-50'], 456);
});

test('качок учитывает миологию и мышечные разделы зачёта, но не другие темы', () => {
  const storage = {}; let AT = app(storage, '2');
  for (const q of AT.dataset.questions) AT.getState().progress[q.id] = {attempts:2, streak:2};
  AT.save(true);
  AT = app(storage, 'credit-1');
  const muscles = AT.dataset.questions.filter(q => ['trunk-muscles', 'head-neck', 'upper-muscles', 'lower-muscles'].includes(q.topic));
  const other = AT.dataset.questions.find(q => q.topic === 'skull');
  AT.getState().progress[other.id] = {attempts:2, streak:2};
  for (const q of muscles.slice(0, 11)) AT.getState().progress[q.id] = {attempts:2, streak:2};
  let badge = AT.game.achievements().find(a => a.id === 'muscles-200');
  assert.equal(badge.title, 'Качок'); assert.equal(badge.current, 199); assert.equal(badge.unlocked, false);
  AT.getState().progress[muscles[11].id] = {attempts:2, streak:2}; AT.save(true);
  badge = AT.game.achievements().find(a => a.id === 'muscles-200');
  assert.equal(badge.current, 200); assert.equal(badge.unlocked, true);
  AT = app(storage, '3');
  assert.equal(AT.game.achievements().find(a => a.id === 'muscles-200').unlocked, true);
});

test('направления считают только освоенные вопросы соответствующих тем', () => {
  const AT = app({}, 'credit-2');
  const organ = AT.dataset.questions.find(q => q.topic === 'digestive');
  const nerve = AT.dataset.questions.find(q => q.topic === 'brainstem');
  const unmastered = AT.dataset.questions.find(q => q.topic === 'pathways');
  AT.getState().progress[organ.id] = {attempts:2, streak:2};
  AT.getState().progress[nerve.id] = {attempts:2, streak:2};
  AT.getState().progress[unmastered.id] = {attempts:1};
  const badges = AT.game.achievements();
  assert.equal(badges.find(a => a.id === 'organs-200').current, 1);
  assert.equal(badges.find(a => a.id === 'nervous-200').current, 1);
  assert.equal(badges.find(a => a.id === 'muscles-200').current, 0);
});

test('оформление покупается из общего кошелька, доступно везде и переживает сброс', () => {
  const storage = {}; let AT = app(storage, '1'), game = AT.game;
  game.ensure().coins = 500;
  assert.equal(game.buyAppearance('ruby', {'1': 500}).ok, false);
  assert.equal(game.buyAppearance('ocean', {'1': 500}).ok, true);
  assert.equal(game.walletBalance(), 0);
  assert.equal(game.profile().appearance, 'ocean');
  assert.equal(game.buyAppearance('ocean', {'1': 500}).ok, false);
  assert.equal(game.selectAppearance('__proto__').ok, false);
  assert.equal(game.selectAppearance('amber').ok, false);
  AT = app(storage, '2'); game = AT.game;
  assert.equal(game.ensure().coins, 0);
  assert.equal(game.profile().appearances.ocean, true);
  assert.equal(game.profile().appearance, 'ocean');
  assert.equal(game.selectAppearance('default').ok, true);
  assert.equal(game.selectAppearance('ocean').ok, true);
  AT.resetProgress();
  AT = app(storage, '1'); AT.resetProgress();
  AT = app(storage, 'stom-2');
  assert.equal(AT.game.profile().appearance, 'ocean');
  assert.equal(AT.game.profile().appearances.ocean, true);
});

test('ошибка сохранения общего профиля возвращает стоимость покупки', () => {
  const data = {};
  const storage = new Proxy(data, {set(target, key, value) {
    if (key === 'anatomy-colloquium-rewards-shared-v1') throw new Error('storage full');
    target[key] = value; return true;
  }});
  let AT = app(storage); AT.game.ensure().coins = 600; AT.save(true);
  assert.equal(AT.game.buyAppearance('ocean', {'1': 500}).ok, false);
  assert.equal(AT.game.ensure().coins, 600);
  assert.equal(AT.game.profile().appearances.ocean, undefined);
  AT = app(storage);
  assert.equal(AT.game.ensure().coins, 600);
});

test('все тематические достижения достижимы и остаются общими', () => {
  const storage = {};
  for (const id of ['1','2','3','4','credit-1','credit-2','stom-2','stom-3']) {
    const AT = app(storage, id);
    for (const q of AT.dataset.questions) AT.getState().progress[q.id] = {attempts:2, streak:2};
    AT.save(true);
  }
  const AT = app(storage, '1');
  for (const id of ['muscles-200','bones-150','joints-100','organs-200','nervous-200','absolute-mastery']) {
    assert.equal(AT.game.achievements().find(a => a.id === id).unlocked, true, id);
  }
  const other = app(storage, 'stom-3');
  for (const id of ['muscles-200','bones-150','joints-100','organs-200','nervous-200','absolute-mastery']) {
    assert.equal(other.game.achievements().find(a => a.id === id).unlocked, true, id);
  }
});

test('ошибка сохранения кошелька не выдаёт оформление и не списывает валюту', () => {
  const data = {}; let block = false;
  const storage = new Proxy(data, {set(target, key, value) {
    if (block && key === 'anatomy-colloquium-v1') throw new Error('storage full');
    target[key] = value; return true;
  }});
  const AT = app(storage); AT.game.ensure().coins = 500; AT.save(true);
  block = true;
  assert.equal(AT.game.buyAppearance('ocean', {'1': 500}).ok, false);
  assert.equal(AT.game.ensure().coins, 500);
  assert.equal(AT.game.profile().appearances.ocean, undefined);
  block = false;
  assert.equal(app(storage).game.ensure().coins, 500);
});

test('результат идеального экзамена виден в базе без экзамена', () => {
  const storage = {}; let AT = app(storage), qs = AT.dataset.questions.slice(0,20);
  const session = AT.startSession({mode:'exam', ids:qs.map(q => q.id)});
  qs.forEach(q => { session.results[q.id] = {selected:AT.keyApi.forQuestion(q).answers}; });
  AT.gradeSession(session); AT.finishSession();
  AT = app(storage, 'credit-1');
  assert.equal(AT.game.achievements().find(a => a.id === 'absolute-exam').unlocked, true);
});

test('покупка восстанавливается по квитанции при прерывании между сохранениями', () => {
  const storage = {
    'anatomy-colloquium-v1': JSON.stringify({game:{coins:0, appearanceReceipts:{ocean:true}}}),
  };
  let AT = app(storage, '2');
  assert.equal(AT.game.profile().appearances.ocean, true);
  assert.equal(AT.game.selectAppearance('ocean').ok, true);
  AT = app(storage, '1'); AT.resetProgress();
  AT = app(storage, '3');
  assert.equal(AT.game.profile().appearances.ocean, true);
  assert.equal(AT.game.profile().appearance, 'ocean');
});

test('верные ответы и завершённые прохождения суммируются между базами', () => {
  const storage = {
    'anatomy-colloquium-v1': JSON.stringify({game:{verified:20}, sessions:Array.from({length:5}, () => ({}))}),
    'anatomy-colloquium-v1-2': JSON.stringify({game:{verified:5}, sessions:Array.from({length:5}, () => ({}))}),
  };
  const AT = app(storage, 'stom-2');
  assert.equal(AT.game.achievements().find(a => a.id === 'verified-25').unlocked, true);
  assert.equal(AT.game.achievements().find(a => a.id === 'sessions-10').unlocked, true);
  assert.equal(AT.game.totalRating(), 0);
});

test('сезонные оформления покупаются, сохраняются и доступны во всех базах', () => {
  for (const id of ['autumn', 'winter', 'newyear', 'spring']) {
    const storage = {};
    let AT = app(storage, '1');
    assert.equal(AT.game.appearances[id].price, 1500);
    AT.game.ensure().coins = 1500;
    assert.equal(AT.game.buyAppearance(id, {'1': 1500}).ok, true);
    assert.equal(AT.game.walletBalance(), 0);
    assert.equal(AT.game.profile().appearance, id);
    AT = app(storage, 'stom-2');
    assert.equal(AT.game.profile().appearances[id], true);
    assert.equal(AT.game.profile().appearance, id);
    assert.equal(AT.game.selectAppearance('default').ok, true);
    assert.equal(AT.game.selectAppearance(id).ok, true);
    assert.match(AT.views.rewards().html, new RegExp('appearance-preview--' + id));
  }
});

test('сезонные рисунки локальны, статичны и доступны в обеих темах', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  for (const id of ['autumn', 'winter', 'newyear', 'spring']) {
    const image = fs.readFileSync(path.join(__dirname, '..', 'assets', 'season-' + id + '.svg'), 'utf8');
    assert.match(image, /<svg\b/);
    assert.match(image, /<use\b/);
    assert.doesNotMatch(image, /<(?:script|animate|foreignObject)\b|https?:\/\/(?!www\.w3\.org)/i);
    assert.match(css, new RegExp('data-theme="dark"\\]\\[data-accent="' + id + '"'));
    assert.match(css, new RegExp('appearance-preview--' + id));
  }
});

test('новогоднее оформление: в каталоге среди сезонных, выбирается и сохраняется, остальные не изменились', () => {
  const storage = {}; let AT = app(storage, '1');
  const ids = Object.keys(AT.game.appearances);
  assert.deepEqual(ids, ['default', 'ocean', 'ruby', 'amber', 'autumn', 'winter', 'newyear', 'spring', 'anime', 'rickmorty', 'breakingbad', 'patriotic', 'chess'], 'встало после «Зимы», порядок прочих прежний');
  const style = AT.game.appearances.newyear;
  assert.equal(style.title, 'Новый год');
  assert.match(style.description, /Ёлка/);
  assert.equal(style.price, 1500);
  assert.notEqual(style.premium, true, 'сезонное, не «особое»');
  assert.deepEqual({ ...AT.game.appearances.winter }, { title: 'Зима', description: 'Морозные оттенки и снежинки.', price: 1500, color: '#316f9e' });
  let html = AT.views.rewards().html;
  assert.match(html, /appearance-preview--newyear/);
  assert.match(html, /Новый год/);
  assert.equal(AT.game.selectAppearance('newyear').ok, false, 'до покупки не выбирается');
  AT.game.ensure().coins = 1500;
  assert.equal(AT.game.buyAppearance('newyear', {'1': 1500}).ok, true);
  assert.equal(AT.game.profile().appearance, 'newyear');
  assert.equal(JSON.parse(storage['anatomy-colloquium-rewards-shared-v1']).appearance, 'newyear', 'выбор в общем ключе наград');
  AT = app(storage, 'credit-2');
  assert.equal(AT.game.profile().appearance, 'newyear', 'сохраняется после перезапуска и в другой базе');
  assert.equal(AT.game.selectAppearance('default').ok, true);
  assert.equal(AT.game.selectAppearance('newyear').ok, true);
  assert.equal(AT.game.profile().appearance, 'newyear');
});

test('новогодний фоновый рисунок — ёлка, шары, гирлянда и подарки, без снежинок', () => {
  const image = fs.readFileSync(path.join(__dirname, '..', 'assets', 'season-newyear.svg'), 'utf8');
  for (const part of ['bulb', 'ball', 'tree', 'gift']) assert.match(image, new RegExp('id="' + part + '"'));
  assert.doesNotMatch(image, /snow/i);
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  assert.match(css, /\[data-accent="newyear"\] \{[^}]*season-newyear\.svg/);
});

test('новогоднее оформление рубиново-красное, без оранжевого подтона, текст контрастный', () => {
  const root = path.join(__dirname, '..');
  const css = fs.readFileSync(path.join(root, 'css/styles.css'), 'utf8');
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const hue = hex => { const [r, g, b] = rgb(hex), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  const lum = hex => { const [r, g, b] = rgb(hex).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const light = css.match(/\[data-accent="newyear"\] \{ --primary: (#[0-9a-f]{6}); --primary-strong: (#[0-9a-f]{6}); --primary-soft: (#[0-9a-f]{6});/);
  const dark = css.match(/\[data-theme="dark"\]\[data-accent="newyear"\] \{ --primary: (#[0-9a-f]{6});[^}]*--primary-soft: (#[0-9a-f]{6});/);
  const button = css.match(/\[data-accent="newyear"\] \.btn--primary:not\(\.btn--credit\) \{ --btn-bg: linear-gradient\(135deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})\)/);
  const ribbon = css.match(/--gift-ribbon: (#[0-9a-f]{6});/);
  const catalog = app({}, '1').game.appearances.newyear.color;
  const reds = [light[1], light[2], dark[1], button[1], button[2], ribbon[1], catalog];
  for (const color of reds) assert.ok(hue(color) >= 345 && hue(color) <= 355, color + ': оттенок ' + hue(color).toFixed(1) + '° — малиново-красный');
  assert.ok(contrast(light[1], '#ffffff') >= 4.5 && contrast(light[1], light[3]) >= 4.5, 'светлая тема: основной цвет на белом и на мягкой подложке');
  assert.ok(contrast(dark[1], '#111728') >= 4.5 && contrast(dark[1], dark[2]) >= 4.5, 'тёмная тема: основной цвет на поверхности и на мягкой подложке');
  assert.ok(contrast('#ffffff', button[1]) >= 4.5 && contrast('#ffffff', button[2]) >= 4.5, 'белый текст на кнопке');
  const files = ['css/styles.css', 'js/game.js', ...['newyear-bow.svg', 'newyear-garland.svg', ...['red', 'yellow', 'green', 'blue'].map(c => 'newyear-garland-lit-' + c + '.svg'), 'season-newyear.svg'].map(f => 'assets/' + f)];
  for (const file of files) assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /#(?:a8262c|c0352f|f6a39b|8c1f25|8f1a27|7c1622|6d1a20|c8312f|d13a34|d6372f|ff5a4e)\b/i, file + ': прежние оранжево-красные оттенки заменены');
});

test('новогоднее оформление: зимний фон, главный блок-подарок, снег на краях блоков, гирлянда под верхней строкой и иногда падающий снег', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  for (const file of ['newyear-snowcap.svg', 'newyear-garland.svg', ...['red', 'yellow', 'green', 'blue'].map(c => 'newyear-garland-lit-' + c + '.svg')]) {
    const image = fs.readFileSync(path.join(__dirname, '..', 'assets', file), 'utf8');
    assert.match(image, /<svg\b/);
    assert.doesNotMatch(image, /<(?:script|animate|foreignObject)\b|https?:\/\/(?!www\.w3\.org)/i, file + ': статичный локальный рисунок');
    assert.match(css, new RegExp(file.replace('.', '\\.')), file + ' подключён');
  }
  const cap = css.match(/\[data-accent="newyear"\] :is\([^)]*\.hero[^)]*\.stat-card[^)]*\)::before \{([^}]*)\}/);
  assert.ok(cap && /newyear-snowcap\.svg/.test(cap[1]) && /pointer-events: none/.test(cap[1]), 'снег на верхнем крае блоков не ловит клики');
  assert.ok(fs.statSync(path.join(__dirname, '..', 'assets', 'newyear-background.webp')).size > 10000, 'фон хранится локально');
  assert.match(css, /\[data-accent="newyear"\] body::before \{[^}]*pointer-events: none[^}]*url\('\.\.\/assets\/newyear-background\.webp'\) center \/ cover no-repeat/, 'зимний пейзаж — фон на весь экран');
  assert.match(css, /\[data-theme="dark"\]\[data-accent="newyear"\] body::before \{[^}]*linear-gradient\(rgba\(10,12,26,[^}]*newyear-background\.webp/, 'в тёмной теме фон приглушён');
  const bow = fs.readFileSync(path.join(__dirname, '..', 'assets', 'newyear-bow.svg'), 'utf8');
  assert.match(bow, /<svg\b/); assert.doesNotMatch(bow, /<script\b|https?:\/\/(?!www\.w3\.org)/i);
  const gift = css.match(/\[data-accent="newyear"\] \.hero:not\(\.hero--credit\) \{([^}]*)\}/);
  assert.ok(gift && /--gift-v: right 191px/.test(gift[1]) && /--gift-h: left 0 bottom 12px/.test(gift[1]), 'лента крест-накрест несимметрично: вертикальная ближе к правому краю, горизонтальная у нижнего');
  assert.ok(/--gift-paper: #2e6a40/.test(gift[1]) && /newyear-paper\.svg/.test(gift[1]), 'зелёная упаковочная бумага с узором');
  assert.ok(/--gift-ribbon: #9a1230/.test(gift[1]) && (gift[1].match(/linear-gradient\(var\(--gift-ribbon\), var\(--gift-ribbon\)\)/g) || []).length === 2, 'лента однотонная');
  const paper = fs.readFileSync(path.join(__dirname, '..', 'assets', 'newyear-paper.svg'), 'utf8');
  assert.match(paper, /M40 0 L80 56 L40 112 L0 56 Z/, 'ромбы');
  assert.match(paper, /stroke-dasharray/, 'пунктирная рамка ромба');
  assert.doesNotMatch(paper, /<script\b|https?:\/\/(?!www\.w3\.org)/i);
  assert.match(css, /\[data-accent="newyear"\] \.hero:not\(\.hero--credit\)::after \{[^}]*newyear-bow\.svg/, 'бант на пересечении лент');
  assert.match(css, /:not\(\[data-accent="newyear"\]\)(?::not\(\[data-accent="chess"\]\))? \.hero:not\(\.hero--credit\) \{/, 'общий фон главного блока не перекрывает упаковку');
  const garland = css.match(/\[data-accent="newyear"\] \.garland \{([^}]*)\}/);
  assert.ok(garland && /top: calc\(100% - 3px\)/.test(garland[1]) && /pointer-events: none/.test(garland[1]), 'гирлянда под верхней строкой (подробно — tests/garland.test.js)');
  const motion = css.match(/@media \(prefers-reduced-motion: no-preference\) \{\n  \/\* Снег идёт[\s\S]*?\n\}\n/);
  assert.ok(motion, 'падающий снег только без «уменьшения движения»');
  assert.match(motion[0], /\[data-accent="newyear"\] body::after \{[^}]*pointer-events: none[^}]*animation: newyear-snow-fall [^,]+, newyear-snow-spells/);
  assert.match(css, /@keyframes newyear-snow-spells \{ 0% \{ opacity: 0; \}[^}]*\}[^}]*100% \{ opacity: 0; \} \}/, 'снег идёт иногда: в цикле есть пауза');
  for (const id of ['autumn', 'winter', 'spring', 'anime']) assert.doesNotMatch(css, new RegExp('\\[data-accent="' + id + '"\\][^{]*body::after'), id + ' без падающего снега');
});

test('аниме покупается за 1500 через общую оплату', () => {
  const storage = {}; let AT = app(storage, '1'); AT.game.ensure().coins = 2500; AT.save(true);
  AT = app(storage, '2'); AT.game.ensure().coins = 9000; AT.save(true);
  const styles = AT.game.appearances;
  assert.equal(styles.anime.price, 1500);
  assert.equal(AT.game.buyAppearance('anime', {'1':2500, '2':2500}).ok, true);
  assert.equal(AT.game.walletBalance(), 10000);
  AT = app(storage, '3'); assert.equal(AT.game.profile().appearances.anime, true);
  assert.equal(AT.game.profile().appearance, 'anime');
});

test('достижение за все доступные оформления учитывает покупку аниме и сохраняется между базами', () => {
  const purchases = {ocean:true, ruby:true, amber:true, autumn:true, winter:true, newyear:true, spring:true, chess:true, rickmorty:true, breakingbad:true, patriotic:true};
  const storage = {'anatomy-colloquium-rewards-shared-v1': JSON.stringify({appearances:purchases, achievements:{}})};
  let AT = app(storage, '1'); let badge = AT.game.achievements().find(a => a.id === 'absolute-collector');
  assert.equal(badge.absolute, true); assert.equal(badge.goal, 12); assert.equal(badge.current, 11); assert.equal(badge.unlocked, false);
  AT.game.ensure().coins = 2500; AT.save(true);
  AT = app(storage, '2'); AT.game.ensure().coins = 2500; AT.save(true);
  assert.equal(AT.game.buyAppearance('anime', {'1':2500, '2':2500}).ok, true);
  badge = AT.game.achievements().find(a => a.id === 'absolute-collector');
  assert.equal(badge.current, 12); assert.equal(badge.unlocked, true);
  AT.resetProgress(); AT = app(storage, 'credit-1');
  assert.equal(AT.game.achievements().find(a => a.id === 'absolute-collector').unlocked, true);
});

test('временно скрытое мемное оформление не продаётся, право на него не удаляется', () => {
  const storage = {'anatomy-colloquium-rewards-shared-v1': JSON.stringify({appearance:'meme', appearances:{meme:true}, achievements:{}})};
  let AT = app(storage); assert.equal(AT.game.profile().appearance, 'default');
  assert.equal(AT.game.profile().appearances.meme, true);
  assert.equal(AT.game.buyAppearance('meme', {'1':6000}).ok, false);
  assert.doesNotMatch(AT.views.rewards().html, /Мемопад/);
  assert.equal(AT.game.inspectAppearanceImport({sharedRewards:{appearances:{anime:true,meme:true}}}).ok, true);
  assert.equal(AT.game.importAppearances({sharedRewards:{appearances:{anime:true,meme:true}}}).ok, true);
  AT = app(storage, '2'); assert.equal(AT.game.profile().appearances.meme, true);
});

test('аниме оформление имеет локальный полноэкранный фон, постер и анимацию', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  assert.match(css, /data-theme="dark"\]\[data-accent="anime"/); assert.match(css, /prefers-reduced-motion/);
  for (const name of ['attack-on-titan-key-visual.jpg', 'titan-sunset.webp', 'titan-intro.mp4']) assert.ok(fs.statSync(path.join(__dirname, '..', 'assets', name)).size > 10000);
  assert.match(css, /titan-sunset\.webp/); assert.match(css, /cover no-repeat/);
  assert.match(css, /height: 100lvh/); assert.match(css, /0%, 75% \{ opacity: 1; \}/);
  assert.match(css, /position: absolute; inset: 0; width: 100%; height: 100%/);
  const study = fs.readFileSync(path.join(__dirname, '..', 'js/views-study.js'), 'utf8');
  assert.match(study, /matchMedia\('\(max-width: 760px\)'\)/);
  assert.match(app().views.dashboard().html, /hero__titan-media/);
  const video = fs.readFileSync(path.join(__dirname, '..', 'assets', 'titan-intro.mp4'));
  assert.equal(video.toString('ascii', 4, 8), 'ftyp');
  assert.match(css, /--teal: var\(--primary\)/); assert.match(css, /\.hero:not\(\.hero--credit\)/);
  assert.match(app().views.rewards().html, /Атака титанов/);
});

test('импорт оформлений добавляет коллекцию, сохраняя прогресс, валюту и выбранную тему', () => {
  const storage = {};
  let AT = app(storage, '1');
  AT.getState().progress.q1 = { attempts: 2, correct: 2, streak: 2 };
  AT.getState().key['1'] = [2];
  AT.game.ensure().coins = 321; AT.game.ensure().rating = 45; AT.save(true);
  const file = { sharedRewards: { appearances: Object.fromEntries(Object.keys(AT.game.appearances).filter(id => id !== 'default').map(id => [id, true])) }, game: { coins: 1000000 }, progress: {} };
  assert.equal(AT.game.inspectAppearanceImport(file).ids.length, Object.keys(AT.game.appearances).length - 1);
  assert.equal(AT.game.importAppearances(file).ok, true);
  assert.equal(AT.game.ensure().coins, 321); assert.equal(AT.game.ensure().rating, 45);
  assert.equal(AT.getState().progress.q1.streak, 2); assert.deepEqual([...AT.getState().key['1']], [2]);
  assert.equal(AT.game.profile().appearance, 'default');
  assert.equal(AT.game.achievements().find(a => a.id === 'absolute-collector').unlocked, true);
  AT = app(storage, '2'); assert.equal(AT.game.profile().appearances.anime, true);
  assert.equal(AT.game.selectAppearance('anime').ok, true);
});

test('неверный или несовместимый файл оформления не меняет коллекцию', () => {
  const AT = app();
  for (const file of [null, {}, { sharedRewards: { appearances: [] } }, { sharedRewards: { appearances: { anime: true, future: true } } }, { sharedRewards: { appearances: { anime: 'true' } } }]) {
    assert.equal(AT.game.importAppearances(file).ok, false);
    assert.equal(!!AT.game.profile().appearances.anime, false);
  }
  assert.doesNotMatch(AT.views.settings().html, /Импортировать оформления/);
  assert.match(AT.views.settings().html, /Промокод на оформление/);
});

test('порядок вариантов сохраняется на всю сессию и меняется только для новых сессий', () => {
  const storage = {}; let AT = app(storage, '1');
  assert.equal(AT.getState().settings.shuffleAnswers, true);
  AT.utils.shuffle = values => values.slice().reverse();
  const q = AT.dataset.questions[0];
  const session = AT.startSession({mode:'train', ids:[q.id]});
  const expected = Array.from({length:q.options.length}, (_, i) => q.options.length - i);
  assert.deepEqual(Array.from(AT.optionOrder(session, q)), expected);
  AT.getState().settings.shuffleAnswers = false;
  AT.save(true);
  AT = app(storage, '1');
  assert.deepEqual(Array.from(AT.optionOrder(AT.currentSession(), q)), expected);
  const plain = AT.startSession({mode:'train', ids:[q.id]});
  assert.deepEqual(Array.from(AT.optionOrder(plain, q)), expected.slice().reverse());
  assert.match(AT.views.settings().html, /Перемешивать варианты ответов/);
  const legacy = {mode:'train', results:{[q.id]:{selected:[1], revealed:false}}};
  assert.deepEqual(Array.from(AT.optionOrder(legacy, q)), expected.slice().reverse());
  const damaged = {optionOrders:{[q.id]:expected.map(() => 1)}};
  assert.deepEqual(Array.from(AT.optionOrder(damaged, q)), expected.slice().reverse());
});

test('перемешивание сохраняет исходные ключи и номера в разборе', () => {
  const AT = app(); const q = AT.dataset.questions[0];
  AT.utils.shuffle = values => values.slice().reverse();
  const session = AT.startSession({mode:'train', ids:[q.id]});
  const order = Array.from(AT.optionOrder(session, q));
  const key = Array.from(AT.keyApi.forQuestion(q).answers);
  assert.deepEqual(key, [1,2]);
  const entry = session.results[q.id] = {selected:key.slice(), revealed:false, correct:null};
  assert.equal(AT.gradeQuestion(q, entry.selected).correct, true);
  const html = AT.views.questionCard(session, q, entry);
  assert.match(html, /data-index="5"[^>]*>[\s\S]*?<span class="option__key">1<\/span>/);
  assert.match(html, /data-index="1"[^>]*>[\s\S]*?<span class="option__key">5<\/span>/);
  entry.revealed = true; entry.correct = true;
  assert.match(AT.views.questionCard(session, q, entry), /Правильный ответ: <b>4, 5<\/b>/);
  AT.finishSession();
  const summary = AT.views.summary().html;
  assert.match(summary, new RegExp('4\\. ' + AT.utils.esc(q.options[1]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(summary, new RegExp('5\\. ' + AT.utils.esc(q.options[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.deepEqual(Array.from(AT.keyApi.forQuestion(q).answers), key);
  assert.deepEqual(Array.from(AT.optionOrder(session, q)), order);
});

test('варианты во всех базах, включая вопросы с четырьмя и шестью ответами, не меняют проверку', () => {
  for (const id of ['1','2','3','4','credit-1','credit-2','stom-2','stom-3']) {
    const AT = app({}, id); AT.utils.shuffle = values => values.slice().reverse();
    const questions = AT.dataset.questions;
    const session = AT.startSession({mode:'train', ids:questions.map(q => q.id)});
    for (const q of questions) {
      const original = Array.from(q.options), order = Array.from(AT.optionOrder(session, q));
      assert.equal(new Set(order).size, original.length);
      assert.deepEqual(order.slice().sort((a,b)=>a-b), original.map((_, i)=>i+1));
      const answer = AT.keyApi.forQuestion(q);
      if (answer) assert.equal(AT.gradeQuestion(q, Array.from(answer.answers)).correct, true);
      else assert.equal(AT.gradeQuestion(q, []).correct, null);
      assert.deepEqual(Array.from(q.options), original);
    }
  }
});

test('вопросы с обобщающими вариантами не меняют исходный порядок', () => {
  for (const [id, num] of [['2','169'], ['credit-1','237']]) {
    const AT = app({}, id); AT.utils.shuffle = values => values.slice().reverse();
    const q = AT.dataset.byNum.get(num); const session = AT.startSession({mode:'train', ids:[q.id]});
    assert.match(q.options.join(' '), /все перечисленное верно/i);
    assert.deepEqual(Array.from(AT.optionOrder(session, q)), Array.from(q.options, (_,i)=>i+1));
  }
});

test('избранное и комментарии сохраняются отдельно по базам и не меняют прежние данные', () => {
  const storage = {'anatomy-colloquium-v1': JSON.stringify({progress:{q1:{attempts:3,correct:2,wrong:1,streak:1}}, key:{'1':[1]}, settings:{shuffleAnswers:false},game:{coins:75}})};
  let AT = app(storage, '1'); const q = AT.dataset.questions[0];
  assert.equal(AT.annotations.toggleFavorite(q.id), true);
  assert.equal(AT.annotations.setComment(q.id, 'Тест <script>\nстрока 2'), true);
  assert.equal(AT.annotations.isFavorite(q.id), true);
  const session = AT.startSession({mode:'train',ids:[q.id]});
  const html = AT.views.questionCard(session, q, {selected:[],revealed:false});
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /Тест &lt;script&gt;\nстрока 2/);
  assert.doesNotMatch(html, /Тест <script>/);
  AT = app(storage, '1');
  assert.equal(AT.annotations.comment(q.id), 'Тест <script>\nстрока 2');
  assert.equal(AT.annotations.isFavorite(q.id), true);
  assert.equal(AT.progressOf(q.id).attempts, 3);
  assert.equal(AT.game.ensure().coins, 75);
  assert.deepEqual(Array.from(AT.keyApi.forQuestion(q).answers), [1]);
  assert.equal(AT.getState().settings.shuffleAnswers, false);
  const other = app(storage, '2');
  assert.equal(other.annotations.isFavorite(q.id), false);
  assert.equal(other.annotations.comment(q.id), '');
  AT.resetProgress();
  assert.equal(AT.annotations.isFavorite(q.id), true);
  assert.equal(AT.annotations.comment(q.id), 'Тест <script>\nстрока 2');
  AT.annotations.toggleFavorite(q.id);
  AT.annotations.setComment(q.id, '');
  AT = app(storage, '1');
  assert.equal(AT.annotations.isFavorite(q.id), false);
  assert.equal(AT.annotations.comment(q.id), '');
});

test('режим избранного выбирает только отмеченные вопросы выбранных тем и учитывает лимит', () => {
  for (const id of ['1','2','3','4','credit-1','credit-2','stom-2','stom-3']) {
    const AT = app({}, id);
    const first = AT.dataset.questions[0];
    const second = AT.dataset.questions.find(q => q.topic !== first.topic);
    assert.ok(second, id);
    AT.annotations.toggleFavorite(first.id);
    AT.annotations.toggleFavorite(second.id);
    assert.deepEqual(Array.from(AT.pickQuestions({scope:'favorites', topicIds:[first.topic], limit:0})), [first.id]);
    assert.equal(AT.pickQuestions({scope:'favorites', topicIds:['all'], limit:1}).length, 1);
    assert.deepEqual(new Set(AT.pickQuestions({scope:'favorites', topicIds:['all']})), new Set([first.id, second.id]));
    AT.annotations.toggleFavorite(first.id);
    assert.equal(AT.pickQuestions({scope:'favorites', topicIds:[first.topic]}).length, 0);
    assert.equal(AT.annotations.toggleFavorite('unknown'), false);
    assert.equal(AT.annotations.setComment('unknown', 'no'), false);
    assert.match(AT.views.trainSetup().html, /data-favorites-only/);
    assert.doesNotMatch(AT.views.trainSetup().html, /data-scope="favorites"/, "избранное — фильтр, а не режим");
  }
});

test('фильтр «Только избранные» сочетается с каждым режимом, учитывает лимит и не трогает расписание повторения', () => {
  const AT = app({}, '1');
  const qs = AT.dataset.questions;
  const now = Date.now();
  // Часть вопросов с ошибками и «пора повторить», часть новых; половина — в избранном.
  qs.slice(0, 40).forEach((q, i) => {
    AT.getState().progress[q.id] = { attempts: 1, correct: i % 2, wrong: 1 - (i % 2), streak: i % 2, last: i % 2 ? 'correct' : 'wrong', lastAt: now - 9 * 86400000 };
  });
  qs.filter((_, i) => i % 3 === 0).slice(0, 30).forEach((q) => AT.annotations.toggleFavorite(q.id));
  const progressBefore = JSON.stringify(AT.getState().progress);
  const fav = new Set(Object.keys(AT.getState().favorites));
  for (const scope of ['due', 'smart', 'unseen', 'all']) {
    const plain = AT.pickQuestions({ scope, topicIds: ['all'], limit: 0 });
    const only = AT.pickQuestions({ scope, topicIds: ['all'], limit: 0, favoritesOnly: true });
    assert.ok(only.every((id) => fav.has(id)), scope + ': только избранные');
    assert.deepEqual(new Set(only), new Set(plain.filter((id) => fav.has(id))), scope + ': те же вопросы, что режим без фильтра');
    if (scope === 'due') assert.deepEqual(only, plain.filter((id) => fav.has(id)), 'порядок порции повторения сохраняется');
    if (only.length > 3) assert.equal(AT.pickQuestions({ scope, topicIds: ['all'], limit: 3, favoritesOnly: true }).length, 3, scope + ': лимит');
  }
  const smart = AT.pickQuestions({ scope: 'smart', topicIds: ['all'], limit: 0, favoritesOnly: true });
  const firstOk = smart.findIndex((id) => AT.getState().progress[id]?.last !== 'wrong');
  assert.ok(smart.slice(firstOk).every((id) => AT.getState().progress[id]?.last !== 'wrong'), 'умная очередь среди избранных: ошибки первыми');
  assert.equal(JSON.stringify(AT.getState().progress), progressBefore, 'расписание и прогресс не меняются');
  const topic = qs[0].topic;
  assert.ok(AT.pickQuestions({ scope: 'all', topicIds: [topic], limit: 0, favoritesOnly: true }).every((id) => AT.dataset.questions.find((q) => q.id === id).topic === topic), 'темы учитываются');
});

test('общий портфель собирает избранные вопросы и заметки всех баз без смешения одинаковых ID', () => {
  const storage = {}; const a = app(storage, '1'), q1 = a.dataset.questions[0];
  a.annotations.toggleFavorite(q1.id); a.annotations.setComment(q1.id, 'первый <script>');
  const b = app(storage, '2'), q2 = b.dataset.questions[0];
  assert.equal(q1.id, q2.id); b.annotations.toggleFavorite(q2.id); b.annotations.setComment(q2.id, 'второй');
  const bstate = b.getState(); bstate.progress[q2.id] = {attempts:7,correct:4,wrong:3,streak:0}; b.game.ensure().coins = 33; b.save(true);
  const groups = a.portfolio.allFavorites();
  assert.deepEqual(Array.from(groups, group => group.module.id), ['1','2']);
  assert.equal(groups[0].questions[0].comment, 'первый <script>');
  assert.equal(groups[1].questions[0].comment, 'второй');
  const html = a.views.portfolio().html;
  assert.match(html, /первый &lt;script&gt;/); assert.match(html, /второй/);
  assert.match(html, /Миология/); assert.match(html, /Остеология/);
  assert.equal(a.portfolio.removeFavorite('2', q2.id), true);
  assert.equal(a.portfolio.allFavorites().length, 1);
  const bAgain = app(storage, '2');
  assert.equal(bAgain.annotations.isFavorite(q2.id), false);
  assert.equal(bAgain.annotations.comment(q2.id), 'второй');
  assert.equal(bAgain.progressOf(q2.id).attempts, 7);
  assert.equal(bAgain.game.ensure().coins, 33);
  assert.equal(a.annotations.isFavorite(q1.id), true);
  assert.equal(a.portfolio.removeFavorite('unknown', q1.id), false);
});

test('возврат назад доступен без проверки и отключён на первом вопросе', () => {
  const AT = app(); const qs = AT.dataset.questions.slice(0,2);
  const session = AT.startSession({mode:'train', ids:qs.map(q => q.id)});
  let html = AT.views.questionCard(session, qs[0], {selected:[], revealed:false});
  assert.match(html, /data-action="prev" disabled/);
  session.index = 1;
  html = AT.views.questionCard(session, qs[1], {selected:[2], revealed:false});
  assert.match(html, /data-action="prev"(?! disabled)/);
  assert.equal(AT.progressOf(qs[1].id).attempts, 0);
});

test('каждый микроб даёт ровно 50 общей валюты без рейтинга и без повторных начислений', () => {
  const storage = {}; let AT = app(storage, '1');
  const q = AT.dataset.questions[0];
  const s = AT.startSession({mode:'train',ids:[q.id]});
  s.results[q.id] = {selected:[],revealed:false,correct:null}; s.germSeen = {[q.id]:true};
  AT.game.ensure().coins = 10; AT.game.ensure().rating = 23;
  const g = AT.game.sessionGame(s);
  for (let i = 0; i < 3; i++) assert.equal(AT.game.awardMicrobe(s, q, i).ok, true);
  assert.equal(AT.game.ensure().coins, 160); assert.equal(AT.game.ensure().rating, 23);
  assert.equal(g.coinsChange, 150); assert.equal(g.coinsEarned, 150); assert.equal(g.germCoins, 150); assert.equal(g.germsPopped, 3);
  assert.equal(AT.progressOf(q.id).attempts, 0);
  assert.equal(AT.game.awardMicrobe(s, q, 0).ok, false);
  AT = app(storage, '1');
  const restored = AT.currentSession(), qr = AT.dataset.byId.get(q.id);
  assert.equal(AT.game.ensure().coins, 160);
  assert.equal(AT.game.awardMicrobe(restored, qr, 2).ok, false);
  assert.equal(AT.game.ensure().coins, 160);
  assert.equal(app(storage, '2').game.walletBalance(), 160);
  AT.finishSession();
  assert.match(AT.views.summary().html, /Микробы: 3 · \+150 валюты/);
});

test('награда за микроба откатывается при ошибке записи и не начисляется в недопустимых состояниях', () => {
  const AT = app(), q = AT.dataset.questions[0], s = AT.startSession({mode:'train',ids:[q.id]});
  s.results[q.id] = {selected:[],revealed:false,correct:null}; s.germSeen = {[q.id]:true};
  const game = AT.game.ensure(), g = AT.game.sessionGame(s);
  game.coins = 7; game.rating = 11;
  const save = AT.save; AT.save = () => false;
  assert.equal(AT.game.awardMicrobe(s, q, 1).ok, false);
  assert.equal(game.coins, 7); assert.equal(game.rating, 11);
  assert.equal(g.coinsEarned, 0); assert.equal(g.coinsChange, 0); assert.equal(g.germCoins, 0); assert.equal(g.germsPopped, 0);
  AT.save = save;
  assert.equal(AT.game.awardMicrobe(s, q, 1).ok, true); assert.equal(game.coins, 57);
  assert.equal(AT.game.awardMicrobe(s, q, -1).ok, false);
  assert.equal(AT.game.awardMicrobe(s, q, 3).ok, false);
  s.results[q.id].revealed = true; assert.equal(AT.game.awardMicrobe(s, q, 0).ok, false);
  const exam = AT.startSession({mode:'exam',ids:[q.id]}); exam.germSeen = {[q.id]:true}; exam.results[q.id] = {selected:[],revealed:false};
  assert.equal(AT.game.awardMicrobe(exam, q, 0).ok, false);
  assert.equal(AT.game.awardMicrobe(s, q, 0).ok, false);
});

test('награда за микроба сохраняется даже при выходе из незавершённой тренировки', () => {
  const storage = {}; let AT = app(storage, '1'); const q = AT.dataset.questions[0];
  const s = AT.startSession({mode:'train', ids:[q.id]});
  s.results[q.id] = {selected:[], revealed:false, correct:null}; s.germSeen = {[q.id]:true};
  assert.equal(AT.game.awardMicrobe(s, q, 0).ok, true);
  AT.discardSession(); AT = app(storage, '1');
  assert.equal(AT.currentSession(), null);
  assert.equal(AT.game.ensure().coins, 50);
  assert.equal(AT.game.ensure().rating, 0);
});

test('общий кошелёк объединяет прежние балансы, старые списания и возврат неиспользованных усилений один раз', () => {
  const storage = {
    'anatomy-colloquium-v1': JSON.stringify({game:{coins:120, rating:12, inventory:{'hint-train':2}}}),
    'anatomy-colloquium-v1-2': JSON.stringify({game:{coins:125, rating:4, inventory:{'double-exam':1}}}),
    'anatomy-colloquium-rewards-shared-v1': JSON.stringify({appearances:{ocean:true}, appearance:'ocean', cosmeticSpent:{'1':70,'2':100}}),
  };
  for (const id of ['1','2','stom-2','1','2']) {
    const AT = app(storage, id);
    assert.equal(AT.game.walletBalance(), 1195);
    assert.equal(AT.game.totalRating(), 16);
    assert.equal(AT.game.profile().appearances.ocean, true);
  }
});

test('новые начисления общие и покупки списываются один раз из общей суммы', () => {
  const storage = {}; let AT = app(storage, '1');
  AT.game.ensure().coins = 300; AT.save(true);
  AT = app(storage, '2'); AT.game.ensure().coins = 300; AT.save(true);
  assert.equal(AT.game.walletBalance(), 600);
  assert.match(AT.views.rewards().html, /Общий кошелёк/);
  assert.doesNotMatch(AT.views.rewards().html, /Магазин усилений|buy-boost|data-wallet/);
  assert.equal(AT.game.buyAppearance('ocean').ok, true);
  assert.equal(AT.game.walletBalance(), 100);
  assert.equal(AT.game.buyAppearance('ocean').ok, false);
  AT = app(storage, '1'); assert.equal(AT.game.walletBalance(), 100);
  attempt(AT, AT.dataset.questions[0]);
  AT = app(storage, '3'); assert.equal(AT.game.walletBalance(), 110);
  assert.equal(AT.game.profile().appearances.ocean, true);
  assert.equal(AT.game.buyAppearance('ruby').ok, false);
  assert.equal(AT.game.walletBalance(), 110);
});

test('сброс любой базы сохраняет общий кошелёк, включая заработанное в ней, и купленные оформления', () => {
  const storage = {}; let AT = app(storage, '1');
  AT.game.ensure().coins = 400; AT.game.ensure().rating = 10; AT.save(true);
  AT = app(storage, '2'); AT.game.ensure().coins = 200; AT.game.ensure().rating = 7; AT.save(true);
  assert.equal(AT.game.buyAppearance('ocean').ok, true);
  AT.resetProgress(); assert.equal(AT.game.walletBalance(), 100); assert.equal(AT.game.totalRating(), 10);
  AT = app(storage, '1'); AT.resetProgress();
  AT = app(storage, '2'); assert.equal(AT.game.walletBalance(), 100);
  assert.equal(AT.game.totalRating(), 0); assert.equal(AT.game.profile().appearances.ocean, true);
  assert.match(AT.views.settings().html, /общий кошелёк/);
});

test('экзаменационный штраф списывается из общего кошелька и ограничен доступной суммой', () => {
  const storage = {}; let AT = app(storage, '2'); AT.game.ensure().coins = 7; AT.save(true);
  AT = app(storage, '1'); const qs = AT.dataset.questions.slice(0,2);
  const s = AT.startSession({mode:'exam',ids:qs.map(q=>q.id)});
  AT.gradeSession(s); AT.finishSession();
  assert.equal(s.game.coinsPenalty, 10); assert.equal(s.game.coinsChange, -7);
  assert.equal(AT.game.walletBalance(), 0);
  AT = app(storage, '2'); assert.equal(AT.game.walletBalance(), 0);
  AT.resetProgress(); assert.equal(AT.game.walletBalance(), 0);
  AT = app(storage, '1'); attempt(AT, qs[0]);
  assert.equal(AT.game.walletBalance(), 10);
});

test('остаток активного удвоения возвращается пропорционально, подсказка убрана, история сохраняется', () => {
  const storage = {}; let AT = app(storage, '1'); const q = AT.dataset.questions[0];
  AT.startSession({mode:'train',ids:[q.id]});
  const raw = JSON.parse(storage['anatomy-colloquium-v1']);
  raw.game.coins = 30; raw.game.inventory = {'hint-train':1, 'double-train':1};
  raw.session.game = {bonusUsed:true, bonusEffect:'rating', bonusRemaining:10, hintsUsed:1};
  raw.session.results[q.id] = {selected:[], revealed:false, hiddenOptions:[3]};
  storage['anatomy-colloquium-v1'] = JSON.stringify(raw);
  AT = app(storage, '2'); assert.equal(AT.game.walletBalance(), 670);
  AT = app(storage, '1'); const s = AT.currentSession();
  assert.equal(AT.game.walletBalance(), 670); assert.equal(s.game.bonusRemaining, 0);
  assert.equal(s.game.hintsUsed, 1); assert.equal(s.results[q.id].hiddenOptions, undefined);
  const question = AT.dataset.byId.get(q.id);
  assert.doesNotMatch(AT.views.questionCard(s, question, s.results[q.id]), /boost-bar|use-hint|use-double/);
  const entry = s.results[q.id] = {selected:AT.keyApi.forQuestion(question).answers, correct:true, self:false, revealed:true};
  AT.game.awardTraining(s, question, entry, false);
  assert.equal(AT.game.walletBalance(), 680); assert.equal(AT.game.ensure().rating, 5);
  AT.finishSession(); assert.equal(AT.getState().sessions[0].assisted, true);
  AT = app(storage, '1'); assert.equal(AT.game.walletBalance(), 680);
});

test('законченные усиления не возвращаются заново, старые записи о помощи остаются', () => {
  const storage = {'anatomy-colloquium-v1': JSON.stringify({game:{coins:22}, session:{mode:'exam', finished:true, game:{bonusUsed:true,bonusRemaining:12,hintsUsed:1}}})};
  const AT = app(storage);
  assert.equal(AT.game.walletBalance(), 22);
  assert.equal(AT.getState().session.game.bonusRemaining, 0);
  assert.equal(AT.getState().session.game.bonusUsed, true);
});

test('покупка не тратит валюту при ошибке записи общего профиля', () => {
  const data = {}; let fail = false;
  const storage = new Proxy(data, {set(target, key, value) {
    if (fail && key === 'anatomy-colloquium-rewards-shared-v1') throw new Error('storage full');
    target[key] = value; return true;
  }});
  let AT = app(storage, '1'); AT.game.ensure().coins = 300; AT.save(true);
  AT = app(storage, '2'); AT.game.ensure().coins = 300; AT.save(true);
  fail = true; assert.equal(AT.game.buyAppearance('ocean').ok, false);
  assert.equal(AT.game.walletBalance(), 600); assert.equal(AT.game.profile().appearances.ocean, undefined);
  fail = false; AT = app(storage, '1'); assert.equal(AT.game.walletBalance(), 600);
});

test('покупки из других открытых вкладок не теряются и повторно проверяют общий баланс', () => {
  const storage = {}; let a = app(storage, '1'); a.game.ensure().coins = 600; a.save(true);
  const b = app(storage, '2');
  assert.equal(b.game.buyAppearance('ocean').ok, true);
  a.save(true); assert.equal(a.game.walletBalance(), 100);
  assert.equal(a.game.buyAppearance('ocean').ok, false);
  assert.equal(a.game.buyAppearance('ruby').ok, false);
  assert.equal(app(storage, '2').game.walletBalance(), 100);
});

test('возврат усилений переживает ошибку записи и не дублируется после повторной загрузки', () => {
  const data = {'anatomy-colloquium-v1': JSON.stringify({game:{coins:15,inventory:{'hint-exam':1}}})};
  let fail = true;
  const storage = new Proxy(data, {set(target,key,value) {
    if (fail && key === 'anatomy-colloquium-v1') throw new Error('storage full');
    target[key] = value; return true;
  }});
  let AT = app(storage); assert.equal(AT.game.walletBalance(), 495);
  assert.equal(AT.game.buyAppearance('ocean').ok, false);
  fail = false; AT = app(storage); assert.equal(AT.game.walletBalance(), 495);
  AT = app(storage); assert.equal(AT.game.walletBalance(), 495);
});


test('пасхалка скрыта в настройках даже при сохранённом старом отключении', () => {
  const storage = {'anatomy-colloquium-v1': JSON.stringify({settings:{germSquad:false}})};
  const AT = app(storage);
  const html = AT.views.settings().html;
  assert.doesNotMatch(html, /germSquad|Бригада микробов|0,2%/);
});

test('ПНС участвует в общем кошельке, рейтинге и достижениях по нервной системе', () => {
  const storage = {}; let AT = app(storage, '1'); AT.game.ensure().coins = 300; AT.save(true);
  AT = app(storage, '6'); assert.equal(AT.game.walletBalance(), 300);
  const q = AT.dataset.questions[0]; attempt(AT, q); attempt(AT, q);
  assert.equal(AT.game.walletBalance(), 320);
  assert.equal(AT.game.achievements().find(a => a.id === 'nervous-200').current, 1);
  AT = app(storage, '1'); assert.equal(AT.game.walletBalance(), 320);
  assert.equal(AT.game.totalRating(), 10);
});

test('пятый коллоквиум использует общий кошелёк и считает освоенные вопросы по нервной системе', () => {
  const storage = {}; let AT = app(storage, '6'); AT.game.ensure().coins = 80; AT.save(true);
  AT = app(storage, '5'); assert.equal(AT.game.walletBalance(), 80);
  const q = AT.dataset.byNum.get('133'); attempt(AT, q); attempt(AT, q);
  assert.equal(AT.game.walletBalance(), 100);
  assert.equal(AT.game.achievements().find(a => a.id === 'nervous-200').current, 1);
  AT = app(storage, '6'); assert.equal(AT.game.walletBalance(), 100);
});

test('база ССС участвует в общем кошельке и рейтинге всех баз', () => {
  const storage = {}; let AT = app(storage, '6'); AT.game.ensure().coins = 80; AT.save(true);
  AT = app(storage, '7'); assert.equal(AT.game.walletBalance(), 80);
  const q = AT.dataset.questions[0]; attempt(AT, q);
  assert.equal(AT.game.walletBalance(), 90); assert.equal(AT.game.totalRating(), 5);
  AT = app(storage, '6'); assert.equal(AT.game.walletBalance(), 90);
});

test('оформления сериалов покупаются из общего кошелька, сохраняются и доступны во всех базах', () => {
  const storage = {}; let AT = app(storage, '5'); AT.game.ensure().coins = 6000; AT.save(true);
  AT = app(storage, '7'); AT.game.ensure().coins = 5000; AT.save(true);
  for (const id of ['rickmorty', 'breakingbad']) {
    assert.equal(AT.game.appearances[id].premium, true);
    assert.equal(AT.game.appearances[id].price, 1500);
    assert.equal(AT.game.buyAppearance(id).ok, true);
    assert.equal(AT.game.profile().appearance, id);
  }
  assert.equal(AT.game.walletBalance(), 8000);
  AT = app(storage, '6');
  for (const id of ['rickmorty', 'breakingbad']) {
    assert.equal(AT.game.profile().appearances[id], true);
    assert.match(AT.views.rewards().html, new RegExp('appearance-preview--' + id));
    assert.equal(AT.game.selectAppearance(id).ok, true);
  }
  AT.resetProgress(); AT = app(storage, '5');
  assert.equal(AT.game.walletBalance(), 8000);
  assert.equal(AT.game.profile().appearance, 'breakingbad');
  assert.equal(AT.game.profile().appearances.rickmorty, true);
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  for (const [id, filename] of [['rickmorty', 'rick-morty-hero.webp'], ['breakingbad', 'breaking-bad.jpg']]) {
    assert.match(css, new RegExp('data-accent="' + id + '"'));
    assert.match(css, new RegExp('appearance-preview--' + id));
    assert.ok(css.includes(filename));
    assert.ok(fs.statSync(path.join(__dirname, '..', 'assets', filename)).size > 10000);
  }
});

test('ранее полученное достижение коллекционера сохраняется после расширения магазина', () => {
  const storage = {'anatomy-colloquium-rewards-shared-v1': JSON.stringify({achievements:{'absolute-collector':123}, appearances:{anime:true}})};
  const badge = app(storage).game.achievements().find(a => a.id === 'absolute-collector');
  assert.equal(badge.goal, 12); assert.equal(badge.unlocked, true);
});


test('общий фон и центральный блок оформлений сериалов используют разные локальные картинки', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  for (const [id, hero, background] of [
    ['rickmorty', 'rick-morty-hero.webp', 'rick-morty-world.webp'],
    ['breakingbad', 'breaking-bad.jpg', 'breaking-bad-background.jpg'],
  ]) {
    const rule = css.match(new RegExp('\\[data-accent="' + id + '"\\] \\{([^}]+)\\}'))[1];
    assert.ok(rule.includes('--series-art: url(\'../assets/' + hero + '\')'));
    assert.ok(rule.includes('--series-background: url(\'../assets/' + background + '\')'));
    assert.ok(fs.statSync(path.join(__dirname, '..', 'assets', background)).size > 10000);
  }
  assert.match(css, /var\(--series-background\) center \/ cover no-repeat/);
  assert.match(css, /var\(--series-art\) center 45% \/ cover no-repeat/);
});

test('оформление Рика использует выбранные изображения и однократную GIF-сцену', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  const study = fs.readFileSync(path.join(__dirname, '..', 'js/views-study.js'), 'utf8');
  assert.match(css, /rick-morty-hero\.webp/); assert.match(css, /rick-morty-world\.webp/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.hero__rick-intro/);
  assert.match(css, /\.hero__rick-intro video \{[^}]*object-fit: cover/);
  assert.match(css, /\.hero__rick-intro \{[^}]*inset: 0/);
  assert.match(css, /@media \(max-width: 760px\) \{ \.hero__rick-intro \{ display: none; animation: none;/);
  const mobileCheck = study.indexOf("matchMedia('(max-width: 760px)')");
  assert.ok(mobileCheck > 0 && mobileCheck < study.indexOf("appearance === 'rickmorty'"));
  assert.match(study, /rickIntroPlayed/); assert.match(study, /rick-morty-intro\.mp4/);
  assert.match(css, /\.hero--rick-playing \{\s*background: linear-gradient/);
  assert.match(study, /animationcancel/); assert.match(study, /hero\.classList\.remove\(playingClass\)/);
  const video = fs.readFileSync(path.join(__dirname, '..', 'assets', 'rick-morty-intro.mp4'));
  assert.equal(video.toString('ascii', 4, 8), 'ftyp');
  assert.ok(video.length > 100000);
});


test('у Во все тяжкие есть однократное интро, не загружаемое на телефоне', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  const study = fs.readFileSync(path.join(__dirname, '..', 'js/views-study.js'), 'utf8');
  assert.match(study, /breakingIntroPlayed/); assert.match(study, /breaking-bad-intro\.mp4/);
  assert.match(css, /\.hero--breaking-playing \{\s*background: linear-gradient/);
  assert.match(css, /\.hero__breaking-intro video \{[^}]*object-fit: cover/);
  assert.match(css, /\.hero__breaking-intro \{[^}]*inset: 0/);
  assert.match(css, /@media \(max-width: 760px\) \{ \.hero__breaking-intro \{ display: none; animation: none;/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.hero__breaking-intro/);
  const video = fs.readFileSync(path.join(__dirname, '..', 'assets', 'breaking-bad-intro.mp4'));
  assert.equal(video.toString('ascii', 4, 8), 'ftyp');
  assert.ok(video.length > 100000);
});

test('снимок переносит кошелёк, купленные оформления и достижения между устройствами без переноса подземелья',()=>{
 const S=require('../js/study-snapshot.js'),origin={'anatomy-settings-v1':'origin-settings'};
 let AT=app(origin,'1');AT.game.ensure().coins=1200;AT.game.ensure().rating=123;AT.game.ensure().verified=21;AT.save(true);
 assert.equal(AT.game.buyAppearance('ocean').ok,true);const expectedBalance=AT.game.walletBalance();const expectedRating=AT.game.totalRating();
 AT.game.syncAchievements();AT.save(true);
 const storageFor=o=>({getItem:key=>Object.hasOwn(o,key)?o[key]:null,setItem:(key,val)=>{o[key]=String(val);},removeItem:key=>{delete o[key];}});
 const dest={'anatomy-settings-v1':'destination-settings'},snapshot=S.capture(storageFor(origin));S.apply(storageFor(dest),snapshot);
 AT=app(dest,'1');assert.equal(AT.game.walletBalance(),expectedBalance);assert.equal(AT.game.totalRating(),expectedRating);assert.equal(AT.game.profile().appearances.ocean,true);assert.equal(AT.game.profile().appearance,'ocean');assert.equal(dest['anatomy-settings-v1'],'destination-settings');
});


test('патриотическое оформление покупается и сохраняется между базами', () => {
  const storage = {}; let AT = app(storage, '1');
  assert.equal(AT.game.appearances.patriotic.price, 1500);
  assert.equal(AT.game.appearances.patriotic.premium, true);
  AT.game.ensure().coins = 1500; AT.save(true);
  assert.equal(AT.game.buyAppearance('patriotic').ok, true);
  assert.equal(AT.game.walletBalance(), 0);
  AT = app(storage, '2');
  assert.equal(AT.game.profile().appearances.patriotic, true);
  assert.equal(AT.game.profile().appearance, 'patriotic');
  assert.match(AT.views.rewards().html, /appearance-preview--patriotic/);
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  for (const name of ['patriotic-shaman.webp', 'patriotic-background-v2.webp']) {
    assert.ok(css.includes(name));
    assert.ok(fs.statSync(path.join(__dirname, '..', 'assets', name)).size > 10000);
  }
});

test('патриотическое оформление показывает анимацию Байкала на весь центральный блок', () => {
  const video = fs.readFileSync(path.join(__dirname, '..', 'assets', 'patriotic-baikal-intro.mp4'));
  assert.equal(video.toString('ascii', 4, 8), 'ftyp');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  const study = fs.readFileSync(path.join(__dirname, '..', 'js/views-study.js'), 'utf8');
  assert.match(study, /patrioticIntroPlayed/);
  assert.match(study, /assets\/patriotic-baikal-intro\.mp4/);
  assert.match(css, /\.hero__patriotic-intro video \{[^}]*object-fit: cover/);
  assert.match(css, /@media \(max-width: 760px\) \{ \.hero__patriotic-intro \{ display: none; animation: none;/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.hero__patriotic-intro/);
});

test('промокод на будущие оформления сохраняет право и открывает новые без списания', () => {
  const storage = {}; let AT = app(storage, '1');
  AT.game.ensure().coins = 1234; AT.save(true);
  assert.equal(AT.game.grantAllFutureAppearances().ok, true);
  assert.equal(AT.game.walletBalance(), 1234);
  assert.equal(AT.game.profile().appearances.patriotic, true);
  assert.equal(AT.game.profile().appearances.__medzo_all_future_v1, true);
  assert.equal(AT.game.grantAllFutureAppearances().ok, false);
  AT = app(storage, '2');
  AT.game.appearances.future_style = {title:'Будущее', price:5000};
  assert.equal(AT.game.profile().appearances.future_style, true);
  assert.equal(AT.game.selectAppearance('future_style').ok, true);
  assert.equal(AT.game.walletBalance(), 1234);
  assert.equal(AT.game.inspectAppearanceImport({sharedRewards:{appearances:AT.game.profile().appearances}}).ok, true);
});

test('ошибка записи не активирует промокод на будущие оформления', () => {
  const storage = {}; const AT = app(storage);
  // Simulate a storage failure via the VM-backed setter after initialization.
  Object.defineProperty(storage, 'anatomy-colloquium-rewards-shared-v1', {set(){throw Error('quota');}, get(){return null;}});
  assert.equal(AT.game.grantAllFutureAppearances().ok, false);
  assert.equal(AT.game.profile().appearances.__medzo_all_future_v1, undefined);
});


test('особые оформления стоят 1500, отображаются в магазине и сохраняют прежние покупки', () => {
  const ids = ['anime', 'rickmorty', 'breakingbad', 'patriotic', 'chess'];
  for (const id of ids) {
    const storage = {}; let AT = app(storage);
    const premium = Object.entries(AT.game.appearances).filter(([, style]) => style.premium);
    assert.deepEqual(premium.map(([key]) => key).sort(), [...ids].sort());
    assert.ok(premium.every(([, style]) => style.price === 1500));
    AT.game.ensure().coins = 1499; AT.save(true);
    assert.equal(AT.game.buyAppearance(id).ok, false);
    const html = AT.views.rewards().html;
    assert.match(html, new RegExp('data-appearance="' + id + '" disabled>1500 валюты'));
    AT.game.ensure().coins = 1500; AT.save(true);
    assert.match(AT.views.rewards().html, new RegExp('data-appearance="' + id + '">1500 валюты'));
    assert.equal(AT.game.buyAppearance(id).ok, true);
    assert.equal(AT.game.walletBalance(), 0);
    AT = app(storage, '2');
    assert.equal(AT.game.profile().appearances[id], true);
    assert.equal(AT.game.walletBalance(), 0);
  }
  const oldStorage = {
    'anatomy-colloquium-v1': JSON.stringify({game:{coins:6000}}),
    'anatomy-colloquium-rewards-shared-v1': JSON.stringify({appearances:{anime:true},appearance:'anime',walletSpent:5000})
  };
  const old = app(oldStorage);
  assert.equal(old.game.walletBalance(),1000);
  assert.equal(old.game.profile().appearances.anime,true);
  assert.equal(old.game.profile().appearance,'anime');
});


test('покупка особого оформления по новой цене синхронизируется с кошельком', () => {
  const snapshot = require('../js/study-snapshot.js');
  const origin = {}; const AT = app(origin);
  AT.game.ensure().coins = 2000; AT.save(true);
  assert.equal(AT.game.buyAppearance('rickmorty').ok, true);
  const storageFor = o => ({getItem: k => Object.hasOwn(o,k) ? o[k] : null, setItem: (k,v) => {o[k]=String(v);}, removeItem: k => {delete o[k];}});
  const destination = {};
  snapshot.apply(storageFor(destination), snapshot.capture(storageFor(origin)));
  const restored = app(destination, '2');
  assert.equal(restored.game.walletBalance(), 500);
  assert.equal(restored.game.profile().appearances.rickmorty, true);
  assert.equal(restored.game.profile().appearance, 'rickmorty');
});
