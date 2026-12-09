// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { resolveDensity } from './density.js';
import { PRODUCTS } from './products.js';
import { canonicalJSON } from './digest.js';
const knot = (depthMm, alongMm, crossMm, singleMaxStrokeMm = null, modulesPerMetre = null, firstReturnMm = null, modulesPerM2 = null) => ({ depthMm, alongMm, crossMm, singleMaxStrokeMm, modulesPerMetre, firstReturnMm, modulesPerM2 });
export const TABLES = {
  'k-mini3': [knot(40, 60, null, null, null, null, 289), knot(50, 75, null, null, null, null, 169), knot(60, 75, null, null, null, null, 169), knot(70, 75, null, null, null, null, 169)],
  'k-t0': [knot(30, 100, null, null, null, null, 100), knot(40, 120, null, null, null, null, 64), knot(50, 150, null, null, null, null, 49), knot(60, 180, null, null, null, null, 36)],
  'v5-mini': [knot(37.5, 50, 50, 75, 13.1, 25), knot(50, 150, 150, 125, 7.9, 75), knot(75, 150, 250, 200, 6.6, 125), knot(100, 150, 300, 250, 6.6, 150)],
  'v5-standard': [knot(50, 175, 175, 150, 6.6, 87.5), knot(75, 250, 250, 250, 4, 125), knot(100, 250, 350, 300, 4, 175), knot(125, 250, 400, 350, 4, 200), knot(150, 250, 450, 400, 4, 225)],
  'v5-ho': [knot(125, 450, 450, 400, 2.5, 225), knot(150, 475, 500, 425, 2.3, 250), knot(175, 475, 575, 475, 2.1, 287.5), knot(200, 475, 650, 525, 2.1, 325)],
};
export function resolveRecipe(input) {
  const basic = resolveDensity(input);
  const fallback = { ...basic, method: input.manual ? 'manual' : 'common-spec-q1', reference: [], fieldAuthority: { along: 'workshop-draft', cross: 'workshop-draft', edge: 'workshop-draft' }, applicability: 'unmapped', sourceDatum: null, singleRowPitchMm: null };
  if (input.manual) return fallback;
  const catalogue = PRODUCTS.find(p => p.id === input.product.id && p.version === input.product.version);
  const matchesSnapshot = catalogue && canonicalJSON(catalogue) === canonicalJSON(input.product);
  const table = input.product.parent || !matchesSnapshot ? undefined : TABLES[input.product.id];
  if (!table || input.useProductTable === false) return fallback;
  const depth = input.confirmedSourceDepthMm ?? input.nominalDepthMm;
  if (!Number.isFinite(depth) || depth <= 0) throw new Error('invalid-source-depth');
  const exact = table.find(k => Math.abs(k.depthMm - depth) < 1e-8);
  let references, scale = 1;
  if (exact) references = [exact];
  else if (depth < table[0].depthMm) {
    references = [table[0]];
    scale = depth / table[0].depthMm;
  } else if (depth > table[table.length - 1].depthMm) references = [table[table.length - 1]];
  else {
    const hi = table.findIndex(k => k.depthMm > depth);
    references = [table[hi - 1], table[hi]];
  }
  let alongMm = (Math.min(...references.map(k => k.alongMm)) * scale) / Math.sqrt(input.factor ?? 1);
  let crossMm = (Math.min(...references.map(k => k.crossMm ?? k.alongMm)) * scale) / Math.sqrt(input.factor ?? 1);
  const capped = resolveDensity({ ...input, manual: { alongMm, crossMm } });
  alongMm = capped.alongMm;
  crossMm = capped.crossMm;
  const v5 = input.product.id.startsWith('v5-');
  const matching = !!exact && v5 && input.confirmedSourceDepthMm !== undefined && input.faceRecipe === 'WN071-3mm-30%' && input.regularSourceAxes === true && (input.factor ?? 1) === 1 && !input.brightness;
  if (!matching && input.useProductTable !== true) return fallback;
  const unknownCross = references.some(k => k.crossMm === null);
  const out = depth < table[0].depthMm || depth > table[table.length - 1].depthMm;
  return {
    ...capped,
    alongMm,
    crossMm,
    method: matching ? 'matching-guide' : 'product-table-provisional',
    reference: structuredClone(references),
    fieldAuthority: {
      along: matching ? 'manufacturer-guideline' : 'same-product-provisional-policy',
      cross: unknownCross ? 'assumed-isotropic-geometric-policy' : matching ? 'manufacturer-guideline' : 'same-product-provisional-policy',
      edge: matching ? 'matching-straight-return-only' : 'workshop-draft',
    },
    applicability: matching ? 'mapped-regular' : 'unmapped',
    sourceDatum: v5 ? 'CAN DEPTH' : 'INSTALLATION DEPTH',
    singleRowPitchMm: exact?.modulesPerMetre ? 1000 / exact.modulesPerMetre : null,
    warnings: [...capped.warnings, ...(out ? ['out-of-domain', 'no-optical-extrapolation'] : []), ...(unknownCross ? ['source-cross-unknown'] : []), ...(!matching ? ['face-or-datum-or-layout-unmapped'] : [])],
  };
}
