// Minimal CSV parse/export for label lists: columns id, from, to, note.

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const sep = detectSep(text);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}

// Excel in many locales exports with ';' — pick whichever appears more on the first line.
function detectSep(text) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = c => first.split(c).length;
  return [';', '\t', ','].reduce((best, c) => count(c) > count(best) ? c : best, ',');
}

/** Rows → labels. A header row (id/cable/from/to/note) is detected and used to map columns. */
export function rowsToLabels(rows) {
  if (!rows.length) return [];
  const head = rows[0].map(h => h.toLowerCase());
  const has = re => head.findIndex(h => re.test(h));
  const idx = { id: has(/^(id|cable|cable.?id|label|name)$/), from: has(/^(from|source|a|src|de)$/), to: has(/^(to|dest|destination|b|dst|vers)$/), note: has(/^(note|notes|comment|desc|description)$/) };
  const hasHeader = Object.values(idx).some(i => i >= 0);
  const map = hasHeader ? idx : { id: 0, from: 1, to: 2, note: 3 };
  return rows.slice(hasHeader ? 1 : 0)
    .map(r => ({ cableId: r[map.id] || '', from: r[map.from] || '', to: r[map.to] || '', note: r[map.note] || '' }))
    .filter(l => l.cableId || l.from || l.to || l.note); // the ID is optional
}

export function toCsv(items) {
  const esc = v => /[",;\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
  const lines = [['id', 'from', 'to', 'note', 'copies', 'printed_at'].join(',')];
  for (const h of items) lines.push([h.cableId, h.from, h.to, h.note, h.copies, h.printedAt].map(v => esc(String(v ?? ''))).join(','));
  return lines.join('\n');
}
