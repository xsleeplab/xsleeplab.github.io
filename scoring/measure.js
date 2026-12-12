// Two temporal cursors. Read the samples already supplied to the viewer, never
// the pixel envelope, display gain, or the voltage inferred from mouse height.
(() => {
  'use strict';
  const panel = document.getElementById('measure-panel');
  if (!panel) return;
  const controls = document.createElement('div');
  const toggle = document.createElement('button'), clear = document.createElement('button');
  const result = document.createElement('span'), note = document.createElement('p');
  controls.className = 'toolbar context-buttons';
  toggle.type = clear.type = 'button';
  toggle.className = clear.className = 'quiet';
  clear.textContent = '清除';
  result.setAttribute('role', 'status');
  note.className = 'secondary';
  note.textContent = '按点击时间取最近的真实样本，建议放大至 5 s。两点电位差未必是单个慢波的峰峰值，不能单凭此值分期。';
  controls.append(toggle, clear, result);
  panel.append(controls, note);
  let view = null, active = false, picks = [];
  const markers = ['A', 'B'].map((label, i) => {
    const marker = document.createElement('span');
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = label;
    Object.assign(marker.style, {
      position: 'absolute', pointerEvents: 'none', borderLeft: '2px solid',
      font: 'bold 11px system-ui', paddingLeft: '2px'
    });
    return marker;
  });

  function update(message) {
    toggle.setAttribute('aria-pressed', String(active));
    toggle.textContent = active ? '退出测量' : '测量 EEG 两点';
    clear.hidden = note.hidden = !active;
    clear.disabled = !picks.length;
    if (view) view.canvas.style.cursor = active ? 'crosshair' : '';
    markers.forEach((marker, i) => {
      const point = picks[i];
      if (!point) { marker.remove(); return; }
      const {left, plotW, start, zoom, width, top, rowH, canvas} = view;
      marker.style.color = view.dark ? (i ? '#ffbc8b' : '#5dfff3') : (i ? '#8b3a0c' : '#00676a');
      marker.style.textShadow = view.dark ? '0 0 3px #14212a, 0 0 3px #14212a' : '0 0 3px white, 0 0 3px white';
      marker.style.left = ((left + (point.time - start) * plotW / zoom) / width * 100) + '%';
      marker.style.top = (top + rowH * point.row + 2) + 'px';
      marker.style.height = (rowH - 4) + 'px';
      canvas.parentElement.append(marker);
    });
    if (!active) { result.textContent = ''; return; }
    if (message) { result.textContent = message; return; }
    const [a, b] = picks;
    if (!a) { result.textContent = '在同一行 EEG 波形上依次点选 A、B 两个时点。'; return; }
    const stamp = p => (p.time + view.origin).toFixed(3) + ' s';
    const first = view.channels[a.row].name + ' · A ' + stamp(a);
    result.textContent = !b ? first + ' · 请在同一行选择 B 点。' :
      first + ' · B ' + stamp(b) + ' · 间隔 ' + Math.abs(a.time - b.time).toFixed(3) +
      ' s · 电位差 ' + Math.abs(a.value - b.value).toFixed(1) + ' μV';
  }

  function select(event) {
    if (!active || !view || view.canvas.hidden) return;
    const {canvas, width, height, channels, top, rowH, left, plotW, start, zoom} = view;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || plotW <= 0) return;
    // CSS pixels, even when the backing canvas is rendered at 2x or 3x.
    const x = (event.clientX - rect.left) * width / rect.width;
    const y = (event.clientY - rect.top) * height / rect.height;
    const row = Math.floor((y - top) / rowH), channel = channels[row];
    if (x < left || x > left + plotW || !channel) return;
    const name = String(channel.name).trim().toUpperCase();
    if (/EOG|ROC|LOC|EMG|CHIN|ECG|EKG/.test(name) ||
        !/EEG|(?:^|[ _])(?:FP|F|C|T|P|O)[Z0-9]+(?:$|[ _-])/.test(name)) {
      update('仅支持 EEG 行，请在脑电波形上点选。');
      return;
    }
    if (picks.length === 1 && row !== picks[0].row) {
      update('请回到 ' + channels[picks[0].row].name + ' 行选择 B 点，或清除后重选。');
      return;
    }
    const {values, fs, unit} = channel;
    if (!Number.isFinite(fs) || fs <= 0 || !values?.length || !/^[uµμ]V$/.test(unit)) {
      update('缺少有效采样率、微伏单位或波形，无法测量。');
      return;
    }
    const time = start + (x - left) * zoom / plotW;
    // The right edge of the final 30 s window has no sample at exactly 30 s.
    const nearest = Math.round(time * fs);
    const index = nearest === values.length && values.length === (start + zoom) * fs
      ? values.length - 1 : nearest;
    const value = values[index];
    if (!Number.isFinite(value)) { update('此处缺少有效样本，请重新点选。'); return; }
    if (picks.length === 1 && picks[0].index === index) {
      update('两点落在同一个样本上，请换一个时点。');
      return;
    }
    if (picks.length === 2) picks = [];
    picks.push({row, index, time: index / fs, value});
    update();
  }

  function toggleMeasurement() {
    if (!view || panel.hidden || view.canvas.hidden) return;
    active = !active;
    picks = [];
    update();
  }
  toggle.addEventListener('click', toggleMeasurement);
  clear.addEventListener('click', () => { picks = []; update(); });

  function reset() {
    active = false;
    picks = [];
    update();
    view?.canvas.removeEventListener('click', select);
    view = null;
    panel.hidden = true;
  }
  function render(next) {
    if (view?.canvas !== next.canvas) {
      reset();
      next.canvas.addEventListener('click', select);
    }
    if (!view || ['channels', 'origin', 'start', 'zoom'].some(key => next[key] !== view[key])) picks = [];
    view = next;
    panel.hidden = false;
    update();
  }
  reset();
  window.academyMeasure = {render, reset, toggle: toggleMeasurement};
})();
