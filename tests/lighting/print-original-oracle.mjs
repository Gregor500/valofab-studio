// Pinned retained renderer before the critical-fix consolidation; original source 9e3c7408.
// Original Valofab illustrative display/reference model; no physical qualification.
import { annotationPoint } from '../../src/lighting/annotations.js';
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const number = n => Number(n.toFixed(5));
function annotationBounds(model, side) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const include = point => {
    const p = annotationPoint(point, model, side);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  };
  for (const domain of model.domains) for (const point of domain.outer) include(point);
  for (const module of model.modules) for (const point of module.body) include(point);
  for (const point of model.sourceEnvelope ?? []) include(point);
  for (const entry of model.entries) if (entry.point) include(entry.point);
  return minX === Infinity ? { minX: 0, minY: 0, maxX: 100, maxY: 100 } : { minX, minY, maxX, maxY };
}
function annotationMarkup(model, side) {
  const map = p => annotationPoint(p, model, side),
    points = r =>
      r
        .map(p => {
          const q = map(p);
          return number(q.x) + ',' + number(q.y);
        })
        .join(' ');
  let svg = '<defs><marker id="led-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L5,2.5 L0,5 Z" fill="#64748b"/></marker></defs>';
  for (const d of model.domains) {
    svg += '<polygon points="' + points(d.outer) + '" fill="#fafafa" stroke="#334155" stroke-width="0.3"/>';
    for (const h of d.holes) svg += '<polygon points="' + points(h) + '" fill="white" stroke="#334155" stroke-width="0.3"/>';
    for (const h of d.obstacles ?? []) svg += '<polygon points="' + points(h) + '" fill="#f1f5f9" stroke="#94a3b8" stroke-dasharray="1 1" stroke-width="0.2"/>';
  }
  for (const strand of model.strands) for (const path of strand.paths) svg += '<polyline points="' + points(path) + '" fill="none" stroke="#64748b" stroke-width="0.35" stroke-dasharray="2 1" marker-end="url(#led-arrow)"/>';
  for (const m of model.modules) {
    const c = map(m.centre);
    svg +=
      '<polygon points="' +
      points(m.body) +
      '" fill="' +
      (m.pinned ? '#fef3c7' : '#fef9c3') +
      '" stroke="#92400e" stroke-width="0.35"/><text x="' +
      number(c.x) +
      '" y="' +
      number(c.y + 0.8) +
      '" font-size="2.4" text-anchor="middle" fill="#713f12">' +
      escape(m.id) +
      (m.pinned ? ' \u2022 pin' : '') +
      '</text>';
  }
  for (const e of model.entries)
    if (e.point) {
      const p = map(e.point);
      svg += '<circle cx="' + number(p.x) + '" cy="' + number(p.y) + '" r="2" fill="none" stroke="#b45309" stroke-width="0.4"/><text x="' + number(p.x + 3) + '" y="' + number(p.y) + '" font-size="2.4" fill="#b45309">ENTRY PROPOSAL \u2014 NO CUT</text>';
    }
  if (model.sourceEnvelope) svg += '<polygon points="' + points(model.sourceEnvelope) + '" fill="none" stroke="#7c3aed" stroke-dasharray="2 1" stroke-width="0.4"/>';
  return svg;
}
function draftSVG(model, side, confirmed = false) {
  const b = annotationBounds(model, side), x = b.minX - 10, y = b.minY - 25, width = Math.max(160, b.maxX - b.minX + 20), height = b.maxY - b.minY + 55;
  return (
    '<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="' +
    number(width) +
    'mm" height="' +
    number(height) +
    'mm" viewBox="' +
    [x, y, width, height].map(number).join(' ') +
    '" data-stock-side="' +
    side +
    '" data-datum-x="' +
    number(model.datumX) +
    '" data-coordinate-transform="physical-mirror-once; separate-page-y-flip"><title>DRAFT LED backing reference \u2014 NONCUT</title>' +
    (model.qualificationNotes?.length ? '<desc>' + escape(model.qualificationNotes.join('; ')) + '</desc>' : '') +
    '<rect x="' +
    number(x) +
    '" y="' +
    number(y) +
    '" width="' +
    number(width) +
    '" height="' +
    number(height) +
    '" fill="white"/><g font-family="Arial,sans-serif"><text x="' +
    number(x + 5) +
    '" y="' +
    number(y + 7) +
    '" font-size="4" fill="#0f172a">DRAFT / NONCUT / ' +
    side.toUpperCase() +
    '</text><text x="' +
    number(x + 5) +
    '" y="' +
    number(y + 13) +
    '" font-size="2.8">' +
    (confirmed ? 'Stock side user-confirmed; qualification still unreviewed' : 'STOCK SIDE UNCONFIRMED') +
    ' \u2014 dashed routes: proposed assembly guide only; no wire-cut lengths; polarity / lead exits unassessed</text>' +
    (model.qualificationNotes?.length ? '<text x="' + number(x + 5) + '" y="' + number(y + 18) + '" font-size="2.5">' + escape(model.qualificationNotes.join(' \xB7 ')) + '</text>' : '') +
    annotationMarkup(model, side) +
    '<path d="M' +
    number(x + 10) +
    ',' +
    number(b.maxY + 10) +
    ' h100 m-100,-2 v4 m100,-4 v4" fill="none" stroke="#0f172a" stroke-width="0.3"/><text x="' +
    number(x + 10) +
    '" y="' +
    number(b.maxY + 18) +
    '" font-size="3">100 mm ruler \u2022 print Actual size 100%; verify physically</text><path d="M' +
    number(x + width - 10) +
    ',' +
    number(y + 18) +
    ' v-8 l-2,3 m2,-3 l2,3" fill="none" stroke="#0f172a" stroke-width="0.35"/><text x="' +
    number(x + width - 18) +
    '" y="' +
    number(y + 22) +
    '" font-size="3">UP \u25B3</text></g></svg>'
  );
}
function draftPrintHTML(model, side, confirmed = false) {
  const b = annotationBounds(model, side), tileW = 190, tileH = 247, overlap = 10, cols = Math.max(1, Math.ceil((b.maxX - b.minX - overlap) / (tileW - overlap))), rows = Math.max(1, Math.ceil((b.maxY - b.minY - overlap) / (tileH - overlap)));
  if (cols * rows > 256) throw new Error('Draft print exceeds 256-page cap.');
  const markup = annotationMarkup(model, side);
  let pages = '';
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const x = b.minX + col * (tileW - overlap), y = b.minY + row * (tileH - overlap);
      pages +=
        '<section><header><strong>DRAFT LED REFERENCE \u2014 NONCUT</strong><span>' +
        side.toUpperCase() +
        ' / ' +
        (confirmed ? 'side user-confirmed' : 'SIDE UNCONFIRMED') +
        ' / tile ' +
        (row + 1) +
        ',' +
        (col + 1) +
        ' of ' +
        rows +
        ',' +
        cols +
        '</span>' +
        (model.qualificationNotes?.length ? '<small>' + escape(model.qualificationNotes.join(' \xB7 ')) + '</small>' : '') +
        '</header><svg xmlns="http://www.w3.org/2000/svg" width="190mm" height="247mm" viewBox="' +
        [x, y, tileW, tileH].map(number).join(' ') +
        '">' +
        markup +
        '<path d="M' +
        number(x + 2) +
        ',' +
        number(y + 2) +
        ' h5 m-5,0 v5 M' +
        number(x + tileW - 2) +
        ',' +
        number(y + tileH - 2) +
        ' h-5 m5,0 v-5" fill="none" stroke="#111827" stroke-width="0.3"/><text x="' +
        number(x + 3) +
        '" y="' +
        number(y + tileH - 3) +
        '" font-size="2.5">datum ' +
        number(x) +
        ',' +
        number(y) +
        ' mm \u2014 10 mm overlap</text></svg><footer><svg width="110mm" height="8mm" viewBox="0 0 110 8"><path d="M5,3 h100 m-100,-2 v4 m100,-4 v4" fill="none" stroke="black" stroke-width=".3"/><text x="5" y="7" font-size="2.5">100 mm physical scale check</text></svg><small>Actual size 100%. No fit-to-page. Dashed wire routes: proposed assembly guide, not wire-cut lengths or machining. Optical / DC / mechanical qualification unreviewed. Polarity unknown.</small></footer></section>';
    }
  return (
    '<!doctype html><html><head><meta charset="utf-8"><title>DRAFT LED reference \u2014 NONCUT</title><style>@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#e2e8f0;font-family:Arial,sans-serif}section{width:210mm;height:297mm;padding:10mm;background:white;margin:5mm auto;break-after:page;overflow:hidden}header{height:15mm;display:flex;flex-direction:column;font-size:3mm;gap:1mm}header strong{font-size:4mm}footer{height:15mm;display:flex;flex-direction:column}footer small{font-size:2mm}@media print{body{background:white}section{margin:0;box-shadow:none}section:last-child{break-after:auto}}</style></head><body>' +
    pages +
    '</body></html>'
  );
}
export { annotationBounds, annotationMarkup, draftPrintHTML, draftSVG };
