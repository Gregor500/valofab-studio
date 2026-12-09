/** Manufacturing predicates must consume the exact geometry prepared for this action. */
export function buildProductionGeometry() {
  throw new Error('A current prepared Backing geometry model is required.');
}
// Forming failures remain blocking in this build's unqualified joint domain.
export const scopedFormingExclusion = () => false;
