/* Общая страница практических навыков. Два входа:
   • Тренировка (#/anatomy-skills) — навыки выбранной базы (AT.baseMaterials):
     1 коллоквиум → остеология, 2 → миология, 3 → спланхнология, 4 → ЦНС;
     зачёты «Остеология и миология» и «Спланхнология и ЦНС» → обе свои части
     с переключателем. ?colloquium= учитывается, только если эта
     часть входит в базу, — навыки чужой базы в тренировке не открываются.
   • Теория (#/anatomy-skills?colloquium=1|2|3|4&from=theory) — справочник, от базы
     не зависит: открывается именно запрошенный коллоквиум.
   Движок, разметка и горячие клавиши общие, состояния раздельные. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;
  const PART_KEY = 'medzo-skills-part-v1';

  const banks = {
    '1': {
      label: 'Остеология',
      ready: () => !!(window.AnatomySkills && window.AnatomySkillsData && window.AT.views.anatomySkills),
      load: () => (window.AT.loadAnatomySkills ? window.AT.loadAnatomySkills() : Promise.reject(new Error('нет загрузчика навыков')))
    },
    '2': {
      label: 'Миология',
      ready: () => !!(window.MedzoMyologySkills && window.MedzoMyologyData && window.AT.views.myology),
      load: () => (window.AT.loadMyology ? window.AT.loadMyology() : Promise.reject(new Error('нет загрузчика миологии')))
    },
    '3': {
      label: 'Спланхнология',
      ready: () => !!(window.SplanchnologySkills && window.AT.views.splanchnologySkills),
      load: () => (window.AT.loadSplanchnologySkills ? window.AT.loadSplanchnologySkills() : Promise.reject(new Error('нет загрузчика навыков')))
    },
    '4': {
      label: 'ЦНС',
      heading: 'ЦНС',
      ready: () => !!(window.CnsSkills && window.AT.views.cnsSkills),
      load: () => (window.AT.loadCnsSkills ? window.AT.loadCnsSkills() : Promise.reject(new Error('нет загрузчика навыков')))
    }
  };

  function remembered() {
    try { return localStorage.getItem(PART_KEY); } catch (e) { return null; }
  }
  function remember(id) {
    try { localStorage.setItem(PART_KEY, id); } catch (e) { /* выбор части живёт до перезагрузки */ }
  }

  /** Часть навыков для показа: только из выбранной базы. */
  function pickBank(available, params) {
    const asked = params && params.colloquium;
    if (asked && available.indexOf(asked) !== -1) return asked;
    const saved = remembered();
    if (saved && available.indexOf(saved) !== -1) return saved;
    return available[0] || null;
  }

  function fromTheory(params) {
    return !!(params && params.from === 'theory' && banks[params.colloquium]);
  }

  AT.views.anatomySkillsAll = function (params) {
    const theory = fromTheory(params);
    const available = theory ? [params.colloquium] : (AT.baseMaterials ? AT.baseMaterials().skills : []).filter(id => banks[id]);
    const id = theory ? params.colloquium : pickBank(available, params);
    if (!id) {
      const html = '<div class="view skills-hub-view">' + AT.ui.emptyState('skills', 'Навыков в этой базе нет',
        'Практические навыки есть у баз 1–4 коллоквиумов и у зачётов «Остеология и миология» и «Спланхнология и ЦНС». Сменить базу можно в разделе «Базы».',
        '<a class="btn btn--primary" href="#/tests">Открыть «Базы»</a>') + '</div>';
      return { title: 'Практические навыки', html };
    }
    const bank = banks[id];
    // Переключатель частей — только если база охватывает обе (зачёт).
    const parts = available.length > 1
      ? '<div class="skills-parts" role="group" aria-label="Часть навыков">' + available.map(part =>
          '<button type="button" class="skills-parts__item' + (part === id ? ' is-active' : '') + '" data-skills-part="' + esc(part) + '" aria-pressed="' + (part === id) + '">' + esc(banks[part].label) + '</button>'
        ).join('') + '</div>'
      : '';
    // Из теории — заголовок с коллоквиумом и путь обратно в «Теорию».
    const head = theory
      ? '<header class="skills-hub-head"><a class="link" href="#/theory?section=skills">← Теория</a><span class="overline">' + esc(id) + ' коллоквиум</span><h1>Навыки · ' + esc(banks[id].heading || banks[id].label.toLowerCase()) + '</h1></header>'
      : '';
    const html = '<div class="view skills-hub-view">' + head + parts + '<div data-skills-host></div></div>';
    return {
      title: 'Практические навыки',
      html,
      mount(root) {
        const host = root.querySelector('[data-skills-host]');
        if (!host) return;
        root.querySelectorAll('[data-skills-part]').forEach(button => button.addEventListener('click', () => {
          remember(button.dataset.skillsPart);
          if (location.hash.indexOf('colloquium=') !== -1) AT.go('#/anatomy-skills');
          else AT.rerender();
        }));
        const draw = () => {
          if (!host.isConnected) return;
          const options = { colloquium: id, embedded: '1' };
          const view = id === '1' ? AT.views.anatomySkills(options)
            : id === '3' ? AT.views.splanchnologySkills(options)
            : id === '4' ? AT.views.cnsSkills(options)
            : AT.views.myology(Object.assign({ section: 'skills' }, options));
          host.innerHTML = view.html;
          // Вложенная страница ищет свой корень от контейнера, поэтому передаём хост.
          if (view.mount) view.mount(host);
        };
        if (bank.ready()) { draw(); return; }
        host.innerHTML = '<div class="card card--pad"><p>Загружаем навыки…</p></div>';
        const load = () => bank.load().then(() => { if (host.isConnected) draw(); });
        load().catch(err => {
          console.error(err);
          if (!host.isConnected) return;
          host.innerHTML = '<div class="card card--pad"><p>Не удалось загрузить навыки.</p><button class="btn btn--primary" type="button" data-skills-retry>Повторить</button></div>';
          host.querySelector('[data-skills-retry]').addEventListener('click', () => {
            host.innerHTML = '<div class="card card--pad"><p>Загружаем навыки…</p></div>';
            load().catch(() => { if (host.isConnected) host.innerHTML = '<div class="card card--pad"><p>Не удалось загрузить навыки. Проверьте подключение.</p></div>'; });
          });
        });
      }
    };
  };
  AT.views.anatomySkillsAll.pickBank = pickBank;
  AT.views.anatomySkillsAll.fromTheory = fromTheory;
})();
