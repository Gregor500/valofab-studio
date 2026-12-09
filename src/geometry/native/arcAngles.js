// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
function degreeEndpoints(d) {
  const turn = d.xSign === -1 ? 180 : 0;
  const direction = d.xSign * d.ySign;
  const points = [turn + direction * d.startDeg, turn + direction * d.endDeg];
  return d.reversed ? [points[1], points[0]] : points;
}
function degreeRadians(d) {
  const sweepDeg = d.endDeg > d.startDeg ? d.endDeg - d.startDeg : d.endDeg - d.startDeg + 360;
  const start = (((d.xSign === -1 ? 180 : 0) + d.xSign * d.ySign * d.startDeg) * Math.PI) / 180;
  const sweep = (d.xSign * d.ySign * sweepDeg * Math.PI) / 180;
  return d.reversed ? { start: start + sweep, sweep: -sweep } : { start, sweep };
}
function withDegreeChart(c, degreeChart) {
  return { ...c, ...degreeRadians(degreeChart), degreeChart };
}
function radianArc(c) {
  return { kind: 'arc', center: c.center, radius: c.radius, start: c.start, sweep: c.sweep };
}
export { degreeEndpoints, degreeRadians, radianArc, withDegreeChart };
