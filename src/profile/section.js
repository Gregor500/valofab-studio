// Static endpoint/part associations are metadata; physical coordinates remain computed by the resolvers.
import metadata from './metadata.json' with { type: 'json' };
export const datum = metadata.datum;
export const haloDimensions = metadata.haloDimensions;
export const sectionDefinition = recipe => metadata.sectionDefinitions[recipe];
export const partBoundReferences = metadata.partBounds;
/** Immutable authored-field updates are shared by every inverse edit. */
export const withFields = (intent, fields) => ({ ...intent, ...fields });
export const withDriver = (intent, driver, by, mm) => withFields(intent, { [driver]: { by, mm } });
export function immutable(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
}
