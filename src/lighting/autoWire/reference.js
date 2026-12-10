import { wireRequestDigest } from './search.js';
import { validateWireSettings } from './settings.js';
import { referenceElement } from '../print.js';
const element = (tag, attributes, content) => referenceElement(tag, attributes, content, String);
function wireReferenceSVG(request, settings) {
  validateWireSettings(settings);
  const saved = settings.saved;
  if (!saved || saved.inputDigest !== wireRequestDigest(request)) throw Error('Wiring reference is stale; Auto-wire again.');
  const points = [...request.domains.flatMap(d => d.outer), ...saved.strands.flatMap(s => [...s.paths.flat(), ...(s.sourceApproach ?? [])])];
  const minX = Math.min(...points.map(p => p.x)) - 10, minY = Math.min(...points.map(p => p.y)) - 15;
  const width = Math.max(120, Math.max(...points.map(p => p.x)) - minX + 10), height = Math.max(...points.map(p => p.y)) - minY + 25;
  const shape = request.domains.map(d => element('path', { d: [d.outer, ...d.holes].map(r => 'M ' + r.map(p => p.x + ',' + p.y).join(' L ') + ' Z').join(' '), fill: '#faf9f5', 'fill-rule': 'evenodd', stroke: '#888' })).join('');
  const line = (points, index, attributes) => element('polyline', { points: points.map(p => p.x + ',' + p.y).join(' '), fill: 'none', stroke: index ? '#d97706' : '#2563eb', ...attributes });
  const text = (x, y, content) => element('text', { x, y, 'font-size': 4 }, content);
  const approaches = saved.strands.map((s, j) => (s.sourceApproach ? line(s.sourceApproach, j, { 'stroke-dasharray': '2 2' }) : '')).join('');
  const routes = saved.strands.map((s, j) => s.paths.map((path, i) => line(path, j, { 'stroke-width': 0.6 }) + text(path.at(-1).x, path.at(-1).y - 5, j + 1 + '.' + (i + 1))).join('')).join('');
  const caption = text(minX + 2, minY + 6, 'NONCUT \xB7 physical/electrical approval separate');
  const ruler = element('path', { d: 'M ' + (minX + 5) + ' ' + (minY + height - 8) + ' h 100', stroke: 'black' }) + text(minX + 5, minY + height - 2, '100 mm \u2014 print at 100%');
  const heading = '<title>NONCUT wiring reference \u2014 physical/electrical installation unapproved</title><metadata>INNER world mm; reference only; input ' + saved.inputDigest + '</metadata>';
  return element('svg', { xmlns: 'http://www.w3.org/2000/svg', width: width + 'mm', height: height + 'mm', viewBox: [minX, minY, width, height].join(' ') }, heading + shape + approaches + routes + caption + ruler);
}
export { wireReferenceSVG };
