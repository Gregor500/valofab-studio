// Test-only original Studio baseline 12a667bc, retained to prove the shared-primitive refactor.
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let c = value;
  for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  return c >>> 0;
});

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

/** Stored ZIP members use the exact same immutable byte arrays as direct download. */
export function makeZip(files) {
  if (files.length > 100) throw new Error('A package may contain at most 100 files.');
  const members = [], names = new Set();
  let offset = 0;
  for (const file of files) {
    if (!file.name || /[\0\\]/.test(file.name) || file.name.startsWith('/') || file.name.split('/').some(p => p === '..' || p === '.') || names.has(file.name)) throw new Error('Invalid or duplicate package filename.');
    names.add(file.name);
    const name = encoder.encode(file.name), bytes = file.bytes || encoder.encode(file.text || '');
    if (!(bytes instanceof Uint8Array) || bytes.length > 0xffffffff || name.length > 65535) throw new Error('Invalid package member size.');
    const header = new Uint8Array(30 + name.length), view = new DataView(header.buffer), crc = crc32(bytes);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x800, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, bytes.length, true);
    view.setUint32(22, bytes.length, true);
    view.setUint16(26, name.length, true);
    header.set(name, 30);
    members.push({ file, name, bytes, header, crc, offset });
    offset += header.length + bytes.length;
    if (offset > 20 * 1024 * 1024) throw new Error('The package exceeds the 20 MiB delivery limit.');
  }
  const centralOffset = offset, central = [];
  for (const member of members) {
    const record = new Uint8Array(46 + member.name.length), view = new DataView(record.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, 0x800, true);
    view.setUint32(16, member.crc, true);
    view.setUint32(20, member.bytes.length, true);
    view.setUint32(24, member.bytes.length, true);
    view.setUint16(28, member.name.length, true);
    view.setUint32(42, member.offset, true);
    record.set(member.name, 46);
    central.push(record);
    offset += record.length;
  }
  if (offset + 22 > 20 * 1024 * 1024) throw new Error('The package exceeds the 20 MiB delivery limit.');
  const end = new Uint8Array(22), view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, files.length, true);
  view.setUint16(10, files.length, true);
  view.setUint32(12, offset - centralOffset, true);
  view.setUint32(16, centralOffset, true);
  const result = new Uint8Array(offset + 22);
  let at = 0;
  for (const member of members) {
    result.set(member.header, at);
    at += member.header.length;
    result.set(member.bytes, at);
    at += member.bytes.length;
  }
  for (const record of central) {
    result.set(record, at);
    at += record.length;
  }
  result.set(end, at);
  verifyZip(result, files);
  return result;
}

/** Read the completed archive independently, including local and central records. */
export function verifyZip(zip, files) {
  const reject = () => {
    throw new Error('The final ZIP does not match the reviewed files.');
  };
  if (!(zip instanceof Uint8Array) || zip.length < 22 || zip.length > 20 * 1024 * 1024 || files.length > 100) reject();
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength), end = zip.length - 22;
  const u16 = at => (at < 0 || at + 2 > zip.length ? reject() : view.getUint16(at, true));
  const u32 = at => (at < 0 || at + 4 > zip.length ? reject() : view.getUint32(at, true));
  if (u32(end) !== 0x06054b50 || u16(end + 4) || u16(end + 6) || u16(end + 8) !== files.length || u16(end + 10) !== files.length || u16(end + 20)) reject();
  let local = 0, central = u32(end + 16);
  if (central + u32(end + 12) !== end) reject();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const file of files) {
    if (u32(central) !== 0x02014b50 || u16(central + 8) !== 0x800 || u16(central + 10) || u16(central + 30) || u16(central + 32) || u16(central + 34) || u32(central + 42) !== local) reject();
    const nameLength = u16(central + 28), size = u32(central + 20), crc = u32(central + 16), expected = file.bytes || encoder.encode(file.text || '');
    const name = zip.subarray(central + 46, central + 46 + nameLength);
    if (decoder.decode(name) !== file.name || size !== u32(central + 24) || size !== expected.length || crc !== crc32(expected)) reject();
    if (u32(local) !== 0x04034b50 || u16(local + 6) !== 0x800 || u16(local + 8) || u32(local + 14) !== crc || u32(local + 18) !== size || u32(local + 22) !== size || u16(local + 26) !== nameLength || u16(local + 28)) reject();
    const start = local + 30 + nameLength;
    if (start + size > u32(end + 16) || decoder.decode(zip.subarray(local + 30, start)) !== file.name) reject();
    for (let i = 0; i < size; i++) if (zip[start + i] !== expected[i]) reject();
    local = start + size;
    central += 46 + nameLength;
  }
  if (local !== u32(end + 16) || central !== end) reject();
  return { files: files.length, bytes: zip.length, verified: true };
}
