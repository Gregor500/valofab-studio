// Original Valofab authored reference contract; acceptance remains transient.

import { authoredFields, authoredId, authoredList, authoredNumber, authoredText } from '../../project/authoredValidation.js';

export const createWireSettings = () => ({ version: 1, entry: null, feedIds: [], maxLinkMm: null, maxStrandMm: null, maxModulesPerStrand: null, externalLinks: [], saved: null });
function point(v) {
  authoredFields(v, ['x', 'y']);
  authoredNumber(v.x, undefined, undefined, false);
  authoredNumber(v.y, undefined, undefined, false);
}
export function validateWireSettings(v) {
  authoredFields(v, ['version', 'entry', 'feedIds', 'maxLinkMm', 'maxStrandMm', 'maxModulesPerStrand', 'externalLinks', 'saved']);
  if (v.version !== 1) throw Error('Unsupported wiring settings.');
  if (v.entry !== null) {
    if (v.entry.kind === 'hole') {
      authoredFields(v.entry, ['kind', 'id']);
      authoredId(v.entry.id);
    } else {
      authoredFields(v.entry, ['kind', 'componentId', 'point']);
      if (v.entry.kind !== 'point') throw Error('Invalid wiring entry.');
      authoredText(v.entry.componentId, 1024, true);
      point(v.entry.point);
    }
  }
  authoredList(v.feedIds, 2);
  const ids = new Set();
  v.feedIds.forEach(id => authoredId(id, ids));
  for (const key of ['maxLinkMm', 'maxStrandMm', 'maxModulesPerStrand']) authoredNumber(v[key], Number.MIN_VALUE);
  if (v.maxModulesPerStrand !== null && !Number.isInteger(v.maxModulesPerStrand)) throw Error('Invalid wiring count.');
  authoredList(v.externalLinks, 128);
  const links = new Set();
  for (const link of v.externalLinks) {
    authoredFields(link, ['id', 'fromModuleId', 'toModuleId', 'waypoints', 'authority']);
    authoredId(link.id, links);
    if (link.fromModuleId !== null) authoredId(link.fromModuleId);
    authoredId(link.toModuleId);
    authoredText(link.authority, 1024, true);
    authoredList(link.waypoints, 256);
    link.waypoints.forEach(point);
  }
  if (v.saved !== null) {
    authoredFields(v.saved, ['inputDigest', 'strands']);
    authoredText(v.saved.inputDigest, 64, true);
    if (!/^[0-9a-f]{64}$/.test(v.saved.inputDigest)) throw Error('Invalid wiring digest.');
    authoredList(v.saved.strands, 2);
    const owned = new Set();
    let points = 0;
    for (const strand of v.saved.strands) {
      // Only reference polylines are persisted. Physical audit claims/curves stay in the current worker session.
      if (!strand || typeof strand !== 'object') throw Error('Invalid wiring strand.');
      const optional = Object.hasOwn(strand, 'sourceApproach');
      authoredFields(strand, optional ? ['moduleKeys', 'paths', 'lengthMm', 'sourceApproach'] : ['moduleKeys', 'paths', 'lengthMm']);
      if (optional) {
        authoredList(strand.sourceApproach, 1000);
        if (strand.sourceApproach.length < 2) throw Error('Invalid source approach reference.');
        strand.sourceApproach.forEach(point);
        points += strand.sourceApproach.length;
      }
      authoredList(strand.moduleKeys, 256);
      if (!strand.moduleKeys.length) throw Error('Empty wiring strand.');
      strand.moduleKeys.forEach(id => {
        authoredText(id, 1000, true);
        if (owned.has(id)) throw Error('Duplicate wiring module.');
        owned.add(id);
      });
      authoredList(strand.paths, 256);
      if (strand.paths.length !== strand.moduleKeys.length) throw Error('Incomplete wiring reference.');
      for (const path of strand.paths) {
        authoredList(path, 1000);
        points += path.length;
        if (path.length < 2) throw Error('Invalid wiring path.');
        path.forEach(point);
      }
      authoredNumber(strand.lengthMm, 0, 1e9, false);
    }
    if (owned.size > 256 || points > 65536 || !v.saved.strands.length) throw Error('Oversized wiring reference.');
  }
}
