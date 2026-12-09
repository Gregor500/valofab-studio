// Original Valofab entry validation, supplied with the shared current geometry.
const scopedFormingExclusion = () => false;
import { nativeMaterialClearance } from './native/clearance.js';
import { hasCurves } from './native/model.js';
const buildProductionGeometry = () => {
  throw Error('A current Backing geometry model is required.');
};
import { engineeringDigest } from './digest.js';
import { backingComponentId } from './identity.js';
import { distanceSegment, inside, rectangle } from '../lighting/geometry.js';
const ENTRY_HOLE_POLICY = 'backing-through-inner-mm-v2-led-off';
import { backingComponentId as backingComponentId2 } from './identity.js';
const finite = n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e5;
function entryGeometrySettings(settings) {
  return settings ? { enabled: settings.enabled, holes: settings.holes.map(({ confirmationDigest: _c, ...h }) => h) } : { enabled: false, holes: [] };
}
function entryObstacleRing(h) {
  const n = 64, r = (Math.max(h.diameterMm, h.installationDiameterMm ?? h.diameterMm) / 2 + h.clearanceMm) / Math.cos(Math.PI / n) + 1e-7;
  return Array.from({ length: n }, (_, i) => ({ x: h.x + r * Math.cos((2 * Math.PI * i) / n), y: h.y + r * Math.sin((2 * Math.PI * i) / n) }));
}
function deriveBackingEntries(document, mode, pipeline) {
  const e = document.editors[mode], settings = e.backingEntries;
  const issues = [], holes = [];
  const issue = (holeId, code) => {
    if (!issues.some(i => i.holeId === holeId && i.code === code)) issues.push({ holeId, code });
  };
  if (!settings?.enabled) return { enabled: false, holes, issues, digest: engineeringDigest({ policy: ENTRY_HOLE_POLICY, enabled: false }), confirmed: true, face: 'inner-mounting' };
  const p = pipeline ?? buildProductionGeometry(document, mode);
  const components = p.backing.map(element => ({ id: backingComponentId(p, element), element }));
  let operations = 0;
  const tick = (n = 1) => {
    operations += n;
    if (operations > 4e6) throw new Error('entry-validation-budget');
  };
  const validRing = ring => ring.length >= 3 && ring.every(v => finite(v.x) && finite(v.y));
  const edgeDistance = (point, ring) => {
    let d = Infinity;
    for (let i = 0; i < ring.length; i++) {
      tick();
      d = Math.min(d, distanceSegment(point, ring[i], ring[(i + 1) % ring.length]));
    }
    return d;
  };
  const touches = (point, r, ring) => {
    tick(ring.length);
    return inside(point, ring) || edgeDistance(point, ring) <= r + 1e-7;
  };
  const clearInside = (point, r, ring) => {
    tick(ring.length);
    return inside(point, ring) && edgeDistance(point, ring) > r + 1e-7;
  };
  try {
    if (settings.holes.length > 32) issue(null, 'entry-hole-count-exceeds-32');
    if (!settings.holes.length) issue(null, 'add-explicit-entry-hole');
    const ids = /* @__PURE__ */ new Set();
    for (const h of settings.holes.slice(0, 32)) {
      if (ids.has(h.id)) issue(h.id, 'duplicate-entry-id');
      ids.add(h.id);
      if (typeof h.id !== 'string' || !h.id || h.id.length > 256 || typeof h.componentId !== 'string' || !h.componentId || h.componentId.length > 1024) issue(h.id, 'select-backing-component');
      if (!finite(h.x) || !finite(h.y) || !finite(h.diameterMm) || h.diameterMm <= 0 || h.diameterMm / 2 <= 0 || !finite(h.clearanceMm) || h.clearanceMm < 0) {
        issue(h.id, 'supply-finite-centre-diameter-clearance');
        continue;
      }
      if (h.installationDiameterMm !== null && (!finite(h.installationDiameterMm) || h.installationDiameterMm < h.diameterMm)) {
        issue(h.id, 'installation-envelope-smaller-than-bore-or-invalid');
        continue;
      }
      if (typeof h.installationUnknown !== 'boolean' || (h.installationDiameterMm === null && !h.installationUnknown)) issue(h.id, 'supply-installation-envelope-or-declare-unknown');
      holes.push({ id: h.id, componentId: h.componentId, x: h.x, y: h.y, diameterMm: h.diameterMm, clearanceMm: h.clearanceMm, installationDiameterMm: h.installationDiameterMm, installationUnknown: h.installationUnknown });
    }
    const rings = components.flatMap(({ element }) => [element.perimeter.polygon.points, ...element.holes.map(h => h.polygon.points), ...(element.rearFrame?.outerOutline ?? []).map(r => r.points), ...(element.rearFrame?.innerOutline ?? []).map(r => r.points)]);
    if (rings.reduce((n, r) => n + r.length, 0) > 1e5 || rings.some(r => !validRing(r))) issue(null, 'uncertain-or-excessive-finished-material');
    if (e.lighting.enabled && e.lighting.modules.length > 5e3) issue(null, 'entry-led-workload-exceeded');
    if (p.document.diagnostics.some(d => d.severity === 'error' && !scopedFormingExclusion(d, 'backing-led-shop'))) issue(null, 'finished-geometry-errors');
    if (e.manualRearFrameLines.length && !p.backing.some(b => b.rearFrame?.outerOutline.length)) issue(null, 'rear-support-material-unresolved');
    if (!issues.some(i => i.holeId === null))
      for (const h of holes) {
        const matches = components.filter(c => c.id === h.componentId);
        if (matches.length !== 1) {
          issue(h.id, 'backing-component-missing-or-ambiguous');
          continue;
        }
        const b = matches[0].element, r = Math.max(h.diameterMm, h.installationDiameterMm ?? h.diameterMm) / 2 + h.clearanceMm;
        if ([b.perimeter, ...b.holes].some(hasCurves)) {
          try {
            const native = nativeMaterialClearance(b).disk(h, r);
            if (native.status !== 'verified') issue(h.id, 'native-boundary-clearance-unverified');
          } catch {
            issue(h.id, 'native-boundary-clearance-unverified');
          }
        } else {
          if (!clearInside(h, r, b.perimeter.polygon.points)) issue(h.id, 'outside-material-or-edge-clearance');
          if (b.holes.some(c => touches(h, r, c.polygon.points))) issue(h.id, 'cutout-collision-or-clearance');
        }
        if ((b.mountingHoles ?? []).some(m => Math.hypot(m.x - h.x, m.y - h.y) <= r + 1.5 + 1e-7)) issue(h.id, 'mounting-hole-collision-or-clearance');
        for (const { element } of components) {
          const support = element.rearFrame;
          if (!support) continue;
          if (support.innerOutline.length && support.outerOutline.length !== 1) issue(h.id, 'rear-support-void-ownership-uncertain');
          else if (support.outerOutline.some(o => touches(h, r, o.points)) && !support.innerOutline.some(v => clearInside(h, r, v.points))) issue(h.id, 'rear-support-material-collision');
        }
        for (const m of (e.lighting.enabled ? e.lighting.modules : []).slice(0, 5e3)) {
          tick();
          const body = m.product.body;
          if (!body || ![m.x, m.y, m.angle, body.length, body.width].every(finite) || body.length <= 0 || body.width <= 0) {
            issue(h.id, 'led-body-envelope-unknown');
            continue;
          }
          if (touches(h, r, rectangle({ key: m.seatKey, componentId: m.componentId, x: m.x, y: m.y, angle: m.angle }, body))) issue(h.id, 'led-body-collision');
        }
        const source = e.lighting.source;
        if (e.lighting.enabled && source.location === 'internal') {
          const v = source.envelope;
          if (!v) issue(h.id, 'internal-source-envelope-unknown');
          else if (![v.x, v.y, v.width, v.height].every(finite) || v.width <= 0 || v.height <= 0) issue(h.id, 'internal-source-envelope-invalid');
          else if (
            touches(h, r, [
              { x: v.x, y: v.y },
              { x: v.x + v.width, y: v.y },
              { x: v.x + v.width, y: v.y + v.height },
              { x: v.x, y: v.y + v.height },
            ])
          )
            issue(h.id, 'source-equipment-envelope-collision');
        }
      }
    for (let i = 0; i < holes.length; i++)
      for (let j = i + 1; j < holes.length; j++) {
        const a = holes[i], b = holes[j];
        const radius = (Math.max(a.diameterMm, a.installationDiameterMm ?? a.diameterMm) + Math.max(b.diameterMm, b.installationDiameterMm ?? b.diameterMm)) / 2 + Math.max(a.clearanceMm, b.clearanceMm);
        if (Math.hypot(a.x - b.x, a.y - b.y) <= radius + 1e-7) {
          issue(a.id, 'entry-hole-overlap-or-clearance');
          issue(b.id, 'entry-hole-overlap-or-clearance');
        }
      }
  } catch {
    issue(null, 'entry-validation-budget-or-uncertainty');
  }
  let digest = '';
  try {
    const { acceptedDigest: _accepted, entries, ...lighting } = e.lighting;
    digest = engineeringDigest({
      policy: ENTRY_HOLE_POLICY,
      jobId: document.id,
      mode,
      face: 'inner-mounting',
      settings: entryGeometrySettings(settings),
      components: components.map(({ id, element }) => ({ id, element })),
      lighting: { ...lighting, entries: entries.map(({ approvalDigest: _a, ...entry }) => entry) },
      depth: e.sideDepth,
    });
  } catch {
    issue(null, 'entry-input-identity-invalid');
  }
  const model = { enabled: true, holes, issues, digest, confirmed: !!digest && !issues.length && settings.holes.every(h => h.confirmationDigest === digest), face: 'inner-mounting' };
  for (const h of holes) Object.freeze(h);
  for (const i of issues) Object.freeze(i);
  Object.freeze(holes);
  Object.freeze(issues);
  return Object.freeze(model);
}
export { ENTRY_HOLE_POLICY, backingComponentId2 as backingComponentId, deriveBackingEntries, entryGeometrySettings, entryObstacleRing };
