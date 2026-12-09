// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export function centreDistances(centre, marks) {
  return marks
    .filter(p => p.id !== centre.id && p.partId === centre.partId)
    .map(p => ({ p, d: Math.hypot(p.x - centre.x, p.y - centre.y) }))
    .sort((a, b) => a.d - b.d || (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0))
    .filter(({ d }, i, sorted) => i < 2 || (i === 2 && d <= sorted[1].d + 10));
}
