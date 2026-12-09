/** Immutable updates shared by physical approvals; each caller owns its identity scope. */
export const editorModes = ['letter', 'box'];
export const omitFields = (value, fields) => Object.fromEntries(Object.entries(value).filter(([key]) => !fields.includes(key)));
export function mapEditors(project, transform) {
  let editors;
  for (const mode of editorModes) {
    const previous = project.editors[mode], next = transform(previous, mode);
    if (next !== previous) (editors ??= { ...project.editors })[mode] = next;
  }
  return editors ? { ...project, editors } : project;
}
export const hasConfirmations = (settings, records) => !!settings?.[records]?.some(item => item.confirmationDigest !== null);
export const stripConfirmations = (settings, records) => (settings ? { ...settings, [records]: settings[records]?.map(({ confirmationDigest: _confirmation, ...item }) => item) } : undefined);
export const clearConfirmations = (settings, records, acceptedDigest = null) =>
  hasConfirmations(settings, records) ? { ...settings, [records]: settings[records].map(item => ({ ...item, confirmationDigest: typeof acceptedDigest === 'string' && item.confirmationDigest === acceptedDigest ? acceptedDigest : null })) } : settings;
