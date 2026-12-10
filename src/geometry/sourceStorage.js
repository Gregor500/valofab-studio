// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
const SOURCE_BYTES = 20 * 1024 * 1024;
const SOURCE_NODES = 15e5;
class SourceCapacityError extends Error {
  constructor(code) {
    const detail = code === 'bytes' ? 'Input exceeds the 20 MiB aggregate limit.' : code === 'nonfinite' ? 'Invalid numeric value.' : code === 'fields' ? 'Unsupported field name or shape.' : code === 'cycle' ? 'Cyclic input.' : code === 'depth-or-nodes' ? 'Input is too complex.' : '';
    super(`Source capacity blocked (${code}). ${detail ? detail + ' ' : ''}The original job remains available; reduce the active source before manufacturing.`);
    this.code = code;
    this.name = 'SourceCapacityError';
  }
  code;
}
class BoundedNonfiniteSourceError extends SourceCapacityError {
  constructor() {
    super('nonfinite');
    this.name = 'BoundedNonfiniteSourceError';
  }
}
const capacityFailure = code => {
  throw new SourceCapacityError(code);
};
// Fixed field metadata preserves the original descriptor checks and their order.
// This is a whitelist, not executable logic or encoded geometry.
const knownFields = `
t_c c_p v H_c s c_c e_o p_z z_0 capStockRef capJoinRef capFormRef trimSectionRef trimFormRef trimSeatRef
capGaugeMm capEdgeError capEndError capRadiusMin capBearingMin trimFrontMin trimFrontMax trimContactMinZ
trimContactMaxZ hoodLot hoodFormRef hoodBondRef nestJoinRef hoodMm hoodEdgeError hoodFormRadiusMin
hoodWebMin hoodEndError r S h t_a c_n H_a L_o returnFabRef frontJoinRef rearFixRef clearRearRef
standoffRef frontGapMin frontGapMax rearContactMin joint jointProcess d t_s c_s c_z h_s supplierRef
attachmentRef insertLot landMin insertMm insertError centringError bottomMin bottomMax contactMin
contactGapMax sweepError frontWebMin backWebMin frontHoleMin backHoleMin frontRadiusMin backRadiusMin
returnWebMin returnFormRadiusMin frontEdgeError backEdgeError returnEdgeError frontStockError
backStockError depthError seatError setupRef frontLot backLot returnLot toolRef frontMm backMm returnMm
fluteMm breakthroughMm clearBelowMm clearMinX clearMaxX clearMinY clearMaxY minLipMm minEngagementMm
requiredFitAllowanceMm recipe T_f T_b D t_m c_b c_f z_g radial axial by pointLayout markSizeMm
ledManufacturing independentSourceDigest cableRequests mountingRecipes holeId activity datum
interfaceDiameterMm edgeClearanceMm minWallMm peerClearanceMm operation request applied marks mounting
cable omissions family sourceDigest productKey products key targets contourDigest degreeChart startDeg
endDeg xSign ySign a acceptedDigest actionStage activeMode activeProfile alongMm angle angleDeg
applicableCapsW approvalDigest assetId assets attachmentTrimCutDepth attachmentTrimRouterBitDiameter
authoredCurves authority autoWire b backingDrainage backingEntries backingOffset
backingRouterBitDiameter basis beamAngleDeg bendMarks bendRadiusMm body borderId borderIds borders
bothEndFeedMax box boxHeight boxWidth brightness bulge byteLength bytesBase64 cableRadiusMm
canonicalizationVersion catalogRevision center centerline chamferLength changeReasons changes
circularDiameterMm clearanceMm closed coats code color componentCounts componentId componentMarks
confirmation confirmationDigest confirmedSourceDepthMm connection connector contract controls
coordinates cornerArcs cornerIndex cornerTreatment count createdAt crossMm currentA currentView curve
customGlassType customMaterialColor cutDepth cutLossMm cutouts decoderVersion defaultProvenance degree
densityMode depth depthConfirmed depthMm developedLength diagnostics diameterMm displayName distribution
domain domainId edge editors elements eligible emissionOriginMm enabled end endTangent engineVersion
entityRef entries entry entryApproved envelope excludedSeatKeys externalLinks face faceConfirmed
faceInnerZMm faceRecipe factor factoryLinkMm factoryPitchMm feedId feedIds feeds fidelity finishes fit
flags flipY fluxLm format frame frameFlange frameHoleSpacing fromModuleId gap gapMm geometrySha256
glandAuthority glassMachining glassOffset glassRelation glassRouterBitDiameter
glassRouterLinkedToChamfer glassType guide headerCode height heightMm holes hotLoopOhmPerM id importIds
importedAt imports innerOutline input inputDigest installation installationDiameterMm
installationDownDeg installationUnknown interfaceOhm interval intervals isAttachmentTrimCutDepthHalf
isCutDepthThrough isImported kind knots label layers ledEngraving legacyArchive legacyBorderIds length
lengthMm letter lighting lightingPreview lineageRoot location locked loop major manifestVersion
manualLayout manualQuantities manualRearFrameLines manualRole manualSpacing mapDigest material
materialColor materialThickness materials maxCurrentA maxDepthMm maxDropV maxLengthMm maxLinkMm
maxModules maxModulesPerStrand maxPitchMm maxStrandMm memberId members message method metric minDepthMm
mm mode moduleIds moduleKeys modules mountZMm mountingHoles name native nextModuleId nominalLm nominalW
normal notes operations opticalGapMm orderQuantity orphaned outerOutline output outward overrides p1 p2
packing page parameterInterval parent parentId parentLengthMm parentSnapshot partId parts paths
perimeter permissibleA permissibleW physicalData pinned pitchMm placementOrigins point points polarity
policy policyVersion polygon port portIds preDrainageComponentId product productChoice productId
productOverrides productPorts productVersion profiles project protectionAllowanceMm provenance qx qy
radius radiusMm radiusScale ratedCurrentA ratedW ratio rearFrame rearFrameEdgeClearance
rearFrameHoleSpacing rearFrameInset rearFrameProfileWidth reason rebateDepthMm rebateFace recordDigest
regionId repairApplied reserveFraction reserveMm reversed revision revisions role rootId routes rowAngle
rows saved savedAt scaleToMm schemaVersion seatKey sectionFace segments selection
serviceEnvelopeConfirmed serviceMm severity shape sharedLoopOhm shop showVinylMapping sideDepth
sideThickness singleFeedMax snapshot source sourceApproach sourceContext sourceHandle sourceIds
sourceLoopOhm sourceNormal sourceSnapshot sourceT sourceType sources spans stack start startTangent
stock stockSide stockSideConfirmed straightExitMm strandCount strands stripOutline surfaceGapMm sweep
system target targetCdM2 terminationMm textEncoding thicknessMm toModuleId tolerances tombstones
totalCount totalLength transmission trimRole type unit unitBasis units unitsConfirmed updatedAt url
usableMm utilization value version vertices vinylRegions visible voltage warningsAcknowledged waypoints
weightG weights width widthMm workArea x y z
`
  .trim()
  .split(/\s+/);
const projections = /* @__PURE__ */ new WeakSet();
const reserved = key => ['__proto__', 'constructor', 'prototype'].includes(key);
function recordShape(value, knownDescriptors = true) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return capacityFailure('record');
  if (knownDescriptors && !projections.has(value))
    for (const key of knownFields) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (d && (!d.enumerable || !('value' in d))) capacityFailure('descriptor');
    }
  if (knownDescriptors && !projections.has(value)) {
    const selected = Object.getOwnPropertyDescriptor(value, 'activeProfile')?.value;
    const profiles = Object.getOwnPropertyDescriptor(value, 'profiles')?.value;
    if (typeof selected === 'string' && profiles && typeof profiles === 'object') {
      stringBytes(selected);
      const d = Object.getOwnPropertyDescriptor(profiles, selected);
      if (d && (!d.enumerable || !('value' in d))) capacityFailure('descriptor');
    }
  }
}
function dataRecord(value, fields) {
  recordShape(value);
  let count = 0, bytes = 2;
  for (const key in value) {
    if (!Object.hasOwn(value, key)) capacityFailure('prototype');
    if (++count > SOURCE_NODES) capacityFailure('depth-or-nodes');
    if (reserved(key) || (fields && !fields.includes(key))) capacityFailure('fields');
    const cost = stringBytes(key, SOURCE_BYTES - bytes, true) + 1 + (count > 1 ? 1 : 0);
    if (cost > SOURCE_BYTES - bytes) capacityFailure('bytes');
    bytes += cost;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!('value' in d)) capacityFailure('descriptor');
  }
  if (fields && count !== fields.length) capacityFailure('fields');
  return value;
}
function dataArray(value, maximum = SOURCE_NODES) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > maximum) return capacityFailure('array-count');
  const digits = String(Math.max(0, value.length - 1)).length;
  for (const key in value) {
    if (!Object.hasOwn(value, key)) capacityFailure('prototype');
    if (key.length > digits) capacityFailure('array-fields');
    const i = Number(key);
    if (!Number.isInteger(i) || i < 0 || i >= value.length || String(i) !== key) capacityFailure('array-fields');
  }
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d?.enumerable || !('value' in d)) capacityFailure('array-descriptor');
  }
  return value;
}
function stringBytes(text, remaining = SOURCE_BYTES, json = false) {
  let bytes = json ? 2 : 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (json && (c === 34 || c === 92)) bytes += 2;
    else if (json && c < 32) bytes += [8, 9, 10, 12, 13].includes(c) ? 2 : 6;
    else if (c < 128) bytes++;
    else if (c < 2048) bytes += 2;
    else if (c >= 55296 && c <= 56319 && i + 1 < text.length && text.charCodeAt(i + 1) >= 56320 && text.charCodeAt(i + 1) <= 57343) {
      bytes += 4;
      i++;
    } else if (c >= 55296 && c <= 57343) bytes += json ? 6 : 3;
    else bytes += 3;
    if (bytes > remaining) capacityFailure('bytes');
  }
  if (bytes > remaining) capacityFailure('bytes');
  return bytes;
}
function walkSource(value, maxDepth, build, knownDescriptors = true) {
  let bytes = 0, retainedBytes = 0, nodes = 0, nonfinite = false;
  const active = /* @__PURE__ */ new Set();
  const charge = (n, serialized = true) => {
    if (!Number.isSafeInteger(n) || n < 0 || n > SOURCE_BYTES - retainedBytes) capacityFailure('bytes');
    retainedBytes += n;
    if (serialized) bytes += n;
  };
  const visit = (v, depth, serialized = true) => {
    if (++nodes > SOURCE_NODES || depth > maxDepth) capacityFailure('depth-or-nodes');
    if (v === null || v === void 0) {
      charge(4, serialized);
      return v;
    }
    if (typeof v === 'string') {
      charge(stringBytes(v, SOURCE_BYTES - retainedBytes, true));
      return v;
    }
    if (typeof v === 'boolean') {
      charge(v ? 4 : 5);
      return v;
    }
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) {
        nonfinite = true;
        charge(4);
      } else charge(String(Object.is(v, -0) ? 0 : v).length);
      return v;
    }
    if (typeof v !== 'object') capacityFailure('data-type');
    const object = v;
    if (active.has(object)) capacityFailure('cycle');
    active.add(object);
    try {
      const reuse = projections.has(object);
      if (Array.isArray(v)) {
        const array = dataArray(v, SOURCE_NODES - nodes);
        charge(2 + Math.max(0, array.length - 1));
        const out2 = build && !reuse ? [] : void 0;
        for (let i = 0; i < array.length; i++) {
          const item = Object.getOwnPropertyDescriptor(array, String(i)).value;
          const child = visit(item, depth + 1);
          out2?.push(child);
        }
        if (out2) {
          Object.freeze(out2);
          projections.add(out2);
        }
        return out2 ?? (reuse ? v : void 0);
      }
      recordShape(v, knownDescriptors);
      charge(2);
      const out = build && !reuse ? {} : void 0;
      let count = 0, retainedCount = 0;
      for (const key in v) {
        if (!Object.hasOwn(v, key)) capacityFailure('prototype');
        if (nodes >= SOURCE_NODES) capacityFailure('depth-or-nodes');
        if (reserved(key)) capacityFailure('fields');
        const keyCost = stringBytes(key, SOURCE_BYTES - retainedBytes, true) + 1;
        charge((retainedCount++ ? 1 : 0) + keyCost, false);
        const descriptor = Object.getOwnPropertyDescriptor(v, key);
        if (!('value' in descriptor)) capacityFailure('descriptor');
        const item = descriptor.value;
        if (item !== void 0) bytes += (count++ ? 1 : 0) + keyCost;
        const child = visit(item, depth + 1, item !== void 0);
        if (out) out[key] = child;
      }
      if (out) {
        Object.freeze(out);
        projections.add(out);
      }
      return out ?? (reuse ? v : void 0);
    } finally {
      active.delete(object);
    }
  };
  const projected = visit(value, 0);
  return { bytes, retainedBytes, nodes, nonfinite, value: projected };
}
function inspectSourceStorage(value, maxDepth = 32, knownDescriptors = true) {
  const { bytes, retainedBytes, nodes, nonfinite } = walkSource(value, maxDepth, false, knownDescriptors);
  if (nonfinite) throw new BoundedNonfiniteSourceError();
  return { bytes, retainedBytes, nodes };
}
function projectSourceStorage(value, maxDepth = 32) {
  const result = walkSource(value, maxDepth, true);
  if (result.nonfinite) throw new BoundedNonfiniteSourceError();
  return result.value;
}
export { BoundedNonfiniteSourceError, SOURCE_BYTES, SourceCapacityError, capacityFailure, dataArray, dataRecord, inspectSourceStorage, projectSourceStorage, stringBytes };
