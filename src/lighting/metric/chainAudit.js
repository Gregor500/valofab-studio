// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { WorkBudget } from '../budget.js';
import { inside, distanceSegment, fits, rectangle, polygonsOverlap, clearSegment, validateDomain } from '../geometry.js';
import { CHAIN_EPS, CHAIN_LIMITS } from './chainPolicy.js';
export function chainBoundaryLegal(p, d, distance, budget) {
  const rings = [d.outer, ...d.holes];
  budget.tick(rings.reduce((n, r) => n + r.length, 0) * 2);
  return inside(p, d.outer) && !d.holes.some(h => inside(p, h)) && rings.every(r => r.every((a, i) => distanceSegment(p, a, r[(i + 1) % r.length]) + CHAIN_EPS >= distance / 2));
}
export function auditMetricChains(input, seats, chains, budget = new WorkBudget({ maxOperations: CHAIN_LIMITS.operations, deadlineMs: Date.now() + 2000, constructionDeadlineMs: Date.now() + 2000 }), validated = false) {
  const issues = [], d = input.centreDistanceMm, byKey = new Map(seats.map(s => [s.key, s])), domains = new Map(input.domains.map(c => [c.id, c]));
  if (
    !Number.isFinite(d) ||
    d <= 0 ||
    seats.length > CHAIN_LIMITS.seats ||
    input.domains.length > CHAIN_LIMITS.components ||
    domains.size !== input.domains.length ||
    input.domains.reduce((n, c) => n + [c.outer, ...c.holes, ...(c.obstacles ?? [])].reduce((n, r) => n + r.length, 0), 0) > CHAIN_LIMITS.vertices
  )
    return { valid: false, issues: ['Invalid chain input.'] };
  if (!validated) for (const domain of input.domains) validateDomain(domain, budget);
  if (byKey.size !== seats.length) issues.push('Duplicate seat keys.');
  const membership = new Set(), chainKeys = new Set();
  for (const chain of chains) {
    budget.tick();
    if (chainKeys.has(chain.key) || !chain.seatKeys.length) issues.push('Invalid chain identity.');
    chainKeys.add(chain.key);
    const domain = domains.get(chain.componentId);
    if (!domain) {
      issues.push('Unknown chain component.');
      continue;
    }
    for (let i = 0; i < chain.seatKeys.length; i++) {
      budget.tick();
      const key = chain.seatKeys[i], seat = byKey.get(key);
      if (!seat || seat.componentId !== chain.componentId || membership.has(key)) {
        issues.push('Missing, duplicated or cross-component chain membership.');
        continue;
      }
      membership.add(key);
      if (i) {
        const previous = byKey.get(chain.seatKeys[i - 1]);
        if (!previous || Math.abs(Math.hypot(seat.x - previous.x, seat.y - previous.y) - d) > CHAIN_EPS || !clearSegment(previous, seat, domain, budget)) issues.push('Invalid chain link.');
      }
    }
  }
  if (membership.size !== seats.length) issues.push('Unchained seats.');
  const bodies = seats.map(s => rectangle(s, input.product.body));
  for (let i = 0; i < seats.length; i++) {
    const s = seats[i], domain = domains.get(s.componentId);
    budget.tick();
    if (![s.x, s.y, s.angle].every(Number.isFinite) || s.body !== undefined || !domain || !chainBoundaryLegal(s, domain, d, budget) || !fits(s, input.product.body, domain, 0, budget)) issues.push('Seat violates original body or edge constraints.');
    for (let j = 0; j < i; j++) {
      budget.tick(17);
      if (Math.hypot(s.x - seats[j].x, s.y - seats[j].y) + CHAIN_EPS < d || polygonsOverlap(bodies[i], bodies[j])) issues.push('Global centre separation or body collision.');
    }
  }
  return { valid: issues.length === 0, issues: [...new Set(issues)] };
}
