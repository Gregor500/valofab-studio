// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { resolveProfile } from './resolveProfile.js';
import { immutable } from './section.js';
import metadata from './metadata.json' with { type: 'json' };

/** Display text is static metadata; the resolved physical surfaces determine every offset. */
export function outputOrigins(intent) {
  const surfaces = resolveProfile(intent).section.surfaces;
  const variants = metadata.originVariants;
  const rows = [];
  const add = (id, variation) => {
    const origin = { ...metadata.origins[id], ...variation };
    const mm = surfaces[origin.surface];
    rows.push({ ...origin, offset: typeof mm === 'number' && Number.isFinite(mm) ? mm : null });
  };
  add('front-outline', intent.recipe === 'P6_STEP' ? variants.frontStep : undefined);
  if (intent.recipe === 'P00') return immutable(rows);

  const backVariant = intent.recipe === 'P8' ? variants.backHood : intent.recipe === 'P9_INNER' ? variants.backInnerSleeve : intent.recipe === 'P9_OUTER' ? variants.backOuterSleeve : intent.recipe === 'P5' ? variants.backTrim : undefined;
  add('back-outline', backVariant);
  if (intent.recipe === 'P6_STEP') add('step-shoulder');
  const slot = intent.recipe === 'P6_SLOT_STRIP' || intent.recipe === 'P6_SLOT_METAL';
  if (slot) {
    add('slot-centre', intent.recipe === 'P6_SLOT_METAL' ? variants.slotMetal : undefined);
    add('slot-outer');
    add('slot-inner');
  }
  if (intent.recipe === 'P4') {
    add('ring-outer');
    add('ring-aperture');
  } else if (intent.recipe === 'P5') add('trim-reference');

  if (intent.recipe !== 'P8') {
    const sleeve = intent.recipe === 'P9_INNER' || intent.recipe === 'P9_OUTER';
    const outsideFormula = intent.recipe === 'P9_INNER' ? variants.bodyInnerSleeveOuter : intent.recipe === 'P9_OUTER' ? variants.bodyOuterSleeveOuter : intent.recipe === 'P5' ? variants.bodyTrim : undefined;
    add('body-outer', { ...(sleeve ? variants.bodySleeveOuter : undefined), ...outsideFormula });
    add('body-inner', { ...(sleeve ? variants.bodySleeveInner : undefined), ...(intent.recipe === 'P9_INNER' ? variants.bodyInnerSleeveInner : undefined) });
  }
  if (intent.recipe === 'P6_SLOT_STRIP') {
    add('retainer-outer');
    add('retainer-inner');
  }
  if (intent.recipe === 'P8' || intent.recipe === 'P9_INNER' || intent.recipe === 'P9_OUTER') {
    add('hood-outer');
    add('hood-inner', intent.recipe === 'P8' ? variants.hoodBackSeat : undefined);
  }
  if (intent.recipe === 'P4') {
    add('skirt-outer');
    add('skirt-inner');
  }
  return immutable(rows);
}
