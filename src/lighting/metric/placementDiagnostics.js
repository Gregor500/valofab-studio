// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export function createPlacementDiagnostics(route, T, E, G) {
  return { version: 1, route, T, E, G, grids: [], runs: [], opportunities: [], truncated: false };
}
export function diagnosticOpportunity(d, o) {
  if (d.opportunities.length < 1600) d.opportunities.push({ ...o });
  else d.truncated = true;
}
export function diagnosticRun(d, key, component, points, ends = []) {
  const remaining = 8192 - d.runs.reduce((n, r) => n + r.points.length, 0);
  if (d.runs.length >= 128 || points.length > remaining) {
    d.truncated = true;
    return;
  }
  d.runs.push({ key, component, endKind: d.route === 'soft-pitch' ? 'legal-anchor' : 'path-endpoint', points: points.map(p => ({ x: p.x, y: p.y })), ends: ends.slice(0, 2).map(p => ({ ...p })) });
}
