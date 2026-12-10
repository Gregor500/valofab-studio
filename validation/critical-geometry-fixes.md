# Critical geometry, native preparation and delivery fixes

Baseline: published Studio source `12a667bc79a4314e784a6453793add913841cde1`. Original comparator: `Gregor500/Lighbox-app_V4` at `9e3c74085817d3db7f39ca7f6e58b936cfe630d8`. Finding identifiers refer to the supplied compromise audit. This report describes the implemented fixes and their limits; it does not claim complete Classic parity.

## Addressed findings

| Finding | Change and resulting behavior | Status |
| --- | --- | --- |
| G01 — unitless DXF chooser | Inspection passes the chosen unit string through the actual worker adapter. The final parse can use a different explicit units choice without losing the source inventory. Inspection and parse retain one shared import allowance until explicit file reselection resets it. | Fixed |
| G02 — raw entity ownership | Orphan `VERTEX` and `SEQEND` records, and unterminated `POLYLINE` ownership, are rejected before accepted-source publication. Supported joined spans retain their individual raw-record ownership; unsupported entities remain in the omission inventory. | Fixed |
| G03 — machining-intent admission | Exact preparation rejects negative rebates, nonpositive front stock, invalid Glass tool intent, nonpositive Backing tools, invalid manual cutting depth and invalid trim depth. Linked zero chamfer with matching zero Glass tool remains the supported unspecified-tool case. | Fixed |
| G04 — omitted nominal study outputs | All 11 profile recipes produce their complete original nominal study inventory, including front, return, STEP removal, SLOT band/retainer, hood/sleeve, cap ring/skirt, supplier trim reference and Back where the selected recipe requires them. Part names, stock/depth/Z labels and NONCUT scope match the pinned original. | Fixed |
| G05 — insufficient joint-study proof | The nominal regions and bands are constructed from the authoritative generated rectangle or supported exact circle arrangement. Collapsed insets, invalid seats, changed counter/component ownership and unsupported authority reject preparation. Every generated study DXF is independently decoded and checked against its intended nominal boundaries and labels before it enters the packet. | Fixed |
| G08 — owner/family deadlines | The bridge now has bounded ordered source/service/finish/delivery phases, an overall native owner ceiling, a shared import allowance, retained failed/cancelled retry leases and checks surrounding teardown/publication. Classic's complete generation/cache reuse policy remains different. | Partly addressed |
| G09 — aggregate resource accounting | Bounded plain-data admission precedes hashing/transport; loaded native source is charged as one aggregate before preview sampling; DXF raw lines are counted before `split`; packet/file counts and bytes are bounded. The original complete parent/child reservation protocol is not recreated. | Partly addressed |
| G10 — proof and owner contracts | Private producer seals reject cloned or mutated prepared models. Private host receipts bind returned model content, exact project identity and current input. Requests bind purpose, scope, complete project, owner and phase leases. Final member/archive digests and teardown-time checks reject changed results. The compact bridge is not the full original capability/session implementation. | Partly addressed |
| G12 — structured diagnostics | Worker error codes, messages and structured details are retained. The app supplies an explicit reset action for expired exact checks. Complete original repair-target navigation and owner-state presentation remain absent. | Partly addressed |
| G16 — missing output notes | Final output annotations retain committed material, tool, cut/trim depth, NO-OP, remaining-skin and frame intent. The checks include loaded manual depth, Half trim and custom material/frame dimensions. | Fixed |

The parent also repaired G17: the fabrication reference mirrors every Glass outline, bore and rebate shoulder consistently with the cutting orientation. The full geometry suite includes that independent display/output regression.

## Native deadline and ownership behavior

The overall native owner is **240,000 ms**. Source and each applicable service phase are at most **90,000 ms**, intersected with the remaining owner time and any existing lease for that phase. The order is `source`, `glass-through`, `backing`, `vinyl`, `glass-shoulder`, `drainage`, `finish`, `delivery`. Inapplicable phases may be skipped; a repeated, backwards, unknown or task-incompatible phase is refused. Geometry results must finish in `finish`; packets must finish in `delivery`.

Both worker and host check the previous phase before admitting the next one. A delayed phase notification cannot rescue an expired old phase. The host retains the worker's absolute proposed deadline rather than granting another allowance on receipt. Both monotonic and wall-clock ceilings are enforced. The monotonic timestamp uses `performance.timeOrigin + performance.now()`, so a newly started worker's separate time origin does not extend the request's lifetime. Worker creation, request preparation, result digesting, termination and final publication are charged to the active allowance.

Failed and cancelled retries keep the original owner, source deadline and every started service lease. A successfully finished sibling cannot mark the family complete while another attempt is still running; a subsequent failed sibling therefore cannot accidentally make the next retry renew its source lease. Explicit reset cancels live family work and revokes its retained receipts.

DXF inspection and final parsing share **131,072 ms** for the selected text, including changes to units/parse options. Explicit reselection resets that family. Ordinary retries do not.

The smaller implementation still differs from Classic's full source-proof and completed-package cache graph. It recomputes source/preparation work instead of replaying every original cache-only rebind. A repeated successful preparation of unchanged input remains within its existing 240-second owner ceiling; after that ceiling, explicit reset is required. A completed preparation followed by changed manufacturing input starts a new family. These stricter replay semantics are why G08 remains **Partly addressed**.

## Proof and delivery boundaries

The mathematical source, native operation and final-byte verifiers remain separate from the construction routines. They run in the same disposable worker; this is mathematical and data-flow separation, not a second-process security boundary. Production packaging requires the private producer-held seal for the actual prepared object, checks its current content and input, and runs the final-DXF verifier. Serialized `manufacturing.verified` flags do not authorize packaging.

The host additionally retains an unexported receipt for the actual returned geometry object. A clone, changed geometry, different project object, changed request identity or changed project input cannot reuse it. Packet transport binds the actual member bytes, manifest, geometry and ZIP bytes. Publication rechecks the owner and result after worker teardown, so synchronous teardown mutation cannot release altered output.

Joint exports remain explicitly **NONCUT**. Their restored nominal regions and study inventory do not approve tool sweeps, attachment design, fixture clearance, unfolding or other job features. The inherited supported study domain remains the generated rectangular Box or at most 12 exact full circles. The inherited joint-production block, including P00, remains in place.

## Verification

- **106/106 geometry tests passed:** `node --test tests/geometry/*.test.mjs`. The complete final run is in `validation/critical-geometry-green.log`.
- **26 joint-study checks** include 22 direct original-oracle comparisons: every one of the 11 recipes in Box and Letter/circle modes. The comparison covers complete nominal inventories, boundaries and stock/Z labels; the final bytes are checked against the pinned original's intended geometry rather than only against the new producer's claims. Additional checks reject collapsed shapes, forged generated-Box authority, deleted/moved/extra final entities and missing labels.
- **43 critical/protocol checks** cover the real worker adapter, admission, private seals, byte mutation, expired replies, shared import time, publication mutation, every phase/owner/retry boundary and the real ordinary/joint worker phase inventory. The controlled-clock cases include a successful preparation longer than 90 seconds, the 240-second owner ceiling, old-stage expiry before a phase hop, repeated/backwards/unknown phases, failed/cancelled lease retention, concurrent sibling completion, delayed worker construction and differing worker time origins.
- **Real pinned WASM tests passed**, including native ellipse/bulged output and rational NURBS circle offset/delivery. The tests verify vendor hashes before compiling and instantiating the retained native binaries.
- **1,013 engineering records** retain byte-identical canonical JSON and SHA-256 results against the baseline digest implementation. Invalid getters/cycles/nonfinite/over-capacity input remains refused.
- **Six ZIP fixture inventories** retain byte-identical stored archives against the baseline writer and pass the retained independent archive readback.
- The pre-split DXF regression instruments `String.prototype.split` and proves rejection before line-array allocation. Aggregate native-source admission rejects an oversized contour inventory before preview sampling.

The parent owns the final complete application source/browser/build/release gates. These geometry results do not substitute for those integrated checks.

## Source budget and consolidation

At the geometry production freeze, the unchanged line-count policy reports **29,979 first-party production lines**, leaving **21** below the 30,000-line ceiling. Geometry and export production files together are **9,453 lines**, a net **+272** against the corresponding baseline files. The new nominal-study producer and phase protocol are counted as production source.

The existing formatter and counting policy were retained. Genuine duplication was removed through the shared bounded plain-data traversal for canonical hashing and shared ZIP record serialization. Independent final-byte/proof algorithms were retained; runtime code was not moved into test fixtures or vendor files. The original-oracle fixtures and adversarial tests are test-only code and are excluded by the pre-existing policy.

## Explicit residuals

- **G08/G11:** no complete reproduction of Classic's source-proof, machining, generation and completed-package cache/dependency graph. Successful unchanged replay may require explicit reset after its existing owner expires.
- **G09:** no complete original aggregate parent/child allocation reservation across every host clone, worker clone, publication, parser expansion and retained object. Existing object/source/raw-group/result bounds and local proof budgets are useful admission limits, not a guarantee of total browser memory use.
- **G10:** no claim of full equivalence for every original capability, worker transport, retirement and session contract. The restored private seals, project/content/request binding and final-byte proof address the concrete forged/stale/mutated-result paths tested here.
- Dedicated approximate-preview execution, complete native measure authority across all quantities/perimeters, broader drainage domains, richer installation/shop/recovery presentation and the remaining noncritical audit differences were not reconstructed in this geometry patch.
- Per-operation worker teardown is not described as a new loss of a permanent warm native cache: the original also used per-operation workers. Its richer proved-result/session reuse remains the relevant residual.

Recommended audit statuses: **G08 Partly addressed; G09 Partly addressed; G10 Partly addressed; G11 Open / unchanged; G12 Partly addressed.**
