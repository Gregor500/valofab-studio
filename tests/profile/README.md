# Profile parity fixtures

This folder contains the supplied Valofab rebuild test pack's 511 profile parity checks and its two unchanged fixture files. The expected values are test inputs, never runtime data or the profile implementation.

Run `npm run test:profile`, or run `npm test` with the rest of the source tests. No files outside this source package are required. The optional `--adapter` switch remains available when invoking `profile.test.mjs` directly.

The original harness's comparison tolerance, expected object keys, input immutability checks, nominal sections, output origins, held anchors, inverse edits and derived results are unchanged. Only its local fixture path and default adapter path were adjusted for this self-contained package. Fixture provenance is the user-supplied `Valofab_30k_Rebuild_Test_Pack/Valofab_30k_Rebuild` archive; these fixtures have not been independently relicensed.
