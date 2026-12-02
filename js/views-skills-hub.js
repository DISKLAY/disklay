/* Общая страница практических навыков для всех коллоквиумов.
   Навыки берутся из выбранной базы (colloquiumSelect); отдельного свитчера
   внутри раздела нет. Если для базы навыков нет — показываем заглушку. */
(function () {
  'use strict';
  const AT = window.AT, esc = AT.utils.esc;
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
  const resolveId = () => {
    const cur = AT.colloquium && AT.colloquium.id;
    if (cur && banks[cur]) return cur;
    // фолбэк: для стоматов и прочих без навыков — показываем их отсутствие, не первый
    if (cur && !banks[cur]) return null;
    return '1';
  };
  AT.views.anatomySkillsAll = function (params) {
    // params.colloquium игнорируем — источник один: выбранная база
    const id = resolveId();
    const heads = {
      '1': ['Кости и их соединения', ''],
      '2': ['Мышцы, фасции, топография', '']
    };
    if (!id) {
      return {
        title: 'Практические навыки',
        html: '<div class="view skills-hub-view"><header class="skills-hub-head"><span class="theory-eyebrow">АНАТОМИЯ · НАВЫКИ</span><h1>Практические навыки</h1><p>Для базы «' + esc(AT.colloquium.name) + '» практические навыки не предусмотрены.</p></header>' +
              '<div class="card card--pad"><p>Смените базу в разделе «Тренировка · Базы», если нужен другой коллоквиум.</p><a class="btn btn--primary" href="#/tests">К базам</a></div></div>'
      };
    }
    const bank = banks[id];
    const [title, lead] = heads[id] || ['Практические навыки', ''];
    const html = '<div class="view skills-hub-view">' +
      '<header class="skills-hub-head"><span class="theory-eyebrow">АНАТОМИЯ · НАВЫКИ</span><h1>' + esc(title) + '</h1>' + (lead ? '<p>' + esc(lead) + '</p>' : '') + '</header>' +
      '<div data-skills-host></div>' +
      '</div>';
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
