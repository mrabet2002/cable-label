// TSPL command builder (Gainscha/Gprinter, TSC, Xprinter and many generic label printers).
import { DPMM } from '../render.js';

const enc = new TextEncoder();
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/** Paper-type line: gap labels, continuous roll, or black mark. */
export function mediaCmd(s) {
  const g = Math.max(0, +s.gapMm || 0);
  if (s.media === 'continuous') return 'GAP 0 mm,0\r\n';
  if (s.media === 'bline') return `BLINE ${g} mm,0\r\n`;
  return `GAP ${g} mm,0\r\n`;
}

function setup(s) {
  return `SIZE ${s.widthMm} mm,${s.heightMm} mm\r\n${mediaCmd(s)}` +
    `SPEED ${s.speed}\r\nDENSITY ${s.density}\r\nDIRECTION 1\r\nREFERENCE 0,0\r\n`;
}

/** Canvas → 1-bit TSPL BITMAP (in TSPL a 0 bit is a black dot). */
export function canvasToBitmap(canvas, invert = false) {
  const w = canvas.width, h = canvas.height;
  const rowBytes = Math.ceil(w / 8);
  const px = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const bmp = new Uint8Array(rowBytes * h).fill(0xff);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let black = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) < 128;
      if (invert) black = !black;
      if (black) bmp[y * rowBytes + (x >> 3)] &= ~(0x80 >> (x & 7));
    }
  }
  return { bmp, rowBytes, h };
}

export function printJob(canvas, s, copies = 1) {
  const { bmp, rowBytes, h } = canvasToBitmap(canvas, s.invert);
  return concat(
    enc.encode(`${setup(s)}CLS\r\nBITMAP 0,0,${rowBytes},${h},0,`),
    bmp,
    enc.encode(`\r\nPRINT 1,${Math.max(1, copies | 0)}\r\n`),
  );
}

export const calibrateJob = s => enc.encode(
  `SIZE ${s.widthMm} mm,${s.heightMm} mm\r\n${mediaCmd(s)}` +
  (s.media === 'continuous' ? '' : s.media === 'bline' ? 'BLINEDETECT\r\n' : 'GAPDETECT\r\n'));

export const feedJob = s => enc.encode(`SIZE ${s.widthMm} mm,${s.heightMm} mm\r\n${mediaCmd(s)}FORMFEED\r\n`);

export const selfTestJob = () => enc.encode('SELFTEST\r\n');

/** Rough time the printer needs to physically print a job, to avoid overflowing its buffer. */
export function estimateMs(s, copies) {
  const ips = Math.max(1, +s.speed || 4); // TSPL speed ≈ inches per second
  return Math.round(((+s.heightMm + +s.gapMm) / 25.4 / ips) * 1000 * copies) + 300;
}

export { DPMM };
