import { engineeringDigest } from '../geometry/digest.js';
import { queryNativeContour } from '../geometry/native/queries.js';
import { nativeQueryArithmetic as arithmetic } from '../geometry/native/verification.js';
import { auditLighting, projectLightingSnapshot } from '../lighting/retained.js';
import { annotationPoint } from '../lighting/annotations.js';
import { boundsOf } from '../geometry/math.js';

const measures = new WeakMap();
function nativeArea(part) {
  let total = [0, 0];
  for (const [i, loop] of part.loops.entries()) {
    if (!loop.native) return null;
    if (!measures.has(loop.native)) {
      const span = loop.native.spans[0], curve = span.curve, pi = [arithmetic.down(Math.PI), arithmetic.up(Math.PI)];
      const full = loop.native.spans.length === 1 && span.interval[1] - span.interval[0] === 2 * Math.PI;
      const area =
        full && curve.kind === 'circle'
          ? arithmetic.mul(pi, arithmetic.square(arithmetic.exact(curve.radius)))
          : full && curve.kind === 'ellipse'
            ? arithmetic.mul(pi, arithmetic.mul(arithmetic.add(arithmetic.square(arithmetic.exact(curve.major.x)), arithmetic.square(arithmetic.exact(curve.major.y))), arithmetic.exact(curve.ratio)))
            : null;
      measures.set(loop.native, area ? { status: 'verified', area } : queryNativeContour(loop.native, 200000, 1));
    }
    const result = measures.get(loop.native);
    if (result.status !== 'verified') return null;
    const a = result.area, area = a[0] >= 0 ? a : a[1] <= 0 ? arithmetic.neg(a) : [0, Math.max(-a[0], a[1])];
    total = i ? arithmetic.sub(total, area) : area;
  }
  for (const bore of part.bores) total = arithmetic.sub(total, arithmetic.mul([arithmetic.down(Math.PI), arithmetic.up(Math.PI)], arithmetic.square(arithmetic.exact(bore.radius))));
  return total[0] >= 0 && total.every(Number.isFinite) ? total : null;
}

/** Identity uses authored geometry inputs, so preview/exact preparation and shop edits share targets. */
export function shopParts(project, geometry) {
  const e = project.editors[project.activeMode], settings = {};
  for (const key of [
    'joint',
    'profiles',
    'activeProfile',
    'boxWidth',
    'boxHeight',
    'chamferLength',
    'cornerTreatment',
    'glassRelation',
    'glassRouterBitDiameter',
    'backingRouterBitDiameter',
    'manualRearFrameLines',
    'rearFrameProfileWidth',
    'rearFrameHoleSpacing',
    'rearFrameEdgeClearance',
    'sideDepth',
  ])
    if (e[key] !== undefined) settings[key] = e[key];
  if (e.backingDrainage) settings.backingDrainage = { enabled: e.backingDrainage.enabled, circularDiameterMm: e.backingDrainage.circularDiameterMm ?? null, cutouts: e.backingDrainage.cutouts.map(({ confirmationDigest, ...cut }) => cut) };
  const source = engineeringDigest({ settings, contours: geometry.source.contours.map(c => ({ id: c.id, role: c.role, native: c.native })) });
  const groups = Object.entries(roles).flatMap(([family, role]) => (family === 'vinyl' && geometry.vinylColors?.length ? geometry.vinylColors.map(g => ({ family, role, ...g })) : [{ family, role, color: null, parts: geometry.parts[family] || [] }]));
  const records = groups.flatMap(g => g.parts.map(part => ({ part, role: g.role, family: g.family, color: g.color, componentId: (part.componentId || part.id) + (g.color ? ':' + g.color : ''), physical: g.role !== 'rear-support', product: null })));
  for (const part of geometry.parts.backing || []) records.push({ part, role: 'body', family: 'body', color: null, componentId: part.componentId || part.id, physical: false, product: null });
  for (const module of e.lighting.enabled ? e.lighting.modules : []) {
    const body = module.product.body, radians = (module.angle * Math.PI) / 180;
    const ring = body
      ? [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y]) => ({ x: module.x + ((x * body.length) / 2) * Math.cos(radians) - ((y * body.width) / 2) * Math.sin(radians), y: module.y + ((x * body.length) / 2) * Math.sin(radians) + ((y * body.width) / 2) * Math.cos(radians) }))
      : [];
    records.push({
      role: 'led',
      family: 'led',
      componentId: module.id,
      color: null,
      physical: true,
      product: module.product,
      part: { id: module.id, rings: [ring], loops: [], bores: [], operations: [], area: body ? body.length * body.width : null, bounds: { width: body?.length ?? null, height: body?.width ?? null } },
    });
  }
  return records.map(record => {
    const { part, role, componentId, color, product } = record;
    const partId = role + ':' + encodeURIComponent(componentId) + ':' + engineeringDigest({ source, role, componentId, color, product }).slice(0, 20);
    const aliases = [];
    if (part.native && ['backing', 'vinyl', 'body'].includes(role)) aliases.push(role + ':' + encodeURIComponent(componentId) + ':' + engineeringDigest({ native: engineeringDigest({ stock: role === 'vinyl' ? 'vinyl' : 'backing', expected: part.native }), componentId, color, product }).slice(0, 20));
    const perimeterMm =
      role === 'rear-support'
        ? (part.guides || []).filter(g => g.layer === 'RearFrame_Centerline').reduce((sum, g) => sum + Math.hypot(g.a.x - g.b.x, g.a.y - g.b.y), 0)
        : (part.rings || []).reduce((sum, ring) => sum + ring.reduce((n, p, i) => n + Math.hypot(p.x - ring[(i + 1) % ring.length].x, p.y - ring[(i + 1) % ring.length].y), 0), 0) + (role === 'body' ? 0 : (part.bores || []).reduce((sum, bore) => sum + 2 * Math.PI * bore.radius, 0));
    let netArea = role === 'rear-support' ? null : role === 'body' ? (Number.isFinite(e.sideDepth) ? perimeterMm * e.sideDepth : null) : Number.isFinite(part.area) ? part.area - (part.bores || []).reduce((sum, h) => sum + Math.PI * h.radius ** 2, 0) : null;
    const nativeMeasured = geometry.manufacturing.verified && part.loops.length && !['body', 'rear-support'].includes(role);
    const areaBoundsMm2 = nativeMeasured ? nativeArea(part) : null;
    if (nativeMeasured) netArea = areaBoundsMm2 ? areaBoundsMm2[0] + (areaBoundsMm2[1] - areaBoundsMm2[0]) / 2 : null;
    return { ...record, partId, aliases, perimeterMm, areaMm2: netArea !== null && netArea >= 0 ? netArea : null, quantityPerAssembly: record.physical ? 1 : null, areaBoundsMm2, areaBasis: nativeMeasured ? 'native-area-enclosure' : 'nominal-geometry-estimate' };
  });
}

const encoder = new TextEncoder();
const roles = { glass: 'glass', backing: 'backing', vinyl: 'vinyl', supports: 'rear-support' };
const text = value => String(value ?? 'Unknown').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const csv = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const amount = value => (Number.isFinite(value) ? Number(value.toFixed(5)) : null);
const table = (headers, rows) => `<table><thead><tr>${headers.map(h => `<th>${text(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(v => `<td>${text(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const shell = (title, body, draft) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>${text(title)}</title><style>body{font:13px Arial;color:#243c4b;max-width:1100px;margin:32px auto;padding:0 20px}h1{font-size:26px;font-weight:500}h2{font-size:18px;margin-top:30px}table{border-collapse:collapse;width:100%;margin:16px 0}td,th{border-bottom:1px solid #becbd0;padding:8px;text-align:left}th{background:#edf1f2}svg{max-width:100%;max-height:600px}small{color:#647d8e}@media print{body{margin:0}}</style><h1>${draft ? 'DRAFT · NONCUT · ' : ''}${text(title)}</h1>${body}<p><small>Millimetres. Nominal geometric references do not establish stock nesting, shipping fit, structural ratings, supplier tooling or photometric performance.</small></p></html>`;
const path = part => (part.rings || []).map(ring => ring.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ') + 'Z').join(' ');
const mirrorGlass = parts =>
  parts.map(part => {
    const mirror = point => ({ ...point, x: -point.x });
    return { ...part, rings: part.rings.map(ring => ring.map(mirror)), bores: part.bores.map(mirror), operations: part.operations.map(operation => ({ ...operation, loops: operation.loops?.map(loop => ({ ...loop, points: loop.points.map(mirror) })) })) };
  });
const plot = (parts, extras = '', colors = [], referencePoints = [], meta = {}) => {
  const points = [...parts.flatMap(part => (part.rings || []).flat()), ...referencePoints];
  const { x, y, width: w, height: h } = points.length ? boundsOf(points) : { x: 0, y: 0, width: 100, height: 60 }, pad = Math.max(12, Math.max(w, h) * 0.03), width = w + 2 * pad, height = h + 2 * pad + 22;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - pad} ${y - pad - 22} ${width} ${height}" width="${width}mm" height="${height}mm" role="img" aria-label="NONCUT geometry reference"><title>${text(meta.title)} · NONCUT</title><text x="${x}" y="${y - pad - 12}" font-size="5">${meta.draft ? 'DRAFT · ' : ''}NONCUT · ${text(meta.name)} · ${text(meta.title)}</text><text x="${x}" y="${y - pad - 5}" font-size="3.5">Job ${text(meta.id)} · ${text(meta.date)} · mm · verify print scale</text>${parts
    .map(
      (part, i) =>
        `<path d="${path(part)}" fill="${/^#[\da-f]{6}$/i.test(colors[i] || '') ? colors[i] : '#e3eaec'}" fill-rule="evenodd" stroke="#526d82" vector-effect="non-scaling-stroke" stroke-width="1"/>${part.bores.map(b => `<circle cx="${b.x}" cy="${b.y}" r="${b.radius}" fill="white" stroke="#ff7547" vector-effect="non-scaling-stroke"/>`).join('')}${part.operations
          .filter(operation => operation.kind === 'rebate')
          .map(operation => `<path data-operation="rebate-shoulder" d="${path({ rings: operation.loops.map(loop => loop.points) })}" fill="none" stroke="#b47737" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`)
          .join('')}`,
    )
    .join('')}${extras}</svg>`;
};

/** Descriptive quantities retain unknown facts; every physical component is counted once. */
export function shopDocuments(project, geometry, { purpose = 'all', draft = false } = {}) {
  const editor = project.editors[project.activeMode], shop = editor.shop, files = [], findings = [];
  const add = (name, value, mime = 'text/html') => files.push({ name, bytes: encoder.encode(value), mime });
  const document = (name, title, body) => add(name, shell(project.name + ' · ' + title, body, draft));
  const drawing = (parts, extras = '', colors = [], points = [], title = 'Geometry reference') => plot(parts, extras, colors, points, { name: project.name, id: project.id, date: project.updatedAt, draft, title });
  const validOrder = Number.isInteger(shop.orderQuantity) && shop.orderQuantity >= 1 && shop.orderQuantity <= 1000000;
  const order = validOrder ? shop.orderQuantity : null;
  if (!validOrder) findings.push('Supply the order quantity as an integer from 1 to 1,000,000.');
  const offIds = new Set(editor.lighting.enabled ? [] : ['source', ...editor.lighting.modules.map(m => m.id), ...editor.lighting.strands.map(s => s.id), ...editor.installation.routes.filter(r => [r.start, r.end].some(v => ['module', 'source'].includes(v.kind))).map(r => r.id)]);
  const inactive = id => !editor.lighting.enabled && (offIds.has(id) || id.startsWith('led:'));
  const parts = shopParts(project, geometry), matches = (id, role) => parts.filter(p => (!role || p.role === role) && (p.partId === id || p.componentId === id || p.aliases.includes(id)));
  for (const p of parts) {
    const materials = shop.materials.filter(m => m.role === p.role && matches(m.componentId, m.role).length === 1 && matches(m.componentId, m.role)[0] === p), material = materials.length === 1 ? materials[0] : null;
    if (p.role !== 'led' && (!material?.material?.trim() || !(material.thicknessMm > 0))) findings.push(`${p.role} ${p.partId}: supply one material and actual thickness.`);
    Object.assign(p, {
      quantity: p.physical ? order : null,
      unit: 'each',
      areaMm2: amount(p.areaMm2),
      totalAreaMm2: order == null || p.areaMm2 == null ? null : amount(p.areaMm2 * order),
      widthMm: amount(p.part.bounds.width),
      heightMm: amount(p.part.bounds.height),
      material: material?.material ?? null,
      thicknessMm: material?.thicknessMm ?? null,
      operations: p.part.operations,
    });
  }
  for (const m of shop.materials) if (matches(m.componentId, m.role).length !== 1) findings.push(`Material ${m.id}: select one current ${m.role} part; its saved target is missing or ambiguous.`);
  const sourceIds = new Set([
    'source',
    ...parts.flatMap(p => [p.partId, p.componentId, p.part.id, ...p.aliases]),
    ...geometry.source.contours.map(c => c.id),
    ...editor.installation.componentMarks.map(m => m.id),
    ...editor.installation.routes.filter(r => !inactive(r.id)).map(r => r.id),
    ...shop.materials.map(m => m.id),
    ...shop.finishes.map(f => f.id),
  ]);
  const manual = shop.manualQuantities.filter(q => !q.sourceIds.some(inactive)).map(q => ({ ...q, orderValue: q.value == null || order == null ? null : q.value * order }));
  for (const record of manual) {
    if (record.value == null || !record.label.trim() || !record.reason.trim()) findings.push(`Manual quantity ${record.id}: supply quantity, description and source.`);
    if (record.sourceIds.some(id => !sourceIds.has(id))) findings.push(`Manual quantity ${record.id}: a linked component is missing.`);
  }
  const finishes = shop.finishes
    .filter(f => !inactive(f.componentId))
    .map(f => {
      const candidates = matches(f.componentId, f.face === 'all' && f.system === 'film' ? 'vinyl' : null), p = candidates.length === 1 ? candidates[0] : null;
      if (!p && purpose === 'all') findings.push(`Finish ${f.id}: select one exact current part; its saved target is missing or ambiguous.`);
      const edge = p?.thicknessMm == null ? null : p.perimeterMm * p.thicknessMm;
      const area = !p || (p.role === 'body' && ['edge', 'all'].includes(f.face)) ? null : f.face === 'edge' ? edge : f.face === 'all' ? (edge == null || p.areaMm2 == null ? null : 2 * p.areaMm2 + edge) : p.areaMm2;
      return { ...f, partId: p?.partId ?? null, areaMm2: amount(area), coatedAreaMm2: area == null || f.coats == null ? null : amount(area * f.coats), orderCoatedAreaMm2: area == null || f.coats == null || order == null ? null : amount(area * f.coats * order) };
    });
  const film = parts
    .filter(p => p.role === 'vinyl')
    .map(p => {
      const assigned = finishes.filter(f => f.partId === p.partId && f.face === 'all' && f.system === 'film');
      const color = p.color || (assigned.length === 1 ? assigned[0].color : null);
      if (purpose === 'all' && (!color?.trim() || assigned.length > 1)) findings.push(`Vinyl ${p.partId}: assign exactly one film color explicitly.`);
      return { id: p.partId, color, quantity: p.quantity, areaMm2: p.areaMm2, totalAreaMm2: p.totalAreaMm2, part: p.part };
    });
  const packed = new Map();
  const packing = shop.packing
    .map(g => ({ ...g, parts: g.parts.filter(p => !inactive(p.partId)) }))
    .filter((g, i) => g.parts.length || !shop.packing[i].parts.length)
    .map(g => ({
      ...g,
      parts: g.parts.map(member => {
        const candidates = matches(member.partId).filter(p => p.physical), part = candidates.length === 1 ? candidates[0] : null;
        const valid = Number.isInteger(member.count) && member.count >= 0;
        if (purpose === 'all' && (!part || !valid)) findings.push(`Packing ${g.id}: reselect the exact physical part and supply its count (${member.partId}).`);
        if (part) packed.set(part.partId, (packed.get(part.partId) ?? 0) + (valid ? member.count : NaN));
        return { ...member, partId: part?.partId ?? member.partId, orderCount: valid && order != null ? member.count * order : null };
      }),
    }));
  if (purpose === 'all') {
    if (!editor.lighting.stockSideConfirmed) findings.push('Installation reference: confirm the print side.');
    if (editor.backingDrainage.installationDownDeg === null) findings.push('Installation reference: supply the installation down direction.');
    if (editor.lighting.enabled) {
      try {
        const audit = auditLighting(editor.lighting, geometry.parts.backing, { snapshot: projectLightingSnapshot(project, geometry), depthMm: editor.joint?.D ?? editor.sideDepth });
        if (audit.audit !== 'passed' || audit.acceptance !== 'passed') findings.push('Installation reference: the retained LED layout requires a current audit and acceptance.');
      } catch (error) {
        findings.push('Installation reference: ' + error.message);
      }
      if (['id', 'voltage', 'permissibleW', 'permissibleA', 'authority'].some(key => editor.lighting.source[key] == null)) findings.push('Installation reference: supply source model, voltage, capacities and authority.');
    }
    for (const p of parts.filter(p => p.physical)) if (packed.get(p.partId) !== 1) findings.push(`Packing ${p.partId}: account for this physical part exactly once per assembly across all packages.`);
    for (const g of packing) if (!g.label.trim() || !g.parts.length || [g.widthMm, g.heightMm, g.depthMm, g.protectionAllowanceMm, g.weightG].some(v => v == null)) findings.push(`Packing ${g.id}: supply its label, contents, dimensions, protection and weight; no fit or weight is inferred.`);
    for (const p of parts.filter(p => p.role !== 'led')) if (!finishes.some(f => f.partId === p.partId)) findings.push(`Finish ${p.partId}: supply an explicit finish or not-applicable fact.`);
    for (const f of finishes) if (!f.system?.trim() || !f.color?.trim() || (f.system !== 'film' && (f.coats == null || f.areaMm2 == null))) findings.push(`Finish ${f.id}: supply system, color, coats and resolvable face area.`);
    const equipment = [...(editor.lighting.enabled ? [{ id: 'source', kind: 'driver' }] : []), ...editor.installation.componentMarks.map(m => ({ id: m.id, kind: 'component' }))];
    for (const item of equipment) if (!manual.some(q => q.kind === item.kind && q.unit === 'each' && q.sourceIds.includes(item.id))) findings.push(`Equipment ${item.id}: supply an explicit ordered quantity; a rectangle or source label does not imply one purchased item.`);
  }
  let entries = [], routes = [];
  if (purpose === 'all') {
    entries = (geometry.parts.backing || []).flatMap(p => p.bores.filter(h => h.layer === 'Cable_Entry_Holes').map(h => ({ ...h, componentId: p.componentId || p.id, diameterMm: h.diameter })));
    const endpoint = v =>
      v.kind === 'free'
        ? v.point
        : v.kind === 'module' && editor.lighting.enabled
          ? editor.lighting.modules.find(m => m.id === v.id)
          : v.kind === 'hole'
            ? entries.find(h => h.id === v.id)
            : v.kind === 'source' && editor.lighting.enabled && editor.lighting.source.envelope
              ? { x: editor.lighting.source.envelope.x + editor.lighting.source.envelope.width / 2, y: editor.lighting.source.envelope.y + editor.lighting.source.envelope.height / 2 }
              : null;
    routes = editor.installation.routes.filter(r => !inactive(r.id)).map(r => ({ ...r, points: [endpoint(r.start), ...r.waypoints, endpoint(r.end)] }));
    for (const route of routes) if (route.points.some(p => !p)) findings.push(`Installation route ${route.id}: an endpoint is unresolved.`);
    if (editor.lighting.enabled) routes.push(...(editor.installation.autoWire?.saved?.strands || []).flatMap(s => (s.paths || []).map(points => ({ points }))));
  }
  const cleanParts = parts.map(({ part, aliases, ...record }) => record);
  const model = { format: 'valofab-shop-reference-v1', projectId: project.id, orderQuantity: order, draft, complete: !findings.length, parts: cleanParts, manualQuantities: manual, finishes, film: film.map(({ part, ...record }) => record), packing, findings };
  const lengths = parts.filter(p => ['body', 'rear-support'].includes(p.role));
  const lengthTable = table(
    ['Descriptive reference', 'Nominal length / assembly mm', 'Order length mm', 'Basis'],
    lengths.map(p => [p.partId, amount(p.perimeterMm), order == null ? null : amount(p.perimeterMm * order), p.role === 'body' ? 'Backing outside and cutout perimeters; no forming or strip count' : 'Finished support centreline; no stock allowance or machine cut list']),
  );
  const partTable =
    table(
      ['Physical part / descriptive body', 'Role', 'Order quantity', 'W × H mm', 'Nominal net area mm²', 'Material', 'Actual thickness mm'],
      parts.map(p => [p.partId, p.role, p.quantity, `${p.widthMm} × ${p.heightMm}`, p.areaMm2, p.material, p.thicknessMm]),
    ) + lengthTable;
  const issues = findings.length ? `<h2>Unresolved facts</h2><ul>${findings.map(f => `<li>${text(f)}</li>`).join('')}</ul>` : '';
  const operations = parts.flatMap(p => p.operations.map(o => [p.partId, o.kind, o.inset ?? null, o.depth ?? null, o.face ?? null, o.stock ?? null, o.stock != null && o.depth != null ? o.stock - o.depth : null]));
  document(
    'fabrication.html',
    'fabrication',
    partTable +
      table(['Part', 'Operation', 'Inset mm', 'Depth mm', 'Face', 'Stock mm', 'Remaining skin mm'], operations) +
      '<p>Glass is shown rear face up, reflected about X=0. Dashed paths show the rebate shoulder. Dimensions and operation depths remain in millimetres.</p>' +
      Object.entries(roles)
        .map(([family]) => `<h2>${family}</h2>${drawing(family === 'glass' ? mirrorGlass(geometry.parts.glass || []) : geometry.parts[family] || [], '', [], [], family)}`)
        .join('') +
      issues,
  );
  if (purpose === 'all') {
    add('bom.json', JSON.stringify(model, null, 2), 'application/json');
    const rows = [
      ['Physical part', 'Role', 'Order quantity', 'Unit', 'Nominal net area mm2', 'Order net area mm2', 'Material', 'Thickness mm'],
      ...parts.map(p => [p.partId, p.role, p.quantity, p.unit, p.areaMm2, p.totalAreaMm2, p.material, p.thicknessMm]),
      ...lengths.map(p => [p.partId, p.role + '-length', order == null ? null : amount(p.perimeterMm * order), 'mm', null, null, 'Descriptive length; no stock allowance or cut list', null]),
      ...manual.map(q => [q.label, q.kind, q.orderValue, q.unit, null, null, q.reason, null]),
    ];
    add('bom.csv', rows.map(r => r.map(csv).join(',')).join('\r\n'), 'text/csv');
    const filmPoints = film.flatMap(f => f.part.rings.flat()), filmBounds = filmPoints.length ? boundsOf(filmPoints) : null;
    const registration = filmBounds
      ? `<path d="M${filmBounds.x - 8},${filmBounds.y}h16M${filmBounds.x},${filmBounds.y - 8}v16" stroke="#243c4b" fill="none" vector-effect="non-scaling-stroke"/><text x="${filmBounds.x}" y="${filmBounds.y - 10}" font-size="4">Registration ${amount(filmBounds.x)}, ${amount(filmBounds.y)} mm</text>`
      : '';
    const filmSvg = drawing(
      film.map(f => f.part),
      registration,
      film.map(f => f.color),
      filmBounds ? [{ x: filmBounds.x - 8, y: filmBounds.y - 12 }] : [],
      'Film placement reference',
    );
    add('film.svg', filmSvg.startsWith('<svg') ? filmSvg : '<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml');
    document(
      'film.html',
      'film',
      filmSvg +
        table(
          ['Component', 'Film color', 'Quantity', 'Net area each mm²', 'Order net area mm²'],
          film.map(f => [f.id, f.color, f.quantity, f.areaMm2, f.totalAreaMm2]),
        ) +
        issues,
    );
    document(
      'paint.html',
      'finishes',
      table(
        ['Physical part', 'Face', 'System', 'Color', 'Coats', 'Nominal face area mm²', 'Coated area mm²', 'Order coated area mm²'],
        finishes.filter(f => f.system !== 'film').map(f => [f.partId, f.face, f.system, f.color, f.coats, f.areaMm2, f.coatedAreaMm2, f.orderCoatedAreaMm2]),
      ) +
        '<p>Face areas appear in the parts table. Paint volume and purchased quantity remain unknown without a supplied coverage rate.</p>' +
        partTable +
        issues,
    );
    document(
      'packing.html',
      'packing',
      table(
        ['Package', 'Component counts', 'W × H × D mm', 'Protection mm', 'Weight g', 'Notes'],
        packing.map(g => [g.label, g.parts.map(p => `${p.partId}: ${p.count ?? 'Unknown'} / assembly; ${p.orderCount ?? 'Unknown'} / order`).join('; '), [g.widthMm, g.heightMm, g.depthMm].map(v => v ?? 'Unknown').join(' × '), g.protectionAllowanceMm, g.weightG, g.notes]),
      ) +
        packing
          .map(g => {
            const members = parts.filter(p => g.parts.some(member => member.partId === p.partId)), points = members.flatMap(p => p.part.rings.flat()), b = points.length ? boundsOf(points) : null;
            return `<h2>${text(g.label)}</h2>${drawing(
              members.map(p => p.part),
              '',
              [],
              [],
              'Package member geometry',
            )}<p>Member world bounds: ${b ? amount(b.width) + ' × ' + amount(b.height) + ' mm' : 'Unknown'}. Reference placement only; not a packed arrangement or fit.</p>`;
          })
          .join('') +
        issues,
    );
    const referencePoint = p => annotationPoint(p, { datumX: (geometry.bounds.minX + geometry.bounds.maxX) / 2 }, editor.lighting.stockSide);
    const referencePart = part => ({ ...part, rings: part.rings.map(ring => ring.map(referencePoint)), bores: part.bores.map(b => ({ ...b, ...referencePoint(b) })) });
    const routeSvg = routes
      .filter(r => Array.isArray(r.points) && r.points.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)))
      .map(
        r =>
          `<polyline points="${r.points
            .map(referencePoint)
            .map(p => `${p.x},${p.y}`)
            .join(' ')}" fill="none" stroke="#b08b49" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>`,
      )
      .join('');
    const marks = [...editor.installation.componentMarks.map(m => ({ ...m, width: m.widthMm, height: m.heightMm })), ...(editor.lighting.enabled && editor.lighting.source.envelope ? [{ id: 'source', ...editor.lighting.source.envelope }] : [])];
    const rectangles = marks.filter(m => [m.x, m.y, m.width, m.height].every(Number.isFinite) && m.width > 0 && m.height > 0);
    const rectangleSvg = rectangles
      .map(m => {
        const p = referencePoint(m), ring = [m, { x: m.x + m.width, y: m.y }, { x: m.x + m.width, y: m.y + m.height }, { x: m.x, y: m.y + m.height }].map(referencePoint);
        return `<path d="${path({ rings: [ring] })}" fill="none" stroke="#8855b8" vector-effect="non-scaling-stroke"/><text x="${p.x}" y="${p.y}" font-size="4">${text(m.label || m.id)}</text>`;
      })
      .join('');
    const installation = drawing(
      (geometry.parts.backing || []).map(referencePart),
      routeSvg +
        rectangleSvg +
        (editor.lighting.enabled
          ? parts
              .filter(p => p.role === 'led')
              .map(p => `<path d="${path(referencePart(p.part))}" fill="#f0d47a" stroke="#667583" vector-effect="non-scaling-stroke"/>`)
              .join('')
          : ''),
      [],
      [
        ...routes.flatMap(r => r.points || []).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)),
        ...rectangles.flatMap(m => [
          { x: m.x, y: m.y },
          { x: m.x + m.width, y: m.y + m.height },
        ]),
      ].map(referencePoint),
      'Installation reference',
    );
    add('installation-reference.svg', installation.startsWith('<svg') ? installation : '<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml');
    document(
      'installation-reference.html',
      'installation reference',
      installation +
        `<p>${editor.lighting.stockSide === 'back-exterior' ? 'EXTERIOR mirrored' : 'INNER'} reference. Saved routes are NONCUT references. Power supply selection, physical wire ratings and installation acceptance require their current supplied facts and checks.</p>` +
        table(
          ['Feature', 'Component', 'X mm', 'Y mm', 'Diameter mm'],
          entries.map(h => [h.id, h.componentId, h.x, h.y, h.diameterMm]),
        ) +
        issues,
    );
  }
  add(
    'READ-ME.txt',
    `${draft ? 'DRAFT / NONCUT. No cutting DXFs are included.' : 'Current prepared geometry; use the manifest to identify verified DXFs.'}\nAll dimensions are mm. Backing is the side-bending authority. Glass output mirrors global X. LED_CENTRES_NONCUT and wire guides are references.\nOrder multiplier applies once per physical component. Multiple front operations do not create multiple blanks.\n${findings.join('\n')}`,
    'text/plain',
  );
  model.complete = !findings.length;
  return { files, findings, complete: !findings.length, model };
}
