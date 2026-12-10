export { buildGeometry, geometryInput, prepareGeometry, legacyPipeline } from './core.js';
export { deriveBackingEntries } from './entries.js';
export { paintFaces } from './vinyl.js';
export { buildGeometryExact, isVerifiedGeometry, runNativeTask, resetNativePreparation } from './native-client.js';
export { parseDxf, inspectDxf, createBoxSource, normalizeSource, nativeFromPoints, mirroredContour } from './dxf.js';
export { legacyElements, supportStations } from './supports.js';
export { boundsOf, pointInPart, diskFitsPart, segmentFitsPart, GeometryError } from './math.js';
