# Valofab Studio

**Version 0.1.1** — a compact Valofab workspace with the profile picker and driving visual section editor embedded in its main screen. The committed construction supplies the section, dependent dimensions, plan outputs, backing, lighting and delivery references.

[Open the app](https://gregor500.github.io/valofab-studio/) · [Download the complete offline ZIP](https://gregor500.github.io/valofab-studio/Valofab_Studio_0.1.1_Ready.zip) · [Source repository](https://github.com/Gregor500/valofab-studio)

This release repairs the principal data-retention, import, manufacturing-admission, profile-study and lighting failures identified in the 0.1.0 audit. [CRITICAL_FIXES.md](CRITICAL_FIXES.md) explains the repairs and remaining differences; [COMPROMISE_STATUS.csv](COMPROMISE_STATUS.csv) tracks all 113 audit findings. Complete Classic parity and measured performance equivalence have not been established.

## Included workflows

| Area | Available behavior |
| --- | --- |
| Construction | Eleven reference profiles, searchable picker, custom profiles and defaults, retained measured-process records with staged Save/Discard. |
| Driving section | Numeric and inverse edits, held references, snapped drags, keyboard handles, halo authoring, pan/zoom, Fit selected, cancellation and committed Undo. |
| Geometry | Letter and Box, DXF import with unit choice and original-byte retention, native geometry, Glass/Backing/Vinyl, profile-specific NONCUT studies. |
| Backing and lighting | Connected supports, bores, cable entries and drainage; primary centres, adaptive placement, retained historical layouts, mapped/practical generation, routing and reference prints. |
| Delivery and saved work | Verified DXF/ZIP preparation, portable jobs, shop references, DRAFT packages, durable New/Open and version operations, conflict handling and independent recovery. |

## Offline application and saved work

The ready archive contains the full offline `index.html`, independent `recovery.html`, notices and release reports. Keep both HTML files together. Native geometry kernels and fonts are included; the offline application does not require a remote service. Those retained kernels make the offline HTML approximately 57.6 MiB.

Projects save in the browser's local database. Portable project downloads move work between browsers, computers and hosting origins. Studio uses a separate database from Classic; local Classic jobs are not automatically migrated. The recovery page can extract retained records and originals independently of the editor.

## Manufacturing and parity boundaries

**Joint profiles, including P00, remain inspection-only for production**, as in the pinned original. NONCUT studies admit Box and at most twelve full circles. Entering measured-process facts does not qualify joint cutting. Nesting, CNC toolpaths, developed side strips, Folded Box production and curved-support qualification are also inherited boundaries. Unknown supplier or physical facts remain unknown.

Remaining differences include some editing and diagnostic controls, resource-accounting architecture, display/quantity estimates and shop-document detail. The separate English/Estonian landing site remains omitted from the broader target. The optional timed-pilot wrapper is absent from the requested public Pages deployment. Full workflow, performance and cross-browser qualification remain open; see [VALIDATION.md](VALIDATION.md).

## Source, build and line accounting

Node 24 and the locked dependencies build static-hosted and self-contained offline forms. The repository provides `npm run check:loc`, `npm run check:syntax`, `npm test`, `npm run build`, `npm run test:browser` and `npm run package:release`.

`LINE_COUNT.json` is the authoritative physical **first-party production** count. It includes blank lines, comments, workers and recovery. Tests/oracles, tooling, genuine static data, unmodified vendor kernels and generated copies are excluded. This is not a 30,000-line whole repository or a formatting-independent claim. The existing 300-column formatter and compact scalar declarations remain a readability tradeoff; the fix pass does not tighten that convention.

Original comparator: `Gregor500/Lighbox-app_V4` at `9e3c74085817d3db7f39ca7f6e58b936cfe630d8`. `THIRD_PARTY_NOTICES.txt` and the retained vendor licenses record provenance. `BUILD_MANIFEST.json` binds the dependency lockfile, production inventory, native kernels and distribution files; `VALIDATION.md` records the release evidence and its limits.
