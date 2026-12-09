import DxfParser from 'dxf-parser';
import { buildGeometryExact } from '../geometry/index.js';
import { nativeContainsCoordinate } from '../geometry/native/verification.js';
import { buildWireGuide, centreEntities, createPointLayout } from '../lighting/index.js';
import { writeDxf, lineEntity } from '../export/dxf.js';

/** Standalone reference POINTs have no cutting perimeter or physical module meaning. */
export async function prepareCentreReference(project, { signal } = {}) {
  const editor = project.editors[project.activeMode];
  const layout = editor.pointLayout || createPointLayout();
  if (!layout.points.length) throw Error('There are no saved LED centres to export.');
  const model = await buildGeometryExact(project, { signal });
  const parts = model.parts.backing;
  for (const point of layout.points) {
    const owners = parts.filter(part => (part.componentId || part.id) === point.partId);
    const part = owners[0];
    if (owners.length !== 1 || !nativeContainsCoordinate(part.loops[0].native, point) || part.loops.slice(1).some(loop => nativeContainsCoordinate(loop.native, point)) || part.bores.some(bore => Math.hypot(point.x - bore.x, point.y - bore.y) <= bore.radius)) {
      throw Error(`LED centre ${point.id} is outside its current owned material. Repair it before exporting.`);
    }
  }
  const guide = layout.guide ? buildWireGuide(parts, layout.points) : null;
  const entities = centreEntities(layout, { standalone: true, guide });
  const chunks = entities.map(entity => (entity.type === 'POINT' ? `0\nPOINT\n100\nAcDbEntity\n8\n${entity.layer}\n100\nAcDbPoint\n10\n${entity.x}\n20\n${entity.y}\n30\n0\n` : lineEntity(entity.start, entity.end, entity.layer, false)));
  const bytes = writeDxf(chunks, ['NONCUT: standalone LED centre POINTs and optional open wire guide; exclude from CAM.']);
  const decoded = new DxfParser().parseSync(new TextDecoder().decode(bytes));
  const actual = decoded.entities.filter(entity => entity.type !== 'TEXT');
  if (actual.length !== entities.length) throw Error('The saved reference inventory could not be verified.');
  actual.forEach((entity, index) => {
    const expected = entities[index];
    const points = expected.type === 'POINT' ? [entity.position] : entity.vertices;
    const wanted = expected.type === 'POINT' ? [expected] : [expected.start, expected.end];
    if (entity.type !== expected.type || entity.layer !== expected.layer || points.length !== wanted.length || points.some((point, i) => point.x !== wanted[i].x || point.y !== wanted[i].y)) {
      throw Error('The saved reference coordinates could not be verified.');
    }
  });
  return { name: 'led-centres-NONCUT.dxf', bytes, mime: 'application/dxf' };
}
