// Original Valofab illustrative display/reference model; no physical qualification.
const RELATIVE_DISPLAY_BYTES = 16 * 1024 * 1024;
function influenceInputBytes(input) {
  return (
    1024 +
    2 * (input.identity.length + (input.renderToken?.length ?? 0)) +
    input.targets.reduce((n, d) => n + 256 + 2 * d.id.length + [d.outer, ...d.holes, ...(d.obstacles ?? [])].reduce((a, r) => a + 64 + r.length * 64, 0), 0) +
    input.seats.reduce((n, s) => n + 256 + 2 * (s.key.length + s.componentId.length), 0)
  );
}
function retainedInfluenceBytes(input, frame) {
  const characters = frame.components.reduce((n, c) => n + c.path.length, 0);
  return (
    influenceInputBytes(input) +
    1024 +
    frame.components.length * 256 +
    characters * 2 + // retained JS frame path
    characters * 2 + // old DOM attribute / React previous props
    characters * 8
  );
}
function relativeMemoryReceipt(input, samples, characters, retainedBytes = 0) {
  const inputBytes = influenceInputBytes(input);
  const frameBytes = 1024 + input.targets.length * 256 + characters * 2;
  const fields = {
    retainedBytes,
    inputBytes,
    // current main-thread input/token
    inputCloneBytes: inputBytes * 2,
    // request serialization + worker clone
    planningBytes: input.targets.length * 512 + input.seats.length * 16 + samples * 64,
    fragmentBytes: characters * 2 + samples * 64,
    frameBytes,
    // joined worker paths
    messageBytes: frameBytes * 2,
    // serialized response + received JS frame
    domBytes: characters * 10 + input.targets.length * 256,
    // attribute + parsed path allowance
  };
  return { ...fields, totalBytes: Object.values(fields).reduce((n, b) => n + b, 0) };
}
export { RELATIVE_DISPLAY_BYTES, influenceInputBytes, relativeMemoryReceipt, retainedInfluenceBytes };
