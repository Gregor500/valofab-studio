// Original Valofab illustrative display/reference model; no physical qualification.

class InfluenceUnavailable extends Error {
  constructor(code) {
    super(code);
    this.code = code;
    this.name = 'InfluenceUnavailable';
  }
  code;
}
function positive(n) {
  if (!Number.isFinite(n) || n <= 0) throw new InfluenceUnavailable('invalid-optical-gap');
}

function resolveInfluenceDistance(input, assumed) {
  const { opticalGapMm: optical, surfaceGapMm: surface } = input;
  const { faceInnerZMm: face, mountZMm: mount, emissionOriginMm: origin } = input.stack ?? {};
  const present = n => n != null;
  const invalid = reason => ({ status: 'invalid', reason });
  if ([optical, surface, face, mount, origin].some(v => present(v) && !Number.isFinite(v))) return invalid('Nonfinite known optical data.');
  if ((present(optical) && optical <= 0) || (present(surface) && surface <= 0) || (present(origin) && origin < 0)) return invalid('Invalid known optical distance or emission origin.');
  const stackGap = present(face) && present(mount) ? face - mount : null;
  if (stackGap !== null && (!Number.isFinite(stackGap) || stackGap <= 0)) return invalid('Invalid known face-to-mount distance.');
  const agrees = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  if (present(surface) && stackGap !== null && !agrees(surface, stackGap)) return invalid('Conflicting known surface and stack distances.');
  const H = surface ?? stackGap;
  if (present(optical) && H != null && optical > H && !agrees(optical, H)) return invalid('Optical gap exceeds known face-to-mount distance.');
  const derived = H !== null && H !== void 0 && present(origin) ? H - origin : null;
  if (derived !== null && (!Number.isFinite(derived) || derived <= 0)) return invalid('Emission origin is not behind the receiving face.');
  if (present(optical) && derived !== null && !agrees(optical, derived)) return invalid('Conflicting known optical distances.');
  if (present(optical)) return { status: 'ready', h: optical, provenance: 'optical-gap', label: 'Known user-supplied optical gap (not independently verified)' };
  if (derived !== null) return { status: 'ready', h: derived, provenance: present(surface) ? 'surface-minus-origin' : 'stack-minus-origin', label: 'Known face-to-mount distance minus known emission origin' };
  if (present(assumed)) {
    if (!Number.isFinite(assumed) || assumed <= 0) return invalid('Assumed visualization distance must be finite and positive.');
    return { status: 'ready', h: assumed, provenance: 'assumed', label: 'Assumed visualization distance; common to all emitters' };
  }
  return { status: 'missing', reason: 'Enter an assumed visualization distance (mm).' };
}

const INFLUENCE_LIMITS = Object.freeze({ maxSamples: 65536, maxDimension: 256, maxOperations: 15e5, maxVertices: 2e4, maxSeats: 1e4, maxComponents: 256, chunkMs: 8, deadlineMs: 1e3 });
function planInfluenceRaster(targets, seats) {
  const L = INFLUENCE_LIMITS;
  if (!targets.length || targets.length > L.maxComponents || seats.length > L.maxSeats) throw new InfluenceUnavailable('geometry-complexity');
  const ids = /* @__PURE__ */ new Set(), counts = /* @__PURE__ */ new Map();
  let vertices = 0;
  const info = targets.map(d => {
    if (ids.has(d.id)) throw new InfluenceUnavailable('duplicate-component');
    ids.add(d.id);
    if (d.holes.length > L.maxVertices) throw new InfluenceUnavailable('geometry-complexity');
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
    for (const ring of [d.outer, ...d.holes]) {
      vertices += ring.length;
      n += ring.length;
      if (ring.length < 3 || vertices > L.maxVertices) throw new InfluenceUnavailable('geometry-complexity');
      for (const p of ring) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new InfluenceUnavailable('nonfinite-geometry');
        if (ring === d.outer) {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        }
      }
    }
    const dx = maxX - minX, dy = maxY - minY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx <= 0 || dy <= 0) throw new InfluenceUnavailable('degenerate-bounds');
    return { componentId: d.id, bounds: { minX, minY, maxX, maxY }, dx, dy, n };
  });
  for (const s of seats) {
    if (!ids.has(s.componentId)) throw new InfluenceUnavailable('unmatched-emitter');
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) throw new InfluenceUnavailable('nonfinite-emitter');
    counts.set(s.componentId, (counts.get(s.componentId) ?? 0) + 1);
  }
  let pitch = Math.max(...info.map(d => Math.max(d.dx, d.dy))) / L.maxDimension;
  if (!Number.isFinite(pitch) || pitch <= 0) throw new InfluenceUnavailable('degenerate-bounds');
  for (let attempt = 0; attempt < 64; attempt++) {
    let totalSamples = 0, totalOperations = 0;
    const components = info.map(d => {
      const width = Math.max(1, Math.min(L.maxDimension, Math.ceil(d.dx / pitch))), height = Math.max(1, Math.min(L.maxDimension, Math.ceil(d.dy / pitch)));
      totalSamples += width * height;
      totalOperations += width * height * (d.n + (counts.get(d.componentId) ?? 0) + 1);
      return { componentId: d.componentId, bounds: d.bounds, width, height, cellWidthMm: d.dx / width, cellHeightMm: d.dy / height };
    });
    if (totalSamples <= L.maxSamples && totalOperations <= L.maxOperations) return { components, totalSamples, totalOperations, cellSizeMm: pitch };
    pitch *= Math.max(1.1, Math.sqrt(Math.max(totalSamples / L.maxSamples, totalOperations / L.maxOperations)));
  }
  throw new InfluenceUnavailable('work-cap');
}

const LOCAL_DOT_RADIUS_MM = 30;
function localDotContribution(distance, radius = LOCAL_DOT_RADIUS_MM) {
  if (!Number.isFinite(radius) || radius <= 0) throw new InfluenceUnavailable('invalid-guide-radius');
  if (!Number.isFinite(distance) || distance < 0) throw new InfluenceUnavailable('invalid-lateral-distance');
  return distance >= radius ? 0 : Math.pow(1 - distance / radius, 3);
}
function localDotRadius(strength) {
  if (!Number.isFinite(strength) || strength < 0) throw new InfluenceUnavailable('nonfinite-influence');
  return 1.35 * Math.min(1, strength);
}

function generalizedInfluence(r, h, angle = 120) {
  positive(h);
  if (!Number.isFinite(angle) || angle < 1 || angle > 179) throw new InfluenceUnavailable('invalid-beam-angle');
  if (!Number.isFinite(r) || r < 0) throw new InfluenceUnavailable('invalid-lateral-distance');
  const m = -Math.log(2) / Math.log(Math.cos((angle * Math.PI) / 360)), d = Math.hypot(h, r);
  const s = Math.pow(50 / d, 2) * Math.pow(h / d, m + 1);
  if (!Number.isFinite(s)) throw new InfluenceUnavailable('nonfinite-influence');
  return s;
}
async function computeHalftoneFrame(input, localRadiusMm = LOCAL_DOT_RADIUS_MM) {
  if (!Number.isFinite(localRadiusMm) || localRadiusMm <= 0) throw new InfluenceUnavailable('invalid-guide-radius');
  const now = input.now ?? (() => performance.now()), start = now();
  let slice = start, operations = 0;
  const check = () => {
    if (input.signal?.aborted) throw new InfluenceUnavailable('cancelled');
    if (input.isCurrent && !input.isCurrent()) throw new InfluenceUnavailable('stale');
    if (now() - start > INFLUENCE_LIMITS.deadlineMs) throw new InfluenceUnavailable('deadline');
  };
  check();
  generalizedInfluence(0, input.h, input.beamAngleDeg ?? 120);
  const validated = planInfluenceRaster(input.targets, input.seats);
  check();
  const plans = validated.components.map(c => {
    const minX = Math.ceil((c.bounds.minX - 1.35) / 3) * 3 || 0, minY = Math.ceil((c.bounds.minY - 1.35) / 3) * 3 || 0;
    const width = Math.floor((c.bounds.maxX + 1.35 - minX) / 3) + 1, height = Math.floor((c.bounds.maxY + 1.35 - minY) / 3) + 1;
    return { componentId: c.componentId, minX, minY, width, height, sources: input.seats.filter(s => s.componentId === c.componentId) };
  });
  const samples = plans.reduce((s, p) => s + p.width * p.height, 0), work = plans.reduce((s, p) => s + p.width * p.height * (p.sources.length + 8), 0);
  if (samples > INFLUENCE_LIMITS.maxSamples || work > INFLUENCE_LIMITS.maxOperations) throw new InfluenceUnavailable('fixed-lattice-work-cap');
  const yieldTask = input.yieldTask ?? (() => new Promise(r => setTimeout(r, 0)));
  const checkpoint = async () => {
    check();
    if (now() - slice >= 6) {
      await yieldTask();
      check();
      slice = now();
    }
  };
  const components = [];
  let pathCharacters = 0;
  for (const p of plans) {
    const paths = [];
    const rows = /* @__PURE__ */ new Map();
    let inventory = 0;
    for (const source of p.sources) {
      const lo = Math.max(0, Math.ceil((source.x - localRadiusMm - p.minX) / 3)),
        hi = Math.min(p.width - 1, Math.floor((source.x + localRadiusMm - p.minX) / 3)),
        first = Math.max(0, Math.ceil((source.y - localRadiusMm - p.minY) / 3)),
        last = Math.min(p.height - 1, Math.floor((source.y + localRadiusMm - p.minY) / 3));
      for (let row = first; row <= last; row++) {
        if (++inventory > INFLUENCE_LIMITS.maxOperations / 8) throw new InfluenceUnavailable('fixed-lattice-work-cap');
        const list = rows.get(row) ?? [];
        list.push({ lo, hi });
        rows.set(row, list);
        if (++operations % 256 === 0) await checkpoint();
      }
    }
    for (const row of [...rows.keys()].sort((a, b) => a - b)) {
      const intervals = rows.get(row).sort((a, b) => a.lo - b.lo || a.hi - b.hi), merged = [];
      for (const interval of intervals) {
        const last = merged[merged.length - 1];
        if (last && interval.lo <= last.hi + 1) last.hi = Math.max(last.hi, interval.hi);
        else merged.push({ ...interval });
      }
      for (const interval of merged)
        for (let col = interval.lo; col <= interval.hi; col++) {
          const x = p.minX + col * 3, y = p.minY + row * 3;
          let s = 0;
          for (const source of p.sources) {
            const distance = Math.hypot(x - source.x, y - source.y);
            s += localDotContribution(distance, localRadiusMm);
            if (++operations % 256 === 0) await checkpoint();
          }
          const radius = localDotRadius(s);
          if (radius > 0) {
            const r = radius.toFixed(4);
            const arc = 'M' + (x - radius).toFixed(4) + ',' + y + 'a' + r + ',' + r + ' 0 1 0 ' + (2 * radius).toFixed(4) + ',0a' + r + ',' + r + ' 0 1 0 -' + (2 * radius).toFixed(4) + ',0Z';
            if (pathCharacters + arc.length > 8 * 1024 * 1024) throw new InfluenceUnavailable('fixed-lattice-byte-cap');
            pathCharacters += arc.length;
            paths.push(arc);
          }
          operations += 8;
          if (operations % 256 < 8) await checkpoint();
        }
    }
    check();
    components.push({ componentId: p.componentId, minX: p.minX, minY: p.minY, path: paths.join('') });
    await checkpoint();
  }
  check();
  return { identity: input.identity, h: input.h, pitchMm: 3, components };
}
export { INFLUENCE_LIMITS, InfluenceUnavailable, LOCAL_DOT_RADIUS_MM, computeHalftoneFrame, generalizedInfluence, localDotContribution, localDotRadius, planInfluenceRaster, resolveInfluenceDistance };
