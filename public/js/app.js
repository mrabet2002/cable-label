import { $, $$, toast, errorText } from './ui.js';
import { printer, BlePrinter, connect } from './print-service.js';
import { settings } from './store.js';
import * as printView from './views/print.js';
import * as batchView from './views/batch.js';
import * as historyView from './views/history.js';
import * as settingsView from './views/settings.js';

const VIEWS = {
  print: { title: 'Print', mod: printView },
  batch: { title: 'Batch', mod: batchView },
  history: { title: 'History', mod: historyView },
  settings: { title: 'Settings', mod: settingsView },
};

let current = null;
export function go(tab, params) {
  const v = VIEWS[tab] || VIEWS.print;
  current?.mod.unmount?.();
  current = v;
  $('#title').textContent = v.title;
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  const el = $('#view');
  el.innerHTML = '';
  v.mod.mount(el, params);
  window.scrollTo(0, 0);
  if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
}
window.addEventListener('app:go', e => go(e.detail.tab, e.detail.params));

$$('.tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));

// Printer status chip in the header: tap to connect / reconnect.
const chip = $('#printerChip');
function renderChip() {
  chip.dataset.state = printer.state;
  $('.txt', chip).textContent =
    printer.state === 'connected' ? printer.name :
    printer.state === 'connecting' ? 'Connecting…' :
    printer.device ? 'Reconnect' : 'Connect printer';
}
printer.addEventListener('change', renderChip);
chip.addEventListener('click', async () => {
  if (printer.state === 'connected') return go('settings');
  try {
    if (printer.device) await printer.reconnect(settings.channel);
    else await connect();
    toast(`Connected to ${printer.name}`, 'ok');
  } catch (e) { if (e.name !== 'NotFoundError') toast(errorText(e), 'err'); }
});
renderChip();

if (!BlePrinter.supported) $('#btWarn').hidden = false;

go(location.hash.slice(1) || 'print');

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
