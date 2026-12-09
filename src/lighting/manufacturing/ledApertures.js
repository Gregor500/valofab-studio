// Original Valofab manufacturing contracts and predicates; current geometry is injected.

import { validateLedApertureRequestFields, LED_MOUNT_APERTURE_LIMIT } from '../../project/ledApertureSettings.js';
import { deriveBackingEntries } from '../../geometry/entries.js';
import { backingComponentId, backingContourDigest } from '../../geometry/identity.js';
import { nativeMaterialClearance } from '../../geometry/native/clearance.js';
import { hasCurves } from '../../geometry/native/model.js';
import { scopedFormingExclusion } from './requiredPipeline.js';
import { distanceSegment, inside, rectangle } from '../geometry.js';
import { canonicalJSON, engineeringDigest } from '../digest.js';

export function deriveLedApertures(document, mode, request, modules, pipeline, manualEntries, budget) {
  validateLedApertureRequestFields(request);
  const editor = document.editors[mode];
  const model = { policy: 'explicit-backing-apertures-v1', validation: 'complete', workUsed: 0, enabled: false, face: 'inner-mounting', holes: [], suspended: [], references: [], findings: [], notApplicable: [], digest: '' };
  let work = 0;
  const tick = (n = 1) => {
    if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid aperture work charge');
    work += n;
    budget?.tick(n);
    if (work > 4000000) throw Error('aperture-validation-budget');
  };
  const findingKeys = new Set();
  const issue = (family, sourceId, code, status = 'conflict', holeId = null) => {
    const identity = JSON.stringify([family, sourceId, code, holeId]);
    if (!findingKeys.has(identity)) {
      findingKeys.add(identity);
      model.findings.push({ family, sourceId, holeId, code, status, reason: code.replaceAll('-', ' ') });
    }
  };
  const issueHole = (h, code) => issue(h.family, h.sourceId, code, 'conflict', h.id);
  const commonIssue = code => {
    model.validation = 'unavailable';
    if (request.mounting && editor.lighting.enabled) issue('mounting', 'backing', code);
    if (request.cable) issue('cable', 'backing', code);
  };
  const finite = n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100000;
  const key = (family, sourceId, componentId, operation, pointKey) => ['led-apertures-v1', family, sourceId, componentId, 'inner-mounting', operation, pointKey].map(encodeURIComponent).join('/');
  const add = hole => {
    tick();
    if (![hole.x, hole.y].every(finite)) {
      issueHole(hole, 'aperture-world-coordinate-out-of-range');
      return;
    }
    (hole.activity === 'independent' || editor.lighting.enabled ? model.holes : model.suspended).push(hole);
  };
  const manual = manualEntries ?? deriveBackingEntries(document, mode, pipeline);
  const componentRows = [];
  try {
    if (modules.length > 2048 || new Set(modules.map(m => m.id)).size !== modules.length) throw Error('aperture-module-membership-or-capacity');
    tick(modules.length);
    if (editor.lighting.modules.length > 5000) throw Error('aperture-current-module-capacity');
    const currentModules = new Map();
    for (const module of editor.lighting.modules) {
      tick();
      const rows = currentModules.get(module.id) ?? [];
      rows.push(module);
      currentModules.set(module.id, rows);
    }
    if (request.mounting) {
      const recipes = new Map((request.mountingRecipes ?? []).map(r => [r.productKey, r]));
      for (const module of modules) {
        tick();
        const recipe = recipes.get(engineeringDigest(module.product));
        const report = (code, status = 'needs-data') => {
          if (editor.lighting.enabled) issue('mounting', module.id, code, status);
        };
        if (!recipe || recipe.method === 'unknown') {
          report('matching-mounting-method-and-recipe-required');
          continue;
        }
        if (recipe.method === 'adhesive-no-hole') {
          model.notApplicable.push({ family: 'mounting', sourceId: module.id, reason: 'Explicit adhesive/no-hole mounting method' });
          continue;
        }
        if (recipe.datum !== 'module-centre-x-length-y-width' || !recipe.points.length) {
          report('mounting-datum-and-named-pattern-required');
          continue;
        }
        if (!module.product.body || ![module.x, module.y, module.angle, module.product.body.length, module.product.body.width].every(finite) || module.product.body.length <= 0 || module.product.body.width <= 0) {
          report('mounting-module-pose-or-body-unknown');
          continue;
        }
        const current = currentModules.get(module.id) ?? [];
        if (editor.lighting.enabled && (current.length !== 1 || canonicalJSON(current[0]) !== canonicalJSON(module))) report('owning-module-pose-or-product-changed', 'conflict');
        const angle = (module.angle * Math.PI) / 180, c = Math.cos(angle), s = Math.sin(angle);
        for (const point of recipe.points) {
          tick();
          const numbers = [point.x, point.y, point.diameterMm, point.installationDiameterMm, point.interfaceDiameterMm, point.edgeClearanceMm, point.minWallMm, point.peerClearanceMm];
          if (!numbers.every(finite)) {
            report('mounting-point-diameter-interface-envelope-and-clearance-required');
            continue;
          }
          const x = module.x + point.x * c - point.y * s, y = module.y + point.x * s + point.y * c, id = key('mounting', module.id, module.componentId, point.operation, point.key);
          const hole = {
            id,
            origin: 'generated',
            purpose: 'led-mount',
            family: 'mounting',
            operation: point.operation,
            face: 'inner-mounting',
            sourceId: module.id,
            owningModuleId: module.id,
            recipeId: recipe.id,
            pointKey: point.key,
            activity: 'led-owned',
            componentId: module.componentId,
            x,
            y,
            diameterMm: point.diameterMm,
            installationDiameterMm: point.installationDiameterMm,
            installationUnknown: false,
            clearanceMm: Math.max(point.edgeClearanceMm, point.minWallMm, point.peerClearanceMm),
            edgeClearanceMm: point.edgeClearanceMm,
            minWallMm: point.minWallMm,
            peerClearanceMm: point.peerClearanceMm,
            attachment: { kind: 'module-pattern-interface', moduleId: module.id, recipeId: recipe.id, pointKey: point.key, x, y, diameterMm: point.interfaceDiameterMm },
          };
          add(hole);
          if (editor.lighting.enabled && (point.installationDiameterMm < point.diameterMm || point.interfaceDiameterMm < Math.max(point.diameterMm, point.installationDiameterMm))) issueHole(hole, 'mounting-interface-or-installation-envelope-too-small');
        }
      }
    }
    if (request.cable) {
      const requests = request.cableRequests ?? [];
      if (!requests.length) issue('cable', 'backing', 'explicit-entry-or-existing-hole-reference-required', 'needs-data');
      for (const entry of requests) {
        tick();
        if (entry.kind === 'existing-manual-hole') {
          const matches = manual.holes.filter(h => h.id === entry.holeId);
          const hole = matches.length === 1 ? matches[0] : undefined;
          const ready = !!hole && manual.enabled && !manual.issues.some(i => i.holeId === null || i.holeId === entry.holeId);
          model.references.push({ requestId: entry.id, holeId: entry.holeId, componentId: hole?.componentId ?? null, ready, confirmed: ready && manual.confirmed });
          if (!ready) issue('cable', entry.id, 'existing-manual-hole-missing-disabled-or-invalid', 'needs-data');
          continue;
        }
        const active = entry.activity === 'independent' || editor.lighting.enabled;
        if (![entry.x, entry.y, entry.diameterMm, entry.clearanceMm].every(finite) || !entry.componentId) {
          if (active) issue('cable', entry.id, 'explicit-point-target-diameter-and-clearance-required', 'needs-data');
          continue;
        }
        if (entry.installationDiameterMm === null && !entry.installationUnknown) {
          if (active) issue('cable', entry.id, 'installation-envelope-or-explicit-unknown-required', 'needs-data');
          continue;
        }
        const hole = {
          id: key('cable', entry.id, entry.componentId, 'cut-through', 'entry'),
          origin: 'generated',
          purpose: 'cable',
          family: 'cable',
          operation: 'cut-through',
          face: 'inner-mounting',
          sourceId: entry.id,
          owningModuleId: null,
          recipeId: null,
          pointKey: null,
          activity: entry.activity,
          componentId: entry.componentId,
          x: entry.x,
          y: entry.y,
          diameterMm: entry.diameterMm,
          clearanceMm: entry.clearanceMm,
          installationDiameterMm: entry.installationDiameterMm,
          installationUnknown: entry.installationUnknown,
          edgeClearanceMm: entry.clearanceMm,
          minWallMm: entry.clearanceMm,
          peerClearanceMm: entry.clearanceMm,
          attachment: null,
        };
        add(hole);
        if (active && entry.installationDiameterMm !== null && entry.installationDiameterMm < entry.diameterMm) issueHole(hole, 'installation-envelope-smaller-than-bore');
      }
      const newCount = requests.filter(r => r.kind === 'backing-point' && (r.activity === 'independent' || editor.lighting.enabled)).length;
      if (newCount + (editor.backingEntries?.enabled ? editor.backingEntries.holes.length : 0) > 32) issue('cable', 'backing', 'total-cable-hole-count-exceeds-32');
    }
    if (model.holes.filter(h => h.purpose === 'led-mount').length + model.suspended.filter(h => h.purpose === 'led-mount').length > LED_MOUNT_APERTURE_LIMIT) throw Error('mounting-aperture-capacity-exceeded');
    if (model.holes.length) {
      for (const element of pipeline.backing) {
        tick();
        componentRows.push({ id: backingComponentId(pipeline, element), element });
      }
      if (componentRows.length > 128 || new Set(componentRows.map(c => c.id)).size !== componentRows.length) throw Error('backing-target-membership-or-capacity');
      const rings = componentRows.flatMap(({ element: b }) => [...[b.perimeter, ...b.holes].filter(border => !border.native).map(border => border.polygon.points), ...(b.rearFrame?.outerOutline ?? []).map(r => r.points), ...(b.rearFrame?.innerOutline ?? []).map(r => r.points)]);
      const points = rings.reduce((n, r) => n + r.length, 0);
      if (points > 100000 || rings.some(r => r.length < 3 || r.some(p => !finite(p.x) || !finite(p.y)))) throw Error('uncertain-or-excessive-finished-material');
      tick(points);
      if (pipeline.document.diagnostics.some(d => d.severity === 'error' && !scopedFormingExclusion(d, 'backing-led-shop'))) commonIssue('finished-geometry-errors');
      if (editor.manualRearFrameLines.length && !pipeline.backing.some(b => b.rearFrame?.outerOutline.length)) commonIssue('rear-support-material-unresolved');
      if (manual.enabled && manual.issues.length) commonIssue('manual-entry-validation-unready');
      const edgeDistance = (point, ring) => {
        let distance = Infinity;
        for (let i = 0; i < ring.length; i++) {
          tick();
          distance = Math.min(distance, distanceSegment(point, ring[i], ring[(i + 1) % ring.length]));
        }
        return distance;
      };
      const touches = (point, radius, ring) => {
        tick(ring.length);
        return inside(point, ring) || edgeDistance(point, ring) <= radius + 1e-7;
      };
      const clearInside = (point, radius, ring) => {
        tick(ring.length);
        return inside(point, ring) && edgeDistance(point, ring) > radius + 1e-7;
      };
      const native = new Map();
      const bodies = (editor.lighting.enabled ? editor.lighting.modules : []).map(m => {
        tick();
        const body = m.product.body;
        if (!body || ![m.x, m.y, m.angle, body.length, body.width].every(finite) || body.length <= 0 || body.width <= 0) throw Error('led-body-envelope-unknown');
        return { module: m, ring: rectangle({ ...m, key: m.seatKey }, body) };
      });
      for (const hole of model.holes) {
        tick(componentRows.length);
        const matches = componentRows.filter(c => c.id === hole.componentId);
        if (matches.length !== 1) {
          issueHole(hole, 'backing-component-missing-or-ambiguous');
          continue;
        }
        const b = matches[0].element, envelopeRadius = Math.max(hole.diameterMm, hole.installationDiameterMm ?? hole.diameterMm) / 2, materialRadius = Math.max(hole.diameterMm / 2 + hole.minWallMm, envelopeRadius + hole.edgeClearanceMm), peerRadius = envelopeRadius + hole.peerClearanceMm;
        if ([b.perimeter, ...b.holes].some(border => !!border.native || hasCurves(border))) {
          let checker = native.get(hole.componentId);
          if (!checker) {
            // Topology uses the existing bounded 200k proof; charge its allowance once per component.
            tick(200000);
            checker = nativeMaterialClearance(b);
            native.set(hole.componentId, checker);
          }
          tick([b.perimeter, ...b.holes].reduce((n, border) => n + (border.native?.spans.length ?? 0), 0));
          if (checker.disk(hole, materialRadius).status !== 'verified') issueHole(hole, 'native-boundary-clearance-unverified');
        } else {
          if (!clearInside(hole, materialRadius, b.perimeter.polygon.points)) issueHole(hole, 'outside-material-or-edge-clearance');
          if (b.holes.some(h => touches(hole, materialRadius, h.polygon.points))) issueHole(hole, 'cutout-collision-or-clearance');
        }
        for (const { element } of componentRows) {
          for (const bore of element.mountingHoles ?? []) {
            tick();
            if (Math.hypot(bore.x - hole.x, bore.y - hole.y) <= Math.max(peerRadius + 1.5, hole.diameterMm / 2 + 1.5 + hole.minWallMm) + 1e-7) issueHole(hole, 'support-bore-collision-or-clearance');
          }
          const support = element.rearFrame;
          if (!support) continue;
          if (support.innerOutline.length && support.outerOutline.length !== 1) issueHole(hole, 'rear-support-void-ownership-uncertain');
          else if (support.outerOutline.some(o => touches(hole, peerRadius, o.points)) && !support.innerOutline.some(v => clearInside(hole, peerRadius, v.points))) issueHole(hole, 'rear-support-material-collision');
        }
        for (const body of bodies) {
          tick();
          if (!touches(hole, peerRadius, body.ring)) continue;
          const a = hole.attachment;
          const own =
            hole.purpose === 'led-mount' && a?.kind === 'module-pattern-interface' && a.moduleId === body.module.id && hole.owningModuleId === body.module.id && a.recipeId === hole.recipeId && a.pointKey === hole.pointKey && a.x === hole.x && a.y === hole.y && a.diameterMm >= 2 * envelopeRadius;
          if (!own) issueHole(hole, 'led-body-collision-outside-declared-own-interface');
        }
        const source = editor.lighting.source;
        if (editor.lighting.enabled && source.location === 'internal') {
          const v = source.envelope;
          if (!v) issueHole(hole, 'internal-source-envelope-unknown');
          else if (![v.x, v.y, v.width, v.height].every(finite) || v.width <= 0 || v.height <= 0) issueHole(hole, 'internal-source-envelope-invalid');
          else if (
            touches(hole, peerRadius, [
              { x: v.x, y: v.y },
              { x: v.x + v.width, y: v.y },
              { x: v.x + v.width, y: v.y + v.height },
              { x: v.x, y: v.y + v.height },
            ])
          )
            issueHole(hole, 'source-equipment-envelope-collision');
        }
      }
      const all = [...model.holes.map(h => [h, true]), ...(manual.enabled ? manual.holes.map(h => [h, false]) : [])];
      for (let i = 0; i < model.holes.length; i++)
        for (let j = i + 1; j < all.length; j++) {
          tick();
          const a = model.holes[i], b = all[j][0];
          const peer = 'peerClearanceMm' in b ? b.peerClearanceMm : b.clearanceMm;
          const envelopeRadius = (Math.max(a.diameterMm, a.installationDiameterMm ?? a.diameterMm) + Math.max(b.diameterMm, b.installationDiameterMm ?? b.diameterMm)) / 2 + Math.max(a.peerClearanceMm, peer);
          const radius = Math.max(envelopeRadius, (a.diameterMm + b.diameterMm) / 2 + Math.max(a.minWallMm, 'minWallMm' in b ? b.minWallMm : b.clearanceMm));
          if (Math.hypot(a.x - b.x, a.y - b.y) <= radius + 1e-7) {
            issueHole(a, 'aperture-overlap-or-peer-clearance');
            if (all[j][1]) issueHole(b, 'aperture-overlap-or-peer-clearance');
          }
        }
    }
  } catch (error) {
    model.validation = 'unavailable';
    commonIssue(error instanceof Error && error.message === 'aperture-validation-budget' ? 'aperture-validation-budget-exhausted' : 'aperture-validation-unavailable');
  }
  model.holes.sort((a, b) => a.id.localeCompare(b.id));
  model.suspended.sort((a, b) => a.id.localeCompare(b.id));
  model.enabled = model.holes.length > 0 || model.references.length > 0 || model.findings.length > 0;
  model.workUsed = work;
  model.digest = engineeringDigest({
    policy: model.policy,
    jobId: document.id,
    mode,
    request,
    modules: modules.slice(0, 2048),
    moduleCount: modules.length,
    manualDigest: manual.digest,
    targets: componentRows.map(c => ({ id: c.id, contourDigest: backingContourDigest(c.element) })),
    holes: model.holes,
    suspended: model.suspended,
    findings: model.findings,
    references: model.references,
  });
  const freeze = value => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  };
  freeze(model);
  return model;
}
