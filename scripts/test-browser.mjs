import { spawnSync } from 'node:child_process';

const suites = [
  'tests/profile-browser.mjs',
  'tests/critical-ui-browser.mjs',
  'tests/project/critical-browser.mjs',
  'tests/lighting/browser-critical.mjs',
  'tests/backing-browser.mjs',
  'tests/project/browser-storage.mjs',
  'tests/project/browser-originals.mjs',
  'tests/import-browser.mjs',
  'tests/recovery-browser.mjs',
  'tests/lighting/browser-lighting.mjs',
  'tests/lighting/browser-features.mjs',
  'tests/lighting/browser-mapped.mjs',
  'tests/lighting/browser-references.mjs',
  'tests/browser-exports.mjs',
  'tests/browser-workspace.mjs',
  'tests/offline-recovery-browser.mjs',
];
for (const suite of suites) {
  console.log(`\n${suite}`);
  const result = spawnSync(process.execPath, [suite], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
