// Draws a cable label onto a canvas at printer resolution.
export const DPMM = 8; // 203 dpi

const FONT = 'Arial, Helvetica, sans-serif';

function fit(ctx, text, maxW, maxH, weight) {
  let size = Math.max(6, Math.floor(maxH));
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (size > 6 && ctx.measureText(text).width > maxW) {
    size--;
    ctx.font = `${weight} ${size}px ${FONT}`;
  }
  return size;
}

export const routeText = l => (l.from || l.to) ? `${l.from || '?'} → ${l.to || '?'}` : '';

/** One full content block: big ID, route line, optional note. */
function block(ctx, x, y, w, h, l) {
  const pad = Math.max(4, Math.round(Math.min(w, h) * 0.06));
  const route = routeText(l);
  const note = (l.note || '').trim();
  const rows = [{ text: l.cableId || '', weight: 'bold', share: 0.55 }];
  if (route) rows.push({ text: route, weight: 'normal', share: 0.27 });
  if (note) rows.push({ text: note, weight: 'normal', share: 0.18 });
  const total = rows.reduce((n, r) => n + r.share, 0);
  const innerH = h - 2 * pad;
  let cy = y + pad;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const r of rows) {
    const rh = innerH * r.share / total;
    fit(ctx, r.text, w - 2 * pad, rh * 0.9, r.weight);
    ctx.fillText(r.text, x + w / 2, cy + rh / 2);
    cy += rh;
  }
}

function dashedLine(ctx, x1, y1, x2, y2) {
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.restore();
}

/**
 * @param canvas target canvas (resized to the label)
 * @param l      { cableId, from, to, note }
 * @param s      settings { widthMm, heightMm, layout, rotate, offsetX, offsetY, border }
 */
export function renderLabel(canvas, l, s) {
  const W = Math.round(s.widthMm * DPMM), H = Math.round(s.heightMm * DPMM);
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (s.rotate) { ctx.translate(W, H); ctx.rotate(Math.PI); }
  ctx.translate(Math.round((+s.offsetX || 0) * DPMM), Math.round((+s.offsetY || 0) * DPMM));
  ctx.fillStyle = '#000'; ctx.strokeStyle = '#000';

  if (s.layout === 'flag') {
    // Two identical halves; the middle part wraps around the cable.
    block(ctx, 0, 0, W / 2, H, l);
    block(ctx, W / 2, 0, W / 2, H, l);
    dashedLine(ctx, W / 2, 0, W / 2, H);
  } else if (s.layout === 'wrap') {
    // Repeat a one-line summary so it can be read from any angle once wrapped.
    const line = [l.cableId, routeText(l)].filter(Boolean).join('  ');
    const rowH = Math.max(5 * DPMM, Math.min(9 * DPMM, H / 2));
    const n = Math.max(1, Math.floor(H / rowH));
    const pitch = H / n;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      fit(ctx, line, W - 12, pitch * 0.75, 'bold');
      ctx.fillText(line, W / 2, pitch * i + pitch / 2);
    }
  } else {
    block(ctx, 0, 0, W, H, l);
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
