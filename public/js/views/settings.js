import { $, $$, esc, toast, errorText } from '../ui.js';
import { settings, saveSettings, DEFAULTS, PRESET_KEYS, draft } from '../store.js';
import { printer, BlePrinter, connect, calibrate, feed, selfTest } from '../print-service.js';
import { renderLabel, qrText, DPMM } from '../render.js';
import { encodeQr } from '../qr.js';

/** One-line status under the QR settings: content, size and whether it will scan reliably. */
function qrInfo() {
  if (!settings.qrEnabled) return '';
  if (settings.layout === 'wrap') return 'QR codes are not printed on the Wrap layout.';
  const text = qrText(draft, settings);
  if (!text) return 'Nothing to encode yet (empty cable ID — or choose other QR content).';
  let qr;
  try { qr = encodeQr(text, settings.qrEcc); } catch { return 'Too much text for a QR code on this label — shorten the content.'; }
  // Approximate side available: label height minus padding (or the fixed size)
  const avail = +settings.qrSize > 0 ? settings.qrSize * DPMM
    : Math.min(settings.heightMm, settings.qrOnly ? settings.widthMm : settings.heightMm) * DPMM * 0.88;
  const dots = Math.floor(avail / (qr.size + 4));
  const warn = dots < 2 ? ' ⚠ Too small to scan reliably — make the label/QR bigger or use less text.' : '';
  return `Encodes "${text.length > 40 ? text.slice(0, 40) + '…' : text}" · ${qr.size}×${qr.size} modules · ${(dots / DPMM).toFixed(2)} mm per module.${warn}`;
}

const weights = () => '<option value="400">Normal</option><option value="700">Bold</option><option value="900">Extra bold</option>';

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

  <section class="card" id="textCard">
    <h2>Text &amp; layout</h2>
    <div class="seg" data-seg="layout"><button type="button" data-v="standard">Standard</button><button type="button" data-v="flag">Flag</button><button type="button" data-v="wrap">Wrap</button></div>
    <div class="preview-wrap" style="margin-top:10px"><canvas class="preview" id="tpv"></canvas></div>
    <p class="hint" style="text-align:center">Preview uses the label from the Print screen</p>

    <div class="row">
      ${num('idSize', 'ID size (mm, 0 = auto)', 0.5, 'min="0" max="40"')}
      <div><label class="f" for="idWeight">ID weight</label><select id="idWeight" data-key="idWeight">${weights()}</select></div>
    </div>
    <div class="row">
      ${num('detailSize', 'From/to size (mm, 0 = auto)', 0.5, 'min="0" max="20"')}
      <div><label class="f" for="detailWeight">From/to weight</label><select id="detailWeight" data-key="detailWeight">${weights()}</select></div>
    </div>
    <div class="row">
      ${num('noteSize', 'Note size (mm, 0 = auto)', 0.5, 'min="0" max="20"')}
      <div><label class="f" for="noteWeight">Note weight</label><select id="noteWeight" data-key="noteWeight">${weights()}</select></div>
    </div>
    <label class="f">Horizontal position</label>
    <div class="seg" data-seg="textAlign"><button type="button" data-v="left">Left</button><button type="button" data-v="center">Center</button><button type="button" data-v="right">Right</button></div>
    <label class="f">Vertical position</label>
    <div class="seg" data-seg="textValign"><button type="button" data-v="top">Top</button><button type="button" data-v="middle">Middle</button><button type="button" data-v="bottom">Bottom</button></div>
    <label class="f" for="textRotation">Text direction</label>
    <select id="textRotation" data-key="textRotation" data-num>
      <option value="0">Normal (0°)</option><option value="90">Rotated right (90°)</option>
      <option value="180">Upside down (180°)</option><option value="270">Rotated left (270°)</option>
    </select>
    <label class="f">Long text</label>
    <div class="seg" data-seg="textFit"><button type="button" data-v="wrap">New lines (keep size)</button><button type="button" data-v="shrink">Shrink to one line</button></div>
    <p class="hint">With a fixed size, text that needs more lines than fit on the label is cut off — check the preview.</p>

    <div id="flagBox">
      <h2 style="margin-top:16px">Flag options</h2>
      <label class="f">Halves</label>
      <div class="seg" data-seg="flagAxis"><button type="button" data-v="side">Left | Right</button><button type="button" data-v="ends">Top | Bottom (paper ends)</button></div>
      <label class="f">Text in each half</label>
      <div class="seg" data-seg="flagPosition"><button type="button" data-v="center">Centered</button><button type="button" data-v="outer">At the outer ends</button></div>
      <label class="toggle"><span>Second half upside down</span><input type="checkbox" id="flagFlip" data-key="flagFlip"></label>
      ${num('flagWrapMm', 'Blank zone around the cable (mm)', 0.5, 'min="0" max="60"')}
      <p class="hint">Tip: for IDs at both ends of the paper, one upside down: Top | Bottom + At the outer ends + Second half upside down.</p>
    </div>

    <h2 style="margin-top:16px">QR code</h2>
    <label class="toggle"><span>Add a QR code</span><input type="checkbox" id="qrEnabled"></label>
    <div id="qrBox">
      <label class="toggle"><span>QR code only (hide the text)</span><input type="checkbox" id="qrOnly"></label>
      <label class="f" for="qrContent">QR contains</label>
      <select id="qrContent" data-key="qrContent">
        <option value="id">Cable ID only</option>
        <option value="details">ID, from → to and note</option>
        <option value="custom">Custom text / link…</option>
      </select>
      <div id="qrTplBox"><label class="f" for="qrTemplate">Custom content</label>
        <input id="qrTemplate" data-key="qrTemplate" autocomplete="off" autocapitalize="off" placeholder="https://inventory.example/cable/{id}">
        <p class="hint">Placeholders: {id} {from} {to} {note}</p></div>
      <div id="qrPosBox"><label class="f">QR position (next to the text)</label>
      <div class="seg" data-seg="qrPosition"><button type="button" data-v="left">Left</button><button type="button" data-v="right">Right</button></div></div>
      <div class="row">
        ${num('qrSize', 'QR size (mm, 0 = auto)', 0.5, 'min="0" max="60"')}
        <div><label class="f" for="qrEcc">Damage tolerance</label><select id="qrEcc" data-key="qrEcc">
          <option value="L">Low (smallest)</option><option value="M">Medium</option><option value="Q">High</option><option value="H">Highest</option></select></div>
      </div>
      <p class="hint" id="qrInfo"></p>
    </div>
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

  // Simple bound fields (every change refreshes the text preview)
  for (const id of ['widthMm', 'heightMm', 'gapMm', 'density', 'speed', 'offsetX', 'offsetY', 'chunk', 'delay', 'idSize', 'detailSize', 'noteSize', 'flagWrapMm', 'qrSize']) {
    $(`#${id}`, el).addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      if (Number.isFinite(v)) { saveSettings({ [id]: v }); preview(); }
    });
    $(`#${id}`, el).addEventListener('change', e => { if (!Number.isFinite(parseFloat(e.target.value))) e.target.value = settings[id]; });
  }
  const tpl = $('#qrTemplate', el);
  tpl.value = settings.qrTemplate;
  tpl.addEventListener('input', () => { saveSettings({ qrTemplate: tpl.value }); preview(); });
  for (const id of ['rotate', 'border', 'invert', 'flagFlip', 'qrEnabled', 'qrOnly']) {
    const cb = $(`#${id}`, el);
    cb.checked = !!settings[id];
    cb.onchange = () => { saveSettings({ [id]: cb.checked }); preview(); };
  }
  for (const sel of $$('select[data-key]', el)) {
    const key = sel.dataset.key;
    sel.value = String(settings[key]);
    sel.onchange = () => { saveSettings({ [key]: 'num' in sel.dataset ? +sel.value : sel.value }); preview(); };
  }
  for (const seg of $$('[data-seg]', el)) {
    const key = seg.dataset.seg;
    $$('button', seg).forEach(b => b.onclick = () => { saveSettings({ [key]: b.dataset.v }); preview(); });
  }
  function preview() {
    for (const seg of $$('[data-seg]', el)) $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.v === String(settings[seg.dataset.seg])));
    $('#flagBox', el).hidden = settings.layout !== 'flag';
    $('#qrBox', el).hidden = !settings.qrEnabled;
    $('#qrTplBox', el).hidden = settings.qrContent !== 'custom';
    $('#qrPosBox', el).hidden = !!settings.qrOnly;
    $('#qrInfo', el).textContent = qrInfo();
    const cv = $('#tpv', el);
    renderLabel(cv, draft, settings);
    cv.style.width = Math.min(cv.width * 1.6, el.clientWidth - 56) + 'px';
  }
  preview();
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
    saveSettings(Object.fromEntries(PRESET_KEYS.filter(k => k in p).map(k => [k, p[k]])));
    toast(`Using ${p.name} — calibrate if you changed rolls`);
    mount(el);
  };
  $('#savePreset', el).onclick = () => {
    const name = prompt('Name for this label size', `${settings.widthMm} × ${settings.heightMm} mm ${settings.layout}`);
    if (!name) return;
    const p = { name, ...Object.fromEntries(PRESET_KEYS.map(k => [k, settings[k]])) };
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
