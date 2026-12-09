// Original Valofab manufacturing contracts and predicates; current geometry is injected.
/** Explicit supplied facts only. Null is an unfinished specification, never zero. */

export const LED_MOUNT_RECIPE_LIMIT = 128;
export const LED_MOUNT_POINT_LIMIT = 8;
export const LED_MOUNT_APERTURE_LIMIT = 2048 * LED_MOUNT_POINT_LIMIT;
export const LED_CABLE_REQUEST_LIMIT = 32;
const MAX_MM = 100000;
function fields(value, names) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
    Object.keys(value).length !== names.length ||
    names.some(name => {
      const d = Object.getOwnPropertyDescriptor(value, name);
      return !d || !d.enumerable || !('value' in d);
    })
  )
    throw Error('Invalid LED aperture fields');
}
function text(value, maximum = 256, empty = false) {
  if (typeof value !== 'string' || (!empty && !value.trim()) || value.length > maximum) throw Error('Invalid LED aperture identifier or source');
}
function quantity(value, minimum, exclusive = false) {
  if (value === null) return;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > MAX_MM || (exclusive ? value <= minimum : value < minimum)) throw Error('Invalid LED aperture quantity');
}
/** Validate only the optional aperture fields; the owning request checks its exact keys. */
export function validateLedApertureRequestFields(value) {
  if (Object.hasOwn(value, 'cableRequests')) {
    if (!Array.isArray(value.cableRequests) || value.cableRequests.length > LED_CABLE_REQUEST_LIMIT) throw Error('LED cable request capacity exceeded');
    const ids = new Set(), links = new Set();
    for (const request of value.cableRequests) {
      if (request?.kind === 'existing-manual-hole') {
        fields(request, ['id', 'kind', 'holeId']);
        text(request.holeId, 256, true);
        if (request.holeId && links.has(request.holeId)) throw Error('Duplicate manual-hole reference');
        links.add(request.holeId);
      } else {
        fields(request, ['id', 'kind', 'componentId', 'face', 'x', 'y', 'diameterMm', 'clearanceMm', 'installationDiameterMm', 'installationUnknown', 'activity']);
        if (request.kind !== 'backing-point' || request.face !== 'inner-mounting' || !['independent', 'led-owned'].includes(String(request.activity)) || typeof request.installationUnknown !== 'boolean') throw Error('Unsupported cable aperture target or activity');
        text(request.componentId, 1024, true);
        quantity(request.x, -MAX_MM);
        quantity(request.y, -MAX_MM);
        quantity(request.diameterMm, 0, true);
        quantity(request.clearanceMm, 0);
        quantity(request.installationDiameterMm, 0, true);
      }
      text(request.id);
      if (ids.has(request.id)) throw Error('Duplicate cable request');
      ids.add(request.id);
    }
  }
  if (Object.hasOwn(value, 'mountingRecipes')) {
    if (!Array.isArray(value.mountingRecipes) || value.mountingRecipes.length > LED_MOUNT_RECIPE_LIMIT) throw Error('LED mounting recipe capacity exceeded');
    const ids = new Set(), products = new Set();
    for (const recipe of value.mountingRecipes) {
      fields(recipe, ['id', 'version', 'productKey', 'authority', 'method', 'datum', 'points']);
      for (const k of ['id', 'version', 'productKey']) text(recipe[k]);
      if (ids.has(recipe.id) || products.has(recipe.productKey)) throw Error('Duplicate mounting recipe or effective product');
      ids.add(recipe.id);
      products.add(recipe.productKey);
      fields(recipe.authority, ['kind', 'source']);
      if (!['manufacturer', 'operator-supplied'].includes(String(recipe.authority.kind))) throw Error('Invalid mounting source authority');
      text(recipe.authority.source, 1000);
      if (
        !['unknown', 'adhesive-no-hole', 'mechanical'].includes(String(recipe.method)) ||
        (recipe.datum !== null && recipe.datum !== 'module-centre-x-length-y-width') ||
        !Array.isArray(recipe.points) ||
        recipe.points.length > LED_MOUNT_POINT_LIMIT ||
        (recipe.method !== 'mechanical' && recipe.points.length !== 0)
      )
        throw Error('Unsupported mounting method, datum or point capacity');
      const keys = new Set();
      for (const point of recipe.points) {
        fields(point, ['key', 'x', 'y', 'diameterMm', 'installationDiameterMm', 'interfaceDiameterMm', 'edgeClearanceMm', 'minWallMm', 'peerClearanceMm', 'operation']);
        text(point.key);
        if (keys.has(point.key)) throw Error('Duplicate mounting point key');
        keys.add(point.key);
        if (!['drill-through', 'cut-through'].includes(String(point.operation))) throw Error('Unsupported mounting operation');
        quantity(point.x, -MAX_MM);
        quantity(point.y, -MAX_MM);
        for (const k of ['diameterMm', 'installationDiameterMm', 'interfaceDiameterMm']) quantity(point[k], 0, true);
        for (const k of ['edgeClearanceMm', 'minWallMm', 'peerClearanceMm']) quantity(point[k], 0);
      }
    }
  }
}
