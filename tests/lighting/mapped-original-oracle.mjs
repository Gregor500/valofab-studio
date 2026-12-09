// oracle:prepared
var readPreparedLightingSnapshot = (request) => request.preparedSnapshot.value;

// ../reference/mapped-source/apps/editor/src/lighting/metric/wholeLayout.ts
function wholeLayoutSeed(before) {
  if (before.metric?.version !== 3)
    throw Error("Whole-layout regeneration requires adaptive settings");
  return {
    ...before,
    metric: { ...before.metric, manualLayout: false },
    modules: [],
    strands: [],
    placementOrigins: { version: 1, entries: [] },
    tombstones: [
      .../* @__PURE__ */ new Set([...before.tombstones, ...before.modules.map((m) => m.id)])
    ],
    excludedSeatKeys: [],
    totalCount: null,
    componentCounts: {},
    strandCount: null,
    authoredCurves: [],
    distribution: "auto",
    connection: "auto",
    acceptedDigest: null
  };
}
function placementSource(request) {
  const before = request.document.editors[request.mode].lighting;
  if (!request.practical?.wholeLayout) return before;
  if (!request.practical.regenerateConsent || request.practical.seed !== "existing")
    throw Error("Explicit whole-layout consent required");
  return wholeLayoutSeed(before);
}

// oracle:geometry/productionGeometry
var buildProductionGeometry = () => {
  throw Error("Oracle requires exact prepared snapshot");
};

// oracle:manufacturing/backingApertures
var buildProductionGeometry2 = () => {
  throw Error("Oracle requires exact prepared snapshot");
};
var deriveCableEntries = buildProductionGeometry2;

// ../reference/mapped-source/apps/editor/src/lighting/metric/mappedDocument.ts
import { adaptLighting } from "../../src/lighting/adapter.js";
import { resolveAdaptiveSettings } from "../../src/lighting/metric/adaptiveSettings.js";
import { createAnnotations } from "../../src/lighting/annotations.js";
import { assessPower, defaultSource } from "../../src/lighting/power.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalPolicy.ts
var PRACTICAL_POLICY = "soft-pitch-ends-first-v1";
var PRACTICAL_CAPS = Object.freeze({
  revision: 1,
  poses: 256,
  rawProposals: 2048,
  contenders: 24,
  baseCells: 4096,
  totalCells: 5120,
  fragments: 8192,
  portals: 16384,
  demand: 8192,
  anchors: 32,
  operations: 24e6,
  constructionOperations: 2e7,
  auditOperations: 4e6,
  constructionMs: 6e3,
  solverMs: 8e3,
  workerMs: 1e4,
  memoryBytes: 64 * 1024 * 1024,
  componentEvaluations: 25
});

// ../reference/mapped-source/apps/editor/src/lighting/metric/mappedDocument.ts
import { engineeringDigest as engineeringDigest7 } from "../../src/lighting/digest.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/mappedPlacement.ts
import { generationLimits as generationLimits3 } from "../../src/lighting/generationPolicy.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/broadSiteWorkArea.ts
import ClipperLib from "clipper-lib";
import { distanceSegment, inside } from "../../src/lighting/geometry.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/broadMeshPredicates.ts
import { SCALE } from "../../src/lighting/geometry.js";
var MESH_SCALE = SCALE;
var LIMIT = 2 ** 45;
var sign = (v) => v > 0 ? 1 : v < 0 ? -1 : 0;
function check(p) {
  if (!Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.y) || Math.abs(p.x) > LIMIT || Math.abs(p.y) > LIMIT)
    throw Error("triangulation coordinate range");
}
function meshPoint(x, y) {
  const p = { x: Math.round(x * SCALE), y: Math.round(y * SCALE) };
  check(p);
  return p;
}
function orientExact(a, b, c) {
  return (BigInt(b.x) - BigInt(a.x)) * (BigInt(c.y) - BigInt(a.y)) - (BigInt(b.y) - BigInt(a.y)) * (BigInt(c.x) - BigInt(a.x));
}
function orient(a, b, c, w) {
  w?.tick();
  const p = (b.x - a.x) * (c.y - a.y), q = (b.y - a.y) * (c.x - a.x), d = p - q;
  if (Math.abs(d) > (Math.abs(p) + Math.abs(q)) * Number.EPSILON * 16)
    return sign(d);
  w?.count("triExactOrient");
  return sign(orientExact(a, b, c));
}
function incircleExact(a, b, c, d) {
  const ax = BigInt(a.x) - BigInt(d.x), ay = BigInt(a.y) - BigInt(d.y), bx = BigInt(b.x) - BigInt(d.x), by = BigInt(b.y) - BigInt(d.y), cx = BigInt(c.x) - BigInt(d.x), cy = BigInt(c.y) - BigInt(d.y);
  return (ax * ax + ay * ay) * (bx * cy - by * cx) - (bx * bx + by * by) * (ax * cy - ay * cx) + (cx * cx + cy * cy) * (ax * by - ay * bx);
}
function incircle(a, b, c, d, w) {
  w?.tick(4);
  const ax = a.x - d.x, ay = a.y - d.y, bx = b.x - d.x, by = b.y - d.y, cx = c.x - d.x, cy = c.y - d.y, al = ax * ax + ay * ay, bl = bx * bx + by * by, cl = cx * cx + cy * cy, det = al * (bx * cy - by * cx) - bl * (ax * cy - ay * cx) + cl * (ax * by - ay * bx), bound = (al * (Math.abs(bx * cy) + Math.abs(by * cx)) + bl * (Math.abs(ax * cy) + Math.abs(ay * cx)) + cl * (Math.abs(ax * by) + Math.abs(ay * bx))) * Number.EPSILON * 64;
  if (Math.abs(det) > bound) return sign(det);
  w?.count("triExactIncircle");
  return sign(incircleExact(a, b, c, d));
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/broadSiteWorkArea.ts
var paths = (d) => [d.outer, ...d.holes, ...d.obstacles ?? []].map((ring, i) => {
  const p = ring.map((v) => {
    const q = meshPoint(v.x, v.y);
    return { X: q.x, Y: q.y };
  });
  if (ClipperLib.Clipper.Orientation(p) !== (i === 0)) p.reverse();
  return p;
});
function admit(ps, b) {
  const n = ps.reduce((sum, p) => sum + p.length, 0);
  if (n > 4096 || ps.length > 256)
    throw Error("capacity-exceeded: broad site work area");
  b.tick(n * 8 + 32);
  return n;
}
function clip(subject, other, operation, b) {
  const n = admit([...subject, ...other], b);
  if (!subject.length) return [];
  if (!other.length)
    return operation === ClipperLib.ClipType.ctDifference ? subject : [];
  b.tick(n * Math.ceil(Math.log2(n + 1)) * 4);
  const c = new ClipperLib.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  c.AddPaths(other, ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree();
  if (!c.Execute(
    operation,
    tree,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero
  ))
    throw Error("broad site Boolean failed");
  const result = ClipperLib.Clipper.PolyTreeToPaths(tree);
  admit(result, b);
  return result;
}
function regions(ps, region, b) {
  if (!ps.length) return [];
  const c = new ClipperLib.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(ps, ClipperLib.PolyType.ptSubject, true);
  const tree = new ClipperLib.PolyTree();
  if (!c.Execute(
    ClipperLib.ClipType.ctUnion,
    tree,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero
  ))
    throw Error("broad work area partition failed");
  const out = ClipperLib.JS.PolyTreeToExPolygons(tree);
  out.sort(
    (a, z) => Math.min(...a.outer.map((p) => p.X)) - Math.min(...z.outer.map((p) => p.X)) || Math.min(...a.outer.map((p) => p.Y)) - Math.min(...z.outer.map((p) => p.Y))
  );
  const ring = (p) => p.map((v) => ({ x: v.X / MESH_SCALE, y: v.Y / MESH_SCALE }));
  admit(
    out.flatMap((p) => [p.outer, ...p.holes]),
    b
  );
  return out.map((p, i) => ({
    id: region.id + ":work:" + i,
    componentId: region.componentId,
    domain: {
      id: region.componentId,
      outer: ring(p.outer),
      holes: p.holes.map(ring),
      obstacles: []
    }
  }));
}
var rings = (d) => [d.outer, ...d.holes, ...d.obstacles ?? []];
var inMaterial = (p, d) => inside(p, d.outer) && ![...d.holes, ...d.obstacles ?? []].some((h) => inside(p, h));
var cross = (a, z) => a.x * z.y - a.y * z.x;
var circle = (p, radius) => {
  const N = 24, r = radius / Math.cos(Math.PI / N);
  return Array.from({ length: N }, (_, i) => ({
    X: Math.round((p.x + r * Math.cos(i * 2 * Math.PI / N)) * MESH_SCALE),
    Y: Math.round((p.y + r * Math.sin(i * 2 * Math.PI / N)) * MESH_SCALE)
  }));
};
function visibleMask(p, radius, original, originalPaths, b) {
  const disk = circle(p, radius), local = disk.map((v) => ({
    x: v.X / MESH_SCALE - p.x,
    y: v.Y / MESH_SCALE - p.y
  })), reach = radius / Math.cos(Math.PI / 24) + 2 / MESH_SCALE;
  const edge = (a, z) => ({
    a,
    z,
    d: { x: z.x - a.x, y: z.y - a.y },
    turn: cross(a, z)
  }), edges = local.map((a, i) => edge(a, local[(i + 1) % local.length]));
  const angles = [], addAngle = (v) => {
    if (Math.hypot(v.x, v.y) < 1e-10)
      throw Error("broad visibility guide on boundary");
    let a = Math.atan2(v.y, v.x);
    if (a < 0) a += 2 * Math.PI;
    angles.push(a);
    if (angles.length > 4096)
      throw Error("capacity-exceeded: broad visibility events");
  };
  for (const v of local) addAngle(v);
  for (const ring of rings(original))
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], z = ring[(i + 1) % ring.length];
      b.tick(20);
      if (distanceSegment(p, a, z) > reach) continue;
      const u = { x: a.x - p.x, y: a.y - p.y }, v = { x: z.x - p.x, y: z.y - p.y }, d = { x: v.x - u.x, y: v.y - u.y };
      let lo = 0, hi = 1;
      for (let j = 0; j < local.length; j++) {
        b.tick(16);
        const c = local[j], next = local[(j + 1) % local.length], side = { x: next.x - c.x, y: next.y - c.y }, at = cross(side, { x: u.x - c.x, y: u.y - c.y }), change = cross(side, d);
        if (!change) {
          if (at < 0) {
            hi = -1;
            break;
          }
          continue;
        }
        const t = -at / change;
        if (change > 0) lo = Math.max(lo, t);
        else hi = Math.min(hi, t);
        if (lo > hi) break;
      }
      if (lo >= hi) continue;
      const e = edge(
        { x: u.x + d.x * lo, y: u.y + d.y * lo },
        { x: u.x + d.x * hi, y: u.y + d.y * hi }
      );
      if (Math.abs(e.turn) < 1e-12) continue;
      edges.push(e);
      addAngle(e.a);
      addAngle(e.z);
    }
  for (let i = 24; i < edges.length; i++)
    for (let j = 24; j < i; j++) {
      b.tick(16);
      const a = edges[i], z = edges[j], den = cross(a.d, z.d);
      if (!den) continue;
      const delta = { x: z.a.x - a.a.x, y: z.a.y - a.a.y }, t = cross(delta, z.d) / den, u = cross(delta, a.d) / den;
      if (t > 0 && t < 1 && u > 0 && u < 1)
        addAngle({ x: a.a.x + t * a.d.x, y: a.a.y + t * a.d.y });
    }
  b.tick(angles.length * Math.ceil(Math.log2(angles.length + 1)));
  angles.sort((a, z) => a - z);
  const events = angles.filter((a, i) => !i || a !== angles[i - 1]);
  const visible = [];
  let previous = -1;
  for (let i = 0; i < events.length; i++) {
    const from = events[i], to = i + 1 < events.length ? events[i + 1] : events[0] + 2 * Math.PI;
    if (to - from < 1e-13) continue;
    const middle = (from + to) / 2, ray = { x: Math.cos(middle), y: Math.sin(middle) };
    let closest = Infinity, winner = -1;
    for (let j = 0; j < edges.length; j++) {
      b.tick(12);
      const e2 = edges[j], den = cross(ray, e2.d);
      if (!den) continue;
      const t = e2.turn / den, u = cross(e2.a, ray) / den;
      if (t > 0 && u >= -1e-12 && u <= 1 + 1e-12 && t < closest) {
        closest = t;
        winner = j;
      }
    }
    if (winner < 0) throw Error("unresolved broad visibility interval");
    const e = edges[winner], hit = (angle) => {
      const ray2 = { x: Math.cos(angle), y: Math.sin(angle) }, den = cross(ray2, e.d), t = e.turn / den;
      if (!Number.isFinite(t) || t < 0 || t > reach + 1e-4)
        throw Error("unresolved broad visibility boundary");
      return { x: ray2.x * t, y: ray2.y * t };
    };
    if (winner === previous) visible[visible.length - 1] = hit(to);
    else {
      visible.push(hit(from), hit(to));
      previous = winner;
    }
    if (visible.length > 4096)
      throw Error("capacity-exceeded: broad visibility vertices");
  }
  const path = visible.map((v) => ({
    X: Math.round((p.x + v.x) * MESH_SCALE),
    Y: Math.round((p.y + v.y) * MESH_SCALE)
  })).filter((v, i, a) => !i || v.X !== a[i - 1].X || v.Y !== a[i - 1].Y);
  if (!ClipperLib.Clipper.Orientation(path)) path.reverse();
  return clip([path], originalPaths, ClipperLib.ClipType.ctIntersection, b);
}
function broadSiteWorkArea(region, original, s, occupancy, b) {
  const preferredInset = s.T / 2, preferredRadius = s.T / 2, originalPaths = paths(original), authority = paths(region.domain);
  admit([...originalPaths, ...authority], b);
  const minX = Math.min(...region.domain.outer.map((p) => p.x)), maxX = Math.max(...region.domain.outer.map((p) => p.x)), minY = Math.min(...region.domain.outer.map((p) => p.y)), maxY = Math.max(...region.domain.outer.map((p) => p.y));
  const nearby = occupancy.filter((p) => {
    b.tick(rings(original).reduce((n, h) => n + h.length, 0) + 1);
    if (p.componentId !== region.componentId || p.x < minX - preferredRadius || p.x > maxX + preferredRadius || p.y < minY - preferredRadius || p.y > maxY + preferredRadius || !inMaterial(p, original))
      return false;
    if (inMaterial(p, region.domain)) return true;
    return rings(region.domain).some(
      (ring) => ring.some((a, i) => {
        b.tick(20);
        return distanceSegment(p, a, ring[(i + 1) % ring.length]) <= preferredRadius;
      })
    );
  });
  if (nearby.length > 128)
    throw Error("capacity-exceeded: actual broad transition guides");
  const guides = [], guideMasks = [];
  let maskVertices = 0, maskPaths = 0;
  for (const p of nearby) {
    const mask = clip(
      visibleMask(p, preferredRadius, original, originalPaths, b),
      authority,
      ClipperLib.ClipType.ctIntersection,
      b
    );
    if (!mask.length) continue;
    maskVertices += mask.reduce((n, h) => n + h.length, 0);
    maskPaths += mask.length;
    if (maskVertices > 4096 || maskPaths > 256)
      throw Error("capacity-exceeded: visible broad transition masks");
    guides.push(p);
    guideMasks.push(mask);
  }
  const attempts = [];
  let selected = [];
  for (const [perimeterFactor, transitionFactor] of [
    [1, 1],
    [2 / 3, 1],
    [1 / 2, 1],
    [0, 1],
    [0, 2 / 3],
    [0, 1 / 2],
    [0, 0]
  ]) {
    const inset = preferredInset * perimeterFactor, radius = preferredRadius * transitionFactor;
    let material2 = originalPaths;
    if (inset) {
      const co = new ClipperLib.ClipperOffset(
        2,
        Math.max(0.05, inset / 64) * MESH_SCALE
      ), tree = new ClipperLib.PolyTree();
      co.AddPaths(
        originalPaths,
        ClipperLib.JoinType.jtRound,
        ClipperLib.EndType.etClosedPolygon
      );
      b.tick(originalPaths.reduce((n, p) => n + p.length, 0) * 64);
      co.Execute(tree, -inset * MESH_SCALE);
      material2 = ClipperLib.Clipper.PolyTreeToPaths(tree);
      admit(material2, b);
    }
    let work = clip(authority, material2, ClipperLib.ClipType.ctIntersection, b);
    if (radius && guides.length) {
      const masks = guideMasks.flatMap(
        (mask, i) => radius === preferredRadius ? mask : clip(
          mask,
          [circle(guides[i], radius)],
          ClipperLib.ClipType.ctIntersection,
          b
        )
      );
      work = clip(work, masks, ClipperLib.ClipType.ctDifference, b);
    }
    selected = regions(work, region, b);
    const area2 = work.reduce((n, p) => n + ClipperLib.Clipper.Area(p), 0) / (MESH_SCALE * MESH_SCALE);
    let twoDimensionalSupport = false;
    let seedCenters = [];
    if (work.length) {
      const co = new ClipperLib.ClipperOffset(2, 0.25 * MESH_SCALE), tree = new ClipperLib.PolyTree();
      co.AddPaths(
        work,
        ClipperLib.JoinType.jtRound,
        ClipperLib.EndType.etClosedPolygon
      );
      b.tick(work.reduce((n, p) => n + p.length, 0) * 64);
      co.Execute(tree, -0.7 * s.T / Math.sqrt(3) * MESH_SCALE);
      const support = ClipperLib.Clipper.PolyTreeToPaths(tree);
      admit(support, b);
      twoDimensionalSupport = support.length > 0;
      const polygons = ClipperLib.JS.PolyTreeToExPolygons(tree);
      seedCenters = polygons.flatMap((p) => {
        b.tick(p.outer.length);
        return [
          {
            x: p.outer.reduce((n, v) => n + v.X, 0) / p.outer.length / MESH_SCALE,
            y: p.outer.reduce((n, v) => n + v.Y, 0) / p.outer.length / MESH_SCALE
          },
          { x: p.outer[0].X / MESH_SCALE, y: p.outer[0].Y / MESH_SCALE }
        ];
      });
      if (seedCenters.length > 512)
        throw Error("capacity-exceeded: broad support centres");
    }
    for (const piece of selected)
      piece.seedCenters = seedCenters.filter((p) => {
        b.tick(
          piece.domain.outer.length + piece.domain.holes.reduce((n, h) => n + h.length, 0)
        );
        return inside(p, piece.domain.outer) && !piece.domain.holes.some((h) => inside(p, h));
      });
    attempts.push({
      inset,
      radius,
      pieces: selected.length,
      area: Math.abs(area2),
      twoDimensionalSupport
    });
    if (selected.length && (twoDimensionalSupport || perimeterFactor === 0))
      break;
  }
  return {
    regions: selected,
    receipt: {
      method: "actual-material-half-pitch-work-area-v1",
      visibility: "original-boundary-angular-arrangement-v1",
      preferredInset,
      preferredRadius,
      guideKeys: guides.map((p) => p.key),
      attempts,
      backoff: attempts.length > 1,
      empty: !selected.length
    }
  };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/retainedBroadTrace.ts
import { inside as inside4 } from "../../src/lighting/geometry.js";
import { canonicalJSON, engineeringDigest as engineeringDigest2 } from "../../src/lighting/digest.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/placementRoleMap.ts
import { generationLimits } from "../../src/lighting/generationPolicy.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/narrowPathRefinement.ts
import { AdaptiveIndex } from "../../src/lighting/metric/adaptiveIndex.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/softPitchPaths.ts
import { clearSegment } from "../../src/lighting/geometry.js";
function extractAdaptivePaths(index, width, target, budget, maxCells, rasterPitch) {
  const h = rasterPitch ?? Math.max(1, Math.min(5, width / 4)), x1 = Math.max(...index.domain.outer.map((p) => p.x)), y1 = Math.max(...index.domain.outer.map((p) => p.y)), nx = Math.ceil(x1 / h) + 3, ny = Math.ceil(y1 / h) + 3, cells = nx * ny;
  if (cells > maxCells) throw Error("capacity-exceeded: clearance grid");
  let turn = 0, convex = true;
  const outer = index.domain.outer;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length], c = outer[(i + 2) % outer.length], cross2 = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross2) > 1e-9) {
      if (turn && Math.sign(cross2) !== turn) convex = false;
      turn = Math.sign(cross2);
    }
  }
  const broadConvex = convex && !index.domain.holes.length && Math.min(x1, y1) >= target;
  const mask = new Uint8Array(cells), dist2 = new Float64Array(cells), point = (id) => ({
    x: (id % nx - 1) * h,
    y: (Math.floor(id / nx) - 1) * h
  });
  for (let y = 1; y < ny - 1; y++)
    for (let x = 1; x < nx - 1; x++) {
      const id = y * nx + x, p = point(id);
      budget.tick();
      if (index.inside(p)) {
        mask[id] = 1;
      }
    }
  const material2 = mask.slice();
  if (broadConvex) mask.fill(0);
  const offsets = [-nx, -nx + 1, 1, nx + 1, nx, nx - 1, -1, -nx - 1];
  const dirty = [/* @__PURE__ */ new Set(), /* @__PURE__ */ new Set()];
  if (!broadConvex)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        budget.tick();
        const id = y * nx + x;
        if (!mask[id]) continue;
        let boundary = false;
        for (const o of offsets) {
          budget.tick();
          if (!mask[id + o]) boundary = true;
        }
        if (boundary) {
          dirty[0].add(id);
          dirty[1].add(id);
        }
      }
  let changed = true, round = 0;
  for (; changed && round < 256; round++) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const remove = [], active = Array.from({ length: cells }, (_, id) => id).filter(
        (id) => mask[id]
      );
      budget.tick(active.length);
      dirty[pass].clear();
      for (const id of active) {
        budget.tick();
        if (!mask[id]) continue;
        budget.tick(10);
        const n = offsets.map((o) => mask[id + o] ?? 0);
        const C = Number(!n[0] && (n[1] || n[2])) + Number(!n[2] && (n[3] || n[4])) + Number(!n[4] && (n[5] || n[6])) + Number(!n[6] && (n[7] || n[0]));
        const N1 = Number(n[7] || n[0]) + Number(n[1] || n[2]) + Number(n[3] || n[4]) + Number(n[5] || n[6]), N2 = Number(n[0] || n[1]) + Number(n[2] || n[3]) + Number(n[4] || n[5]) + Number(n[6] || n[7]), N = Math.min(N1, N2);
        const m = pass === 0 ? (n[4] || n[5] || !n[7]) && n[6] : (n[0] || n[1] || !n[3]) && n[2];
        if (C !== 1 || N < 2 || N > 3 || m) continue;
        remove.push(id);
      }
      for (const id of remove) {
        budget.tick();
        mask[id] = 0;
      }
      for (const id of remove)
        for (const o of offsets) {
          budget.tick();
          const q = id + o;
          if (mask[q]) {
            dirty[0].add(q);
            dirty[1].add(q);
          }
        }
      if (remove.length) changed = true;
    }
  }
  const ids = [];
  for (let id = 0; id < cells; id++)
    if (mask[id]) {
      ids.push(id);
      dist2[id] = index.nearest(point(id)).distance;
    }
  const neighbours = (id) => offsets.filter((o, k) => {
    if (!mask[id + o]) return false;
    if (k % 2 === 1 && (mask[id + offsets[(k + 7) % 8]] || mask[id + offsets[(k + 1) % 8]]))
      return false;
    return true;
  }).map((o) => id + o).sort((a, b) => a - b);
  const used = /* @__PURE__ */ new Set(), paths2 = [], edge = (a, b) => Math.min(a, b) + ":" + Math.max(a, b);
  const add = (run, closed) => {
    const originalPoints = run.map((id) => index.world(point(id)));
    const repaired = [run[0]];
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], z = run[i];
      if (clearSegment(point(a), point(z), index.domain, budget)) {
        repaired.push(z);
        continue;
      }
      const parents = new Int32Array(cells);
      parents.fill(-1);
      parents[a] = a;
      const queue = [a];
      for (let head = 0; head < queue.length && parents[z] < 0; head++) {
        const q = queue[head];
        for (const o of offsets) {
          budget.tick();
          const n = q + o;
          if (n < 0 || n >= cells || !material2[n] || parents[n] >= 0) continue;
          if (!clearSegment(point(q), point(n), index.domain, budget)) continue;
          parents[n] = q;
          queue.push(n);
        }
      }
      if (parents[z] < 0) {
        throw Error("unresolved original-material coarse connector");
      }
      const route = [z];
      while (route.at(-1) !== a) route.push(parents[route.at(-1)]);
      route.reverse();
      repaired.push(...route.slice(1));
    }
    const points = repaired.map((id) => index.world(point(id)));
    let length = 0;
    for (let i = 1; i < points.length; i++)
      length += Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y
      );
    paths2.push({
      key: "ridge:" + run[0] + ":" + paths2.length,
      points,
      originalPoints,
      length,
      closed,
      kind: "ridge"
    });
  };
  const trace = (start, next) => {
    const run = [start];
    let prev = start, current = next;
    used.add(edge(prev, current));
    while (true) {
      budget.tick();
      run.push(current);
      if (current === start) {
        add(run, true);
        return;
      }
      const ns = neighbours(current);
      if (ns.length !== 2) {
        add(run, false);
        return;
      }
      const following = ns.find((n) => n !== prev);
      if (used.has(edge(current, following))) {
        add(run, false);
        return;
      }
      used.add(edge(current, following));
      prev = current;
      current = following;
    }
  };
  for (const id of ids) {
    const ns = neighbours(id);
    if (!ns.length) add([id], false);
    if (ns.length !== 2) {
      for (const n of ns) if (!used.has(edge(id, n))) trace(id, n);
    }
  }
  for (const id of ids)
    for (const n of neighbours(id)) if (!used.has(edge(id, n))) trace(id, n);
  for (let lane = 0; Math.min(x1, y1) >= target && lane < Math.max(1, Math.ceil(y1 / target)); lane++) {
    const y = (lane + 0.5) * y1 / Math.max(1, Math.ceil(y1 / target));
    let run = [];
    const flush = () => {
      if (run.length * h < target) {
        run = [];
        return;
      }
      if (run.length) {
        const points = run.map((p) => index.world(p));
        paths2.push({
          key: "broad:" + y + ":" + paths2.length,
          points,
          length: Math.max(0, (run.length - 1) * h),
          closed: false,
          kind: "broad"
        });
        run = [];
      }
    };
    for (let x = h / 2; x < x1; x += h) {
      budget.tick();
      const p = { x, y };
      if (index.inside(p)) {
        let up = y, down = y;
        while (up + h < y1 && material2[Math.round((up + h) / h + 1) * nx + Math.round(x / h + 1)]) {
          budget.tick();
          up += h;
        }
        while (down - h > 0 && material2[Math.round((down - h) / h + 1) * nx + Math.round(x / h + 1)]) {
          budget.tick();
          down -= h;
        }
        if (up - down + h >= target) run.push(p);
        else flush();
      } else flush();
    }
    flush();
  }
  const fallback = ids.map((id) => ({ id, d: dist2[id] })).sort((a, b) => b.d - a.d || a.id - b.id).slice(0, 512).map(({ id }) => {
    const p = point(id);
    return { point: index.world(p), angle: index.nearest(p).angle };
  });
  paths2.sort(
    (a, b) => b.length - a.length || a.points[0].x - b.points[0].x || a.points[0].y - b.points[0].y
  );
  return {
    paths: paths2,
    cells,
    topologyUnresolved: changed,
    fallback,
    raster: { h, nx, ny, material: material2, ridge: mask }
  };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/narrowSpanStations.ts
var distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
var order = (a, b) => a.x - b.x || a.y - b.y;
function narrowCurve(input, closed = false, tick = () => {
}) {
  tick(input.length * 8 + 8);
  const points = [];
  for (const p of input) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y))
      throw Error("non-finite narrow path");
    if (!points.length || distance(points.at(-1), p) > 1e-9)
      points.push({ ...p });
  }
  if (closed && points.length > 1 && distance(points[0], points.at(-1)) < 1e-8)
    points.pop();
  for (let pass = 0; pass < 2; pass++)
    for (let i = points.length - 1; i >= 0; i--) {
      if (points.length < 3 || !closed && (i === 0 || i === points.length - 1))
        continue;
      const a = points[(i + points.length - 1) % points.length], p = points[i], z = points[(i + 1) % points.length];
      tick(8);
      if (Math.abs(distance(a, p) + distance(p, z) - distance(a, z)) < 1e-8) {
        tick(points.length);
        points.splice(i, 1);
      }
    }
  if (closed && points.length > 1) {
    let start = 0;
    for (let i = 1; i < points.length; i++)
      if (order(points[i], points[start]) < 0) start = i;
    points.push(...points.splice(0, start));
    if (order(points[1], points.at(-1)) > 0)
      points.splice(1, points.length - 1, ...points.slice(1).reverse());
    points.push({ ...points[0] });
  } else if (points.length > 1 && order(points[0], points.at(-1)) > 0)
    points.reverse();
  return {
    points,
    closed,
    length: points.slice(1).reduce((s, p, i) => s + distance(points[i], p), 0)
  };
}
function narrowPoint(p, arc) {
  let s = p.closed && p.length > 0 ? (arc % p.length + p.length) % p.length : Math.max(0, Math.min(p.length, arc));
  for (let i = 1; i < p.points.length; i++) {
    const a = p.points[i - 1], z = p.points[i], L = distance(a, z);
    if (s <= L || i === p.points.length - 1) {
      const t = L ? Math.min(1, s / L) : 0;
      return { x: a.x + t * (z.x - a.x), y: a.y + t * (z.y - a.y) };
    }
    s -= L;
  }
  return { ...p.points[0] };
}
function narrowStation(p, arc, bodyLength) {
  const support = Math.min(bodyLength, p.length / (p.closed ? 8 : 2)), a = narrowPoint(p, arc - support), z = narrowPoint(p, arc + support);
  return {
    point: narrowPoint(p, arc),
    arc,
    angle: Math.atan2(z.y - a.y, z.x - a.x) * 180 / Math.PI
  };
}
function projectNarrow(p, point) {
  let total = 0, best = Infinity, arc = 0;
  for (let i = 1; i < p.points.length; i++) {
    const a = p.points[i - 1], z = p.points[i], dx = z.x - a.x, dy = z.y - a.y, L = distance(a, z), t = Math.max(
      0,
      Math.min(
        1,
        ((point.x - a.x) * dx + (point.y - a.y) * dy) / (L * L || 1)
      )
    ), d = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
    if (d < best) {
      best = d;
      arc = total + t * L;
    }
    total += L;
  }
  return { arc, distance: best };
}
function nearestPitch(candidates, target) {
  return [...candidates].sort((a, b) => {
    const delta = Math.abs(a.pitch - target) - Math.abs(b.pitch - target);
    return Math.abs(delta) <= 1e-10 * Math.max(1, target) ? a.count - b.count : delta;
  });
}
function spanCounts(length, target, maxCount = 128, closed = false) {
  if (!Number.isFinite(target) || target <= 0 || !Number.isFinite(length) || length < 0)
    throw Error("invalid narrow span");
  return nearestPitch(
    Array.from(
      { length: Math.max(0, Math.min(128, maxCount) - (closed ? 0 : 1)) },
      (_, i) => ({
        k: i + 1,
        count: i + (closed ? 1 : 2),
        pitch: length / (i + 1)
      })
    ),
    target
  );
}
function chooseNarrowSpan(p, lo, hi, target, bodyLength, legal, options = {}) {
  const closed = !!options.closed, L = hi - lo, attempts = [];
  if (L < 1e-8) {
    const station = options.start ?? narrowStation(p, lo, bodyLength);
    const complete = legal(station, []);
    return {
      complete,
      k: 0,
      pitch: 0,
      stations: complete ? [station] : [],
      attempts
    };
  }
  options.tick?.(128 * 10);
  for (const choice of spanCounts(L, target, options.maxCount ?? 128, closed))
    for (const phase of closed ? [0, 0.25, 0.5, 0.75] : [0]) {
      if (attempts.length >= (options.maxTrials ?? 32))
        return { complete: false, k: 0, pitch: 0, stations: [], attempts };
      const stations = [];
      let failed = -1;
      for (let i = 0; i < choice.count; i++) {
        options.tick?.(p.points.length * 2 + 8);
        const s = !closed && i === 0 && options.start ? options.start : !closed && i === choice.count - 1 && options.end ? options.end : narrowStation(p, lo + (i + phase) * L / choice.k, bodyLength);
        if (!legal(s, stations)) {
          failed = i;
          break;
        }
        stations.push(s);
      }
      attempts.push({
        k: choice.k,
        pitch: choice.pitch,
        phase,
        failed,
        reason: failed < 0 ? "complete" : "whole candidate rejected"
      });
      if (failed < 0)
        return {
          complete: true,
          k: choice.k,
          pitch: choice.pitch,
          stations,
          attempts
        };
    }
  return { complete: false, k: 0, pitch: 0, stations: [], attempts };
}
function contractNarrowPaths(paths2, h, b) {
  const active = paths2.filter((p) => p.length > 0), nodes = /* @__PURE__ */ new Map(), used = /* @__PURE__ */ new Set(), result = [];
  const key = (p) => p.x.toFixed(7) + "," + p.y.toFixed(7);
  for (const [i, p] of active.entries()) {
    b.tick(p.points.length + 2);
    if (p.closed) {
      used.add(i);
      result.push({ ...p, points: [...p.points] });
      continue;
    }
    for (const side of [0, 1]) {
      const k = key(side ? p.points.at(-1) : p.points[0]), ends = nodes.get(k) ?? [];
      ends.push({ i, side });
      nodes.set(k, ends);
    }
  }
  const trace = (i, side) => {
    const first = active[i], points = [];
    let current = i, entry = side, closed = false;
    for (let turns = 0; turns <= active.length; turns++) {
      if (used.has(current)) break;
      used.add(current);
      const p = active[current], part = entry ? [...p.points].reverse() : p.points;
      b.tick(part.length + 4);
      points.push(...points.length ? part.slice(1) : part);
      const node = nodes.get(key(points.at(-1)));
      if (node.length !== 2) break;
      const next = node.find((e) => e.i !== current);
      if (!next) break;
      if (used.has(next.i)) {
        closed = distance(points[0], points.at(-1)) < 1e-6;
        break;
      }
      current = next.i;
      entry = next.side;
    }
    const length = points.slice(1).reduce((n, p, j) => n + distance(points[j], p), 0);
    result.push({ ...first, points, length, closed });
  };
  for (const entries of nodes.values())
    if (entries.length !== 2) {
      for (const e of entries) if (!used.has(e.i)) trace(e.i, e.side);
    }
  for (let i = 0; i < active.length; i++) if (!used.has(i)) trace(i, 0);
  return result;
}
function findNarrowEnd(curve, side, bodyLength, bodyWidth, limit, legal) {
  const step = Math.max(1, bodyWidth / 4), max = Math.min(curve.length / 2, limit);
  for (const offset of [0, 15, -15, 30, -30, 60, 90]) {
    for (let i = 0; i < 32; i++) {
      const inward = Math.min(max, i * step), arc = side ? curve.length - inward : inward;
      const station = narrowStation(curve, arc, bodyLength);
      const candidate = { ...station, angle: station.angle + offset };
      if (legal(candidate)) return candidate;
      if (inward === max) break;
    }
  }
  return null;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/narrowPathRefinement.ts
function refineNarrowPaths(d, input, bodyLength, T, cellAllowance, b, legal, bodyWidth, authorized = () => true) {
  let witnesses = 0;
  const nodes = /* @__PURE__ */ new Map();
  for (const raw of input.ex.paths) {
    if (raw.kind !== "ridge" || raw.closed) continue;
    const p = narrowCurve(raw.points, false, (n) => b.tick(n));
    for (const side of [0, 1]) {
      const q = side ? p.points.at(-1) : p.points[0], key = q.x.toFixed(7) + "," + q.y.toFixed(7), members = nodes.get(key) ?? [];
      members.push({ p, side });
      nodes.set(key, members);
    }
  }
  const blockedJunction = [...nodes.values()].some(
    (members) => members.length >= 3 && members.every(
      ({ p, side }) => [0, bodyWidth / 4, bodyWidth / 2, bodyWidth].every((inward) => {
        if (inward > p.length / 2) return true;
        const s = narrowStation(
          p,
          side ? p.length - inward : inward,
          bodyLength
        );
        b.tick(p.points.length * 2 + 4);
        return !authorized(s.point) || !legal({
          ...s.point,
          angle: s.angle,
          key: "junction-witness",
          componentId: d.id
        });
      })
    )
  );
  const isolated = contractNarrowPaths(
    input.ex.paths.filter((p) => p.kind === "ridge"),
    input.h,
    b
  );
  let starvedCurve = false;
  if (!blockedJunction && [...nodes.values()].every((m) => m.length <= 2))
    for (const raw of isolated) {
      if (raw.closed || raw.length < 2 * T) continue;
      const p = narrowCurve(raw.points, false, (n) => b.tick(n));
      const end = (side) => {
        for (let i = 0; i < 32; i++) {
          const inward = Math.min(
            p.length / 2,
            i * Math.max(1, bodyWidth / 4)
          ), arc = side ? p.length - inward : inward, station = narrowStation(p, arc, bodyLength);
          b.tick(p.points.length * 2 + 4);
          if (legal({
            ...station.point,
            angle: station.angle,
            key: "curve-end-witness",
            componentId: d.id
          }))
            return arc;
          if (inward === p.length / 2) break;
        }
        return null;
      }, lo = end(0), hi = end(1);
      if (lo === null || hi === null) continue;
      b.tick(128 * 10);
      const near = spanCounts(hi - lo, T, 128, false).slice(0, 4), hasNear = near.some((choice) => {
        for (let i = 0; i < choice.count; i++) {
          if (++witnesses > 1024)
            throw Error("capacity-exceeded: narrow body witnesses");
          const station = narrowStation(
            p,
            lo + i * (hi - lo) / choice.k,
            bodyLength
          );
          b.tick(p.points.length * 2 + 4);
          if (!authorized(station.point) || !legal({
            ...station.point,
            angle: station.angle,
            key: "curve-count-witness",
            componentId: d.id
          }))
            return false;
        }
        return true;
      });
      if (!hasNear) {
        starvedCurve = true;
        break;
      }
    }
  if (!blockedJunction && !starvedCurve)
    return { input, refined: false, before: 0, after: 0 };
  const defects = (paths2) => {
    let bad = 0;
    for (const raw of paths2) {
      if (raw.kind !== "ridge" || raw.length < 2 * bodyLength) continue;
      const p = narrowCurve(raw.points, raw.closed, (n) => b.tick(n)), count = Math.min(32, Math.max(2, Math.ceil(p.length / bodyLength)));
      let consecutive = 0;
      for (let i = 1; i < count; i++) {
        if (++witnesses > 1024)
          throw Error("capacity-exceeded: narrow body witnesses");
        const s = narrowStation(p, i * p.length / count, bodyLength);
        b.tick(p.points.length * 2 + 4);
        if (!authorized(s.point)) {
          consecutive = 0;
          continue;
        }
        if (legal({
          ...s.point,
          angle: s.angle,
          key: "narrow-path-witness",
          componentId: d.id
        })) {
          consecutive = 0;
        } else if (++consecutive >= 2) bad++;
      }
    }
    return bad;
  };
  const before = defects(input.ex.paths);
  if (!before) return { input, refined: false, before, after: before };
  const h = input.h / 2, span = (axis) => Math.max(...d.outer.map((p) => p[axis])) - Math.min(...d.outer.map((p) => p[axis])), needed = (Math.ceil(span("x") / h) + 3) * (Math.ceil(span("y") / h) + 3);
  if (needed > cellAllowance || needed > 4096)
    return {
      input,
      refined: false,
      before,
      after: before,
      reason: "shared narrow cell allowance"
    };
  const index = new AdaptiveIndex(d, b), ex = extractAdaptivePaths(index, bodyWidth, T, b, cellAllowance, h), after = defects(ex.paths);
  b.count("narrowBodyWitnessRefinementAttempts");
  if (after >= before)
    return {
      input,
      refined: false,
      before,
      after,
      reason: "body witness refinement did not improve path"
    };
  b.count("narrowBodyWitnessRefinements");
  return {
    input: {
      ...input,
      h,
      ex: {
        ...ex,
        raster: {
          ...ex.raster,
          material: Array.from(ex.raster.material),
          ridge: Array.from(ex.raster.ridge)
        }
      }
    },
    refined: true,
    before,
    after
  };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/roleSeedPointIndex.ts
var RoleSeedPointIndex = class {
  constructor(points, b) {
    this.b = b;
    b.tick();
    if (points.length > 8192) throw Error("capacity-exceeded: role seed index");
    this.estimatedOwnedBytes = points.length * 512 + 1024;
    b.counters.roleSeedIndexPeakBytes = Math.max(
      b.counters.roleSeedIndexPeakBytes ?? 0,
      this.estimatedOwnedBytes
    );
    const build = (entries, depth) => {
      b.tick();
      if (!entries.length) return null;
      const axis = depth % 2 ? "y" : "x";
      entries.sort((a, z) => {
        b.tick();
        return a.point[axis] - z.point[axis] || a.ordinal - z.ordinal;
      });
      const mid = entries.length >>> 1, entry = entries[mid], left = build(entries.slice(0, mid), depth + 1), right = build(entries.slice(mid + 1), depth + 1);
      b.tick(8);
      return {
        entry,
        left,
        right,
        x0: Math.min(
          entry.point.x,
          left?.x0 ?? Infinity,
          right?.x0 ?? Infinity
        ),
        x1: Math.max(
          entry.point.x,
          left?.x1 ?? -Infinity,
          right?.x1 ?? -Infinity
        ),
        y0: Math.min(
          entry.point.y,
          left?.y0 ?? Infinity,
          right?.y0 ?? Infinity
        ),
        y1: Math.max(
          entry.point.y,
          left?.y1 ?? -Infinity,
          right?.y1 ?? -Infinity
        )
      };
    };
    this.root = build([...points], 0);
  }
  b;
  estimatedOwnedBytes;
  root;
  nearest(point, visible) {
    let best = null, distance3 = Infinity;
    const lower = (n) => Math.hypot(
      Math.max(0, n.x0 - point.x, point.x - n.x1),
      Math.max(0, n.y0 - point.y, point.y - n.y1)
    );
    const visit = (n) => {
      this.b.tick();
      if (!n || lower(n) > distance3 + Math.max(1e-9, Math.abs(distance3) * Number.EPSILON * 16))
        return;
      const d = Math.hypot(
        n.entry.point.x - point.x,
        n.entry.point.y - point.y
      );
      this.b.tick(8);
      if ((d < distance3 || d === distance3 && n.entry.ordinal < (best?.ordinal ?? Infinity)) && visible(n.entry.point)) {
        best = n.entry;
        distance3 = d;
      }
      const children = [n.left, n.right].filter((z) => !!z);
      if (children.length === 2 && lower(children[1]) < lower(children[0]))
        children.reverse();
      for (const child of children) visit(child);
    };
    visit(this.root);
    return best;
  }
};

// ../reference/mapped-source/apps/editor/src/lighting/metric/placementRoleMap.ts
import { clearSegment as clearSegment2, prepareFits, inside as inside3 } from "../../src/lighting/geometry.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/placementRoleQueue.ts
var PlacementRoleQueue = class {
  constructor(cap, b) {
    this.cap = cap;
    this.b = b;
  }
  cap;
  b;
  heap = [];
  position = /* @__PURE__ */ new Map();
  get size() {
    return this.heap.length;
  }
  less(a, z) {
    this.b.tick();
    return a.distance < z.distance || a.distance === z.distance && (a.producer < z.producer || a.producer === z.producer && (a.node < z.node || a.node === z.node && a.role < z.role));
  }
  swap(a, z) {
    this.b.tick();
    [this.heap[a], this.heap[z]] = [this.heap[z], this.heap[a]];
    this.position.set(this.heap[a].node, a);
    this.position.set(this.heap[z].node, z);
  }
  push(q) {
    this.b.tick();
    let i = this.position.get(q.node);
    if (i !== void 0) {
      if (!this.less(q, this.heap[i])) return;
      this.heap[i] = q;
    } else {
      if (this.heap.length >= this.cap)
        throw Error("capacity-exceeded: role queue");
      i = this.heap.length;
      this.heap.push(q);
      this.position.set(q.node, i);
    }
    while (i > 0) {
      const p = i - 1 >>> 1;
      if (!this.less(this.heap[i], this.heap[p])) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop() {
    this.b.tick();
    const q = this.heap[0];
    if (!q) return;
    this.position.delete(q.node);
    const last = this.heap.pop();
    if (this.heap.length) {
      this.heap[0] = last;
      this.position.set(last.node, 0);
      let i = 0;
      while (2 * i + 1 < this.heap.length) {
        let c = 2 * i + 1;
        if (c + 1 < this.heap.length && this.less(this.heap[c + 1], this.heap[c]))
          c++;
        if (!this.less(this.heap[c], this.heap[i])) break;
        this.swap(i, c);
        i = c;
      }
    }
    return q;
  }
};

// ../reference/mapped-source/apps/editor/src/lighting/metric/placementRoleAssignment.ts
function assignPlacementRoles(nodes, sources, initialBlocked, b) {
  const blocked = new Set(initialBlocked);
  for (let pass = 0; pass <= nodes.length; pass++) {
    b.tick();
    const labels = nodes.map(() => ({
      role: "unknown",
      producer: null,
      distance: Infinity
    })), settled = /* @__PURE__ */ new Set(), queue = new PlacementRoleQueue(8192, b);
    for (const source of sources) {
      b.tick();
      if (!blocked.has(source.node)) queue.push(source);
    }
    while (queue.size) {
      const q = queue.pop();
      if (blocked.has(q.node) || settled.has(q.node)) continue;
      settled.add(q.node);
      labels[q.node] = {
        role: q.role,
        producer: q.producer,
        distance: q.distance
      };
      for (const e of nodes[q.node].edges) {
        b.tick();
        if (!blocked.has(e.to) && !settled.has(e.to))
          queue.push({
            node: e.to,
            distance: q.distance + e.distance,
            role: q.role,
            producer: q.producer
          });
      }
    }
    const ambiguous = /* @__PURE__ */ new Set(), equal = (a, z) => Number.isFinite(a) && Number.isFinite(z) && Math.abs(a - z) <= 1e-8;
    for (const source of sources) {
      b.tick();
      const label = labels[source.node];
      if (!blocked.has(source.node) && label.producer !== source.producer && equal(label.distance, source.distance))
        ambiguous.add(source.node);
    }
    for (const [i, node] of nodes.entries()) {
      b.tick();
      if (blocked.has(i) || !labels[i].producer) continue;
      for (const edge of node.edges) {
        b.tick();
        const other = labels[edge.to];
        if (!blocked.has(edge.to) && other.producer && other.producer !== labels[i].producer && equal(labels[i].distance + edge.distance, other.distance))
          ambiguous.add(edge.to);
      }
    }
    if (!ambiguous.size) return labels;
    if (pass === nodes.length)
      throw Error("capacity-exceeded: role competition convergence");
    for (const node of ambiguous) {
      b.tick();
      blocked.add(node);
    }
  }
  throw Error("capacity-exceeded: role competition convergence");
}
function placementTransitionLayer(initial, adjacency, b) {
  const result = initial.map((f) => ({ role: f.role, producer: f.producer }));
  for (const [i, neighbors] of adjacency.entries()) {
    b.tick();
    if (initial[i].role === "unknown") continue;
    const incident = /* @__PURE__ */ new Set();
    let seam = false;
    if (initial[i].role.startsWith("narrow") && initial[i].producer)
      incident.add(initial[i].producer);
    for (const j of neighbors) {
      b.tick();
      const z = initial[j];
      if (initial[i].role === "broad" && z.role.startsWith("narrow") || initial[i].role.startsWith("narrow") && z.role === "broad")
        seam = true;
      if (z.role.startsWith("narrow") && z.producer) incident.add(z.producer);
    }
    if (seam)
      result[i] = incident.size === 1 ? { role: "transition/junction", producer: [...incident][0] } : { role: "unknown", producer: null };
  }
  return result;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/placementRoleMap.ts
import { engineeringDigest } from "../../src/lighting/digest.js";
import { AdaptiveIndex as AdaptiveIndex3 } from "../../src/lighting/metric/adaptiveIndex.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/distributionDemand.ts
import ClipperLib2 from "clipper-lib";
import {
  inside as inside2,
  segmentsCross,
  distanceSegment as distanceSegment2,
  validateDomain
} from "../../src/lighting/geometry.js";
import {
  nativeQueryArithmetic as A
} from "../../src/geometry/native/verification.js";
import { AdaptiveIndex as AdaptiveIndex2 } from "../../src/lighting/metric/adaptiveIndex.js";
import { demandPitch, DISTRIBUTION_LIMITS } from "../../src/lighting/metric/distributionPolicy.js";
var SCALE2 = 1e5;
var E = 1e-7;
function area(r, b) {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    b.tick();
    const a = r[i], c = r[(i + 1) % r.length];
    s += a.x * c.y - c.x * a.y;
  }
  return Math.abs(s) / 2;
}
function clipRing(r, box, b) {
  b.count("demandClipInputEdges", r.length);
  let points = r;
  for (const [axis, value, greater] of [
    ["x", box.x0, true],
    ["x", box.x1, false],
    ["y", box.y0, true],
    ["y", box.y1, false]
  ]) {
    const next = [];
    for (let i = 0; i < points.length; i++) {
      b.tick(2);
      const a = points[i], c = points[(i + 1) % points.length], ia = greater ? a[axis] >= value : a[axis] <= value, ic = greater ? c[axis] >= value : c[axis] <= value;
      if (ia) next.push(a);
      if (ia !== ic) {
        b.tick(5);
        const t = (value - a[axis]) / (c[axis] - a[axis]);
        next.push({
          x: axis === "x" ? value : a.x + t * (c.x - a.x),
          y: axis === "y" ? value : a.y + t * (c.y - a.y)
        });
      }
    }
    points = next;
    if (!points.length) break;
  }
  const out = [];
  for (const p of points) {
    b.tick();
    const q = {
      x: Math.round(p.x * SCALE2) / SCALE2,
      y: Math.round(p.y * SCALE2) / SCALE2
    };
    if (!out.length || q.x !== out[out.length - 1].x || q.y !== out[out.length - 1].y)
      out.push(q);
  }
  if (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y)
    out.pop();
  return out;
}
function simple(r, b) {
  for (let i = 0; i < r.length; i++)
    for (let j = i + 1; j < r.length; j++) {
      b.tick(3);
      if (j === i + 1 || i === 0 && j === r.length - 1) continue;
      const a = r[i], c = r[(i + 1) % r.length], d = r[j], e = r[(j + 1) % r.length];
      if (segmentsCross(a, c, d, e) || distanceSegment2(a, d, e) < E || distanceSegment2(d, a, c) < E)
        return false;
    }
  return true;
}
function certifiedOriginalArea(source, local, b, admit2, memoryOwned) {
  b.tick();
  if (!memoryOwned) return null;
  let n = 0, rings2 = 0;
  const inventory = (ring) => {
    b.tick();
    n += ring.length;
    rings2++;
  };
  inventory(source.outer);
  for (const ring of source.holes) inventory(ring);
  for (const ring of source.obstacles ?? []) inventory(ring);
  const scratch = 4096 + 2048 * n + 512 * rings2;
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(rings2) || !Number.isSafeInteger(scratch))
    return null;
  b.tick(n + rings2);
  admit2(0, scratch);
  const raw = [source.outer, ...source.holes, ...source.obstacles ?? []], translated = [local.outer, ...local.holes];
  const finite = (v) => Number.isFinite(v[0]) && Number.isFinite(v[1]) && v[0] <= v[1];
  const magnitude = (v) => !finite(v) ? null : v[0] > 0 ? v : v[1] < 0 ? [-v[1], -v[0]] : null;
  const orientation = (a, c, d, integer) => {
    b.tick(64);
    if (integer) return orient(a, c, d, b);
    const x = A.sub(A.exact(c.x), A.exact(a.x)), y = A.sub(A.exact(c.y), A.exact(a.y)), u = A.sub(A.exact(d.x), A.exact(a.x)), v = A.sub(A.exact(d.y), A.exact(a.y)), q = A.sub(A.mul(x, v), A.mul(y, u));
    return !finite(q) ? null : q[0] > 0 ? 1 : q[1] < 0 ? -1 : null;
  };
  const separate = (a, c, d, e, integer) => {
    b.tick(32);
    if (Math.max(a.x, c.x) < Math.min(d.x, e.x) || Math.max(d.x, e.x) < Math.min(a.x, c.x) || Math.max(a.y, c.y) < Math.min(d.y, e.y) || Math.max(d.y, e.y) < Math.min(a.y, c.y))
      return true;
    const s = orientation(a, c, d, integer), t = orientation(a, c, e, integer);
    if (s !== null && s !== 0 && s === t) return true;
    const u = orientation(d, e, a, integer), v = orientation(d, e, c, integer);
    return u !== null && u !== 0 && u === v;
  };
  const membership = (p, ring, integer) => {
    let hit = false;
    for (let i = 0; i < ring.length; i++) {
      b.tick(8);
      const a = ring[i], c = ring[(i + 1) % ring.length];
      if (a.y > p.y !== c.y > p.y) {
        const sign2 = orientation(a, c, p, integer);
        if (sign2 === null || sign2 === 0) return null;
        if ((c.y > a.y ? sign2 : -sign2) > 0) hit = !hit;
      }
    }
    return hit;
  };
  const ringArea = (ring) => {
    let sum = [0, 0], estimate2 = 0, correction2 = 0;
    for (let i = 0; i < ring.length; i++) {
      b.tick(40);
      const p = ring[i], q = ring[(i + 1) % ring.length], term = p.x * q.y - q.x * p.y, next = estimate2 + term;
      correction2 += Math.abs(estimate2) >= Math.abs(term) ? estimate2 - next + term : term - next + estimate2;
      estimate2 = next;
      sum = A.add(
        sum,
        A.sub(
          A.mul(A.exact(p.x), A.exact(q.y)),
          A.mul(A.exact(q.x), A.exact(p.y))
        )
      );
    }
    const interval2 = magnitude(A.mul(sum, A.exact(0.5)));
    return interval2 ? { interval: interval2, estimate: Math.abs((estimate2 + correction2) / 2) } : null;
  };
  const legacyBound = (vertices, count, max2) => {
    b.tick(128);
    const k = 8 * vertices + 8 * count + 64, ku = A.mul(A.exact(k), A.exact(2 ** -53));
    if (!Number.isSafeInteger(k) || !finite(ku) || ku[1] >= 0.5) return null;
    const denominator = A.sub(A.exact(1), ku);
    if (denominator[0] <= 0) return null;
    const gamma = A.div(ku, denominator), m = A.add(A.exact(Math.max(1, max2)), A.exact(1)), bound2 = A.add(
      A.mul(gamma, A.mul(A.exact(vertices), A.mul(m, m))),
      A.mul(
        A.exact(16 * vertices + 16 * count + 128),
        A.exact(Number.MIN_VALUE)
      )
    );
    return finite(bound2) ? bound2[1] : null;
  };
  const qualifies = (all, integer, limit) => {
    for (const ring of all) {
      b.tick();
      if (ring.length < 3) return false;
      let max2 = 0;
      for (const p of ring) {
        b.tick(8);
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > limit || Math.abs(p.y) > limit)
          return false;
        if (integer) {
          if (!Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.y))
            return false;
          check(p);
        }
        max2 = Math.max(max2, Math.abs(p.x), Math.abs(p.y));
      }
      for (let i = 0; i < ring.length; i++) {
        b.tick(16);
        const p = ring[i], q = ring[(i + 1) % ring.length], previous = ring[(i + ring.length - 1) % ring.length];
        if (p.x === q.x && p.y === q.y) return false;
        const monotone = previous.x < p.x && p.x < q.x || previous.x > p.x && p.x > q.x || previous.y < p.y && p.y < q.y || previous.y > p.y && p.y > q.y;
        if (!monotone) {
          const sign2 = orientation(previous, p, q, integer);
          if (sign2 === null || sign2 === 0) return false;
        }
        for (let j = i + 1; j < ring.length; j++) {
          b.tick();
          if (j === i + 1 || i === 0 && j === ring.length - 1) continue;
          if (!separate(p, q, ring[j], ring[(j + 1) % ring.length], integer))
            return false;
        }
      }
      const area2 = ringArea(ring);
      if (!area2 || (integer ? A.div(area2.interval, A.exact(SCALE2 * SCALE2))[0] : area2.interval[0]) <= 1e-4)
        return false;
      if (integer) {
        const bound2 = legacyBound(ring.length, 1, max2);
        if (bound2 === null || area2.interval[0] <= A.mul(A.exact(2), A.exact(bound2))[1])
          return false;
      }
    }
    for (let i = 0; i < all.length; i++) {
      b.tick();
      for (let j = i + 1; j < all.length; j++) {
        b.tick();
        const a = all[i], c = all[j];
        for (let x = 0; x < a.length; x++) {
          b.tick();
          for (let y = 0; y < c.length; y++) {
            b.tick();
            if (!separate(
              a[x],
              a[(x + 1) % a.length],
              c[y],
              c[(y + 1) % c.length],
              integer
            ))
              return false;
          }
        }
        const cInA = membership(c[0], a, integer), aInC = membership(a[0], c, integer);
        if (i === 0 ? cInA !== true || aInC !== false : cInA !== false || aInC !== false)
          return false;
      }
    }
    return true;
  };
  if (!qualifies(raw, false, 1e6) || !qualifies(translated, false, 2e6))
    return null;
  b.tick(n + rings2);
  const rounded = [], decoded = [];
  for (const ring of translated) {
    b.tick();
    const integers = [], points = [];
    for (const p of ring) {
      b.tick(8);
      const q = { x: Math.round(p.x * SCALE2), y: Math.round(p.y * SCALE2) };
      integers.push(q);
      points.push({ x: q.x / SCALE2, y: q.y / SCALE2 });
    }
    rounded.push(integers);
    decoded.push(points);
  }
  if (!qualifies(rounded, true, 2e11) || !qualifies(decoded, false, 2e6))
    return null;
  let interval = [0, 0], estimate = 0, correction = 0, max = 0;
  for (let i = 0; i < decoded.length; i++) {
    b.tick();
    const a = ringArea(decoded[i]);
    if (!a) return null;
    interval = i === 0 ? a.interval : A.sub(interval, a.interval);
    const term = i === 0 ? a.estimate : -a.estimate, next = estimate + term;
    correction += Math.abs(estimate) >= Math.abs(term) ? estimate - next + term : term - next + estimate;
    estimate = next;
    for (const p of decoded[i]) {
      b.tick();
      max = Math.max(max, Math.abs(p.x), Math.abs(p.y));
    }
  }
  estimate += correction;
  const bound = legacyBound(n, rings2, max);
  if (!finite(interval) || interval[0] <= 0 || !Number.isFinite(estimate) || estimate < interval[0] || estimate > interval[1] || bound === null)
    return null;
  const error = A.add(
    A.exact(
      Math.max(
        A.sub(A.exact(estimate), A.exact(interval[0]))[1],
        A.sub(A.exact(interval[1]), A.exact(estimate))[1]
      )
    ),
    A.exact(bound)
  )[1], tolerance = Math.max(0.01, A.mul(A.exact(1e-6), A.exact(interval[0]))[0]);
  b.tick(64);
  if (!Number.isFinite(error) || error > A.mul(A.exact(tolerance), A.exact(1 / 16))[0])
    return null;
  return estimate;
}
function material(outer, holes, b) {
  if (outer.length < 3) return [];
  if (!holes.length && simple(outer, b)) return [{ outer, holes: [] }];
  const count = outer.length + holes.reduce((n, h) => n + h.length, 0);
  if (count > 128) throw Error("capacity-exceeded: clipped Boolean input");
  b.count("demandBooleanCalls");
  b.count("demandBooleanReserved", 64 * count * count);
  b.tick(64 * count * count);
  const c = new ClipperLib2.Clipper(), path = (r) => {
    b.tick(r.length);
    const p = r.map((p2) => ({
      X: Math.round(p2.x * SCALE2),
      Y: Math.round(p2.y * SCALE2)
    }));
    if (!ClipperLib2.Clipper.Orientation(p)) p.reverse();
    return p;
  };
  c.AddPath(path(outer), ClipperLib2.PolyType.ptSubject, true);
  for (const h of holes)
    if (h.length >= 3) c.AddPath(path(h), ClipperLib2.PolyType.ptClip, true);
  const tree = new ClipperLib2.PolyTree();
  c.Execute(
    ClipperLib2.ClipType.ctDifference,
    tree,
    ClipperLib2.PolyFillType.pftNonZero,
    ClipperLib2.PolyFillType.pftNonZero
  );
  const out = [];
  const ring = (n) => {
    const p = n.Contour();
    b.tick(p.length);
    return p.map((q) => ({ x: q.X / SCALE2, y: q.Y / SCALE2 }));
  };
  const visit = (n) => {
    b.tick();
    if (!n.IsHole() && n.Contour().length)
      out.push({
        outer: ring(n),
        holes: n.Childs().filter((c2) => c2.IsHole()).map(ring)
      });
    for (const child of n.Childs()) visit(child);
  };
  for (const n of tree.Childs()) visit(n);
  return out;
}
function localMaterial(box, index, b, intersectionsNeeded, inventory) {
  const raw = [], snap = (p) => ({
    x: Math.round(p.x * SCALE2) / SCALE2,
    y: Math.round(p.y * SCALE2) / SCALE2
  }), key = (p) => Math.round(p.x * SCALE2) + ":" + Math.round(p.y * SCALE2);
  for (const e of inventory ?? index.index.materialEdgesInBox(box)) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
    let lo = 0, hi = 1, valid = true;
    for (const [p, q] of [
      [-dx, e.a.x - box.x0],
      [dx, box.x1 - e.a.x],
      [-dy, e.a.y - box.y0],
      [dy, box.y1 - e.a.y]
    ]) {
      b.tick(3);
      if (p === 0) {
        if (q < 0) {
          valid = false;
          break;
        }
      } else {
        const t = q / p;
        if (p < 0) lo = Math.max(lo, t);
        else hi = Math.min(hi, t);
        if (lo > hi) {
          valid = false;
          break;
        }
      }
    }
    if (valid && hi - lo > E)
      raw.push({
        a: { x: e.a.x + lo * dx, y: e.a.y + lo * dy },
        c: { x: e.a.x + hi * dx, y: e.a.y + hi * dy },
        direction: index.materialOrientations[e.ring]
      });
  }
  const cuts = (line, other) => {
    b.tick(8);
    const ux = line.c.x - line.a.x, uy = line.c.y - line.a.y, vx = other.c.x - other.a.x, vy = other.c.y - other.a.y, cross2 = ux * vy - uy * vx, px = other.a.x - line.a.x, py = other.a.y - line.a.y;
    if (Math.abs(cross2) > 1e-12) {
      const t = (px * vy - py * vx) / cross2, u = (px * uy - py * ux) / cross2;
      return t >= -E && t <= 1 + E && u >= -E && u <= 1 + E ? [Math.max(0, Math.min(1, t))] : [];
    }
    if (Math.abs(px * uy - py * ux) > E) return [];
    const l = ux * ux + uy * uy;
    if (!l) return [];
    return [other.a, other.c].map((p) => ((p.x - line.a.x) * ux + (p.y - line.a.y) * uy) / l).filter((t) => t >= -E && t <= 1 + E).map((t) => Math.max(0, Math.min(1, t)));
  };
  const boundary = /* @__PURE__ */ new Map(), add = (a, c) => {
    b.tick();
    a = snap(a);
    c = snap(c);
    if (key(a) === key(c)) return;
    boundary.set(key(a) + ">" + key(c), { a, c });
  };
  const alongSide = (line) => Math.abs(line.a.x - line.c.x) < E && (Math.abs(line.a.x - box.x0) < E || Math.abs(line.a.x - box.x1) < E) || Math.abs(line.a.y - line.c.y) < E && (Math.abs(line.a.y - box.y0) < E || Math.abs(line.a.y - box.y1) < E);
  for (const line of raw) {
    if (alongSide(line)) continue;
    const ts = [0, 1];
    if (intersectionsNeeded) {
      for (const other of raw)
        if (other !== line) ts.push(...cuts(line, other));
    }
    ts.sort((a, c) => {
      b.tick();
      return a - c;
    });
    for (let i = 0; i < ts.length - 1; i++) {
      b.tick();
      if (ts[i + 1] - ts[i] <= E) continue;
      const at = (t) => ({
        x: line.a.x + t * (line.c.x - line.a.x),
        y: line.a.y + t * (line.c.y - line.a.y)
      }), a = at(ts[i]), c = at(ts[i + 1]), m = at((ts[i] + ts[i + 1]) / 2), dx = c.x - a.x, dy = c.y - a.y, l = Math.hypot(dx, dy);
      if (!intersectionsNeeded) {
        if (line.direction === 1) add(a, c);
        else add(c, a);
        continue;
      }
      const left = index.inside({
        x: m.x - dy / l * 1e-7,
        y: m.y + dx / l * 1e-7
      }), right = index.inside({
        x: m.x + dy / l * 1e-7,
        y: m.y - dx / l * 1e-7
      });
      if (left && !right) add(a, c);
      else if (right && !left) add(c, a);
    }
  }
  const sideCuts = [
    [0, 1],
    [0, 1],
    [0, 1],
    [0, 1]
  ];
  for (const line of raw)
    for (const p of [line.a, line.c]) {
      b.tick(4);
      if (Math.abs(p.y - box.y0) < E)
        sideCuts[0].push((p.x - box.x0) / (box.x1 - box.x0));
      if (Math.abs(p.x - box.x1) < E)
        sideCuts[1].push((p.y - box.y0) / (box.y1 - box.y0));
      if (Math.abs(p.y - box.y1) < E)
        sideCuts[2].push((box.x1 - p.x) / (box.x1 - box.x0));
      if (Math.abs(p.x - box.x0) < E)
        sideCuts[3].push((box.y1 - p.y) / (box.y1 - box.y0));
    }
  const corners = [
    { x: box.x0, y: box.y0 },
    { x: box.x1, y: box.y0 },
    { x: box.x1, y: box.y1 },
    { x: box.x0, y: box.y1 }
  ];
  for (let side = 0; side < 4; side++) {
    const line = { a: corners[side], c: corners[(side + 1) % 4] }, ts = sideCuts[side];
    ts.sort((a, c) => {
      b.tick();
      return a - c;
    });
    for (let i = 0; i < ts.length - 1; i++) {
      b.tick();
      if (ts[i + 1] - ts[i] <= E) continue;
      const at = (t) => ({
        x: line.a.x + t * (line.c.x - line.a.x),
        y: line.a.y + t * (line.c.y - line.a.y)
      }), m = at((ts[i] + ts[i + 1]) / 2), dx = line.c.x - line.a.x, dy = line.c.y - line.a.y, l = Math.hypot(dx, dy);
      if (index.inside({ x: m.x - dy / l * 1e-7, y: m.y + dx / l * 1e-7 }))
        add(at(ts[i]), at(ts[i + 1]));
    }
  }
  const edges = [...boundary.values()], outgoing = /* @__PURE__ */ new Map();
  for (const [i, e] of edges.entries()) {
    b.tick();
    let entries = outgoing.get(key(e.a));
    if (!entries) {
      entries = [];
      outgoing.set(key(e.a), entries);
    }
    entries.push(i);
  }
  const used = /* @__PURE__ */ new Set(), rings2 = [];
  for (let first = 0; first < edges.length; first++) {
    if (used.has(first)) continue;
    let current = first;
    const ring = [];
    for (let step = 0; step <= edges.length; step++) {
      b.tick();
      if (used.has(current)) return null;
      const edge = edges[current];
      used.add(current);
      ring.push(edge.a);
      if (key(edge.c) === key(edges[first].a)) {
        rings2.push(ring);
        break;
      }
      const options = (outgoing.get(key(edge.c)) ?? []).filter(
        (i) => !used.has(i)
      );
      if (!options.length) return null;
      const back = Math.atan2(edge.a.y - edge.c.y, edge.a.x - edge.c.x);
      options.sort((a, c) => {
        b.tick(3);
        const turn = (i) => (back - Math.atan2(
          edges[i].c.y - edges[i].a.y,
          edges[i].c.x - edges[i].a.x
        ) + Math.PI * 4) % (Math.PI * 2);
        return turn(a) - turn(c) || a - c;
      });
      current = options[0];
      if (step === edges.length) return null;
    }
  }
  const signed = (r) => {
    let a = 0;
    for (let i = 0; i < r.length; i++) {
      b.tick();
      a += r[i].x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * r[i].y;
    }
    return a / 2;
  }, outer = rings2.filter((r) => signed(r) > 0), holes = rings2.filter((r) => signed(r) < 0);
  return outer.map((r) => ({
    outer: r,
    holes: holes.filter((h) => {
      b.tick(r.length);
      return h.some((p) => inside2(p, r));
    })
  }));
}
function representative(outer, holes, b, portals, index) {
  const visible = (p) => portals.every((q) => index.index.materialSegment(p, q));
  const legal = (p) => {
    b.tick(outer.length + holes.reduce((n, h) => n + h.length, 0));
    return inside2(p, outer) && !holes.some((h) => inside2(p, h)) && [outer, ...holes].every(
      (r) => r.every((a, i) => distanceSegment2(p, a, r[(i + 1) % r.length]) > E)
    );
  };
  let sum = 0, x = 0, y = 0;
  for (let i = 0; i < outer.length; i++) {
    b.tick(5);
    const a = outer[i], c = outer[(i + 1) % outer.length], cross2 = a.x * c.y - c.x * a.y;
    sum += cross2;
    x += (a.x + c.x) * cross2;
    y += (a.y + c.y) * cross2;
  }
  if (sum) {
    const p = { x: x / (3 * sum), y: y / (3 * sum) };
    if (legal(p) && visible(p)) return p;
  }
  const ys = [
    ...new Set([outer, ...holes].flatMap((r) => r.map((p) => p.y)))
  ].sort((a, c) => {
    b.tick();
    return a - c;
  });
  for (let k = 0; k < ys.length - 1; k++) {
    const y2 = (ys[k] + ys[k + 1]) / 2, xs = [];
    for (const r of [outer, ...holes])
      for (let i = 0; i < r.length; i++) {
        b.tick(3);
        const a = r[i], c = r[(i + 1) % r.length];
        if (a.y > y2 !== c.y > y2)
          xs.push(a.x + (c.x - a.x) * (y2 - a.y) / (c.y - a.y));
      }
    xs.sort((a, c) => {
      b.tick();
      return a - c;
    });
    for (let i = 0; i < xs.length - 1; i++) {
      for (const fraction of [0.5, 0.25, 0.75, 0.125, 0.875]) {
        const p = { x: xs[i] + (xs[i + 1] - xs[i]) * fraction, y: y2 };
        if (legal(p) && visible(p)) return p;
      }
    }
  }
  return null;
}
function buildDistributionDemand(domain, width, target, b, sharedIndex, sharedDomainValidated = false, practical) {
  if (!sharedDomainValidated || !sharedIndex) validateDomain(domain, b);
  const admit2 = (bytes, transient = 0) => {
    const r = practical?.remaining;
    if (!r) return;
    if (!Number.isSafeInteger(bytes) || bytes < 0 || !Number.isSafeInteger(transient) || transient < 0 || bytes + Math.max(transient, r.peakTransient) > r.maximumBytes - r.retainedBytes)
      throw Error(
        "capacity-exceeded: practical demand memory " + JSON.stringify({
          requested: bytes,
          transient,
          retained: r.retainedBytes,
          maximum: r.maximumBytes
        })
      );
    r.peakTransient = Math.max(r.peakTransient, transient);
    r.retainedBytes += bytes;
  };
  let inputVertices = domain.outer.length, rings2 = 1;
  for (const ring of domain.holes) {
    inputVertices += ring.length;
    rings2++;
  }
  for (const ring of domain.obstacles ?? []) {
    inputVertices += ring.length;
    rings2++;
  }
  if (practical) {
    if (practical.refinementLevels > 0)
      throw Error("capacity-exceeded: unowned practical refinement");
    admit2(4096 + inputVertices * 2048 + rings2 * 512);
  }
  const index = sharedIndex ?? new AdaptiveIndex2(domain, b, !practical), h = practical?.pitch ?? demandPitch(target, width), local = index.domain, x1 = Math.max(...local.outer.map((p) => p.x)), y1 = Math.max(...local.outer.map((p) => p.y)), nx = Math.ceil(x1 / h), ny = Math.ceil(y1 / h);
  if (nx * ny > (practical?.cellCap ?? DISTRIBUTION_LIMITS.cells))
    throw Error("capacity-exceeded: demand cells");
  const graph = {
    componentId: domain.id,
    h,
    area: 0,
    originalArea: 0,
    fragments: [],
    nodes: [],
    cellCount: nx * ny,
    issues: [],
    uncertainFragments: [],
    complete: true,
    index
  };
  if (domain.obstacles?.length) {
    const certified = b.measure(
      "demand-original-area-proof",
      () => certifiedOriginalArea(domain, local, b, admit2, !!practical?.remaining)
    );
    if (certified !== null) b.count("demandOriginalAreaCertified");
    graph.originalArea = certified !== null ? certified : material(local.outer, local.holes, b).reduce(
      (a, p) => a + area(p.outer, b) - p.holes.reduce((n, r) => n + area(r, b), 0),
      0
    );
  } else {
    graph.originalArea = area(local.outer, b) - local.holes.reduce((n, r) => n + area(r, b), 0);
  }
  const world = (p) => index.world(p);
  const processTile = (box, key, level) => {
    b.tick();
    const centre = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
    const tileEdges = b.measure(
      "demand-boundary-query",
      () => index.index.materialEdgesInBox(box)
    );
    let fullCell = false;
    let clipped;
    if (!tileEdges.length) {
      if (!index.inside(centre)) return;
      fullCell = true;
      clipped = [
        {
          outer: [
            { x: box.x0, y: box.y0 },
            { x: box.x1, y: box.y0 },
            { x: box.x1, y: box.y1 },
            { x: box.x0, y: box.y1 }
          ],
          holes: []
        }
      ];
    } else {
      admit2(
        0,
        4096 + ((domain.obstacles?.length ? 2 * tileEdges.length * tileEdges.length : 0) + 16 * tileEdges.length + 16) * 2048
      );
      const arranged = b.measure(
        "demand-local-arrangement",
        () => localMaterial(box, index, b, !!domain.obstacles?.length, tileEdges)
      );
      if (arranged !== null) clipped = arranged;
      else {
        b.count("demandArrangementFallbacks");
        if (practical)
          throw Error(
            "capacity-exceeded: unbounded practical Boolean fallback"
          );
        const outer = clipRing(local.outer, box, b), holes = local.holes.flatMap((r, i) => {
          b.tick();
          const bounds = index.index.roots[i + 1];
          return bounds.x1 < box.x0 - 1 / SCALE2 || bounds.x0 > box.x1 + 1 / SCALE2 || bounds.y1 < box.y0 - 1 / SCALE2 || bounds.y0 > box.y1 + 1 / SCALE2 ? [] : [clipRing(r, box, b)];
        }).filter((r) => r.length >= 3 && area(r, b) > 0);
        clipped = material(outer, holes, b);
      }
    }
    const pending = [];
    for (const [part, p] of clipped.entries()) {
      const a = area(p.outer, b) - p.holes.reduce((n, r) => n + area(r, b), 0);
      if (a <= 0) continue;
      const portals = [];
      for (let i = 0; !fullCell && i < p.outer.length; i++) {
        b.tick();
        const a2 = p.outer[i], c = p.outer[(i + 1) % p.outer.length];
        if (Math.abs(a2.x - c.x) < E && (Math.abs(a2.x - box.x0) < E || Math.abs(a2.x - box.x1) < E) || Math.abs(a2.y - c.y) < E && (Math.abs(a2.y - box.y0) < E || Math.abs(a2.y - box.y1) < E)) {
          const q = { x: (a2.x + c.x) / 2, y: (a2.y + c.y) / 2 };
          if (index.index.materialSegment(q, q)) portals.push(q);
        }
      }
      const point = fullCell ? centre : b.measure(
        "demand-representative",
        () => representative(p.outer, p.holes, b, portals, index)
      );
      if (!point && level < (practical?.refinementLevels ?? DISTRIBUTION_LIMITS.refinementLevels)) {
        graph.cellCount += 4;
        if (graph.cellCount > (practical?.cellCap ?? DISTRIBUTION_LIMITS.cells))
          throw Error("capacity-exceeded: boundary refinement");
        const mx = Math.round((box.x0 + box.x1) / 2 * SCALE2) / SCALE2, my = Math.round((box.y0 + box.y1) / 2 * SCALE2) / SCALE2;
        for (const [i, tile] of [
          { x0: box.x0, x1: mx, y0: box.y0, y1: my },
          { x0: mx, x1: box.x1, y0: box.y0, y1: my },
          { x0: box.x0, x1: mx, y0: my, y1: box.y1 },
          { x0: mx, x1: box.x1, y0: my, y1: box.y1 }
        ].entries())
          processTile(tile, key + "/" + i, level + 1);
        return;
      }
      pending.push({ polygon: p, point, area: a, part });
    }
    for (const item of pending) {
      if (practical?.remaining) {
        if (practical.remaining.fragments <= 0)
          throw Error("capacity-exceeded: practical fragments");
        practical.remaining.fragments--;
      }
      const p = item.polygon;
      let vertices = p.outer.length;
      for (const ring of p.holes) vertices += ring.length;
      admit2(1024 + vertices * 256 + p.holes.length * 128);
      const point = item.point, fragment = graph.fragments.length;
      let node = -1;
      if (point) {
        if (graph.nodes.length >= (practical?.nodeCap ?? DISTRIBUTION_LIMITS.nodes))
          throw Error("capacity-exceeded: demand nodes");
        if (practical?.remaining) {
          if (practical.remaining.nodes <= 0)
            throw Error("capacity-exceeded: practical aggregate nodes");
          practical.remaining.nodes--;
        }
        admit2(256);
        node = graph.nodes.length;
        graph.nodes.push({ point: world(point), edges: [], fragment });
      } else {
        graph.complete = false;
        graph.issues.push(
          "Unassessed boundary fragment " + key + ":" + item.part
        );
      }
      graph.fragments.push({
        key: key + ":" + item.part,
        point: world(point ?? p.outer[0]),
        localPoint: point ?? p.outer[0],
        localOuter: p.outer,
        localCell: box,
        area: item.area,
        outer: p.outer.map(world),
        holes: p.holes.map((r) => r.map(world)),
        cell: {
          x0: box.x0 + index.origin.x,
          x1: box.x1 + index.origin.x,
          y0: box.y0 + index.origin.y,
          y1: box.y1 + index.origin.y
        },
        node,
        ...fullCell ? { fullCell: true } : {},
        ...!point ? { unassessed: true } : {}
      });
      graph.area += item.area;
    }
  };
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++)
      processTile(
        {
          x0: Math.round(x * h * SCALE2) / SCALE2,
          x1: Math.round((x + 1) * h * SCALE2) / SCALE2,
          y0: Math.round(y * h * SCALE2) / SCALE2,
          y1: Math.round((y + 1) * h * SCALE2) / SCALE2
        },
        x + ":" + y,
        0
      );
  const sides = /* @__PURE__ */ new Map();
  for (const [fragment, f] of graph.fragments.entries())
    for (let i = 0; i < f.localOuter.length; i++) {
      b.tick();
      if (f.node < 0) continue;
      const a = f.localOuter[i], c = f.localOuter[(i + 1) % f.localOuter.length];
      let s;
      if (Math.abs(a.x - c.x) < E && (Math.abs(a.x - f.localCell.x0) < E || Math.abs(a.x - f.localCell.x1) < E))
        s = {
          fragment,
          axis: "x",
          fixed: a.x,
          lo: Math.min(a.y, c.y),
          hi: Math.max(a.y, c.y),
          side: Math.abs(a.x - f.localCell.x0) < E ? -1 : 1
        };
      else if (Math.abs(a.y - c.y) < E && (Math.abs(a.y - f.localCell.y0) < E || Math.abs(a.y - f.localCell.y1) < E))
        s = {
          fragment,
          axis: "y",
          fixed: a.y,
          lo: Math.min(a.x, c.x),
          hi: Math.max(a.x, c.x),
          side: Math.abs(a.y - f.localCell.y0) < E ? -1 : 1
        };
      if (s && s.hi - s.lo > E) {
        const key = s.axis + ":" + Math.round(s.fixed * SCALE2);
        let entries = sides.get(key);
        if (!entries) {
          entries = [];
          sides.set(key, entries);
        }
        admit2(256);
        entries.push(s);
      }
    }
  let edges = 0;
  const connect = (a, c) => {
    b.tick(5);
    const distance3 = Math.hypot(
      graph.nodes[a].point.x - graph.nodes[c].point.x,
      graph.nodes[a].point.y - graph.nodes[c].point.y
    );
    if (edges + 2 > DISTRIBUTION_LIMITS.edges)
      throw Error("capacity-exceeded: demand edges");
    admit2(256);
    graph.nodes[a].edges.push({ to: c, distance: distance3 });
    graph.nodes[c].edges.push({ to: a, distance: distance3 });
    edges += 2;
    if (edges > DISTRIBUTION_LIMITS.edges)
      throw Error("capacity-exceeded: demand edges");
  };
  for (const list of sides.values()) {
    list.sort((a, c) => {
      b.tick();
      return a.lo - c.lo || a.hi - c.hi || a.fragment - c.fragment;
    });
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length && list[j].lo < list[i].hi - E; j++) {
        b.tick();
        const a = list[i], c = list[j];
        if (a.side === c.side || a.fragment === c.fragment) continue;
        const lo = Math.max(a.lo, c.lo), hi = Math.min(a.hi, c.hi);
        if (hi - lo <= E) continue;
        const point = a.axis === "x" ? { x: a.fixed, y: (lo + hi) / 2 } : { x: (lo + hi) / 2, y: a.fixed }, pa = graph.fragments[a.fragment].localPoint, pc = graph.fragments[c.fragment].localPoint;
        if (!(graph.fragments[a.fragment].fullCell && graph.fragments[c.fragment].fullCell) && (!index.index.materialSegment(pa, point) || !index.index.materialSegment(point, pc))) {
          graph.complete = false;
          graph.issues.push("Portal visibility needs boundary-cell refinement");
          for (const fragment of [a.fragment, c.fragment]) {
            b.tick(graph.uncertainFragments.length + 1);
            if (!graph.uncertainFragments.includes(fragment))
              graph.uncertainFragments.push(fragment);
          }
          continue;
        }
        if (graph.nodes.length >= (practical?.nodeCap ?? DISTRIBUTION_LIMITS.nodes))
          throw Error("capacity-exceeded: portal nodes");
        if (practical?.remaining) {
          if (practical.remaining.nodes <= 0 || practical.remaining.portals <= 0)
            throw Error("capacity-exceeded: practical portals");
          practical.remaining.nodes--;
          practical.remaining.portals--;
        }
        admit2(256);
        const portal = graph.nodes.length;
        graph.nodes.push({
          point: world(point),
          edges: [],
          fragment: null,
          portalWidth: hi - lo
        });
        connect(graph.fragments[a.fragment].node, portal);
        connect(portal, graph.fragments[c.fragment].node);
      }
  }
  if (graph.originalArea > 0 && !graph.fragments.length) {
    graph.complete = false;
    graph.issues.push("Original material omitted by fixed-point resolution");
  }
  const error = Math.abs(graph.area - graph.originalArea);
  if (error > Math.max(0.01, 1e-6 * graph.originalArea)) {
    graph.complete = false;
    graph.issues.push("Unconserved demand area: " + error + " mm\xB2");
  }
  if (graph.nodes.length * 128 + edges * 64 + graph.fragments.reduce(
    (n, f) => n + 448 + (f.outer.length + f.holes.reduce((m, r) => m + r.length, 0)) * 128,
    0
  ) > DISTRIBUTION_LIMITS.bytes)
    throw Error("capacity-exceeded: demand memory");
  return graph;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/placementRoleMap.ts
import { adaptiveEdgeClearanceLegal, adaptivePairLegal } from "../../src/lighting/metric/adaptiveAudit.js";
function canonicalRing(r, budget) {
  budget?.tick(r.length);
  const points = r.map((p) => ({ ...p }));
  let changed = true;
  while (changed && points.length > 3) {
    changed = false;
    for (let i = 0; i < points.length; i++) {
      budget?.tick(4);
      const a = points[(i + points.length - 1) % points.length], z = points[i], c = points[(i + 1) % points.length];
      if ((z.x - a.x) * (c.y - z.y) - (z.y - a.y) * (c.x - z.x) === 0) {
        points.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  const candidates = [points, [...points].reverse()].map((r2) => {
    let first = 0;
    for (let i = 1; i < r2.length; i++) {
      budget?.tick();
      if (r2[i].x < r2[first].x || r2[i].x === r2[first].x && r2[i].y < r2[first].y)
        first = i;
    }
    return [...r2.slice(first), ...r2.slice(0, first)];
  });
  return candidates.sort(
    (a, z) => JSON.stringify(a).localeCompare(JSON.stringify(z))
  )[0];
}
function placementRoleAt(map, p, component, b) {
  const lookup = map.spatialLookup[component];
  b.tick();
  if (!lookup) return null;
  const x = (p.x - lookup.origin.x) / lookup.h, y = (p.y - lookup.origin.y) / lookup.h, ix = Math.floor(x), iy = Math.floor(y), xs = Math.abs(x - Math.round(x)) < 1e-7 ? [Math.round(x), Math.round(x) - 1] : [ix], ys = Math.abs(y - Math.round(y)) < 1e-7 ? [Math.round(y), Math.round(y) - 1] : [iy], indices = /* @__PURE__ */ new Set();
  for (const a of xs)
    for (const z of ys)
      for (const i of lookup.cells[a + ":" + z] ?? []) {
        b.tick();
        indices.add(i);
      }
  const fs = [...indices].map((i) => map.fragments[i]).sort((a, z) => a.id.localeCompare(z.id));
  for (const f of fs) {
    b.tick(1 + f.outer.length + f.holes.reduce((n, h) => n + h.length, 0));
    if (f.componentId === component && inside3(p, f.outer) && !f.holes.some((h) => inside3(p, h)))
      return f;
  }
  return null;
}
function prepareRoleBodyWitness(d, s, b, admit2 = () => {
}) {
  let contains;
  return (seat2) => {
    b.count("roleBodyWitnesses");
    if (seat2.body && (seat2.body.length !== s.body.length || seat2.body.width !== s.body.width))
      return false;
    if (!Number.isFinite(s.E) || s.E < 0) return false;
    if (!contains) {
      admit2();
      contains = prepareFits(d, s.body, 0, b);
    }
    return contains(seat2) && adaptiveEdgeClearanceLegal(seat2, s.body, d, s.E, b);
  };
}
function buildPlacementRoleMap(domains, s, b, generationPolicy = "standard") {
  const limits = generationLimits(generationPolicy);
  b.tick();
  if (domains.length > 128 || new Set(domains.map((d) => d.id)).size !== domains.length)
    throw Error("capacity-exceeded: invalid role map components");
  if (domains.some((d) => d.id.length > 256))
    throw Error("capacity-exceeded: role component identifier");
  const inputVertices = domains.reduce(
    (n, d) => n + [d.outer, ...d.holes, ...d.obstacles ?? []].reduce(
      (m, r) => m + r.length,
      0
    ),
    0
  );
  if (inputVertices > 12e3)
    throw Error("capacity-exceeded: role map vertices");
  b.tick(inputVertices * 16);
  const preparedNarrowInputs = [];
  const fragments = [], unknownExpressions = [];
  let cells = 0;
  const remaining = {
    fragments: 8192,
    nodes: 8192,
    portals: 16384,
    retainedBytes: 0,
    maximumBytes: limits.roleDemandBytes,
    peakTransient: 0
  };
  for (const d of domains.map((d2) => ({
    ...d2,
    outer: canonicalRing(d2.outer, b),
    holes: d2.holes.map((r) => canonicalRing(r, b)).sort((a, z) => JSON.stringify(a).localeCompare(JSON.stringify(z))),
    obstacles: (d2.obstacles ?? []).map((r) => canonicalRing(r, b)).sort((a, z) => JSON.stringify(a).localeCompare(JSON.stringify(z)))
  })).sort((a, z) => a.id.localeCompare(z.id))) {
    b.tick();
    for (const ring of [d.outer, ...d.holes, ...d.obstacles ?? []]) {
      b.tick(ring.length);
      for (const point of ring) Object.freeze(point);
      Object.freeze(ring);
    }
    Object.freeze(d.holes);
    if (d.obstacles) Object.freeze(d.obstacles);
    Object.freeze(d);
    const witnessVertices = [
      d.outer,
      ...d.holes,
      ...d.obstacles ?? []
    ].reduce((n, r) => n + r.length, 0), witnessBytes = witnessVertices * (2560 + 64 * Math.ceil(Math.log2(Math.max(2, witnessVertices)))) + 8192;
    const legalOriginal = prepareRoleBodyWitness(d, s, b, () => {
      b.tick();
      if (remaining.retainedBytes + remaining.peakTransient + witnessBytes > limits.roleArenaBytes)
        throw Error("capacity-exceeded: role witness index arena");
      b.counters.roleWitnessScratchPeak = Math.max(
        b.counters.roleWitnessScratchPeak ?? 0,
        witnessBytes
      );
    });
    const index = new AdaptiveIndex3(d, b);
    let graph;
    try {
      graph = buildDistributionDemand(d, s.body.width, s.T, b, index, false, {
        pitch: s.h,
        cellCap: 4096 - cells,
        nodeCap: 8192,
        refinementLevels: 0,
        remaining
      });
      cells += graph.cellCount;
      if (!graph.complete && graph.issues.some(
        (issue) => !issue.startsWith("Unassessed boundary fragment ") && issue !== "Portal visibility needs boundary-cell refinement"
      ))
        throw Error("Uncertified material map: " + graph.issues.join("; "));
    } catch (error) {
      const message = String(error);
      if (!/unbounded practical Boolean fallback|Uncertified material map|clipped Boolean input/.test(
        message
      ))
        throw error;
      const xs = d.outer.map((p) => p.x), ys = d.outer.map((p) => p.y);
      unknownExpressions.push({
        componentId: d.id,
        domain: d,
        areaInterval: [
          0,
          (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))
        ],
        reason: String(error)
      });
      continue;
    }
    const uncertainFragments = new Set(graph.uncertainFragments);
    const blockedNodes = new Set(
      graph.fragments.filter((f, i) => f.unassessed || uncertainFragments.has(i)).map((f) => f.node)
    );
    const sources = [];
    const enqueueSource = (source) => {
      b.tick();
      if (sources.length >= 8192)
        throw Error("capacity-exceeded: role sources");
      sources.push(source);
    };
    for (const f of graph.fragments) {
      b.tick();
      if (f.unassessed || f.node < 0 || blockedNodes.has(f.node)) continue;
      const local = {
        x: f.point.x - index.origin.x,
        y: f.point.y - index.origin.y
      }, clearance = 2 * index.nearest(local).distance;
      {
        let witness = false;
        for (const normal of [
          { x: 1, y: 0 },
          { x: 0, y: 1 }
        ]) {
          b.tick(16);
          const span = Math.abs(normal.x) * s.body.length + Math.abs(normal.y) * s.body.width, offset = (span + s.G) / 2, a = {
            x: f.point.x + normal.x * offset,
            y: f.point.y + normal.y * offset,
            angle: 0,
            key: "core:a",
            componentId: d.id
          }, z = {
            x: f.point.x - normal.x * offset,
            y: f.point.y - normal.y * offset,
            angle: 0,
            key: "core:b",
            componentId: d.id
          };
          if (clearance >= Math.max(2 * span + s.G + 2 * s.E, s.T / 2) + Math.max(2 * s.h, 0.1 * s.T) && legalOriginal(a) && legalOriginal(z) && adaptivePairLegal(a, z, s.body, s.G, b)) {
            witness = true;
            b.count("roleBroadWitnessSuccess");
            break;
          }
        }
        if (witness)
          enqueueSource({
            node: f.node,
            distance: 0,
            role: "broad",
            producer: "broad:" + d.id
          });
      }
    }
    const preparedSeeds = [];
    const extracted = extractAdaptivePaths(
      index,
      s.body.width,
      s.T,
      b,
      4096 - (cells - graph.cellCount),
      s.h
    );
    cells += Math.max(0, extracted.cells - graph.cellCount);
    preparedNarrowInputs.push({
      componentId: d.id,
      h: s.h,
      ex: {
        ...extracted,
        raster: {
          ...extracted.raster,
          material: Array.from(extracted.raster.material),
          ridge: Array.from(extracted.raster.ridge)
        }
      }
    });
    for (const path of extracted.paths) {
      if (path.kind !== "ridge" || path.length < Math.max(s.body.length, 2 * s.h))
        continue;
      let certified = true;
      for (let i = 1; i < path.points.length; i++)
        if (!clearSegment2(path.points[i - 1], path.points[i], d, b))
          certified = false;
      if (!certified) continue;
      const producer = "run:" + engineeringDigest({
        component: d.id,
        points: path.points.map((p) => ({
          x: p.x - index.origin.x,
          y: p.y - index.origin.y
        })),
        closed: path.closed
      });
      for (let i = 0; i < path.points.length; i++) {
        b.tick();
        const q = path.points[i], a = path.points[Math.max(0, i - 1)], z = path.points[Math.min(path.points.length - 1, i + 1)], dx = z.x - a.x, dy = z.y - a.y, length = Math.hypot(dx, dy);
        if (!length) continue;
        const nx = -dy / length, ny = dx / length, span = s.body.length * Math.abs(nx) + s.body.width * Math.abs(ny), threshold = Math.max(2 * span + s.G + 2 * s.E, s.T / 2), width = 2 * index.nearest({ x: q.x - index.origin.x, y: q.y - index.origin.y }).distance;
        if (width <= threshold - Math.max(2 * s.h, 0.1 * s.T) && legalOriginal({
          ...q,
          key: "routing-witness",
          componentId: d.id,
          angle: Math.atan2(dy, dx) * 180 / Math.PI
        }))
          preparedSeeds.push({
            componentId: d.id,
            point: q,
            role: !path.closed && (i === 0 || i === path.points.length - 1) ? "narrow/terminal" : "narrow/run",
            producer,
            certified: true
          });
      }
    }
    (() => {
      const points = graph.fragments.flatMap((f, ordinal) => {
        b.tick();
        return f.unassessed || f.node < 0 ? [] : [{ point: f.point, node: f.node, ordinal }];
      });
      if (remaining.retainedBytes + points.length * 512 + 1024 > limits.roleArenaBytes)
        throw Error("capacity-exceeded: role seed index arena");
      const pointIndex = new RoleSeedPointIndex(points, b);
      for (const seed of preparedSeeds) {
        b.tick();
        if (!seed.certified || seed.componentId !== d.id) continue;
        const nearest = pointIndex.nearest(
          seed.point,
          (point) => index.index.materialSegment(
            { x: point.x - index.origin.x, y: point.y - index.origin.y },
            {
              x: seed.point.x - index.origin.x,
              y: seed.point.y - index.origin.y
            }
          )
        );
        if (nearest)
          enqueueSource({
            node: nearest.node,
            distance: 0,
            role: seed.role,
            producer: seed.producer
          });
      }
    })();
    let roles = assignPlacementRoles(graph.nodes, sources, blockedNodes, b);
    const fragmentAdj = graph.fragments.map(() => /* @__PURE__ */ new Set());
    for (const [i, f] of graph.fragments.entries()) {
      if (f.node < 0) continue;
      for (const e of graph.nodes[f.node].edges)
        for (const z of graph.nodes[e.to].edges) {
          b.tick();
          const other = graph.nodes[z.to].fragment;
          if (other !== null && other !== i) fragmentAdj[i].add(other);
        }
    }
    let final = [];
    for (let pass = 0; pass <= graph.fragments.length; pass++) {
      b.tick();
      const initial = graph.fragments.map(
        (f) => f.unassessed || f.node < 0 || blockedNodes.has(f.node) ? { role: "unknown", producer: null } : { role: roles[f.node].role, producer: roles[f.node].producer }
      );
      final = placementTransitionLayer(initial, fragmentAdj, b);
      const newBarriers = graph.fragments.filter(
        (f, i) => f.node >= 0 && final[i].role === "unknown" && !blockedNodes.has(f.node)
      );
      if (!newBarriers.length) break;
      if (pass === graph.fragments.length)
        throw Error("capacity-exceeded: role barrier convergence");
      for (const f of newBarriers) {
        b.tick();
        blockedNodes.add(f.node);
      }
      roles = assignPlacementRoles(graph.nodes, sources, blockedNodes, b);
    }
    const ids = graph.fragments.map(
      (f, i) => engineeringDigest({
        component: d.id,
        outer: canonicalRing(f.localOuter, b),
        holes: f.holes.map(
          (r) => r.map((p) => ({ x: p.x - index.origin.x, y: p.y - index.origin.y }))
        ).map((r) => canonicalRing(r, b)).sort((a, z) => JSON.stringify(a).localeCompare(JSON.stringify(z))),
        role: final[i].role,
        producer: final[i].producer
      })
    );
    for (const [i, f] of graph.fragments.entries())
      fragments.push({
        id: ids[i],
        componentId: d.id,
        role: final[i].role,
        producer: final[i].producer,
        area: f.area,
        cell: f.cell,
        outer: f.outer,
        holes: f.holes,
        adjacent: [...fragmentAdj[i]].map((j) => ids[j]).sort()
      });
  }
  const byId = new Map(fragments.map((f) => [f.id, f])), visited = /* @__PURE__ */ new Set(), broadRegions2 = [];
  for (const f of [...fragments].sort((a, z) => a.id.localeCompare(z.id))) {
    b.tick();
    if (f.role !== "broad" || visited.has(f.id)) continue;
    const queue = [f.id], ids = [];
    visited.add(f.id);
    for (let i = 0; i < queue.length; i++) {
      b.tick();
      const node = byId.get(queue[i]);
      ids.push(node.id);
      for (const other of node.adjacent) {
        b.tick();
        const next = byId.get(other);
        if (next?.role === "broad" && next.componentId === f.componentId && !visited.has(other)) {
          visited.add(other);
          queue.push(other);
        }
      }
    }
    ids.sort();
    broadRegions2.push({
      id: engineeringDigest({ component: f.componentId, fragments: ids }),
      componentId: f.componentId,
      fragmentIds: ids
    });
  }
  const spatialLookup = {};
  for (const d of domains) {
    b.tick();
    spatialLookup[d.id] = {
      origin: {
        x: Math.min(...d.outer.map((p) => p.x)),
        y: Math.min(...d.outer.map((p) => p.y))
      },
      h: s.h,
      cells: {}
    };
  }
  for (const [i, f] of fragments.entries()) {
    b.tick();
    const lookup = spatialLookup[f.componentId], key = Math.round((f.cell.x0 - lookup.origin.x) / lookup.h) + ":" + Math.round((f.cell.y0 - lookup.origin.y) / lookup.h);
    (lookup.cells[key] ??= []).push(i);
  }
  const map = {
    version: 1,
    fragments,
    broadRegions: broadRegions2,
    preparedNarrowInputs,
    spatialLookup,
    unknownExpressions,
    cells,
    retainedBytes: remaining.retainedBytes,
    peakTransient: remaining.peakTransient,
    digest: ""
  };
  for (const input of map.preparedNarrowInputs) {
    input.ex.paths = input.ex.paths.filter(
      (path) => path.kind === "ridge" && path.points.some((point) => {
        const role = placementRoleAt(map, point, input.componentId, b)?.role;
        return role?.startsWith("narrow") || role === "transition/junction";
      })
    );
  }
  for (let i = 0; i < preparedNarrowInputs.length; i++) {
    const input = preparedNarrowInputs[i], d = domains.find((d2) => d2.id === input.componentId);
    const witness = prepareRoleBodyWitness(d, s, b), result = refineNarrowPaths(
      d,
      input,
      s.body.length,
      s.T,
      4096 - (cells - input.ex.cells),
      b,
      witness,
      s.body.width,
      (p) => {
        const role = placementRoleAt(map, p, d.id, b)?.role;
        return !!role && (role.startsWith("narrow") || role === "transition/junction");
      }
    );
    if (result.refined) {
      cells += result.input.ex.cells - input.ex.cells;
      preparedNarrowInputs[i] = { ...input, ...result.input };
    }
  }
  map.cells = cells;
  b.count("roleMapFinalDigests");
  map.digest = engineeringDigest({
    fragments,
    broadRegions: broadRegions2,
    preparedNarrowInputs,
    spatialLookup,
    unknownExpressions
  });
  return map;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/retainedBroadTrace.ts
function retainedBroadRecords(plan, region, b) {
  const records = plan.immutableRecords.filter((m) => {
    b.tick(
      region.domain.outer.length + region.domain.holes.reduce((n, h) => n + h.length, 0) + 1
    );
    return m.componentId === region.componentId && inside4(m, region.domain.outer) && !region.domain.holes.some((h) => inside4(m, h));
  });
  if (!records.length) return null;
  for (const m of records) {
    b.tick(
      (plan.source.placementOrigins?.entries.length ?? 0) + canonicalJSON(m).length + 32
    );
    const origin = plan.source.placementOrigins?.entries.find(
      (o) => o.id === m.id && o.seatKey === m.seatKey
    );
    if (!origin || origin.role !== "broad" || origin.mapDigest !== plan.map.digest || origin.recordDigest !== engineeringDigest2(m) || placementRoleAt(plan.map, m, m.componentId, b)?.role !== "broad" || m.angle !== 0 || canonicalJSON(m.product.body) !== canonicalJSON(plan.settings.body))
      return null;
  }
  return records;
}
function sameBroadPose(record, pose) {
  return record.seatKey === pose.key && record.componentId === pose.componentId && record.x === pose.x && record.y === pose.y && record.angle === pose.angle && canonicalJSON(record.product.body) === canonicalJSON(pose.body);
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/legacyReplacement.ts
import { engineeringDigest as engineeringDigest3 } from "../../src/lighting/digest.js";
function legacyAutomaticCandidates(intent, components) {
  if (intent.metric?.version !== 3 || intent.metric.manualLayout || intent.distribution !== "auto" || intent.connection === "manual")
    return [];
  const selected = components ? new Set(components) : null, referenced = new Set(intent.strands.flatMap((s) => s.moduleIds)), known = new Set((intent.placementOrigins?.entries ?? []).map((o) => o.id));
  return intent.modules.filter(
    (m) => (!selected || selected.has(m.componentId)) && !m.pinned && !referenced.has(m.id) && !known.has(m.id)
  );
}
function narrowAutomaticCandidates(intent, components) {
  if (intent.metric?.version !== 3 || intent.metric.manualLayout || intent.distribution !== "auto" || intent.connection === "manual")
    return [];
  const selected = components ? new Set(components) : null, referenced = new Set(intent.strands.flatMap((s) => s.moduleIds));
  return intent.modules.filter((m) => {
    const origin = intent.placementOrigins?.entries.find(
      (o) => o.id === m.id && o.seatKey === m.seatKey
    );
    return (!selected || selected.has(m.componentId)) && !m.pinned && !referenced.has(m.id) && !!origin && (origin.role === "narrow" || origin.role === "transition") && origin.recordDigest === engineeringDigest3(m);
  });
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/broadTriRemesh.ts
import { engineeringDigest as engineeringDigest4 } from "../../src/lighting/digest.js";
import ClipperLib3 from "clipper-lib";
import { inside as pointInRing } from "../../src/lighting/geometry.js";
import { DomainIndex } from "../../src/lighting/spatialIndex.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/broadMeshTopology.ts
var TRI_LIMITS = {
  vertices: 4096,
  faces: 8192,
  bytes: 8 * 1024 * 1024
};
function admitTri(vertices, faces, externalBytes = 0) {
  const bytes = externalBytes + 65536 + vertices * 512 + faces * 768;
  if (vertices > TRI_LIMITS.vertices + 3 || faces > TRI_LIMITS.faces || bytes > TRI_LIMITS.bytes)
    throw Error("capacity-exceeded: triangulation arena");
  return bytes;
}
function triangleEdges(faces, b) {
  const map = /* @__PURE__ */ new Map();
  for (const f of faces)
    for (let j = 0; j < 3; j++) {
      b.tick();
      const x = f[j], y = f[(j + 1) % 3], a = Math.min(x, y), z = Math.max(x, y), k = a + ":" + z, old = map.get(k);
      if (old) {
        if (++old.count > 2) throw Error("nonmanifold triangulation edge");
      } else map.set(k, { a, b: z, count: 1 });
    }
  return [...map.values()].map((x) => [x.a, x.b]).sort((a, z) => a[0] - z[0] || a[1] - z[1]);
}
function triangulate(input, b, externalBytes = 0) {
  b.tick(input.length);
  admitTri(input.length + 3, 2 * input.length + 1, externalBytes);
  const seen = /* @__PURE__ */ new Map();
  for (const p of input) {
    check(p);
    seen.set(p.x + ":" + p.y, { ...p });
  }
  const points = [...seen.values()].sort((a, z) => a.x - z.x || a.y - z.y), n = points.length;
  b.count("triangulationBuilds");
  if (n < 3 || points.every((p) => orient(points[0], points[n - 1], p, b) === 0))
    return {
      points,
      triangles: [],
      edges: points.slice(1).map((_, i) => [i, i + 1]),
      degenerate: true,
      peakBytes: admitTri(n, 0, externalBytes)
    };
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cx = Math.round((x0 + x1) / 2), cy = Math.round((y0 + y1) / 2), d = Math.max(x1 - x0, y1 - y0) + 1, all = [
    ...points,
    { x: cx - 32 * d, y: cy - 32 * d },
    { x: cx + 32 * d, y: cy - 32 * d },
    { x: cx, y: cy + 32 * d }
  ];
  all.slice(n).forEach(check);
  let faces = [[n, n + 1, n + 2]], peakBytes = admitTri(n + 3, 1, externalBytes);
  for (let i = 0; i < n; i++) {
    const bad = /* @__PURE__ */ new Set(), boundary = /* @__PURE__ */ new Map();
    for (let j = 0; j < faces.length; j++) {
      const f = faces[j];
      if (incircle(all[f[0]], all[f[1]], all[f[2]], all[i], b) > 0) {
        bad.add(j);
        for (let k = 0; k < 3; k++) {
          const a = f[k], z = f[(k + 1) % 3], key = Math.min(a, z) + ":" + Math.max(a, z);
          if (boundary.has(key)) boundary.delete(key);
          else boundary.set(key, [a, z]);
        }
      }
    }
    if (!bad.size) throw Error("triangulation insertion cavity missing");
    peakBytes = Math.max(
      peakBytes,
      admitTri(n + 3, faces.length + boundary.size, externalBytes)
    );
    const next = faces.filter((_, j) => !bad.has(j));
    b.tick(faces.length);
    for (const [a, z] of boundary.values()) {
      const direction = orient(all[a], all[z], all[i], b);
      if (direction < 0) throw Error("invalid triangulation cavity");
      if (direction > 0) next.push([a, z, i]);
    }
    faces = next;
  }
  const triangles = faces.filter((f) => f.every((i) => i < n));
  b.tick(faces.length);
  for (const f of triangles)
    if (orient(points[f[0]], points[f[1]], points[f[2]], b) <= 0)
      throw Error("nonpositive triangulation face");
  const used = new Set(triangles.flat());
  if (used.size !== n) throw Error("triangulation omitted site");
  const edges = triangleEdges(triangles, b);
  return { points, triangles, edges, degenerate: false, peakBytes };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/broadTriRemesh.ts
function broadRegions(map, b) {
  const byId = new Map(map.fragments.map((f) => [f.id, f])), out = [];
  let retained = 0;
  for (const region of map.broadRegions) {
    const fs = region.fragmentIds.map((id) => {
      b.tick();
      const f = byId.get(id);
      if (!f || f.role !== "broad" || f.componentId !== region.componentId)
        throw Error("invalid broad region authority");
      return f;
    }), vertices = fs.reduce(
      (n, f) => n + f.outer.length + f.holes.reduce((m, h) => m + h.length, 0),
      0
    );
    if (retained + vertices * 768 + 65536 > 8 * 1024 * 1024)
      throw Error("capacity-exceeded: broad union");
    b.tick(vertices * 8);
    const paths2 = [];
    for (const f of fs)
      for (const [i, ring2] of [f.outer, ...f.holes].entries()) {
        const p = ring2.map((v) => {
          const q = meshPoint(v.x, v.y);
          return { X: q.x, Y: q.y };
        });
        if (ClipperLib3.Clipper.Orientation(p) !== (i === 0)) p.reverse();
        paths2.push(p);
      }
    const clip2 = new ClipperLib3.Clipper();
    clip2.StrictlySimple = true;
    clip2.AddPaths(paths2, ClipperLib3.PolyType.ptSubject, true);
    const tree = new ClipperLib3.PolyTree();
    if (!clip2.Execute(
      ClipperLib3.ClipType.ctUnion,
      tree,
      ClipperLib3.PolyFillType.pftNonZero,
      ClipperLib3.PolyFillType.pftNonZero
    ))
      throw Error("broad region union failed");
    const polygons = ClipperLib3.JS.PolyTreeToExPolygons(tree);
    const ring = (p) => p.map((v) => ({ x: v.X / MESH_SCALE, y: v.Y / MESH_SCALE }));
    polygons.sort(
      (a, z) => Math.min(...a.outer.map((p) => p.X)) - Math.min(...z.outer.map((p) => p.X)) || Math.min(...a.outer.map((p) => p.Y)) - Math.min(...z.outer.map((p) => p.Y))
    );
    for (const [i, p] of polygons.entries()) {
      const bytes = (p.outer.length + p.holes.reduce((n, h) => n + h.length, 0)) * 256 + 1024;
      if (retained + bytes + vertices * 768 + 65536 > 8 * 1024 * 1024)
        throw Error("capacity-exceeded: retained broad region geometry");
      retained += bytes;
      out.push({
        id: region.id + ":" + i,
        componentId: region.componentId,
        domain: {
          id: region.componentId,
          outer: ring(p.outer),
          holes: p.holes.map(ring),
          obstacles: []
        }
      });
    }
  }
  return out;
}
var distance2 = (a, z) => Math.hypot(a.x - z.x, a.y - z.y);
function edgeEnergy(points, edges, target) {
  return edges.reduce(
    (n, [i, j]) => n + (distance2(points[i], points[j]) / target - 1) ** 2,
    0
  );
}
function relaxTriSites(input, edges, target, b, inside6, segment) {
  const points = input.map((p) => ({ ...p })), neighbors = points.map(() => []);
  for (const [i, j] of edges) {
    b.tick();
    neighbors[i].push(j);
    neighbors[j].push(i);
  }
  let moved = 0, maxMove = 0;
  for (let i = 0; i < points.length; i++) {
    const ns = neighbors[i];
    if (!ns.length) continue;
    let gx = 0, gy = 0;
    for (const j of ns) {
      b.tick();
      const a2 = points[i], z = points[j], l = distance2(a2, z);
      if (l) {
        gx += (l - target) * (a2.x - z.x) / l;
        gy += (l - target) * (a2.y - z.y) / l;
      }
    }
    const norm = Math.hypot(gx, gy), step = Math.min(0.35 / ns.length, norm ? target * 0.15 / norm : 0), a = points[i], before = ns.reduce(
      (n, j) => n + (distance2(a, points[j]) / target - 1) ** 2,
      0
    );
    for (let k = 0; k < 6 && norm; k++) {
      b.tick(ns.length + points.length);
      const p = {
        x: Math.round(a.x - gx * step / 2 ** k),
        y: Math.round(a.y - gy * step / 2 ** k)
      };
      if (p.x === a.x && p.y === a.y) break;
      if (points.some((z, j) => j !== i && z.x === p.x && z.y === p.y) || !inside6(p) || !segment(a, p) || ns.some((j) => !segment(p, points[j])))
        continue;
      const after = ns.reduce(
        (n, j) => n + (distance2(p, points[j]) / target - 1) ** 2,
        0
      );
      if (after + 1e-12 < before) {
        points[i] = p;
        moved++;
        maxMove = Math.max(maxMove, distance2(a, p));
        break;
      }
    }
  }
  return { points, moved, maxMove };
}
function distributeBroad(region, T, b, retainedBytes = 0, initialWorld, siteAllowed, sitePairAllowed, boundaryGuides) {
  if (!Number.isFinite(T) || T <= 0) throw Error("invalid triangular target");
  const started = performance.now(), ops = b.operations, d = region.domain, vertices = d.outer.length + d.holes.reduce((n, h) => n + h.length, 0), external = retainedBytes + vertices * 4096 + 65536;
  admitTri(3, 1, external);
  const index = new DomainIndex(d, b, true, false, false), x0 = Math.min(...d.outer.map((p) => p.x)), x1 = Math.max(...d.outer.map((p) => p.x)), y0 = Math.min(...d.outer.map((p) => p.y)), y1 = Math.max(...d.outer.map((p) => p.y)), origin = meshPoint(x0, y0), target = T * MESH_SCALE;
  const world = (p) => ({
    x: (p.x + origin.x) / MESH_SCALE,
    y: (p.y + origin.y) / MESH_SCALE
  }), local = (p) => {
    const q = meshPoint(p.x, p.y);
    return { x: q.x - origin.x, y: q.y - origin.y };
  }, inside6 = (p) => index.materialSegment(world(p), world(p)) && (!siteAllowed || siteAllowed(world(p))), segment = (a, z) => index.materialSegment(world(a), world(z));
  const faceMaterial = (sites, face) => {
    const triangle = face.map((i) => world(sites[i]));
    return [...d.holes, ...d.obstacles ?? []].every((h) => {
      b.tick(6);
      return !pointInRing(h[0], triangle);
    });
  };
  let points = [];
  let seedPhase = [0.5, 0.5], seedBuilds = 0, seedSupplements = 0, seedFallbackPitch = null, seedProbePeak = external;
  if (initialWorld) {
    for (const q of initialWorld) {
      b.tick();
      const p = local(q);
      if (!inside6(p)) throw Error("initial triangular site outside region");
      points.push(p);
      admitTri(points.length + 3, 2 * points.length + 1, external);
    }
  } else {
    const dy = T * Math.sqrt(3) / 2, phaseSamples = [];
    let trials = 0, bestFaces = -1, bestEdges = -1;
    for (const phase of [
      ...siteAllowed ? [
        [0, 0],
        [0, 0.5],
        [0.5, 0]
      ] : [],
      [0.5, 0.5],
      [0.25, 0.25],
      [0.75, 0.25],
      [0.25, 0.75],
      [0.75, 0.75]
    ]) {
      const candidate = [];
      for (let row = 0, y = y0 + dy * phase[1]; y <= y1; row++, y += dy)
        for (let x = x0 + T * (phase[0] + row % 2 / 2); x <= x1; x += T) {
          if (++trials > 8192)
            throw Error("capacity-exceeded: triangular seed trials");
          b.tick();
          const inset = 2 / MESH_SCALE, p = local({
            x: Math.max(x0 + inset, Math.min(x1 - inset, x)),
            y: Math.max(y0 + inset, Math.min(y1 - inset, y))
          });
          if (inside6(p)) {
            admitTri(
              candidate.length + 4,
              2 * candidate.length + 3,
              external + points.length * 64
            );
            candidate.push(p);
          }
        }
      if (!candidate.length) {
        const p = local({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
        if (inside6(p)) candidate.push(p);
      }
      phaseSamples.push(...candidate);
      if (phaseSamples.length > 8192)
        throw Error("capacity-exceeded: phase seed inventory");
      const tri = triangulate(
        candidate,
        b,
        external + points.length * 64 + phaseSamples.length * 64
      );
      seedBuilds++;
      seedProbePeak = Math.max(seedProbePeak, tri.peakBytes);
      const edges = tri.edges.filter(
        ([i, j]) => segment(tri.points[i], tri.points[j])
      ), keys = new Set(edges.map(([i, j]) => i + ":" + j)), faces = tri.triangles.filter(
        (f) => f.every(
          (i, k) => keys.has(
            Math.min(i, f[(k + 1) % 3]) + ":" + Math.max(i, f[(k + 1) % 3])
          )
        ) && faceMaterial(tri.points, f)
      ).length;
      if (faces > bestFaces || faces === bestFaces && (edges.length > bestEdges || edges.length === bestEdges && candidate.length > points.length)) {
        points = candidate;
        seedPhase = phase;
        bestFaces = faces;
        bestEdges = edges.length;
      }
      if (!siteAllowed && phase[0] === 0.5 && phase[1] === 0.5 && faces > 0)
        break;
    }
    if (siteAllowed && bestFaces === 0 && region.seedCenters?.length) {
      if (region.seedCenters.length > 512)
        throw Error("capacity-exceeded: broad seed supports");
      seedSearch: for (const scale of [1, 0.85, 0.7])
        for (const centre of region.seedCenters)
          for (let turn = 0; turn < 6; turn++) {
            if ((trials += 3) > 8192)
              throw Error("capacity-exceeded: triangular seed trials");
            b.tick(24);
            const radius = T * scale / Math.sqrt(3), candidate = Array.from(
              { length: 3 },
              (_, i) => local({
                x: centre.x + radius * Math.cos(turn * Math.PI / 6 + i * 2 * Math.PI / 3),
                y: centre.y + radius * Math.sin(turn * Math.PI / 6 + i * 2 * Math.PI / 3)
              })
            );
            if (candidate.some((p) => !inside6(p)) || !candidate.every(
              (p, i) => segment(p, candidate[(i + 1) % 3]) && (!sitePairAllowed || sitePairAllowed(world(p), world(candidate[(i + 1) % 3])))
            ) || !faceMaterial(candidate, [0, 1, 2]))
              continue;
            points = candidate;
            seedPhase = [];
            seedFallbackPitch = T * scale;
            break seedSearch;
          }
    }
    if (siteAllowed)
      for (const p of phaseSamples) {
        b.tick(points.length + 1);
        if (points.some((q) => distance2(p, q) < 0.85 * target && segment(p, q)))
          continue;
        admitTri(
          points.length + 4,
          2 * points.length + 3,
          external + phaseSamples.length * 64
        );
        points.push(p);
        seedSupplements++;
      }
  }
  let guideTrials = 0;
  const baselineSeed = points.map((p) => ({ ...p }));
  const finalists = [];
  let heldBytes = baselineSeed.length * 128;
  admitTri(points.length + 3, points.length * 2 + 1, external + heldBytes);
  const guideQuality = (sites) => {
    const tri = triangulate(
      sites,
      b,
      external + heldBytes + sites.length * 128
    );
    seedBuilds++;
    seedProbePeak = Math.max(seedProbePeak, tri.peakBytes);
    const edges = tri.edges.filter(
      ([i, j]) => segment(tri.points[i], tri.points[j])
    );
    const keys = new Set(edges.map(([i, j]) => i + ":" + j));
    const faces = tri.triangles.filter(
      (f) => f.every(
        (i, k) => keys.has(
          Math.min(i, f[(k + 1) % 3]) + ":" + Math.max(i, f[(k + 1) % 3])
        )
      ) && faceMaterial(tri.points, f)
    ).length;
    const gaps = boundaryGuides.points.map((g) => {
      let nearest = Infinity;
      for (const p of sites) {
        b.tick();
        const q = world(p);
        if (boundaryGuides.visible(g, q))
          nearest = Math.min(nearest, Math.hypot(g.x - q.x, g.y - q.y));
      }
      return nearest;
    });
    return {
      faces,
      edges: edges.length,
      energy: edgeEnergy(tri.points, edges, target),
      gaps,
      worstGap: Math.max(...gaps)
    };
  };
  if (!initialWorld && boundaryGuides?.points.length && points.length >= 3) {
    if (boundaryGuides.points.length > 512)
      throw Error("capacity-exceeded: boundary guides");
    const baseline2 = guideQuality(points);
    const centre = points.reduce(
      (c, p) => ({
        x: c.x + p.x / points.length,
        y: c.y + p.y / points.length
      }),
      { x: 0, y: 0 }
    );
    const baselineSites = points;
    candidateSearch: for (const turn of [
      0,
      Math.PI / 12,
      -Math.PI / 12,
      Math.PI / 6,
      -Math.PI / 6,
      Math.PI / 2
    ]) {
      for (const dx of [-0.25, -0.125, 0, 0.125, 0.25])
        for (const dy of [-0.25, -0.125, 0, 0.125, 0.25]) {
          if (!turn && !dx && !dy) continue;
          if (guideTrials + points.length > 8192) break candidateSearch;
          guideTrials += points.length;
          b.tick(points.length);
          const candidate = baselineSites.map((p) => ({
            x: Math.round(
              centre.x + (p.x - centre.x) * Math.cos(turn) - (p.y - centre.y) * Math.sin(turn) + dx * target
            ),
            y: Math.round(
              centre.y + (p.x - centre.x) * Math.sin(turn) + (p.y - centre.y) * Math.cos(turn) + dy * target
            )
          }));
          if (candidate.some((p) => !inside6(p))) continue;
          let legal = true;
          for (let i = 0; i < candidate.length && legal; i++)
            for (let j = i + 1; j < candidate.length; j++) {
              b.tick();
              if (sitePairAllowed && !sitePairAllowed(world(candidate[i]), world(candidate[j]))) {
                legal = false;
                break;
              }
            }
          if (!legal) continue;
          const quality2 = guideQuality(candidate);
          if (quality2.faces < baseline2.faces || quality2.edges < baseline2.edges || quality2.energy > baseline2.energy + 1e-8 || quality2.worstGap >= baseline2.worstGap - 1 / MESH_SCALE || quality2.gaps.some((g, i) => g > baseline2.gaps[i] + 1 / MESH_SCALE))
            continue;
          if (finalists.length < 4) {
            heldBytes += candidate.length * 128;
            admitTri(
              candidate.length + 3,
              candidate.length * 2 + 1,
              external + heldBytes
            );
            finalists.push(candidate);
          }
          points = candidate;
        }
    }
  }
  const remesh = (seed) => {
    let points2 = seed.map((p) => ({ ...p }));
    const initialCount = points2.length;
    let splits = 0, merges = 0, moved = 0, passes = 0, barrierEdges = 0, peakBytes = seedProbePeak, beforeEnergy = 0, builds = seedBuilds;
    const build = (sites) => {
      builds++;
      const tri = triangulate(sites, b, external + heldBytes);
      peakBytes = Math.max(peakBytes, tri.peakBytes);
      const edges = tri.edges.filter(([i, j]) => {
        const valid = segment(tri.points[i], tri.points[j]);
        if (!valid) barrierEdges++;
        return valid;
      });
      return { ...tri, edges };
    };
    for (let pass = 0; pass < 8; pass++) {
      passes++;
      let tri = build(points2);
      points2 = tri.points;
      if (pass === 0) beforeEnergy = edgeEnergy(points2, tri.edges, target);
      const removed = /* @__PURE__ */ new Set(), changed = /* @__PURE__ */ new Set();
      let edits = 0;
      for (const [i, j] of [...tri.edges].sort(
        (a, z) => distance2(points2[a[0]], points2[a[1]]) - distance2(points2[z[0]], points2[z[1]])
      )) {
        b.tick();
        if (changed.has(i) || changed.has(j) || distance2(points2[i], points2[j]) >= 0.65 * target)
          continue;
        const p = {
          x: Math.round((points2[i].x + points2[j].x) / 2),
          y: Math.round((points2[i].y + points2[j].y) / 2)
        };
        if (!inside6(p) || !segment(points2[i], p) || !segment(points2[j], p))
          continue;
        points2[i] = p;
        removed.add(j);
        changed.add(i);
        changed.add(j);
        merges++;
        edits++;
      }
      if (removed.size) {
        points2 = points2.filter((_, i) => !removed.has(i));
        tri = build(points2);
        points2 = tri.points;
      }
      const additions = [];
      for (const [i, j] of [...tri.edges].sort(
        (a, z) => distance2(points2[z[0]], points2[z[1]]) - distance2(points2[a[0]], points2[a[1]])
      )) {
        b.tick();
        if (distance2(points2[i], points2[j]) <= 4 * target / 3) continue;
        const p = {
          x: Math.round((points2[i].x + points2[j].x) / 2),
          y: Math.round((points2[i].y + points2[j].y) / 2)
        };
        b.tick(points2.length + additions.length);
        if (!inside6(p) || points2.some((q) => distance2(p, q) < 0.7 * target) || additions.some((q) => distance2(p, q) < 0.7 * target))
          continue;
        admitTri(
          points2.length + additions.length + 4,
          2 * (points2.length + additions.length + 1) + 1,
          external + heldBytes
        );
        additions.push(p);
        splits++;
        edits++;
        if (additions.length >= 32) break;
      }
      if (additions.length) {
        tri = build([...points2, ...additions]);
        points2 = tri.points;
      }
      const relaxed = relaxTriSites(
        points2,
        tri.edges,
        target,
        b,
        inside6,
        segment
      );
      points2 = relaxed.points;
      moved += relaxed.moved;
      if (!edits && relaxed.maxMove < target * 1e-5) break;
    }
    const final = build(points2), edgeSet = new Set(final.edges.map((e) => e[0] + ":" + e[1])), triangles = final.triangles.filter(
      (f) => f.every(
        (v, i) => edgeSet.has(
          Math.min(v, f[(i + 1) % 3]) + ":" + Math.max(v, f[(i + 1) % 3])
        )
      ) && faceMaterial(final.points, f)
    ), lengths = final.edges.map(([i, j]) => distance2(final.points[i], final.points[j]) / target).sort((a, z) => a - z), quantile = (q) => lengths.length ? lengths[Math.floor((lengths.length - 1) * q)] : null;
    return {
      regionId: region.id,
      componentId: region.componentId,
      points: final.points.map(world),
      triangles,
      edges: final.edges,
      boundary: { outer: d.outer, holes: d.holes },
      receipt: {
        method: "triangular-edge-relaxation-v1",
        seedPhase,
        seedBuilds,
        seedSupplements,
        seedFallbackPitch,
        initialCount,
        finalCount: final.points.length,
        splits,
        merges,
        moved,
        passes,
        triangleBuilds: builds,
        barrierEdges,
        barrierFaces: final.triangles.length - triangles.length,
        degenerate: final.degenerate,
        beforeEnergy,
        afterEnergy: edgeEnergy(final.points, final.edges, target),
        edgeRatio: {
          p10: quantile(0.1),
          p50: quantile(0.5),
          p90: quantile(0.9)
        },
        operations: b.operations - ops,
        ms: performance.now() - started,
        peakBytes
      }
    };
  };
  const baseline = remesh(baselineSeed);
  heldBytes += 2 * (baseline.points.length * 512 + baseline.triangles.length * 768);
  let peak = baseline.receipt.peakBytes;
  const quality = (mesh) => {
    const neighbours = mesh.points.map(() => []);
    for (const [a, z] of mesh.edges) {
      b.tick();
      neighbours[a].push(z);
      neighbours[z].push(a);
    }
    const labels = mesh.points.map(() => -1);
    let connectedPieces = 0;
    for (let i = 0; i < labels.length; i++)
      if (labels[i] < 0) {
        const queue = [i];
        labels[i] = connectedPieces;
        for (let n = 0; n < queue.length; n++)
          for (const z of neighbours[queue[n]]) {
            b.tick();
            if (labels[z] < 0) {
              labels[z] = connectedPieces;
              queue.push(z);
            }
          }
        connectedPieces++;
      }
    const interfaces = (boundaryGuides?.points ?? []).map((g) => {
      let centreGap = Infinity, bodyGap = Infinity;
      for (const p of mesh.points) {
        b.tick();
        if (!boundaryGuides.visible(g, p)) continue;
        centreGap = Math.min(centreGap, Math.hypot(g.x - p.x, g.y - p.y));
        if (boundaryGuides.bodyGap)
          bodyGap = Math.min(bodyGap, boundaryGuides.bodyGap(g, p));
      }
      return {
        key: g.key,
        centreGap,
        bodyGap: boundaryGuides.bodyGap ? bodyGap : null
      };
    });
    return {
      interfaces,
      connectedPieces,
      labels,
      energy: mesh.receipt.afterEnergy
    };
  };
  const baseQuality = quality(baseline);
  let selected = baseline, selectedQuality = baseQuality;
  const candidates = boundaryGuides?.points.length && !initialWorld ? [...finalists, points] : [];
  for (const seed of candidates) {
    const candidate = remesh(seed), candidateQuality = quality(candidate);
    peak = Math.max(peak, candidate.receipt.peakBytes);
    const occupied = baseline.points.every(
      (p) => candidate.points.some((q) => {
        b.tick();
        return Math.hypot(p.x - q.x, p.y - q.y) <= T && segment(local(p), local(q));
      })
    );
    const legal = candidate.points.every((p, i) => {
      b.tick();
      return (!siteAllowed || siteAllowed(p)) && candidate.points.slice(i + 1).every((q) => {
        b.tick();
        return !sitePairAllowed || sitePairAllowed(p, q);
      });
    });
    const improved2 = candidate !== baseline && legal && occupied && candidateQuality.connectedPieces <= baseQuality.connectedPieces && candidateQuality.energy <= baseQuality.energy + 1e-8 && candidateQuality.interfaces.every((g, i) => {
      const old = baseQuality.interfaces[i];
      return g.centreGap <= old.centreGap + 1 / MESH_SCALE && (g.bodyGap === null || old.bodyGap === null || g.bodyGap <= old.bodyGap + 1 / MESH_SCALE);
    });
    if (improved2 && Math.max(...candidateQuality.interfaces.map((g) => g.centreGap)) < Math.max(...selectedQuality.interfaces.map((g) => g.centreGap)) - 1 / MESH_SCALE) {
      selected = candidate;
      selectedQuality = candidateQuality;
    }
  }
  const improved = selected !== baseline;
  const transition = boundaryGuides?.points.length ? {
    stage: "final",
    baselineGap: baseQuality.interfaces.every(
      (g) => Number.isFinite(g.centreGap)
    ) ? Math.max(...baseQuality.interfaces.map((g) => g.centreGap)) : null,
    selectedGap: selectedQuality.interfaces.every(
      (g) => Number.isFinite(g.centreGap)
    ) ? Math.max(...selectedQuality.interfaces.map((g) => g.centreGap)) : null,
    candidates: guideTrials / Math.max(1, points.length),
    fallback: !improved,
    baseline: {
      ...baseQuality,
      interfaces: baseQuality.interfaces.map((g) => ({
        ...g,
        centreGap: Number.isFinite(g.centreGap) ? g.centreGap : null,
        bodyGap: g.bodyGap !== null && Number.isFinite(g.bodyGap) ? g.bodyGap : null
      }))
    },
    selected: {
      ...selectedQuality,
      interfaces: selectedQuality.interfaces.map((g) => ({
        ...g,
        centreGap: Number.isFinite(g.centreGap) ? g.centreGap : null,
        bodyGap: g.bodyGap !== null && Number.isFinite(g.bodyGap) ? g.bodyGap : null
      }))
    },
    identity: engineeringDigest4({
      regionId: region.id,
      points: selected.points,
      edges: selected.edges,
      triangles: selected.triangles,
      guides: boundaryGuides.points
    })
  } : null;
  return {
    ...selected,
    receipt: {
      ...selected.receipt,
      transition,
      operations: b.operations - ops,
      ms: performance.now() - started,
      peakBytes: peak
    }
  };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/placementRequestBudget.ts
import { generationLimits as generationLimits2 } from "../../src/lighting/generationPolicy.js";
import { PracticalBudget } from "../../src/lighting/metric/practicalBudget.js";
import { BudgetExhausted } from "../../src/lighting/budget.js";
var PlacementRequestBudget = class extends PracticalBudget {
  requestStopped = false;
  auditing = false;
  auditUsed = 0;
  get auditOperationsUsed() {
    return this.auditUsed;
  }
  constructor(remainingMs = 8e3, priorOperations = 0, absoluteDeadline, priorAuditOperations = 0, generationPolicy = "standard") {
    super(remainingMs, 24e6);
    this.operations = priorOperations;
    this.auditUsed = priorAuditOperations;
    this.auditing = priorAuditOperations > 0;
    if (!Number.isSafeInteger(priorAuditOperations) || priorAuditOperations < 0 || priorAuditOperations > 4e6)
      throw Error("Invalid audit debt");
    this.limits.deadlineMs = absoluteDeadline ?? Date.now() + Math.min(
      generationLimits2(generationPolicy).adaptiveSolverMs,
      remainingMs
    );
    this.limits.constructionDeadlineMs = this.limits.deadlineMs - 2e3;
    if (!Number.isSafeInteger(priorOperations) || priorOperations < 0 || priorOperations > 24e6)
      throw Error("Invalid placement work debt");
  }
  cancel() {
    this.requestStopped = true;
  }
  tick(amount = 1) {
    if (!Number.isSafeInteger(amount) || amount < 0)
      throw Error("Invalid charged work");
    this.operations += amount;
    if (this.auditing) this.auditUsed += amount;
    this.workByStage[this.stage] = (this.workByStage[this.stage] ?? 0) + amount;
    if (this.requestStopped) throw new BudgetExhausted("cancelled");
    if (this.operations > (this.auditing ? 24e6 : 2e7) || this.auditing && this.auditUsed > 4e6)
      throw new BudgetExhausted("work-cap");
    if (Date.now() > (this.auditing ? this.limits.deadlineMs : this.limits.constructionDeadlineMs))
      throw new BudgetExhausted("deadline");
  }
  beginAudit() {
    if (!this.auditing) {
      this.auditing = true;
      this.tick();
    }
  }
  get phase() {
    return this.auditing ? "audit" : "construction";
  }
};

// ../reference/mapped-source/apps/editor/src/lighting/metric/broadObservationOwner.ts
function broadObservationOwner(point, component, poses, runs, T, relevance, clear, tick) {
  for (const run of runs) {
    tick();
    if (run.kind !== "ridge" || run.component !== component || !run.routeCertified || !run.points?.length)
      continue;
    let projection2 = null, best = Infinity;
    for (let i = 0; i < Math.max(1, run.points.length - 1); i++) {
      tick(8);
      const a = run.points[i], z = run.points[Math.min(i + 1, run.points.length - 1)], dx = z.x - a.x, dy = z.y - a.y, den = dx * dx + dy * dy, t = den ? Math.max(
        0,
        Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / den)
      ) : 0, q = { x: a.x + t * dx, y: a.y + t * dy }, d = Math.hypot(point.x - q.x, point.y - q.y);
      if (d < best) {
        best = d;
        projection2 = q;
      }
    }
    if (!projection2 || best > relevance || !clear(point, projection2)) continue;
    for (const pose of poses) {
      tick(1 + (run.owners?.length ?? 0));
      if (pose.componentId !== component || !run.owners?.some((o) => o.key === pose.key) || Math.hypot(pose.x - point.x, pose.y - point.y) > T / 2)
        continue;
      if (clear(pose, point)) return pose;
    }
  }
  return null;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/softPitchConstructor.ts
import {
  createPlacementDiagnostics,
  diagnosticOpportunity,
  diagnosticRun
} from "../../src/lighting/metric/placementDiagnostics.js";
import { OwnedMemory, OwnedMemoryScope } from "../../src/lighting/metric/softPitchMemory.js";
import { AdaptiveIndex as AdaptiveIndex4 } from "../../src/lighting/metric/adaptiveIndex.js";
import {
  adaptiveBodyLegal,
  compileOriginalBodyLegal,
  adaptivePairLegal as adaptivePairLegal2,
  auditAdaptiveBodies
} from "../../src/lighting/metric/adaptiveAudit.js";
import { clearSegment as clearSegment3 } from "../../src/lighting/geometry.js";
import { PracticalBudget as PracticalBudget2 } from "../../src/lighting/metric/practicalBudget.js";
import { engineeringDigest as engineeringDigest5 } from "../../src/lighting/digest.js";
var hash = (x) => engineeringDigest5(JSON.parse(JSON.stringify(x)));
var dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function frame(points) {
  const c = { x: 0, y: 0 };
  for (const p of points) {
    c.x += p.x / points.length;
    c.y += p.y / points.length;
  }
  let xx = 0, yy = 0, xy = 0;
  for (const p of points) {
    xx += (p.x - c.x) ** 2;
    yy += (p.y - c.y) ** 2;
    xy += (p.x - c.x) * (p.y - c.y);
  }
  const delta = Math.hypot(xx - yy, 2 * xy), iso = delta / Math.max((xx + yy + delta) / 2, 1e-9) <= 0.05;
  const a = iso ? 0 : Math.atan2(2 * xy, xx - yy) / 2;
  let u = { x: Math.cos(a), y: Math.sin(a) };
  if (u.x < -1e-9 || Math.abs(u.x) < 1e-9 && u.y < 0)
    u = { x: -u.x, y: -u.y };
  return { c, u, iso };
}
function construct(f, retained = []) {
  const start = performance.now(), remaining = 8e3 - (f.geometryBuildMs ?? 0);
  if (!Number.isFinite(remaining) || remaining <= 0)
    throw Error("startup-inclusive deadline exhausted");
  const b = f.sharedResources?.budget ?? new PracticalBudget2(remaining, 24e6);
  const setPhase = (cap) => {
    if (!f.sharedResources) b.setPhase(cap);
  };
  setPhase(6e6);
  const memory = f.sharedResources ? new OwnedMemoryScope(f.sharedResources.memory, "narrow:") : new OwnedMemory((n) => b.tick(n));
  const vertices = f.domains.reduce(
    (n, d) => n + [d.outer, ...d.holes, ...d.obstacles ?? []].reduce(
      (m, r) => m + r.length,
      0
    ),
    0
  );
  const domainCount = f.domains.length;
  if (f.testMemoryLimit !== void 0) {
    if (f.testMemoryLimit > memory.limit || f.testMemoryLimit < 0)
      throw Error("invalid lower test limit");
    memory.limit = f.testMemoryLimit;
  }
  try {
    memory.reserve(
      "original scaffold/domain clone/object overhead",
      vertices * 512 + domainCount * 4096
    );
    memory.reserve(
      "imported index conservative trees/build temporaries",
      vertices * (2048 + 64 * Math.ceil(Math.log2(Math.max(2, vertices)))) + domainCount * 8192
    );
    if (!f.preparedInputs) {
      memory.reserve(
        "index caches bounded simultaneous",
        domainCount * 4096 * 320
      );
      memory.reserve("grid/skeleton/connector BFS working arena", 4096 * 1024);
    }
    memory.reserve("inventory/candidate/trial retained arena", 4096 * 4096);
    if (f.preparedInputs) {
      memory.reserve(
        "pure original body/E memo bounded 2048",
        2048 * 512 + 1024
      );
      memory.reserve(
        "frozen original clip representation",
        vertices * 128 + domainCount * 1024
      );
    }
    memory.reserve(
      "poses/ownership/queues/local adjustment/loop working arena",
      8192 * 1024
    );
    memory.reserve("audit dedicated allowance no borrowing", 4 * 1024 * 1024);
    memory.reserve(
      "bounded placement diagnostics plus serializer copy",
      4 * 1024 * 1024
    );
    memory.reserve(
      "generic curve and isolated span trial metadata",
      512 * 1024
    );
    if (f.testCancel)
      throw Error("test cancellation before constructor allocation");
  } catch (e) {
    memory.rollback();
    Object.assign(e, { ownedMemory: memory.snapshot() });
    throw e;
  }
  const placementDiagnostics = createPlacementDiagnostics(
    "soft-pitch",
    f.T,
    f.E,
    f.G
  );
  let admissionKeyPrefix = "";
  const poses = retained.map((p) => ({ ...p })), inventory = [], junctions = [], queues = [], unserved = [], unvisited = [], exceptions = [], neighbors = [], rejections = [], ownership = [], observations = [];
  const ledger = {
    assumptions: {
      number: 8,
      reference: 8,
      objectHeader: 32,
      arrayHeader: 24,
      pose: 160,
      station: 112,
      rejection: 160,
      observationHit: 128
    },
    highWaterBytes: 0,
    reservations: [],
    kind: "scoped JS allocation estimate; not RSS; engine/index/oracle allocations untracked"
  };
  const reserve = (label, bytes, count = 1, bytesPerItem = bytes) => {
    ledger.reservations.push({ label, count, bytesPerItem, bytes });
    ledger.highWaterBytes = Math.max(
      ledger.highWaterBytes,
      ledger.reservations.reduce((n, r) => n + r.bytes, 0)
    );
  };
  reserve("live pose buffers", 128 * 160 * 2, 256, 160);
  reserve(
    "bounded inventory/cache/grid",
    4096 * 96 + 512 * 256,
    4608,
    void 0
  );
  let trials = 0, turns = 0, cells = 0, visibility = 0;
  const timing = {}, stageOperations = {};
  let failure = null;
  const contexts = [];
  const visible = (a, c, d) => {
    if (++visibility > 8192) throw Error("visibility cap");
    return clearSegment3(a, c, d, b);
  };
  const compiledOriginals = /* @__PURE__ */ new Map();
  const bodyCache = /* @__PURE__ */ new Map();
  let bodyCacheHits = 0, bodyCacheMisses = 0;
  const bodyLegal = (seat2, body, domain, edge, budget) => {
    if (!f.preparedInputs)
      return adaptiveBodyLegal(seat2, body, domain, edge, budget);
    budget.tick();
    const key = domain.id + "|" + seat2.x + "|" + seat2.y + "|" + seat2.angle + "|" + (seat2.body?.length ?? "") + "|" + (seat2.body?.width ?? "");
    if (bodyCache.has(key)) {
      bodyCacheHits++;
      return bodyCache.get(key);
    }
    bodyCacheMisses++;
    let compiled = compiledOriginals.get(domain.id);
    if (!compiled) {
      compiled = compileOriginalBodyLegal(domain, body, edge, budget);
      compiledOriginals.set(domain.id, compiled);
    }
    const valid = compiled(seat2, budget);
    if (key.length * 2 + 128 <= 512 && bodyCache.size < 2048)
      bodyCache.set(key, valid);
    return valid;
  };
  const add = (o) => {
    if (f.assignedRole && !f.assignedRole(o.point, o.domain.id)) return null;
    if (++turns > 1600 || poses.length >= 128)
      throw Error("destination/body cap");
    const d = o.domain, attachment = "zone:" + d.id;
    const trace = (status, owner2) => diagnosticOpportunity(placementDiagnostics, {
      key: o.key,
      component: d.id,
      kind: "broad",
      x: o.point.x,
      y: o.point.y,
      status,
      owner: owner2
    });
    const owner = broadObservationOwner(
      o.point,
      d.id,
      poses,
      inventory,
      f.T,
      contexts.find((c) => c.d.id === d.id)?.h ?? 0,
      (a, c) => visible(a, c, d),
      (n) => b.tick(n ?? 1)
    );
    if (owner) {
      trace("reused", owner.key);
      ownership.push({
        runOrZone: attachment,
        opportunity: o.key,
        owner: owner.key,
        attachment: "certified actual run owner"
      });
      return owner;
    }
    if (++trials > 4096) throw Error("trial cap");
    const seat2 = {
      ...o.point,
      angle: 0,
      key: "soft:new:" + admissionKeyPrefix + ":" + poses.length,
      componentId: d.id
    };
    if (!bodyLegal(seat2, f.body, d, f.E, b)) {
      trace("rejected body/E");
      return null;
    }
    if (poses.some((p) => !adaptivePairLegal2(p, seat2, f.body, f.G, b))) {
      trace("rejected global G");
      return null;
    }
    poses.push(seat2);
    trace("accepted", seat2.key);
    ownership.push({
      runOrZone: attachment,
      opportunity: o.key,
      owner: seat2.key,
      attachment: "original-material support"
    });
    return seat2;
  };
  try {
    b.tick(vertices * 16 + retained.length * 8 + 32);
    admissionKeyPrefix = hash({
      geometry: f.domains,
      T: f.T,
      retained: retained.map((p) => p.key)
    });
    if (retained.length && !auditAdaptiveBodies(f.domains, retained, f.body, f.E, f.G, b).valid)
      throw Error("invalid retained");
    for (const d of f.domains.filter(
      (d2) => !f.authorizedComponentIds || f.authorizedComponentIds.includes(d2.id)
    )) {
      const index = new AdaptiveIndex4(d, b, !f.preparedInputs);
      if (f.preparedInputs) {
        const prepared = f.preparedInputs.find((p) => p.componentId === d.id);
        if (!prepared) {
          unvisited.push({
            component: d.id,
            reason: "unknown prepared material role"
          });
          continue;
        }
        cells += prepared.ex.cells;
        if (cells > 4096) throw Error("prepared narrow grid cap");
        contexts.push({ d, index, ex: prepared.ex, h: prepared.h });
        continue;
      }
      let h = Math.max(f.body.width, f.T / 12);
      const span = (axis) => Math.max(...d.outer.map((p) => p[axis])) - Math.min(...d.outer.map((p) => p[axis]));
      while ((Math.ceil(span("x") / h) + 3) * (Math.ceil(span("y") / h) + 3) > 4096 - cells && h <= f.T / 2)
        h *= 2;
      if (h > f.T / 2) {
        unvisited.push({ component: d.id, reason: "grid cap" });
        continue;
      }
      let ex;
      const attempts = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        const requestedCells = (Math.ceil(span("x") / h) + 3) * (Math.ceil(span("y") / h) + 3);
        if (requestedCells > 4096 - cells)
          throw Error("component refinement grid cap");
        const opsBefore = b.operations;
        try {
          ex = extractAdaptivePaths(
            index,
            f.body.width,
            f.T,
            b,
            4096 - cells,
            h
          );
          attempts.push({
            attempt,
            h,
            cells: ex.cells,
            operations: b.operations - opsBefore,
            status: "certified"
          });
          break;
        } catch (error) {
          attempts.push({
            attempt,
            h,
            cells: requestedCells,
            operations: b.operations - opsBefore,
            status: "blocked"
          });
          if (!(error instanceof Error) || error.message !== "unresolved original-material coarse connector" || attempt === 2)
            throw error;
          const smaller = h / 2;
          if ((Math.ceil(span("x") / smaller) + 3) * (Math.ceil(span("y") / smaller) + 3) > 4096 - cells)
            throw error;
          h = smaller;
        }
      }
      ex.refinementAttempts = attempts;
      cells += ex.cells;
      contexts.push({ d, index, ex, h });
      if (ex.topologyUnresolved)
        unvisited.push({ component: d.id, reason: "thinning pass cap" });
      const discarded = [];
      if (discarded.length)
        unvisited.push({
          component: d.id,
          reason: "short raster fragments unresolved",
          fragments: discarded.map((p) => ({
            points: p.points,
            length: p.length
          }))
        });
    }
    timing.prep = performance.now() - start;
    stageOperations.prep = b.operations;
    setPhase(2e6);
    let authoritySamples = 0;
    for (const { d, index, ex, h } of contexts) {
      const q = [];
      const authorizedRuns = (p) => {
        if (!f.pathAuthorized) return [p];
        const N = Math.max(
          1,
          Math.ceil(p.length / Math.max(1, f.body.width / 2))
        );
        authoritySamples += N + 1;
        if (N > 4096 || authoritySamples > 16384)
          throw Error("narrow authority sample cap");
        b.tick(N * 8 + 8);
        const samples = Array.from({ length: N + 1 }, (_, i) => ({
          arc: i * p.length / N,
          ok: !!f.pathAuthorized(narrowPoint(p, i * p.length / N), d.id)
        }));
        b.tick((N + 1) * p.points.length);
        if (samples.every((s) => s.ok)) return [p];
        const intervals = [];
        let start2 = samples[0].ok ? 0 : null;
        for (let i = 1; i < samples.length; i++) {
          if (samples[i].ok === samples[i - 1].ok) continue;
          let a = samples[i - 1].arc, z = samples[i].arc;
          for (let j = 0; j < 12; j++) {
            const mid = (a + z) / 2;
            b.tick(p.points.length);
            if (!!f.pathAuthorized(narrowPoint(p, mid), d.id) === samples[i - 1].ok)
              a = mid;
            else z = mid;
          }
          const boundary = samples[i].ok ? z : a;
          if (samples[i].ok) start2 = boundary;
          else if (start2 !== null) {
            intervals.push([start2, boundary]);
            start2 = null;
          }
        }
        if (start2 !== null) intervals.push([start2, p.length]);
        if (p.closed && intervals.length > 1 && intervals[0][0] === 0 && intervals.at(-1)[1] === p.length) {
          const last = intervals.pop();
          intervals[0] = [last[0], intervals[0][1] + p.length];
        }
        return intervals.map(([a, z], i) => {
          const points = [narrowPoint(p, a)];
          let arc = 0;
          for (let lap = 0; lap < (z > p.length ? 2 : 1); lap++)
            for (let j = 1; j < p.points.length; j++) {
              arc += dist(p.points[j - 1], p.points[j]);
              if (arc > a && arc < z) points.push(p.points[j]);
            }
          points.push(narrowPoint(p, z));
          return {
            ...p,
            ...narrowCurve(points, false, (n) => b.tick(n)),
            key: p.key + ":authority:" + i
          };
        }).filter((p2) => p2.length > 1e-7);
      };
      const runs = contractNarrowPaths(
        ex.paths.filter((p) => p.kind === "ridge"),
        h,
        b
      ).map((p) => ({
        ...p,
        ...narrowCurve(p.points, p.closed, (n) => b.tick(n))
      })).flatMap(authorizedRuns);
      const endpointRows = runs.flatMap(
        (p) => p.closed ? [] : [
          { p, side: 0, point: p.points[0] },
          { p, side: 1, point: p.points.at(-1) }
        ]
      ), nodes = [];
      for (const e of endpointRows) {
        b.tick(nodes.length + 1);
        let node = nodes.find((n) => dist(n.point, e.point) < 1e-6);
        if (!node) {
          node = {
            point: e.point,
            members: [],
            owner: null,
            key: "node:" + hash({ component: d.id, point: e.point })
          };
          nodes.push(node);
        }
        node.members.push(e);
      }
      const runKey = (p) => "run:" + hash({ component: d.id, points: p.points, closed: p.closed });
      const asPose = (s, key) => ({
        ...s.point,
        angle: s.angle,
        key,
        componentId: d.id
      });
      const legalSeat = (s, occupied = poses) => {
        if (f.testMidWorkFailure && trials >= 2)
          throw Error("injected midqueue failure");
        b.tick(occupied.length + 32);
        if (++trials > 4096) throw Error("trial cap");
        if (f.assignedRole && !f.assignedRole(s, d.id)) return false;
        if (!bodyLegal(s, f.body, d, f.E, b)) return false;
        return occupied.every(
          (z) => z.key === s.key || adaptivePairLegal2(z, s, f.body, f.G, b)
        );
      };
      const commitAnchor = (s, node) => {
        const p = {
          ...s,
          key: "soft:new:" + admissionKeyPrefix + ":" + poses.length
        };
        if (poses.length >= 128) throw Error("destination/body cap");
        poses.push(p);
        node.owner = p;
        return p;
      };
      const findEnd = (p, side, limit = Infinity) => {
        const s = findNarrowEnd(
          p,
          side,
          f.body.length,
          f.body.width,
          limit,
          (station) => legalSeat(asPose(station, "anchor"))
        );
        return s ? { ...s, pose: asPose(s, "anchor") } : null;
      };
      for (const p of runs.filter(
        (p2) => !p2.closed && p2.length <= f.body.length
      )) {
        const ends = nodes.filter(
          (n) => n.members.length === 1 && n.members[0].p === p
        );
        b.tick(nodes.length + 1);
        if (ends.length !== 2) continue;
        const station = narrowStation(p, p.length / 2, f.body.length), pose = asPose(station, "short-span");
        if (legalSeat(pose)) {
          commitAnchor(pose, ends[0]);
          ends[1].owner = ends[0].owner;
        }
      }
      for (const node of nodes.filter((n) => n.members.length === 1)) {
        if (node.owner) continue;
        const m = node.members[0], existing = poses.find(
          (s) => s.componentId === d.id && dist(s, node.point) < 1e-7
        );
        if (existing) {
          node.owner = existing;
          continue;
        }
        const fixed = retained.filter(
          (owner) => owner.componentId === d.id && (!f.assignedRole || f.assignedRole(owner, d.id))
        ).map((owner) => {
          b.tick(m.p.points.length + 4);
          const projection2 = projectNarrow(m.p, owner);
          return {
            owner,
            ...projection2,
            inward: m.side ? m.p.length - projection2.arc : projection2.arc
          };
        }).filter(
          (x) => x.distance <= Math.max(1e-6, Math.min(h, f.body.width / 2)) && visible(x.owner, narrowPoint(m.p, x.arc), d)
        ).sort((a, c) => a.inward - c.inward)[0];
        const end = findEnd(m.p, m.side, fixed?.inward);
        if (end) commitAnchor(end.pose, node);
        else if (fixed) node.owner = fixed.owner;
      }
      for (const node of nodes.filter((n) => n.members.length > 1)) {
        b.tick(poses.length * (node.members.length + 1) + 1);
        const incident = new Set(node.members.map((m) => m.p));
        const terminalOwner = nodes.find(
          (n) => n.members.length === 1 && n.owner && incident.has(n.members[0].p) && dist(n.owner, node.point) <= Math.max(f.body.length + f.G, f.T / 2) && visible(n.owner, node.point, d)
        );
        const existing = terminalOwner?.owner ?? poses.find(
          (s) => s.componentId === d.id && dist(s, node.point) < 1e-7
        );
        if (existing) {
          node.owner = existing;
          continue;
        }
        const choices = [];
        for (const m of node.members) {
          for (const inward of [
            0,
            f.body.width / 4,
            f.body.width / 2,
            f.body.width
          ]) {
            const arc = m.side ? m.p.length - inward : inward;
            if (arc < 0 || arc > m.p.length) continue;
            const s = narrowStation(m.p, arc, f.body.length);
            choices.push(asPose(s, "junction"));
          }
        }
        for (const s of choices) {
          if (legalSeat(s) && visible(s, node.point, d)) {
            commitAnchor(s, node);
            break;
          }
        }
        if (node.owner) {
          junctions.push({
            key: node.key,
            component: d.id,
            point: node.point,
            kind: "shared-owner",
            owners: [node.owner.key]
          });
          continue;
        }
        const armOwners = [];
        for (const m of node.members) {
          const end = findEnd(m.p, m.side);
          if (!end || !visible(end.point, node.point, d)) continue;
          const anchor = commitAnchor(end.pose, { owner: null });
          m.owner = anchor;
          armOwners.push(anchor.key);
        }
        junctions.push({
          key: node.key,
          component: d.id,
          point: node.point,
          kind: "separate-arm-owners",
          owners: armOwners,
          unavailableArms: node.members.length - armOwners.length
        });
        if (armOwners.length !== node.members.length)
          unserved.push({
            key: node.key,
            component: d.id,
            reason: "bounded junction arm endpoint unavailable",
            unavailableArms: node.members.length - armOwners.length
          });
      }
      const slice = (p, lo, hi, startOwner, endOwner) => {
        const points = [
          startOwner ? { x: startOwner.x, y: startOwner.y } : narrowPoint(p, lo)
        ];
        const begin = narrowPoint(p, lo);
        if (dist(points[0], begin) > 1e-7) points.push(begin);
        let arc = 0;
        for (let i = 1; i < p.points.length; i++) {
          arc += dist(p.points[i - 1], p.points[i]);
          if (arc > lo + 1e-7 && arc < hi - 1e-7) points.push(p.points[i]);
        }
        const end = narrowPoint(p, hi);
        if (dist(points.at(-1), end) > 1e-7) points.push(end);
        if (endOwner && dist(points.at(-1), endOwner) > 1e-7)
          points.push({ x: endOwner.x, y: endOwner.y });
        return {
          points,
          length: points.slice(1).reduce((s, p2, i) => s + dist(points[i], p2), 0),
          closed: false
        };
      };
      for (const p of runs.slice(0, 512)) {
        const key = runKey(p);
        let routeCertified = true;
        for (let i = 1; i < p.points.length; i++)
          if (!visible(p.points[i - 1], p.points[i], d)) routeCertified = false;
        const record = {
          key,
          kind: "ridge",
          component: d.id,
          closed: p.closed,
          length: p.length,
          points: p.points,
          routeCertified,
          endAnchors: [],
          schemes: [],
          spans: [],
          owners: [],
          winner: { k: 0, phase: 0, position: "whole-span", stations: [] }
        };
        inventory.push(record);
        if (!routeCertified) {
          unvisited.push({ key, reason: "uncertified narrow centreline" });
          continue;
        }
        const cuts = [];
        if (!p.closed)
          for (const side of [0, 1]) {
            const node = nodes.find(
              (n) => n.members.some((m) => m.p === p && m.side === side)
            ), owner = node?.owner ?? node?.members.find((m) => m.p === p && m.side === side)?.owner;
            if (owner) {
              b.tick(p.points.length);
              const proj = projectNarrow(p, owner);
              cuts.push({ arc: proj.arc, owner, side });
            } else {
              const end = findEnd(p, side);
              if (end) cuts.push({ arc: end.arc, station: end, side });
            }
          }
        for (const owner of retained.filter((s) => s.componentId === d.id)) {
          b.tick(p.points.length + cuts.length);
          const projection2 = projectNarrow(p, owner);
          if (projection2.distance <= Math.max(1e-6, Math.min(h, f.body.width / 2)) && visible(owner, narrowPoint(p, projection2.arc), d) && !cuts.some((c) => c.owner?.key === owner.key))
            cuts.push({ arc: projection2.arc, owner });
        }
        cuts.sort((a, c) => a.arc - c.arc);
        const unique = cuts.filter(
          (c, i) => i === 0 || c.owner?.key !== cuts[i - 1].owner?.key || !c.owner
        );
        record.endAnchors = unique.map((c) => ({
          arc: c.arc,
          point: c.owner ? { x: c.owner.x, y: c.owner.y } : c.station.point,
          angle: c.owner?.angle ?? c.station.angle,
          owner: c.owner?.key
        }));
        const spans = [];
        if (p.closed && !unique.length)
          spans.push({ curve: p, closed: true, lo: 0 });
        else if (p.closed) {
          for (let i = 0; i < unique.length; i++) {
            const a = unique[i], z = unique[(i + 1) % unique.length], hi = z.arc + (i === unique.length - 1 ? p.length : 0), doubled = {
              ...p,
              closed: false,
              points: [...p.points, ...p.points.slice(1)],
              length: p.length * 2
            };
            spans.push({
              curve: slice(doubled, a.arc, hi, a.owner, z.owner),
              start: a.owner,
              end: z.owner,
              lo: a.arc
            });
          }
        } else if (unique.length >= 2) {
          for (let i = 1; i < unique.length; i++) {
            const a = unique[i - 1], z = unique[i];
            if (a.owner && a.owner.key === z.owner?.key) continue;
            spans.push({
              curve: slice(p, a.arc, z.arc, a.owner, z.owner),
              start: a.owner,
              end: z.owner,
              lo: a.arc
            });
          }
        } else if (unique.length === 1 && unique[0].owner && nodes.some(
          (n) => n.owner?.key === unique[0].owner.key && n.members.some((m) => m.p === p && m.side === 0)
        ) && nodes.some(
          (n) => n.owner?.key === unique[0].owner.key && n.members.some((m) => m.p === p && m.side === 1)
        )) {
          record.owners.push({ station: 0, key: unique[0].owner.key });
          record.winner.stations.push({
            point: { x: unique[0].owner.x, y: unique[0].owner.y },
            angle: unique[0].owner.angle
          });
        } else {
          const shared = p.length <= f.body.length ? poses.find((owner) => {
            if (retained.some((s) => s.key === owner.key) || owner.componentId !== d.id || f.assignedRole && !f.assignedRole(owner, d.id))
              return false;
            const angle = owner.angle * Math.PI / 180, c = Math.cos(angle), sn = Math.sin(angle);
            return p.points.every((point) => {
              b.tick(4);
              const x = point.x - owner.x, y = point.y - owner.y;
              return Math.abs(x * c + y * sn) <= f.body.length / 2 && Math.abs(-x * sn + y * c) <= f.body.width / 2;
            });
          }) : void 0;
          if (shared) {
            record.owners.push({
              station: projectNarrow(p, shared).arc,
              key: shared.key
            });
            record.winner.stations.push({
              point: { x: shared.x, y: shared.y },
              angle: shared.angle
            });
          } else {
            unserved.push({
              key,
              reason: "whole-span legal anchors unresolved"
            });
            continue;
          }
        }
        const pending = [], stationOwners = [];
        let complete = true;
        for (const span of spans) {
          const curve = span.curve;
          let cert = true;
          for (let i = 1; i < curve.points.length; i++)
            if (!visible(curve.points[i - 1], curve.points[i], d)) cert = false;
          if (!cert) {
            complete = false;
            break;
          }
          const fixed = (owner, arc) => owner ? {
            point: { x: owner.x, y: owner.y },
            angle: owner.angle,
            arc,
            owner
          } : void 0;
          const result = chooseNarrowSpan(
            curve,
            0,
            curve.length,
            f.T,
            f.body.length,
            (station, accepted) => {
              if (station.owner)
                return poses.some((s) => s.key === station.owner.key);
              const candidate = asPose(
                station,
                key + ":candidate:" + accepted.length
              );
              return legalSeat(candidate, [
                ...poses,
                ...pending,
                ...accepted.filter((s) => !s.owner).map((s, i) => asPose(s, key + ":accepted:" + i))
              ]);
            },
            {
              closed: span.closed,
              start: fixed(span.start, 0),
              end: fixed(span.end, curve.length),
              maxCount: Math.min(
                128,
                Math.max(
                  2,
                  Math.ceil(
                    curve.length / (Math.min(f.body.width, f.body.length) + f.G)
                  ) + 2
                )
              ),
              maxTrials: 32,
              tick: (n) => b.tick(n)
            }
          );
          record.schemes.push(...result.attempts);
          record.spans.push({
            length: curve.length,
            closed: !!span.closed,
            points: curve.points,
            complete: result.complete,
            k: result.k,
            pitch: result.pitch,
            stations: result.stations.map((s) => ({
              arc: s.arc,
              point: s.point,
              angle: s.angle,
              owner: s.owner?.key
            })),
            arcIntervals: result.stations.slice(1).map((s, i) => s.arc - result.stations[i].arc),
            chordIntervals: result.stations.slice(1).map((s, i) => dist(s.point, result.stations[i].point))
          });
          if (!result.complete) {
            complete = false;
            break;
          }
          for (const s of result.stations) {
            const owner = s.owner ?? {
              ...asPose(
                s,
                "soft:new:" + admissionKeyPrefix + ":" + (poses.length + pending.length)
              )
            };
            if (!s.owner) pending.push(owner);
            stationOwners.push({
              station: span.lo + s.arc,
              key: owner.key,
              seat: owner
            });
          }
          record.winner.k += result.k;
        }
        if (!complete) {
          unserved.push({
            key,
            reason: "whole-span complete feasible roster exhausted",
            attempts: record.schemes
          });
          continue;
        }
        if (poses.length + pending.length > 128)
          throw Error("destination/body cap");
        poses.push(...pending);
        for (const owner of stationOwners) {
          if (record.owners.some((o) => o.key === owner.key)) continue;
          record.owners.push({ station: owner.station, key: owner.key });
          record.winner.stations.push({
            point: { x: owner.seat.x, y: owner.seat.y },
            angle: owner.seat.angle
          });
          ownership.push({
            runOrZone: key,
            owner: owner.key,
            attachment: "actual whole-span equal-arc station"
          });
        }
        for (const o of record.owners) {
          const pose = poses.find((s) => s.key === o.key);
          diagnosticOpportunity(placementDiagnostics, {
            key: key + ":" + o.station,
            component: d.id,
            kind: !p.closed && (o === record.owners[0] || o === record.owners.at(-1)) ? "run:end" : "run",
            x: pose.x,
            y: pose.y,
            status: "accepted",
            owner: o.key
          });
        }
        diagnosticRun(
          placementDiagnostics,
          key,
          d.id,
          p.points,
          record.endAnchors.map((e) => e.point)
        );
      }
      if (f.narrowOnly) {
        queues.push(q);
        continue;
      }
      const pts = [];
      for (let id = 0; id < ex.raster.material.length; id++)
        if (ex.raster.material[id])
          pts.push(
            index.world({
              x: (id % ex.raster.nx - 1) * h,
              y: (Math.floor(id / ex.raster.nx) - 1) * h
            })
          );
      b.tick(pts.length * 16);
      const fr = frame(pts), u = { x: 1, y: 0 }, v = { x: 0, y: 1 }, phases = [];
      for (const [pa, pb] of [
        [0, 0],
        [0.5, 0],
        [0, 0.5],
        [0.5, 0.5]
      ]) {
        const slots = [];
        const radius = Math.ceil(Math.hypot(spanLocal(d, "x"), spanLocal(d, "y")) / f.T) + 2;
        for (let j = -radius; j <= radius; j++)
          for (let i = -radius; i <= radius; i++) {
            b.tick(16);
            const a = (i + pa + (j + pb) / 2) * f.T, c = (j + pb) * Math.sqrt(3) * f.T / 2, point = {
              x: fr.c.x + u.x * a + v.x * c,
              y: fr.c.y + u.y * a + v.y * c
            }, local = {
              x: point.x - index.origin.x,
              y: point.y - index.origin.y
            };
            if (index.inside(local)) slots.push({ point, angle: 0 });
          }
        phases.push({
          pa,
          pb,
          slots,
          score: slots.reduce((s, o) => s + dist(o.point, fr.c), 0) / (slots.length || 1),
          coverage: slots.length > 0 ? 1 : 0
        });
      }
      phases.sort(
        (a, c) => c.coverage - a.coverage || a.score - c.score || a.pa - c.pa || a.pb - c.pb
      );
      const win = phases[0];
      if (placementDiagnostics.grids.length < 128)
        placementDiagnostics.grids.push({
          component: d.id,
          centre: { ...fr.c },
          pitch: f.T,
          phase: [win.pa, win.pb],
          kind: "triangular"
        });
      else placementDiagnostics.truncated = true;
      inventory.push({
        kind: "broad",
        component: d.id,
        frame: fr,
        phases: phases.map(({ slots, ...r }) => ({
          ...r,
          slots: slots.length
        })),
        winner: [win.pa, win.pb]
      });
      for (const [i, s] of win.slots.entries())
        q.push({
          ...s,
          key: "broad:" + d.id + ":" + i,
          domain: d,
          kind: "broad"
        });
      queues.push(q);
    }
    timing.inventory = performance.now() - start - timing.prep;
    stageOperations.inventory = b.operations - stageOperations.prep;
    setPhase(9e6);
    for (const q of queues) {
      b.tick(q.length * 8);
      q.sort(
        (a, c) => Number(!!c.terminal) * 2 + Number(!!c.endpoint) - Number(!!a.terminal) * 2 - Number(!!a.endpoint)
      );
    }
    while (queues.some((q) => q.length)) {
      for (const q of queues) {
        const o = q.shift();
        if (!o) continue;
        if (f.testMidWorkFailure && turns >= 2)
          throw Error("injected midqueue failure");
        const s = add(o);
        o.owner = s?.key;
        if (o.record && s)
          o.record.owners.push({ station: o.station, key: s.key });
        if (!s)
          unserved.push({
            key: o.key,
            kind: o.kind,
            reason: "exclusive preferred orientation physically rejected"
          });
      }
    }
    if (f.narrowOnly) {
      const used = /* @__PURE__ */ new Set([
        ...retained.map((p) => p.key),
        ...inventory.filter((x) => x.kind === "ridge").flatMap((x) => x.owners.map((o) => o.key))
      ]);
      for (let i = poses.length - 1; i >= 0; i--)
        if (!used.has(poses[i].key)) poses.splice(i, 1);
      for (const junction of junctions)
        junction.owners = junction.owners.filter((key) => used.has(key));
    }
    timing.construction = performance.now() - start - timing.prep - timing.inventory;
    setPhase(3e6);
    const pairs = /* @__PURE__ */ new Map();
    const edge = (a, c, inc) => {
      if (a === c) return;
      const p = poses.find((p2) => p2.key === a), s = poses.find((p2) => p2.key === c), mm = dist(p, s), key = [a, c].sort().join("|");
      const r = pairs.get(key) ?? {
        pair: [a, c],
        mm,
        ordinary: mm >= 0.8 * f.T && mm <= 1.2 * f.T,
        incidences: []
      };
      r.incidences.push(inc);
      pairs.set(key, r);
    };
    for (const r of inventory.filter(
      (r2) => r2.kind === "ridge" && r2.routeCertified
    )) {
      r.owners.sort((a, c) => a.station - c.station);
      const own = r.owners.filter(
        (o, i, arr) => i === 0 || o.key !== arr[i - 1].key
      );
      for (let i = 1; i < own.length; i++)
        edge(own[i - 1].key, own[i].key, {
          kind: "run",
          run: r.key,
          material: "represented ridge polyline, original samples"
        });
      if (r.closed && own.length > 1)
        edge(own.at(-1).key, own[0].key, {
          kind: "closure",
          run: r.key,
          material: "cyclic ridge seam"
        });
      if (r.closed && own.length < 2)
        unserved.push({
          key: r.key,
          reason: "singleton/empty loop unresolved"
        });
    }
    for (const c of contexts) {
      const ps = poses.filter((p) => p.componentId === c.d.id);
      for (let i = 0; i < ps.length; i++)
        for (let j = i + 1; j < ps.length; j++) {
          b.tick(16);
          const a = ps[i], s = ps[j], length = dist(a, s);
          if (!visible(a, s, c.d)) continue;
          let suppressed = false;
          for (const third of ps) {
            b.tick();
            if (third === a || third === s) continue;
            if (Math.max(dist(a, third), dist(s, third)) < length - 1e-8 && visible(a, third, c.d) && visible(s, third, c.d)) {
              suppressed = true;
              break;
            }
          }
          if (!suppressed)
            edge(a.key, s.key, {
              kind: "broad",
              material: "original clearSegment BOTH suppression links"
            });
        }
    }
    neighbors.push(...pairs.values());
  } catch (e) {
    failure = String(e);
    unvisited.push({ reason: failure });
  }
  stageOperations.constructionAndOwnership = b.operations - (stageOperations.prep ?? 0) - (stageOperations.inventory ?? 0);
  const auditOpsBefore = b.operations;
  const auditStart = performance.now();
  let originalAudit;
  try {
    if (!f.sharedResources) b.beginAudit();
    originalAudit = auditAdaptiveBodies(f.domains, poses, f.body, f.E, f.G, b);
  } catch (e) {
    originalAudit = { valid: false, issues: [String(e)] };
  }
  timing.audit = performance.now() - auditStart;
  stageOperations.audit = b.operations - auditOpsBefore;
  const ownedReceipt = { ...memory.snapshot(), liveAfterCleanup: 0 };
  memory.rollback();
  ownedReceipt.liveAfterCleanup = memory.live;
  return {
    placementDiagnostics,
    junctions,
    refinementReceipts: contexts.map((c) => ({
      component: c.d.id,
      attempts: c.ex.refinementAttempts
    })),
    domainHash: hash(f.domains),
    body: f.body,
    T: f.T,
    E: f.E,
    G: f.G,
    poses,
    inventory,
    ownership,
    neighbors,
    exceptions,
    unserved,
    unvisited,
    rejections,
    originalAudit,
    physicalStatus: originalAudit.valid ? "passed" : "failed",
    qualityStatus: "limited-unreviewed",
    applicable: false,
    failure,
    timing,
    stageOperations,
    totalMs: performance.now() - start,
    operations: b.operations,
    allocationLedger: ledger,
    ownedMemory: ownedReceipt,
    trials,
    turns,
    cells,
    visibility,
    bodyAuditMemo: {
      hits: bodyCacheHits,
      misses: bodyCacheMisses,
      entries: bodyCache.size
    },
    counts: { before: retained.length, after: poses.length },
    observationOverflow: Math.max(0, observations.length - 64)
  };
}
function spanLocal(d, a) {
  return Math.max(...d.outer.map((p) => p[a])) - Math.min(...d.outer.map((p) => p[a]));
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/mappedPlacement.ts
import {
  inside as inside5,
  clearSegment as clearSegment4,
  rectangle,
  polygonsOverlap
} from "../../src/lighting/geometry.js";
import { canonicalJSON as canonicalJSON3, engineeringDigest as engineeringDigest6 } from "../../src/lighting/digest.js";
import { validateLightingIntent } from "../../src/lighting/validateIntent.js";
import {
  adaptiveBodyLegal as adaptiveBodyLegal2,
  compileOriginalBodyLegal as compileOriginalBodyLegal2,
  ringDistance
} from "../../src/lighting/metric/adaptiveAudit.js";
import { OwnedMemory as OwnedMemory2 } from "../../src/lighting/metric/softPitchMemory.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/softPitchTransaction.ts
import { canonicalJSON as canonicalJSON2 } from "../../src/lighting/digest.js";
import { reconcile } from "../../src/lighting/reconcile.js";
import { adaptiveReplacementIntent } from "../../src/lighting/metric/integration.js";
function validateImmutablePlacementRecords(before, poses, digest, contract) {
  if (contract.method !== "area-map-triangulated-broad-v1" || contract.identity !== digest || canonicalJSON2(contract.strands) !== canonicalJSON2(before.strands))
    throw Error("Stale immutable placement contract");
  const keys = /* @__PURE__ */ new Set();
  let last = -1;
  const ordered = poses.filter((p) => contract.immutableRecords.some((m) => m.seatKey === p.key)).map((p) => p.key);
  if (canonicalJSON2(ordered) !== canonicalJSON2(contract.immutableRecords.map((m) => m.seatKey)))
    throw Error("Protected proposal order changed");
  for (const original of contract.immutableRecords) {
    if (keys.has(original.seatKey)) throw Error("Duplicate immutable identity");
    keys.add(original.seatKey);
    const index = before.modules.findIndex((m) => m.id === original.id);
    if (index <= last || canonicalJSON2(before.modules[index]) !== canonicalJSON2(original))
      throw Error("Immutable source record changed");
    last = index;
    const matching = poses.filter((p2) => p2.key === original.seatKey);
    if (matching.length !== 1)
      throw Error("Immutable placement omitted or duplicated");
    const p = matching[0];
    if (p.componentId !== original.componentId || p.x !== original.x || p.y !== original.y || p.angle !== original.angle || p.rowAngle !== original.rowAngle || !!p.pinned !== original.pinned || canonicalJSON2(p.body) !== canonicalJSON2(original.product.body))
      throw Error("Immutable placement changed");
  }
}
function applySoftPitchReplacement(before, poses, authorized, digest, allocateId, immutable) {
  if (immutable)
    validateImmutablePlacementRecords(before, poses, digest, immutable);
  if (before.metric?.version !== 3 || before.metric.manualLayout || !authorized.length)
    throw Error("Explicit automatic subset required");
  if (new Set(before.modules.map((m) => m.id)).size !== before.modules.length || new Set(before.modules.map((m) => m.seatKey)).size !== before.modules.length || new Set(before.strands.map((s) => s.id)).size !== before.strands.length)
    throw Error("Duplicate retained identity");
  for (const strand of before.strands)
    if (new Set(strand.moduleIds).size !== strand.moduleIds.length || strand.moduleIds.some((id) => !before.modules.some((m) => m.id === id)))
      throw Error("Invalid retained strand membership");
  const selected = new Set(authorized), references = new Set(
    before.strands.filter((s) => s.locked || before.connection === "manual").flatMap((s) => s.moduleIds)
  ), retained = before.modules.filter(
    (m) => m.pinned || references.has(m.id) || !selected.has(m.componentId) || !!immutable?.immutableRecords.some((r) => r.id === m.id)
  );
  if (new Set(poses.map((p) => p.key)).size !== poses.length)
    throw Error("Duplicate proposal keys");
  for (const m of retained) {
    const p = poses.find((p2) => p2.key === m.seatKey);
    if (!p || p.componentId !== m.componentId || p.x !== m.x || p.y !== m.y || p.angle !== m.angle || !!p.pinned !== m.pinned || p.rowAngle !== m.rowAngle)
      throw Error("Retained module changed");
  }
  for (const p of poses)
    if (!selected.has(p.componentId) && !retained.some((m) => m.seatKey === p.key))
      throw Error("Unauthorized generated component");
  const next = reconcile(
    adaptiveReplacementIntent(before),
    poses,
    [],
    digest,
    allocateId
  ).intent;
  next.modules = next.modules.map(
    (m) => retained.find((r) => r.id === m.id) ?? m
  );
  for (const m of retained)
    if (canonicalJSON2(next.modules.find((r) => r.id === m.id)) !== canonicalJSON2(m))
      throw Error("Retained record changed");
  for (const strand of before.strands.filter(
    (s) => s.locked || before.connection === "manual"
  ))
    if (!strand.moduleIds.every((id) => next.modules.some((m) => m.id === id)))
      throw Error("Locked strand lost member");
  for (const strand of before.strands)
    if (!strand.moduleIds.every((id) => next.modules.some((m) => m.id === id)))
      throw Error(
        "Regeneration would delete a strand member; explicit topology change required"
      );
  next.strands = structuredClone(before.strands);
  next.connection = before.connection;
  next.strandCount = before.strandCount;
  if (canonicalJSON2(next.strands) !== canonicalJSON2(before.strands))
    throw Error("Retained strand snapshot changed");
  return next;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/mappedPlacement.ts
var AREA_MAP_METHOD = "area-map-triangulated-broad-v1";
function createPlacementResources(remainingMs = 8e3, priorOperations = 0, absoluteDeadline, priorAuditOperations = 0, generationPolicy = "standard") {
  const budget = new PlacementRequestBudget(
    remainingMs,
    priorOperations,
    absoluteDeadline,
    priorAuditOperations,
    generationPolicy
  );
  const memory = new OwnedMemory2((n) => budget.tick(n));
  memory.limit = generationLimits3(generationPolicy).adaptiveMemoryBytes;
  return { budget, memory, generationPolicy };
}
function freeze(value) {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const v of Object.values(value)) freeze(v);
  }
  return value;
}
function preparePlacementPlan(input, r) {
  const b = r.budget;
  b.tick();
  if (input.intent.metric?.version !== 3 || input.intent.metric.manualLayout || !input.authorizedComponentIds.length)
    throw Error("Explicit automatic placement subset required");
  for (const ids of [input.legacyReplacementIds, input.narrowReplacementIds]) {
    if (ids && (!Array.isArray(ids) || ids.length > 2048 || ids.some((id) => typeof id !== "string" || id.length > 512)))
      throw Error("Invalid bounded replacement IDs");
    b.tick((ids?.length ?? 0) + 1);
  }
  const vertices = input.domains.reduce(
    (n, d) => n + [d.outer, ...d.holes, ...d.obstacles ?? []].reduce(
      (m, h) => m + h.length,
      0
    ),
    0
  );
  r.memory.reserve(
    "prepared original domains and intent snapshots",
    vertices * 4096 + input.intent.modules.length * 8192 + input.intent.strands.length * 4096 + 65536
  );
  r.memory.reserve(
    "coarse material graph arena",
    generationLimits3(r.generationPolicy).roleArenaBytes
  );
  const source = structuredClone(input.intent), domains = structuredClone(input.domains), map = buildPlacementRoleMap(domains, input.settings, b, r.generationPolicy), selected = new Set(input.authorizedComponentIds), locked = new Set(source.strands.flatMap((s) => s.moduleIds));
  const replaceableKeys = [], warnings = [];
  const legacyReplacementIds = [
    ...new Set(input.legacyReplacementIds ?? [])
  ].sort(), eligibleLegacy = new Set(
    legacyAutomaticCandidates(source, input.authorizedComponentIds).map(
      (m) => m.id
    )
  );
  if (legacyReplacementIds.some((id) => !eligibleLegacy.has(id)) || legacyReplacementIds.length && input.retainAll)
    throw Error("Invalid explicit legacy replacement roster");
  const narrowReplacementIds = [
    ...new Set(input.narrowReplacementIds ?? [])
  ].sort(), eligibleNarrow = new Set(
    narrowAutomaticCandidates(source, input.authorizedComponentIds).map(
      (m) => m.id
    )
  );
  if (narrowReplacementIds.some((id) => !eligibleNarrow.has(id)) || narrowReplacementIds.length && (input.retainAll || legacyReplacementIds.length))
    throw Error("Invalid explicit narrow replacement roster");
  const legacyRequested = new Set(legacyReplacementIds), narrowRequested = new Set(narrowReplacementIds), legacyReplacedComponents = /* @__PURE__ */ new Set();
  for (const m of source.modules) {
    b.tick();
    const origin = source.placementOrigins?.entries.find(
      (o) => o.id === m.id && o.seatKey === m.seatKey
    ), valid = origin?.recordDigest === engineeringDigest6(m), region = placementRoleAt(map, m, m.componentId, b);
    if (narrowRequested.has(m.id) && region && (region.role.startsWith("narrow") || region.role === "transition/junction")) {
      replaceableKeys.push(m.seatKey);
      legacyReplacedComponents.add(m.componentId);
    } else if (legacyRequested.has(m.id) && region && region.role !== "unknown") {
      replaceableKeys.push(m.seatKey);
      legacyReplacedComponents.add(m.componentId);
    } else if (!narrowReplacementIds.length && !legacyReplacementIds.length && !input.retainAll && selected.has(m.componentId) && !m.pinned && !locked.has(m.id) && source.distribution === "auto" && valid && origin?.role === "broad" && region?.role === "broad")
      replaceableKeys.push(m.seatKey);
    else if (!origin || !valid)
      warnings.push("Retained unknown placement origin: " + m.id);
  }
  r.memory.release("coarse material graph arena");
  r.memory.release("prepared original domains and intent snapshots");
  r.memory.reserve(
    "frozen original domains and intent snapshots",
    vertices * 512 + source.modules.length * 8192 + source.strands.length * 4096 + source.members.length * 2048 + 65536
  );
  r.memory.reserve(
    "frozen role map and serialized copies",
    map.fragments.reduce(
      (n, f) => n + 1024 + (f.outer.length + f.holes.reduce((m, h) => m + h.length, 0)) * 512,
      0
    ) + map.preparedNarrowInputs.reduce(
      (n, x) => n + x.ex.cells * 64 + x.ex.paths.reduce((m, p) => m + p.points.length * 256, 0),
      0
    ) + map.unknownExpressions.reduce(
      (n, x) => n + x.domain.outer.length * 1024 + 4096,
      0
    )
  );
  r.memory.reserve(
    "mapped samples poses and final serialization",
    8 * 1024 * 1024
  );
  const narrowComponentIds = source.modules.length ? [...legacyReplacedComponents].sort() : [...input.authorizedComponentIds];
  if (legacyReplacementIds.length && !legacyReplacedComponents.size)
    warnings.push(
      "No legacy records have certified replacement authority; originals retained."
    );
  const immutableRecords = source.modules.filter(
    (m) => !replaceableKeys.includes(m.seatKey)
  ), sourceDigest = engineeringDigest6(source), contractDigest = engineeringDigest6({
    method: AREA_MAP_METHOD,
    broadSeedPolicy: "visible-boundary-candidates-v2",
    identity: input.identity,
    mapDigest: map.digest,
    sourceDigest,
    authorization: input.authorizedComponentIds,
    settings: input.settings,
    geometry: domains,
    immutableRecords,
    replaceableKeys,
    allowBroadConstruction: input.generateBroad !== false,
    legacyReplacementIds,
    narrowReplacementIds,
    narrowComponentIds
  });
  return freeze({
    method: AREA_MAP_METHOD,
    deadlineMs: r.budget.limits.deadlineMs,
    identity: input.identity,
    sourceDigest,
    contractDigest,
    domains,
    source,
    settings: structuredClone(input.settings),
    authorizedComponentIds: [...input.authorizedComponentIds],
    allowBroadConstruction: input.generateBroad !== false,
    legacyReplacementIds,
    narrowReplacementIds,
    narrowComponentIds,
    map,
    replaceableKeys,
    immutableRecords,
    warnings
  });
}
function preparedStructure(plan) {
  const active = /* @__PURE__ */ new Set(), owned = /* @__PURE__ */ new Set();
  let chars = 0, operations = 0, bytes = 0;
  const charge = (n) => {
    chars += n;
    if (chars * 2 > 4 * 1024 * 1024)
      throw Error("Prepared contract serialization cap");
  };
  const visit = (v, depth) => {
    if (++operations > 15e5 || depth > 32)
      throw Error("Prepared contract depth/complexity");
    if (v === null || typeof v === "boolean" || typeof v === "number") {
      if (typeof v === "number" && !Number.isFinite(v))
        throw Error("Invalid numeric value.");
      charge(String(v).length);
      bytes += 8;
      return;
    }
    if (typeof v === "string") {
      charge(JSON.stringify(v).length);
      bytes += 64 + v.length * 2;
      return;
    }
    if (typeof v !== "object")
      throw Error("Unsupported prepared contract value");
    if (active.has(v)) throw Error("Cyclic prepared contract");
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)
      throw Error("Unsupported prepared contract object");
    active.add(v);
    const before = bytes, seen = owned.has(v);
    owned.add(v);
    if (Array.isArray(v)) {
      charge(2 + Math.max(0, v.length - 1));
      bytes += 64 + v.length * 16;
      for (const x of v) visit(x, depth + 1);
    } else {
      const keys = Object.keys(v);
      charge(2 + Math.max(0, keys.length - 1));
      bytes += 64;
      for (const key of keys) {
        if (["__proto__", "constructor", "prototype"].includes(key))
          throw Error("Unsupported field name.");
        charge(JSON.stringify(key).length + 1);
        bytes += 32 + key.length * 2;
        visit(v[key], depth + 1);
      }
    }
    if (seen) bytes = before + 8;
    active.delete(v);
  };
  visit(plan, 0);
  return { wireLength: chars, operations, bytes };
}
function encodePreparedPlacement(plan) {
  const cost = preparedStructure(plan), canonicalPlan = JSON.stringify(plan);
  if (canonicalPlan.length !== cost.wireLength)
    throw Error("Prepared serialization shape changed");
  return {
    version: 1,
    method: AREA_MAP_METHOD,
    identity: plan.identity,
    sourceDigest: plan.sourceDigest,
    contractDigest: plan.contractDigest,
    canonicalPlan
  };
}
function decodePreparedPlacement(envelope) {
  if (envelope.version !== 1 || envelope.method !== AREA_MAP_METHOD || typeof envelope.canonicalPlan !== "string" || envelope.canonicalPlan.length * 2 > 4 * 1024 * 1024)
    throw Error("Invalid prepared envelope");
  const plan = JSON.parse(envelope.canonicalPlan);
  preparedStructure(plan);
  if (plan.method !== envelope.method || plan.identity !== envelope.identity || plan.sourceDigest !== envelope.sourceDigest || plan.contractDigest !== envelope.contractDigest)
    throw Error("Prepared envelope content mismatch");
  return freeze(plan);
}
function pairLegal(a, z, gap, b) {
  b.tick(16);
  const ra = rectangle(a, a.body), rz = rectangle(z, z.body);
  return !polygonsOverlap(ra, rz) && ringDistance(ra, rz, b) >= gap - 1e-4;
}
var seat = (m) => ({
  key: m.seatKey,
  componentId: m.componentId,
  x: m.x,
  y: m.y,
  angle: m.angle,
  rowAngle: m.rowAngle,
  pinned: m.pinned,
  body: m.product.body
});
function constructMappedPlacement(plan, r) {
  const b = r.budget, poses = plan.immutableRecords.map(seat), warnings = [...plan.warnings];
  let candidates = 0, culled = 0, narrowRuns = 0;
  const narrowLines = [], broadMeshes = [], replayUnavailable = [];
  if (plan.narrowComponentIds.length && plan.map.fragments.some(
    (f) => f.role.startsWith("narrow") || f.role === "transition/junction"
  )) {
    r.memory.release("mapped samples poses and final serialization");
    r.memory.reserve(
      "fixed occupancy during narrow",
      poses.length * 1024 + 4096
    );
    const narrow = b.measure(
      "mapped-narrow",
      () => construct(
        {
          domains: plan.domains,
          body: plan.settings.body,
          T: plan.settings.T,
          E: plan.settings.E,
          G: plan.settings.G,
          sharedResources: r,
          narrowOnly: true,
          authorizedComponentIds: plan.narrowComponentIds,
          preparedInputs: plan.map.preparedNarrowInputs,
          pathAuthorized: (p, component) => placementRoleAt(plan.map, p, component, b)?.role !== "broad",
          assignedRole: (p, component) => {
            const role = placementRoleAt(plan.map, p, component, b)?.role;
            return role?.startsWith("narrow") || role === "transition/junction";
          }
        },
        poses
      )
    );
    for (const name of ["prep", "inventory", "construction", "audit"])
      b.counters["mappedNarrow_" + name] = narrow.timing?.[name] ?? 0;
    b.counters.mappedBodyMemoHits = narrow.bodyAuditMemo?.hits ?? 0;
    b.counters.mappedBodyMemoMisses = narrow.bodyAuditMemo?.misses ?? 0;
    narrowRuns = 1;
    if (narrow.failure || !narrow.originalAudit.valid || narrow.unvisited.length)
      throw Error(
        "Mapped narrow construction failed: " + (narrow.failure ?? narrow.originalAudit.issues?.[0] ?? narrow.unvisited[0]?.reason ?? "original physical audit")
      );
    if (plan.source.modules.length && narrow.unserved.length)
      throw Error(
        "Saved narrow replacement incomplete; original records retained: " + narrow.unserved[0].reason
      );
    if (narrow.unserved.length > 128)
      throw Error("capacity-exceeded: unavailable narrow portions");
    for (const issue of narrow.unserved)
      warnings.push(
        "Limited narrow placement: " + (issue.component ?? issue.key) + ": " + issue.reason + ". No physical impossibility or complete coverage is claimed."
      );
    r.memory.release("fixed occupancy during narrow");
    r.memory.reserve(
      "mapped samples poses and final serialization",
      8 * 1024 * 1024
    );
    let tracePoints = 0;
    for (const run of narrow.inventory.filter(
      (x) => x.kind === "ridge" && x.routeCertified
    )) {
      tracePoints += run.points.length;
      if (tracePoints > 2048)
        throw Error("capacity-exceeded: actual narrow trace");
      b.tick(run.points.length);
      narrowLines.push({
        key: run.key,
        componentId: run.component,
        points: run.points.map((p) => ({ x: p.x, y: p.y })),
        closed: !!run.closed,
        served: !!(run.owners.length && run.spans.every((s) => s.complete) && !narrow.unserved.some((issue) => issue.key === run.key)),
        ...!run.owners.length || narrow.unserved.some((issue) => issue.key === run.key) ? {
          reason: run.endAnchors.length < 2 ? "anchors-unresolved" : "whole-span-unresolved"
        } : {}
      });
    }
    for (const p of narrow.poses)
      if (!poses.some((s) => s.key === p.key))
        poses.push({ ...p, body: plan.settings.body });
  }
  let retainedTraceBytes = narrowLines.reduce(
    (n, line) => n + line.points.length * 256 + 512,
    0
  ), totalSites = 0, totalFaces = 0;
  b.tick(
    plan.immutableRecords.length * (plan.source.placementOrigins?.entries.length ?? 0) + 1
  );
  const hasRetainedBroad = plan.immutableRecords.some(
    (m) => plan.source.placementOrigins?.entries.some(
      (o) => o.id === m.id && o.role === "broad"
    )
  );
  const regions2 = plan.allowBroadConstruction || hasRetainedBroad ? broadRegions(plan.map, b) : [], regionGeometryBytes = regions2.reduce(
    (n, r2) => n + (r2.domain.outer.length + r2.domain.holes.reduce((m, h) => m + h.length, 0)) * 256 + 1024,
    0
  );
  for (const region of regions2) {
    const generating = plan.allowBroadConstruction && plan.authorizedComponentIds.includes(region.componentId), records = generating ? null : retainedBroadRecords(plan, region, b);
    if (!generating && !records) {
      if (plan.immutableRecords.some((m) => m.componentId === region.componentId))
        replayUnavailable.push(
          region.id + ": retained broad origin/settings do not prove this work area"
        );
      continue;
    }
    const d = plan.domains.find((d2) => d2.id === region.componentId);
    if (!d) throw Error("missing original broad domain");
    const keys = new Set(records?.map((m) => m.seatKey)), occupancy = generating ? poses : poses.filter((p) => !keys.has(p.key)), replayed = [], pendingMeshes = [];
    r.memory.reserve("broad work area Boolean scratch", 8 * 1024 * 1024);
    const work = b.measure(
      "broad-site-work-area",
      () => broadSiteWorkArea(region, d, plan.settings, occupancy, b)
    );
    r.memory.release("broad work area Boolean scratch");
    if (work.receipt.backoff) {
      const selected = work.receipt.attempts.at(-1);
      warnings.push(
        "Broad spacing guide relaxed to " + selected.inset.toFixed(1) + " mm perimeter inset and " + selected.radius.toFixed(1) + " mm transition radius. Physical body edge/gap limits are unchanged."
      );
    }
    if (work.receipt.empty)
      warnings.push(
        "Broad work area unavailable for " + region.id + "; no sites or triangles fabricated."
      );
    const bodyLegal = compileOriginalBodyLegal2(
      d,
      plan.settings.body,
      plan.settings.E,
      b
    ), memo = /* @__PURE__ */ new Map();
    const siteAllowed = (point) => {
      b.tick();
      const key = point.x + "," + point.y;
      if (memo.has(key)) return memo.get(key);
      const candidate = {
        ...point,
        key: "broad-site-witness",
        componentId: d.id,
        angle: 0,
        body: plan.settings.body
      };
      const legal = bodyLegal(candidate, b) && occupancy.every((p) => pairLegal(candidate, p, plan.settings.G, b));
      if (memo.size < 2048) memo.set(key, legal);
      return legal;
    };
    for (const piece of work.regions) {
      memo.clear();
      const mesh = b.measure(
        "broad-triangulation",
        () => distributeBroad(
          piece,
          plan.settings.T,
          b,
          retainedTraceBytes + regionGeometryBytes,
          void 0,
          siteAllowed,
          (a, z) => pairLegal(
            {
              ...a,
              key: "broad-seed-a",
              componentId: d.id,
              angle: 0,
              body: plan.settings.body
            },
            {
              ...z,
              key: "broad-seed-b",
              componentId: d.id,
              angle: 0,
              body: plan.settings.body
            },
            plan.settings.G,
            b
          ),
          {
            points: occupancy.filter(
              (p) => work.receipt.guideKeys.includes(p.key)
            ),
            bodyGap: (guide, point) => {
              const retained = occupancy.find((p) => p.key === guide.key);
              return ringDistance(
                rectangle(retained, retained.body ?? plan.settings.body),
                rectangle(
                  { ...point, angle: 0, key: "final-gap", componentId: d.id },
                  plan.settings.body
                ),
                b
              );
            },
            visible: (a, z) => {
              b.tick(
                d.outer.length + [...d.holes, ...d.obstacles ?? []].reduce(
                  (n, h) => n + h.length,
                  0
                )
              );
              return clearSegment4(a, z, d);
            }
          }
        )
      );
      if (!mesh.points.length)
        warnings.push(
          "Broad work area unavailable for " + piece.id + ": no whole-body-legal sites admitted; no coverage claimed."
        );
      totalSites += mesh.points.length;
      totalFaces += mesh.triangles.length;
      if (totalSites > 4096 || totalFaces > 8192)
        throw Error("capacity-exceeded: total triangular display");
      const outcomes = [];
      for (const [i, p] of mesh.points.entries()) {
        if (generating) candidates++;
        const existing = records?.find(
          (m) => m.x === p.x && m.y === p.y && m.angle === 0
        );
        b.tick(records?.length ?? 0);
        const s = {
          ...p,
          key: existing?.seatKey ?? AREA_MAP_METHOD + ":" + plan.contractDigest + ":" + piece.id + ":" + i,
          componentId: d.id,
          angle: 0,
          rowAngle: 0,
          pinned: false,
          body: plan.settings.body
        };
        let status = "kept";
        if (placementRoleAt(plan.map, p, d.id, b)?.role !== "broad")
          status = "outside broad authority";
        else if (!adaptiveBodyLegal2(s, plan.settings.body, d, plan.settings.E, b))
          status = "body/E";
        else if (!occupancy.every((z) => pairLegal(s, z, plan.settings.G, b)))
          status = "global G";
        if (status === "kept") {
          occupancy.push(s);
          if (!generating) replayed.push(s);
        } else if (generating) culled++;
        outcomes.push({ key: s.key, status });
        if (occupancy.length > 2048) throw Error("mapped seat cap");
      }
      pendingMeshes.push({
        ...mesh,
        authorityRegionId: region.id.slice(0, region.id.lastIndexOf(":")),
        outcomes,
        provenance: generating ? "generated" : "verified-retained",
        workArea: work.receipt
      });
      retainedTraceBytes += mesh.points.length * 512 + mesh.triangles.length * 128 + mesh.edges.length * 128 + (mesh.boundary.outer.length + mesh.boundary.holes.reduce((n, h) => n + h.length, 0)) * 128 + 4096;
      if (retainedTraceBytes > 2 * 1024 * 1024)
        throw Error("capacity-exceeded: actual triangular trace");
    }
    if (!generating && (replayed.length !== records.length || records.some((m) => !replayed.some((p) => sameBroadPose(m, p))))) {
      replayUnavailable.push(
        region.id + ": complete retained broad roster does not reproduce current work area"
      );
      continue;
    }
    broadMeshes.push(...pendingMeshes);
  }
  const trace = {
    limitations: warnings.filter(
      (w) => /^(Limited narrow placement|Broad spacing guide|Broad work area unavailable)/.test(
        w
      )
    ),
    version: 1,
    method: AREA_MAP_METHOD,
    identity: plan.identity,
    contractDigest: plan.contractDigest,
    mapDigest: plan.map.digest,
    poseDigest: poseTraceDigest(poses),
    broad: broadMeshes,
    narrow: narrowLines,
    retainedRecords: plan.immutableRecords.length,
    replayUnavailable
  };
  const traceCost = mappedTraceCopyCost(trace);
  b.tick(traceCost.operations);
  return {
    contractDigest: plan.contractDigest,
    poses,
    trace,
    diagnostics: { candidates, culled, narrowRuns, warnings }
  };
}
function poseTraceDigest(poses) {
  return engineeringDigest6(
    poses.map((s) => ({
      key: s.key,
      componentId: s.componentId,
      x: s.x,
      y: s.y,
      angle: s.angle,
      body: s.body ?? null,
      pinned: s.pinned ?? false,
      rowAngle: s.rowAngle ?? null
    }))
  );
}
function mappedTraceCopyCost(trace) {
  const cost = preparedStructure(trace);
  if (cost.wireLength * 2 > 512 * 1024 || cost.bytes > 2 * 1024 * 1024)
    throw Error("capacity-exceeded: actual placement trace");
  return {
    bytes: cost.bytes * 2 + cost.wireLength * 2,
    operations: cost.operations + cost.wireLength
  };
}
function assembleMappedPlacement(before, proposal, plan, currentIdentity, r) {
  const b = r.budget;
  b.beginAudit();
  b.tick();
  if (currentIdentity !== plan.identity || proposal.contractDigest !== plan.contractDigest || engineeringDigest6(before) !== plan.sourceDigest)
    throw Error("Stale prepared placement plan");
  if (plan.map.digest !== engineeringDigest6({
    fragments: plan.map.fragments,
    broadRegions: plan.map.broadRegions,
    preparedNarrowInputs: plan.map.preparedNarrowInputs,
    spatialLookup: plan.map.spatialLookup,
    unknownExpressions: plan.map.unknownExpressions
  }))
    throw Error("Prepared map contents changed");
  const partition = [
    ...plan.immutableRecords.map((m) => m.seatKey),
    ...plan.replaceableKeys
  ];
  if (partition.length !== before.modules.length || new Set(partition).size !== partition.length || before.modules.some((m) => !partition.includes(m.seatKey)))
    throw Error("Incomplete prepared record roster");
  if (engineeringDigest6({
    method: AREA_MAP_METHOD,
    broadSeedPolicy: "visible-boundary-candidates-v2",
    identity: plan.identity,
    mapDigest: plan.map.digest,
    sourceDigest: plan.sourceDigest,
    authorization: plan.authorizedComponentIds,
    settings: plan.settings,
    geometry: plan.domains,
    immutableRecords: plan.immutableRecords,
    replaceableKeys: plan.replaceableKeys,
    allowBroadConstruction: plan.allowBroadConstruction,
    legacyReplacementIds: plan.legacyReplacementIds,
    narrowReplacementIds: plan.narrowReplacementIds,
    narrowComponentIds: plan.narrowComponentIds
  }) !== plan.contractDigest)
    throw Error("Prepared plan changed");
  const expected = proposal.poses.filter(
    (p) => !plan.immutableRecords.some((m) => m.seatKey === p.key)
  );
  if (expected.length && !plan.allowBroadConstruction && plan.source.modules.length && !plan.narrowComponentIds.length)
    throw Error("Audit-only plan cannot generate bodies");
  for (const p of expected)
    if (!plan.authorizedComponentIds.includes(p.componentId) || ![
      "broad",
      ...plan.narrowComponentIds.includes(p.componentId) ? ["narrow/run", "narrow/terminal", "transition/junction"] : []
    ].includes(placementRoleAt(plan.map, p, p.componentId, b)?.role ?? "unknown") || placementRoleAt(plan.map, p, p.componentId, b)?.role === "broad" && (!plan.allowBroadConstruction || p.angle !== 0) || canonicalJSON3(p.body) !== canonicalJSON3(plan.settings.body))
      throw Error("Unauthorized mapped proposal");
  let serial = 0;
  const next = applySoftPitchReplacement(
    before,
    proposal.poses,
    plan.authorizedComponentIds,
    plan.identity,
    () => AREA_MAP_METHOD + ":record:" + plan.contractDigest + ":" + serial++,
    {
      method: AREA_MAP_METHOD,
      identity: plan.identity,
      immutableRecords: plan.immutableRecords,
      strands: plan.source.strands
    }
  );
  const originalIds = new Set(plan.immutableRecords.map((m) => m.id));
  next.modules = [
    ...plan.immutableRecords,
    ...next.modules.filter((m) => !originalIds.has(m.id))
  ];
  const entries = (before.placementOrigins?.entries ?? []).filter(
    (o) => next.modules.some((m) => m.id === o.id && m.seatKey === o.seatKey)
  );
  for (const m of next.modules.filter((m2) => !originalIds.has(m2.id))) {
    const region = placementRoleAt(plan.map, m, m.componentId, b);
    entries.push({
      id: m.id,
      seatKey: m.seatKey,
      role: region.role === "broad" ? "broad" : region.role === "transition/junction" ? "transition" : "narrow",
      regionId: region.id,
      mapDigest: plan.map.digest,
      recordDigest: engineeringDigest6(m)
    });
  }
  next.placementOrigins = { version: 1, entries };
  validateLightingIntent(next);
  b.beginAudit();
  const final = next.modules.map(seat), issues = [];
  for (const p of final) {
    const d = plan.domains.find((d2) => d2.id === p.componentId);
    if (!d || !adaptiveBodyLegal2(p, p.body, d, plan.settings.E, b))
      issues.push("assembled body invalid: " + p.key);
  }
  for (let i = 0; i < final.length; i++)
    for (let j = i + 1; j < final.length; j++)
      if (!pairLegal(final[i], final[j], plan.settings.G, b))
        issues.push("assembled gap invalid");
  if (issues.length) throw Error(issues.join("; "));
  return {
    intent: next,
    audit: { valid: true, issues },
    contractDigest: plan.contractDigest
  };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/mappedDocument.ts
function computeMappedDocument(request, identity, remainingMs, onPrepared) {
  const start = performance.now(), r = createPlacementResources(
    remainingMs,
    0,
    void 0,
    0,
    request.generationPolicy
  );
  try {
    r.memory.reserve(
      "production geometry and adapter conservative envelope",
      8 * 1024 * 1024
    );
    const editor = request.document.editors[request.mode], intent = placementSource(request);
    if (request.practical?.method !== AREA_MAP_METHOD || intent.metric?.version !== 3)
      throw Error("Explicit mapped method required");
    if (request.practical.seed === "regenerate" && (!request.practical.regenerateConsent || !request.practical.authorizedComponentIds?.length))
      throw Error("Explicit broad regeneration consent required");
    if ((request.practical.legacyReplacementIds?.length || request.practical.narrowReplacementIds?.length) && (request.practical.seed !== "regenerate" || !request.practical.regenerateConsent))
      throw Error("Legacy replacement requires explicit consent");
    const settings = resolveAdaptiveSettings(intent.metric, editor.sideDepth);
    if (settings.status !== "selected")
      throw Error("Mapped product settings unavailable");
    r.budget.tick();
    const snapshot = readPreparedLightingSnapshot(request) ?? (() => {
      const pipeline = buildProductionGeometry(
        request.document,
        request.mode
      ), entries = deriveCableEntries(
        request.document,
        request.mode,
        pipeline
      );
      return adaptLighting(
        pipeline,
        editor.sideDepth,
        intent.members,
        entries
      );
    })();
    r.memory.release("production geometry and adapter conservative envelope");
    r.memory.reserve(
      "retained production snapshot",
      snapshot.domains.reduce(
        (n, d) => n + [d.outer, ...d.holes, ...d.obstacles ?? []].reduce(
          (m, h2) => m + h2.length * 1024,
          0
        ),
        0
      ) + snapshot.finishedMembers.length * 2048 + ("targets" in snapshot ? snapshot.targets.length : 0) * 2048 + 65536
    );
    r.budget.tick(
      snapshot.domains.reduce(
        (n, d) => n + [d.outer, ...d.holes, ...d.obstacles ?? []].reduce(
          (m, h2) => m + h2.length * 64,
          0
        ),
        0
      )
    );
    const ids = request.practical.seed === "regenerate" ? request.practical.authorizedComponentIds : snapshot.domains.map((d) => d.id);
    if (ids.some((id) => !snapshot.domains.some((d) => d.id === id)))
      throw Error("Unknown mapped authorized component");
    let h = Math.max(
      1,
      Math.min(settings.product.body.width, settings.targetMm / 12)
    );
    const cellCount = () => snapshot.domains.reduce((n, d) => {
      const xs = d.outer.map((p) => p.x), ys = d.outer.map((p) => p.y);
      return n + (Math.ceil((Math.max(...xs) - Math.min(...xs)) / h) + 3) * (Math.ceil((Math.max(...ys) - Math.min(...ys)) / h) + 3);
    }, 0);
    while (cellCount() > 4096) {
      r.budget.tick();
      h *= 2;
      if (h > settings.targetMm / 2)
        throw Error("Mapped base-cell capacity exhausted");
    }
    const plan = r.budget.measure(
      "mapped-prepare",
      () => preparePlacementPlan(
        {
          identity: identity.inputDigest,
          domains: snapshot.domains,
          intent,
          settings: {
            body: settings.product.body,
            T: settings.targetMm,
            E: settings.edgeMm,
            G: settings.gapMm,
            h
          },
          authorizedComponentIds: ids,
          retainAll: !!intent.modules.length && request.practical.seed !== "regenerate",
          generateBroad: !request.practical.narrowReplacementIds?.length && (!intent.modules.length || request.practical.seed === "regenerate"),
          legacyReplacementIds: request.practical.legacyReplacementIds,
          narrowReplacementIds: request.practical.narrowReplacementIds
        },
        r
      )
    );
    const preparedEventStart = r.memory.events.length, preparedLive = r.memory.live;
    onPrepared(plan);
    const proposal = r.budget.measure(
      "mapped-construction",
      () => constructMappedPlacement(plan, r)
    );
    const assembled = r.budget.measure(
      "mapped-assembly",
      () => assembleMappedPlacement(intent, proposal, plan, identity.inputDigest, r)
    );
    const warnings = [
      "Triangulation-driven broad distribution is provisional software guidance; optical/manufacturing and regional acceptance remain unreviewed",
      ...proposal.diagnostics.warnings,
      ...plan.map.unknownExpressions.map(
        (x) => "Unknown original material retained: " + x.componentId
      )
    ];
    if (plan.map.fragments.some((f) => f.role === "unknown"))
      warnings.push("Unknown role fragments have no generation authority");
    const poses = proposal.poses, supported = poses.length > 0;
    if (!supported)
      warnings.push(
        "No authorized bodies could be generated; unknown material has no placement authority. No empty population can be applied."
      );
    const poseHash = engineeringDigest7(
      poses.map((s) => ({
        key: s.key,
        componentId: s.componentId,
        x: s.x,
        y: s.y,
        angle: s.angle,
        body: s.body,
        pinned: s.pinned ?? false,
        rowAngle: s.rowAngle ?? null
      }))
    );
    return {
      snapshot,
      mapped: {
        method: AREA_MAP_METHOD,
        ...proposal,
        auditOperations: r.budget.auditOperationsUsed,
        operations: r.budget.operations,
        ownedPeak: r.memory.peak,
        ownedPeakAfterPrepared: Math.max(
          preparedLive,
          ...r.memory.events.slice(preparedEventStart).map((e) => e.live ?? 0)
        )
      },
      practical: {
        policy: PRACTICAL_POLICY,
        digest: identity.inputDigest,
        poses,
        physical: supported ? "passed" : "incomplete",
        search: "limited",
        quality: "review",
        warnings,
        searchReceipt: {
          method: AREA_MAP_METHOD,
          contractDigest: plan.contractDigest,
          roleCounts: plan.map.fragments.reduce(
            (a, f) => ({ ...a, [f.role]: (a[f.role] ?? 0) + 1 }),
            {}
          ),
          diagnostics: proposal.diagnostics,
          operations: r.budget.operations,
          ownedPeak: r.memory.peak
        },
        auditReceipt: assembled.audit,
        poseTrace: {
          baseline: engineeringDigest7(intent.modules),
          returned: poseHash
        },
        phaseReceipt: {
          operations: r.budget.operations,
          workByStage: r.budget.workByStage,
          msByStage: r.budget.msByStage
        }
      },
      result: {
        density: null,
        seats: poses,
        strands: [],
        entries: [],
        power: assessPower(
          poses.map((s) => ({
            id: s.key,
            componentId: s.componentId,
            voltage: settings.product.voltage,
            nominalW: settings.product.nominalW,
            ratedW: null
          })),
          defaultSource()
        ),
        certificates: [],
        annotations: supported ? createAnnotations(
          snapshot.domains,
          poses,
          settings.product.body,
          [],
          [],
          Object.fromEntries(
            intent.modules.map((m) => [m.seatKey, m.label])
          )
        ) : null,
        harness: null,
        issues: warnings,
        status: supported ? "draft" : "blocked",
        optics: "unassessed",
        manufacturing: "unreviewed",
        candidateCount: proposal.diagnostics.candidates,
        operations: r.budget.operations,
        elapsedMs: performance.now() - start,
        policyKey: PRACTICAL_POLICY,
        searchPolicy: AREA_MAP_METHOD
      }
    };
  } catch (error) {
    Object.assign(error, {
      diagnostics: {
        revision: 2,
        remainingMs,
        totalMs: performance.now() - start,
        operations: r.budget.operations,
        ownedPeak: r.memory.peak,
        mappedPrepareMs: r.budget.msByStage["mapped-prepare"] ?? 0,
        mappedConstructionMs: r.budget.msByStage["mapped-construction"] ?? 0,
        mappedNarrowMs: r.budget.msByStage["mapped-narrow"] ?? 0,
        mappedAssemblyMs: r.budget.msByStage["mapped-assembly"] ?? 0,
        mappedNarrowPrepMs: r.budget.counters.mappedNarrow_prep ?? 0,
        mappedNarrowInventoryMs: r.budget.counters.mappedNarrow_inventory ?? 0,
        mappedNarrowConstructionMs: r.budget.counters.mappedNarrow_construction ?? 0,
        mappedNarrowAuditMs: r.budget.counters.mappedNarrow_audit ?? 0,
        mappedBodyMemoHits: r.budget.counters.mappedBodyMemoHits ?? 0,
        mappedBodyMemoMisses: r.budget.counters.mappedBodyMemoMisses ?? 0
      },
      mappedDiagnostics: {
        operations: r.budget.operations,
        stage: r.budget.stage,
        workByStage: r.budget.workByStage,
        ownedPeak: r.memory.peak,
        ownedLive: r.memory.live,
        memoryEvents: r.memory.events.slice(-12)
      }
    });
    throw error;
  } finally {
    r.memory.rollback();
  }
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalDocument.ts
import { PracticalBudget as PracticalBudget4 } from "../../src/lighting/metric/practicalBudget.js";
import { engineeringDigest as engineeringDigest9, canonicalJSON as canonicalJSON4 } from "../../src/lighting/digest.js";
import { metricProductSnapshot } from "../../src/lighting/metric/integration.js";
import { adaptLighting as adaptLighting2 } from "../../src/lighting/adapter.js";
import { resolveAdaptiveSettings as resolveAdaptiveSettings2 } from "../../src/lighting/metric/adaptiveSettings.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalRoute.ts
import { engineeringDigest as engineeringDigest8 } from "../../src/lighting/digest.js";

// ../reference/mapped-source/apps/editor/src/lighting/metric/distributionMemory.ts
import { DISTRIBUTION_LIMITS as DISTRIBUTION_LIMITS2 } from "../../src/lighting/metric/distributionPolicy.js";
var DistributionMemory = class {
  constructor(b, maximum = DISTRIBUTION_LIMITS2.bytes) {
    this.b = b;
    this.maximum = maximum;
    if (!Number.isSafeInteger(maximum) || maximum < 0 || maximum > DISTRIBUTION_LIMITS2.bytes)
      throw Error("invalid request memory ceiling");
  }
  b;
  maximum;
  live = 0;
  high = 0;
  records = /* @__PURE__ */ new Map();
  reserve(owner, bytes) {
    this.b.tick(this.records.has(owner) ? 2 : 4);
    if (!Number.isSafeInteger(bytes) || bytes < 0)
      throw Error("invalid memory reservation");
    const old = this.records.get(owner) ?? 0, increment = bytes - old;
    if (increment > this.maximum - this.live)
      throw Error("capacity-exceeded: request memory");
    this.records.set(owner, bytes);
    this.live += increment;
    this.high = Math.max(this.high, this.live);
  }
  release(owner, precharged = false) {
    if (!precharged) this.b.tick(2);
    const bytes = this.records.get(owner);
    if (bytes === void 0) throw Error("invalid memory owner release");
    this.records.delete(owner);
    this.live -= bytes;
  }
  checkpoint() {
    return new Set(this.records.keys());
  }
  rollback(checkpoint) {
    for (const [owner, bytes] of this.records)
      if (!checkpoint.has(owner)) {
        this.records.delete(owner);
        this.live -= bytes;
      }
  }
  get bytes() {
    return this.live;
  }
  get peakBytes() {
    return this.high;
  }
  get owners() {
    return this.records.size;
  }
};
var requests = /* @__PURE__ */ new WeakMap();
function requestMemory(b) {
  let ledger = requests.get(b);
  if (!ledger) {
    ledger = new DistributionMemory(b);
    requests.set(b, ledger);
    b.tick();
  }
  return ledger;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalService.ts
function preparePracticalService(domains, body, target, b) {
  let h = Math.max(target / 12, body.width);
  if (!Number.isFinite(h) || h > target / 2)
    throw Error("capacity-exceeded: practical initial pitch");
  const cells = (d) => {
    const xs = d.outer.map((p) => p.x), ys = d.outer.map((p) => p.y);
    return Math.ceil((Math.max(...xs) - Math.min(...xs)) / h) * Math.ceil((Math.max(...ys) - Math.min(...ys)) / h);
  };
  while (domains.reduce((n, d) => n + cells(d), 0) > 4096) {
    b.tick(domains.length);
    h *= 2;
    if (h > target / 2) throw Error("capacity-exceeded: practical coarse grid");
  }
  const owner = {};
  requestMemory(b).reserve(owner, 24 * 1024 * 1024);
  try {
    const remaining = {
      fragments: 8192,
      nodes: 8192,
      portals: 16384,
      retainedBytes: 0,
      peakTransient: 0,
      maximumBytes: 24 * 1024 * 1024
    };
    const components = domains.map(
      (d) => buildDistributionDemand(d, body.width, target, b, void 0, false, {
        pitch: h,
        cellCap: 4096,
        nodeCap: 8192,
        refinementLevels: 0,
        remaining
      })
    );
    if (components.reduce((n, c) => n + c.fragments.length, 0) > 8192)
      throw Error("capacity-exceeded: practical fragments");
    return {
      h,
      components,
      unknownArea: components.reduce(
        (n, c) => n + c.fragments.filter((f) => f.unassessed).reduce((n2, f) => n2 + f.area, 0),
        0
      ),
      dispose: () => requestMemory(b).release(owner, true)
    };
  } catch (error) {
    requestMemory(b).release(owner, true);
    throw error;
  }
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/distributionHeap.ts
var DistributionHeap = class {
  constructor(budget) {
    this.budget = budget;
    requestMemory(budget).reserve(this.owner, 512);
    this.items = [];
  }
  budget;
  items;
  owner = {};
  high = 0;
  dispose() {
    this.items.length = 0;
    requestMemory(this.budget).release(this.owner, true);
  }
  get size() {
    return this.items.length;
  }
  less(a, b) {
    this.budget.tick();
    return a.distance < b.distance || a.distance === b.distance && (a.source < b.source || a.source === b.source && a.node < b.node);
  }
  push(entry) {
    this.budget.tick();
    let i = this.items.length;
    if (i + 1 > this.high) {
      requestMemory(this.budget).reserve(this.owner, 512 + (i + 1) * 128);
      this.high = i + 1;
    }
    this.items.push(entry);
    while (i) {
      const p = i - 1 >>> 1;
      if (!this.less(entry, this.items[p])) break;
      this.budget.tick();
      this.items[i] = this.items[p];
      i = p;
    }
    this.items[i] = entry;
  }
  pop() {
    this.budget.tick();
    if (!this.items.length) return;
    const first = this.items[0], last = this.items.pop();
    if (this.items.length) {
      let i = 0;
      while (i * 2 + 1 < this.items.length) {
        let c = i * 2 + 1;
        if (c + 1 < this.items.length && this.less(this.items[c + 1], this.items[c]))
          c++;
        if (!this.less(this.items[c], last)) break;
        this.budget.tick();
        this.items[i] = this.items[c];
        i = c;
      }
      this.items[i] = last;
    }
    return first;
  }
};

// ../reference/mapped-source/apps/editor/src/lighting/metric/distributionScore.ts
import { distributionLoss, DISTRIBUTION_LIMITS as DISTRIBUTION_LIMITS3 } from "../../src/lighting/metric/distributionPolicy.js";
var seedCacheOwnership = /* @__PURE__ */ new WeakMap();
var seedBytes = (key, count) => 128 + key.length * 2 + count * 64;
var seedCacheNetworks = /* @__PURE__ */ new WeakMap();
var poseSourceKey = (seat2, body) => JSON.stringify([
  body.length,
  body.width,
  seat2.x,
  seat2.y,
  (seat2.angle % 180 + 180) % 180
]);
var fieldProvenance = /* @__PURE__ */ new WeakMap();
var sourcePoseIdentity = (seats) => JSON.stringify(seats.map((s) => [s.key, s.componentId, s.x, s.y, s.angle]));
function sealFields(fields, body, uncapped, b) {
  const distances = fields.distances, labels = fields.labels, seats = Object.freeze(fields.seats), result = Object.freeze({
    ...fields,
    seats,
    get distances() {
      b.tick(distances.length);
      return distances.slice();
    },
    get labels() {
      b.tick(labels.length);
      return labels.slice();
    }
  });
  fieldProvenance.set(result, {
    body: JSON.stringify([body.length, body.width]),
    poses: sourcePoseIdentity(seats),
    network: fields.network,
    rank: fields.rank,
    uncapped,
    distances,
    labels
  });
  b.tick(2);
  requestMemory(b).reserve(
    result,
    distances.byteLength + labels.byteLength + seats.length * 256 + 512
  );
  return result;
}
function sourceDistance(fields, index) {
  const owned = fieldProvenance.get(fields);
  if (!owned) throw Error("untrusted source buffers");
  return owned.distances[index];
}
function sourceLabel(fields, index) {
  const owned = fieldProvenance.get(fields);
  if (!owned) throw Error("untrusted source buffers");
  return owned.labels[index];
}
function serviceNetwork(graph, b) {
  const nodes = [], mapping = new Int32Array(graph.nodes.length).fill(-1), fragmentNodes = new Int32Array(graph.fragments.length).fill(-1), cells = /* @__PURE__ */ new Map();
  b.tick(mapping.length + fragmentNodes.length);
  let nx = 0, ny = 0;
  for (const [fragment, f] of graph.fragments.entries()) {
    b.tick();
    if (f.node < 0) continue;
    const id = nodes.length;
    mapping[f.node] = id;
    fragmentNodes[fragment] = id;
    nodes.push({ point: f.point, fragment, edges: [] });
    const x = Math.floor((f.point.x - graph.index.origin.x) / graph.h), y = Math.floor((f.point.y - graph.index.origin.y) / graph.h), key = x + ":" + y;
    let ids = cells.get(key);
    if (!ids) {
      ids = [];
      cells.set(key, ids);
    }
    ids.push(id);
    nx = Math.max(nx, x + 1);
    ny = Math.max(ny, y + 1);
  }
  for (const n of graph.nodes) {
    b.tick();
    if (n.fragment !== null) continue;
    if (n.edges.length !== 2)
      throw Error("quality-unresolved: unsupported portal degree");
    const a = mapping[n.edges[0].to], c = mapping[n.edges[1].to];
    if (a < 0 || c < 0)
      throw Error("quality-unresolved: unassessed portal endpoint");
    const distance3 = n.edges[0].distance + n.edges[1].distance;
    nodes[a].edges.push({
      to: c,
      distance: distance3,
      via: n.point,
      portalWidth: n.portalWidth ?? 0
    });
    nodes[c].edges.push({
      to: a,
      distance: distance3,
      via: n.point,
      portalWidth: n.portalWidth ?? 0
    });
  }
  if (nodes.length * 128 + nodes.reduce((n, p) => n + p.edges.length, 0) * 80 > DISTRIBUTION_LIMITS3.bytes)
    throw Error("capacity-exceeded: service network");
  return { nodes, fragmentNodes, cells, nx, ny, graph };
}
function projection(point, seat2, body) {
  const a = seat2.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = point.x - seat2.x, dy = point.y - seat2.y, x = Math.max(-body.length / 2, Math.min(body.length / 2, dx * c + dy * s)), y = Math.max(-body.width / 2, Math.min(body.width / 2, -dx * s + dy * c)), p = { x: seat2.x + x * c - y * s, y: seat2.y + x * s + y * c };
  return { point: p, distance: Math.hypot(point.x - p.x, point.y - p.y) };
}
function sourceSeeds(network, seat2, body, b, admitSeed) {
  const { graph } = network, a = seat2.angle * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), rx = c * body.length / 2 + s * body.width / 2 + 2 * graph.h, ry = s * body.length / 2 + c * body.width / 2 + 2 * graph.h, ox = graph.index.origin.x, oy = graph.index.origin.y, x0 = Math.max(0, Math.floor((seat2.x - rx - ox) / graph.h) - 1), x1 = Math.min(network.nx - 1, Math.ceil((seat2.x + rx - ox) / graph.h) + 1), y0 = Math.max(0, Math.floor((seat2.y - ry - oy) / graph.h) - 1), y1 = Math.min(network.ny - 1, Math.ceil((seat2.y + ry - oy) / graph.h) + 1), seeds = [], local = (p) => ({ x: p.x - ox, y: p.y - oy });
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      b.tick();
      for (const node of network.cells.get(x + ":" + y) ?? []) {
        b.tick(3);
        const n = network.nodes[node], p = projection(n.point, seat2, body);
        let distance3 = Infinity;
        if (p.distance === 0) distance3 = 0;
        else if (p.distance <= 2 * graph.h && graph.index.index.materialSegment(local(n.point), local(p.point)))
          distance3 = p.distance;
        if (!Number.isFinite(distance3))
          for (const edge of n.edges) {
            b.tick();
            const q = projection(edge.via, seat2, body);
            if (q.distance <= 2 * graph.h && graph.index.index.materialSegment(local(edge.via), local(q.point)))
              distance3 = Math.min(
                distance3,
                q.distance + Math.hypot(n.point.x - edge.via.x, n.point.y - edge.via.y)
              );
          }
        if (Number.isFinite(distance3)) {
          admitSeed?.(seeds.length + 1);
          seeds.push({ node, distance: distance3 });
        }
      }
    }
  return seeds;
}
function constructMaterialFields(network, inputSeats, body, b, rank = 4, maxDistance = Infinity, seedCache) {
  if (seedCache) {
    const owner = seedCacheNetworks.get(seedCache);
    if (owner && owner !== network)
      throw Error("quality-unresolved: cross-network source cache");
    seedCacheNetworks.set(seedCache, network);
  }
  if (rank < 1 || rank > 12) throw Error("invalid field rank");
  const seats = inputSeats.map((s) => Object.freeze({ ...s })).sort((a, c) => a.key.localeCompare(c.key)), size = network.nodes.length * rank;
  if (size * 24 > DISTRIBUTION_LIMITS3.bytes)
    throw Error("capacity-exceeded: source fields");
  const distances = new Float64Array(size).fill(Infinity), labels = new Int32Array(size).fill(-1), tentative = new Float64Array(size).fill(Infinity), pendingLabels = new Int32Array(size).fill(-1), heap = new DistributionHeap(b);
  try {
    b.tick(size * 4);
    const offer = (node, source, distance3) => {
      if (distance3 > maxDistance) return;
      const base = node * rank;
      let known = -1;
      for (let k = 0; k < rank; k++) {
        b.tick();
        if (labels[base + k] === source) return;
        if (pendingLabels[base + k] === source) known = k;
      }
      if (known >= 0) {
        if (tentative[base + known] <= distance3) return;
        for (let k = known; k < rank - 1; k++) {
          b.tick();
          tentative[base + k] = tentative[base + k + 1];
          pendingLabels[base + k] = pendingLabels[base + k + 1];
        }
        tentative[base + rank - 1] = Infinity;
        pendingLabels[base + rank - 1] = -1;
      } else if (distance3 > tentative[base + rank - 1] || distance3 === tentative[base + rank - 1] && pendingLabels[base + rank - 1] >= 0 && source >= pendingLabels[base + rank - 1])
        return;
      let slot = rank - 1;
      while (slot > 0 && (distance3 < tentative[base + slot - 1] || distance3 === tentative[base + slot - 1] && source < pendingLabels[base + slot - 1])) {
        b.tick();
        tentative[base + slot] = tentative[base + slot - 1];
        pendingLabels[base + slot] = pendingLabels[base + slot - 1];
        slot--;
      }
      tentative[base + slot] = distance3;
      pendingLabels[base + slot] = source;
      heap.push({ node, source, distance: distance3 });
    };
    for (const [source, seat2] of seats.entries()) {
      const key = poseSourceKey(seat2, body);
      let seeds = seedCache?.get(key);
      if (!seeds) {
        if (seedCache) {
          if (seedCache.size >= 2048)
            throw Error("capacity-exceeded: source attachment cache");
          const own = seedCacheOwnership.get(seedCache), owner = {};
          requestMemory(b).reserve(owner, seedBytes(key, 0));
          own.entries.set(key, { owner });
          seeds = sourceSeeds(
            network,
            seat2,
            body,
            b,
            (count) => requestMemory(b).reserve(owner, seedBytes(key, count))
          );
          seedCache.set(key, seeds);
          own.entries.get(key).seeds = seeds;
          own.entries.get(key).count = seeds.length;
        } else seeds = sourceSeeds(network, seat2, body, b);
      }
      for (const seed of seeds) {
        b.tick();
        offer(seed.node, source, seed.distance);
      }
    }
    while (heap.size) {
      const e = heap.pop();
      if (e.distance > maxDistance) break;
      const base = e.node * rank;
      let valid = false, already = false;
      for (let k = 0; k < rank; k++) {
        b.tick();
        if (labels[base + k] === e.source) already = true;
        if (pendingLabels[base + k] === e.source && tentative[base + k] === e.distance)
          valid = true;
      }
      if (!valid || already) continue;
      let slot = rank - 1;
      while (slot > 0 && (e.distance < distances[base + slot - 1] || e.distance === distances[base + slot - 1] && e.source < labels[base + slot - 1])) {
        b.tick();
        distances[base + slot] = distances[base + slot - 1];
        labels[base + slot] = labels[base + slot - 1];
        slot--;
      }
      distances[base + slot] = e.distance;
      labels[base + slot] = e.source;
      for (const edge of network.nodes[e.node].edges) {
        b.tick();
        offer(edge.to, e.source, e.distance + edge.distance);
      }
    }
    const result = { rank, distances, labels, seats, network, seedCache };
    return sealFields(result, body, maxDistance === Infinity, b);
  } finally {
    heap.dispose();
  }
}
function disposeSourceFields(fields, b, precharged = false) {
  if (!fieldProvenance.has(fields))
    throw Error("invalid source field disposal");
  requestMemory(b).release(fields, precharged);
  fieldProvenance.delete(fields);
}
function materialFields(network, inputSeats, body, b, rank = 4, maxDistance = Infinity, seedCache) {
  const memory = requestMemory(b), checkpoint = memory.checkpoint(), scratch = {}, size = network.nodes.length * rank;
  const keys = new Set(seedCache?.keys()), priorNetwork = seedCache ? seedCacheNetworks.get(seedCache) : void 0;
  let own = seedCache ? seedCacheOwnership.get(seedCache) : void 0;
  const priorOwnership = own;
  const priorOwners = new Set(own?.entries.keys());
  try {
    if (seedCache) {
      if (own && own.budget !== b)
        throw Error("invalid source cache request owner");
      if (priorNetwork && priorNetwork !== network)
        throw Error("quality-unresolved: cross-network source cache");
      if (seedCache.size > 2048)
        throw Error("capacity-exceeded: source attachment cache");
      if (!own) {
        own = { budget: b, entries: /* @__PURE__ */ new Map() };
        seedCacheOwnership.set(seedCache, own);
      }
      for (const [key, seeds] of seedCache) {
        const entry = own.entries.get(key);
        if (entry) {
          if (entry.seeds !== seeds || entry.count !== seeds.length)
            throw Error("invalid source cache mutation");
        } else {
          const owner = {};
          memory.reserve(owner, seedBytes(key, seeds.length));
          own.entries.set(key, { owner, seeds, count: seeds.length });
        }
      }
    }
    memory.reserve(
      scratch,
      size * 24 + inputSeats.length * 256 + 512 + network.nodes.length * 128 + 4096
    );
    return constructMaterialFields(
      network,
      inputSeats,
      body,
      b,
      rank,
      maxDistance,
      seedCache
    );
  } catch (error) {
    if (seedCache) {
      for (const key of seedCache.keys())
        if (!keys.has(key)) seedCache.delete(key);
      if (own) {
        for (const key of own.entries.keys())
          if (!priorOwners.has(key)) own.entries.delete(key);
      }
      if (!priorOwnership) seedCacheOwnership.delete(seedCache);
      if (priorNetwork) seedCacheNetworks.set(seedCache, priorNetwork);
      else seedCacheNetworks.delete(seedCache);
    }
    memory.rollback(checkpoint);
    throw error;
  } finally {
    if (memory.checkpoint().has(scratch)) memory.release(scratch, true);
  }
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/distributionCrowding.ts
function materialCrowding(fields, body, target, b, weights) {
  if (fields.rank < 2)
    throw Error("quality-unresolved: nearest-two crowding fields required");
  const { network } = fields, { graph } = network;
  if (weights && weights.length !== graph.fragments.length)
    throw Error("quality-unresolved: crowding weights");
  const memory = requestMemory(b), scratch = {};
  memory.reserve(
    scratch,
    4096 + graph.fragments.length * 512 + network.nodes.length * 128
  );
  try {
    const shared = /* @__PURE__ */ new Map();
    for (const [i, f] of graph.fragments.entries()) {
      b.tick();
      const node = network.fragmentNodes[i];
      if (node < 0) continue;
      const offset = node * fields.rank, a = sourceLabel(fields, offset), c = sourceLabel(fields, offset + 1);
      if (a < 0 || c < 0 || Math.abs(
        sourceDistance(fields, offset) - sourceDistance(fields, offset + 1)
      ) >= target / 8)
        continue;
      const lo = Math.min(a, c), hi = Math.max(a, c), key = lo + ":" + hi, entry = shared.get(key) ?? { a: lo, b: hi, weight: 0 };
      entry.weight += weights?.[i] ?? f.area / graph.area;
      shared.set(key, entry);
    }
    const cache = /* @__PURE__ */ new Map(), pairs = [];
    let C = 0;
    try {
      for (const pair of [...shared.values()].sort(
        (a, c) => a.a - c.a || a.b - c.b
      )) {
        let source = cache.get(pair.a);
        if (!source) {
          for (const old of cache.values()) disposeSourceFields(old, b, true);
          cache.clear();
          source = materialFields(
            network,
            [fields.seats[pair.a]],
            body,
            b,
            1,
            target / 2,
            fields.seedCache
          );
          cache.set(pair.a, source);
        }
        let distance3 = Infinity;
        for (const seed of fields.seedCache?.get(
          poseSourceKey(fields.seats[pair.b], body)
        ) ?? sourceSeeds(network, fields.seats[pair.b], body, b)) {
          b.tick();
          distance3 = Math.min(
            distance3,
            sourceDistance(source, seed.node) + seed.distance
          );
        }
        const withinReference = distance3 < target / 2, penalty = withinReference ? (1 - 2 * distance3 / target) ** 2 * pair.weight : 0;
        C += penalty;
        pairs.push({
          a: fields.seats[pair.a].key,
          b: fields.seats[pair.b].key,
          sharedWeight: pair.weight,
          distanceMm: Number.isFinite(distance3) ? distance3 : null,
          withinReference,
          penalty
        });
      }
    } finally {
      for (const source of cache.values()) disposeSourceFields(source, b, true);
    }
    return { C: Math.min(1, C), pairs };
  } finally {
    memory.release(scratch, true);
  }
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalScore.ts
function practicalComponentModel(graph, b) {
  const memory = requestMemory(b), owner = {};
  memory.reserve(
    owner,
    8192 + graph.nodes.length * 804 + graph.fragments.length * 516
  );
  try {
    const network = serviceNetwork(graph, b), regions2 = new Int32Array(network.nodes.length).fill(-1);
    let regionCount = 0;
    for (let node = 0; node < regions2.length; node++) {
      if (regions2[node] >= 0) continue;
      const pending = [node];
      regions2[node] = regionCount;
      while (pending.length) {
        b.tick();
        const current = pending.pop();
        for (const edge of network.nodes[current].edges) {
          b.tick();
          if (regions2[edge.to] < 0) {
            regions2[edge.to] = regionCount;
            pending.push(edge.to);
          }
        }
      }
      regionCount++;
    }
    return {
      graph,
      network,
      regions: regions2,
      regionCount,
      dispose: () => memory.release(owner, true)
    };
  } catch (error) {
    memory.release(owner, true);
    throw error;
  }
}
function evaluatePracticalComponent(model, poses, body, target, b) {
  if (poses.some(
    (s) => s.body && (s.body.length !== body.length || s.body.width !== body.width)
  ))
    throw Error("practical mixed-body service unavailable");
  const memory = requestMemory(b), scratch = {};
  memory.reserve(
    scratch,
    4096 + model.graph.fragments.length * 256 + poses.length * 256 + model.regionCount * 16
  );
  let fields;
  try {
    fields = materialFields(model.network, poses, body, b, 2);
    let loss = 0, unreachable = 0, unknown = 0, area2 = 0;
    const observations = [], removalCosts = /* @__PURE__ */ new Map(), regionU = new Array(model.regionCount).fill(0);
    try {
      for (const [i, f] of model.graph.fragments.entries()) {
        b.tick();
        area2 += f.area;
        const node = model.network.fragmentNodes[i];
        if (node < 0 || f.unassessed) {
          unknown += f.area;
          continue;
        }
        const d = sourceDistance(fields, node * fields.rank);
        if (!Number.isFinite(d)) {
          unreachable += f.area;
          regionU[model.regions[node]] += f.area;
          observations.push({
            point: f.point,
            deficit: Infinity,
            source: -1,
            removalCost: Infinity
          });
          continue;
        }
        const deficit = f.area * (d / target) ** 2, source = sourceLabel(fields, node * fields.rank), second = sourceDistance(fields, node * fields.rank + 1), removalCost = Number.isFinite(second) ? f.area * ((second / target) ** 2 - (d / target) ** 2) : Infinity;
        loss += deficit;
        observations.push({ point: f.point, deficit, source, removalCost });
        const key = fields.seats[source]?.key;
        if (key)
          removalCosts.set(key, (removalCosts.get(key) ?? 0) + removalCost);
      }
      if (![loss, area2, unknown, unreachable].every(Number.isFinite))
        throw Error("invalid practical metrics");
      observations.sort((a, c) => {
        b.tick();
        return c.deficit - a.deficit || a.point.x - c.point.x || a.point.y - c.point.y;
      });
      const anchors = [];
      for (const observation of observations) {
        b.tick();
        if (anchors.length >= 8) break;
        if (anchors.every(
          (a) => Math.hypot(
            a.point.x - observation.point.x,
            a.point.y - observation.point.y
          ) >= Math.max(model.graph.h, target / 3)
        )) {
          const local = {
            x: observation.point.x - model.graph.index.origin.x,
            y: observation.point.y - model.graph.index.origin.y
          };
          anchors.push({
            ...observation,
            angle: model.graph.index.nearest(local).angle
          });
        }
      }
      const crowding = materialCrowding(fields, body, target, b);
      return {
        regionU,
        crowding: crowding.C,
        crowdingPairs: crowding.pairs,
        anchors,
        removalCosts: [...removalCosts],
        loss: area2 ? loss / area2 : 0,
        U: area2 ? unreachable / area2 : 0,
        area: area2,
        unknownArea: unknown
      };
    } finally {
      if (fields) disposeSourceFields(fields, b, true);
    }
  } finally {
    memory.release(scratch, true);
  }
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalCandidates.ts
function practicalCandidates(seed, h, b, observations = [], removalCosts = /* @__PURE__ */ new Map()) {
  const groups = [...new Set(seed.map((s) => s.componentId))].sort().map(
    (id) => seed.filter((s) => s.componentId === id && !s.pinned).sort((a, c) => {
      b.tick();
      return (removalCosts.get(a.key) ?? Infinity) - (removalCosts.get(c.key) ?? Infinity) || a.x - c.x || a.y - c.y || a.key.localeCompare(c.key);
    }).slice(0, 2)
  ), result = [], seen = /* @__PURE__ */ new Set();
  let raw = 0;
  const offsets = [
    [h, 0, 0],
    [-h, 0, 0],
    [0, h, 0],
    [0, -h, 0],
    [0, 0, 15],
    [0, 0, -15]
  ];
  for (let round = 0; round < 24; round++)
    for (const group of groups) {
      if (result.length >= 256 || raw >= 2048) return result;
      const slot = round < 3 ? 0 : Math.floor((round - 3) / 3) % Math.max(1, group.length), seat2 = group[slot];
      if (!seat2) continue;
      b.tick();
      raw++;
      const [dx, dy, da] = offsets[round % offsets.length], anchors = observations.filter(
        (o) => o.componentId === seat2.componentId
      ), anchor = anchors[round % Math.min(3, Math.max(1, anchors.length))], pose = round < 18 && anchor ? {
        ...seat2,
        x: anchor.point.x,
        y: anchor.point.y,
        angle: (anchor.angle ?? seat2.angle) + (round < 3 ? 0 : [0, 90, 30, -30, 15, -15][Math.floor((round - 3) / 3) % 6])
      } : {
        ...seat2,
        x: seat2.x + dx,
        y: seat2.y + dy,
        angle: seat2.angle + da
      }, key = JSON.stringify([
        pose.componentId,
        pose.key,
        Math.round(pose.x * 1e6),
        Math.round(pose.y * 1e6),
        Math.round((pose.angle % 180 + 180) % 180 * 1e6)
      ]);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(pose);
      }
    }
  return result;
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalSweep.ts
import { PracticalPhaseStop } from "../../src/lighting/metric/practicalBudget.js";
import { adaptiveBodyLegal as adaptiveBodyLegal3, adaptivePairLegal as adaptivePairLegal3 } from "../../src/lighting/metric/adaptiveAudit.js";
function practicalSameCountSweep(domains, seed, body, edge, gap, candidates, b, evaluate, lockedKeys = []) {
  if (candidates.length > 256) throw Error("practical pose cap");
  let poses = seed.map((s) => ({ ...s })), score = evaluate(poses);
  const baseline = { ...score };
  const admissionRejected = [];
  const declarations = [];
  let admissionLimited = false;
  try {
    for (const c of candidates) {
      if (declarations.length >= 24) break;
      let candidate = { ...c }, index = seed.findIndex(
        (s) => s.key === c.key && s.componentId === c.componentId
      );
      const domain = domains.find((d) => d.id === c.componentId);
      if (index < 0 || seed[index].pinned || lockedKeys.includes(seed[index].key) || !domain || !adaptiveBodyLegal3(c, body, domain, edge, b)) {
        admissionRejected.push({
          key: c.key,
          reason: "original-body-or-locked"
        });
        continue;
      }
      const blockers = seed.filter(
        (s, i) => i !== index && !adaptivePairLegal3(c, s, body, gap, b)
      );
      if (blockers.length === 1 && !blockers[0].pinned && !lockedKeys.includes(blockers[0].key) && blockers[0].componentId === c.componentId) {
        const blocker = blockers[0];
        candidate = { ...blocker, x: c.x, y: c.y, angle: c.angle };
        index = seed.findIndex((s) => s.key === blocker.key);
      } else if (blockers.length) {
        admissionRejected.push({
          key: c.key,
          reason: "multiple-or-locked-blockers"
        });
        continue;
      }
      if (seed.some(
        (s, i) => i !== index && !adaptivePairLegal3(candidate, s, body, gap, b)
      )) {
        admissionRejected.push({
          key: candidate.key,
          reason: "replacement-global-gap"
        });
        continue;
      }
      declarations.push(candidate);
    }
  } catch (error) {
    if (!(error instanceof PracticalPhaseStop)) throw error;
    admissionLimited = true;
  }
  let accepted = 0, completed = 0;
  const decisions = [];
  let limited = admissionLimited;
  for (const c of admissionLimited ? [] : declarations) {
    try {
      b.tick();
      const index = poses.findIndex(
        (s) => s.key === c.key && s.componentId === c.componentId
      );
      if (index < 0 || poses[index].pinned) {
        decisions.push({
          key: c.key,
          angle: c.angle,
          reason: "locked-or-missing"
        });
        completed++;
        continue;
      }
      const domain = domains.find((d) => d.id === c.componentId);
      if (!domain || !adaptiveBodyLegal3(c, body, domain, edge, b) || poses.some(
        (s, i) => i !== index && !adaptivePairLegal3(c, s, body, gap, b)
      )) {
        decisions.push({
          key: c.key,
          angle: c.angle,
          reason: "original-body-or-occupancy"
        });
        completed++;
        continue;
      }
      const trial = poses.map(
        (s, i) => i === index ? { ...s, x: c.x, y: c.y, angle: c.angle } : s
      ), next = evaluate(trial);
      const currentObjective = score.loss + 0.1 * (score.crowding ?? 0), nextObjective = next.loss + 0.1 * (next.crowding ?? 0), epsilon = Math.max(1e-8, 1e-4 * Math.abs(currentObjective));
      if (!(next.regionU ?? []).some(
        (u, i) => u > (score.regionU?.[i] ?? 0) + 1e-8
      ) && Number.isFinite(nextObjective) && (next.U < score.U - 1e-4 || next.U <= score.U && nextObjective < currentObjective - epsilon)) {
        poses = trial;
        score = next;
        accepted++;
        decisions.push({ key: c.key, angle: c.angle, reason: "accepted" });
      } else
        decisions.push({
          key: c.key,
          angle: c.angle,
          reason: "regional-or-objective-rejection"
        });
      completed++;
    } catch (error) {
      if (!(error instanceof PracticalPhaseStop)) throw error;
      limited = true;
      break;
    }
  }
  return {
    poses,
    baseline,
    score,
    limited,
    admissionRejected,
    decisions,
    declarations,
    accepted,
    planned: declarations.length,
    completed
  };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalRoute.ts
import { auditAdaptiveBodies as auditAdaptiveBodies2 } from "../../src/lighting/metric/adaptiveAudit.js";
import { PracticalBudget as PracticalBudget3, PracticalPhaseStop as PracticalPhaseStop2 } from "../../src/lighting/metric/practicalBudget.js";
function auditPracticalSeed(input) {
  if (input.policy !== PRACTICAL_POLICY)
    throw Error("explicit practical opt-in required");
  if (!input.poses.length)
    throw Error("practical seed unavailable: no authored bodies");
  const b = input.budget ?? new PracticalBudget3(input.remainingMs, input.operationCap);
  if (!input.budget) b.setPhase(4e6);
  const poses = input.poses.map((s) => ({
    ...s,
    ...s.body ? { body: { ...s.body } } : {}
  }));
  const initial = b.measure(
    "practical-seed-safety",
    () => auditAdaptiveBodies2(
      input.domains,
      poses,
      input.body,
      input.edgeMm,
      input.gapMm,
      b
    )
  );
  if (!initial.valid)
    return {
      policy: PRACTICAL_POLICY,
      digest: input.digest,
      poses,
      physical: "failed",
      search: "unavailable",
      quality: "review",
      warnings: initial.issues,
      operations: b.operations
    };
  let service, searchReceipt;
  const models = [], memory = requestMemory(b), cacheOwner = {};
  let cacheOwned = false;
  try {
    if (input.improve && input.targetMm) {
      b.setPhase(6e6);
      service = preparePracticalService(
        input.domains,
        input.body,
        input.targetMm,
        b
      );
      let evaluations = 0;
      memory.reserve(
        cacheOwner,
        4096 + 25 * (4096 + 8192 * 16 + Math.max(
          0,
          ...service.components.map((c) => c.fragments.length)
        ) * 512 + input.poses.length * 768 + 8 * 256) + input.poses.length * 256 + 32 * 128
      );
      cacheOwned = true;
      const metricCache = /* @__PURE__ */ new Map();
      for (const c of service.components)
        models.push(practicalComponentModel(c, b));
      const evaluate = (current) => {
        const values = models.map((model) => {
          const own = current.filter(
            (s) => s.componentId === model.graph.componentId
          ), key = JSON.stringify([
            model.graph.componentId,
            own.map((s) => [s.key, s.x, s.y, s.angle])
          ]);
          const cached = metricCache.get(key);
          if (cached) return cached;
          if (evaluations >= 25)
            throw new PracticalPhaseStop2(
              "practical component evaluation allowance"
            );
          evaluations++;
          const value = evaluatePracticalComponent(
            model,
            own,
            input.body,
            input.targetMm,
            b
          );
          metricCache.set(key, value);
          return value;
        }), area2 = values.reduce((n, v) => n + v.area, 0);
        return {
          regionU: values.flatMap((v) => v.regionU),
          crowding: area2 ? values.reduce((n, v) => n + v.crowding * v.area, 0) / area2 : 0,
          loss: area2 ? values.reduce((n, v) => n + v.loss * v.area, 0) / area2 : 0,
          U: area2 ? values.reduce((n, v) => n + v.U * v.area, 0) / area2 : 0
        };
      };
      evaluate(poses);
      const removalCosts = /* @__PURE__ */ new Map();
      for (const value of metricCache.values())
        for (const [key, cost] of value.removalCosts)
          removalCosts.set(key, cost);
      const observations = models.flatMap((model) => {
        const own = poses.filter(
          (s) => s.componentId === model.graph.componentId
        ), key = JSON.stringify([
          model.graph.componentId,
          own.map((s) => [s.key, s.x, s.y, s.angle])
        ]);
        return (metricCache.get(key)?.anchors ?? []).map((a) => ({
          componentId: model.graph.componentId,
          point: a.point,
          angle: a.angle
        }));
      }).slice(0, 32);
      b.setPhase(3e6);
      const candidates = practicalCandidates(
        poses.filter((s) => !input.lockedKeys?.includes(s.key)),
        service.h,
        b,
        observations,
        removalCosts
      );
      b.setPhase(6e6);
      const result = practicalSameCountSweep(
        input.domains,
        poses,
        input.body,
        input.edgeMm,
        input.gapMm,
        candidates,
        b,
        evaluate,
        input.lockedKeys
      );
      poses.splice(0, poses.length, ...result.poses);
      searchReceipt = result;
    }
  } catch (error) {
    if (!(error instanceof PracticalPhaseStop2)) throw error;
    searchReceipt = { limited: true, reason: error.message };
  } finally {
    if (cacheOwned) memory.release(cacheOwner, true);
    for (const model of models) model.dispose();
    service?.dispose();
  }
  b.beginAudit();
  const audit = b.measure(
    "practical-final-original-audit",
    () => auditAdaptiveBodies2(
      input.domains,
      poses,
      input.body,
      input.edgeMm,
      input.gapMm,
      b
    )
  );
  const receipt = searchReceipt;
  const search = receipt ? receipt.limited ? "limited" : "complete" : "unavailable";
  const quality = search === "complete" ? receipt?.accepted ? "improved" : "unchanged" : "review";
  return {
    policy: PRACTICAL_POLICY,
    digest: input.digest,
    poses,
    physical: audit.valid ? "passed" : "failed",
    search,
    quality,
    warnings: [
      ...search === "complete" ? [
        "Approximate distribution estimate; optics and regional review unverified"
      ] : ["Distribution estimate limited or unavailable; manual review"],
      ...audit.issues
    ],
    searchReceipt,
    auditReceipt: audit,
    poseTrace: {
      baseline: engineeringDigest8(
        input.poses.map((s) => ({
          key: s.key,
          componentId: s.componentId,
          x: s.x,
          y: s.y,
          angle: s.angle,
          body: s.body ?? input.body,
          pinned: s.pinned ?? false,
          rowAngle: s.rowAngle ?? null
        }))
      ),
      returned: engineeringDigest8(
        poses.map((s) => ({
          key: s.key,
          componentId: s.componentId,
          x: s.x,
          y: s.y,
          angle: s.angle,
          body: s.body ?? input.body,
          pinned: s.pinned ?? false,
          rowAngle: s.rowAngle ?? null
        }))
      )
    },
    phaseReceipt: {
      operations: b.operations,
      workByStage: b.workByStage,
      msByStage: b.msByStage
    }
  };
}

// ../reference/mapped-source/apps/editor/src/lighting/metric/practicalDocument.ts
import { createAnnotations as createAnnotations2 } from "../../src/lighting/annotations.js";
import { assessPower as assessPower2, defaultSource as defaultSource2 } from "../../src/lighting/power.js";
function computePracticalDocument(request, identity, remainingMs, onPrepared) {
  if (request.practical?.method === "area-map-triangulated-broad-v1") {
    if (!onPrepared)
      throw Error("Mapped route requires prepared contract callback");
    return computeMappedDocument(request, identity, remainingMs, onPrepared);
  }
  const start = performance.now(), editor = request.document.editors[request.mode], intent = editor.lighting;
  if (request.practical?.policy !== PRACTICAL_POLICY || intent.metric?.version !== 3)
    throw Error("explicit practical adaptive job required");
  if (request.practical.seed === "regenerate" && (!request.practical.regenerateConsent || !request.practical.authorizedComponentIds?.length))
    throw Error("Explicit component regeneration consent required");
  const settings = resolveAdaptiveSettings2(intent.metric, editor.sideDepth);
  if (settings.status !== "selected")
    throw Error("practical product settings unavailable");
  const snapshot = readPreparedLightingSnapshot(request) ?? (() => {
    const pipeline = buildProductionGeometry(
      request.document,
      request.mode
    );
    const entries = deriveCableEntries(
      request.document,
      request.mode,
      pipeline
    );
    return adaptLighting2(
      pipeline,
      editor.sideDepth,
      intent.members,
      entries
    );
  })(), poses = intent.modules.map((m) => ({
    key: m.seatKey,
    componentId: m.componentId,
    x: m.x,
    y: m.y,
    angle: m.angle,
    rowAngle: m.rowAngle,
    pinned: m.pinned,
    body: m.product.body
  }));
  if (intent.modules.some(
    (m) => canonicalJSON4(m.product) !== canonicalJSON4(metricProductSnapshot(settings.product))
  ))
    throw Error("practical saved product mismatch");
  const sharedBudget = new PracticalBudget4(
    remainingMs - (performance.now() - start),
    request.operationCap
  );
  const seedIssues = [];
  let freshSoft = null;
  const regenerating = request.practical.seed === "regenerate";
  if (regenerating) {
    if (intent.metric.manualLayout)
      throw Error("Manual layout regeneration blocked");
    const selected = new Set(request.practical.authorizedComponentIds);
    if ([...selected].some((id) => !snapshot.domains.some((d) => d.id === id)))
      throw Error("Unknown regeneration component");
    const retained = poses.filter(
      (s) => s.pinned || !selected.has(s.componentId) || intent.modules.some(
        (m) => m.seatKey === s.key && intent.strands.some(
          (strand) => (strand.locked || intent.connection === "manual") && strand.moduleIds.includes(m.id)
        )
      )
    );
    poses.splice(0, poses.length, ...retained);
  }
  if (regenerating || !poses.length && !intent.metric.manualLayout) {
    freshSoft = construct(
      {
        domains: snapshot.domains,
        body: settings.product.body,
        T: settings.targetMm,
        E: settings.edgeMm,
        G: settings.gapMm,
        geometryBuildMs: 8e3 - remainingMs + performance.now() - start,
        authorizedComponentIds: regenerating ? request.practical.authorizedComponentIds : void 0
      },
      poses
    );
    poses.splice(
      0,
      poses.length,
      ...freshSoft.poses.map((s) => ({ ...s, body: settings.product.body }))
    );
    if (freshSoft.failure || !freshSoft.originalAudit.valid)
      throw Object.assign(
        Error(
          "Soft pitch original audit or construction failed: " + freshSoft.failure
        ),
        {
          diagnostics: {
            revision: 1,
            remainingMs,
            preConstructorMs: performance.now() - start - freshSoft.totalMs,
            totalMs: freshSoft.totalMs,
            operations: freshSoft.operations,
            prepMs: freshSoft.timing.prep ?? 0,
            inventoryMs: freshSoft.timing.inventory ?? 0,
            constructionMs: freshSoft.timing.construction ?? 0,
            auditMs: freshSoft.timing.audit ?? 0,
            prepOps: freshSoft.stageOperations.prep ?? 0,
            inventoryOps: freshSoft.stageOperations.inventory ?? 0,
            constructionOps: freshSoft.stageOperations.constructionAndOwnership ?? 0,
            auditOps: freshSoft.stageOperations.audit ?? 0,
            ownedPeak: freshSoft.ownedMemory.peak,
            ownedCleanup: freshSoft.ownedMemory.liveAfterCleanup
          }
        }
      );
  }
  const practical = freshSoft ? {
    policy: PRACTICAL_POLICY,
    digest: identity.inputDigest,
    poses,
    physical: "passed",
    search: "limited",
    quality: "review",
    warnings: [
      "Soft centre spacing is approximate; unresolved end/shape gaps require manual review"
    ],
    searchReceipt: freshSoft,
    auditReceipt: freshSoft.originalAudit,
    poseTrace: {
      baseline: engineeringDigest9([]),
      returned: engineeringDigest9(
        poses.map((s) => ({
          key: s.key,
          componentId: s.componentId,
          x: s.x,
          y: s.y,
          angle: s.angle,
          body: s.body,
          pinned: s.pinned ?? false,
          rowAngle: s.rowAngle ?? null
        }))
      )
    },
    phaseReceipt: {
      operations: freshSoft.operations,
      workByStage: {},
      msByStage: {}
    }
  } : auditPracticalSeed({
    budget: sharedBudget,
    policy: PRACTICAL_POLICY,
    digest: identity.inputDigest,
    domains: snapshot.domains,
    poses,
    body: settings.product.body,
    edgeMm: settings.edgeMm,
    gapMm: settings.gapMm,
    targetMm: settings.targetMm,
    improve: false,
    lockedKeys: intent.metric.manualLayout ? poses.map((s) => s.key) : poses.filter(
      (s) => s.pinned || intent.modules.some(
        (m) => m.seatKey === s.key && intent.strands.some(
          (strand) => (strand.locked || intent.connection === "manual") && strand.moduleIds.includes(m.id)
        )
      )
    ).map((s) => s.key),
    remainingMs: remainingMs - (performance.now() - start),
    operationCap: request.operationCap
  });
  if (seedIssues.length) {
    practical.search = "limited";
    practical.quality = "review";
    practical.warnings.push(
      ...seedIssues.map((issue) => "Automatic seed: " + issue)
    );
  }
  if (snapshot.domains.some(
    (d) => !practical.poses.some((p) => p.componentId === d.id)
  )) {
    practical.search = "limited";
    practical.quality = "review";
    practical.warnings.push(
      "Automatic seed incomplete: one or more mountable components remain unpopulated; manual review required"
    );
  }
  const seats = practical.poses, passed = practical.physical === "passed";
  return {
    snapshot,
    practical,
    result: {
      density: null,
      seats,
      strands: [],
      entries: [],
      power: assessPower2(
        seats.map((s) => ({
          id: s.key,
          componentId: s.componentId,
          voltage: settings.product.voltage,
          nominalW: settings.product.nominalW,
          ratedW: null
        })),
        defaultSource2()
      ),
      certificates: [],
      annotations: passed ? createAnnotations2(
        snapshot.domains,
        seats,
        settings.product.body,
        [],
        [],
        Object.fromEntries(intent.modules.map((m) => [m.seatKey, m.label]))
      ) : null,
      harness: null,
      issues: practical.warnings,
      status: passed ? "draft" : "blocked",
      optics: "unassessed",
      manufacturing: "unreviewed",
      candidateCount: 0,
      operations: "phaseReceipt" in practical ? practical.phaseReceipt.operations : practical.operations,
      elapsedMs: performance.now() - start,
      policyKey: PRACTICAL_POLICY,
      searchPolicy: PRACTICAL_POLICY
    }
  };
}
export {
  assembleMappedPlacement,
  computePracticalDocument,
  createPlacementResources,
  decodePreparedPlacement,
  encodePreparedPlacement,
  wholeLayoutSeed
};
