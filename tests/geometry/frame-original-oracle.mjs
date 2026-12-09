// Test-only original Classic frame.ts and FrameEditor resolveSnapping, SHA 9e3c74085817d3db7f39ca7f6e58b936cfe630d8.
// ../reference/native-source/apps/editor/src/geometry/frame.ts
function projectPointToFrameOrtho(point, anchor, axis) {
  return axis === "horizontal" ? { x: point.x, y: anchor.y } : { x: anchor.x, y: point.y };
}
function intersectFrameLineWithOrtho(line, anchor, axis, tolerance = 1e-3) {
  const dx = line.end.x - line.start.x;
  const dy = line.end.y - line.start.y;
  if (axis === "horizontal") {
    if (Math.abs(dy) <= tolerance) {
      if (Math.abs(line.start.y - anchor.y) > tolerance) return null;
      const minX = Math.min(line.start.x, line.end.x);
      const maxX = Math.max(line.start.x, line.end.x);
      return { x: Math.max(minX, Math.min(maxX, anchor.x)), y: anchor.y };
    }
    const t2 = (anchor.y - line.start.y) / dy;
    if (t2 < -tolerance || t2 > 1 + tolerance) return null;
    return {
      x: line.start.x + Math.max(0, Math.min(1, t2)) * dx,
      y: anchor.y
    };
  }
  if (Math.abs(dx) <= tolerance) {
    if (Math.abs(line.start.x - anchor.x) > tolerance) return null;
    const minY = Math.min(line.start.y, line.end.y);
    const maxY = Math.max(line.start.y, line.end.y);
    return { x: anchor.x, y: Math.max(minY, Math.min(maxY, anchor.y)) };
  }
  const t = (anchor.x - line.start.x) / dx;
  if (t < -tolerance || t > 1 + tolerance) return null;
  return {
    x: anchor.x,
    y: line.start.y + Math.max(0, Math.min(1, t)) * dy
  };
}
function getFrameLineAxis(line) {
  const dx = Math.abs(line.end.x - line.start.x);
  const dy = Math.abs(line.end.y - line.start.y);
  return dx >= dy ? "horizontal" : "vertical";
}
function constrainFrameEndpointDrag(line, endpoint, pointer, snappedToTarget = false) {
  if (snappedToTarget) {
    return endpoint === "start" ? { ...line, start: pointer } : { ...line, end: pointer };
  }
  const axis = getFrameLineAxis(line);
  if (endpoint === "start") {
    return axis === "horizontal" ? { ...line, start: { x: pointer.x, y: line.end.y } } : { ...line, start: { x: line.end.x, y: pointer.y } };
  }
  return axis === "horizontal" ? { ...line, end: { x: pointer.x, y: line.start.y } } : { ...line, end: { x: line.start.x, y: pointer.y } };
}
function movePointWithFrameMember(point, originalLine, nextLine, tolerance) {
  const dx = originalLine.end.x - originalLine.start.x;
  const dy = originalLine.end.y - originalLine.start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (!Number.isFinite(lengthSquared) || lengthSquared <= 1e-18) return point;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - originalLine.start.x) * dx + (point.y - originalLine.start.y) * dy) / lengthSquared
    )
  );
  const projected = {
    x: originalLine.start.x + t * dx,
    y: originalLine.start.y + t * dy
  };
  if (!Number.isFinite(t) || Math.hypot(point.x - projected.x, point.y - projected.y) > tolerance)
    return point;
  return {
    x: point.x + (1 - t) * (nextLine.start.x - originalLine.start.x) + t * (nextLine.end.x - originalLine.end.x),
    y: point.y + (1 - t) * (nextLine.start.y - originalLine.start.y) + t * (nextLine.end.y - originalLine.end.y)
  };
}
function moveFrameLineWithAttachments(lines, movingIndex, nextLine, tolerance = 0.5) {
  const originalLine = lines[movingIndex];
  if (!originalLine) return lines;
  return lines.map((line, index) => {
    if (index === movingIndex) return nextLine;
    return {
      ...line,
      start: movePointWithFrameMember(
        line.start,
        originalLine,
        nextLine,
        tolerance
      ),
      end: movePointWithFrameMember(
        line.end,
        originalLine,
        nextLine,
        tolerance
      )
    };
  });
}
function editFrameEndpointWithAttachments(lines, index, endpoint, point, detachEndpoint = false, tolerance = 0.5) {
  const originalLine = lines[index];
  if (!originalLine || !Number.isFinite(point.x) || !Number.isFinite(point.y))
    return lines;
  const originalPoint = originalLine[endpoint];
  const nextLine = { ...originalLine, [endpoint]: { ...point } };
  const coincident = (candidate) => Math.hypot(candidate.x - originalPoint.x, candidate.y - originalPoint.y) <= tolerance;
  const moveAttached = (candidate) => coincident(candidate) ? { ...point } : movePointWithFrameMember(candidate, originalLine, nextLine, tolerance);
  return lines.map((line, otherIndex) => {
    if (otherIndex === index) return nextLine;
    if (detachEndpoint) return line;
    return {
      ...line,
      start: moveAttached(line.start),
      end: moveAttached(line.end)
    };
  });
}
function applyFrameDragUpdate(state, nextLine) {
  return state.kind === "move" ? moveFrameLineWithAttachments(state.originalLines, state.index, nextLine) : editFrameEndpointWithAttachments(
    state.originalLines,
    state.index,
    state.kind,
    nextLine[state.kind],
    state.detachEndpoint
  );
}

// <stdin>
var getLineAxis = getFrameLineAxis;
var buildConstrainedDragLine = (pointer, state, snappedToTarget = false) => {
  const line = state.originalLines[state.index];
  const axis = getLineAxis(line);
  if (state.kind === "move") {
    const dx = pointer.x - state.pointerStart.x;
    const dy = pointer.y - state.pointerStart.y;
    if (axis === "horizontal") {
      return {
        ...line,
        start: { x: line.start.x, y: line.start.y + dy },
        end: { x: line.end.x, y: line.end.y + dy }
      };
    }
    return {
      ...line,
      start: { x: line.start.x + dx, y: line.start.y },
      end: { x: line.end.x + dx, y: line.end.y }
    };
  }
  return constrainFrameEndpointDrag(line, state.kind, pointer, snappedToTarget);
};
var getLineMidpoint = (line) => ({ x: (line.start.x + line.end.x) / 2, y: (line.start.y + line.end.y) / 2 });
function originalSnap(frameLines, p, startPoint, { ortho = true, near = true, increment = 0, excludeLineIndex } = {}) {
  const snapOrtho = ortho, snapNear = near, snapIncrement = increment > 0;
  return ((p2, startPoint2, options = {}) => {
    let snapped = { ...p2 };
    let snapTarget = null;
    if (snapIncrement) {
      const inc = 10;
      snapped.x = Math.round(snapped.x / inc) * inc;
      snapped.y = Math.round(snapped.y / inc) * inc;
    }
    const orthoAxis = startPoint2 && snapOrtho ? Math.abs(snapped.x - startPoint2.x) >= Math.abs(snapped.y - startPoint2.y) ? "horizontal" : "vertical" : null;
    if (snapNear) {
      let minDist = 20;
      let bestPoint = null;
      const guideTargets = [];
      const considerTarget = (target) => {
        const candidate = target.point;
        const dx = candidate.x - snapped.x;
        const dy = candidate.y - snapped.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < minDist) {
          minDist = dist;
          bestPoint = candidate;
          snapTarget = target;
        }
      };
      frameLines.forEach((line, index) => {
        if (index === options.excludeLineIndex) return;
        const a = line.start;
        const b = line.end;
        const guidePoints = [a, b, getLineMidpoint(line)];
        guidePoints.forEach(
          (point) => considerTarget({ kind: "point", point })
        );
        if (startPoint2 && orthoAxis) {
          const lineProjection = intersectFrameLineWithOrtho(
            line,
            startPoint2,
            orthoAxis
          );
          if (lineProjection) {
            considerTarget({
              kind: "projected",
              axis: orthoAxis,
              point: lineProjection
            });
          }
          guidePoints.forEach((point) => {
            considerTarget({
              kind: "projected",
              axis: orthoAxis,
              point: projectPointToFrameOrtho(point, startPoint2, orthoAxis)
            });
          });
        }
        const l2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
        let t = 0;
        if (l2 > 0) {
          t = ((snapped.x - a.x) * (b.x - a.x) + (snapped.y - a.y) * (b.y - a.y)) / l2;
          t = Math.max(0, Math.min(1, t));
        }
        const closest = {
          x: a.x + t * (b.x - a.x),
          y: a.y + t * (b.y - a.y)
        };
        considerTarget({
          kind: "line",
          point: closest,
          axis: getLineAxis(line),
          line
        });
        const guideTolerance = 10;
        guidePoints.forEach((point) => {
          const xDistance = Math.abs(point.x - snapped.x);
          const yDistance = Math.abs(point.y - snapped.y);
          if (xDistance <= guideTolerance) {
            guideTargets.push({
              kind: "guide",
              axis: "x",
              point: { x: point.x, y: snapped.y }
            });
          }
          if (yDistance <= guideTolerance) {
            guideTargets.push({
              kind: "guide",
              axis: "y",
              point: { x: snapped.x, y: point.y }
            });
          }
        });
      });
      if (!bestPoint) guideTargets.forEach(considerTarget);
      if (bestPoint) {
        snapped = { ...bestPoint };
      }
    }
    if (snapOrtho && startPoint2) {
      if (snapTarget?.kind === "projected") {
        return { point: snapped, target: snapTarget };
      }
      const dx = Math.abs(snapped.x - startPoint2.x);
      const dy = Math.abs(snapped.y - startPoint2.y);
      const axis = dx >= dy ? "horizontal" : "vertical";
      if (snapTarget?.kind === "point" || snapTarget?.kind === "guide") {
        snapped = projectPointToFrameOrtho(snapped, startPoint2, axis);
        snapTarget = { kind: "projected", axis, point: snapped };
        return { point: snapped, target: snapTarget };
      }
      if (axis === "horizontal") {
        snapped.y = startPoint2.y;
      } else {
        snapped.x = startPoint2.x;
      }
      if (snapTarget?.kind === "line") {
        const intersection = intersectFrameLineWithOrtho(
          snapTarget.line,
          startPoint2,
          axis
        );
        if (intersection) {
          snapped = intersection;
          snapTarget = { kind: "projected", axis, point: snapped };
        }
      }
    }
    return { point: snapped, target: snapTarget };
  })(p, startPoint, { excludeLineIndex });
}
export {
  applyFrameDragUpdate,
  buildConstrainedDragLine,
  constrainFrameEndpointDrag,
  editFrameEndpointWithAttachments,
  moveFrameLineWithAttachments,
  originalSnap
};
