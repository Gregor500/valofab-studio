// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { auditWirePoses } from './poses.js';
import { auditSelectedFeeds, wirePower } from './physical.js';
import { clearSegment, inside, onBoundary, rectangle, segmentsCross, validateDomain } from '../geometry.js';
import { routeProposal } from '../routing.js';
import { physicalRoute } from '../harness.js';
import { canonicalJSON, engineeringDigest } from '../digest.js';
import { BudgetExhausted, WorkBudget } from '../budget.js';
export const WIRE_POLICY = 'entry-rooted-centreline-v1';
export const wireRequestDigest = request => engineeringDigest({ policy: WIRE_POLICY, request });
export function autoWireCurrent(result, request) {
  try {
    return result.policy === WIRE_POLICY && result.purpose === 'NONCUT' && result.status !== 'invalid' && result.inputDigest === wireRequestDigest(request);
  } catch {
    return false;
  }
}
const lengthOf = points => points.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
const samePoint = (a, b) => a.x === b.x && a.y === b.y;
export function autoWire(request, budget = new WorkBudget()) {
  const result = { policy: WIRE_POLICY, purpose: 'NONCUT', inputDigest: '', status: 'incomplete', strands: [], unassigned: [], missing: ['rated-ports-envelope-bends-stock-and-distribution', 'native-or-conservative-clearance-qualification'], issues: [] };
  try {
    budget.tick();
    result.inputDigest = wireRequestDigest(request);
    const input = structuredClone(request);
    const { modules, domains, entry, limits, externalLinks } = input;
    result.unassigned = modules.map(m => m.key);
    const finitePoint = p => [p.x, p.y].every(n => Number.isFinite(n) && Math.abs(n) <= 1e6);
    if (!modules.length || modules.length > 256 || domains.length > 64 || externalLinks.length > 256 || domains.reduce((n, d) => n + [d.outer, ...d.holes, ...(d.obstacles ?? [])].reduce((sum, r) => sum + r.length, 0), 0) > 8192 || externalLinks.reduce((n, e) => n + e.points.length, 0) > 8192)
      throw new Error('unsupported-request-size');
    if (
      ['jobId', 'mode', 'layoutRevision', 'productRevision', 'physicalRevision'].some(k => typeof input.context[k] !== 'string' || !input.context[k].length) ||
      !input.geometryRevision ||
      !entry.id ||
      !entry.revision ||
      !finitePoint(entry.point) ||
      new Set(modules.map(m => m.key)).size !== modules.length ||
      new Set(domains.map(d => d.id)).size !== domains.length
    )
      throw new Error('invalid-identity-or-entry');
    for (const d of domains) validateDomain(d, budget);
    const entryDomain = domains.find(d => d.id === entry.componentId);
    if (!entryDomain || !clearSegment(entry.point, entry.point, entryDomain, budget)) throw new Error('entry-outside-usable-domain');
    for (const [key, value] of Object.entries(limits)) {
      if (key === 'authority' || value === null) continue;
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || (key === 'maxModulesPerStrand' && !Number.isInteger(value)) || !limits.authority) throw new Error('invalid-or-unattributed-limits');
    }
    if (Object.values(limits).some(v => v === null)) result.missing.push('complete-declared-proposal-limits');
    const byKey = new Map(modules.map(m => [m.key, m]));
    const bodies = modules.map(m => rectangle(m, m.body));
    for (const m of modules) if (!m.key || !finitePoint(m) || !Number.isFinite(m.angle) || ![m.body.length, m.body.width].every(n => Number.isFinite(n) && n > 0 && n <= 1e6)) throw Error('invalid-module-pose:' + m.key);
    auditWirePoses(input, budget);
    const corridorIds = new Set();
    for (const edge of externalLinks) {
      const from = edge.from === null ? entry.point : byKey.get(edge.from), to = byKey.get(edge.to);
      if (!edge.authority || !from || !to || edge.points.length < 2 || edge.points.some(p => !finitePoint(p)) || !samePoint(edge.points[0], from) || !samePoint(edge.points.at(-1), to) || (edge.from === null ? entry.componentId : byKey.get(edge.from).componentId) === to.componentId)
        throw new Error('invalid-external-corridor');
      const id = JSON.stringify([edge.from, edge.to]);
      if (corridorIds.has(id)) throw new Error('duplicate-external-corridor');
      corridorIds.add(id);
      const blocked = [...domains.flatMap(d => [...d.holes, ...(d.obstacles ?? [])]), ...modules.flatMap((m, i) => (m.key !== edge.from && m.key !== edge.to ? [bodies[i]] : []))];
      for (const ring of blocked) {
        for (let i = 1; i < edge.points.length; i++) {
          budget.tick(ring.length);
          const a = edge.points[i - 1], b = edge.points[i];
          if (inside(a, ring) || onBoundary(a, ring) || inside(b, ring) || onBoundary(b, ring) || ring.some((p, j) => segmentsCross(a, b, p, ring[(j + 1) % ring.length]))) throw new Error('external-corridor-crosses-obstacle');
        }
      }
    }
    if (externalLinks.length) result.missing.push('external-corridor-ports-envelope-and-entry-exit');
    const power = wirePower(input);
    if (power.status === 'blocked') {
      result.issues.push(...power.issues);
      return result;
    }
    const physical = input.physical;
    const rated = !!(physical && physical.modules.length === modules.length && physical.feeds.length && physical.distribution);
    if (physical) {
      for (const m of physical.modules) {
        const original = byKey.get(m.id);
        if (
          !original ||
          canonicalJSON({ key: m.seat.key, componentId: m.seat.componentId, x: m.seat.x, y: m.seat.y, angle: m.seat.angle, length: m.body.length, width: m.body.width }) !==
            canonicalJSON({ key: original.key, componentId: original.componentId, x: original.x, y: original.y, angle: original.angle, length: original.body.length, width: original.body.width })
        )
          throw Error('physical-module-pose-mismatch');
      }
      if (physical.feeds.some(f => f.domainId !== entry.componentId || Math.hypot(f.port.point.x - entry.point.x, f.port.point.y - entry.point.y) > (entry.apertureRadiusMm ?? 0) + 1e-6)) {
        result.issues.push('rated-feed-not-bound-to-selected-entry');
        return result;
      }
      if (physical.feeds.length > 2) throw Error('at-most-two-entry-feeds');
    }
    result.missing.push(...(input.physicalIssues ?? []));
    if (input.physicalIssues?.some(s => s.startsWith('blocked-'))) {
      result.issues.push(...input.physicalIssues);
      return result;
    }
    const cache = new Map();
    let cachedPoints = 0;
    const edge = (fromKey, toKey, feedId) => {
      budget.tick();
      const key = JSON.stringify([fromKey, toKey, feedId ?? null]);
      if (cache.has(key)) return cache.get(key);
      const from = fromKey === null ? entry.point : byKey.get(fromKey), to = byKey.get(toKey);
      const componentId = fromKey === null ? entry.componentId : byKey.get(fromKey).componentId;
      let path = null, length = 0;
      if (rated) {
        const source = fromKey === null ? physical.feeds.find(f => f.id === feedId)?.port : physical.modules.find(m => m.id === fromKey)?.output;
        const target = physical.modules.find(m => m.id === toKey)?.input;
        const domain = domains.find(d => d.id === componentId);
        const route = source && target && domain && componentId === to.componentId ? physicalRoute(source, target, domain, physical.modules, physical.cableRadiusMm, physical.bendRadiusMm, budget) : null;
        if (route) {
          path = route.points;
          length = route.lengthMm;
        }
      } else if (componentId !== to.componentId) {
        path = externalLinks.find(e => e.from === fromKey && e.to === toKey)?.points ?? null;
        if (path) length = lengthOf(path);
      } else {
        const domain = domains.find(d => d.id === componentId);
        path = routeProposal(from, to, { ...domain, obstacles: [...(domain.obstacles ?? []), ...modules.flatMap((m, i) => (m.componentId === componentId && m.key !== fromKey && m.key !== toKey ? [bodies[i]] : []))] }, budget);
        if (path) length = lengthOf(path);
      }
      if (path && limits.maxLinkMm !== null && length > limits.maxLinkMm) path = null;
      if (path) path = path.map(p => ({ x: p.x, y: p.y }));
      cachedPoints += path?.length ?? 0;
      if (cachedPoints > 65536) throw new BudgetExhausted('work-cap');
      const value = path ? { path, length } : null;
      cache.set(key, value);
      return value;
    };
    let bestCount = 0;
    const rejectedIssues = new Set();
    let feedOrder = [];
    const search = (strands, remaining, desired) => {
      budget.tick();
      const covered = modules.length - remaining.length;
      if (covered > bestCount) {
        bestCount = covered;
        result.strands = structuredClone(strands.filter(s => s.moduleKeys.length));
        result.unassigned = [...remaining];
      }
      if (!remaining.length) {
        if (rated) {
          const harness = auditSelectedFeeds(
            physical,
            feedOrder,
            strands.map(s => s.moduleKeys),
            budget,
          );
          if (harness.status !== 'supplied-data-feasible' || canonicalJSON(harness.strands.map(s => s.moduleIds)) !== canonicalJSON(strands.map(s => s.moduleKeys))) {
            for (const issue of harness.issues) if (rejectedIssues.size < 64) rejectedIssues.add(issue);
            return false;
          }
          if (limits.maxStrandMm !== null && harness.strands.some(s => s.sourceApproach.lengthMm + s.routes.reduce((n, r) => n + r.lengthMm, 0) > limits.maxStrandMm)) {
            rejectedIssues.add('declared-strand-length');
            return false;
          }
          result.harness = harness;
          result.strands = harness.strands.map(s => ({ feedId: s.feedId, sourceApproach: s.sourceApproach.points, moduleKeys: s.moduleIds, paths: s.routes.map(r => r.points), lengthMm: s.sourceApproach.lengthMm + s.routes.reduce((n, r) => n + r.lengthMm, 0) }));
          result.missing = power.status === 'fixture-or-supplied-data-feasible' ? [...(input.physicalIssues ?? [])] : [...power.issues, ...(input.physicalIssues ?? [])];
        } else result.strands = structuredClone(strands);
        result.unassigned = [];
        return true;
      }
      const current = strands.at(-1);
      const feed = rated ? physical.feeds.find(f => f.id === current.feedId) : null;
      if ((limits.maxModulesPerStrand === null || current.moduleKeys.length < limits.maxModulesPerStrand) && (!feed || current.moduleKeys.length < feed.maxModules)) {
        const from = current.moduleKeys.at(-1) ?? null;
        const candidates = remaining
          .flatMap(key => {
            const candidate = edge(from, key, current.feedId);
            if (!candidate) return [];
            const { path, length } = candidate;
            return (limits.maxStrandMm !== null && current.lengthMm + length > limits.maxStrandMm) || (feed && current.lengthMm + length > feed.maxLengthMm) ? [] : [{ key, path, length }];
          })
          .sort((a, b) => a.length - b.length || a.key.localeCompare(b.key));
        for (const candidate of candidates) {
          const next = { ...current, moduleKeys: [...current.moduleKeys, candidate.key], paths: [...current.paths, candidate.path], lengthMm: current.lengthMm + candidate.length };
          if (
            search(
              [...strands.slice(0, -1), next],
              remaining.filter(k => k !== candidate.key),
              desired,
            )
          )
            return true;
        }
      }
      if (current.moduleKeys.length && strands.length < desired) {
        const feedId = feedOrder[strands.length];
        return search([...strands, { ...(feedId ? { feedId } : {}), moduleKeys: [], paths: [], lengthMm: 0 }], remaining, desired);
      }
      return false;
    };
    const keys = modules.map(m => m.key).sort();
    const feeds = rated ? physical.feeds.map(f => f.id).sort() : [];
    for (const count of [1, 2]) {
      const choices = rated ? (count === 1 ? feeds.map(f => [f]) : feeds.flatMap((a, i) => feeds.slice(i + 1).map(b => [a, b]))) : [[]];
      for (const choice of choices) {
        feedOrder = choice;
        if (search([{ ...(choice[0] ? { feedId: choice[0] } : {}), moduleKeys: [], paths: [], lengthMm: 0 }], keys, count)) {
          result.status = rated && power.status === 'fixture-or-supplied-data-feasible' && !input.physicalIssues?.length ? 'supplied-data-feasible' : 'complete-unverified';
          return result;
        }
      }
    }
    if (rated) result.issues.push(...rejectedIssues);
    result.issues.push('no-complete-cover-found-in-generated-graph');
    if (new Set(modules.map(m => m.componentId)).size > 1) result.missing.push('supported-external-entry-exit-and-jumper-data');
  } catch (error) {
    if (error instanceof BudgetExhausted) {
      result.status = error.reason === 'cancelled' ? 'cancelled' : 'search-limit';
      result.issues.push(error.reason);
    } else {
      result.status = 'invalid';
      result.issues.push(error instanceof Error ? error.message : 'invalid-request');
    }
  }
  return result;
}
