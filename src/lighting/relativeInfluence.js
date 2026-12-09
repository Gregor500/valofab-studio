// Original Valofab illustrative display/reference model; no physical qualification.
import { relativeMemoryReceipt, RELATIVE_DISPLAY_BYTES } from './relativeInfluenceMemory.js';
import { inside } from './geometry.js';
import { InfluenceUnavailable, planInfluenceRaster } from './influencePreview.js';
function relativeInfluence(r, h, angle = 120) {
  if (!Number.isFinite(h) || h <= 0) throw new InfluenceUnavailable('invalid-optical-gap');
  if (!Number.isFinite(r) || r < 0) throw new InfluenceUnavailable('invalid-lateral-distance');
  if (!Number.isFinite(angle) || angle <= 0 || angle >= 180) throw new InfluenceUnavailable('invalid-beam-angle');
  const cosine = Math.cos((angle * Math.PI) / 360);
  const m = -Math.LN2 / Math.log(cosine);
  if (!Number.isFinite(m)) throw new InfluenceUnavailable('angle-not-representable');
  if (r === 0) return 1;
  const logRatio = Math.log(r) - Math.log(h);
  const logSquaredDistance = logRatio > 350 ? 2 * logRatio : Math.log1p(Math.exp(2 * logRatio));
  const value = Math.exp((-(m + 3) / 2) * logSquaredDistance);
  if (!Number.isFinite(value)) throw new InfluenceUnavailable('field-not-representable');
  return value;
}
async function computeRelativeField(input) {
  const now = input.now ?? (() => performance.now()), start = now();
  let slice = start, operations = 0, characters = 0;
  const check = () => {
    if (input.signal?.aborted) throw new InfluenceUnavailable('cancelled');
    if (input.isCurrent && !input.isCurrent()) throw new InfluenceUnavailable('stale');
    if (now() - start > 1e3) throw new InfluenceUnavailable('deadline');
  };
  check();
  const retainedBytes = input.retainedBytes ?? 0;
  if (!Number.isSafeInteger(retainedBytes) || retainedBytes < 0) throw new InfluenceUnavailable('invalid-retained-reservation');
  relativeInfluence(0, input.h, input.beamAngleDeg ?? 120);
  const admitted = planInfluenceRaster(input.targets, input.seats);
  const requestedQuality = input.requestedQuality ?? 'balanced';
  const viewport = input.viewport;
  if (viewport && (![viewport.x, viewport.y, viewport.width, viewport.height, viewport.pixelWidth, viewport.pixelHeight, viewport.dpr].every(Number.isFinite) || [viewport.width, viewport.height, viewport.pixelWidth, viewport.pixelHeight, viewport.dpr].some(n => n <= 0)))
    throw new InfluenceUnavailable('invalid-viewport');
  const pixels = { coarse: 16, balanced: 8, fine: 4 }[requestedQuality];
  if (!pixels) throw new InfluenceUnavailable('invalid-quality');
  const requestedPitchMm = viewport ? Math.max(viewport.width / (viewport.pixelWidth * viewport.dpr), viewport.height / (viewport.pixelHeight * viewport.dpr)) * pixels : Math.max(...admitted.components.map(p => Math.max(p.cellWidthMm, p.cellHeightMm)));
  if (!Number.isFinite(requestedPitchMm) || requestedPitchMm <= 0) throw new InfluenceUnavailable('sampling-not-representable');
  const componentsPlan = admitted.components.map((p, index) => {
    const bounds = viewport ? { minX: Math.max(p.bounds.minX, viewport.x), minY: Math.max(p.bounds.minY, viewport.y), maxX: Math.min(p.bounds.maxX, viewport.x + viewport.width), maxY: Math.min(p.bounds.maxY, viewport.y + viewport.height) } : p.bounds;
    const visible = bounds.maxX > bounds.minX && bounds.maxY > bounds.minY;
    return { ...p, index, bounds, width: visible ? Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / requestedPitchMm)) : 0, height: visible ? Math.max(1, Math.ceil((bounds.maxY - bounds.minY) / requestedPitchMm)) : 0 };
  });
  const totalRequested = componentsPlan.reduce((n, p) => n + p.width * p.height, 0);
  if (!Number.isFinite(totalRequested)) throw new InfluenceUnavailable('sampling-not-representable');
  const sampleBudget = { coarse: 512, balanced: 2048, fine: 4096 }[requestedQuality];
  const costs = componentsPlan.map(p => {
    const domain = input.targets[p.index];
    return domain.outer.length + domain.holes.reduce((n, h) => n + h.length, 0) + input.seats.filter(s => s.componentId === p.componentId).length + 1;
  });
  const totals = () => componentsPlan.reduce((sum, p, i) => ({ samples: sum.samples + p.width * p.height, work: sum.work + p.width * p.height * costs[i] }), { samples: 0, work: 0 });
  const minimumWork = componentsPlan.reduce((n, p, i) => n + (p.width ? costs[i] : 0), 0);
  if (componentsPlan.filter(p => p.width).length > sampleBudget || minimumWork > 14e5) throw new InfluenceUnavailable('minimum-sampling-work-cap');
  let actual = totals();
  for (let attempt = 0; actual.samples > sampleBudget || actual.work > 14e5; attempt++) {
    check();
    if (attempt >= 64) throw new InfluenceUnavailable('sampling-plan-cap');
    const reduction = Math.max(2, Math.sqrt(Math.max(actual.samples / sampleBudget, actual.work / 14e5)));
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
  const baseMemory = relativeMemoryReceipt(input, plan.totalSamples, 0, retainedBytes);
  const memory = () => ({
    ...baseMemory,
    fragmentBytes: baseMemory.fragmentBytes + characters * 2,
    frameBytes: baseMemory.frameBytes + characters * 2,
    messageBytes: baseMemory.messageBytes + characters * 4,
    domBytes: baseMemory.domBytes + characters * 10,
    totalBytes: baseMemory.totalBytes + characters * 18,
  });
  if (memory().totalBytes > RELATIVE_DISPLAY_BYTES) throw new InfluenceUnavailable('display-memory-cap');
  const components = [];
  let pitchMm = 0;
  for (const p of plan.components) {
    const domain = input.targets[p.index], sources = input.seats.filter(s => s.componentId === p.componentId);
    const parts = [];
    const pitch = Math.min(p.cellWidthMm, p.cellHeightMm);
    pitchMm = Math.max(pitchMm, p.cellWidthMm, p.cellHeightMm);
    for (let row = 0; row < p.height; row++)
      for (let col = 0; col < p.width; col++) {
        check();
        if (now() - slice >= 6) {
          await (input.yieldTask?.() ?? new Promise(resolve => setTimeout(resolve, 0)));
          check();
          slice = now();
        }
        const point = { x: p.bounds.minX + (col + 0.5) * p.cellWidthMm, y: p.bounds.minY + (row + 0.5) * p.cellHeightMm };
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x === p.bounds.minX || point.y === p.bounds.minY) throw new InfluenceUnavailable('sampling-not-representable');
        operations += domain.outer.length + domain.holes.reduce((n, h) => n + h.length, 0) + 1;
        if (!inside(point, domain.outer) || domain.holes.some(h => inside(point, h))) continue;
        let sum = 0;
        for (const source of sources) {
          operations++;
          sum += relativeInfluence(Math.hypot(point.x - source.x, point.y - source.y), input.h, input.beamAngleDeg ?? 120);
          if ((operations & 255) === 0) check();
        }
        if (operations > 15e5) throw new InfluenceUnavailable('work-cap');
        const radius = 0.45 * pitch * Math.sqrt(sum / (1 + sum));
        if (!radius) continue;
        const x = point.x - radius, y = point.y, diameter = radius * 2;
        if (![x, y, diameter].every(Number.isFinite) || x === point.x) throw new InfluenceUnavailable('display-not-representable');
        const part = 'M' + x + ',' + y + 'a' + radius + ',' + radius + ' 0 1,0 ' + diameter + ',0a' + radius + ',' + radius + ' 0 1,0 ' + -diameter + ',0';
        characters += part.length;
        if (memory().totalBytes > RELATIVE_DISPLAY_BYTES) throw new InfluenceUnavailable('display-memory-cap');
        parts.push(part);
      }
    components.push({ componentId: p.componentId, minX: p.bounds.minX, minY: p.bounds.minY, path: parts.join('') });
  }
  check();
  return {
    identity: input.identity,
    renderToken: input.renderToken,
    scope: viewport ? 'viewport' : 'whole-face',
    requestedQuality,
    requestedPitchMm,
    degraded: pitchMm > requestedPitchMm * 1.01,
    h: input.h,
    pitchMm,
    components,
    model: 'relative-lambertian-v2',
    sourceCount: input.seats.length,
    samples: plan.totalSamples,
    operations,
    peakBytes: memory().totalBytes,
    memory: memory(),
    elapsedMs: now() - start,
    quality:
      (viewport ? 'Complete visible viewport' : 'Complete whole face') +
      '; requested ' +
      requestedQuality +
      ', effective pitch ' +
      pitchMm.toPrecision(4) +
      ' mm. ' +
      (pitchMm > requestedPitchMm * 1.01 ? 'Resource-limited coarser sampling; zoom in, choose lower quality or cancel. ' : '') +
      'Small features and narrow peaks may be unresolved.',
  };
}
export { computeRelativeField, relativeInfluence };
