/* Переключатель режимов гирлянды оформления «Новый год».
   Чёрная коробочка в начале гирлянды (под шапкой) по кругу меняет режим
   свечения: атрибут data-garland-mode у .garland, анимации — в css/styles.css.
   Выбор хранится только на этом устройстве (medzo-garland-mode-v1): ключ не
   входит в синхронизацию. При «уменьшении движения» кнопка скрыта, гирлянда
   горит постоянно. */
(function () {
  'use strict';
  const KEY = 'medzo-garland-mode-v1';
  const DEFAULT = 'slow-blink';
  const MODES = [
    { id: 'steady', name: 'постоянное свечение' },
    { id: 'slow-blink', name: 'медленное мигание' },
    { id: 'pair-fast', name: 'парами быстро' },
    { id: 'pair-slow', name: 'парами медленно' },
    { id: 'chase-slow', name: 'по очереди медленно' },
    { id: 'chase-fast', name: 'по очереди быстро' }
  ];
  const garland = document.querySelector('[data-garland]');
  if (!garland) return;
  const button = garland.querySelector('.garland__switch');
  const tip = garland.querySelector('.garland__tip');
  const find = (id) => MODES.find((mode) => mode.id === id) || MODES.find((mode) => mode.id === DEFAULT);
  const apply = (mode) => {
    garland.setAttribute('data-garland-mode', mode.id);
    button.setAttribute('aria-label', 'Гирлянда: режим ' + mode.name);
  };

  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    button.hidden = true;
    apply(find('steady'));
    return;
  }
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (_) { /* хранилище недоступно — режим по умолчанию */ }
  apply(find(saved));

  let hideTip = 0;
  button.addEventListener('click', () => {
    const next = MODES[(MODES.indexOf(find(garland.getAttribute('data-garland-mode'))) + 1) % MODES.length];
    apply(next);
    try { localStorage.setItem(KEY, next.id); } catch (_) { /* не сохранилось — режим действует до перезагрузки */ }
    tip.textContent = next.name;
    tip.classList.add('is-visible');
    clearTimeout(hideTip);
    hideTip = setTimeout(() => tip.classList.remove('is-visible'), 1500);
  });
})();
