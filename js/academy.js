(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const status = byId('academy-status');
  const login = byId('academy-login');
  const retry = byId('academy-retry');
  const language = byId('academy-lang');
  const phrases = [...document.querySelectorAll('[data-zh]')];
  for (const element of phrases) element.dataset.en = element.textContent;
  const messages = {
    en: {
      checking: 'Checking Academy availability…',
      ready: 'The Academy is online.',
      offline: 'The beta service is unavailable. Check your connection or try again during a testing session.'
    },
    zh: {
      checking: '正在检测学院服务…',
      ready: '学院服务已开启。',
      offline: '暂时无法连接内测服务。请检查网络，或在实验室开放内测时重试。'
    }
  };
  let lang = 'en';
  try { if (localStorage.getItem('xsleeplab_lang') === 'zh') lang = 'zh'; } catch {}
  function translate() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    for (const element of phrases) element.textContent = element.dataset[lang];
    document.title = byId('title').textContent + ' | X-Sleep Lab';
    language.textContent = lang === 'zh' ? 'EN' : '中文';
    language.lang = lang === 'zh' ? 'en' : 'zh-CN';
    status.textContent = messages[lang][status.dataset.state];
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

  let active;
  function display(state, origin) {
    status.dataset.state = state;
    status.textContent = messages[lang][state];
    login.hidden = state !== 'ready';
    retry.hidden = state !== 'offline';
    if (state === 'ready') login.href = origin + '/';
    else login.removeAttribute('href');
  }
  async function read(url, mode, controller) {
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, {
        method: 'GET', cache: 'no-store', redirect: 'error', credentials: 'omit',
        referrerPolicy: 'no-referrer', signal: controller.signal, mode
      });
      if (!response.ok) throw Error();
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  async function check() {
    active?.abort();
    const controller = new AbortController();
    active = controller;
    display('checking');
    try {
      const { origin, key } = await read('academy-endpoint.json?t=' + Math.floor(Date.now() / 30000), 'same-origin', controller);
      if (typeof origin !== 'string' || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin) ||
          new URL(origin).origin !== origin || typeof key !== 'string' || !/^[0-9a-f]{32}$/.test(key)) throw Error();
      const result = await read(origin + '/api/availability', 'cors', controller);
      if (result.ready !== true || result.key !== key || controller.signal.aborted) throw Error();
      if (active === controller) display('ready', origin);
    } catch {
      if (active === controller) display('offline');
    }
  }
  retry.addEventListener('click', check);
  window.addEventListener('offline', () => { active?.abort(); display('offline'); });
  window.addEventListener('online', check);
  window.addEventListener('pageshow', event => { if (event.persisted) check(); });
  check();
})();
