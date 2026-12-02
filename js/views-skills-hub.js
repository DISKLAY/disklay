/* Общая страница практических навыков. Шапки и вкладок нет: навыки берутся
   выбранной базы из раздела «Базы» (1 коллоквиум → навыки 1, 2 → навыки,
   зачёт osteo+myo → навыки 1). Прямые ссылки с ?colloquium= сохраняются.
   Движок, разметка и горячие клавиши общие, состояния раздельные. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;

  // Источники подключаются лениво: первый коллоквиум уже загружен приложением,
  // второй подтягивается только при переключении.
  const banks = {
    '1': {
      label: '1 коллоквиум',
      ready: () => !!(window.AnatomySkills && window.AnatomySkillsData && window.AT.views.anatomySkills),
      load: () => (window.AT.loadAnatomySkills ? window.AT.loadAnatomySkills() : Promise.reject(new Error('нет загрузчика навыков')))
    },
    '2': {
      label: '2 коллоквиум',
      ready: () => !!(window.MedzoMyologySkills && window.MedzoMyologyData && window.AT.views.myology),
      load: () => (window.AT.loadMyology ? window.AT.loadMyology() : Promise.reject(new Error('нет загрузчика миологии')))
    }
  };
  const BANK_BY_MODULE = { '1': '1', '2': '2', 'credit-1': '1' };

  AT.views.anatomySkillsAll = function (params) {
    if (window.MedzoFocusMode) window.MedzoFocusMode.setExercise(false);
    const fromParam = params && banks[params.colloquium] ? params.colloquium : null;
    const id = fromParam || BANK_BY_MODULE[AT.colloquium.id] || null;
    if (!id) {
      const html = '<div class="view skills-hub-view">' + AT.ui.emptyState('skills', 'Навыков для этой базы нет',
        'Практические навыки есть у баз 1 и 2 коллоквиума. Выберите одну из них в разделе «Базы».',
        '<a class="btn btn--primary" href="#/tests">К выбору базы</a>') + '</div>';
      return { title: 'Практические навыки', html };
    }
    const bank = banks[id];
    const html = '<div class="view skills-hub-view"><div data-skills-host></div></div>';
    return {
      title: 'Практические навыки',
      html,
      mount(root) {
        const host = root.querySelector('[data-skills-host]');
        if (!host) return;
        const draw = () => {
          if (!host.isConnected) return;
          const options = { colloquium: id, embedded: '1' };
          const view = id === '1' ? AT.views.anatomySkills(options) : AT.views.myology(Object.assign({ section: 'skills' }, options));
          host.innerHTML = view.html;
          // Вложенная страница ищет свой корень от контейнера, поэтому передаём хост.
          if (view.mount) view.mount(host);
        };
        if (bank.ready()) { draw(); return; }
        host.innerHTML = '<div class="card card--pad"><p>Загружаем навыки…</p></div>';
        bank.load().then(() => { if (host.isConnected) draw(); }).catch(err => {
          console.error(err);
          if (host.isConnected) host.innerHTML = '<div class="card card--pad"><p>Не удалось загрузить навыки.</p><button class="btn btn--primary" type="button" data-skills-retry>Повторить</button></div>';
          const retry = host.querySelector('[data-skills-retry]');
          if (retry) retry.addEventListener('click', () => { host.innerHTML = '<div class="card card--pad"><p>Загружаем навыки…</p></div>'; bank.load().then(draw).catch(() => {}); });
        });
      }
    };
  };
})();
