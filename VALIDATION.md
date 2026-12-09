# Valofab Studio — release validation

**Delivered implementation:** Valofab Studio 0.1.0, a local application with the profile picker and driving visual section editor embedded in the main workspace.

**Code budget:** 29,690 first-party production physical lines; **310 lines below 30,000**.

**Executed checks:** 618 source tests passed, with zero failures or skips; 135 browser checks passed across 13 suites. The production build passed, including syntax checks of the executable scripts in both application documents and the independent recovery document.

**Conclusion:** the requested core is implemented and tested. No known critical core feature was removed specifically to satisfy the line cap. This evidence does **not** establish exhaustive parity with every original workflow or all performance gates. Inherited production boundaries and smaller interaction differences are listed below.

## Baseline and evidence

The implementation was checked against the supplied Valofab specifications, profile fixtures, 30k rebuild test pack, retained local beta and pinned original source:

- Repository: `Gregor500/Lighbox-app_V4`.
- Original implementation commit: `9e3c74085817d3db7f39ca7f6e58b936cfe630d8`.
- Specification predecessor: `e882858cbe985e89a3ed5b9f1177812682f77019`.
- Portable project compatibility: outer schema 12, project core 11, with preservation of unsupported future joint payloads until explicit replacement.

The source archive contains executable tests, retained source oracles and fixtures, `LINE_COUNT.json`, `BUILD_MANIFEST.json`, and machine-readable reports in `validation/`. The retained oracles are test-only. The build rejects imports from tests or reference directories into production.

## Core behavior retained

### Profiles and the driving section

All eleven supplied profile recipes are present. The same resolved construction supplies section geometry, physical dimensions and dependent output references. The UI provides a searchable profile sidebar, custom profile saving/update/deletion, defaults, direct dimensions and physical inverse edits. Held references, snapped drags, Alt bypass, dominant-axis body movement, cancellation, pan/zoom and one-step committed Undo are implemented.

An invalid or incomplete numeric draft stays separate from the committed project. Outstanding drafts block conflicting navigation. A changed project revision invalidates stale drafts, including an A→B→A change. Output lineage identifies the source of each reference; the Glass slot has a single centre reference while its physical walls remain available to the geometry.

### Geometry, backing and exports

Ordinary Letter and Box construction retain native DXF geometry and original source bytes. Analytic and smooth geometry kernels are included. Native arcs, circles, ellipses, splines and bulges are preserved through the admitted routes, with independent checks of final output. Glass mirroring and the CAD coordinate transform are each applied once.

Backing includes connected supports, shared bores, cable entries and drainage. Connected endpoint movement uses the original 0.5 mm attachment contract. Pointer-down geometry owns a gesture; Alt detaches for that gesture, and moving past another member does not create an accidental attachment. Projected member and Ortho snapping are included.

Direct DXF downloads and their ZIP members use the same prepared bytes. The delivery manifest binds the final files. Selected work areas are source-view references and closed NONCUT DXF references, excluded from cutting geometry. DRAFT packages contain references and a portable project, with no cutting DXFs.

### Lighting and project lifecycle

The app includes primary centres, Classic coverage, fixed-chain placement, and the original mapped/practical document route. Whole and selected regeneration, legacy automatic-record replacement, narrow-run rebuilds and retained-position checking are available. Protected identities, authored/manual records, pins, ordered strands, paths, source/equipment envelopes, routes and explicit external permissions remain distinct.

Generation is staged. Worker ownership, cancellation, stale-result rejection, work/memory budgets and independent Apply checks remain in place. Whole-layout replacement requires its durable recovery checkpoint. Typed mounting/cable operands and engraving flow into backing through explicit Apply; repeats are idempotent. Lighting Off preserves intent while excluding inactive operations and quantities.

Original influence model families, stock SVG, tiled print, Auto-wire and currentness-checked wiring SVG are included. Product copies preserve their evidence and unknown physical facts are not filled with invented values.

Portable jobs, original byte retention, version export/deletion/restoration, 20 named versions, five recovery versions, storage conflicts, corruption retention and the separate recovery page are implemented. The offline recovery page was verified against the actual offline application's saved namespace and exact saved portable record.

## Executed validation

### Source regressions

`npm test` completed with **618 passed, 0 failed, 0 skipped**. This includes:

- 511 supplied profile resolution and inverse-edit cases.
- 33 geometry, connected-frame, work-area and shop-document tests.
- 74 lighting and project lifecycle tests.

The source comparisons include 23 retained primary/legacy/fixed-chain cases and nine complete mapped/practical document-route cases. The mapped comparisons check complete replies, protected record identities, plan/trace metadata, work operations and memory accounting, including unknown-material blocking and stale/forged receipts. Influence/print and custom-product/wiring-reference outputs are compared against retained original behavior.

Four connected-frame tests include 400 snapping comparisons with the original equations. Work-area tests independently parse all four production families at both supported stock sizes and reject a corrupted work-area reference. Native geometry tests exercise the pinned analytic and smooth WASM, rational NURBS, mixed backends, offset fragments, support/cable/drainage features, LED operands, engraving, final-byte corruption and ZIP tampering.

Additional consolidation comparisons recorded in `validation/` cover 774 source-capacity/descriptor cases, 14 native import fixtures, 338 lifecycle checks, and 270 canonical-digest cases covering all 65,536 UTF-16 code units and the 20 MiB boundary. These are additional evidence; they are not added to the 618 test count.

### Browser regressions

| Suite | Passed checks |
| --- | ---: |
| Profile picker, section edits and gestures | 23 |
| Connected backing editing | 8 |
| Project storage and restoration | 11 |
| Retained original bytes | 4 |
| Import ownership and cancellation | 5 |
| Recovery and future joint preservation | 7 |
| Lighting persistence | 9 |
| Lighting specialist workflows | 21 |
| Mapped/practical generation | 6 |
| Lighting products, views and references | 7 |
| Actual browser DXF and ZIP downloads | 10 |
| Workspace drafts, presets, versions, backing and DRAFT package | 18 |
| Offline application and independent recovery | 6 |
| **Total** | **135** |

These are checks within browser suites, not 135 separate acceptance-catalogue workflows. The browser reports contain the individual assertions. The tested flows reported no uncaught application errors. Responsive checks used a 390 px viewport. Offline native-NURBS export and offline recovery made no network requests.

Final browser-generated DXFs and ZIPs were also inspected with ezdxf 1.4.5 and independent archive/hash tooling. Three ZIPs passed CRC checks; 20 manifest hashes/sizes matched; seven direct downloads matched their ZIP members byte-for-byte. Eleven unique DXF members and their direct copies produced 18 external CAD parses, with zero errors or repairs. Two additional browser checks verify five explicitly selected work-area references. These two checks supplement the 135-check regression runner. See `validation/independent-browser-cad-audit.json` and `validation/browser-work-area.json`.

### Build and distribution

The build produces normal static-hosting output and a self-contained offline document. Both include the application; the offline document additionally embeds the native kernels. The independent recovery document contains its own code and worker and does not import the editor.

The executable inline scripts are syntax-checked at build time. The build manifest records source provenance, the dependency lockfile hash, production imports, kernel hashes and compiled artifact hashes. The release packaging manifest records the delivered member hashes and confirms that the ready application's `index.html` is the complete offline build.

## Budget accounting

| Production area | Physical lines |
| --- | ---: |
| Geometry | 8,848 |
| Lighting | 11,896 |
| UI and styles | 5,948 |
| Project and storage | 1,401 |
| Profiles | 887 |
| Export | 333 |
| Recovery JavaScript and HTML | 321 |
| Entry and native-asset loading | 56 |
| **Total** | **29,690** |

The count includes comments and blank lines. Exclusions are tests/oracles, build tools, nine genuine static catalogue/default/form/icon JSON files, unmodified upstream dependencies/native kernels and duplicate generated bundles. Source algorithms are not stored as data to evade the count.

The source uses the supplied compact formatting convention, retaining meaningful names, indentation and control flow. Related short scalar declarations share a statement line within the formatter's 300-column bound. The formatter verifies syntax-tree equivalence before writing. The production counter is executable and fails above 30,000. No comparison percentage against differently formatted original source is claimed.

## Remaining boundaries and differences

| Item | Status and implication |
| --- | --- |
| Joint-profile production | **Inherited restriction:** all committed joint profiles, including P00, remain inspection-only. Editing a profile or entering measured-process facts does not qualify its cutting outputs. |
| Joint inspection scope | **Inherited restriction:** admitted NONCUT inspection covers Box and at most 12 full circles. Unsupported source forms remain blocked. |
| Missing supplier/physical facts | **Inherited restriction:** P5 supplier details and unknown electrical/material facts remain unknown until supplied. |
| Other manufacturing routes | **Inherited restriction:** nesting, CNC toolpaths, developed side strips, Folded Box production and curved support qualification are not implemented as production features by the pinned original. |
| Numeric drafts | Conservative interaction difference: any intervening committed project revision invalidates an outstanding draft, even when the changed field is unrelated. Escape and re-enter the intended value. |
| Measured-process fields | The fields are present but use direct field commits instead of the original separate process-form Save/Discard staging. Undo remains available. |
| Versions and originals | Export, deletion, restore, byte retention and recovery are included; the original's richer difference/status presentation is simplified. |
| Preset migration | Same-origin Classic presets have a read-only fallback. A separate preset library has no dedicated cross-origin importer; portable jobs retain their selected construction. Malformed library text is retained for download before explicit reset. |
| Separate web surfaces | The English/Estonian marketing application and protected timed-pilot server are outside this local-app delivery. |
| Complete acceptance catalogue | The supplied 137-workflow catalogue has not been fully executed as an old/new differential suite. No 100% parity certification is claimed. |
| Performance and platform coverage | The 16 same-host, 30-sample performance gates have not been completed. No measured speed-equivalence claim. Browser validation was in Chromium; Firefox and physical touch devices were not independently qualified. |

These boundaries are disclosed rather than counted as passing features. The unexecuted catalogue and performance gates remain the main limits on the strength of the parity claim.
