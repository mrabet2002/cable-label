// Small DOM helpers shared by the views.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

let toastTimer;
export function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, kind === 'err' ? 5000 : 2500);
}

/** User-friendly text for Bluetooth/printing errors. */
export function errorText(e) {
  if (e?.name === 'NotFoundError') return 'No printer selected';
  if (e?.name === 'AbortError') return 'Stopped';
  if (e?.name === 'NetworkError') return 'Printer connection lost — tap the printer button to reconnect';
  if (e?.name === 'SecurityError') return 'Bluetooth blocked: open the app over HTTPS';
  return e?.message || String(e);
}

/** Wires +/- buttons around a numeric input inside `.stepper`. */
export function stepper(root, onChange) {
  for (const st of $$('.stepper', root)) {
    const input = $('input', st);
    const min = +input.min || 1, max = +input.max || 99;
    const set = v => { input.value = Math.min(max, Math.max(min, v | 0)); onChange?.(input); };
    $('[data-d="-"]', st).onclick = () => set(+input.value - 1);
    $('[data-d="+"]', st).onclick = () => set(+input.value + 1);
    input.onchange = () => set(+input.value);
  }
}

export const stepperHtml = (id, value, min = 1, max = 99) =>
  `<div class="stepper"><button type="button" data-d="-">−</button><input id="${id}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${value}"><button type="button" data-d="+">+</button></div>`;
