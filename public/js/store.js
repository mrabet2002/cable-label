// Local persistence (works offline, stays on the phone).
const K = { settings: 'cl.settings', history: 'cl.history', draft: 'cl.draft' };
const HISTORY_MAX = 2000;

export const DEFAULTS = {
  widthMm: 40, heightMm: 30, gapMm: 2, media: 'gap',
  density: 8, speed: 4, offsetX: 0, offsetY: 0,
  rotate: false, invert: false, border: false,
  layout: 'standard', copies: 2, autoIncrement: true,
  // Text: size in mm (0 = auto-fit), CSS weight, alignment, direction in degrees
  idSize: 0, idWeight: '700', detailSize: 0, detailWeight: '400', noteSize: 0, noteWeight: '400',
  textAlign: 'center', textValign: 'middle', textRotation: 0,
  textFit: 'wrap', // long text: 'wrap' onto new lines (size kept) or 'shrink' to one line
  // Flag: halves side by side or at the two ends of the paper; text centred or at the outer ends
  flagAxis: 'side', flagPosition: 'center', flagFlip: false, flagWrapMm: 0,
  // QR code: content = id | details | custom ({id} {from} {to} {note}); size in mm (0 = fit label height)
  qrEnabled: false, qrOnly: false, qrContent: 'id', qrTemplate: '', qrSize: 0, qrPosition: 'left', qrEcc: 'M',
  chunk: 100, delay: 20, channel: '', extraService: '',
  presets: [
    { name: '40 × 30 mm', widthMm: 40, heightMm: 30, gapMm: 2, media: 'gap', layout: 'standard' },
  ],
};

/** Settings saved with a label-size preset, so a preset fully describes a label style. */
export const PRESET_KEYS = ['widthMm', 'heightMm', 'gapMm', 'media', 'layout',
  'idSize', 'idWeight', 'detailSize', 'detailWeight', 'noteSize', 'noteWeight', 'textAlign', 'textValign', 'textRotation',
  'flagAxis', 'flagPosition', 'flagFlip', 'flagWrapMm',
  'textFit', 'qrEnabled', 'qrOnly', 'qrContent', 'qrTemplate', 'qrSize', 'qrPosition', 'qrEcc'];

const read = (k, fallback) => {
  try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; }
};
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const settings = Object.assign(structuredClone(DEFAULTS), read(K.settings, {}));
export function saveSettings(patch = {}) {
  Object.assign(settings, patch);
  write(K.settings, settings);
}

export const draft = Object.assign({ cableId: 'A-001', from: '', to: '', note: '' }, read(K.draft, {}));
export const saveDraft = () => write(K.draft, draft);

export const history = {
  all: () => read(K.history, []),
  add(labels, copies) {
    const now = new Date().toISOString();
    const list = read(K.history, []);
    for (const l of labels) {
      list.unshift({
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
        cableId: l.cableId, from: l.from || '', to: l.to || '', note: l.note || '',
        copies, printedAt: now,
      });
    }
    write(K.history, list.slice(0, HISTORY_MAX));
  },
  remove(id) { write(K.history, read(K.history, []).filter(h => h.id !== id)); },
  clear() { write(K.history, []); },
};
