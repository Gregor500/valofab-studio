// Pinned original source; shared wire digest/schema are tested separately.
import { wireRequestDigest } from "../../src/lighting/autoWire/search.js";
import { validateWireSettings } from "../../src/lighting/autoWire/settings.js";
function wireReferenceSVG(request, settings) {
  validateWireSettings(settings);
  const saved = settings.saved;
  if (!saved || saved.inputDigest !== wireRequestDigest(request))
    throw Error("Wiring reference is stale; Auto-wire again.");
  const points = [
    ...request.domains.flatMap((d) => d.outer),
    ...saved.strands.flatMap((s) => [
      ...s.paths.flat(),
      ...s.sourceApproach ?? []
    ])
  ];
  const minX = Math.min(...points.map((p) => p.x)) - 10, minY = Math.min(...points.map((p) => p.y)) - 15;
  const width = Math.max(120, Math.max(...points.map((p) => p.x)) - minX + 10), height = Math.max(...points.map((p) => p.y)) - minY + 25;
  const shape = request.domains.map(
    (d) => '<path d="' + [d.outer, ...d.holes].map((r) => "M " + r.map((p) => p.x + "," + p.y).join(" L ") + " Z").join(" ") + '" fill="#faf9f5" fill-rule="evenodd" stroke="#888"/>'
  ).join("");
  const approaches = saved.strands.map(
    (s, j) => s.sourceApproach ? '<polyline points="' + s.sourceApproach.map((p) => p.x + "," + p.y).join(" ") + '" fill="none" stroke="' + (j ? "#d97706" : "#2563eb") + '" stroke-dasharray="2 2"/>' : ""
  ).join("");
  const routes = saved.strands.map(
    (s, j) => s.paths.map(
      (path, i) => '<polyline points="' + path.map((p) => p.x + "," + p.y).join(" ") + '" fill="none" stroke="' + (j ? "#d97706" : "#2563eb") + '" stroke-width="0.6"/><text x="' + path.at(-1).x + '" y="' + (path.at(-1).y - 5) + '" font-size="4">' + (j + 1) + "." + (i + 1) + "</text>"
    ).join("")
  ).join("");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + 'mm" height="' + height + 'mm" viewBox="' + [minX, minY, width, height].join(" ") + '"><title>NONCUT wiring reference \u2014 physical/electrical installation unapproved</title><metadata>INNER world mm; reference only; input ' + saved.inputDigest + "</metadata>" + shape + approaches + routes + '<text x="' + (minX + 2) + '" y="' + (minY + 6) + '" font-size="4">NONCUT \xB7 physical/electrical approval separate</text><path d="M ' + (minX + 5) + " " + (minY + height - 8) + ' h 100" stroke="black"/><text x="' + (minX + 5) + '" y="' + (minY + height - 2) + '" font-size="4">100 mm \u2014 print at 100%</text></svg>';
}
export {
  wireReferenceSVG
};

function cloneProduct(parent, id, patch, reasons = {}) {
  if (!id || id === parent.id) throw new Error("custom-product-id-required");
  const { parentSnapshot: _oldParent, ...parentSnapshot } = structuredClone(parent);
  const root = parent.sourceSnapshot ?? parent;
  const {
    parentSnapshot: _parent,
    sourceSnapshot: _root,
    parent: _identity,
    changes: _changes,
    changeReasons: _reasons,
    ...sourceSnapshot
  } = structuredClone(root);
  return {
    ...structuredClone(parent),
    ...structuredClone(patch),
    id,
    version: "custom-1",
    parent: { id: parent.id, version: parent.version },
    parentSnapshot,
    sourceSnapshot,
    changes: [.../* @__PURE__ */ new Set([...parent.changes ?? [], ...Object.keys(patch)])],
    changeReasons: {
      ...parent.changeReasons ?? {},
      ...Object.fromEntries(
        Object.keys(patch).map((k) => [
          k,
          reasons[k] ?? "Reason not supplied; workshop edit remains unreviewed."
        ])
      )
    }
  };
}
export {
  cloneProduct
};
