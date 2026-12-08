// Draws a cable label onto a canvas at printer resolution.
import { encodeQr, drawQr } from './qr.js';

export const DPMM = 8; // 203 dpi

const FONT = 'Arial, Helvetica, sans-serif';

export const routeText = l => (l.from || l.to) ? `${l.from || '?'} → ${l.to || '?'}` : '';

/** Short name for messages and lists (the cable ID is optional). */
export const labelName = l => l.cableId || routeText(l) || l.note || 'label';

/** Font size that fits `maxW`, starting from `size` (px). */
function fitWidth(ctx, text, size, maxW, weight) {
  size = Math.max(6, Math.floor(size));
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (size > 6 && ctx.measureText(text).width > maxW) {
    size--;
    ctx.font = `${weight} ${size}px ${FONT}`;
  }
  return size;
}

/** Runs `draw(w, h)` in a local frame covering box (x,y,w,h), rotated by `deg` around its centre. */
function inBox(ctx, x, y, w, h, deg, draw) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(deg * Math.PI / 180);
  const swap = deg % 180 !== 0;
  const lw = swap ? h : w, lh = swap ? w : h;
  ctx.translate(-lw / 2, -lh / 2);
  draw(lw, lh);
  ctx.restore();
}

/** Splits text into lines no wider than maxW at the current font; very long words are cut. */
function wrapLines(ctx, text, maxW) {
  const lines = [];
  let line = '';
  const fits = s => ctx.measureText(s).width <= maxW;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const tryLine = line ? `${line} ${word}` : word;
    if (fits(tryLine)) { line = tryLine; continue; }
    if (line) lines.push(line);
    // Word alone too wide → cut it into pieces that fit
    let rest = word;
    if (!fits(rest)) lines.cut = true;
    while (!fits(rest) && rest.length > 1) {
      let n = rest.length - 1;
      while (n > 1 && !fits(rest.slice(0, n))) n--;
      lines.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    line = rest;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Text block: ID, route line, note (each optional), aligned inside (0,0,w,h).
 * t.fit = 'wrap'  → long text goes onto new lines; fixed sizes are never reduced,
 *                   auto sizes take the largest size whose wrapped text fits.
 * t.fit = 'shrink'→ one line per row, shrunk to the width (previous behaviour).
 */
function block(ctx, w, h, l, t, align, valign) {
  const pad = Math.max(4, Math.round(Math.min(w, h) * 0.06));
  const innerW = w - 2 * pad, innerH = h - 2 * pad;
  const route = routeText(l), note = (l.note || '').trim(), id = (l.cableId || '').trim();
  const rows = [];
  if (id) rows.push({ text: id, weight: t.idWeight, mm: +t.idSize, share: 0.55 });
  if (route) rows.push({ text: route, weight: t.detailWeight, mm: +t.detailSize, share: 0.27 });
  if (note) rows.push({ text: note, weight: t.noteWeight, mm: +t.noteSize, share: 0.18 });
  if (!rows.length) return;
  const shares = rows.reduce((n, r) => n + r.share, 0);
  const base = r => r.mm > 0 ? r.mm * DPMM : (innerH * r.share / shares) * 0.85;

  if (t.fit === 'shrink') {
    for (const r of rows) { r.size = fitWidth(ctx, r.text, base(r), innerW, r.weight); r.lines = [r.text]; }
  } else {
    // Auto-sized rows scale together until everything fits; fixed rows keep their size.
    // Returns true when it doesn't fit: too tall, or an auto-sized row had to cut a word.
    const tooBig = k => {
      let total = 0, autoCut = false;
      for (const r of rows) {
        r.size = Math.max(6, Math.floor(r.mm > 0 ? base(r) : base(r) * k));
        ctx.font = `${r.weight} ${r.size}px ${FONT}`;
        r.lines = wrapLines(ctx, r.text, innerW);
        if (r.lines.cut && !(r.mm > 0)) autoCut = true;
        total += r.lines.length * r.size * 1.15;
      }
      return total > innerH || autoCut;
    };
    // Start a bit larger than the one-line size: wrapping frees width, so text can grow.
    let k = 1.6;
    while (tooBig(k) && rows.some(r => !(r.mm > 0) && r.size > 6)) k *= 0.94;
  }

  for (const r of rows) r.lineH = r.size * 1.15;
  const total = rows.reduce((n, r) => n + r.lines.length * r.lineH, 0);
  let y = pad + (valign === 'top' ? 0 : valign === 'bottom' ? innerH - total : (innerH - total) / 2);
  const x = align === 'left' ? pad : align === 'right' ? w - pad : w / 2;
  ctx.textAlign = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center';
  ctx.textBaseline = 'middle';
  for (const r of rows) {
    ctx.font = `${r.weight} ${r.size}px ${FONT}`;
    for (const line of r.lines) {
      ctx.fillText(line, x, y + r.lineH / 2);
      y += r.lineH;
    }
  }
}

/** Text that goes into the QR code. */
export function qrText(l, s) {
  if (s.qrContent === 'custom') {
    return (s.qrTemplate || '{id}')
      .replaceAll('{id}', l.cableId || '').replaceAll('{from}', l.from || '')
      .replaceAll('{to}', l.to || '').replaceAll('{note}', l.note || '');
  }
  if (s.qrContent === 'details') {
    const route = (l.from || l.to) ? `${l.from || '?'} -> ${l.to || '?'}` : '';
    return [l.cableId, route, l.note].filter(Boolean).join(' | ');
  }
  return l.cableId || '';
}

function makeQr(l, s) {
  const text = qrText(l, s);
  if (!text) return null;
  try { return encodeQr(text, s.qrEcc || 'M'); } catch { return null; } // too long → label without QR
}

/** Text block, with the QR code beside it when enabled. Local frame (0,0,w,h). */
function content(ctx, w, h, l, t, align, valign, qr, s) {
  if (!qr) return s.qrOnly && s.qrEnabled ? undefined : block(ctx, w, h, l, t, align, valign);
  const pad = Math.max(4, Math.round(Math.min(w, h) * 0.06));
  if (s.qrOnly) {
    // QR code alone, placed with the text position settings (so flag "outer ends" works too)
    const max = Math.min(w, h) - 2 * pad;
    const side = Math.floor(Math.min(max, +s.qrSize > 0 ? s.qrSize * DPMM : max));
    const qx = align === 'left' ? pad : align === 'right' ? w - pad - side : Math.round((w - side) / 2);
    const qy = valign === 'top' ? pad : valign === 'bottom' ? h - pad - side : Math.round((h - side) / 2);
    drawQr(ctx, qr, qx, qy, side);
    return;
  }
  const maxSide = Math.min(h - 2 * pad, Math.floor(w * 0.6));
  const side = Math.floor(Math.min(maxSide, +s.qrSize > 0 ? s.qrSize * DPMM : maxSide));
  const right = s.qrPosition === 'right';
  const qx = right ? w - pad - side : pad, qy = Math.round((h - side) / 2);
  drawQr(ctx, qr, qx, qy, side);
  ctx.fillStyle = '#000';
  const textW = w - side - pad;
  if (textW < 4 * DPMM) return; // no room left for text
  ctx.save();
  ctx.translate(right ? 0 : side + pad, 0);
  block(ctx, textW, h, l, t, align, valign);
  ctx.restore();
}

function dashedLine(ctx, x1, y1, x2, y2) {
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.restore();
}

/** Maps a direction on the label (dx, dy) into the text's rotated frame → alignment. */
function alignToward(dx, dy, deg, t) {
  const a = -deg * Math.PI / 180;
  const lx = Math.round(dx * Math.cos(a) - dy * Math.sin(a));
  const ly = Math.round(dx * Math.sin(a) + dy * Math.cos(a));
  return {
    align: lx < 0 ? 'left' : lx > 0 ? 'right' : t.align,
    valign: ly < 0 ? 'top' : ly > 0 ? 'bottom' : t.valign,
  };
}

const textOpts = s => ({
  idSize: s.idSize, idWeight: s.idWeight, detailSize: s.detailSize, detailWeight: s.detailWeight,
  noteSize: s.noteSize, noteWeight: s.noteWeight || '400',
  align: s.textAlign, valign: s.textValign, rotation: +s.textRotation || 0, fit: s.textFit,
});

function flag(ctx, W, H, l, s, t, qr) {
  const sideBySide = s.flagAxis !== 'ends';          // halves left|right, or top|bottom (along the paper)
  const len = sideBySide ? W : H, other = sideBySide ? H : W;
  const wrap = Math.min(len * 0.6, Math.max(0, +s.flagWrapMm || 0) * DPMM);
  const half = 2 * Math.floor((len - wrap) / 4); // even → crisp, integer-aligned halves
  const boxes = sideBySide
    ? [[0, 0, half, other], [len - half, 0, half, other]]
    : [[0, 0, other, half], [0, len - half, other, half]];
  const out = sideBySide ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]]; // direction of each outer end
  boxes.forEach(([x, y, w, h], i) => {
    const deg = (t.rotation + (i === 1 && s.flagFlip ? 180 : 0)) % 360;
    const al = s.flagPosition === 'outer' ? alignToward(out[i][0], out[i][1], deg, t) : t;
    inBox(ctx, x, y, w, h, deg, (lw, lh) => content(ctx, lw, lh, l, t, al.align, al.valign, qr, s));
  });
  // Fold guides
  for (const p of wrap ? [half, len - half] : [len / 2]) {
    sideBySide ? dashedLine(ctx, p, 0, p, H) : dashedLine(ctx, 0, p, W, p);
  }
}

/**
 * @param canvas target canvas (resized to the label)
 * @param l      { cableId, from, to, note }
 * @param s      settings (size, layout, text and flag options)
 */
export function renderLabel(canvas, l, s) {
  // Even dimensions keep rotated boxes on whole dots (sharp QR modules)
  const W = 2 * Math.round(s.widthMm * DPMM / 2), H = 2 * Math.round(s.heightMm * DPMM / 2);
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (s.rotate) { ctx.translate(W, H); ctx.rotate(Math.PI); }
  ctx.translate(Math.round((+s.offsetX || 0) * DPMM), Math.round((+s.offsetY || 0) * DPMM));
  ctx.fillStyle = '#000'; ctx.strokeStyle = '#000';
  const t = textOpts(s);
  const qr = s.qrEnabled && s.layout !== 'wrap' ? makeQr(l, s) : null;

  if (s.layout === 'flag') {
    flag(ctx, W, H, l, s, t, qr);
  } else if (s.layout === 'wrap') {
    // Repeat a one-line summary so it can be read from any angle once wrapped.
    const line = [l.cableId, routeText(l)].filter(Boolean).join('  ');
    const rowH = +t.idSize > 0 ? t.idSize * DPMM * 1.3 : Math.max(5 * DPMM, Math.min(9 * DPMM, H / 2));
    const n = Math.max(1, Math.floor(H / rowH));
    const pitch = H / n;
    ctx.textAlign = t.align === 'left' ? 'left' : t.align === 'right' ? 'right' : 'center';
    ctx.textBaseline = 'middle';
    const x = t.align === 'left' ? 6 : t.align === 'right' ? W - 6 : W / 2;
    for (let i = 0; i < n; i++) {
      fitWidth(ctx, line, +t.idSize > 0 ? t.idSize * DPMM : pitch * 0.75, W - 12, t.idWeight);
      ctx.fillText(line, x, pitch * i + pitch / 2);
    }
  } else {
    inBox(ctx, 0, 0, W, H, t.rotation, (lw, lh) => content(ctx, lw, lh, l, t, t.align, t.valign, qr, s));
  }

  if (s.border) { ctx.lineWidth = 3; ctx.strokeRect(2, 2, W - 4, H - 4); }
  ctx.restore();
  return canvas;
}

/** Increments the last number in an ID, keeping zero-padding: A-009 → A-010. */
export function nextId(id) {
  const m = /(\d+)(?!.*\d)/.exec(id || '');
  if (!m) return id ? `${id}-1` : '1';
  const n = String(+m[1] + 1).padStart(m[1].length, '0');
  return id.slice(0, m.index) + n + id.slice(m.index + m[1].length);
}
