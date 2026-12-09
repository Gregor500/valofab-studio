// Original Valofab manufacturing contracts and predicates; current geometry is injected.
import { authoredFields, authoredText, authoredNumber, authoredList, authoredId } from './authoredValidation.js';
import { validateWireSettings } from '../lighting/autoWire/settings.js';
/** Authored INNER backing-world mm references only; never cutting/placement authority. */

export const MAX_INSTALLATION_ROUTES = 128;
export const MAX_INSTALLATION_MARKS = 128;
export const MAX_ROUTE_POINTS = 256;
export const MAX_AUTHORED_MM = 1_000_000;
export const MAX_AUTHORED_TEXT = 1024;
export const createInstallationSettings = () => ({ routes: [], componentMarks: [] });

export { authoredFields, authoredText, authoredNumber, authoredList, authoredId } from './authoredValidation.js';
function point(v) {
  authoredFields(v, ['x', 'y']);
  authoredNumber(v.x, undefined, undefined, false);
  authoredNumber(v.y, undefined, undefined, false);
}
function endpoint(v) {
  if (!v || typeof v !== 'object') throw new Error('Invalid route endpoint.');
  const kind = v.kind;
  if (kind === 'module' || kind === 'hole') {
    authoredFields(v, ['kind', 'id']);
    authoredId(v.id);
  } else if (kind === 'source') authoredFields(v, ['kind']);
  else if (kind === 'free') {
    authoredFields(v, ['kind', 'point']);
    point(v.point);
  } else throw new Error('Invalid route endpoint kind.');
}
export function validateInstallationSettings(v) {
  if (!v || typeof v !== 'object') throw Error('Invalid installation settings.');
  const hasWiring = Object.hasOwn(v, 'autoWire');
  authoredFields(v, hasWiring ? ['routes', 'componentMarks', 'autoWire'] : ['routes', 'componentMarks']);
  if (hasWiring) validateWireSettings(v.autoWire);
  authoredList(v.routes, MAX_INSTALLATION_ROUTES);
  authoredList(v.componentMarks, MAX_INSTALLATION_MARKS);
  const ids = new Set();
  for (const r of v.routes) {
    authoredFields(r, ['id', 'componentId', 'start', 'end', 'waypoints', 'provenance', 'label']);
    authoredId(r.id, ids);
    authoredText(r.componentId);
    authoredText(r.label);
    endpoint(r.start);
    endpoint(r.end);
    authoredList(r.waypoints, MAX_ROUTE_POINTS);
    r.waypoints.forEach(point);
    authoredFields(r.provenance, ['kind', 'method']);
    if (!['operator', 'proposal'].includes(r.provenance.kind)) throw new Error('Invalid route provenance.');
    if (r.provenance.method !== null) authoredText(r.provenance.method);
  }
  for (const m of v.componentMarks) {
    authoredFields(m, ['id', 'componentId', 'x', 'y', 'widthMm', 'heightMm', 'label']);
    authoredId(m.id, ids);
    authoredText(m.componentId);
    authoredText(m.label);
    authoredNumber(m.x);
    authoredNumber(m.y);
    authoredNumber(m.widthMm, Number.MIN_VALUE);
    authoredNumber(m.heightMm, Number.MIN_VALUE);
  }
}
