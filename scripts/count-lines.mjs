import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const extensions = new Set(['.js', '.jsx', '.ts', '.tsx', '.css', '.html', '.c', '.cpp', '.h', '.rs']);
async function scan(dir) {
  const rows = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'vendor') rows.push(...await scan(file));
    else if (extensions.has(path.extname(file))) {
      const source = await readFile(file, 'utf8');
      rows.push({ file, lines: source.split('\n').length - (source.endsWith('\n') ? 1 : 0), bytes: Buffer.byteLength(source) });
    }
  }
  return rows;
}
const files = [...await scan('src'), ...await scan('public')];
const total = files.reduce((n, f) => n + f.lines, 0);
const groups = Object.groupBy(files, row => row.file.split(path.sep)[1]);
const report = { countedAt: new Date().toISOString(), limit: 30000, total, remaining: 30000 - total,
  policy: 'Readable physical first-party production source lines, including comments and blank lines. Excludes tests, build tooling, static fixture/default data, unmodified vendor libraries, and compiled copies. No minified source counted as authored source.',
  groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.reduce((n, f) => n + f.lines, 0)])), files };
await writeFile('LINE_COUNT.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total, remaining: report.remaining, groups: report.groups }, null, 2));
if (total > 30000) process.exitCode = 1;

