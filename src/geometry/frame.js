/** Connected rear-frame editing, preserved from Classic frame.ts / FrameEditor.tsx (9e3c7408). */
const axisOf = line => (Math.abs(line.end.x - line.start.x) >= Math.abs(line.end.y - line.start.y) ? 'horizontal' : 'vertical');
const midpoint = line => ({ x: (line.start.x + line.end.x) / 2, y: (line.start.y + line.end.y) / 2 });
const projectOrtho = (point, anchor, axis) => (axis === 'horizontal' ? { x: point.x, y: anchor.y } : { x: anchor.x, y: point.y });

function memberPoint(point, original, next, tolerance) {
  const dx = original.end.x - original.start.x, dy = original.end.y - original.start.y, lengthSquared = dx * dx + dy * dy;
  if (!Number.isFinite(lengthSquared) || lengthSquared <= 1e-18) return point;
  const t = Math.max(0, Math.min(1, ((point.x - original.start.x) * dx + (point.y - original.start.y) * dy) / lengthSquared));
  if (!Number.isFinite(t) || Math.hypot(point.x - (original.start.x + t * dx), point.y - (original.start.y + t * dy)) > tolerance) return point;
  // Keep the original sub-tolerance rounding offset; an infinite extension is never attached.
  return { x: point.x + (1 - t) * (next.start.x - original.start.x) + t * (next.end.x - original.end.x), y: point.y + (1 - t) * (next.start.y - original.start.y) + t * (next.end.y - original.end.y) };
}

export function moveFrameLineWithAttachments(lines, index, next, tolerance = 0.5) {
  const original = lines[index];
  if (!original) return lines;
  return lines.map((line, i) => (i === index ? next : { ...line, start: memberPoint(line.start, original, next, tolerance), end: memberPoint(line.end, original, next, tolerance) }));
}

export function editFrameEndpointWithAttachments(lines, index, endpoint, point, detachEndpoint = false, tolerance = 0.5) {
  const original = lines[index];
  if (!original || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return lines;
  const previous = original[endpoint], next = { ...original, [endpoint]: { ...point } };
  const move = candidate => (Math.hypot(candidate.x - previous.x, candidate.y - previous.y) <= tolerance ? { ...point } : memberPoint(candidate, original, next, tolerance));
  return lines.map((line, i) => (i === index ? next : detachEndpoint ? line : { ...line, start: move(line.start), end: move(line.end) }));
}

function intersectOrtho(line, anchor, axis, tolerance = 0.001) {
  const fixed = axis === 'horizontal' ? 'y' : 'x', free = fixed === 'x' ? 'y' : 'x', delta = line.end[fixed] - line.start[fixed];
  if (Math.abs(delta) <= tolerance) {
    if (Math.abs(line.start[fixed] - anchor[fixed]) > tolerance) return null;
    return { [fixed]: anchor[fixed], [free]: Math.max(Math.min(line.start[free], line.end[free]), Math.min(Math.max(line.start[free], line.end[free]), anchor[free])) };
  }
  const t = (anchor[fixed] - line.start[fixed]) / delta;
  if (t < -tolerance || t > 1 + tolerance) return null;
  return { [fixed]: anchor[fixed], [free]: line.start[free] + Math.max(0, Math.min(1, t)) * (line.end[free] - line.start[free]) };
}

export function resolveFrameSnap(lines, point, anchor, { ortho = true, near = true, increment = 0, excludeLineIndex } = {}) {
  let snapped = { ...point }, target = null;
  if (increment > 0) snapped = { x: Math.round(snapped.x / increment) * increment, y: Math.round(snapped.y / increment) * increment };
  const orthoAxis = anchor && ortho ? (Math.abs(snapped.x - anchor.x) >= Math.abs(snapped.y - anchor.y) ? 'horizontal' : 'vertical') : null;
  if (near) {
    let minDistance = 20, best = null;
    const guides = [],
      consider = candidate => {
        const dx = candidate.point.x - snapped.x, dy = candidate.point.y - snapped.y, distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < minDistance) {
          minDistance = distance;
          best = candidate.point;
          target = candidate;
        }
      };
    lines.forEach((line, index) => {
      if (index === excludeLineIndex) return;
      const a = line.start, b = line.end, points = [a, b, midpoint(line)];
      points.forEach(point => consider({ kind: 'point', point }));
      if (anchor && orthoAxis) {
        const intersection = intersectOrtho(line, anchor, orthoAxis);
        if (intersection) consider({ kind: 'projected', axis: orthoAxis, point: intersection });
        points.forEach(point => consider({ kind: 'projected', axis: orthoAxis, point: projectOrtho(point, anchor, orthoAxis) }));
      }
      const squared = (a.x - b.x) ** 2 + (a.y - b.y) ** 2, t = squared > 0 ? Math.max(0, Math.min(1, ((snapped.x - a.x) * (b.x - a.x) + (snapped.y - a.y) * (b.y - a.y)) / squared)) : 0;
      consider({ kind: 'line', point: { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }, axis: axisOf(line), line });
      for (const point of points) for (const axis of ['x', 'y']) if (Math.abs(point[axis] - snapped[axis]) <= 10) guides.push({ kind: 'guide', axis, point: { ...snapped, [axis]: point[axis] } });
    });
    // Nearby physical members and point targets always take priority over axis guides.
    if (!best) guides.forEach(consider);
    if (best) snapped = { ...best };
  }
  if (ortho && anchor && target?.kind !== 'projected') {
    const axis = Math.abs(snapped.x - anchor.x) >= Math.abs(snapped.y - anchor.y) ? 'horizontal' : 'vertical';
    if (target?.kind === 'point' || target?.kind === 'guide') {
      snapped = projectOrtho(snapped, anchor, axis);
      target = { kind: 'projected', axis, point: snapped };
    } else {
      snapped = projectOrtho(snapped, anchor, axis);
      const intersection = target?.kind === 'line' && intersectOrtho(target.line, anchor, axis);
      if (intersection) {
        snapped = intersection;
        target = { kind: 'projected', axis, point: snapped };
      }
    }
  }
  return { point: snapped, target };
}

/** Derive every preview from pointer-down geometry, so passing endpoints cannot become new attachments. */
export function dragFrameLines(lines, index, endpoint, pointerStart, pointer, detachEndpoint = false, snapOptions) {
  const line = lines[index], axis = axisOf(line);
  if (!endpoint) {
    const dx = axis === 'vertical' ? pointer.x - pointerStart.x : 0, dy = axis === 'horizontal' ? pointer.y - pointerStart.y : 0;
    return moveFrameLineWithAttachments(lines, index, { ...line, start: { x: line.start.x + dx, y: line.start.y + dy }, end: { x: line.end.x + dx, y: line.end.y + dy } });
  }
  const anchor = line[endpoint === 'start' ? 'end' : 'start'], snapped = resolveFrameSnap(lines, pointer, anchor, { ...snapOptions, excludeLineIndex: index });
  return editFrameEndpointWithAttachments(lines, index, endpoint, snapped.target ? snapped.point : projectOrtho(snapped.point, anchor, axis), detachEndpoint);
}
