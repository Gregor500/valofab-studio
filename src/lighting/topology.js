// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { rectangle, clearSegment } from './geometry.js';
import { proposeStrands, routeProposal } from './routing.js';
export function manualTopology(seats, intent, domains, body, budget) {
  const byId = new Map(intent.modules.map(m => [m.id, seats.find(s => s.key === m.seatKey)])), owned = new Set(), strands = [], issues = [];
  for (const manual of intent.strands.filter(s => s.locked || intent.connection === 'manual')) {
    const nodes = manual.moduleIds.map(id => byId.get(id));
    if (nodes.some(n => !n)) {
      issues.push('orphan-manual-strand:' + manual.id);
      continue;
    }
    const keys = nodes.map(n => n.key);
    keys.forEach(k => owned.add(k));
    const strand = { key: manual.id, moduleKeys: keys, paths: [], status: 'needs-data', missing: ['actual-ports-stock-source-entry-and-ratings'] };
    for (let i = 1; i < nodes.length; i++) {
      budget.tick();
      const a = nodes[i - 1], b = nodes[i], domain = domains.find(d => d.id === a.componentId && d.id === b.componentId);
      if (!domain) {
        issues.push('blocked-manual-corridor:' + manual.id);
        continue;
      }
      const routeDomain = { ...domain, obstacles: [...(domain.obstacles ?? []), ...seats.filter(s => s.componentId === domain.id && s.key !== a.key && s.key !== b.key).map(s => rectangle(s, body))] };
      const requested = i === 1 && manual.waypoints.length ? [a, ...manual.waypoints, b] : null;
      const path = requested ?? routeProposal(a, b, routeDomain, budget);
      if (requested && !requested.slice(1).every((p, j) => clearSegment(requested[j], p, routeDomain, budget))) {
        issues.push('blocked-manual-waypoint:' + manual.id);
        strand.missing.push('manual-route-conflict');
      }
      if (!path) {
        issues.push('no-path-manual-strand:' + manual.id);
        continue;
      }
      strand.paths.push(path);
    }
    strands.push(strand);
  }
  const free = seats.filter(s => !owned.has(s.key));
  if (intent.connection === 'manual') {
    for (const s of free) {
      strands.push({ key: 'unassigned:' + s.key, moduleKeys: [s.key], paths: [], status: 'needs-data', missing: ['manual-strand-assignment'] });
      issues.push('needs-manual-strand-assignment:' + s.key);
    }
  } else strands.push(...proposeStrands(free, domains, body, budget));
  return { strands, issues };
}
export function applyStrandCount(strands, count) {
  if (count === null) return { strands, issues: [] };
  if (!Number.isInteger(count) || count < 1) return { strands, issues: ['blocked-strand-count'] };
  const out = strands.map(s => structuredClone(s));
  const total = out.reduce((n, s) => n + s.moduleKeys.length, 0);
  if (count < out.length || count > total) return { strands: out, issues: ['blocked-strand-count'] };
  while (out.length < count) {
    const candidates = out
      .map((s, i) => ({ s, i }))
      .filter(o => o.s.moduleKeys.length > 1)
      .sort((a, b) => b.s.moduleKeys.length - a.s.moduleKeys.length || a.s.key.localeCompare(b.s.key));
    const { s, i } = candidates[0], cut = Math.ceil(s.moduleKeys.length / 2);
    out.splice(i, 1, { ...s, key: s.key + ':part-a', moduleKeys: s.moduleKeys.slice(0, cut), paths: s.paths.slice(0, cut - 1) }, { ...s, key: s.key + ':part-b', moduleKeys: s.moduleKeys.slice(cut), paths: s.paths.slice(cut) });
  }
  return { strands: out, issues: [] };
}
