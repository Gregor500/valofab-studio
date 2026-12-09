// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export function assessPower(modules, source) {
  if (new Set(modules.map(m => m.id)).size !== modules.length) throw new Error('duplicate-module');
  if (!Number.isFinite(source.reserveFraction) || source.reserveFraction < 0 || source.reserveFraction >= 1 || source.applicableCapsW.some(n => !Number.isFinite(n) || n <= 0)) throw new Error('invalid-source-policy');
  const issues = [], components = {};
  for (const m of modules) {
    for (const n of [m.voltage, m.nominalW, m.ratedW]) if (n !== null && (!Number.isFinite(n) || n <= 0)) throw new Error('invalid-module-load');
    components[m.componentId] = m.nominalW === null || components[m.componentId] === null ? null : (components[m.componentId] ?? 0) + m.nominalW;
  }
  if (!modules.length) return { nominalW: 0, nominalA: 0, ratedW: 0, permissibleW: null, components, status: 'empty-job', issues: [] };
  const volts = new Set(modules.map(m => m.voltage).filter(v => v !== null));
  if (volts.size > 1) issues.push('mixed-voltage');
  const voltage = volts.size === 1 && modules.every(m => m.voltage !== null) ? [...volts][0] : null;
  const nominalW = modules.every(m => m.nominalW !== null) ? modules.reduce((s, m) => s + m.nominalW, 0) : null;
  const ratedW = modules.every(m => m.ratedW !== null) ? modules.reduce((s, m) => s + m.ratedW, 0) : null;
  if (voltage === null) issues.push('needs-module-voltage');
  if (nominalW === null) issues.push('needs-nominal-load');
  if (ratedW === null) issues.push('needs-rated-load');
  if (source.id === null || source.authority === null || source.voltage === null || source.permissibleW === null || source.permissibleA === null) issues.push('needs-source-data');
  if (source.location === 'internal' && source.envelope === null) issues.push('needs-internal-source-envelope');
  if (voltage !== null && source.voltage !== null && source.voltage !== voltage) issues.push('source-voltage-mismatch');
  const caps = [...source.applicableCapsW];
  if (source.permissibleW !== null) {
    if (!Number.isFinite(source.permissibleW) || source.permissibleW <= 0) throw new Error('invalid-source-capacity');
    caps.push(source.permissibleW);
  }
  if (source.permissibleA !== null && source.voltage !== null) {
    if (!Number.isFinite(source.permissibleA) || source.permissibleA <= 0) throw new Error('invalid-source-current');
    caps.push(source.permissibleA * source.voltage);
  }
  const permissibleW = caps.length ? Math.min(...caps) * (1 - source.reserveFraction) : null;
  if (ratedW !== null && permissibleW !== null && ratedW > permissibleW) issues.push('source-overload');
  const blocked = issues.some(i => ['mixed-voltage', 'source-voltage-mismatch', 'source-overload'].includes(i));
  return { nominalW, nominalA: nominalW !== null && voltage !== null ? nominalW / voltage : null, ratedW, permissibleW, components, status: blocked ? 'blocked' : issues.length ? 'needs-data' : 'fixture-or-supplied-data-feasible', issues };
}
export function defaultSource() {
  return { id: null, voltage: null, permissibleW: null, permissibleA: null, applicableCapsW: [], reserveFraction: 0, location: 'external', envelope: null, authority: null };
}
