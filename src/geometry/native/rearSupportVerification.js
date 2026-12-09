// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { validateNative } from './model.js';
import { nativeQueryArithmetic as arithmetic } from './verification.js';
class RearSupportVerificationFailure extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
  code;
}
const fail = (message, code = 'invalid') => {
  throw new RearSupportVerificationFailure(code, message);
};
const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const at = (p, v, t) => ({ x: p.x + v.x * t, y: p.y + v.y * t });
const finitePoint = p => p && [p.x, p.y].every(v => Number.isFinite(v) && Math.abs(v) <= 1e8);
const roundoff = (...values) => 128 * Number.EPSILON * Math.max(1, ...values.map(Math.abs));
const samePoint = (a, b) => Math.abs(a.x - b.x) <= roundoff(a.x, b.x) && Math.abs(a.y - b.y) <= roundoff(a.y, b.y);
const cad = p => ({ x: p.x, y: -p.y });
const exactPoint = (a, b) => a.x === b.x && a.y === b.y;
const bitsView = new DataView(new ArrayBuffer(8));
function integer(x) {
  bitsView.setFloat64(0, x);
  const bits = bitsView.getBigUint64(0), exponent = Number((bits >> 52n) & 2047n), mantissa = bits & ((1n << 52n) - 1n);
  const value = exponent ? (mantissa + (1n << 52n)) << BigInt(exponent - 1) : mantissa;
  return bits >> 63n ? -value : value;
}
const exactCoordinates = p => [integer(p.x), integer(p.y)];
const orientation = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const pointBox = p => [arithmetic.exact(p.x), arithmetic.exact(p.y)];
function exactConvex(polygon, work) {
  work.spend(polygon.length);
  const p = polygon.map(exactCoordinates), turns = p.map((a, i) => orientation(a, p[(i + 1) % p.length], p[(i + 2) % p.length]));
  if (!(turns.every(t => t > 0n) || turns.every(t => t < 0n))) fail('Decoded rear-support strip is degenerate or nonconvex.');
  return p;
}
function exactlySeparated(a, b, contact, work) {
  for (const [p, q] of [
    [a, b],
    [b, a],
  ])
    for (let i = 0; i < p.length; i++) {
      work.spend();
      const side = orientation(p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]) > 0n ? 1n : -1n;
      if (
        q.every(v => {
          work.spend();
          const d = side * orientation(p[i], p[(i + 1) % p.length], v);
          return contact ? d <= 0n : d < 0n;
        })
      )
        return true;
    }
  return false;
}
function finiteCrossing(a, b) {
  const A = exactCoordinates(a.start), B = exactCoordinates(a.end), C = exactCoordinates(b.start), D = exactCoordinates(b.end);
  const c = orientation(A, B, C), d = orientation(A, B, D);
  return c !== d && c * d <= 0n && orientation(C, D, A) * orientation(C, D, B) <= 0n;
}
function strictlyInside(p, polygon, work) {
  const P = exactCoordinates(p);
  let inside = false;
  for (let i = 0; i < polygon.length; i++) {
    work.spend();
    const a = exactCoordinates(polygon[i]), b = exactCoordinates(polygon[(i + 1) % polygon.length]), side = orientation(a, b, P);
    if (side === 0n && (P[0] - a[0]) * (P[0] - b[0]) <= 0n && (P[1] - a[1]) * (P[1] - b[1]) <= 0n) return false;
    if (a[1] > P[1] !== b[1] > P[1] && ((b[1] > a[1] && side > 0n) || (b[1] < a[1] && side < 0n))) inside = !inside;
  }
  return inside;
}
function certifiedBoreFit(p, rings, radius, work) {
  if (!strictlyInside(p, rings[0], work) || rings.slice(1).some(r => strictlyInside(p, r, work))) return false;
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      work.spend();
      const P = pointBox(p), A = pointBox(ring[i]), v = arithmetic.minus(pointBox(ring[(i + 1) % ring.length]), A);
      const projection = arithmetic.div(arithmetic.dot(arithmetic.minus(P, A), v), arithmetic.dot(v, v));
      const finite = [Math.max(0, Math.min(1, projection[0])), Math.max(0, Math.min(1, projection[1]))];
      if (arithmetic.norm(arithmetic.minus(P, arithmetic.plus(A, arithmetic.scale(v, finite))))[0] <= radius) return false;
    }
  return true;
}
function straightRing(n, work) {
  if (!n || !Array.isArray(n.spans)) fail('Missing exact Backing contour for rear supports.');
  work.spend(n.spans.length);
  for (const s of n.spans) if (s.curve?.kind === 'polyline') work.spend(s.curve.vertices.length);
  try {
    validateNative(n);
  } catch (error) {
    fail(`Invalid rear-support Backing definition: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!n.closed) fail('Rear-support Backing contour is open.');
  const edges = [];
  for (const s of n.spans) {
    const c = s.curve;
    if (s.fidelity === 'smooth-approximation') fail('Rear supports require exact straight Backing boundaries; approximated curves remain unqualified.', 'inconclusive');
    let pairs;
    if (c.kind === 'line') {
      const direction = subtract(c.b, c.a);
      pairs = [[at(c.a, direction, s.interval[0]), at(c.a, direction, s.interval[1])]];
    } else if (c.kind === 'polyline' && c.vertices.every(v => v.bulge === 0) && s.interval[0] === 0 && s.interval[1] === 1) {
      pairs = c.vertices.slice(0, c.closed ? void 0 : -1).map((v, i) => [v.point, c.vertices[(i + 1) % c.vertices.length].point]);
    } else fail('Rear supports against native curved Backing remain unqualified; exact native mounting proof is required.', 'inconclusive');
    if (s.reversed) pairs = pairs.reverse().map(([a, b]) => [b, a]);
    edges.push(...pairs);
  }
  if (edges.length < 3) fail('Rear-support Backing contour has fewer than three straight edges.');
  edges.forEach(([a, b], i) => {
    work.spend();
    if (!finitePoint(a) || !finitePoint(b) || samePoint(a, b) || !samePoint(b, edges[(i + 1) % edges.length][0])) fail('Rear-support Backing contour has a degenerate edge or an unresolved closure.');
  });
  return edges.map(([a]) => a);
}
function membersFromSources(s, work) {
  const width = s.profileWidthMm, half = width / 2;
  if (s.version !== 'rear-supports-v1' || !Array.isArray(s.lines) || !s.lines.length || ![width, s.targetSpacingMm, s.edgeGapMm].every(Number.isFinite) || width <= 0 || s.targetSpacingMm < 1 || s.edgeGapMm < 0) fail('Invalid authored rear-support settings or inventory.');
  const lines = s.lines.map((line, source) => {
    work.spend();
    if (!finitePoint(line.start) || !finitePoint(line.end) || (line.trimRole !== void 0 && !['through', 'trimmed'].includes(line.trimRole))) fail(`Rear support member ${source + 1} has invalid authored geometry or role.`);
    const delta = subtract(line.end, line.start), length = Math.hypot(delta.x, delta.y);
    if (length <= 1e-6) fail(`Rear support member ${source + 1} has no usable length. Move or remove the member.`);
    return { ...line, source, length, direction: { x: delta.x / length, y: delta.y / length } };
  });
  const result = [];
  for (const line of lines) {
    work.spend();
    const cuts = [];
    if (line.trimRole === 'trimmed')
      for (const through of lines) {
        work.spend();
        if (through.trimRole === 'trimmed') continue;
        const normal = { x: -through.direction.y, y: through.direction.x };
        const speed = dot(line.direction, normal), distance = dot(subtract(line.start, through.start), normal);
        if (speed === 0) continue;
        const centre = -distance / speed;
        const point = at(line.start, line.direction, centre), along = dot(subtract(point, through.start), through.direction);
        if (centre < 0 || centre > line.length || along < 0 || along > through.length) continue;
        const a = (-half - distance) / speed, b = (half - distance) / speed;
        cuts.push({ lo: Math.max(0, Math.min(a, b)), hi: Math.min(line.length, Math.max(a, b)), first: through.source, last: through.source });
      }
    cuts.sort((a, b) => {
      work.spend();
      return a.lo - b.lo;
    });
    const merged = [];
    for (const cut of cuts) {
      work.spend();
      const prior = merged[merged.length - 1];
      if (prior && cut.lo <= prior.hi) {
        if (cut.hi > prior.hi) {
          prior.hi = cut.hi;
          prior.last = cut.last;
        }
      } else merged.push({ ...cut });
    }
    const side = { x: -line.direction.y * half, y: line.direction.x * half };
    const corners = (distance, cutIndex) => {
      const centre = at(line.start, line.direction, distance);
      const points = [at(centre, side, 1), at(centre, side, -1)];
      if (cutIndex === void 0) return points;
      const through = lines[cutIndex], normal = { x: -through.direction.y, y: through.direction.x };
      const speed = dot(line.direction, normal);
      if (!speed) fail('Rear-support cut face is unresolved.', 'inconclusive');
      const face = points.map(p => at(p, line.direction, -dot(subtract(p, centre), normal) / speed));
      for (const point of face) {
        work.spend();
        const along = dot(subtract(point, through.start), through.direction), error = roundoff(along, through.length);
        if (along < -error || along > through.length + error) fail(`Rear support member ${line.source + 1}: its trimmed cut face extends beyond Through member ${through.source + 1}. Extend or move the Through member.`);
      }
      return face;
    };
    let cursor = 0, previousCut;
    const add = (end, endCut) => {
      if (end - cursor <= 1e-6) return;
      const [a, d] = corners(cursor, previousCut), [b, c] = corners(end, endCut);
      const polygon = [a, b, c, d];
      const turns = polygon.map((p, i) => {
        work.spend();
        if (!finitePoint(p)) fail('Rear-support cut face is outside the finite coordinate domain.');
        return cross(subtract(polygon[(i + 1) % 4], p), subtract(polygon[(i + 2) % 4], polygon[(i + 1) % 4]));
      });
      if (turns.some(t => t === 0) || !(turns.every(t => t > 0) || turns.every(t => t < 0))) fail(`Rear support member ${line.source + 1}: trimming creates a collapsed or crossing strip. Move the member or its crossing.`);
      result.push({ source: line.source, start: at(line.start, line.direction, cursor), end: at(line.start, line.direction, end), outline: polygon, contacts: [previousCut, endCut].filter(i => i !== void 0) });
    };
    const before = result.length;
    for (const cut of merged) {
      add(cut.lo, cut.first);
      cursor = cut.hi;
      previousCut = cut.last;
    }
    add(line.length);
    if (result.length === before) fail(`Rear support member ${line.source + 1} is completely consumed by trimming. Move or remove the member.`);
  }
  for (let i = 0; i < result.length; i++)
    for (let j = 0; j < i; j++) {
      work.spend();
      const a = result[j], b = result[i];
      let gap = -Infinity, error = 0;
      for (const polygon of [a.outline, b.outline])
        for (let k = 0; k < polygon.length; k++) {
          work.spend();
          const v = subtract(polygon[(k + 1) % polygon.length], polygon[k]), length = Math.hypot(v.x, v.y);
          const n = { x: -v.y / length, y: v.x / length };
          const pa = a.outline.map(p => dot(p, n)), pb = b.outline.map(p => dot(p, n));
          const separation = Math.max(Math.min(...pa) - Math.max(...pb), Math.min(...pb) - Math.max(...pa));
          if (separation > gap) {
            gap = separation;
            error = roundoff(...pa, ...pb);
          }
        }
      if (gap > error) continue;
      const intendedContact = a.contacts.includes(b.source) || b.contacts.includes(a.source);
      if (gap >= -error && intendedContact) continue;
      const sameRole = (s.lines[a.source].trimRole === 'trimmed') === (s.lines[b.source].trimRole === 'trimmed');
      if (gap < -error && sameRole) {
        if (finiteCrossing(s.lines[a.source], s.lines[b.source])) fail(`Rear support members ${a.source + 1} and ${b.source + 1} overlap at a crossing. Set exactly one member to Through and the other to Trimmed.`);
        fail(`Rear support members ${a.source + 1} and ${b.source + 1} overlap without a finite crossing. Move or shorten a member, or remove duplicate members.`);
      }
      fail(`Rear support members ${a.source + 1} and ${b.source + 1} have an overlapping or unresolved contact. Move the members or adjust their Through/Trimmed crossing.`, gap < -error ? 'invalid' : 'inconclusive');
    }
  return result;
}
function insideRing(p, ring, work) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    work.spend();
    const a = ring[i], b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function fits(p, rings, radius, work) {
  if (!insideRing(p, rings[0], work) || rings.slice(1).some(r => insideRing(p, r, work))) return false;
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      work.spend();
      const a = ring[i], edge = subtract(ring[(i + 1) % ring.length], a), q = subtract(p, a);
      const t = Math.max(0, Math.min(1, dot(q, edge) / dot(edge, edge)));
      const nearest = at(a, edge, t), distance = Math.hypot(p.x - nearest.x, p.y - nearest.y);
      if (distance + roundoff(p.x, p.y, nearest.x, nearest.y) < radius) return false;
    }
  return true;
}
function intersection(a, b) {
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
}
function safeRanges(origin, direction, range, rings, radius, work) {
  if (range[1] < range[0]) return [];
  if (range[1] === range[0]) return fits(at(origin, direction, range[0]), rings, radius, work) ? [range] : [];
  const events = [...range];
  const event = t => {
    if (Number.isFinite(t) && t > range[0] && t < range[1]) events.push(t);
  };
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      work.spend();
      const a = ring[i], edge = subtract(ring[(i + 1) % ring.length], a), length = Math.hypot(edge.x, edge.y), from = subtract(origin, a);
      const tangent = { x: edge.x / length, y: edge.y / length }, normal = { x: -tangent.y, y: tangent.x };
      const velocity = dot(direction, normal), distance = dot(from, normal);
      if (velocity !== 0)
        for (const sign of [-1, 1]) {
          const t = (sign * radius - distance) / velocity, along = dot(at(from, direction, t), tangent);
          if (along >= 0 && along <= length) event(t);
        }
      const centre = -dot(from, direction), lateral = cross(from, direction), discriminant = radius * radius - lateral * lateral;
      if (discriminant >= 0) {
        const half = Math.sqrt(discriminant);
        event(centre - half);
        event(centre + half);
      }
    }
  events.sort((a, b) => {
    work.spend();
    return a - b;
  });
  const spans = [];
  for (let i = 1; i < events.length; i++) {
    work.spend();
    const lo = events[i - 1], hi = events[i];
    if (hi - lo <= roundoff(lo, hi)) continue;
    if (!fits(at(origin, direction, lo + (hi - lo) / 2), rings, radius, work)) continue;
    const prior = spans[spans.length - 1];
    if (prior && Math.abs(prior[1] - lo) <= roundoff(prior[1], lo)) prior[1] = hi;
    else spans.push([lo, hi]);
  }
  return spans;
}
function narrowCentre(point, direction, material, member, rim, work) {
  let p = point, narrow = false;
  for (const axis of [direction, { x: -direction.y, y: direction.x }]) {
    const projections = material[0].map(v => {
      work.spend();
      return dot(subtract(v, p), axis);
    });
    const sections = safeRanges(p, axis, [Math.min(...projections) - 1, Math.max(...projections) + 1], material, 1e-6, work);
    const section = sections.find(([lo, hi]) => lo <= 0 && hi >= 0);
    if (section && section[1] - section[0] < 2 * rim) {
      narrow = true;
      p = at(p, axis, (section[0] + section[1]) / 2);
    }
  }
  return narrow && fits(p, material, 1.5002, work) && fits(p, [member], 1.5002, work) ? p : null;
}
function expectedBores(s, members, materials, work) {
  const result = [];
  const rim = 1.5002 + s.edgeGapMm;
  for (const member of members) {
    work.spend();
    const v = subtract(member.end, member.start), length = Math.hypot(v.x, v.y), direction = { x: v.x / length, y: v.y / length };
    const margin = Math.min(s.profileWidthMm / 2, length / 2), range = [margin, length - margin];
    const stripRanges = safeRanges(member.start, direction, range, [member.outline], 1.5002, work);
    const count = length <= s.profileWidthMm ? 0 : Math.max(1, Math.round((length - s.profileWidthMm) / s.targetSpacingMm));
    if (!Number.isSafeInteger(count) || count + 1 > 25e3) fail('Rear-support mounting inventory exceeds the existing 25000-position limit.');
    work.spend(count + 1);
    const grid = count === 0 ? [length / 2] : Array.from({ length: count + 1 }, (_, i) => s.profileWidthMm / 2 + (i * (length - s.profileWidthMm)) / count);
    for (const material of materials) {
      work.spend();
      const full = safeRanges(member.start, direction, range, material.rings, rim, work);
      const overlaps = safeRanges(member.start, direction, [0, length], material.rings, 1e-6, work);
      for (const overlap of overlaps) {
        work.spend();
        const candidates = [];
        let narrow = false;
        for (const a of full)
          for (const b of stripRanges) {
            work.spend();
            const ab = intersection(a, b), usable = ab && intersection(ab, overlap);
            if (!usable) continue;
            const [lo, hi] = usable,
              positions = grid.filter(t => {
                work.spend();
                return t >= lo && t <= hi;
              });
            if (!positions.length) positions.push(lo + (hi - lo) / 2);
            for (const t of positions) {
              const p = at(member.start, direction, t);
              if (fits(p, material.rings, rim, work) && fits(p, [member.outline], 1.5002, work)) candidates.push(p);
            }
          }
        if (!candidates.length) {
          const p = narrowCentre(at(member.start, direction, (overlap[0] + overlap[1]) / 2), direction, material.rings, member.outline, rim, work);
          if (p) {
            candidates.push(p);
            narrow = true;
          }
        }
        if (!candidates.length) fail(`Rear support member ${member.source + 1} overlaps Backing part ${material.id} without room for a 3 mm mounting bore at the requested clearance or a centred narrow-part bore. Move the member or adjust the clearance.`);
        for (const point of candidates) {
          const existing = result.find(row => {
            work.spend();
            return exactPoint(row.point, point);
          });
          if (existing) {
            if (existing.owner !== material.id) fail('A rear-support bore has ambiguous Backing ownership.');
          } else result.push({ point, owner: material.id, clearance: 1.5 + (narrow ? 0 : s.edgeGapMm) });
        }
      }
    }
  }
  return result;
}
function sameRing(a, b, work) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++)
    for (const step of [1, -1]) {
      work.spend();
      if (
        a.every((p, j) => {
          work.spend();
          return samePoint(p, b[(i + step * j + b.length) % b.length]);
        })
      )
        return true;
    }
  return false;
}
function verifyRearSupportEntities(entities, intent, work, otherThroughOpenings = []) {
  const s = intent.supports;
  const supportLayers = ['RearFrame_Outer', 'RearFrame_Inner', 'RearFrame_Centerline', 'RearFrame_Holes'];
  const tagged = entities.filter(e => e.layer === 'Mounting_Holes' || supportLayers.includes(e.layer));
  if (!s) {
    if (intent.family === 'rear-frame' || tagged.length) fail('Rear-support cutting inventory has no current authored source proof.');
    return { cuts: entities, mountingCircles: [], references: 0, boreFits: [] };
  }
  if (!['backing', 'rear-frame'].includes(intent.family) || !intent.mirrorY) fail('Rear-support sources have the wrong output family or CAD orientation.');
  if (!Array.isArray(s.backing) || !s.backing.length || !Array.isArray(s.bores)) fail('Missing final Backing or shared mounting inventory.');
  const members = membersFromSources(s, work), ids = /* @__PURE__ */ new Set();
  const materials = s.backing.map(part => {
    work.spend();
    if (!part.id || ids.has(part.id) || !Array.isArray(part.holes) || !Array.isArray(part.bores)) fail('Invalid rear-support Backing ownership.');
    ids.add(part.id);
    return { id: part.id, rings: [straightRing(part.perimeter, work), ...part.holes.map(h => straightRing(h, work))], bores: part.bores };
  });
  if (intent.family === 'backing') {
    let index = 0;
    for (const part of materials)
      for (const [j, ring] of part.rings.entries()) {
        work.spend();
        const boundary = intent.boundaries[index++];
        if (!boundary || boundary.ownerId !== part.id || boundary.operationId !== 'backing:' + part.id || !!boundary.hole !== j > 0 || !sameRing(ring, straightRing(boundary.contour, work), work)) fail('Rear-support mounting proof differs from the final Backing cuts or ownership.');
      }
    if (index !== intent.boundaries.length) fail('Rear-support proof omits a final Backing contour.');
  }
  const expected = expectedBores(s, members, materials, work);
  if (s.bores.length !== expected.length) fail('Rear-support shared mounting inventory is missing or has extra bores.');
  for (let i = 0; i < expected.length; i++) {
    work.spend();
    if (!finitePoint(s.bores[i]) || !samePoint(s.bores[i], expected[i].point)) fail('Rear-support mounting positions differ from the authored spacing, clearance or narrow-part rule.');
    for (let j = 0; j < i; j++) {
      work.spend();
      const p = s.bores[i], q = s.bores[j];
      if (arithmetic.norm(arithmetic.minus(pointBox(p), pointBox(q)))[0] <= 3) fail('Rear-support mounting bores touch, overlap or duplicate one another. Move the members or adjust hole spacing.');
    }
  }
  const actualBoreFits = expected.map((bore, i) => ({ ...bore, point: s.bores[i] }));
  for (const part of materials) {
    const owned = actualBoreFits.filter(e => {
      work.spend();
      return e.owner === part.id;
    });
    if (part.bores.length !== owned.length || part.bores.some((p, i) => !finitePoint(p) || !exactPoint(p, owned[i].point))) fail(`Backing part ${part.id} and rear supports do not contain the same complete mounting inventory.`);
  }
  const rear = intent.family === 'rear-frame';
  const boreLayer = rear ? 'RearFrame_Holes' : 'Mounting_Holes';
  const actualBores = entities.filter(e => e.layer === boreLayer), expectedPoints = rear ? s.bores : materials.flatMap(m => m.bores);
  if (actualBores.length !== expectedPoints.length) fail('Missing or extra decoded rear-support mounting bore.');
  const mountingCircles = actualBores.map((e, i) => {
    work.spend();
    if (e.type !== 'CIRCLE' || e.curve?.kind !== 'circle' || e.curve.radius !== 1.5 || !exactPoint(e.curve.center, cad(expectedPoints[i]))) fail('Decoded rear-support bore layer, position, radius or order changed.');
    return e.curve;
  });
  for (const a of mountingCircles)
    for (const b of otherThroughOpenings) {
      work.spend();
      if (arithmetic.norm(arithmetic.minus(pointBox(a.center), pointBox(b.center)))[0] <= a.radius + b.radius) fail('A rear-support mounting bore touches or overlaps a cable or LED through aperture. Move the member or the aperture.');
    }
  let references = 0;
  if (rear) {
    const outer = entities.filter(e => e.layer === 'RearFrame_Outer'), centres = entities.filter(e => e.layer === 'RearFrame_Centerline');
    if (outer.length !== members.length || centres.length !== members.length || entities.some(e => !['RearFrame_Outer', 'RearFrame_Centerline', boreLayer].includes(e.layer))) fail('Missing or extra decoded rear-support member, cut, centreline or layer.');
    for (const [i, member] of members.entries()) {
      work.spend();
      const e = outer[i], c = e.curve, reference = centres[i];
      if (e.type !== 'LWPOLYLINE' || c?.kind !== 'polyline' || !c.closed || c.vertices.length !== 4 || c.vertices.some(v => v.bulge !== 0) || !c.vertices.every((v, j) => samePoint(v.point, cad(member.outline[j]))))
        fail(`Decoded rear support member ${member.source + 1} differs from its authored width, extent or trimmed cut faces.`);
      if (reference.type !== 'LINE' || reference.curve?.kind !== 'line' || !samePoint(reference.curve.a, cad(member.start)) || !samePoint(reference.curve.b, cad(member.end))) fail(`Decoded rear support member ${member.source + 1} centreline differs from its authored member.`);
    }
    const actualPolygons = outer.map(e => e.curve.vertices.map(v => cad(v.point)));
    const exactPolygons = actualPolygons.map(p => exactConvex(p, work));
    for (let i = 0; i < members.length; i++)
      for (let j = 0; j < i; j++) {
        const contact = members[i].contacts.includes(members[j].source) || members[j].contacts.includes(members[i].source);
        if (!exactlySeparated(exactPolygons[i], exactPolygons[j], contact, work)) fail('Overlapping decoded rear-support stock or an unproved contact. Adjust the Through/Trimmed joint; positive-area overlap is never a contact tolerance.');
      }
    for (const bore of mountingCircles) {
      const p = cad(bore.center);
      if (!actualPolygons.some(polygon => certifiedBoreFit(p, [polygon], bore.radius, work))) fail('A decoded rear-support bore does not fit wholly inside an actual support strip.');
    }
    references = centres.length;
  } else if (entities.some(e => supportLayers.includes(e.layer))) fail('Rear-support member geometry appeared in the Backing file.');
  return { cuts: entities.filter(e => e.layer !== boreLayer && (!rear || e.layer !== 'RearFrame_Centerline')), mountingCircles, references, boreFits: actualBoreFits };
}
function verifyDecodedSupportBackingFit(boundaries, reconstructed, bores, work) {
  const parts = /* @__PURE__ */ new Map();
  for (let i = 0; i < boundaries.length; i++) {
    work.spend();
    const b = boundaries[i], part = parts.get(b.ownerId) ?? { holes: [] };
    const ring = straightRing(reconstructed[i], work).map(cad);
    if (b.hole) part.holes.push(ring);
    else {
      if (part.outer) fail('Decoded rear-support Backing owner has multiple perimeters.');
      part.outer = ring;
    }
    parts.set(b.ownerId, part);
  }
  for (const bore of bores) {
    work.spend();
    const part = parts.get(bore.owner);
    if (!part?.outer || !certifiedBoreFit(bore.point, [part.outer, ...part.holes], bore.clearance, work)) fail(`A rear-support bore on Backing part ${bore.owner} does not fit the actual decoded material at its required clearance.`);
  }
}
export { RearSupportVerificationFailure, verifyDecodedSupportBackingFit, verifyRearSupportEntities };
