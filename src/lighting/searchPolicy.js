// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export const LEGACY_SEARCH_POLICY = 'frontier-first-occurrence-v2-world-repair1-attempt200k';
export const SEARCH_POLICY = 'uniformity-face-v1-attempt200k';
export function selectedSearchPolicy(i) {
  const references = new Set(i.strands.filter(s => s.locked || i.connection === 'manual').flatMap(s => s.moduleIds));
  const active = i.modules
    .filter(m => !m.pinned && !references.has(m.id))
    .map(m => m.seatKey)
    .filter(k => k.includes('policy:'));
  const keys = [...(active.length ? active : i.acceptedDigest ? i.modules.map(m => m.seatKey) : []), ...i.excludedSeatKeys].filter(k => k.includes('policy:'));
  return keys.some(k => !k.startsWith(SEARCH_POLICY + ':')) ? LEGACY_SEARCH_POLICY : SEARCH_POLICY;
}

export const SEARCH_ATTEMPT_CAP = 200000;
export const frontierMode = i => i.distribution === 'auto' && i.totalCount === null && !Object.keys(i.componentCounts).length;
export function frontierCompatible(i) {
  const references = new Set(i.strands.filter(s => s.locked || i.connection === 'manual').flatMap(s => s.moduleIds));
  const generated = i.modules.filter(m => !m.pinned && !references.has(m.id) && m.seatKey.includes('policy:'));
  return (
    !generated.some(m => !m.seatKey.startsWith(selectedSearchPolicy(i) + ':')) &&
    !i.excludedSeatKeys.some(k => !k.startsWith(selectedSearchPolicy(i) + ':')) &&
    (!i.acceptedDigest || (generated.length > 0 ? generated.every(m => m.seatKey.startsWith(selectedSearchPolicy(i) + ':')) : i.modules.length > 0 && i.modules.every(m => m.pinned || references.has(m.id))))
  );
}
export function frontierComplete(ids, seats, certificates) {
  return (
    ids.length > 0 &&
    certificates.length === ids.length &&
    new Set(certificates.map(c => c.componentId)).size === ids.length &&
    ids.every(id => seats.some(s => s.componentId === id) && certificates.some(c => c.componentId === id && c.bodyValid && Number.isFinite(c.uncoveredAreaMm2) && c.uncoveredAreaMm2 === 0)) &&
    seats.every(s => ids.includes(s.componentId))
  );
}
