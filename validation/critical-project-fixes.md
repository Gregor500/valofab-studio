# Critical project, storage, preset and process fixes

Baseline: published source `12a667bc79a4314e784a6453793add913841cde1`. Comparator: Classic `Gregor500/Lighbox-app_V4` at `9e3c74085817d3db7f39ca7f6e58b936cfe630d8`. Audit IDs refer to the supplied **Valofab Studio Compromise Audit**. No commits or remote changes were made.

## Addressed

| Audit finding | Change and resulting behavior |
| --- | --- |
| **A1 — replacement durability** | New/Open now use `ProjectStore.replaceDurably`. The candidate is fully validated and size-checked before any write. The serialized writer first persists the outgoing job, then the candidate. The owner, history and drafts change only after both saves succeed. Store mutations are locked while the operation owns persistence. UI cancellation cannot replace that ownership during final activation. |
| **A2 — silent version eviction** | Named and before-restore versions have explicit 20/5 limits. A full category rejects the operation with instructions to download/delete a version; it never silently removes the oldest record. |
| **A3 — lost latest Undo / original-byte charging** | History records contain project state and source context, excluding the retained-source manifest and version library. The latest engineering entry survives the 32 MiB history bound. Ordinary edits share immutable provenance/version data. Undo/redo retain the current manifest and version library while restoring engineering/source-context snapshots. |
| **A4 — version mutation before successful save** | Checkpoint, deletion and restoration prepare private candidates and use the same durable publication barrier. Restore saves its complete restored candidate, including the before-restore record, before activation. Failed metadata writes preserve the exact previous owner and history. |
| **A5 — incomplete portable validation** | The portable boundary now enforces the original 256-asset/256-import and 10 MiB-per-original limits; canonical Base64 and bare SHA-256 integrity; complete import fields, unit evidence and transforms; diagnostic shape/acknowledgment; asset existence; unique border ownership; source-context associations; and saved-version IDs, timestamps, strict snapshot shape and matching job identity. Verified frozen assets are cached safely. |
| **A6 — dangling non-retained import** | Import without retaining bytes creates only namespaced borders and legacy source context. It creates no import record or nonexistent asset reference. Every retained import gets a fresh border namespace, so importing identical bytes twice cannot give two records ownership of the same border IDs. |
| **A7 — incompatible canonicalization v1 hash** | Provenance now hashes Classic's exact sorted border representation, including native authority or polygon/segment coordinate arrays, explicit manual-role null, depth and parent. Generic engineering-object hashing is no longer labelled canonicalization v1. |
| **A8 — missing legacy source association** | Wrapping an imported drawing-only document populates `legacyBorderIds` from its current source borders. |
| **A11 — recovery/parser resource mismatch** | Main portable admission now uses the same asset-count and per-original extraction limits as standalone recovery. Every accepted main-app asset inventory fits recovery's corresponding inventory bound. |
| **B1 — malformed preset crash** | Preset libraries and each entry are validated before the UI can consume them. Invalid shapes, duplicate IDs, wrong-mode fields, unsafe records, invalid dimensions/material strings/corners/machining and forbidden job-specific records take the existing retained-library recovery path. Save uses the same normalized boundary. |
| **B2 — incomplete Classic preset migrations/defaults** | Versions 1–6 receive the original material-label, corner, glass-machining, router-link and rear-clearance migrations. Both full Classic joint builtin IDs and old Studio recipe-only IDs resolve. All supplied builtin metadata is injected into the normalized library; stored builtins are checked against the catalogue and custom presets are persisted separately. |
| **B3 — edited builtin default** | App rejects enabling a builtin default unless all reusable committed settings match it, and directs the user to save a custom profile for edited dimensions. `settingsMatchPreset` is exported for the shared full-settings UI comparison. |
| **B5 — inactive-mode default omitted** | Explicit New applies saved defaults to both Letter and Box while preserving the chosen active mode. |
| **B6 — measured records deleted by profile selection** | Applying a preset or selecting a recipe preserves the historical measured-process record. Same-preset/recipe selection becomes a real no-op when the settings are unchanged. |
| **B8 — weak process validation / historical restriction** | The complete original process-field contract validates known fields, applicability, required versus optional numeric fields, reference grammar and numeric bounds. The measured record's own valid recipe is retained independently of the current construction. The shared process helpers support the separately restored staged Settings UI. |

## Recovery and failure handling

**A10 is partially restored:** the main storage error surface now has an explicit, confirmed **Reload saved copy** action. It resets the stopped writer through normal hydration, and a real-browser injected quota failure verified that it recovers a usable writer with the retained outgoing job. Standalone raw recovery and original/version extraction remain available.

A synchronous IndexedDB `put` failure discovered by the browser witness is now caught inside the transaction request handler. The transaction aborts and callers receive the original actionable error, without a global uncaught event-handler exception. CAS conflicts and corrupt-current protection remain unchanged.

The writer recognizes an already-persisted immutable owner. Publishing a durably saved replacement therefore does not immediately autosave it again and rotate the outgoing previous record away.

A startup race found during the integration checks is also fixed: the application starts busy, the header remains inert until hydration finishes, and profile/default/save operations share the readiness guard. A delayed real IndexedDB read confirmed that early profile selection cannot mutate a bootstrap job that the pending read would subsequently replace.

## Verification

- **31/31 project tests:** `node --test tests/project/*.test.mjs`. Includes **11 new critical tests**, plus the updated durable version/history tests. The original failing run is retained in `validation/critical-project-red.log`; final output is `validation/critical-project-regressions.log`.
- **All 11 process recipes:** required and optional field sets were independently extracted from the pinned Classic `jointProcess.ts`; the checked-in `tests/project/reference/process-contract.json` fixture supports a self-contained contract test. An initial direct comparison accepted the original and new empty records in both validators for every recipe.
- **9/9 new browser durability checks:** `tests/project/critical-browser.mjs`, results `tests/results/critical-project-browser.json`. These cover delayed New activation, real IndexedDB outgoing/previous/current ordering, saved-version save/download/delete, same-profile process no-op, injected incoming quota failure, writer recovery, delayed initial hydration preventing early profile edits, and a rejected material label retaining its invalid draft until explicit discard. No page errors.
- **4/4 original-byte browser checks:** a real DXF with a UTF-8 BOM and CRLF line endings was imported and downloaded byte-for-byte; import identity/name were retained. Results: `tests/results/originals-browser-results.json`.
- **11/11 browser-storage checks:** real IndexedDB hydration, atomic revisions, stale-tab CAS rejection, retained previous save, byte round-trip, and corrupt-current protection. Results: `tests/results/project-browser-results.json`.
- **7/7 standalone HTTP recovery and 6/6 offline recovery checks:** future joints remain opaque and downloadable, explicit replacement is undoable, malformed retained text downloads exactly, original/version extraction succeeds, and file recovery reads the actual file-app namespace without loading the editor or network. The recovery test fixture now uses the valid source-provenance constructor and waits for initial hydration. Logs: `validation/critical-project-recovery-browser.log` and `validation/critical-project-offline-recovery.log`.
- `npm run build` succeeded. Production files were formatted using the unchanged repository formatter/configuration.

## Budget

Owned production changes after the final consolidation are **net +168 physical lines**: existing `src/project/*.js` and `src/ui/App.jsx` net +149, plus the 19-line `src/project/jointProcess.js`. App itself is net **−22**, including the additional startup guards. Shared Box fields, section callbacks, version command preparation, source decoding, and immutable history snapshots replaced duplicated implementations. The shared `commitField` assigns root fields or nested array paths through the existing guarded transaction and supports explicit deletion; the parent reused it in Settings, Shop Review and Source Editor. Undo/redo now share their identical history-travel steps while retaining their original group behavior and invalidation. No live feature or validation guard was removed for these reductions. The parent owns the aggregate 30,000-line release gate because other agents changed other production modules concurrently.

A source-map reachability audit of the union of the app and both worker entry points found no additional unused multi-line arrow functions or classes. Eight one-line unused factory/policy arrows were reported in `validation/unused-arrow-declarations.json`; no substantial hidden closure was removed or claimed as savings.

## Independent final UI review

Read-only review of the final Settings, shared fields, Section Editor, Source Editor, Backing Editor, Shop Review and document generation changes found one confirmed callback defect: Settings discarded the failed material-label transaction result, so the shared text field incorrectly cleared a rejected draft. A browser witness captured an unchanged saved value, no draft banner and `aria-invalid=false` after a control-character label was rejected. The callback now returns that transaction result; the new browser assertion verifies the invalid draft survives and Escape restores the saved label. This coordinated one-word production change adds no lines. No additional serious stale-owner or data-loss regression was confirmed in those reviewed changes; this is a targeted review rather than a claim of exhaustive behavior proof.

## Explicit residuals

- **A9 remains:** Studio still uses its separate browser database and does not automatically migrate/activate Classic's browser-local current job.
- **A10 is not a one-click previous-record restore:** that separate workflow remains download/open/reload through read-only recovery. Reload of the current retained save is now directly supported; arbitrary damaged current records remain protected from overwrite.
- **A12/A13 remain outside this critical patch:** current-only/drawing-only menu commands and richer source-event/version comparison presentation were not added.
- **B4 UI ownership is outside this module:** the complete comparison helper is provided and the parent updates rail/Settings selection presentation. The project validation/default-resolution fixes do not themselves claim all UI selection surfaces are identical to Classic.
- Rejected malformed old Studio provenance is not silently repaired or assigned invented source evidence. The retained raw recovery copy is the safe recovery path.
- This report does not claim that every low/medium interaction finding in the broader audit was repaired. It records the implemented and tested critical data/compatibility work.
