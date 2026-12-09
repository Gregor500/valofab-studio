// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export function resolveEntry(anchor, members, digest) {
  const matches = members.filter(m => m.lineageRoot === anchor.lineageRoot && anchor.sourceT > m.parameterInterval[0] + 1e-9 && anchor.sourceT < m.parameterInterval[1] - 1e-9);
  if (matches.length !== 1) return { anchor: { ...anchor, orphaned: true }, point: null, status: 'orphan-anchor', issues: ['orphan-anchor'] };
  const member = matches[0], t = (anchor.sourceT - member.parameterInterval[0]) / (member.parameterInterval[1] - member.parameterInterval[0]);
  const updated = { ...anchor, memberId: member.id, revision: member.revision, orphaned: false };
  const issues = [];
  if (!member.eligible) issues.push('ineligible-entry-member');
  if (member.sectionFace === null || member.z === null) issues.push('needs-section-face-and-z');
  if (anchor.sectionFace !== null && member.sectionFace !== null && anchor.sectionFace !== member.sectionFace) issues.push('entry-section-conflict');
  if (anchor.glandAuthority === null) issues.push('needs-rated-gland-and-clearance');
  if (anchor.approvalDigest !== digest) issues.push('blocked-entry-approval');
  return {
    anchor: updated,
    point: { x: member.start.x + t * (member.end.x - member.start.x), y: member.start.y + t * (member.end.y - member.start.y) },
    status: issues.some(i => i.startsWith('needs-') || i.includes('conflict') || i === 'ineligible-entry-member') ? 'needs-data' : 'proposed',
    issues,
  };
}
export function proposeEntries(members, digest) {
  const out = [];
  for (const m of [...members].filter(m => m.eligible).sort((a, b) => a.id.localeCompare(b.id)))
    for (const t of [0.25, 0.5, 0.75]) {
      if (out.length >= 32) return out;
      const a = {
        id: 'proposal:' + m.id + ':' + t,
        memberId: m.id,
        lineageRoot: m.lineageRoot,
        sourceT: m.parameterInterval[0] + t * (m.parameterInterval[1] - m.parameterInterval[0]),
        sectionFace: m.sectionFace,
        z: m.z,
        revision: m.revision,
        locked: false,
        glandAuthority: null,
        approvalDigest: null,
      };
      out.push(resolveEntry(a, members, digest));
    }
  return out;
}
