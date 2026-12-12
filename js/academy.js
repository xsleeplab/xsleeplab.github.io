(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const language = byId('academy-lang');
  const phrases = [...document.querySelectorAll('[data-zh]')];
  for (const element of phrases) element.dataset.en = element.textContent;
  let lang = 'en';
  try { if (localStorage.getItem('xsleeplab_lang') === 'zh') lang = 'zh'; } catch {}
  function translate() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    for (const element of phrases) element.textContent = element.dataset[lang];
    document.title = byId('title').textContent + ' | X-Sleep Lab';
    language.textContent = lang === 'zh' ? 'EN' : '中文';
    language.lang = lang === 'zh' ? 'en' : 'zh-CN';
  }
  language.addEventListener('click', () => {
    lang = lang === 'zh' ? 'en' : 'zh';
    try { localStorage.setItem('xsleeplab_lang', lang); } catch {}
    translate();
  });
  translate();

  // Schematic traces only. No recordings, cookies or participant data are needed.
  const lines = [[], [], []];
  let seed = 482;
  const noise = () => (seed = seed * 16807 % 2147483647) / 1073741824 - 1;
  const wave = (t, f) => Math.sin(t * f * 2 * Math.PI);
  const bump = (t, center, width) => Math.exp(-(((t - center) / width) ** 2));
  for (let i = 0; i <= 800; i++) {
    const t = i / 160;
    const signals = [
      44 + 4 * wave(t, 2.7) + 3 * wave(t, 6.2) + 21 * wave(t, 12.8) * bump(t, 2.2, .47) + 3 * noise(),
      111 + 3 * wave(t, .68) - 20 * bump(t, 1.12, .27) + 15 * bump(t, 1.72, .27) +
        19 * bump(t, 3.9, .17) - 10 * bump(t, 4.2, .14) + 1.5 * noise(),
      179 + 1.6 * wave(t, 1.3) + (4 + 8 * bump(t, 3.42, .28)) * noise()
    ];
    signals.forEach((y, j) => lines[j].push((i ? 'L' : 'M') + (60 + i / 2) + ' ' + y.toFixed(1)));
  }
  ['eeg', 'eog', 'emg'].forEach((id, j) => byId(id).setAttribute('d', lines[j].join('')));
})();
