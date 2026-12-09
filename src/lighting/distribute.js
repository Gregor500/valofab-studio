// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { faceSamples, quality, qualityBeats } from './uniformity.js';
import { firstOccurrences } from './firstOccurrence.js';
import { iterateKeyPrefix, PREFIX_WORK_LIMIT } from './keyPrefix.js';
import { feasibleCentres, centreIn, interiorRepresentative } from './centres.js';
import { engineeringDigest } from './digest.js';
import { DomainIndex, ringBounds } from './spatialIndex.js';
import { CoverageQuery, gainBeats } from './coverageIndex.js';
import { fits, prepareFits, rectangle, polygonsOverlap, validateDomain } from './geometry.js';
import { certify, coverage, coverageGain } from './certify.js';
import { WorkBudget, BudgetExhausted } from './budget.js';
import { canonicalDomain, frameDomain, frameSeat, minimumRectangleLongAxis } from './frame.js';
const area = r =>
  Math.abs(
    r.reduce((s, p, i) => {
      const q = r[(i + 1) % r.length];
      return s + p.x * q.y - q.x * p.y;
    }, 0) / 2,
  );
function quotas(input, domains) {
  if (input.totalCount === undefined) return input.counts;
  if (!Number.isInteger(input.totalCount) || input.totalCount < 0) throw new Error('invalid-count');
  const q = {}, weights = {};
  let used = 0;
  for (const d of domains) {
    const floor = Math.max(1, (input.pins ?? []).filter(p => p.componentId === d.id).length);
    const n = input.counts?.[d.id] ?? floor;
    if (!Number.isInteger(n) || n < floor) throw new Error('blocked-count');
    q[d.id] = n;
    used += n;
    weights[d.id] = area(d.outer) - d.holes.reduce((a, h) => a + area(h), 0);
    if (input.uniformity) {
      const perimeter = [d.outer, ...d.holes].reduce((sum, r) => sum + r.reduce((n, p, i) => n + Math.hypot(p.x - r[(i + 1) % r.length].x, p.y - r[(i + 1) % r.length].y), 0), 0);
      const pitch = Math.sqrt(input.alongMm * input.crossMm);
      weights[d.id] = Math.max(weights[d.id], (perimeter * pitch) / 2);
    }
  }
  if (used > input.totalCount) throw new Error('blocked-count');
  const free = domains.filter(d => input.counts?.[d.id] === undefined), weight = free.reduce((s, d) => s + weights[d.id], 0), remaining = input.totalCount - used;
  if (!free.length && remaining) throw new Error('blocked-count');
  const residual = free
    .map(d => {
      const exact = weight ? (remaining * weights[d.id]) / weight : remaining / free.length, n = Math.floor(exact);
      q[d.id] += n;
      used += n;
      return { id: d.id, remainder: exact - n };
    })
    .sort((a, b) => b.remainder - a.remainder || a.id.localeCompare(b.id));
  for (let i = 0; used < input.totalCount; i++, used++) q[residual[i % residual.length].id]++;
  return q;
}
export function distribute(input) {
  if (input.frame) {
    const f = input.frame;
    if (![f.origin.x, f.origin.y, f.angle].every(Number.isFinite)) throw new Error('invalid-job-frame');
    const r = distribute({ ...input, frame: undefined, domains: input.domains.map(d => frameDomain(d, f)), targets: input.targets?.map(d => frameDomain(d, f)), pins: input.pins?.map(s => frameSeat(s, f)), angle: input.angle === undefined ? undefined : input.angle - f.angle });
    return { ...r, seats: r.seats.map(s => frameSeat(s, f, true)) };
  }
  const { body, alongMm, crossMm } = input;
  if (![body.length, body.width, alongMm, crossMm].every(n => Number.isFinite(n) && n > 0)) throw new Error('invalid-input');
  const reserve = input.reserveMm ?? 2, gap = input.gapMm ?? 2, cap = input.maxCandidates ?? 200000, budget = input.budget ?? new WorkBudget();
  if (![reserve, gap, cap].every(n => Number.isFinite(n) && n >= 0) || !Number.isInteger(cap)) throw new Error('invalid-input');
  const domains = input.domains.map(canonicalDomain).sort((a, b) => a.id.localeCompare(b.id));
  if (new Set(domains.map(d => d.id)).size !== domains.length) throw new Error('duplicate-component');
  if (new Set((input.pins ?? []).map(p => p.key)).size !== (input.pins ?? []).length) throw new Error('duplicate-module');
  const seats = [], issues = [];
  let candidateCount = 0;
  try {
    const counts = quotas(input, domains);
    for (const d of domains) {
      budget.tick();
      budget.measure('validation', () => validateDomain(d, budget));
      const target = input.targets?.find(t => t.id === d.id) ?? d;
      budget.measure('validation', () => validateDomain(target, budget));
      const pins = (input.pins ?? []).filter(p => p.componentId === d.id).map(p => ({ ...p, pinned: true }));
      for (let i = 0; i < pins.length; i++) if (!fits(pins[i], body, d, reserve, budget) || pins.slice(0, i).some(t => polygonsOverlap(rectangle(pins[i], body, gap / 2), rectangle(t, body, gap / 2)))) issues.push('blocked-lock:' + pins[i].key);
      const wanted = counts?.[d.id];
      if (wanted !== undefined && (!Number.isInteger(wanted) || wanted < Math.max(1, pins.length))) {
        issues.push('blocked-count:' + d.id);
        seats.push(...pins);
        continue;
      }
      const axes = input.sourceAligned ? [0] : [...new Set([budget.measure('axis', () => minimumRectangleLongAxis(d, budget)), 0, 45, 90, 135].map(n => Math.round(n * 1e8) / 1e8))];
      const feasibleCache = new Map();
      const fitCache = new Map();
      const preparedFit = budget.measure('body-prepare', () => prepareFits(d, body, reserve, budget));
      const cachedFit = seat => {
        const k = seat.x + ':' + seat.y + ':' + seat.angle;
        if (!fitCache.has(k))
          fitCache.set(
            k,
            budget.measure('body', () => preparedFit(seat)),
          );
        return fitCache.get(k);
      };
      const fragmentIndexes = new Map();
      const indexFor = f => {
        let index = fragmentIndexes.get(f);
        if (!index) {
          index = budget.measure('index-build', () => new DomainIndex(f, budget));
          fragmentIndexes.set(f, index);
        }
        return index;
      };
      const centreInside = (fs, p) => fs.some(f => indexFor(f).inside(p));
      const representativeCache = new Map();
      const representativeFor = f => {
        if (!representativeCache.has(f)) representativeCache.set(f, interiorRepresentative(f, budget));
        return representativeCache.get(f);
      };
      const samples = input.uniformity ? faceSamples(target, wanted === undefined ? 8 : 12, budget) : null;
      let winner = null, completeSeed = null, bestArea = Infinity, winnerKey = '';
      const componentStart = budget.operations;
      let completed = 0;
      const phases = input.uniformity
        ? wanted !== undefined
          ? [
              [0.5, 0.5],
              [-1, -1],
              [-2, 0.5],
              [0, 0.5],
              [0.5, 0],
              [0, 0],
            ]
          : [
              [0.5, 0.5],
              [0, 0.5],
              [0.5, 0],
              [0, 0],
            ]
        : [
            [0.5, 0.5],
            [0.5, 0],
          ];
      const constructions =
        input.uniformity && wanted !== undefined
          ? [{ axis: axes[0], phasePair: phases[0] }, { axis: axes[0], phasePair: phases[2] }, ...axes.map(axis => ({ axis, phasePair: phases[1] })), ...axes.slice(1).map(axis => ({ axis, phasePair: phases[0] })), ...axes.flatMap(axis => phases.slice(3).map(phasePair => ({ axis, phasePair })))]
          : axes.flatMap(axis => phases.map(phasePair => ({ axis, phasePair })));
      constructions: for (const { axis, phasePair } of constructions)
        for (const turn of input.angle !== undefined ? [input.angle - axis] : input.sourceAligned ? [0] : [0, 90]) {
          if (input.uniformity && winner && ((bestArea === 0 && completed >= (wanted === undefined ? 2 : 8)) || budget.operations - componentStart > Math.max(50000, 400000 / domains.length) || budget.operations > budget.limits.maxOperations - 500000)) break constructions;
          budget.count('constructionsStarted');
          let [phaseX, phase] = phasePair;
          if (phaseX === -2) phaseX = 0.5;
          const constructionKey = (input.uniformity ? phaseX + ':' : '') + axis + ':' + phase + ':' + turn;
          const angle = axis + turn, rad = (axis * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
          const points = d.outer.map(p => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }));
          const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x)), minY = Math.min(...points.map(p => p.y)), maxY = Math.max(...points.map(p => p.y));
          if (phaseX === -1) {
            const turnRad = (turn * Math.PI) / 180, bodyX = Math.abs(Math.cos(turnRad)) * body.length + Math.abs(Math.sin(turnRad)) * body.width, bodyY = Math.abs(Math.sin(turnRad)) * body.length + Math.abs(Math.cos(turnRad)) * body.width;
            const nx = Math.max(1, Math.min(Math.ceil((maxX - minX) / alongMm), 1 + Math.floor((maxX - minX - bodyX - 2 * reserve) / alongMm))), ny = Math.max(1, Math.min(Math.ceil((maxY - minY) / crossMm), 1 + Math.floor((maxY - minY - bodyY - 2 * reserve) / crossMm)));
            phaseX = ((((minX + maxX - (nx - 1) * alongMm) / 2 / alongMm) % 1) + 1) % 1;
            phase = ((((minY + maxY - (ny - 1) * crossMm) / 2 / crossMm) % 1) + 1) % 1;
          }
          if (!feasibleCache.has(angle))
            feasibleCache.set(
              angle,
              budget.measure('feasible', () => feasibleCentres(d, body, angle, reserve, budget)),
            );
          const feasible = feasibleCache.get(angle);
          const local = [...pins];
          const selectedFootprints = new Set();
          const candidate = (x, y, key) => ({ key, componentId: d.id, x: x * c - y * s, y: x * s + y * c, angle, rowAngle: axis });
          const valid = seat => {
            budget.tick(1 + local.length);
            return (
              centreInside(feasible, seat) &&
              cachedFit(seat) &&
              !local.some(t => {
                const radius = (Math.hypot(body.length, body.width) + gap * 2) / 2, other = t.body ?? body, otherRadius = (Math.hypot(other.length, other.width) + gap * 2) / 2;
                if (Math.hypot(seat.x - t.x, seat.y - t.y) > radius + otherRadius) return false;
                return polygonsOverlap(rectangle(seat, body, gap / 2), rectangle(t, body, gap / 2));
              })
            );
          };
          const selectionSamples = input.uniformity && wanted !== undefined ? faceSamples(target, phasePair[0] >= 0 ? 12 : 8, budget) : samples;
          const reservoir = [];
          let reservoirOpen = true;
          const admit = seat => {
            if (++candidateCount > cap) throw new BudgetExhausted('work-cap');
            if (input.uniformity && wanted !== undefined && reservoirOpen) {
              if (centreInside(feasible, seat) && cachedFit(seat)) reservoir.push(seat);
              return;
            }
            if (wanted !== undefined && local.length >= wanted) return;
            if (valid(seat)) local.push(seat);
          };
          const rowStart = Math.floor(minY / crossMm - phase), rowEnd = Math.ceil(maxY / crossMm - phase), colStart = Math.floor(minX / alongMm - phaseX), colEnd = Math.ceil(maxX / alongMm - phaseX);
          if (input.uniformity && wanted !== undefined && phasePair[0] >= 0) {
            const tr = (turn * Math.PI) / 180, bx = Math.abs(Math.cos(tr)) * body.length + Math.abs(Math.sin(tr)) * body.width, by = Math.abs(Math.sin(tr)) * body.length + Math.abs(Math.cos(tr)) * body.width;
            const width = maxX - minX, height = maxY - minY, material = area(d.outer) - d.holes.reduce((n, h) => n + area(h), 0);
            const slots = Math.max(wanted, Math.ceil((wanted * width * height) / Math.max(material, 1)));
            let nx = Math.max(1, Math.round(Math.sqrt((slots * width) / height))), ny = Math.ceil(slots / nx);
            nx = Math.min(nx, Math.max(1, Math.floor((width - 2 * reserve + gap) / (bx + gap + 1e-4))));
            ny = Math.max(ny, Math.ceil(slots / nx));
            const dx = width / nx, dy = height / ny;
            for (let row = 0; row < ny; row++)
              for (let col = 0; col < nx; col++)
                admit(
                  candidate(
                    minX + Math.max(dx / 2, bx / 2 + reserve + 1e-4) + col * (nx > 1 ? (width - 2 * Math.max(dx / 2, bx / 2 + reserve + 1e-4)) / (nx - 1) : 0),
                    minY + Math.max(dy / 2, by / 2 + reserve + 1e-4) + row * (ny > 1 ? (height - 2 * Math.max(dy / 2, by / 2 + reserve + 1e-4)) / (ny - 1) : 0),
                    d.id + ':axis:' + axis + ':count-grid:' + nx + ':' + ny + ':' + row + ':' + col,
                  ),
                );
            if (reservoir.length < wanted) {
              const sx = Math.max(bx + gap, Math.min(dx / 2, alongMm / 2)), sy = Math.max(by + gap, Math.min(dy / 2, crossMm / 2));
              const cx = Math.max(1, Math.floor((width - 2 * reserve + gap) / sx)), cy = Math.max(1, Math.floor((height - 2 * reserve + gap) / sy));
              for (let row = 0; row < cy; row++) for (let col = 0; col < cx; col++) admit(candidate((minX + maxX) / 2 + (col - (cx - 1) / 2) * sx, (minY + maxY) / 2 + (row - (cy - 1) / 2) * sy, d.id + ':axis:' + axis + ':count-reservoir:' + row + ':' + col));
            }
          } else {
            for (let row = rowStart; row <= rowEnd; row++)
              for (let col = colStart; col <= colEnd; col++) admit(candidate((col + phaseX) * alongMm, (row + phase) * crossMm, d.id + ':axis:' + axis + ':phase:' + phase + (input.uniformity ? ':phaseX:' + phaseX : '') + ':turn:' + turn + ':row:' + row + ':seat:' + col));
          }
          if (input.uniformity && wanted !== undefined) {
            const nearest = selectionSamples.points.map(p => local.reduce((n, s) => Math.min(n, Math.hypot(p.x - s.x, p.y - s.y)), Infinity));
            while (local.length < wanted && reservoir.length) {
              if (wanted - local.length >= reservoir.length) {
                for (const seat of reservoir) if (valid(seat) && local.length < wanted) local.push(seat);
                reservoir.length = 0;
                break;
              }
              let best = -1, bestScore = Infinity;
              for (let i = 0; i < reservoir.length; i += Math.max(1, Math.floor(reservoir.length / 64))) {
                const seat = reservoir[i];
                let radius = 0, sum = 0;
                for (let j = 0; j < selectionSamples.points.length; j++) {
                  budget.tick();
                  const p = selectionSamples.points[j], distance = Math.min(nearest[j], Math.hypot(p.x - seat.x, p.y - seat.y));
                  radius = Math.max(radius, distance);
                  sum += distance * distance;
                }
                const separation = local.reduce((n, s) => Math.min(n, Math.hypot(s.x - seat.x, s.y - seat.y)), Infinity), scale = Math.sqrt(selectionSamples.area / wanted);
                const score = phasePair[0] < 0 ? radius + Math.sqrt(sum / selectionSamples.points.length) * 0.01 : radius + Math.sqrt(sum / selectionSamples.points.length) * 0.2 + Math.max(0, 0.65 * scale - separation);
                if (score < bestScore && valid(seat)) {
                  best = i;
                  bestScore = score;
                }
              }
              if (best < 0) break;
              const selected = reservoir.splice(best, 1)[0];
              local.push(selected);
              selectionSamples.points.forEach((p, j) => {
                budget.tick();
                nearest[j] = Math.min(nearest[j], Math.hypot(p.x - selected.x, p.y - selected.y));
              });
            }
          }
          reservoirOpen = false;
          for (const fragment of feasible) {
            budget.tick();
            if (local.some(p => indexFor(fragment).inside(p))) continue;
            const representative = representativeFor(fragment);
            if (!representative) continue;
            const rowY = -representative.x * s + representative.y * c, fragmentKey = engineeringDigest(fragment.outer).slice(0, 12);
            for (let col = colStart; col <= colEnd; col++) admit(candidate((col + phaseX) * alongMm, rowY, d.id + ':axis:' + axis + ':infill-fragment:' + fragmentKey + ':row:' + rowY.toFixed(5) + ':seat:' + col));
            if (!local.some(p => centreIn([fragment], p))) admit({ ...candidate(representative.x * c + representative.y * s, rowY, d.id + ':axis:' + axis + ':infill-fragment:' + fragmentKey + ':representative'), x: representative.x, y: representative.y });
          }
          const step = Math.max(1, Math.min(body.width / 2, alongMm / 4, crossMm / 4));
          if (!local.length || (wanted !== undefined && local.length < wanted)) {
            scan: for (let y = minY + reserve; y < maxY; y += step)
              for (let x = minX + reserve; x < maxX; x += step) {
                budget.tick();
                if (local.length && wanted === undefined) break scan;
                if (wanted !== undefined && local.length >= wanted) break scan;
                admit(candidate(x, y, d.id + ':axis:' + axis + ':infill:' + x.toFixed(3) + ':' + y.toFixed(3)));
              }
          }
          if (input.uniformity && wanted !== undefined && phasePair[0] >= 0 && local.length === wanted) {
            const repairStart = budget.operations;
            let uncovered = coverage(target, local, alongMm, crossMm, budget).uncoveredAreaMm2;
            if (uncovered > 0 && uncovered < samples.area * 0.03)
              for (let round = 0; round < 6 && uncovered > 0; round++) {
                let best;
                const directions = [
                  [1, 0],
                  [-1, 0],
                  [0, 1],
                  [0, -1],
                  [1, 1],
                  [-1, -1],
                  [1, -1],
                  [-1, 1],
                ];
                repair: for (let i = 0; i < local.length; i++) {
                  if (local[i].pinned) continue;
                  for (const [dx, dy] of directions) {
                    if (budget.operations - repairStart > 120000 || budget.operations > budget.limits.maxOperations - 500000) break repair;
                    const old = local[i], seat = { ...old, x: old.x + (dx * alongMm) / 16, y: old.y + (dy * crossMm) / 16 };
                    if (!cachedFit(seat) || local.some((s, j) => j !== i && polygonsOverlap(rectangle(seat, body, gap / 2), rectangle(s, body, gap / 2)))) continue;
                    const next = local.map((s, j) => (j === i ? seat : s)), a = coverage(target, next, alongMm, crossMm, budget).uncoveredAreaMm2;
                    if (a < uncovered && (!best || a < best.area)) best = { i, seat, area: a };
                    if (best?.area === 0) break;
                  }
                  if (best?.area === 0) break;
                }
                if (!best) break;
                local[best.i] = best.seat;
                uncovered = best.area;
              }
          }
          let audit = { ...certify([d], local, body, alongMm, crossMm, reserve, gap)[0], ...budget.measure('accepted-coverage', () => coverage(target, local, alongMm, crossMm, budget)) };
          if (wanted === undefined && !(bestArea === 0 && winner && local.length >= winner.length)) {
            for (let fill = 0; fill < 256 && audit.uncoveredAreaMm2 > 0; fill++) {
              if (bestArea === 0 && winner && local.length >= winner.length) break;
              if (input.uniformity && completeSeed && (budget.operations - componentStart > 400000 || budget.operations > budget.limits.maxOperations - 500000)) break;
              budget.tick();
              let chosen = null, bestGain = null;
              const footprints = new Set();
              const gainQuery = input.frontier ? null : budget.measure('gain-prepare', () => new CoverageQuery(audit, alongMm, crossMm, budget));
              const rings = [...audit.uncoveredRings].sort((a, b) => area(b) - area(a));
              budget.count('fills');
              budget.count(
                'rawPoints',
                rings.reduce((n, r) => n + r.length, 0),
              );
              const bounds = rings.map(r => ringBounds(r, budget));
              const rawPoints = input.firstOccurrence
                ? []
                : rings.flatMap(r =>
                    r.map((p, i) => {
                      budget.tick();
                      return { x: (p.x + r[(i + 1) % r.length].x) / 2, y: (p.y + r[(i + 1) % r.length].y) / 2 };
                    }),
                  );
              const rx = (Math.abs(c) * alongMm + Math.abs(s) * crossMm) / 2, ry = (Math.abs(s) * alongMm + Math.abs(c) * crossMm) / 2;
              let resumedIndex = 0;
              if (input.frontier && !input.firstOccurrence) {
                const fragments = feasible.flatMap(f => {
                    budget.tick();
                    const rep = representativeFor(f);
                    return rep ? [{ index: indexFor(f), rep }] : [];
                  }),
                  stream = iterateKeyPrefix(fragments, rawPoints, budget, input.prefixWorkLimit ?? PREFIX_WORK_LIMIT);
                let declined = false;
                while (true) {
                  const step = budget.measure('prefix-completion', () => stream.next());
                  if (step.done) break;
                  const value = step.value;
                  if (!value) {
                    declined = true;
                    budget.count('prefixCompletionFallbacks');
                    break;
                  }
                  const p = value.point, ordinal = value.ordinal;
                  if (
                    !bounds.some(r => {
                      budget.tick();
                      return p.x + rx >= r.x0 && p.x - rx <= r.x1 && p.y + ry >= r.y0 && p.y - ry <= r.y1;
                    })
                  )
                    continue;
                  budget.count('prefixSurvivingKeys');
                  if (++candidateCount > cap) throw new BudgetExhausted('work-cap');
                  const i = resumedIndex++;
                  const seat = { key: d.id + ':axis:' + axis + ':phase:' + phase + ':fill:' + fill + ':candidate:' + i, componentId: d.id, x: p.x, y: p.y, angle, rowAngle: axis };
                  if (!valid(seat)) continue;
                  budget.count('validCandidates');
                  const footprint = JSON.stringify(rectangle({ ...seat, body: undefined, angle: seat.rowAngle ?? seat.angle }, { length: alongMm, width: crossMm }));
                  if (footprints.has(footprint) || selectedFootprints.has(footprint)) continue;
                  footprints.add(footprint);
                  budget.count('frontierScored');
                  const exact = budget.measure('gain-legacy', () => coverageGain(audit, seat, alongMm, crossMm, budget));
                  if (Number.isFinite(exact) && exact > 0) {
                    chosen = seat;
                    bestGain = { lo: exact, hi: exact, estimate: exact, legacy: () => exact };
                    budget.count('prefixSelectedOrdinal:' + ordinal);
                    budget.count('prefixSelectedFilteredIndex:' + i);
                    budget.count('frontierUnmaterializedSuffixFills');
                    stream.return(undefined);
                    break;
                  }
                }
                if (!chosen && !declined) budget.count('prefixCompletedNoPositive');
              }
              if (input.frontier && input.firstOccurrence) {
                function* originalCandidates() {
                  for (const f of feasible) {
                    budget.tick();
                    const rep = representativeFor(f);
                    if (!rep) continue;
                    yield rep;
                    const index = indexFor(f);
                    for (const r of rings)
                      for (let i = 0; i < r.length; i++) {
                        budget.tick();
                        budget.count('v2RawQueries');
                        const a = r[i], b = r[(i + 1) % r.length], raw = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, p = index.candidate(raw, rep);
                        if (p) yield p;
                      }
                  }
                }
                const stream = firstOccurrences(originalCandidates(), budget);
                let i = 0;
                while (true) {
                  const step = budget.measure('v2-generation', () => stream.next());
                  if (step.done) break;
                  const p = step.value;
                  if (
                    !bounds.some(r => {
                      budget.tick();
                      return p.x + rx >= r.x0 && p.x - rx <= r.x1 && p.y + ry >= r.y0 && p.y - ry <= r.y1;
                    })
                  )
                    continue;
                  if (++candidateCount > cap) throw new BudgetExhausted('work-cap');
                  const seat = { key: d.id + ':axis:' + axis + ':phase:' + phase + ':fill:' + fill + ':candidate:' + i++, componentId: d.id, x: p.x, y: p.y, angle, rowAngle: axis };
                  if (!valid(seat)) continue;
                  budget.count('validCandidates');
                  const footprint = JSON.stringify(rectangle({ ...seat, body: undefined, angle: seat.rowAngle ?? seat.angle }, { length: alongMm, width: crossMm }));
                  if (footprints.has(footprint) || selectedFootprints.has(footprint)) continue;
                  footprints.add(footprint);
                  budget.count('frontierScored');
                  const exact = budget.measure('gain-legacy', () => coverageGain(audit, seat, alongMm, crossMm, budget));
                  if (Number.isFinite(exact) && exact > 0) {
                    const ranked = input.uniformity && winner && bestArea === 0 && samples;
                    if (!chosen || !ranked || qualityBeats(quality(samples, [...local, seat], budget), quality(samples, [...local, chosen], budget))) {
                      chosen = seat;
                      bestGain = { lo: exact, hi: exact, estimate: exact, legacy: () => exact };
                    }
                    budget.count('v2SelectedFills');
                    if (!ranked || i >= 8 || budget.operations - componentStart > 400000) {
                      budget.count('frontierUnmaterializedSuffixFills');
                      stream.return(undefined);
                      break;
                    }
                  }
                }
              }
              if (!chosen && !input.firstOccurrence) {
                const candidatesUnsorted = budget.measure('projection', () =>
                  feasible.flatMap(f => {
                    const rep = representativeFor(f);
                    if (!rep) return [];
                    const index = indexFor(f);
                    return [
                      rep,
                      ...rawPoints.flatMap(raw => {
                        budget.tick();
                        const p = index.candidate(raw, rep);
                        return p ? [p] : [];
                      }),
                    ];
                  }),
                );
                const unique = new Map(
                  candidatesUnsorted.map(p => {
                    budget.tick();
                    return [p.x.toFixed(5) + ':' + p.y.toFixed(5), p];
                  }),
                );
                const candidates = [...unique.values()].filter(p =>
                  bounds.some(r => {
                    budget.tick();
                    return p.x + rx >= r.x0 && p.x - rx <= r.x1 && p.y + ry >= r.y0 && p.y - ry <= r.y1;
                  }),
                );
                budget.count('uniqueCandidates', candidates.length);
                for (let i = resumedIndex; i < candidates.length; i++) {
                  const p = candidates[i];
                  if (++candidateCount > cap) throw new BudgetExhausted('work-cap');
                  const seat = { key: d.id + ':axis:' + axis + ':phase:' + phase + ':fill:' + fill + ':candidate:' + i, componentId: d.id, x: p.x, y: p.y, angle, rowAngle: axis };
                  if (!input.uniformity && bestGain && budget.measure('gain-bound', () => gainQuery.potentialUpper(seat)) < bestGain.lo) {
                    budget.count('gainBoundPruned');
                    continue;
                  }
                  if (!valid(seat)) continue;
                  budget.count('validCandidates');
                  if (input.frontier) {
                    const footprint = JSON.stringify(rectangle({ ...seat, body: undefined, angle: seat.rowAngle ?? seat.angle }, { length: alongMm, width: crossMm }));
                    if (footprints.has(footprint) || selectedFootprints.has(footprint)) continue;
                    footprints.add(footprint);
                    budget.count('frontierScored');
                    const exact = budget.measure('gain-legacy', () => coverageGain(audit, seat, alongMm, crossMm, budget));
                    if (Number.isFinite(exact) && exact > 0) {
                      chosen = seat;
                      bestGain = { lo: exact, hi: exact, estimate: exact, legacy: () => exact };
                      budget.count('frontierNotEvaluated', candidates.length - i - 1);
                      break;
                    }
                    continue;
                  }
                  const improvement = budget.measure('gain', () => gainQuery.score(seat));
                  if (gainBeats(improvement, bestGain) || (input.uniformity && chosen && samples && improvement.lo > 0 && bestGain && improvement.hi >= bestGain.lo && qualityBeats(quality(samples, [...local, seat], budget), quality(samples, [...local, chosen], budget)))) {
                    bestGain = improvement;
                    chosen = seat;
                  }
                }
              }
              if (!chosen || !bestGain) break;
              budget.count('acceptedFills');
              local.push(chosen);
              if (input.frontier) selectedFootprints.add(JSON.stringify(rectangle({ ...chosen, body: undefined, angle: chosen.rowAngle ?? chosen.angle }, { length: alongMm, width: crossMm })));
              const nextCoverage = budget.measure('accepted-coverage', () => coverage(target, local, alongMm, crossMm, budget));
              if (input.frontier && (!Number.isFinite(nextCoverage.uncoveredAreaMm2) || nextCoverage.uncoveredAreaMm2 < 0 || nextCoverage.uncoveredAreaMm2 >= audit.uncoveredAreaMm2)) {
                local.pop();
                budget.count('frontierNonprogress');
                break;
              }
              audit = { ...audit, ...nextCoverage };
            }
          }
          if (input.frontier && !input.uniformity && audit.uncoveredAreaMm2 === 0) {
            budget.tick(local.length * local.length + local.length * (d.outer.length + d.holes.reduce((n, h) => n + h.length, 0)));
            const fresh = certify([d], local, body, alongMm, crossMm, reserve, gap)[0];
            if (fresh.bodyValid && pins.every(p => local.some(s => s.key === p.key))) {
              winner = local;
              bestArea = 0;
              winnerKey = constructionKey;
              budget.count('frontierCompleteConstructions');
              break constructions;
            }
          }
          if (input.uniformity && audit.bodyValid && audit.uncoveredAreaMm2 === 0 && !completeSeed) completeSeed = local.slice();
          completed++;
          budget.count('constructionsCompleted');
          if (
            audit.bodyValid &&
            (wanted === undefined || local.length === wanted) &&
            (audit.uncoveredAreaMm2 < bestArea ||
              (audit.uncoveredAreaMm2 === bestArea &&
                (!winner ||
                  local.length < winner.length ||
                  (local.length === winner.length &&
                    (samples ? qualityBeats(quality(samples, local, budget), quality(samples, winner, budget)) && qualityBeats(quality(faceSamples(target, 17, budget), local, budget), quality(faceSamples(target, 17, budget), winner, budget)) : constructionKey.localeCompare(winnerKey) < 0)))))
          ) {
            winner = local;
            winnerKey = constructionKey;
            bestArea = audit.uncoveredAreaMm2;
          }
        }
      const accepted = winner ?? pins;
      if (wanted === undefined && winner && !input.uniformity) {
        for (let j = accepted.length - 1; j >= 0; j--) {
          if (accepted[j].pinned) continue;
          budget.tick();
          const reduced = accepted.filter((_, k) => k !== j);
          if (!reduced.length) continue;
          const check = budget.measure('pruning', () => coverage(target, reduced, alongMm, crossMm, budget));
          if (check.uncoveredAreaMm2 <= bestArea) {
            accepted.splice(j, 1);
            bestArea = check.uncoveredAreaMm2;
          }
        }
      }
      if (input.uniformity && wanted === undefined && winner && samples) {
        const unpruned = accepted.slice();
        const pruneStart = budget.operations, pruneSamples = faceSamples(target, 17, budget);
        for (let round = 0; round < 8; round++) {
          let best = null, bestQuality = null;
          for (let j = 0; j < accepted.length; j++) {
            if (accepted[j].pinned || accepted.length <= 1) continue;
            if (budget.operations - pruneStart > 60000 || budget.operations > budget.limits.maxOperations - 300000) break;
            const reduced = accepted.filter((_, k) => k !== j), q = quality(pruneSamples, reduced, budget);
            if (bestQuality && !qualityBeats(q, bestQuality)) continue;
            if (coverage(target, reduced, alongMm, crossMm, budget).uncoveredAreaMm2 > bestArea) continue;
            best = reduced;
            bestQuality = q;
          }
          if (!best) break;
          accepted.splice(0, accepted.length, ...best);
        }
        const fallback = (completeSeed ?? unpruned).slice();
        for (let j = fallback.length - 1; j >= 0 && budget.operations - pruneStart < 100000; j--) {
          if (fallback[j].pinned || fallback.length <= 1) continue;
          const reduced = fallback.filter((_, k) => k !== j);
          if (coverage(target, reduced, alongMm, crossMm, budget).uncoveredAreaMm2 <= bestArea) fallback.splice(j, 1);
        }
        if (fallback.length === accepted.length && !qualityBeats(quality(pruneSamples, accepted, budget), quality(pruneSamples, fallback, budget))) accepted.splice(0, accepted.length, ...fallback);
      }
      if (!accepted.length) issues.push('component-unserved:' + d.id);
      if (bestArea > 0) issues.push('coverage-gap:' + d.id);
      if (wanted !== undefined && accepted.length !== wanted) issues.push('search-exhausted-count:' + d.id);
      budget.count('componentsCompleted');
      seats.push(...accepted);
    }
    return { seats, issues, candidateCount };
  } catch (error) {
    if (error instanceof BudgetExhausted) return { seats, issues: [...issues, 'search-exhausted', 'budget:' + error.reason], candidateCount };
    if (error instanceof Error && error.message === 'blocked-count') return { seats: [], issues: ['blocked-count'], candidateCount };
    throw error;
  }
}
