import { $, $$, esc, toast, errorText, stepper, stepperHtml } from '../ui.js';
import { settings, saveSettings, draft, saveDraft } from '../store.js';
import { renderLabel, nextId, labelName, qrText } from '../render.js';
import { printLabels, shareImage } from '../print-service.js';

const LAYOUTS = [['standard', 'Standard'], ['flag', 'Flag'], ['wrap', 'Wrap']];

export function mount(el, params) {
  if (params?.label) { Object.assign(draft, params.label); saveDraft(); }

  el.innerHTML = `
  <section class="card">
    <label class="f" for="cid">Cable ID <small>(optional)</small></label>
    <div class="row" style="align-items:center">
      <input id="cid" class="big" autocomplete="off" autocapitalize="characters" value="${esc(draft.cableId)}">
      <div class="btns" style="flex:none">
        <button class="btn small secondary" id="dec" type="button" aria-label="Previous ID">−1</button>
        <button class="btn small secondary" id="inc" type="button" aria-label="Next ID">+1</button>
      </div>
    </div>
    <div class="row" style="align-items:flex-end">
      <div><label class="f" for="from">From</label><input id="from" autocomplete="off" placeholder="e.g. PP1-12" value="${esc(draft.from)}"></div>
      <button class="btn small secondary" id="swap" type="button" style="flex:none;height:46px" aria-label="Swap from and to">⇄</button>
      <div><label class="f" for="to">To</label><input id="to" autocomplete="off" placeholder="e.g. SW2-P24" value="${esc(draft.to)}"></div>
      <button class="btn small secondary boldbtn" id="boldDetail" type="button" style="flex:none;height:46px" aria-label="Bold from/to" aria-pressed="false">B</button>
    </div>
    <label class="f" for="note">Note (optional)</label>
    <div class="row">
      <input id="note" autocomplete="off" placeholder="e.g. VLAN 20 · Cat6" value="${esc(draft.note)}">
      <button class="btn small secondary boldbtn" id="boldNote" type="button" style="flex:none;height:46px" aria-label="Bold note" aria-pressed="false">B</button>
    </div>
  </section>

  <section class="card">
    <div class="seg" id="layout">${LAYOUTS.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>
    <p class="hint" id="layoutHint"></p>
    <label class="f">QR code <small>(content &amp; size in Settings)</small></label>
    <div class="seg" id="qrMode"><button type="button" data-v="off">No QR</button><button type="button" data-v="text">QR + text</button><button type="button" data-v="only">QR only</button></div>
    <div class="preview-wrap" style="margin-top:10px"><canvas class="preview" id="pv"></canvas></div>
    <p class="hint" style="text-align:center">${settings.widthMm} × ${settings.heightMm} mm · <a href="#settings" id="sizeLink">size &amp; text settings</a></p>
  </section>

  <section class="card">
    <div class="row" style="align-items:center">
      <div><b>Copies</b><p class="hint">2 = one for each end of the cable</p></div>
      <div style="flex:none;width:150px">${stepperHtml('copies', settings.copies, 1, 50)}</div>
    </div>
    <label class="toggle"><span>Go to next ID after printing</span><input type="checkbox" id="auto" ${settings.autoIncrement ? 'checked' : ''}></label>
    <button class="btn" id="print" type="button">Print</button>
    <button class="btn secondary" id="share" type="button">Share as image</button>
  </section>`;

  const pv = $('#pv', el);
  const fields = ['cid', 'from', 'to', 'note'];
  const BOLD = [['#boldDetail', 'detailWeight'], ['#boldNote', 'noteWeight']];
  const label = () => ({ cableId: $('#cid', el).value.trim(), from: $('#from', el).value.trim(), to: $('#to', el).value.trim(), note: $('#note', el).value.trim() });
  const HINTS = {
    standard: 'One block of text on the label.',
    flag: 'Text on both halves — fold the middle around the cable so the two halves stick together. Text position/direction: Settings → Text & layout.',
    wrap: 'Text repeated in rows — wrap the label around the cable, readable from any side.',
  };

  function refresh() {
    const l = label();
    Object.assign(draft, l); saveDraft();
    renderLabel(pv, l, settings);
    pv.style.width = Math.min(pv.width * 1.6, el.clientWidth - 56) + 'px';
    $$('#layout button', el).forEach(b => b.classList.toggle('on', b.dataset.v === settings.layout));
    const mode = !settings.qrEnabled ? 'off' : settings.qrOnly ? 'only' : 'text';
    $$('#qrMode button', el).forEach(b => b.classList.toggle('on', b.dataset.v === mode));
    for (const [id, key] of BOLD) {
      const on = +settings[key] >= 700;
      $(id, el).classList.toggle('on', on);
      $(id, el).setAttribute('aria-pressed', on);
    }
    $('#layoutHint', el).textContent = HINTS[settings.layout] || '';
    $('#print', el).textContent = `Print ${settings.copies} label${settings.copies > 1 ? 's' : ''}`;
  }

  fields.forEach(id => $(`#${id}`, el).addEventListener('input', refresh));
  $$('#layout button', el).forEach(b => b.onclick = () => { saveSettings({ layout: b.dataset.v }); refresh(); });
  $('#inc', el).onclick = () => { $('#cid', el).value = nextId($('#cid', el).value); refresh(); };
  $('#dec', el).onclick = () => { $('#cid', el).value = prevId($('#cid', el).value); refresh(); };
  for (const [id, key] of BOLD) $(id, el).onclick = () => { saveSettings({ [key]: +settings[key] >= 700 ? '400' : '700' }); refresh(); };
  $('#swap', el).onclick = () => { const f = $('#from', el), t = $('#to', el); [f.value, t.value] = [t.value, f.value]; refresh(); };
  $$('#qrMode button', el).forEach(b => b.onclick = () => {
    saveSettings({ qrEnabled: b.dataset.v !== 'off', qrOnly: b.dataset.v === 'only' });
    refresh();
  });
  $('#auto', el).onchange =e => saveSettings({ autoIncrement: e.target.checked });
  $('#sizeLink', el).onclick = e => { e.preventDefault(); dispatchEvent(new CustomEvent('app:go', { detail: { tab: 'settings' } })); };
  stepper(el, input => { saveSettings({ copies: +input.value }); refresh(); });

  $('#print', el).onclick = async () => {
    const l = label();
    const qrOnly = settings.qrEnabled && settings.qrOnly;
    if (qrOnly ? !qrText(l, settings) : !(l.cableId || l.from || l.to || l.note)) {
      toast(qrOnly ? 'Nothing to put in the QR code' : 'Enter a cable ID, from/to or a note', 'err');
      $('#cid', el).focus();
      return;
    }
    const btn = $('#print', el);
    btn.disabled = true; btn.textContent = 'Printing…';
    try {
      await printLabels([l], settings.copies);
      toast(`Printed ${labelName(l)}`, 'ok');
      if (settings.autoIncrement && l.cableId) $('#cid', el).value = nextId(l.cableId);
    } catch (e) {
      if (e.name !== 'NotFoundError') toast(errorText(e), 'err');
    } finally {
      btn.disabled = false; refresh();
    }
  };
  $('#share', el).onclick = () => shareImage(label()).catch(e => toast(errorText(e), 'err'));

  refresh();
}

function prevId(id) {
  const m = /(\d+)(?!.*\d)/.exec(id || '');
  if (!m || +m[1] === 0) return id;
  const n = String(+m[1] - 1).padStart(m[1].length, '0');
  return id.slice(0, m.index) + n + id.slice(m.index + m[1].length);
}
