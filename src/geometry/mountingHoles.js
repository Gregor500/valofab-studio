// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { isPointInPolygon } from './math.js';
import { calculateHole1DPositions } from './holePlacement.js';
const MOUNTING_HOLE_RADIUS = 1.5;
const DEFAULT_MOUNTING_EDGE_GAP = 20;
const ROUNDING_MARGIN = 2e-4;
const EPS = 1e-8;
const contours = m => [m.perimeter, ...m.holes];
const inside = (p, m, tol) => isPointInPolygon(p, m.perimeter, tol) && !m.holes.some(h => isPointInPolygon(p, h, tol));
const dot = (a, b) => a.x * b.x + a.y * b.y;
const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const at = (start, dir, distance) => ({ x: start.x + dir.x * distance, y: start.y + dir.y * distance });
function distanceToContour(point, poly) {
  let distance = Infinity;
  poly.points.forEach((a, i) => {
    const b = poly.points[(i + 1) % poly.points.length], v = subtract(b, a), w = subtract(point, a);
    const length2 = dot(v, v), t = length2 ? Math.max(0, Math.min(1, dot(w, v) / length2)) : 0;
    distance = Math.min(distance, Math.hypot(w.x - v.x * t, w.y - v.y * t));
  });
  return distance;
}
const clear = (point, m, radius, tol) => inside(point, m, tol) && contours(m).every(poly => distanceToContour(point, poly) >= radius - EPS);
function intersect(a, b) {
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
}
function band(origin, velocity, min, max) {
  if (Math.abs(velocity) < EPS) return origin >= min && origin <= max ? [-Infinity, Infinity] : null;
  const a = (min - origin) / velocity, b = (max - origin) / velocity;
  return [Math.min(a, b), Math.max(a, b)];
}
function safeSpans(start, dir, range, m, radius, tol) {
  if (range[1] - range[0] < EPS) return clear(at(start, dir, range[0]), m, radius, tol) ? [range] : [];
  const forbidden = [];
  const add = interval => {
    if (interval) {
      const clipped = intersect(interval, range);
      if (clipped) forbidden.push(clipped);
    }
  };
  for (const poly of contours(m))
    poly.points.forEach((a, i) => {
      const b = poly.points[(i + 1) % poly.points.length], edge = subtract(b, a), length = Math.hypot(edge.x, edge.y);
      const from = subtract(start, a);
      const along = -dot(from, dir);
      const perpendicular = from.x * dir.y - from.y * dir.x;
      const discriminant = radius * radius - perpendicular * perpendicular;
      if (discriminant >= 0) {
        const half = Math.sqrt(discriminant);
        add([along - half, along + half]);
      }
      if (length < EPS) return;
      const tangent = { x: edge.x / length, y: edge.y / length }, normal = { x: -tangent.y, y: tangent.x };
      const parallelBand = band(dot(from, tangent), dot(dir, tangent), 0, length);
      const distanceBand = band(dot(from, normal), dot(dir, normal), -radius, radius);
      if (parallelBand && distanceBand) add(intersect(parallelBand, distanceBand));
    });
  forbidden.sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let cursor = range[0];
  for (const [lo, hi] of forbidden) {
    if (lo > cursor + EPS) gaps.push([cursor, lo]);
    cursor = Math.max(cursor, hi);
  }
  if (cursor < range[1] - EPS) gaps.push([cursor, range[1]]);
  return gaps.filter(([lo, hi]) => inside(at(start, dir, (lo + hi) / 2), m, tol));
}
function overlapsMaterial(start, end, m, tol) {
  if (inside(start, m, tol) || inside(end, m, tol)) return true;
  const dir = subtract(end, start), cross = (a, b) => a.x * b.y - a.y * b.x;
  return contours(m).some(poly =>
    poly.points.some((a, i) => {
      const edge = subtract(poly.points[(i + 1) % poly.points.length], a), den = cross(dir, edge);
      if (Math.abs(den) < EPS) return false;
      const from = subtract(a, start), t = cross(from, edge) / den, u = cross(from, dir) / den;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1;
    }),
  );
}
function sectionThrough(point, dir, material, tol) {
  const projected = material.perimeter.points.map(p => dot(subtract(p, point), dir));
  const range = [Math.min(...projected) - 1, Math.max(...projected) + 1];
  return safeSpans(point, dir, range, material, 1e-6, tol).find(([lo, hi]) => lo <= EPS && hi >= -EPS);
}
function narrowSectionCentre(point, dir, material, frame, radius, tol) {
  let centred = point, narrow = false;
  for (const axis of [dir, { x: -dir.y, y: dir.x }]) {
    const section = sectionThrough(centred, axis, material, tol);
    if (!section || section[1] - section[0] >= 2 * radius) continue;
    narrow = true;
    centred = at(centred, axis, (section[0] + section[1]) / 2);
  }
  return narrow && clear(centred, material, MOUNTING_HOLE_RADIUS + ROUNDING_MARGIN, tol) && clear(centred, frame, MOUNTING_HOLE_RADIUS + ROUNDING_MARGIN, tol) ? centred : null;
}
function placeBackingMountingHoles(frame, elements, options, diagnostics) {
  const { profileWidth, spacing, edgeGap, tolerances } = options;
  if (![profileWidth, spacing, edgeGap].every(Number.isFinite) || profileWidth <= 0 || spacing < 1 || edgeGap < 0) throw new Error('Invalid mounting-hole settings.');
  const radius = MOUNTING_HOLE_RADIUS + edgeGap + ROUNDING_MARGIN;
  const all = [], seen = /* @__PURE__ */ new Set();
  frame.centerline.forEach((centerline, pieceIndex) => {
    const [start, end] = centerline.points, strip = frame.outerOutline[pieceIndex];
    if (!start || !end || !strip) return;
    const vector = subtract(end, start), length = Math.hypot(vector.x, vector.y);
    if (length < EPS) return;
    const dir = { x: vector.x / length, y: vector.y / length };
    const endMargin = Math.min(profileWidth / 2, length / 2);
    const range = [endMargin, length - endMargin];
    const frameMaterial = { perimeter: strip, holes: [] };
    const frameSpans = safeSpans(start, dir, range, frameMaterial, MOUNTING_HOLE_RADIUS + ROUNDING_MARGIN, tolerances);
    const originalGrid = calculateHole1DPositions(length, profileWidth, spacing);
    for (const element of elements) {
      const material = { perimeter: element.perimeter.polygon, holes: element.holes.map(h => h.polygon) };
      const backingSpans = safeSpans(start, dir, range, material, radius, tolerances);
      const spans = backingSpans.flatMap(a => frameSpans.map(b => intersect(a, b)).filter(v => !!v));
      const overlaps = safeSpans(start, dir, [0, length], material, 1e-6, tolerances);
      let missed = 0, centredCount = 0;
      for (const overlap of overlaps) {
        const usable = spans.map(span => intersect(span, overlap)).filter(v => !!v);
        const candidates = [];
        for (const [lo, hi] of usable) {
          const positions = originalGrid.filter(d => d >= lo && d <= hi);
          if (!positions.length) positions.push((lo + hi) / 2);
          candidates.push(...positions.map(d => at(start, dir, d)).filter(point => clear(point, material, radius, tolerances)));
        }
        if (!candidates.length) {
          const centre = narrowSectionCentre(at(start, dir, (overlap[0] + overlap[1]) / 2), dir, material, frameMaterial, radius, tolerances);
          if (centre) {
            candidates.push(centre);
            centredCount++;
          } else missed++;
        }
        for (const point of candidates) {
          if (!clear(point, frameMaterial, MOUNTING_HOLE_RADIUS + ROUNDING_MARGIN, tolerances)) continue;
          const key = `${point.x.toFixed(4)},${point.y.toFixed(4)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          all.push(point);
          element.mountingHoles.push(point);
        }
      }
      if (centredCount)
        diagnostics.push({
          code: 'mounting_hole_centered_narrow',
          severity: 'info',
          entityRef: element.id,
          actionStage: 'rear_frame',
          repairApplied: false,
          message: `Frame member ${pieceIndex + 1}: ${centredCount} attachment(s) centred on narrow backing; less than ${edgeGap} mm edge clearance here.`,
        });
      if (missed || (!overlaps.length && overlapsMaterial(start, end, material, tolerances)))
        diagnostics.push({
          code: 'mounting_hole_no_clearance',
          severity: 'warning',
          entityRef: element.id,
          actionStage: 'rear_frame',
          repairApplied: false,
          message: `Frame member ${pieceIndex + 1} has a backing overlap without room for a 3 mm hole at ${edgeGap} mm clearance or a centred narrow-part hole. Move the member or adjust the clearance.`,
        });
    }
  });
  return all;
}
export { DEFAULT_MOUNTING_EDGE_GAP, MOUNTING_HOLE_RADIUS, distanceToContour, placeBackingMountingHoles };
