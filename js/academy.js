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
      reconnect: 'The connection was interrupted. Trying again…',
      network: 'Your device appears to be offline. We’ll check again when it reconnects.',
      directory: 'Could not read the Academy address from the lab website. Please check again.',
      changed: 'The Academy address has changed. Please check again for the current address.',
      offline: 'The lab site is available, but this browser could not reach the Academy. Try another network or check again later.'
    },
    zh: {
      checking: '正在检测学院服务…',
      ready: '学院服务已开启。',
      reconnect: '连接暂时中断，正在自动重试…',
      network: '设备似乎已断网，恢复联网后将自动检测。',
      directory: '暂时无法从官网读取学院地址，请重新检测。',
      changed: '学院地址正在更新，请稍后重新检测。',
      offline: '官网可以打开，但当前浏览器暂时连不上学院。请换个网络或稍后重新检测。'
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
    status.textContent = messages[lang][status.dataset.reason || status.dataset.state];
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

  let active, retryTimer, lastCheck = 0;
  const delays = [1200, 3200];
  function display(state, origin, reason = state) {
    status.dataset.state = state;
    status.dataset.reason = reason;
    status.textContent = messages[lang][reason];
    login.hidden = state !== 'ready';
    retry.hidden = state !== 'offline';
    if (state === 'ready') login.href = origin + '/';
    else login.removeAttribute('href');
  }
  async function read(url, mode, controller, timeout) {
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, {
        method: 'GET', cache: 'no-store', redirect: 'error', credentials: 'omit',
        referrerPolicy: 'no-referrer', signal: controller.signal, mode
      });
      if (!response.ok) throw Object.assign(Error(), { status: response.status });
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  function cancel() {
    clearTimeout(retryTimer);
    active?.abort();
    active = null;
  }
  async function check(attempt = 0) {
    cancel();
    lastCheck = Date.now();
    const controller = new AbortController();
    active = controller;
    const timeout = attempt ? 12000 : 8000;
    display('checking', null, attempt ? 'reconnect' : 'checking');
    let reason = 'directory';
    try {
      // A deployment can change during a retry. Always resolve the current
      // directory first, and never offer a stale or unverified login URL.
      const { origin, key } = await read('academy-endpoint.json?t=' + lastCheck, 'same-origin', controller, timeout);
      if (typeof origin !== 'string' || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin) ||
          new URL(origin).origin !== origin || typeof key !== 'string' || !/^[0-9a-f]{32}$/.test(key)) throw Error();
      if (active !== controller) return;
      reason = 'offline';
      const result = await read(origin + '/api/availability', 'cors', controller, timeout);
      if (result.key !== key) { reason = 'changed'; throw Error(); }
      if (result.ready !== true || controller.signal.aborted) throw Error();
      if (active === controller) display('ready', origin);
    } catch (error) {
      if (active !== controller) return;
      if (attempt < delays.length && error.status !== 429) {
        display('checking', null, 'reconnect');
        retryTimer = setTimeout(() => check(attempt + 1), delays[attempt]);
      } else display('offline', null, reason);
    }
  }
  retry.addEventListener('click', () => check());
  window.addEventListener('offline', () => { cancel(); display('offline', null, 'network'); });
  window.addEventListener('online', () => check());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || status.dataset.state === 'checking') return;
    if (Date.now() - lastCheck > (login.hidden ? 5000 : 120000)) check();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) check(); });
  check();
})();
