// ../reference/lighting-source/lighting/influencePreview.ts
var InfluenceUnavailable = class extends Error {
  constructor(code) {
    super(code);
    this.code = code;
    this.name = "InfluenceUnavailable";
  }
  code;
};
function positive(n) {
  if (!Number.isFinite(n) || n <= 0)
    throw new InfluenceUnavailable("invalid-optical-gap");
}
function resolveInfluenceDistance(input, assumed) {
  const { opticalGapMm: optical, surfaceGapMm: surface } = input;
  const {
    faceInnerZMm: face,
    mountZMm: mount,
    emissionOriginMm: origin
  } = input.stack ?? {};
  const present = (n) => n != null;
  const invalid = (reason) => ({
    status: "invalid",
    reason
  });
  if ([optical, surface, face, mount, origin].some(
    (v) => present(v) && !Number.isFinite(v)
  ))
    return invalid("Nonfinite known optical data.");
  if (present(optical) && optical <= 0 || present(surface) && surface <= 0 || present(origin) && origin < 0)
    return invalid("Invalid known optical distance or emission origin.");
  const stackGap = present(face) && present(mount) ? face - mount : null;
  if (stackGap !== null && (!Number.isFinite(stackGap) || stackGap <= 0))
    return invalid("Invalid known face-to-mount distance.");
  const agrees = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  if (present(surface) && stackGap !== null && !agrees(surface, stackGap))
    return invalid("Conflicting known surface and stack distances.");
  const H = surface ?? stackGap;
  if (present(optical) && H != null && optical > H && !agrees(optical, H))
    return invalid("Optical gap exceeds known face-to-mount distance.");
  const derived = H !== null && H !== void 0 && present(origin) ? H - origin : null;
  if (derived !== null && (!Number.isFinite(derived) || derived <= 0))
    return invalid("Emission origin is not behind the receiving face.");
  if (present(optical) && derived !== null && !agrees(optical, derived))
    return invalid("Conflicting known optical distances.");
  if (present(optical))
    return {
      status: "ready",
      h: optical,
      provenance: "optical-gap",
      label: "Known user-supplied optical gap (not independently verified)"
    };
  if (derived !== null)
    return {
      status: "ready",
      h: derived,
      provenance: present(surface) ? "surface-minus-origin" : "stack-minus-origin",
      label: "Known face-to-mount distance minus known emission origin"
    };
  if (present(assumed)) {
    if (!Number.isFinite(assumed) || assumed <= 0)
      return invalid(
        "Assumed visualization distance must be finite and positive."
      );
    return {
      status: "ready",
      h: assumed,
      provenance: "assumed",
      label: "Assumed visualization distance; common to all emitters"
    };
  }
  return {
    status: "missing",
    reason: "Enter an assumed visualization distance (mm)."
  };
}
var INFLUENCE_LIMITS = Object.freeze({
  maxSamples: 65536,
  maxDimension: 256,
  maxOperations: 15e5,
  maxVertices: 2e4,
  maxSeats: 1e4,
  maxComponents: 256,
  chunkMs: 8,
  deadlineMs: 1e3
});
function planInfluenceRaster(targets, seats) {
  const L = INFLUENCE_LIMITS;
  if (!targets.length || targets.length > L.maxComponents || seats.length > L.maxSeats)
    throw new InfluenceUnavailable("geometry-complexity");
  const ids = /* @__PURE__ */ new Set(), counts = /* @__PURE__ */ new Map();
  let vertices = 0;
  const info = targets.map((d) => {
    if (ids.has(d.id)) throw new InfluenceUnavailable("duplicate-component");
    ids.add(d.id);
    if (d.holes.length > L.maxVertices)
      throw new InfluenceUnavailable("geometry-complexity");
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
    for (const ring of [d.outer, ...d.holes]) {
      vertices += ring.length;
      n += ring.length;
      if (ring.length < 3 || vertices > L.maxVertices)
        throw new InfluenceUnavailable("geometry-complexity");
      for (const p of ring) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y))
          throw new InfluenceUnavailable("nonfinite-geometry");
        if (ring === d.outer) {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        }
      }
    }
    const dx = maxX - minX, dy = maxY - minY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx <= 0 || dy <= 0)
      throw new InfluenceUnavailable("degenerate-bounds");
    return { componentId: d.id, bounds: { minX, minY, maxX, maxY }, dx, dy, n };
  });
  for (const s of seats) {
    if (!ids.has(s.componentId))
      throw new InfluenceUnavailable("unmatched-emitter");
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y))
      throw new InfluenceUnavailable("nonfinite-emitter");
    counts.set(s.componentId, (counts.get(s.componentId) ?? 0) + 1);
  }
  let pitch = Math.max(...info.map((d) => Math.max(d.dx, d.dy))) / L.maxDimension;
  if (!Number.isFinite(pitch) || pitch <= 0)
    throw new InfluenceUnavailable("degenerate-bounds");
  for (let attempt = 0; attempt < 64; attempt++) {
    let totalSamples = 0, totalOperations = 0;
    const components = info.map((d) => {
      const width = Math.max(
        1,
        Math.min(L.maxDimension, Math.ceil(d.dx / pitch))
      ), height = Math.max(1, Math.min(L.maxDimension, Math.ceil(d.dy / pitch)));
      totalSamples += width * height;
      totalOperations += width * height * (d.n + (counts.get(d.componentId) ?? 0) + 1);
      return {
        componentId: d.componentId,
        bounds: d.bounds,
        width,
        height,
        cellWidthMm: d.dx / width,
        cellHeightMm: d.dy / height
      };
    });
    if (totalSamples <= L.maxSamples && totalOperations <= L.maxOperations)
      return { components, totalSamples, totalOperations, cellSizeMm: pitch };
    pitch *= Math.max(
      1.1,
      Math.sqrt(
        Math.max(totalSamples / L.maxSamples, totalOperations / L.maxOperations)
      )
    );
  }
  throw new InfluenceUnavailable("work-cap");
}
var LOCAL_DOT_RADIUS_MM = 30;
function localDotContribution(distance, radius = LOCAL_DOT_RADIUS_MM) {
  if (!Number.isFinite(radius) || radius <= 0)
    throw new InfluenceUnavailable("invalid-guide-radius");
  if (!Number.isFinite(distance) || distance < 0)
    throw new InfluenceUnavailable("invalid-lateral-distance");
  return distance >= radius ? 0 : Math.pow(1 - distance / radius, 3);
}
function localDotRadius(strength) {
  if (!Number.isFinite(strength) || strength < 0)
    throw new InfluenceUnavailable("nonfinite-influence");
  return 1.35 * Math.min(1, strength);
}
function generalizedInfluence(r, h, angle = 120) {
  positive(h);
  if (!Number.isFinite(angle) || angle < 1 || angle > 179)
    throw new InfluenceUnavailable("invalid-beam-angle");
  if (!Number.isFinite(r) || r < 0)
    throw new InfluenceUnavailable("invalid-lateral-distance");
  const m = -Math.log(2) / Math.log(Math.cos(angle * Math.PI / 360)), d = Math.hypot(h, r);
  const s = Math.pow(50 / d, 2) * Math.pow(h / d, m + 1);
  if (!Number.isFinite(s))
    throw new InfluenceUnavailable("nonfinite-influence");
  return s;
}
async function computeHalftoneFrame(input, localRadiusMm = LOCAL_DOT_RADIUS_MM) {
  if (!Number.isFinite(localRadiusMm) || localRadiusMm <= 0)
    throw new InfluenceUnavailable("invalid-guide-radius");
  const now = input.now ?? (() => performance.now()), start = now();
  let slice = start, operations = 0;
  const check = () => {
    if (input.signal?.aborted) throw new InfluenceUnavailable("cancelled");
    if (input.isCurrent && !input.isCurrent())
      throw new InfluenceUnavailable("stale");
    if (now() - start > INFLUENCE_LIMITS.deadlineMs)
      throw new InfluenceUnavailable("deadline");
  };
  check();
  generalizedInfluence(0, input.h, input.beamAngleDeg ?? 120);
  const validated = planInfluenceRaster(input.targets, input.seats);
  check();
  const plans = validated.components.map((c) => {
    const minX = Math.ceil((c.bounds.minX - 1.35) / 3) * 3 || 0, minY = Math.ceil((c.bounds.minY - 1.35) / 3) * 3 || 0;
    const width = Math.floor((c.bounds.maxX + 1.35 - minX) / 3) + 1, height = Math.floor((c.bounds.maxY + 1.35 - minY) / 3) + 1;
    return {
      componentId: c.componentId,
      minX,
      minY,
      width,
      height,
      sources: input.seats.filter((s) => s.componentId === c.componentId)
    };
  });
  const samples = plans.reduce((s, p) => s + p.width * p.height, 0), work = plans.reduce(
    (s, p) => s + p.width * p.height * (p.sources.length + 8),
    0
  );
  if (samples > INFLUENCE_LIMITS.maxSamples || work > INFLUENCE_LIMITS.maxOperations)
    throw new InfluenceUnavailable("fixed-lattice-work-cap");
  const yieldTask = input.yieldTask ?? (() => new Promise((r) => setTimeout(r, 0)));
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
      const lo = Math.max(
        0,
        Math.ceil((source.x - localRadiusMm - p.minX) / 3)
      ), hi = Math.min(
        p.width - 1,
        Math.floor((source.x + localRadiusMm - p.minX) / 3)
      ), first = Math.max(0, Math.ceil((source.y - localRadiusMm - p.minY) / 3)), last = Math.min(
        p.height - 1,
        Math.floor((source.y + localRadiusMm - p.minY) / 3)
      );
      for (let row = first; row <= last; row++) {
        if (++inventory > INFLUENCE_LIMITS.maxOperations / 8)
          throw new InfluenceUnavailable("fixed-lattice-work-cap");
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
        if (last && interval.lo <= last.hi + 1)
          last.hi = Math.max(last.hi, interval.hi);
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
            const arc = "M" + (x - radius).toFixed(4) + "," + y + "a" + r + "," + r + " 0 1 0 " + (2 * radius).toFixed(4) + ",0a" + r + "," + r + " 0 1 0 -" + (2 * radius).toFixed(4) + ",0Z";
            if (pathCharacters + arc.length > 8 * 1024 * 1024)
              throw new InfluenceUnavailable("fixed-lattice-byte-cap");
            pathCharacters += arc.length;
            paths.push(arc);
          }
          operations += 8;
          if (operations % 256 < 8) await checkpoint();
        }
    }
    check();
    components.push({
      componentId: p.componentId,
      minX: p.minX,
      minY: p.minY,
      path: paths.join("")
    });
    await checkpoint();
  }
  check();
  return { identity: input.identity, h: input.h, pitchMm: 3, components };
}

// ../reference/lighting-source/lighting/relativeInfluenceMemory.ts
var RELATIVE_DISPLAY_BYTES = 16 * 1024 * 1024;
function influenceInputBytes(input) {
  return 1024 + 2 * (input.identity.length + (input.renderToken?.length ?? 0)) + input.targets.reduce(
    (n, d) => n + 256 + 2 * d.id.length + [d.outer, ...d.holes, ...d.obstacles ?? []].reduce(
      (a, r) => a + 64 + r.length * 64,
      0
    ),
    0
  ) + input.seats.reduce(
    (n, s) => n + 256 + 2 * (s.key.length + s.componentId.length),
    0
  );
}
function relativeMemoryReceipt(input, samples, characters, retainedBytes = 0) {
  const inputBytes = influenceInputBytes(input);
  const frameBytes = 1024 + input.targets.length * 256 + characters * 2;
  const fields = {
    retainedBytes,
    inputBytes,
    // current main-thread input/token
    inputCloneBytes: inputBytes * 2,
    // request serialization + worker clone
    planningBytes: input.targets.length * 512 + input.seats.length * 16 + samples * 64,
    fragmentBytes: characters * 2 + samples * 64,
    frameBytes,
    // joined worker paths
    messageBytes: frameBytes * 2,
    // serialized response + received JS frame
    domBytes: characters * 10 + input.targets.length * 256
    // attribute + parsed path allowance
  };
  return {
    ...fields,
    totalBytes: Object.values(fields).reduce((n, b) => n + b, 0)
  };
}

// ../reference/lighting-source/lighting/geometry.ts
import ClipperLib from "clipper-lib";

// ../reference/lighting-source/lighting/spatialIndex.ts
var U = Number.EPSILON / 2;

// ../reference/lighting-source/lighting/geometry.ts
function inside(p, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)
      hit = !hit;
  }
  return hit;
}

// ../reference/lighting-source/lighting/relativeInfluence.ts
function relativeInfluence(r, h, angle = 120) {
  if (!Number.isFinite(h) || h <= 0)
    throw new InfluenceUnavailable("invalid-optical-gap");
  if (!Number.isFinite(r) || r < 0)
    throw new InfluenceUnavailable("invalid-lateral-distance");
  if (!Number.isFinite(angle) || angle <= 0 || angle >= 180)
    throw new InfluenceUnavailable("invalid-beam-angle");
  const cosine = Math.cos(angle * Math.PI / 360);
  const m = -Math.LN2 / Math.log(cosine);
  if (!Number.isFinite(m))
    throw new InfluenceUnavailable("angle-not-representable");
  if (r === 0) return 1;
  const logRatio = Math.log(r) - Math.log(h);
  const logSquaredDistance = logRatio > 350 ? 2 * logRatio : Math.log1p(Math.exp(2 * logRatio));
  const value = Math.exp(-(m + 3) / 2 * logSquaredDistance);
  if (!Number.isFinite(value))
    throw new InfluenceUnavailable("field-not-representable");
  return value;
}
async function computeRelativeField(input) {
  const now = input.now ?? (() => performance.now()), start = now();
  let slice = start, operations = 0, characters = 0;
  const check = () => {
    if (input.signal?.aborted) throw new InfluenceUnavailable("cancelled");
    if (input.isCurrent && !input.isCurrent())
      throw new InfluenceUnavailable("stale");
    if (now() - start > 1e3) throw new InfluenceUnavailable("deadline");
  };
  check();
  const retainedBytes = input.retainedBytes ?? 0;
  if (!Number.isSafeInteger(retainedBytes) || retainedBytes < 0)
    throw new InfluenceUnavailable("invalid-retained-reservation");
  relativeInfluence(0, input.h, input.beamAngleDeg ?? 120);
  const admitted = planInfluenceRaster(input.targets, input.seats);
  const requestedQuality = input.requestedQuality ?? "balanced";
  const viewport = input.viewport;
  if (viewport && (![
    viewport.x,
    viewport.y,
    viewport.width,
    viewport.height,
    viewport.pixelWidth,
    viewport.pixelHeight,
    viewport.dpr
  ].every(Number.isFinite) || [
    viewport.width,
    viewport.height,
    viewport.pixelWidth,
    viewport.pixelHeight,
    viewport.dpr
  ].some((n) => n <= 0)))
    throw new InfluenceUnavailable("invalid-viewport");
  const pixels = { coarse: 16, balanced: 8, fine: 4 }[requestedQuality];
  if (!pixels) throw new InfluenceUnavailable("invalid-quality");
  const requestedPitchMm = viewport ? Math.max(
    viewport.width / (viewport.pixelWidth * viewport.dpr),
    viewport.height / (viewport.pixelHeight * viewport.dpr)
  ) * pixels : Math.max(
    ...admitted.components.map(
      (p) => Math.max(p.cellWidthMm, p.cellHeightMm)
    )
  );
  if (!Number.isFinite(requestedPitchMm) || requestedPitchMm <= 0)
    throw new InfluenceUnavailable("sampling-not-representable");
  const componentsPlan = admitted.components.map((p, index) => {
    const bounds = viewport ? {
      minX: Math.max(p.bounds.minX, viewport.x),
      minY: Math.max(p.bounds.minY, viewport.y),
      maxX: Math.min(p.bounds.maxX, viewport.x + viewport.width),
      maxY: Math.min(p.bounds.maxY, viewport.y + viewport.height)
    } : p.bounds;
    const visible = bounds.maxX > bounds.minX && bounds.maxY > bounds.minY;
    return {
      ...p,
      index,
      bounds,
      width: visible ? Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / requestedPitchMm)) : 0,
      height: visible ? Math.max(1, Math.ceil((bounds.maxY - bounds.minY) / requestedPitchMm)) : 0
    };
  });
  const totalRequested = componentsPlan.reduce(
    (n, p) => n + p.width * p.height,
    0
  );
  if (!Number.isFinite(totalRequested))
    throw new InfluenceUnavailable("sampling-not-representable");
  const sampleBudget = { coarse: 512, balanced: 2048, fine: 4096 }[requestedQuality];
  const costs = componentsPlan.map((p) => {
    const domain = input.targets[p.index];
    return domain.outer.length + domain.holes.reduce((n, h) => n + h.length, 0) + input.seats.filter((s) => s.componentId === p.componentId).length + 1;
  });
  const totals = () => componentsPlan.reduce(
    (sum, p, i) => ({
      samples: sum.samples + p.width * p.height,
      work: sum.work + p.width * p.height * costs[i]
    }),
    { samples: 0, work: 0 }
  );
  const minimumWork = componentsPlan.reduce(
    (n, p, i) => n + (p.width ? costs[i] : 0),
    0
  );
  if (componentsPlan.filter((p) => p.width).length > sampleBudget || minimumWork > 14e5)
    throw new InfluenceUnavailable("minimum-sampling-work-cap");
  let actual = totals();
  for (let attempt = 0; actual.samples > sampleBudget || actual.work > 14e5; attempt++) {
    check();
    if (attempt >= 64) throw new InfluenceUnavailable("sampling-plan-cap");
    const reduction = Math.max(
      2,
      Math.sqrt(Math.max(actual.samples / sampleBudget, actual.work / 14e5))
    );
    for (const p of componentsPlan) {
      p.width = p.width ? Math.max(1, Math.floor(p.width / reduction)) : 0;
      p.height = p.height ? Math.max(1, Math.floor(p.height / reduction)) : 0;
    }
    actual = totals();
  }
  for (const p of componentsPlan) {
    p.cellWidthMm = p.width ? (p.bounds.maxX - p.bounds.minX) / p.width : 0;
    p.cellHeightMm = p.height ? (p.bounds.maxY - p.bounds.minY) / p.height : 0;
  }
  const plan = { components: componentsPlan, totalSamples: actual.samples };
  const baseMemory = relativeMemoryReceipt(
    input,
    plan.totalSamples,
    0,
    retainedBytes
  );
  const memory = () => ({
    ...baseMemory,
    fragmentBytes: baseMemory.fragmentBytes + characters * 2,
    frameBytes: baseMemory.frameBytes + characters * 2,
    messageBytes: baseMemory.messageBytes + characters * 4,
    domBytes: baseMemory.domBytes + characters * 10,
    totalBytes: baseMemory.totalBytes + characters * 18
  });
  if (memory().totalBytes > RELATIVE_DISPLAY_BYTES)
    throw new InfluenceUnavailable("display-memory-cap");
  const components = [];
  let pitchMm = 0;
  for (const p of plan.components) {
    const domain = input.targets[p.index], sources = input.seats.filter((s) => s.componentId === p.componentId);
    const parts = [];
    const pitch = Math.min(p.cellWidthMm, p.cellHeightMm);
    pitchMm = Math.max(pitchMm, p.cellWidthMm, p.cellHeightMm);
    for (let row = 0; row < p.height; row++)
      for (let col = 0; col < p.width; col++) {
        check();
        if (now() - slice >= 6) {
          await (input.yieldTask?.() ?? new Promise((resolve) => setTimeout(resolve, 0)));
          check();
          slice = now();
        }
        const point = {
          x: p.bounds.minX + (col + 0.5) * p.cellWidthMm,
          y: p.bounds.minY + (row + 0.5) * p.cellHeightMm
        };
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x === p.bounds.minX || point.y === p.bounds.minY)
          throw new InfluenceUnavailable("sampling-not-representable");
        operations += domain.outer.length + domain.holes.reduce((n, h) => n + h.length, 0) + 1;
        if (!inside(point, domain.outer) || domain.holes.some((h) => inside(point, h)))
          continue;
        let sum = 0;
        for (const source of sources) {
          operations++;
          sum += relativeInfluence(
            Math.hypot(point.x - source.x, point.y - source.y),
            input.h,
            input.beamAngleDeg ?? 120
          );
          if ((operations & 255) === 0) check();
        }
        if (operations > 15e5) throw new InfluenceUnavailable("work-cap");
        const radius = 0.45 * pitch * Math.sqrt(sum / (1 + sum));
        if (!radius) continue;
        const x = point.x - radius, y = point.y, diameter = radius * 2;
        if (![x, y, diameter].every(Number.isFinite) || x === point.x)
          throw new InfluenceUnavailable("display-not-representable");
        const part = "M" + x + "," + y + "a" + radius + "," + radius + " 0 1,0 " + diameter + ",0a" + radius + "," + radius + " 0 1,0 " + -diameter + ",0";
        characters += part.length;
        if (memory().totalBytes > RELATIVE_DISPLAY_BYTES)
          throw new InfluenceUnavailable("display-memory-cap");
        parts.push(part);
      }
    components.push({
      componentId: p.componentId,
      minX: p.bounds.minX,
      minY: p.bounds.minY,
      path: parts.join("")
    });
  }
  check();
  return {
    identity: input.identity,
    renderToken: input.renderToken,
    scope: viewport ? "viewport" : "whole-face",
    requestedQuality,
    requestedPitchMm,
    degraded: pitchMm > requestedPitchMm * 1.01,
    h: input.h,
    pitchMm,
    components,
    model: "relative-lambertian-v2",
    sourceCount: input.seats.length,
    samples: plan.totalSamples,
    operations,
    peakBytes: memory().totalBytes,
    memory: memory(),
    elapsedMs: now() - start,
    quality: (viewport ? "Complete visible viewport" : "Complete whole face") + "; requested " + requestedQuality + ", effective pitch " + pitchMm.toPrecision(4) + " mm. " + (pitchMm > requestedPitchMm * 1.01 ? "Resource-limited coarser sampling; zoom in, choose lower quality or cancel. " : "") + "Small features and narrow peaks may be unresolved."
  };
}

// ../reference/lighting-source/lighting/annotations.ts
function annotationPoint(p, model, side) {
  return {
    x: side === "back-exterior" ? 2 * model.datumX - p.x : p.x,
    y: -p.y
  };
}

// ../reference/lighting-source/lighting/print.ts
var escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
var number = (n) => Number(n.toFixed(5));
function annotationBounds(model, side) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const include = (point) => {
    const p = annotationPoint(point, model, side);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  };
  for (const domain of model.domains)
    for (const point of domain.outer) include(point);
  for (const module of model.modules)
    for (const point of module.body) include(point);
  for (const point of model.sourceEnvelope ?? []) include(point);
  for (const entry of model.entries) if (entry.point) include(entry.point);
  return minX === Infinity ? { minX: 0, minY: 0, maxX: 100, maxY: 100 } : { minX, minY, maxX, maxY };
}
function annotationMarkup(model, side) {
  const map = (p) => annotationPoint(p, model, side), points = (r) => r.map((p) => {
    const q = map(p);
    return number(q.x) + "," + number(q.y);
  }).join(" ");
  let svg = '<defs><marker id="led-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L5,2.5 L0,5 Z" fill="#64748b"/></marker></defs>';
  for (const d of model.domains) {
    svg += '<polygon points="' + points(d.outer) + '" fill="#fafafa" stroke="#334155" stroke-width="0.3"/>';
    for (const h of d.holes)
      svg += '<polygon points="' + points(h) + '" fill="white" stroke="#334155" stroke-width="0.3"/>';
    for (const h of d.obstacles ?? [])
      svg += '<polygon points="' + points(h) + '" fill="#f1f5f9" stroke="#94a3b8" stroke-dasharray="1 1" stroke-width="0.2"/>';
  }
  for (const strand of model.strands)
    for (const path of strand.paths)
      svg += '<polyline points="' + points(path) + '" fill="none" stroke="#64748b" stroke-width="0.35" stroke-dasharray="2 1" marker-end="url(#led-arrow)"/>';
  for (const m of model.modules) {
    const c = map(m.centre);
    svg += '<polygon points="' + points(m.body) + '" fill="' + (m.pinned ? "#fef3c7" : "#fef9c3") + '" stroke="#92400e" stroke-width="0.35"/><text x="' + number(c.x) + '" y="' + number(c.y + 0.8) + '" font-size="2.4" text-anchor="middle" fill="#713f12">' + escape(m.id) + (m.pinned ? " \u2022 pin" : "") + "</text>";
  }
  for (const e of model.entries)
    if (e.point) {
      const p = map(e.point);
      svg += '<circle cx="' + number(p.x) + '" cy="' + number(p.y) + '" r="2" fill="none" stroke="#b45309" stroke-width="0.4"/><text x="' + number(p.x + 3) + '" y="' + number(p.y) + '" font-size="2.4" fill="#b45309">ENTRY PROPOSAL \u2014 NO CUT</text>';
    }
  if (model.sourceEnvelope)
    svg += '<polygon points="' + points(model.sourceEnvelope) + '" fill="none" stroke="#7c3aed" stroke-dasharray="2 1" stroke-width="0.4"/>';
  return svg;
}
function draftSVG(model, side, confirmed = false) {
  const b = annotationBounds(model, side), x = b.minX - 10, y = b.minY - 25, width = Math.max(160, b.maxX - b.minX + 20), height = b.maxY - b.minY + 55;
  return '<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="' + number(width) + 'mm" height="' + number(height) + 'mm" viewBox="' + [x, y, width, height].map(number).join(" ") + '" data-stock-side="' + side + '" data-datum-x="' + number(model.datumX) + '" data-coordinate-transform="physical-mirror-once; separate-page-y-flip"><title>DRAFT LED backing reference \u2014 NONCUT</title>' + (model.qualificationNotes?.length ? "<desc>" + escape(model.qualificationNotes.join("; ")) + "</desc>" : "") + '<rect x="' + number(x) + '" y="' + number(y) + '" width="' + number(width) + '" height="' + number(height) + '" fill="white"/><g font-family="Arial,sans-serif"><text x="' + number(x + 5) + '" y="' + number(y + 7) + '" font-size="4" fill="#0f172a">DRAFT / NONCUT / ' + side.toUpperCase() + '</text><text x="' + number(x + 5) + '" y="' + number(y + 13) + '" font-size="2.8">' + (confirmed ? "Stock side user-confirmed; qualification still unreviewed" : "STOCK SIDE UNCONFIRMED") + " \u2014 dashed routes: proposed assembly guide only; no wire-cut lengths; polarity / lead exits unassessed</text>" + (model.qualificationNotes?.length ? '<text x="' + number(x + 5) + '" y="' + number(y + 18) + '" font-size="2.5">' + escape(model.qualificationNotes.join(" \xB7 ")) + "</text>" : "") + annotationMarkup(model, side) + '<path d="M' + number(x + 10) + "," + number(b.maxY + 10) + ' h100 m-100,-2 v4 m100,-4 v4" fill="none" stroke="#0f172a" stroke-width="0.3"/><text x="' + number(x + 10) + '" y="' + number(b.maxY + 18) + '" font-size="3">100 mm ruler \u2022 print Actual size 100%; verify physically</text><path d="M' + number(x + width - 10) + "," + number(y + 18) + ' v-8 l-2,3 m2,-3 l2,3" fill="none" stroke="#0f172a" stroke-width="0.35"/><text x="' + number(x + width - 18) + '" y="' + number(y + 22) + '" font-size="3">UP \u25B3</text></g></svg>';
}
function draftPrintHTML(model, side, confirmed = false) {
  const b = annotationBounds(model, side), tileW = 190, tileH = 247, overlap = 10, cols = Math.max(
    1,
    Math.ceil((b.maxX - b.minX - overlap) / (tileW - overlap))
  ), rows = Math.max(
    1,
    Math.ceil((b.maxY - b.minY - overlap) / (tileH - overlap))
  );
  if (cols * rows > 256) throw new Error("Draft print exceeds 256-page cap.");
  const markup = annotationMarkup(model, side);
  let pages = "";
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const x = b.minX + col * (tileW - overlap), y = b.minY + row * (tileH - overlap);
      pages += "<section><header><strong>DRAFT LED REFERENCE \u2014 NONCUT</strong><span>" + side.toUpperCase() + " / " + (confirmed ? "side user-confirmed" : "SIDE UNCONFIRMED") + " / tile " + (row + 1) + "," + (col + 1) + " of " + rows + "," + cols + "</span>" + (model.qualificationNotes?.length ? "<small>" + escape(model.qualificationNotes.join(" \xB7 ")) + "</small>" : "") + '</header><svg xmlns="http://www.w3.org/2000/svg" width="190mm" height="247mm" viewBox="' + [x, y, tileW, tileH].map(number).join(" ") + '">' + markup + '<path d="M' + number(x + 2) + "," + number(y + 2) + " h5 m-5,0 v5 M" + number(x + tileW - 2) + "," + number(y + tileH - 2) + ' h-5 m5,0 v-5" fill="none" stroke="#111827" stroke-width="0.3"/><text x="' + number(x + 3) + '" y="' + number(y + tileH - 3) + '" font-size="2.5">datum ' + number(x) + "," + number(y) + ' mm \u2014 10 mm overlap</text></svg><footer><svg width="110mm" height="8mm" viewBox="0 0 110 8"><path d="M5,3 h100 m-100,-2 v4 m100,-4 v4" fill="none" stroke="black" stroke-width=".3"/><text x="5" y="7" font-size="2.5">100 mm physical scale check</text></svg><small>Actual size 100%. No fit-to-page. Dashed wire routes: proposed assembly guide, not wire-cut lengths or machining. Optical / DC / mechanical qualification unreviewed. Polarity unknown.</small></footer></section>';
    }
  return '<!doctype html><html><head><meta charset="utf-8"><title>DRAFT LED reference \u2014 NONCUT</title><style>@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#e2e8f0;font-family:Arial,sans-serif}section{width:210mm;height:297mm;padding:10mm;background:white;margin:5mm auto;break-after:page;overflow:hidden}header{height:15mm;display:flex;flex-direction:column;font-size:3mm;gap:1mm}header strong{font-size:4mm}footer{height:15mm;display:flex;flex-direction:column}footer small{font-size:2mm}@media print{body{background:white}section{margin:0;box-shadow:none}section:last-child{break-after:auto}}</style></head><body>' + pages + "</body></html>";
}
export {
  computeHalftoneFrame,
  computeRelativeField,
  draftPrintHTML,
  draftSVG,
  relativeInfluence,
  resolveInfluenceDistance
};
