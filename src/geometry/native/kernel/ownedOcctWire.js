// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
const object = v => {
  if (v === null || (typeof v !== 'object' && typeof v !== 'function')) throw Error('Invalid native object');
  return v;
};
const member = (v, name) => object(v)[name];
const call = (v, name, ...args) => {
  const fn = member(v, name);
  if (typeof fn !== 'function') throw Error('Missing native method ' + name);
  return Reflect.apply(fn, v, args);
};
const make = (oc, name, ...args) => {
  const C = oc[name];
  if (typeof C !== 'function') throw Error('Missing native constructor ' + name);
  return object(Reflect.construct(C, args));
};
const number = v => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw Error('Nonfinite native coordinate/parameter');
  return v;
};
const enumCode = v => {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return number(v);
  const code = member(v, 'value');
  return typeof code === 'string' ? code : number(code);
};
function reverse(c) {
  return c.kind === 'line' ? { kind: 'line', a: c.b, b: c.a } : { ...c, start: c.start + c.sweep, sweep: -c.sweep };
}
function area(curves) {
  return curves.reduce((sum, c) => (c.kind === 'line' ? sum + (c.a.x * c.b.y - c.b.x * c.a.y) / 2 : sum + (c.radius * c.center.x * (Math.sin(c.start + c.sweep) - Math.sin(c.start)) + c.radius * c.center.y * (Math.cos(c.start) - Math.cos(c.start + c.sweep)) + c.radius * c.radius * c.sweep) / 2), 0);
}
function ownedOcctWireOrder(oc, source, inset, hole, work) {
  if (!source.length || source.length > 2048 || !Number.isFinite(inset)) throw Error('Invalid native wire resource domain');
  const values = [];
  let acquired = 0, disposed = 0;
  const own = value => {
    work.spend();
    const v = object(value);
    if (typeof v.delete !== 'function') throw Error('Native value has no ownership destructor');
    values.push(v);
    acquired++;
    return v;
  };
  const cleanup = () => {
    const errors = [];
    while (values.length) {
      try {
        call(values.pop(), 'delete');
        disposed++;
      } catch (e) {
        errors.push(e);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Native arena disposal failed');
  };
  let result;
  try {
    const P = p => own(make(oc, 'gp_Pnt', p.x, p.y, 0));
    const input = hole ? [...source].reverse().map(s => reverse(s.curve)) : source.map(s => s.curve), wireMaker = own(make(oc, 'BRepBuilderAPI_MakeWire'));
    for (const c of input) {
      work.spend();
      let builder;
      if (c.kind === 'line') builder = own(make(oc, 'BRepBuilderAPI_MakeEdge', P(c.a), P(c.b)));
      else {
        const axis = own(make(oc, 'gp_Ax2', P(c.center), own(make(oc, 'gp_Dir', 0, 0, 1)))), circle = own(make(oc, 'gp_Circ', axis, c.radius));
        builder = own(make(oc, 'BRepBuilderAPI_MakeEdge', circle, Math.min(c.start, c.start + c.sweep), Math.max(c.start, c.start + c.sweep)));
      }
      if (!call(builder, 'IsDone')) throw Error('Native edge construction failed');
      const edge = own(call(builder, 'Edge'));
      if (c.kind === 'arc' && c.sweep < 0) call(edge, 'Reverse');
      call(wireMaker, 'Add', edge);
      if (!call(wireMaker, 'IsDone')) throw Error('Native wire construction failed');
    }
    const wire = own(call(wireMaker, 'Wire')), faceMaker = own(make(oc, 'BRepBuilderAPI_MakeFace', wire, true));
    if (!call(faceMaker, 'IsDone')) throw Error('Native temporary face construction failed');
    const face = own(call(faceMaker, 'Face')), offset = own(make(oc, 'BRepOffsetAPI_MakeOffset', face, member(oc.GeomAbs_JoinType, 'GeomAbs_Intersection'), false));
    call(offset, 'SetApprox', false);
    call(offset, 'Perform', hole ? inset : -inset, 0);
    if (!call(offset, 'IsDone')) throw Error('Native offset candidate failed');
    const shape = own(call(offset, 'Shape')), explorer = own(make(oc, 'TopExp_Explorer', shape, member(oc.TopAbs_ShapeEnum, 'TopAbs_WIRE'), member(oc.TopAbs_ShapeEnum, 'TopAbs_SHAPE'))), wires = [];
    for (; call(explorer, 'More'); call(explorer, 'Next')) {
      work.spend();
      if (wires.length >= 128) throw Error('Native output wire inventory exceeds bound');
      const w = own(call(oc.TopoDS, 'Wire', own(call(explorer, 'Current')))), edges = own(make(oc, 'BRepTools_WireExplorer', w)), curves = [];
      for (; call(edges, 'More'); call(edges, 'Next')) {
        work.spend();
        if (curves.length >= 4096) throw Error('Native output edge inventory exceeds bound');
        const edge = own(call(edges, 'Current')),
          adaptor = own(make(oc, 'BRepAdaptor_Curve', edge)),
          lo = number(call(adaptor, 'FirstParameter')),
          hi = number(call(adaptor, 'LastParameter')),
          reversed = enumCode(call(edges, 'Orientation')) === enumCode(member(oc.TopAbs_Orientation, 'TopAbs_REVERSED')),
          A = own(call(adaptor, 'Value', reversed ? hi : lo)),
          B = own(call(adaptor, 'Value', reversed ? lo : hi)),
          point = p => {
            if (Math.abs(number(call(p, 'Z'))) > 1e-8) throw Error('Native output left the owned plane');
            return { x: number(call(p, 'X')), y: number(call(p, 'Y')) };
          },
          a = point(A),
          b = point(B),
          kind = enumCode(call(adaptor, 'GetType'));
        if (kind === enumCode(member(oc.GeomAbs_CurveType, 'GeomAbs_Line'))) curves.push({ kind: 'line', a, b });
        else if (kind === enumCode(member(oc.GeomAbs_CurveType, 'GeomAbs_Circle'))) {
          const circle = own(call(adaptor, 'Circle')), centerPoint = own(call(circle, 'Location')), axis = own(call(circle, 'Axis')), direction = own(call(axis, 'Direction')), center = point(centerPoint), z = number(call(direction, 'Z'));
          if (Math.abs(z) < 1 - 1e-12) throw Error('Native circle axis is not planar');
          curves.push({ kind: 'arc', center, radius: number(call(circle, 'Radius')), start: Math.atan2(a.y - center.y, a.x - center.x), sweep: (reversed ? -1 : 1) * Math.sign(z) * (hi - lo) });
        } else throw Error('Native offset substituted a non-LINE/ARC support');
      }
      wires.push(curves);
    }
    if (wires.length !== 1) throw Error('Native wire inventory changed: ' + wires.length + ' complete candidate components');
    let output = wires[0];
    if (area(output) > 0 !== !hole) output = [...output].reverse().map(reverse);
    const buckets = /* @__PURE__ */ new Map(), arcs = [];
    const angle = c => {
      let t = Math.atan2(c.b.y - c.a.y, c.b.x - c.a.x) % Math.PI;
      if (t < 0) t += Math.PI;
      return t;
    };
    source.forEach((s, i) => {
      work.spend();
      if (s.curve.kind === 'arc') {
        arcs.push(i);
        return;
      }
      const theta = angle(s.curve);
      for (const shift of [-Math.PI, 0, Math.PI]) {
        const key = Math.floor((theta + shift) / 1e-6), entries = buckets.get(key) ?? [];
        entries.push(i);
        buckets.set(key, entries);
      }
    });
    const order = output.map(c => {
      work.spend();
      const candidates = c.kind === 'arc' ? arcs : [...new Set([-1, 0, 1].flatMap(d => buckets.get(Math.floor(angle(c) / 1e-6) + d) ?? []))], matches = [];
      for (const i of candidates) {
        work.spend();
        const s = source[i], q = s.curve;
        if (c.kind === 'line' && q.kind === 'line') {
          const dx = q.b.x - q.a.x, dy = q.b.y - q.a.y, L = Math.hypot(dx, dy), normal = { x: -dy / L, y: dx / L }, residual = p => Math.abs((p.x - q.a.x) * normal.x + (p.y - q.a.y) * normal.y - inset), t = p => ((p.x - q.a.x) * dx + (p.y - q.a.y) * dy) / (L * L), ta = t(c.a), tb = t(c.b);
          if (Math.max(residual(c.a), residual(c.b)) <= 1e-7 && Math.max(ta, tb) > 0 && Math.min(ta, tb) < 1) matches.push(i);
        } else if (c.kind === 'arc' && q.kind === 'arc' && Math.hypot(c.center.x - q.center.x, c.center.y - q.center.y) <= 1e-7 && Math.abs(c.radius - (q.radius - Math.sign(q.sweep) * inset)) <= 1e-7) matches.push(i);
      }
      if (matches.length !== 1) throw Error('Native source-support association is missing or ambiguous');
      return matches[0];
    });
    if (new Set(order).size !== order.length) throw Error('Native output duplicates a source support');
    result = { order, outputWireCount: wires.length, outputEdgeCount: output.length };
  } catch (error) {
    try {
      cleanup();
    } catch (disposal) {
      throw new AggregateError([error, disposal], 'Native candidate and disposal failure', { cause: disposal });
    }
    throw Object.assign(error instanceof Error ? error : new Error(String(error), { cause: error }), { nativeObjects: { acquired, disposed, remaining: values.length } });
  } finally {
    cleanup();
  }
  return { ...result, acquired, disposed, remaining: values.length };
}
export { ownedOcctWireOrder };
