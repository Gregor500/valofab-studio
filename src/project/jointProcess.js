import fields from '../ui/processFields.json' with { type: 'json' };
import { recipes } from '../profile/index.js';

const optionalLimits = new Set(['frontWebMin', 'backWebMin', 'frontHoleMin', 'backHoleMin', 'frontRadiusMin', 'backRadiusMin', 'returnWebMin', 'returnFormRadiusMin', 'frontEdgeError', 'backEdgeError', 'returnEdgeError', 'frontStockError', 'backStockError', 'depthError', 'seatError']);
export const processFieldsFor = joint => fields.filter(field => field.recipes.includes(joint.recipe) || (joint.lighting === 'FRONT_PLUS_HALO' && ['clearRearRef', 'standoffRef'].includes(field.key)));
export const emptyJointProcess = recipe => ({ recipe, revision: 1, ...Object.fromEntries(fields.filter(field => field.recipes.includes(recipe)).map(field => [field.key, null])) });

/** A measured record keeps its own historical recipe when the current profile changes. */
export function validateJointProcess(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || record.revision !== 1 || !recipes.some(recipe => recipe.id === record.recipe) || Object.keys(record).some(key => !['recipe', 'revision'].includes(key) && !fields.some(field => field.key === key)))
    throw new Error('Invalid joint process record.');
  for (const field of fields) {
    const present = Object.hasOwn(record, field.key), value = record[field.key];
    if (!present) {
      if (field.recipes.includes(record.recipe) && !optionalLimits.has(field.key)) throw new Error('Missing joint process field: ' + field.key);
    } else if (value !== null && (field.type === 'text' ? typeof value !== 'string' || !value.trim() || !/^[-A-Za-z0-9 .:#_/]{1,100}$/.test(value) : typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 100000)) throw new Error('Invalid joint process field: ' + field.key);
  }
  return record;
}
