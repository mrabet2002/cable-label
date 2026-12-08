import { $, $$, esc, toast, errorText } from '../ui.js';
import { history, settings } from '../store.js';
import { routeText, labelName } from '../render.js';
import { toCsv } from '../csv.js';
import { printLabels } from '../print-service.js';

let query = '';

export function mount(el) {
  el.innerHTML = `
  <section class="card">
    <input id="q" type="search" placeholder="Search ID, from, to, note…" value="${esc(query)}">
    <div class="btns" style="margin-top:10px">
      <button class="btn small secondary" id="export" type="button">Export CSV</button>
      <button class="btn small danger" id="clear" type="button">Clear all</button>
    </div>
  </section>
  <section class="card"><p class="count" id="count"></p><ul class="list" id="list"></ul></section>`;

  const q = $('#q', el);
  q.addEventListener('input', () => { query = q.value; render(); });

  function filtered() {
    const s = query.trim().toLowerCase();
    const all = history.all();
    return s ? all.filter(h => [h.cableId, h.from, h.to, h.note].some(v => (v || '').toLowerCase().includes(s))) : all;
  }

  function render() {
    const items = filtered();
    $('#count', el).textContent = `${items.length} printed label${items.length === 1 ? '' : 's'}`;
    const shown = items.slice(0, 300);
    $('#list', el).innerHTML = shown.length ? shown.map(h => `
      <li data-id="${esc(h.id)}">
        <div class="main">
          <div class="id">${esc(h.cableId || '—')}</div>
          <div class="sub">${esc(routeText(h) || '—')}${h.note ? ' · ' + esc(h.note) : ''}</div>
          <div class="sub">${new Date(h.printedAt).toLocaleString()} · ×${h.copies}</div>
        </div>
        <button class="icon-btn" data-act="reprint" type="button">Reprint</button>
        <button class="icon-btn" data-act="edit" type="button">Edit</button>
        <button class="icon-btn del" data-act="del" type="button" aria-label="Delete">✕</button>
      </li>`).join('') : `<li class="empty">Nothing printed yet</li>`;
  }

  $('#list', el).addEventListener('click', async e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('li').dataset.id;
    const h = history.all().find(x => x.id === id);
    if (!h) return;
    const label = { cableId: h.cableId, from: h.from, to: h.to, note: h.note };
    if (btn.dataset.act === 'del') { history.remove(id); render(); return; }
    if (btn.dataset.act === 'edit') { dispatchEvent(new CustomEvent('app:go', { detail: { tab: 'print', params: { label } } })); return; }
    btn.disabled = true; btn.textContent = '…';
    try { await printLabels([label], settings.copies); toast(`Reprinted ${labelName(h)}`, 'ok'); render(); }
    catch (err) { if (err.name !== 'NotFoundError') toast(errorText(err), 'err'); btn.disabled = false; btn.textContent = 'Reprint'; }
  });

  $('#export', el).onclick = () => {
    const items = filtered();
    if (!items.length) return toast('Nothing to export');
    const blob = new Blob(['﻿' + toCsv(items)], { type: 'text/csv' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `cable-labels-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('#clear', el).onclick = () => {
    if (!history.all().length) return;
    if (confirm('Delete the whole print history on this phone? This cannot be undone.')) { history.clear(); render(); }
  };

  render();
}
