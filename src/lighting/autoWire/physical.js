// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { assessPower, defaultSource } from '../power.js';
import { planHarness } from '../harness.js';
export function auditSelectedFeeds(input, feedIds, orders, budget) {
  return planHarness({ ...input, distribution: input.distribution ? { ...input.distribution, portIds: input.distribution.portIds.filter(id => feedIds.includes(id)) } : null, feeds: input.feeds.filter(f => feedIds.includes(f.id)), lockedOrders: orders, strandCount: orders.length, budget });
}
export function wirePower(request) {
  return assessPower(
    request.loads ??
      request.modules.map(m => {
        const rated = request.physical?.modules.find(p => p.id === m.key);
        return { id: m.key, componentId: m.componentId, voltage: rated?.voltage ?? null, nominalW: rated ? rated.voltage * rated.ratedCurrentA : null, ratedW: rated ? rated.voltage * rated.ratedCurrentA : null };
      }),
    request.source ?? defaultSource(),
  );
}
