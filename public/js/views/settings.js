import { $, $$, esc, toast, errorText } from '../ui.js';
import { settings, saveSettings, DEFAULTS } from '../store.js';
import { printer, BlePrinter, connect, calibrate, feed, selfTest } from '../print-service.js';

const num = (id, label, step = 1, extra = '') =>
  `<div><label class="f" for="${id}">${label}</label><input id="${id}" type="number" inputmode="decimal" step="${step}" ${extra} value="${esc(settings[id])}"></div>`;

export function mount(el) {
  unmount(); // re-mount (e.g. after choosing a preset) must not stack listeners
  el.innerHTML = `
  <section class="card">
    <h2>Printer</h2>
    <p id="pstate" class="hint"></p>
    <div class="btns"><button class="btn" id="connect" type="button"></button><button class="btn secondary" id="disconnect" type="button">Disconnect</button></div>
    <div id="chanBox" hidden><label class="f" for="channel">Data channel</label><select id="channel"></select>
      <p class="hint">Change only if the printer connects but doesn't print.</p></div>
  </section>

  <section class="card">
    <h2>Label stock</h2>
    <label class="f" for="preset">Saved sizes</label>
    <div class="row"><select id="preset"></select><button class="btn small secondary" id="savePreset" type="button" style="flex:none">Save current</button><button class="btn small danger" id="delPreset" type="button" style="flex:none">✕</button></div>
    <div class="row">${num('widthMm', 'Width (mm)', 0.5, 'min="10" max="110"')}${num('heightMm', 'Height (mm)', 0.5, 'min="5" max="300"')}${num('gapMm', 'Gap (mm)', 0.5, 'min="0" max="20"')}</div>
    <label class="f" for="media">Paper type</label>
    <select id="media">
      <option value="gap">Labels with gaps between them</option>
      <option value="continuous">Continuous roll (no gaps)</option>
      <option value="bline">Black mark on the back</option>
    </select>
    <div class="btns"><button class="btn secondary" id="calibrate" type="button">Calibrate gap sensor</button><button class="btn secondary" id="feed" type="button">Feed one label</button></div>
    <p class="hint">After loading a new roll or changing size: calibrate once (the printer feeds a few labels).</p>
  </section>

  <section class="card">
    <h2>Print quality &amp; position</h2>
    <div class="row">${num('density', 'Darkness (0–15)', 1, 'min="0" max="15"')}${num('speed', 'Speed (1–6)', 1, 'min="1" max="6"')}</div>
    <div class="row">${num('offsetX', 'Shift right (mm)', 0.5)}${num('offsetY', 'Shift down (mm)', 0.5)}</div>
    <label class="toggle"><span>Rotate 180°</span><input type="checkbox" id="rotate"></label>
    <label class="toggle"><span>Print a border</span><input type="checkbox" id="border"></label>
    <label class="toggle"><span>Invert (if black/white come out reversed)</span><input type="checkbox" id="invert"></label>
  </section>

  <section class="card">
    <details><summary>Advanced</summary>
      <div class="row">${num('chunk', 'Chunk size (bytes)', 1, 'min="20" max="512"')}${num('delay', 'Delay per chunk (ms)', 1, 'min="0" max="200"')}</div>
      <p class="hint">If prints are garbled or stop half-way, lower the chunk size to 20 and raise the delay.</p>
      <label class="f" for="extraService">Extra Bluetooth service UUID</label>
      <input id="extraService" placeholder="only if the printer isn't detected" value="${esc(settings.extraService)}">
      <button class="btn secondary" id="selftest" type="button">Print self-test page</button>
      <a class="btn secondary" href="test.html" style="text-decoration:none">Open diagnostics page</a>
      <button class="btn danger" id="reset" type="button">Reset settings</button>
    </details>
  </section>
  <p class="hint" style="text-align:center">Cable Labels · data is stored only on this phone</p>`;

  // Simple bound fields
  for (const id of ['widthMm', 'heightMm', 'gapMm', 'density', 'speed', 'offsetX', 'offsetY', 'chunk', 'delay']) {
    $(`#${id}`, el).addEventListener('change', e => {
      const v = parseFloat(e.target.value);
      if (Number.isFinite(v)) saveSettings({ [id]: v }); else e.target.value = settings[id];
    });
  }
  for (const id of ['rotate', 'border', 'invert']) {
    const cb = $(`#${id}`, el);
    cb.checked = !!settings[id];
    cb.onchange = () => saveSettings({ [id]: cb.checked });
  }
  const media = $('#media', el);
  media.value = settings.media;
  media.onchange = () => saveSettings({ media: media.value });
  $('#extraService', el).onchange = e => saveSettings({ extraService: e.target.value.trim() });

  // Presets
  const presetSel = $('#preset', el);
  function renderPresets() {
    presetSel.innerHTML = `<option value="">— choose —</option>` +
      settings.presets.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('');
  }
  presetSel.onchange = () => {
    const p = settings.presets[+presetSel.value];
    if (!p) return;
    saveSettings({ widthMm: p.widthMm, heightMm: p.heightMm, gapMm: p.gapMm, media: p.media, layout: p.layout });
    toast(`Using ${p.name} — calibrate if you changed rolls`);
    mount(el);
  };
  $('#savePreset', el).onclick = () => {
    const name = prompt('Name for this label size', `${settings.widthMm} × ${settings.heightMm} mm ${settings.layout}`);
    if (!name) return;
    const p = { name, widthMm: settings.widthMm, heightMm: settings.heightMm, gapMm: settings.gapMm, media: settings.media, layout: settings.layout };
    saveSettings({ presets: [...settings.presets.filter(x => x.name !== name), p] });
    renderPresets();
    toast('Saved', 'ok');
  };
  $('#delPreset', el).onclick = () => {
    const i = +presetSel.value;
    if (presetSel.value === '' || !settings.presets[i]) return toast('Choose a saved size first');
    saveSettings({ presets: settings.presets.filter((_, j) => j !== i) });
    renderPresets();
  };
  renderPresets();

  // Printer section
  const chanSel = $('#channel', el);
  function renderPrinter() {
    const st = printer.state;
    $('#pstate', el).textContent = !BlePrinter.supported
      ? 'Bluetooth is not available in this browser (Android: Chrome · iPhone: Bluefy).'
      : st === 'connected' ? `Connected to ${printer.name}` : st === 'connecting' ? 'Connecting…' : 'Not connected';
    $('#connect', el).textContent = st === 'connected' ? 'Change printer' : 'Connect';
    $('#connect', el).disabled = !BlePrinter.supported || st === 'connecting';
    $('#disconnect', el).hidden = st !== 'connected';
    $('#chanBox', el).hidden = !(st === 'connected' && printer.channels.length > 1);
    chanSel.innerHTML = printer.channels.map(c =>
      `<option value="${c.uuid}" ${c === printer.channel ? 'selected' : ''}>${c.service.uuid.slice(4, 8)} / ${c.uuid.slice(4, 8)}${c.properties.writeWithoutResponse ? ' (fast)' : ''}</option>`).join('');
  }
  printer.addEventListener('change', renderPrinter);
  unmount = () => printer.removeEventListener('change', renderPrinter);
  chanSel.onchange = () => { printer.selectChannel(chanSel.value); saveSettings({ channel: chanSel.value }); };
  $('#connect', el).onclick = async () => {
    try { if (printer.state === 'connected') printer.disconnect(); await connect(); toast(`Connected to ${printer.name}`, 'ok'); }
    catch (e) { if (e.name !== 'NotFoundError') toast(errorText(e), 'err'); }
  };
  $('#disconnect', el).onclick = () => printer.disconnect();
  renderPrinter();

  const action = (id, fn, msg) => $(`#${id}`, el).onclick = async () => {
    try { await fn(); toast(msg, 'ok'); } catch (e) { if (e.name !== 'NotFoundError') toast(errorText(e), 'err'); }
  };
  action('calibrate', calibrate, 'Calibrating…');
  action('feed', feed, 'Feeding one label');
  action('selftest', selfTest, 'Printing self-test');

  $('#reset', el).onclick = () => {
    if (!confirm('Reset all settings to defaults? Print history is kept.')) return;
    saveSettings(structuredClone(DEFAULTS));
    mount(el);
  };
}

export let unmount = () => {};
