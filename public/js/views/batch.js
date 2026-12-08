import { $, $$, esc, toast, errorText, stepper, stepperHtml } from '../ui.js';
import { settings, saveSettings } from '../store.js';
import { routeText } from '../render.js';
import { parseCsv, rowsToLabels } from '../csv.js';
import { printLabels } from '../print-service.js';

// Kept while switching tabs so a long list isn't lost.
const state = {
  mode: 'range',
  range: { prefix: 'A-', start: 1, end: 24, pad: 3, suffix: '', from: 'PP1-{n}', to: 'SW1-P{n}' },
  paste: '',
  labels: [],
  selected: new Set(),
};
let abort = null;

const fill = (pattern, n, num) => pattern.replaceAll('{n}', num).replaceAll('{i}', String(n));

function buildRange(r) {
  const start = Math.floor(+r.start), end = Math.floor(+r.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
  const step = start <= end ? 1 : -1;
  const out = [];
  for (let n = start; step > 0 ? n <= end : n >= end; n += step) {
    if (out.length >= 500) break;
    const num = String(n).padStart(Math.max(0, +r.pad || 0), '0');
    out.push({ cableId: `${r.prefix}${num}${r.suffix}`, from: fill(r.from, n, num), to: fill(r.to, n, num), note: '' });
  }
  return out;
}

export function mount(el) {
  el.innerHTML = `
  <section class="card">
    <div class="seg" id="mode">
      <button type="button" data-v="range">Number range</button>
      <button type="button" data-v="paste">List / CSV</button>
    </div>
    <div id="rangeBox">
      <div class="row">
        <div><label class="f" for="prefix">Prefix</label><input id="prefix" autocapitalize="characters"></div>
        <div><label class="f" for="suffix">Suffix</label><input id="suffix" autocapitalize="characters"></div>
      </div>
      <div class="row">
        <div><label class="f" for="start">From #</label><input id="start" type="number" inputmode="numeric"></div>
        <div><label class="f" for="end">To #</label><input id="end" type="number" inputmode="numeric"></div>
        <div><label class="f" for="pad">Digits</label><input id="pad" type="number" inputmode="numeric" min="0" max="6"></div>
      </div>
      <div class="row">
        <div><label class="f" for="rfrom">From (pattern)</label><input id="rfrom" placeholder="PP1-{n}"></div>
        <div><label class="f" for="rto">To (pattern)</label><input id="rto" placeholder="SW1-P{n}"></div>
      </div>
      <p class="hint"><b>{n}</b> = the number (with digits), <b>{i}</b> = plain number. Leave empty if not needed. Max 500 labels.</p>
    </div>
    <div id="pasteBox" hidden>
      <label class="f" for="paste">One label per line: <b>ID, from, to, note</b></label>
      <textarea id="paste" rows="6" placeholder="A-001, PP1-01, SW1-P01&#10;A-002, PP1-02, SW1-P02"></textarea>
      <label class="btn secondary" style="cursor:pointer">Import CSV file<input id="file" type="file" accept=".csv,.txt,text/csv,text/plain" hidden></label>
      <p class="hint">A header row (id, from, to, note) is recognised automatically. Comma, semicolon or tab separated.</p>
    </div>
  </section>

  <section class="card">
    <div class="row" style="align-items:center">
      <h2 style="margin:0" id="countTitle"></h2>
      <div class="btns" style="flex:none"><button class="btn small secondary" id="selAll" type="button">All</button><button class="btn small secondary" id="selNone" type="button">None</button></div>
    </div>
    <ul class="list" id="list"></ul>
  </section>

  <section class="card">
    <div class="row" style="align-items:center">
      <div><b>Copies of each</b><p class="hint">2 = one for each cable end</p></div>
      <div style="flex:none;width:150px">${stepperHtml('copies', settings.copies, 1, 50)}</div>
    </div>
    <button class="btn" id="print" type="button"></button>
    <button class="btn danger" id="stop" type="button" hidden>Stop</button>
    <div class="progress" id="prog" hidden><div></div></div>
  </section>`;

  const r = state.range;
  const bind = { prefix: 'prefix', suffix: 'suffix', start: 'start', end: 'end', pad: 'pad', rfrom: 'from', rto: 'to' };
  for (const [id, key] of Object.entries(bind)) {
    const input = $(`#${id}`, el);
    input.value = r[key];
    input.addEventListener('input', () => { r[key] = input.value; rebuild(); });
  }
  const paste = $('#paste', el);
  paste.value = state.paste;
  paste.addEventListener('input', () => { state.paste = paste.value; rebuild(); });
  $('#file', el).onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    paste.value = state.paste = await f.text();
    e.target.value = '';
    rebuild();
    toast(`Imported ${state.labels.length} labels`, 'ok');
  };
  $$('#mode button', el).forEach(b => b.onclick = () => { state.mode = b.dataset.v; rebuild(); });
  $('#selAll', el).onclick = () => { state.labels.forEach((_, i) => state.selected.add(i)); renderList(); };
  $('#selNone', el).onclick = () => { state.selected.clear(); renderList(); };
  stepper(el, input => { saveSettings({ copies: +input.value }); renderList(); });

  function rebuild() {
    $$('#mode button', el).forEach(b => b.classList.toggle('on', b.dataset.v === state.mode));
    $('#rangeBox', el).hidden = state.mode !== 'range';
    $('#pasteBox', el).hidden = state.mode !== 'paste';
    state.labels = state.mode === 'range' ? buildRange(r) : rowsToLabels(parseCsv(state.paste));
    state.selected = new Set(state.labels.map((_, i) => i));
    renderList();
  }

  function renderList() {
    const ul = $('#list', el);
    ul.innerHTML = state.labels.length
      ? state.labels.map((l, i) => `
        <li><input type="checkbox" data-i="${i}" ${state.selected.has(i) ? 'checked' : ''} style="width:22px;height:22px">
          <div class="main"><div class="id">${esc(l.cableId || '—')}</div><div class="sub">${esc(routeText(l) || '—')}${l.note ? ' · ' + esc(l.note) : ''}</div></div></li>`).join('')
      : `<li class="empty">No labels yet</li>`;
    $$('input[data-i]', ul).forEach(cb => cb.onchange = () => {
      cb.checked ? state.selected.add(+cb.dataset.i) : state.selected.delete(+cb.dataset.i);
      updateCount();
    });
    updateCount();
  }

  function updateCount() {
    const n = state.selected.size;
    $('#countTitle', el).textContent = `${n} of ${state.labels.length} selected`;
    const btn = $('#print', el);
    if (!abort) btn.textContent = `Print ${n * settings.copies} label${n * settings.copies === 1 ? '' : 's'}`;
    btn.disabled = !n || !!abort;
  }

  $('#print', el).onclick = async () => {
    const picked = state.labels.filter((_, i) => state.selected.has(i));
    if (!picked.length) return;
    const btn = $('#print', el), stop = $('#stop', el), prog = $('#prog', el), bar = $('div', prog);
    abort = new AbortController();
    btn.disabled = true; stop.hidden = false; prog.hidden = false; bar.style.width = '0';
    btn.textContent = `Printing 0 / ${picked.length}…`;
    try {
      const done = await printLabels(picked, settings.copies, {
        signal: abort.signal,
        onProgress: (d, t) => { btn.textContent = `Printing ${d} / ${t}…`; bar.style.width = `${(d / t) * 100}%`; },
      });
      toast(done === picked.length ? `Printed ${done} labels` : `Stopped after ${done} labels`, done === picked.length ? 'ok' : '');
    } catch (e) {
      if (e.name !== 'NotFoundError') toast(errorText(e), 'err');
    } finally {
      abort = null; stop.hidden = true;
      setTimeout(() => { prog.hidden = true; }, 1500);
      updateCount();
    }
  };
  $('#stop', el).onclick = () => abort?.abort();

  rebuild();
}
