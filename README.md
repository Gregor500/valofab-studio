# Valofab Studio

A compact, local Valofab workspace with the profile picker and editable driving section built into its main screen. The section, plan outputs, backing features, lighting and delivery package share the same committed construction state.

Version: **0.1.0**. Original implementation baseline: `Gregor500/Lighbox-app_V4`, commit `9e3c74085817d3db7f39ca7f6e58b936cfe630d8`.

## Ready application

The ready application archive contains `index.html`, the complete offline application, and `recovery.html`, an independent recovery page. Extract the archive and open `index.html` in a current desktop browser. Native geometry kernels, fonts and the application are included; the offline application does not need a remote service. Keep `recovery.html` beside it.

Projects save to that browser's local storage. Download portable project files to move work between browsers, computers or hosting origins. Browser-local storage is not a shared account or a substitute for portable copies.

## Included workflows

| Area | Implemented behavior |
| --- | --- |
| Construction | All eleven reference profiles; searchable picker; custom presets, defaults, update and deletion; physical section geometry and output origins. |
| Driving section | Numeric and inverse edits, held references, body and dimension drags, snapping, Alt bypass, pan/zoom, gesture cancellation, staged drafts and one committed Undo. |
| Ordinary geometry | Letter and Box modes, native DXF import, retained originals, analytic and smooth native offsets, holes, color regions, Glass, Backing and Vinyl outputs. |
| Backing | Connected support editing, attached endpoints, detach gestures, projected snapping, shared mounting bores, cable entries and drainage. |
| Lighting | Primary centres; Classic, fixed-chain and mapped/practical generation; selected and whole-layout regeneration; manual placement, pins, products, strands, curves, sources, equipment and routes. |
| Lighting references | Original influence model families, stock SVG and tiled print, Auto-wire, currentness-checked wiring SVG, standalone POINT export and typed Apply-to-Backing. |
| Delivery | Verified final DXF bytes, identical direct/ZIP members, manifest hashes, portable projects, BOM, shop notes, film/installation/packing references, and a DRAFT route without cutting DXFs. |
| Project lifecycle | Independent Letter/Box work, versions, version export/deletion/restoration, retained original bytes, durable replacement checkpoints, stale worker rejection, conflict handling and independent recovery. |

The main interface uses the original visual tokens and familiar workspace structure, with the driving section and profile sidebar directly available. Desktop and a 390 px responsive layout were checked in Chromium.

## Boundaries

**Committed joint profiles remain inspection-only for production, including P00.** This is an inherited restriction in the pinned original, preserved here. Supported NONCUT joint inspection covers Box and the admitted full-circle cases. Editable profiles and measured-process records do not imply that these joints are qualified for cutting.

The original also does not qualify nesting, CNC toolpaths, developed side strips, Folded Box production or curved support mounting. Missing supplier dimensions and physical ratings remain unknown. The separate marketing site and protected timed-pilot server are outside this local application.

The complete 137-workflow acceptance catalogue and all 16 same-host performance gates have **not** been executed. This release has substantial automated and browser evidence, described in `VALIDATION.md`; it is not a claim of exhaustive parity or measured speed equivalence.

Smaller interaction differences: the versions/originals presentation is simpler; measured-process fields commit directly rather than through the original separate process form; any intervening committed project revision invalidates an outstanding numeric draft. Existing Classic profile presets can be read on the same origin. Moving a separate preset library between origins does not have a dedicated importer; portable jobs retain their selected construction.

## Source and build

The source archive includes the application, pinned native kernels and notices, test fixtures and original differential oracles, build tools and lockfile. It excludes installed packages and duplicate compiled output.

Validated with Node 24. Install locked packages with `npm ci`; `npm run build` creates both deployment forms:

- `dist/index.html` plus `dist/native-kernel/`: normal static hosting.
- `dist/Valofab_Studio.html`: self-contained offline application.
- `dist/recovery.html`: self-contained independent recovery page.

`npm start` serves `dist` locally. `npm test` runs the source regressions. `npm run test:browser` runs the browser regressions after a build; install Playwright Chromium with `npx playwright install chromium`, or set `VALOFAB_BROWSER_PATH` to an installed Chromium binary. `npm run check:loc` enforces the production line ceiling.

## Line-count contract

`LINE_COUNT.json` lists every counted production file. The physical count includes comments, blank lines, first-party workers, UI/CSS/HTML, project logic, exports and recovery. It excludes tests, build tooling, genuine static data, unmodified vendor libraries and generated copies. The native geometry glue and WASM are pinned upstream artifacts, not custom logic moved out of the count.

Source remains readable. `npm run format` uses the supplied formatting settings and combines related short scalar declarations within a 300-column bound; the formatter checks that the parsed syntax tree is unchanged. Production distribution bundles are minified in the usual build step. Test/oracle code is prevented from entering the production import graph by the build.

The source and ready archives contain the exact count and validation reports. Native CAD kernels account for most of the offline file size; a smaller first-party codebase does not make these kernels disappear.

## Provenance and notices

This is a derivative implementation of the user's Valofab source and specification. Original source and PaperMono asset provenance are recorded in `THIRD_PARTY_NOTICES.txt`; no additional font license is asserted. Unmodified geometry-kernel licenses are retained under `src/geometry/vendor/licenses`. The build preserves the third-party notices in the application and alongside the deliverables.

`BUILD_MANIFEST.json` records the baseline commit, dependency lockfile hash, production import inventory and compiled artifact/kernel hashes. See `VALIDATION.md` and `validation/` for the release evidence and limits of the checks.
