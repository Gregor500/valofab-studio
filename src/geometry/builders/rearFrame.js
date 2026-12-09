// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { nativeQueryArithmetic as arithmetic } from '../native/verification.js';
function intersectInfiniteLines(p, r, q, s) {
  const det = r.x * s.y - r.y * s.x;
  if (Math.abs(det) < 1e-6) return null;
  const qpx = q.x - p.x;
  const qpy = q.y - p.y;
  const t = (qpx * s.y - qpy * s.x) / det;
  return { x: p.x + t * r.x, y: p.y + t * r.y };
}
const cutBits = new DataView(new ArrayBuffer(8));
function exactCoordinate(value) {
  cutBits.setFloat64(0, value);
  const bits = cutBits.getBigUint64(0), exponent = Number((bits >> 52n) & 2047n), mantissa = bits & ((1n << 52n) - 1n), integer = exponent ? (mantissa + (1n << 52n)) << BigInt(exponent - 1) : mantissa;
  return bits >> 63n ? -integer : integer;
}
function exactFaceSide(face, p) {
  const ax = exactCoordinate(face.a.x), ay = exactCoordinate(face.a.y);
  return (exactCoordinate(face.b.x) - ax) * (exactCoordinate(p.y) - ay) - (exactCoordinate(face.b.y) - ay) * (exactCoordinate(p.x) - ax);
}
function retainedCutIntersection(origin, direction, face, retained) {
  const edge = { x: face.b.x - face.a.x, y: face.b.y - face.a.y };
  const candidate = intersectInfiniteLines(origin, direction, face.a, edge);
  if (!candidate) throw new Error('Rear-support cut intersection is unresolved.');
  const side = exactFaceSide(face, retained);
  if (side === 0n) throw new Error('Rear-support retained side is unresolved.');
  const sign = side > 0n ? 1n : -1n;
  if (sign * exactFaceSide(face, candidate) >= 0n) return candidate;
  const point = p => [arithmetic.exact(p.x), arithmetic.exact(p.y)];
  const cross = (a, b) => arithmetic.sub(arithmetic.mul(a[0], b[1]), arithmetic.mul(a[1], b[0]));
  const P = point(origin), Q = point(face.a), R = point(direction), S = arithmetic.minus(point(face.b), Q), t = arithmetic.div(cross(arithmetic.minus(Q, P), S), cross(R, S)), box = arithmetic.plus(P, arithmetic.scale(R, t));
  if (direction.x === 0) box[0] = arithmetic.exact(origin.x);
  if (direction.y === 0) box[1] = arithmetic.exact(origin.y);
  if (face.a.x === face.b.x) box[0] = arithmetic.exact(face.a.x);
  if (face.a.y === face.b.y) box[1] = arithmetic.exact(face.a.y);
  const choices = box[0].flatMap(x => box[1].map(y => ({ x, y }))).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) && sign * exactFaceSide(face, p) >= 0n);
  choices.sort((a, b) => Math.hypot(a.x - candidate.x, a.y - candidate.y) - Math.hypot(b.x - candidate.x, b.y - candidate.y));
  if (!choices.length) throw new Error('Rear-support cut cannot be rounded to its retained side.');
  return choices[0];
}
function createStripAroundPiece(piece, width) {
  const line = piece.line;
  const dx = line.end.x - line.start.x;
  const dy = line.end.y - line.start.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  if (length < 1e-6 || width <= 0) return null;
  const direction = { x: dx / length, y: dy / length };
  const normal = { x: -direction.y * (width / 2), y: direction.x * (width / 2) };
  const buildEndCorners = (point, retained, face) => {
    const plusSidePoint = { x: point.x + normal.x, y: point.y + normal.y };
    const minusSidePoint = { x: point.x - normal.x, y: point.y - normal.y };
    if (!face) return [plusSidePoint, minusSidePoint];
    return [retainedCutIntersection(plusSidePoint, direction, face, retained), retainedCutIntersection(minusSidePoint, direction, face, retained)];
  };
  const [startPlus, startMinus] = buildEndCorners(line.start, line.end, piece.startCutFace);
  const [endPlus, endMinus] = buildEndCorners(line.end, line.start, piece.endCutFace);
  return { points: [startPlus, endPlus, endMinus, startMinus] };
}
function getLineLength(line) {
  const dx = line.end.x - line.start.x;
  const dy = line.end.y - line.start.y;
  return Math.sqrt(dx * dx + dy * dy);
}
function getTrimmedLinePieces(line, throughLines, profileWidth) {
  if (line.trimRole !== 'trimmed') return [{ line }];
  const dx = line.end.x - line.start.x;
  const dy = line.end.y - line.start.y;
  const length = getLineLength(line);
  if (length < 1e-6) return [];
  const intervals = [];
  for (const throughLine of throughLines) {
    if (throughLine === line || getLineLength(throughLine) < 1e-6) continue;
    const sx = throughLine.end.x - throughLine.start.x;
    const sy = throughLine.end.y - throughLine.start.y;
    const throughLength = getLineLength(throughLine);
    if (throughLength < 1e-6) continue;
    const det = dx * sy - dy * sx;
    if (Math.abs(det) < 1e-6) continue;
    const qpx = throughLine.start.x - line.start.x;
    const qpy = throughLine.start.y - line.start.y;
    const t = (qpx * sy - qpy * sx) / det;
    const u = (qpx * dy - qpy * dx) / det;
    if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) continue;
    const center = t * length;
    const sinAngle = Math.abs(det) / (length * throughLength);
    const clearanceAlongTrimmedLine = profileWidth / 2 / sinAngle;
    const throughStrip = createStripAroundPiece({ line: throughLine }, profileWidth);
    const [startPlus, endPlus, endMinus, startMinus] = throughStrip.points;
    const plusFace = { a: startPlus, b: endPlus }, minusFace = { a: startMinus, b: endMinus }, entersFromMinus = sx * dy - sy * dx > 0;
    intervals.push({ start: Math.max(0, center - clearanceAlongTrimmedLine), end: Math.min(length, center + clearanceAlongTrimmedLine), startFace: entersFromMinus ? minusFace : plusFace, endFace: entersFromMinus ? plusFace : minusFace });
  }
  if (intervals.length === 0) return [{ line }];
  intervals.sort((a, b) => a.start - b.start);
  const merged = [];
  const cutFaces = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end + 1e-6) {
      if (interval.end > last.end) {
        last.end = interval.end;
        cutFaces[cutFaces.length - 1].end = interval.endFace;
      }
    } else {
      merged.push({ start: interval.start, end: interval.end });
      cutFaces.push({ start: interval.startFace, end: interval.endFace });
    }
  }
  const pieces = [];
  const dir = { x: dx / length, y: dy / length };
  let cursor = 0;
  const makePoint = distance => ({ x: line.start.x + dir.x * distance, y: line.start.y + dir.y * distance });
  for (let index = 0; index < merged.length; index += 1) {
    const interval = merged[index];
    const cuts = cutFaces[index];
    if (interval.start - cursor > 1e-6) {
      pieces.push({ line: { start: makePoint(cursor), end: makePoint(interval.start), trimRole: line.trimRole }, startCutFace: cursor > 0 ? cutFaces[index - 1]?.end : void 0, endCutFace: cuts.start });
    }
    cursor = Math.max(cursor, interval.end);
  }
  if (length - cursor > 1e-6) {
    pieces.push({ line: { start: makePoint(cursor), end: makePoint(length), trimRole: line.trimRole }, startCutFace: cutFaces[cutFaces.length - 1]?.end });
  }
  return pieces;
}
/** Only authored straight supports are active; shared bore placement follows this geometry step. */
export function buildRearFrame(backingElement, params, diagnostics) {
  const outerOutline = [], centerline = [];
  const throughLines = params.manualLines.filter(line => line.trimRole !== 'trimmed');
  for (const line of params.manualLines) {
    for (const piece of getTrimmedLinePieces(line, throughLines, params.profileWidth)) {
      const strip = createStripAroundPiece(piece, params.profileWidth);
      if (!strip) continue;
      outerOutline.push(strip);
      centerline.push({ points: [piece.line.start, piece.line.end] });
    }
  }
  if (!outerOutline.length) diagnostics.push({ code: 'rear_frame_manual_lines_invalid', severity: 'warning', message: `Manual rear frame lines are too short for ${backingElement.id}`, entityRef: backingElement.id, actionStage: 'rear_frame', repairApplied: false });
  return { rearFrame: { id: backingElement.id + '_manual_rear_frame', outerOutline, innerOutline: [], centerline, holes: [] } };
}
