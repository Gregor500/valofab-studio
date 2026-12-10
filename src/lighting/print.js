// Original Valofab illustrative display/reference model; no physical qualification.
import { annotationPoint } from './annotations.js';
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const number = n => Number(n.toFixed(5));
const element = (tag, attributes, content, format = number) =>
  '<' +
  tag +
  Object.entries(attributes)
    .map(([key, value]) => ' ' + key + '="' + escape(String(typeof value === 'number' ? format(value) : value)) + '"')
    .join('') +
  (content === undefined ? '/>' : '>' + content + '</' + tag + '>');
const text = (x, y, size, content, attributes = {}) => element('text', { x, y, 'font-size': size, ...attributes }, escape(content));
const path = (d, stroke, width, attributes = {}) => element('path', { d, fill: 'none', stroke, 'stroke-width': width, ...attributes });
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
    points = ring =>
      ring
        .map(p => {
          const q = map(p);
          return number(q.x) + ',' + number(q.y);
        })
        .join(' ');
  let svg = '<defs><marker id="led-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L5,2.5 L0,5 Z" fill="#64748b"/></marker></defs>';
  const polygon = (ring, attributes) => element('polygon', { points: points(ring), ...attributes });
  for (const d of model.domains) {
    svg += polygon(d.outer, { fill: '#fafafa', stroke: '#334155', 'stroke-width': 0.3 });
    for (const h of d.holes) svg += polygon(h, { fill: 'white', stroke: '#334155', 'stroke-width': 0.3 });
    for (const h of d.obstacles ?? []) svg += polygon(h, { fill: '#f1f5f9', stroke: '#94a3b8', 'stroke-dasharray': '1 1', 'stroke-width': 0.2 });
  }
  for (const strand of model.strands) for (const line of strand.paths) svg += element('polyline', { points: points(line), fill: 'none', stroke: '#64748b', 'stroke-width': 0.35, 'stroke-dasharray': '2 1', 'marker-end': 'url(#led-arrow)' });
  for (const m of model.modules) {
    const c = map(m.centre);
    svg += polygon(m.body, { fill: m.pinned ? '#fef3c7' : '#fef9c3', stroke: '#92400e', 'stroke-width': 0.35 }) + text(c.x, c.y + 0.8, 2.4, m.id + (m.pinned ? ' \u2022 pin' : ''), { 'text-anchor': 'middle', fill: '#713f12' });
  }
  for (const entry of model.entries)
    if (entry.point) {
      const p = map(entry.point);
      svg += element('circle', { cx: p.x, cy: p.y, r: 2, fill: 'none', stroke: '#b45309', 'stroke-width': 0.4 }) + text(p.x + 3, p.y, 2.4, 'ENTRY PROPOSAL \u2014 NO CUT', { fill: '#b45309' });
    }
  if (model.sourceEnvelope) svg += polygon(model.sourceEnvelope, { fill: 'none', stroke: '#7c3aed', 'stroke-dasharray': '2 1', 'stroke-width': 0.4 });
  return svg;
}
function draftSVG(model, side, confirmed = false) {
  const b = annotationBounds(model, side), x = b.minX - 10, y = b.minY - 25, width = Math.max(160, b.maxX - b.minX + 20), height = b.maxY - b.minY + 55;
  const contents = [
    text(x + 5, y + 7, 4, 'DRAFT / NONCUT / ' + side.toUpperCase(), { fill: '#0f172a' }),
    text(x + 5, y + 13, 2.8, (confirmed ? 'Stock side user-confirmed; qualification still unreviewed' : 'STOCK SIDE UNCONFIRMED') + ' \u2014 dashed routes: proposed assembly guide only; no wire-cut lengths; polarity / lead exits unassessed'),
    model.qualificationNotes?.length ? text(x + 5, y + 18, 2.5, model.qualificationNotes.join(' \xB7 ')) : '',
    annotationMarkup(model, side),
    path('M' + number(x + 10) + ',' + number(b.maxY + 10) + ' h100 m-100,-2 v4 m100,-4 v4', '#0f172a', 0.3),
    text(x + 10, b.maxY + 18, 3, '100 mm ruler \u2022 print Actual size 100%; verify physically'),
    path('M' + number(x + width - 10) + ',' + number(y + 18) + ' v-8 l-2,3 m2,-3 l2,3', '#0f172a', 0.35),
    text(x + width - 18, y + 22, 3, 'UP \u25B3'),
  ].join('');
  const heading = '<title>DRAFT LED backing reference \u2014 NONCUT</title>' + (model.qualificationNotes?.length ? '<desc>' + escape(model.qualificationNotes.join('; ')) + '</desc>' : '');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    element(
      'svg',
      { xmlns: 'http://www.w3.org/2000/svg', width: number(width) + 'mm', height: number(height) + 'mm', viewBox: [x, y, width, height].map(number).join(' '), 'data-stock-side': side, 'data-datum-x': model.datumX, 'data-coordinate-transform': 'physical-mirror-once; separate-page-y-flip' },
      heading + element('rect', { x, y, width, height, fill: 'white' }) + element('g', { 'font-family': 'Arial,sans-serif' }, contents),
    )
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
      const header =
        '<strong>DRAFT LED REFERENCE \u2014 NONCUT</strong>' +
        element('span', {}, side.toUpperCase() + ' / ' + (confirmed ? 'side user-confirmed' : 'SIDE UNCONFIRMED') + ' / tile ' + (row + 1) + ',' + (col + 1) + ' of ' + rows + ',' + cols) +
        (model.qualificationNotes?.length ? '<small>' + escape(model.qualificationNotes.join(' \xB7 ')) + '</small>' : '');
      const crop = path('M' + number(x + 2) + ',' + number(y + 2) + ' h5 m-5,0 v5 M' + number(x + tileW - 2) + ',' + number(y + tileH - 2) + ' h-5 m5,0 v-5', '#111827', 0.3) + text(x + 3, y + tileH - 3, 2.5, 'datum ' + number(x) + ',' + number(y) + ' mm \u2014 10 mm overlap');
      const drawing = element('svg', { xmlns: 'http://www.w3.org/2000/svg', width: '190mm', height: '247mm', viewBox: [x, y, tileW, tileH].map(number).join(' ') }, markup + crop);
      const ruler = element('svg', { width: '110mm', height: '8mm', viewBox: '0 0 110 8' }, path('M5,3 h100 m-100,-2 v4 m100,-4 v4', 'black', '.3') + text(5, 7, 2.5, '100 mm physical scale check'));
      pages += element(
        'section',
        {},
        element('header', {}, header) + drawing + element('footer', {}, ruler + '<small>Actual size 100%. No fit-to-page. Dashed wire routes: proposed assembly guide, not wire-cut lengths or machining. Optical / DC / mechanical qualification unreviewed. Polarity unknown.</small>'),
      );
    }
  return (
    '<!doctype html><html><head><meta charset="utf-8"><title>DRAFT LED reference \u2014 NONCUT</title><style>@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#e2e8f0;font-family:Arial,sans-serif}section{width:210mm;height:297mm;padding:10mm;background:white;margin:5mm auto;break-after:page;overflow:hidden}header{height:15mm;display:flex;flex-direction:column;font-size:3mm;gap:1mm}header strong{font-size:4mm}footer{height:15mm;display:flex;flex-direction:column}footer small{font-size:2mm}@media print{body{background:white}section{margin:0;box-shadow:none}section:last-child{break-after:auto}}</style></head><body>' +
    pages +
    '</body></html>'
  );
}
export { annotationBounds, annotationMarkup, draftPrintHTML, draftSVG, element as referenceElement };
