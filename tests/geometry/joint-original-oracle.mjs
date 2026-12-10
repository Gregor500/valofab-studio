// Test-only original nominal study construction, pinned SHA 9e3c74085817d3db7f39ca7f6e58b936cfe630d8.
// The resolver, query proof and native writer are the retained unchanged algorithms.
// The envelope wrapper is omitted: tests compare the ORIGINAL intent against final NEW DXF bytes.
import { resolveProfile } from '../../src/profile/index.js';
import { certifyNativeSource } from '../../src/geometry/native/queries.js';
import { buildUntrustedNativeEntities } from '../../src/geometry/native/dxfWriter.js';
import { DEFAULT_TOLERANCES } from '../../src/geometry/types.js';
const wrapUntrustedDxfEntities = value => value;
function straightContour(id, points) {
  return {
    kind: "native-curves-v1",
    coordinates: "editor-y-down-mm",
    closed: true,
    spans: [
      {
        id,
        sourceHandle: null,
        sourceType: "LWPOLYLINE",
        sourceNormal: [0, 0, 1],
        interval: [0, 1],
        reversed: false,
        fidelity: "exact-derived",
        operations: [],
        curve: {
          kind: "polyline",
          sourceType: "LWPOLYLINE",
          closed: true,
          vertices: points.map((point) => ({ point, bulge: 0 }))
        }
      }
    ]
  };
}

function circularStudyRegions(snapshot, work) {
  if (!snapshot.source.length || snapshot.source.length > 12)
    throw Error("Unsupported joint contour count.");
  const inputs = snapshot.source.map(({ id, ...s }) => {
    if (s.kind !== "native" || !s.native.closed || s.native.spans.length !== 1)
      throw Error(
        "Joint inspection requires generated rectangle or exact full circles."
      );
    const span = s.native.spans[0], curve = span.curve;
    if (curve.kind !== "circle" || span.interval[0] !== 0 || span.interval[1] !== 2 * Math.PI)
      throw Error("Joint inspection requires exact full circles.");
    const contour = structuredClone(s.native);
    return {
      id,
      contour,
      ...s.manualRole ? { manualRole: s.manualRole } : {},
      cx: curve.center.x,
      cy: -curve.center.y,
      r: curve.radius
    };
  });
  const classify = (rows) => {
    const report = certifyNativeSource(rows, work.localQueryAllowance());
    work.spend(report.work);
    if (report.status !== "verified")
      throw Error("Joint material arrangement not proven: " + report.message);
    return report.contours;
  };
  const facts = classify(inputs);
  const cache = /* @__PURE__ */ new Map();
  const at = (d) => {
    let rows = cache.get(d);
    if (rows) return rows;
    rows = inputs.map((s, i) => {
      const r = s.r + (facts[i].role === "hole" ? d : -d);
      if (!Number.isFinite(r) || r <= DEFAULT_TOLERANCES.eps_contains || d !== 0 && r === s.r)
        throw Error("Joint inset collapses a circular feature.");
      const contour = structuredClone(s.contour);
      contour.spans[0].curve = {
        kind: "circle",
        center: { x: s.cx, y: s.cy },
        radius: r
      };
      return { ...s, contour, r };
    });
    const after = classify(rows);
    if (after.some(
      (f, i) => f.parentId !== facts[i].parentId || f.role !== facts[i].role || f.id !== facts[i].id
    ))
      throw Error("Joint seat changed counter or component ownership.");
    cache.set(d, rows);
    return rows;
  };
  const boundary = (c, op, hole) => ({
    operationId: op,
    borderId: c.id,
    contour: c.contour,
    hole,
    layer: hole ? "Joint_Interior_NONCUT" : "Joint_Inspection_NONCUT"
  });
  return {
    material: (d) => at(d).map((s, i) => {
      const f = facts[i];
      return boundary(
        s,
        f.role === "hole" ? f.parentId : f.id,
        f.role === "hole"
      );
    }),
    band: (a, b) => {
      const outer = at(a), inner = at(b);
      return outer.flatMap((o, i) => {
        const h = facts[i].role === "hole";
        return [
          boundary(h ? inner[i] : o, o.id, false),
          {
            ...boundary(h ? o : inner[i], o.id, true),
            borderId: `${o.id}-inner`
          }
        ];
      });
    }
  };
}

function generatedJointStudy(snapshot, joint, work, generatedBlank) {
  const source = snapshot.source[0];
  const c = resolveProfile(joint).candidate;
  if (!c) throw Error("Missing joint measurements.");
  const rectangular = () => {
    if (snapshot.source.length !== 1 || source?.kind !== "linear" || source.provenance !== "generated-box" || !generatedBlank)
      throw Error(
        "Joint inspection requires the generated rectangular blank; no sampled-source fallback."
      );
    const { boxWidth: w, boxHeight: h } = generatedBlank;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0 || w > 1e5 || h > 1e5)
      throw Error("Invalid bounded rectangular blank.");
    const boundary = (inset, id, layer, hole = false) => {
      work.spend(8);
      const x = w - inset, y = h - inset;
      if (Math.min(x - inset, y - inset) <= DEFAULT_TOLERANCES.eps_contains)
        throw Error("Joint inset collapses retained material.");
      const vertices = [
        { x: inset, y: -inset },
        { x, y: -inset },
        { x, y: -y },
        { x: inset, y: -y }
      ];
      return {
        operationId: "sheet",
        borderId: id,
        hole,
        layer,
        contour: straightContour(id, hole ? vertices.reverse() : vertices)
      };
    };
    return {
      material: (d) => [
        boundary(d, "outside", "Joint_Inspection_NONCUT")
      ],
      band: (a, b) => [
        boundary(a, "outer", "Joint_Inspection_NONCUT"),
        boundary(b, "inner", "Joint_Interior_NONCUT", true)
      ]
    };
  };
  const regions = source?.kind === "linear" ? rectangular() : circularStudyRegions(snapshot, work);
  const file = (id, boundaries, notes2) => {
    const labels = [
      `${joint.recipe} rev ${joint.revision}: joint section geometry only - NOT CAM; excludes mounts, supports, LEDs and all other job features`,
      ...notes2,
      ...c.halo && id.endsWith("-back") ? [
        `Light-transmitting rear; installation wall z=${c.halo.wallPlane} mm - reference only`
      ] : []
    ];
    const text = labels.map(
      (v, i) => `  0
TEXT
100
AcDbEntity
  8
Manufacturing_Info
100
AcDbText
 10
0
 20
${5 + i * 5}
 30
0
 40
2
  1
${v}
  7
Standard
100
AcDbText
`
    ).join("");
    const bytes = new TextEncoder().encode(
      wrapUntrustedDxfEntities(
        boundaries.map((b) => buildUntrustedNativeEntities(b.contour, b.layer)).join("") + text
      )
    );
    return {
      key: `${snapshot.id}:${id}`,
      params: { type: "joint-study" },
      intent: {
        id,
        family: "joint-study",
        boundaries,
        labels,
        mirrorY: false,
        legacy: true,
        workArea: null
      },
      bytes
    };
  };
  const front = regions.material(0);
  const notes = [`Front stock ${c.front.zRear} mm; visible face z=0`];
  if ("ring" in c) {
    if (joint.recipe === "P5")
      for (const d of [-joint.e_o, joint.s, joint.v]) regions.material(d);
    const id = joint.recipe.toLowerCase();
    return [
      file(`${id}-front`, front, notes),
      file(
        `${id}-return-section`,
        regions.band(c.body.outerInset, c.body.innerInset),
        [`Return z=${c.body.zFront} to ${c.body.zRear} mm; not an unfold`]
      ),
      ...c.ring && c.skirt ? [
        file(
          `${id}-cap-ring`,
          regions.band(c.ring.outerInset, c.ring.innerInset),
          [
            `Fabricated ring z=${c.ring.zFront} to 0 mm; projected overall depth ${c.overallDepth} mm`
          ]
        ),
        file(
          `${id}-cap-skirt`,
          regions.band(c.skirt.outerInset, c.skirt.innerInset),
          [`Separate skirt z=0 to ${c.skirt.zRear} mm; not an unfold`]
        )
      ] : [
        file(`${id}-trim-reference`, regions.material(0), [
          `Supplier C(0) reference only; z=${c.trim.zFront} to ${c.trim.zRear} mm; projected overall depth ${c.overallDepth} mm; not stock geometry`
        ])
      ],
      file(`${id}-back`, regions.material(c.back.inset), [
        `Back z=${c.back.zFront} to ${c.back.zRear} mm; inset ${c.back.inset} mm`
      ])
    ];
  }
  if ("hood" in c) {
    const id = joint.recipe.toLowerCase().replaceAll("_", "-");
    return [
      file(`${id}-front`, front, notes),
      file(
        `${id}-hood-section`,
        regions.band(c.hood.outerInset, c.hood.innerInset),
        [`Acrylic side z=${c.hood.zFront} to ${c.hood.zRear} mm; not an unfold`]
      ),
      ...c.body ? [
        file(
          `${id}-metal-section`,
          regions.band(c.body.outerInset, c.body.innerInset),
          [
            `Metal sleeve z=${c.body.zFront} to ${c.body.zRear} mm; not an unfold`
          ]
        )
      ] : [],
      file(`${id}-back`, regions.material(c.back.inset), [
        `Back z=${c.back.zFront} to ${c.back.zRear} mm; inset ${c.back.inset} mm`
      ])
    ];
  }
  if ("wallPlane" in c) {
    const id = joint.recipe.toLowerCase();
    return [
      file(`${id}-front`, front, [...notes, "Opaque front"]),
      file(
        `${id}-return-section`,
        regions.band(c.body.outerInset, c.body.innerInset),
        [
          `Assembled return z=${c.body.zFront} to ${c.body.zRear} mm; height ${c.body.height} mm; not an unfold`
        ]
      ),
      file(`${id}-back`, regions.material(c.back.inset), [
        `Back z=${c.back.zFront} to ${c.back.zRear} mm; inset ${c.back.inset} mm`,
        ...c.wallPlane === null ? [] : [
          `Transparent rear; installation wall z=${c.wallPlane} mm - reference only`
        ]
      ])
    ];
  }
  if (!("pocket" in c)) return [file("p00-front", front, notes)];
  if ("retainer" in c) {
    const prefix = joint.recipe.toLowerCase().replaceAll("_", "-"), p = c.pocket;
    return [
      file(`${prefix}-front`, front, notes),
      file(`${prefix}-band`, regions.band(p.outerInset, p.innerInset), [
        `Rear SLOT I(${p.outerInset})-I(${p.innerInset}); depth ${p.depth} mm; skin ${p.floorZ} mm`,
        "Boundaries only - no tool sweep or attachment approved"
      ]),
      file(
        `${prefix}-return-section`,
        regions.band(c.body.outerInset, c.body.innerInset),
        [`Return z=${c.body.zFront} to ${c.body.zRear} mm; not an unfold`]
      ),
      ...c.retainer ? [
        file(
          `${prefix}-retainer-section`,
          regions.band(c.retainer.outerInset, c.retainer.innerInset),
          [
            `Separate strip z=${c.retainer.zFront} to ${c.retainer.zRear} mm`
          ]
        )
      ] : [],
      file(`${prefix}-back`, regions.material(c.back.inset), [
        `Back z=${c.back.zFront} to ${c.back.zRear} mm`
      ])
    ];
  }
  return [
    file("step-front", front, notes),
    file("step-rear-pocket", regions.band(0, c.pocket.shoulderInset), [
      `Rear removal M-I(${c.pocket.shoulderInset}); depth ${c.pocket.depth} mm; retained floor z=${c.pocket.floorZ} mm`,
      "Boundaries only - no tool sweep or fixture clearance approved"
    ]),
    file(
      "step-return-section",
      regions.band(c.body.outerInset, c.body.innerInset),
      [
        `Assembled return z=${c.body.zFront} to ${c.body.zRear} mm; height ${c.body.height} mm`,
        "Section only - not a bend or unfold path"
      ]
    ),
    file("step-back", regions.material(c.back.inset), [
      `Back z=${c.back.zFront} to ${c.back.zRear} mm; inset ${c.back.inset} mm`
    ])
  ];
}

export {generatedJointStudy};
