// High-level printing: connect on demand, render, send, record history.
import { printer, BlePrinter } from './printer/ble.js';
import { printJob, calibrateJob, feedJob, selfTestJob, estimateMs } from './printer/tspl.js';
import { renderLabel } from './render.js';
import { settings, saveSettings, history } from './store.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export { printer, BlePrinter };

export async function connect() {
  await printer.connect({ preferredChannel: settings.channel, extraService: settings.extraService });
  saveSettings({ channel: printer.channel.uuid });
}

/** Connects if needed. Reuses the picked printer when possible (no picker). */
export async function ensureConnected() {
  if (printer.state === 'connected') return;
  if (printer.device) {
    try { await printer.reconnect(settings.channel); return; } catch { /* fall through to picker */ }
  }
  await connect();
}

const opts = signal => ({ chunk: settings.chunk, delay: settings.delay, signal });

/**
 * Prints labels one after another.
 * @param labels   [{cableId, from, to, note}]
 * @param copies   copies of each label (2 = one per cable end)
 * @param onProgress (done, total)
 */
export async function printLabels(labels, copies, { onProgress, signal } = {}) {
  await ensureConnected();
  const canvas = document.createElement('canvas');
  let done = 0;
  for (const l of labels) {
    if (signal?.aborted) break;
    renderLabel(canvas, l, settings);
    await printer.write(printJob(canvas, settings, copies), opts(signal));
    history.add([l], copies);
    done++;
    onProgress?.(done, labels.length);
    // Let the printer physically print before sending the next job (small buffer).
    if (done < labels.length) await sleep(estimateMs(settings, copies));
  }
  return done;
}

export async function calibrate() { await ensureConnected(); await printer.write(calibrateJob(settings), opts()); }
export async function feed() { await ensureConnected(); await printer.write(feedJob(settings), opts()); }
export async function selfTest() { await ensureConnected(); await printer.write(selfTestJob(), opts()); }

/** Fallback for phones without Web Bluetooth: share/download the label as a PNG. */
export async function shareImage(label) {
  const canvas = renderLabel(document.createElement('canvas'), label, settings);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const name = `label-${(label.cableId || 'cable').replace(/[^\w-]+/g, '_')}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: label.cableId || 'Cable label' }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
