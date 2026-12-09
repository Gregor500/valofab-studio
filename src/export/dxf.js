import { buildUntrustedNativeEntities } from '../geometry/native/dxfWriter.js';
import { transformNative } from '../geometry/native/model.js';
import { DeliveryLedger, verifyDeliveryFile, decodeDeliveryDXF } from '../geometry/native/deliveryVerification.js';
import { hashBytes } from '../geometry/digest.js';
import { nativeFromPoints } from '../geometry/dxf.js';
import { boundsOf } from '../geometry/math.js';

const encoder = new TextEncoder();
const pair = (code, value) => `${code}\n${value}\n`;
const safeText = text =>
  String(text)
    .replace(/[\r\n\0]/g, ' ')
    .slice(0, 2048);
const point = (p, code = 10) => pair(code, p.x) + pair(code + 10, p.y) + pair(code + 20, 0);

const section = (name, body) => pair(0, 'SECTION') + pair(2, name) + body + pair(0, 'ENDSEC');
const tableHandles = { LTYPE: '30', LAYER: '31', BLOCK_RECORD: '32', STYLE: '33' };
const table = (name, rows) => pair(0, 'TABLE') + pair(2, name) + pair(5, tableHandles[name]) + pair(330, '0') + pair(100, 'AcDbSymbolTable') + pair(70, rows.length) + rows.join('') + pair(0, 'ENDTAB');
const symbol = (type, handle, subclass, body) => pair(0, type) + pair(5, handle) + pair(330, tableHandles[type]) + pair(100, 'AcDbSymbolTableRecord') + pair(100, subclass) + body;
const entity = (type, layer, subclass, body, handle) => pair(0, type) + (handle ? pair(5, handle) + pair(330, '1F') : '') + pair(100, 'AcDbEntity') + pair(8, layer) + pair(100, subclass) + body;

export function writeDxf(chunks, labels = [], labelOrigin = { x: 0, y: -20, step: -6 }) {
  let handle = 0x100;
  const nextHandle = () => (handle++).toString(16).toUpperCase();
  const layers = new Set(['0', 'Manufacturing_Info']), records = [];
  for (const chunk of chunks) {
    const groups = chunk.trimEnd().split('\n');
    let record = '';
    for (let i = 0; i < groups.length; i += 2) {
      const code = Number(groups[i]), value = groups[i + 1];
      if (code === 0 && record) {
        records.push(record);
        record = '';
      }
      if (code === 8) layers.add(value);
      record += pair(code, value);
    }
    if (record) records.push(record);
  }
  let header = pair(9, '$ACADVER') + pair(1, 'AC1021') + pair(9, '$INSUNITS') + pair(70, 4);
  for (const name of ['$INSBASE', '$PINSBASE', '$UCSORG', '$PUCSORG']) header += pair(9, name) + point({ x: 0, y: 0 });
  for (const name of ['$UCSXDIR', '$PUCSXDIR']) header += pair(9, name) + point({ x: 1, y: 0 });
  for (const name of ['$UCSYDIR', '$PUCSYDIR']) header += pair(9, name) + point({ x: 0, y: 1 });
  const variables = { LUNITS: [70, 2], AUNITS: [70, 0], ANGDIR: [70, 0], ANGBASE: [50, 0], MEASUREMENT: [70, 1], UNITMODE: [70, 0], ELEVATION: [40, 0], PELEVATION: [40, 0], THICKNESS: [40, 0] };
  for (const [name, [code, value]] of Object.entries(variables)) header += pair(9, '$' + name) + pair(code, value);
  const lineType = symbol('LTYPE', '10', 'AcDbLinetypeTableRecord', pair(2, 'Continuous') + pair(70, 0) + pair(3, 'Solid line') + pair(72, 65) + pair(73, 0) + pair(40, 0));
  const layerRows = [...layers].map(name => symbol('LAYER', nextHandle(), 'AcDbLayerTableRecord', pair(2, name) + pair(70, 0) + pair(62, 7) + pair(6, 'Continuous')));
  const blockRecord = symbol('BLOCK_RECORD', '1F', 'AcDbBlockTableRecord', pair(2, '*Model_Space'));
  const style = symbol('STYLE', '11', 'AcDbTextStyleTableRecord', pair(2, 'Standard') + pair(70, 0) + pair(40, 0) + pair(41, 1) + pair(50, 0) + pair(71, 0) + pair(42, 4) + pair(3, 'txt') + pair(4, ''));
  const tables = table('LTYPE', [lineType]) + table('LAYER', layerRows) + table('BLOCK_RECORD', [blockRecord]) + table('STYLE', [style]);
  const chunksWithIds = records.map(record => {
    const groups = record.trimEnd().split('\n');
    return pair(0, groups[1]) + pair(5, nextHandle()) + pair(330, '1F') + groups.slice(2).join('\n') + '\n';
  });
  labels.forEach((text, i) => chunksWithIds.push(entity('TEXT', 'Manufacturing_Info', 'AcDbText', point({ x: labelOrigin.x, y: labelOrigin.y + i * labelOrigin.step }) + pair(40, 4) + pair(1, safeText(text)) + pair(7, 'Standard') + pair(100, 'AcDbText'), nextHandle())));
  const blocks = entity('BLOCK', '0', 'AcDbBlockBegin', pair(2, '*Model_Space') + pair(70, 0) + point({ x: 0, y: 0 }) + pair(3, '*Model_Space') + pair(1, ''), '20') + entity('ENDBLK', '0', 'AcDbBlockEnd', '', '21');
  return encoder.encode(section('HEADER', header) + section('CLASSES', '') + section('TABLES', tables) + section('BLOCKS', blocks) + section('ENTITIES', chunksWithIds.join('')) + section('OBJECTS', '') + pair(0, 'EOF'));
}

export function circleEntity(center, radius, layer, mirrorY = true) {
  return entity('CIRCLE', layer, 'AcDbCircle', point({ x: center.x, y: mirrorY ? -center.y : center.y }) + pair(40, radius));
}

export function lineEntity(a, b, layer, mirrorY = true) {
  const reflect = p => ({ x: p.x, y: mirrorY ? -p.y : p.y });
  return entity('LINE', layer, 'AcDbLine', point(reflect(a)) + point(reflect(b), 11));
}

export function productionDxf(model, family, options = {}) {
  const parts = options.parts || model.parts[family];
  const chunks = [], boundaries = [], auxiliary = [], centres = [];
  const s = model.input.settings;
  const labels = [safeText(`Valofab ${family}; millimetres; project ${model.input.name || 'Untitled'}`)];
  if (options.color) labels.push(safeText(`Vinyl film color ${options.color}`));
  if (family === 'glass') labels.push(safeText(`Front stock ${s.materialThickness ?? 4} mm; router diameter ${s.glassRouterBitDiameter ?? 0} mm; globally mirrored X`));
  if (family === 'backing') labels.push(safeText(`Backing router diameter ${s.backingRouterBitDiameter ?? 0} mm; final perimeter is the bending reference`));
  const addLoop = (part, loop, layer, operationKind = 'stock', operationPartId = part.id) => {
    if (!loop.native) throw new Error('Display-only geometry cannot be exported as a cut.');
    const native = family === 'glass' ? transformNative(loop.native, -1, 1) : loop.native;
    chunks.push(buildUntrustedNativeEntities(transformNative(native, 1, -1), layer));
    boundaries.push({ operationId: `${family === 'supports' ? 'rear-frame' : family === 'glass' ? `glass-${operationKind}` : family}:${operationPartId}`, borderId: loop.id, layer, contour: native, ownerId: part.id, hole: loop.role === 'hole', operationKind });
  };
  for (const part of parts) {
    for (let i = 0; i < part.loops.length; i++) {
      const layer = family === 'glass' ? (i ? 'Glass_Original_Holes' : 'Glass_Original') : family === 'backing' ? (i ? 'Backing_Holes' : 'Backing') : family === 'supports' ? 'RearFrame_Outer' : i ? 'Vinyl_Holes' : 'Vinyl';
      addLoop(part, part.loops[i], layer, family === 'glass' ? 'original' : 'stock');
    }
    if (family === 'glass')
      for (const operation of part.operations.filter(o => o.kind === 'rebate')) {
        labels.push(safeText(`Glass ${part.id}: rear shoulder ${operation.inset} mm; depth ${operation.depth} mm; stock ${operation.stock ?? s.materialThickness ?? 4} mm; face ${operation.face}`));
        for (const loop of operation.loops) addLoop(part, loop, loop.role === 'hole' ? 'Glass_Offset_Holes' : 'Glass_Offset', 'offset', operation.partId || part.id);
      }
    for (const bore of part.bores) {
      const layer = family === 'supports' ? 'RearFrame_Holes' : bore.layer;
      if (layer === 'Cable_Entry_Holes' || bore.feature) auxiliary.push({ layer, curve: { kind: 'circle', center: { x: bore.x, y: bore.y }, radius: bore.radius }, ...(bore.feature ? { feature: bore.feature } : {}) });
      else chunks.push(circleEntity(bore, bore.radius, layer));
    }
    for (const guide of part.guides.filter(g => g.kind === 'line')) {
      if (guide.layer === 'LED_CENTRES_NONCUT' && family === 'backing') {
        chunks.push(lineEntity(guide.a, guide.b, guide.layer));
        if (!centres.some(c => c.id === guide.pointId)) centres.push({ id: guide.pointId, partId: part.id, x: (guide.a.x + guide.b.x) / 2, y: (guide.a.y + guide.b.y) / 2 });
      } else if (family === 'supports') chunks.push(lineEntity(guide.a, guide.b, 'RearFrame_Centerline'));
    }
  }
  auxiliary.sort((a, b) => Number(!!a.feature) - Number(!!b.feature));
  if (family === 'backing')
    for (const mark of model.backingEngraving?.marks || []) {
      const feature = key => ({ id: ['led-features-v1', mark.moduleId, mark.componentId, 'inner-mounting', key].map(encodeURIComponent).join('/'), sourceId: mark.moduleId, componentId: mark.componentId, operation: 'engrave', face: 'inner-mounting' });
      auxiliary.push(
        { layer: 'LED_ENGRAVE', feature: feature('footprint'), curve: { kind: 'polyline', sourceType: 'LWPOLYLINE', closed: true, vertices: mark.footprint.map(point => ({ point, bulge: 0 })) } },
        { layer: 'LED_ENGRAVE', feature: feature('orientation-tick'), curve: { kind: 'line', a: mark.tick[0], b: mark.tick[1] } },
        { layer: 'LED_ENGRAVE', feature: feature('label'), text: mark.label, ...mark.text },
      );
    }
  if (centres.length) labels.push('Exclude LED_CENTRES_NONCUT from CAM: centre crosses are placement references only.');
  const bounds = boundsOf(parts.flatMap(part => part.loops.flatMap(loop => loop.points)).map(p => ({ x: family === 'glass' ? -p.x : p.x, y: -p.y })));
  const dimensions = { '2500x1250': [2500, 1250], '3000x1500': [3000, 1500] }[s.workArea];
  const workArea = dimensions ? { width: dimensions[0], height: dimensions[1] } : null;
  const origin = workArea ? { x: bounds.x + (bounds.width - workArea.width) / 2, y: bounds.y + (bounds.height - workArea.height) / 2 } : bounds;
  if (workArea) {
    chunks.push(buildUntrustedNativeEntities(nativeFromPoints([origin, { x: origin.x + workArea.width, y: origin.y }, { x: origin.x + workArea.width, y: origin.y + workArea.height }, { x: origin.x, y: origin.y + workArea.height }]), 'WorkArea'));
    labels.push('Exclude WorkArea from CAM: centred stock-size reference only; no nesting or fit approval.');
  }
  const intent = {
    id: `${family}${options.color || ''}:${model.fingerprint}`,
    family: family === 'supports' ? 'rear-frame' : family,
    boundaries,
    labels,
    workArea,
    mirrorY: true,
    legacy: model.source.contours.some(c => c.authority === 'linear'),
    ...(centres.length ? { centreReferences: centres, centreMarkSizeMm: Number(model.input.pointLayout.markSizeMm ?? model.input.pointLayout.markSize ?? 10) } : {}),
    ...((family === 'backing' || family === 'supports') && model.supportIntent ? { supports: model.supportIntent } : {}),
    ...(auxiliary.length ? { auxiliary, auxiliaryInventory: { manualCableCount: auxiliary.filter(a => !a.feature).length, features: auxiliary.flatMap(a => (a.feature ? [a.feature] : [])) } } : {}),
  };
  const auxiliaryChunks = auxiliary.map(a => {
    const c = a.curve;
    if (c?.kind === 'circle') return circleEntity(c.center, c.radius, a.layer);
    if (c?.kind === 'line') return lineEntity(c.a, c.b, a.layer);
    if (c?.kind === 'polyline') return buildUntrustedNativeEntities(transformNative(nativeFromPoints(c.vertices.map(v => v.point)), 1, -1), a.layer);
    if (!c && typeof a.text === 'string') return entity('TEXT', a.layer, 'AcDbText', point({ x: a.anchor.x, y: -a.anchor.y }) + pair(40, a.height) + pair(50, -a.angle) + pair(1, safeText(a.text)) + pair(7, 'Standard') + pair(100, 'AcDbText'));
    throw new Error('Unsupported reviewed auxiliary feature.');
  });
  const bytes = writeDxf([...chunks, ...auxiliaryChunks], labels, { x: origin.x, y: Math.max(bounds.maxY, origin.y + (workArea?.height || bounds.height)) + 20, step: 7.5 });
  return { bytes, intent };
}

export function inspectionDxf(model) {
  const labels = ['NONCUT INSPECTION ONLY - exclude every layer from CAM.', safeText(`Profile ${model.input.joint?.recipe || 'legacy'}; no machining approval`)];
  const chunks = [];
  for (const contour of model.source.contours) chunks.push(buildUntrustedNativeEntities(transformNative(contour.native, 1, -1), 'Joint_Inspection_NONCUT'));
  for (const part of model.parts.glass)
    for (const guide of part.guides.filter(g => g.kind === 'loop')) {
      for (let i = 0; i < guide.points.length; i++) chunks.push(lineEntity(guide.points[i], guide.points[(i + 1) % guide.points.length], 'Joint_Interior_NONCUT'));
    }
  const bytes = writeDxf(chunks, labels);
  const decoded = decodeDeliveryDXF(bytes, new DeliveryLedger(0));
  if (decoded.entities.some(e => !['Joint_Inspection_NONCUT', 'Joint_Interior_NONCUT', 'Manufacturing_Info'].includes(e.layer))) throw new Error('Inspection output contains an unexpected cutting layer.');
  return { bytes, proof: { sha256: hashBytes(bytes), bytes: bytes.length, scope: 'NONCUT', entities: decoded.entities.length } };
}

export function verifyProductionFile(file, used = 0) {
  const ledger = new DeliveryLedger(used);
  const report = verifyDeliveryFile(file.bytes, file.intent, ledger);
  return { ...report, workUsed: ledger.used };
}
