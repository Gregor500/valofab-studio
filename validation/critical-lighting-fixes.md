# Critical lighting fixes and validation

## Scope and result

This changes the compact lighting controller, retained-state editing guards, worker ownership protocol, and reference-print integration. It does not replace the Classic, fixed-chain, mapped-placement, practical-audit, influence, routing, or electrical algorithms.

The lighting unit suite passes **70/70 tests**. The five lighting browser suites pass **55 checks** with no page errors. Eight targeted regressions were also run against a separate, unchanged release checkout: **all eight failed there and pass with these fixes**. The red transcript is intentional evidence of the old failures, not a failing current test run.

Owned production changes total **101 fewer lines than the release baseline**, using the existing formatter and counting policy. This is the net change across `src/lighting/**` and the four `Lighting*.jsx` components. The final whole-app total is recorded by the root release gate in `LINE_COUNT.json`; this subsystem report does not claim that its intermediate whole-app count was the final release count.

## Addressed audit findings

| Audit ID | Change | Evidence |
| --- | --- | --- |
| **L-01** | `retainEntryAnchors` promotes selected candidate finished members to persistent identities, retains member lineage, and saves assessed entry anchors during Classic Apply. The entry editor also offers current finished-member candidates. Missing members retain recoverable orphan anchors. | Core promotion regression; browser Classic Apply persists noncandidate member IDs and matching anchor lineage. |
| **L-02** | Deleting a module rejects membership in a locked strand or any strand under manual connection mode. Adaptive editing also refuses retained historical strands until explicit replacement. Failed actions leave the saved module and strand unchanged. | Core locked/manual strand regressions; browser Delete preserves the protected record set exactly. |
| **L-03** | Classic moves/additions require a known body, current component geometry, full-body clearance and gap-expanded collision checks. Classic edits retain the declared distribution. Historical metric v1/v2 module edits require an explicit adaptive upgrade. Adaptive repair drafts remain editable even when an intermediate pose fails physical audit, provided LEDs are enabled and historical strands are absent. | Valid historical fixture admission plus edit/add/delete refusal; Classic outside/collision/add tests; retained adaptive repair test; browser rejected numeric move. |
| **L-04** | Stock SVG and tiled print now use a current full lighting calculation's annotations, including actual proposed strand routes, assessed entry markers and the supplied source envelope. A current unapplied proposal can be printed. | Browser downloads inspect all three missing annotation families before Apply and save the actual SVG/HTML packets; renderer byte comparisons cover both sides, confirmation states, holes, obstacles, notes, escaping and tiling. |
| **L-05** | Mapped Apply automatically performs a fresh owned calculation, checks unchanged input identity and the exact reviewed pose digest, then applies that fresh receipt. Review time no longer consumes the next calculation's deadline. | The old receipt is advanced beyond its deadline and remains correctly rejected directly; the new revalidation/Apply path succeeds with exactly the reviewed poses. Altered reviewed poses or inputs are refused. Mapped/practical browser Apply passes. |
| **L-06** | The worker host checks absolute monotonic and wall-clock deadlines around startup, replies, decoding and teardown; clamps policy durations; passes remaining startup-adjusted time; verifies current ownership after cleanup; and blocks later runs after failed worker cleanup. Mapped replies must also match the expected policy identifiers. | Adversarial tests for late reply before timer dispatch, ownership mutation during teardown/decoding, missing prepared-plan handoff, altered policy, and cleanup failure followed by another run. |
| **L-07** | Reset pitches to Auto now restores `densityMode: 'auto'`, clears the manual pair, and sets factor/qx/qy to 1. | Browser starts with nondefault values and verifies all five resulting fields. |
| **L-08** | Enabling untouched physical-lighting intent initializes the original adaptive default. The method chooser offers an explicit adaptive upgrade for historical declarations, rather than exposing historical algorithms as fresh-job creation choices. | Browser checks the fresh model and available method options; existing historical Classic fixtures remain usable. |
| **L-09** | Classic relayout preserves pinned/manual-seat records, protected strand membership, authored curves and count constraints; removed automatic IDs become tombstones, and historical exclusions block relayout. Explicit method upgrade preserves the complete historical record set and its archive until a reviewed whole regeneration releases it. | Core relayout checks; existing expanded browser upgrade checks preserve stable IDs and poses. See the transition qualification below. |
| **L-19** | A source-envelope draft captures its initial source and project revision. A newer committed source blocks the draft's Apply; discarding it displays the current committed values. | Browser stages four fields, commits a competing source update, checks refusal, discards and verifies the current saved/displayed source. |
| **L-20** | A successful independently verified Auto-wire result persists its NONCUT reference in that same action. Failed calculations cannot overwrite it. Reopening retains the saved polylines without recreating runtime calculation authority. | Browser verified-result persistence, exact source-style SVG download and reopen checks; existing routing verification tests. |

The new browser regression also exposed the shared NumberField Escape action closing the surrounding native dialog. The root-owned shared control now prevents that native default, and the lighting test continues in the same modal after discarding its invalid field.

## Meaningful validation

Commands used for the lighting checks:

```sh
node --test tests/lighting/*.test.mjs
VALOFAB_BROWSER_PATH=/tmp/chromium node tests/lighting/browser-lighting.mjs
VALOFAB_BROWSER_PATH=/tmp/chromium node tests/lighting/browser-features.mjs
VALOFAB_BROWSER_PATH=/tmp/chromium node tests/lighting/browser-mapped.mjs
VALOFAB_BROWSER_PATH=/tmp/chromium node tests/lighting/browser-references.mjs
VALOFAB_BROWSER_PATH=/tmp/chromium node tests/lighting/browser-critical.mjs
```

Browser executable selection is a validation-environment detail; the source uses the existing harness and does not embed that path in the app.

The reports are:

- `validation/critical-lighting-unit.log`: 70 passing current lighting tests.
- `validation/critical-lighting-red.log`: eight expected failures on the unchanged release baseline, using the same valid regression fixtures.
- `tests/results/lighting-browser-results.json`: 9 checks.
- `tests/results/lighting-features-browser-results.json`: 21 checks.
- `tests/results/lighting-mapped-browser-results.json`: 6 checks.
- `tests/results/lighting-reference-browser-results.json`: 8 checks.
- `tests/results/critical-lighting-browser-results.json`: 11 checks.
- `tests/results/critical-stock-reference.svg` and `critical-stock-reference.html`: the actual downloaded annotated stock packets.

The unchanged source-derived centre/Classic/fixed-chain comparisons and mapped/practical comparisons remain in the 70-test suite. They do not prove every possible imported job, geometry family, manufacturing combination, physical rating or browser failure scenario. The new tests specifically exercise the controller failures that those engine comparisons did not cover.

## How the fixes fit the cap

`runExact` shares current-geometry preparation and ownership checks across the lighting actions. The stock and wire reference renderers share tag, attribute, text and path construction rather than repeating long concatenation sequences. The reference SVG path retains its original full numeric precision, while stock output retains its original five-decimal formatting. An independent retained-renderer oracle proves identical output bytes for the tested documents, including both strand colors and a source approach. Shared Disclosure, Findings and field rendering remove repeated UI markup. The existing nested `commitField` transaction helper now also handles the lighting field assignments; a small `useGuardedMemo` hook shares five existing memoized read/error boundaries while retaining their dependency lists and distinct fallback values. All 70 lighting unit tests and all 55 lighting browser checks were repeated after that final consolidation. No engine work limits, audit branches, qualification notes or output annotation families were removed to obtain these savings.

## Qualifications and residual differences

The explicit Classic-to-adaptive transition deliberately remains conservative: it preserves active historical records and stores the archive, and a subsequent explicit whole Regenerate releases them. The original `beginMetricRelayout` immediately archived, cleared and tombstoned the old active arrangement. The fixed transition avoids silently losing active authoring while retaining the explicit release workflow; it is not claimed to be an identical controller transition.

The mapped delayed-Apply regression directly covers the ordinary mapped review/revalidation path. The existing physical-feature browser tests separately cover immutable Apply-to-Backing operands and idempotent re-Apply. This is not an exhaustive re-execution of every original manufacturing-enabled mapped staging variant.

This critical-fix pass does not close every lower-severity item in the compromise audit. Examples outside this assigned pass include supplier-recipe revision/named-point UI, atomic primary pitch-plus-generation drafting, guide feedback during drag, centre repair navigation, standalone reference availability under failed manufacturing preparation, and the remaining inspection/view/installation-tool differences. A newer user-visible state cannot be inferred merely from these lighting tests; the root release validation reports the final combined app status.
