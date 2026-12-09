// Adapted from Valofab source 9e3c7408.
import { createUUID } from './uuid.js';
export function reconcile(intent, seats, proposed, digest, allocateId = () => 'led-' + createUUID()) {
  const bySeat = new Map(intent.modules.map(m => [m.seatKey, m])), byId = new Map(intent.modules.map(m => [m.id, m]));
  const references = new Set(intent.strands.filter(s => s.locked || intent.connection === 'manual').flatMap(s => s.moduleIds));
  const modules = [], added = [], removed = [], retainedReferences = [], issues = [];
  let next = intent.nextModuleId;
  const allocated = new Set([...byId.keys(), ...intent.tombstones]);
  const seatIds = new Map();
  for (const seat of seats) {
    const prior = bySeat.get(seat.key);
    let id = prior?.id;
    if (!id) {
      let attempts = 0;
      do {
        if (++attempts > 32) throw new Error('Module identity allocation exhausted.');
        id = allocateId();
      } while (allocated.has(id));
      added.push(id);
      allocated.add(id);
    }
    const product = seat.pinned && prior ? prior.product : intent.product;
    modules.push({ id, label: prior?.label ?? 'M' + next++, seatKey: seat.key, componentId: seat.componentId, x: seat.x, y: seat.y, angle: seat.angle, rowAngle: seat.rowAngle ?? seat.angle, product: structuredClone(product), pinned: !!seat.pinned });
    seatIds.set(seat.key, id);
  }
  const live = new Set(modules.map(m => m.id));
  for (const old of intent.modules)
    if (!live.has(old.id)) {
      if (old.pinned || references.has(old.id)) {
        modules.push({ ...structuredClone(old), pinned: true });
        retainedReferences.push(old.id);
        issues.push('retained-orphan-module:' + old.id);
      } else removed.push(old.id);
    }
  const manual = intent.strands.filter(s => s.locked || intent.connection === 'manual').map(s => structuredClone(s));
  const manuallyOwned = new Set(manual.flatMap(s => s.moduleIds));
  const strandIds = new Set(manual.map(s => s.id));
  const automatic = [];
  for (const proposal of proposed) {
    const moduleIds = proposal.moduleKeys.map(k => seatIds.get(k)).filter(id => !!id && !manuallyOwned.has(id));
    if (!moduleIds.length) continue;
    const existing = intent.strands.find(s => !s.locked && s.moduleIds.length === moduleIds.length && s.moduleIds.every((id, i) => id === moduleIds[i]));
    let id = existing?.id ?? 'strand-' + createUUID();
    if (strandIds.has(id)) id = 'strand-' + createUUID();
    strandIds.add(id);
    automatic.push({ id, moduleIds, waypoints: existing?.waypoints ?? [], locked: false });
  }
  const strands = [...manual, ...automatic];
  return { intent: { ...intent, modules, strands, tombstones: [...new Set([...intent.tombstones, ...removed])], acceptedDigest: digest, nextModuleId: next }, added, removed, retainedReferences, issues };
}
