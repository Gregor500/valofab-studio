// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export function validateStock(stock) {
  if (new Set(stock.map(s => s.id)).size !== stock.length) throw new Error('duplicate-stock');
  for (const s of stock) {
    if (!s.id || !s.connector || !s.authority || ![s.usableMm, s.currentA].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(s.hotLoopOhmPerM) || s.hotLoopOhmPerM < 0) throw new Error('invalid-stock');
    if (s.kind === 'factory-link' && (!Number.isFinite(s.maxPitchMm) || s.maxPitchMm <= 0)) throw new Error('invalid-factory-pitch');
    if (s.kind === 'extension-assembly' && ![s.interfaceOhm, s.terminationMm, s.serviceMm].every(n => Number.isFinite(n) && n >= 0)) throw new Error('invalid-extension');
    if (s.kind === 'cut-pigtail-pair') {
      if (stock.some(p => p.id === s.parentId) || s.parentId === s.id) throw new Error('parent-link-already-consumed');
      if (!Number.isFinite(s.parentLengthMm) || s.parentLengthMm <= 0 || !Number.isFinite(s.cutLossMm) || s.cutLossMm < 0) throw new Error('invalid-cut-parent');
      const intervals = [...s.intervals].sort((a, b) => a[0] - b[0]);
      let sum = 0;
      for (let i = 0; i < intervals.length; i++) {
        const [a, b] = intervals[i];
        if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a || b > s.parentLengthMm || (i > 0 && a < intervals[i - 1][1])) throw new Error('invalid-cut-interval');
        sum += b - a;
      }
      if (sum > s.parentLengthMm - s.cutLossMm || s.usableMm > sum) throw new Error('cut-stock-overdrawn');
    }
  }
  const parents = new Map();
  for (const s of stock)
    if (s.kind === 'cut-pigtail-pair') {
      const prior = parents.get(s.parentId) ?? [];
      if (s.intervals.some(([a, b]) => prior.some(([c, d]) => a < d && c < b))) throw new Error('cut-stock-overlap');
      parents.set(s.parentId, [...prior, ...s.intervals]);
    }
}
export function allocateStock(edgeId, routedMm, pitchMm, currentA, connector, stock, used) {
  if (![routedMm, currentA].every(n => Number.isFinite(n) && n >= 0) || (pitchMm !== null && (!Number.isFinite(pitchMm) || pitchMm < 0))) throw new Error('invalid-edge-stock-request');
  const candidates = stock.filter(s => !used.has(s.id) && s.connector === connector && s.currentA >= currentA && s.authority).sort((a, b) => a.usableMm - b.usableMm || a.id.localeCompare(b.id));
  for (const s of candidates) {
    if (s.kind === 'cut-pigtail-pair') continue;
    if (s.kind === 'factory-link' && (pitchMm === null || pitchMm > s.maxPitchMm)) continue;
    const allowances = s.kind === 'extension-assembly' ? s.terminationMm + s.serviceMm : 0;
    if (s.kind === 'extension-assembly' && s.serviceMm > 0 && !s.serviceEnvelopeConfirmed) continue;
    const cutMm = routedMm + allowances;
    if (cutMm > s.usableMm) continue;
    used.add(s.id);
    const factory = s.kind === 'factory-link';
    return {
      edgeId,
      stockId: s.id,
      kind: s.kind,
      routedMm,
      cutMm: factory ? 0 : cutMm,
      twoConductorMm: 2 * (factory ? s.usableMm : cutMm),
      loopOhm: ((factory ? s.usableMm : cutMm) / 1000) * s.hotLoopOhmPerM + (s.kind === 'extension-assembly' ? s.interfaceOhm : 0),
      currentA,
      allocatedFactoryMm: factory ? s.usableMm : null,
      requiresSlackGeometry: factory && s.usableMm - routedMm > 0.01,
    };
  }
  return null;
}
