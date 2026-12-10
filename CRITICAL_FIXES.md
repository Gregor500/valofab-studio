# Valofab Studio 0.1.2 — critical repairs and remaining compromises

## 0.1.2 preview correction

Closed profile reference contours were being serialized as open SVG paths. This omitted the rectangle's right edge and the star cutout's upper-left closing flank in the Glass preview. Closed loop guides now use the existing closed-contour renderer; genuine open support/wiring guides retain their open paths. The offset coordinates, machining geometry and export algorithms are unchanged. Browser regressions compare actual SVG path lengths with the full perimeter for all three P6 profiles and separately check that an open support guide is not closed. This additional reported defect was outside the original 113-item audit.

## Critical-regression release

This release repairs the principal reproduced data-loss, compatibility, geometry-admission, study-output and lighting-controller failures in Studio 0.1.0. The earlier claim that no critical core feature had been removed was too strong. These fixes improve that position; they do not prove complete equivalence with Classic. Final combined validation and deployment results belong in `VALIDATION.md`.

`COMPROMISE_STATUS.csv` contains the complete item-by-item disposition of **113 findings** from the supplied audit. IDs below are qualified by area where the audit reused them. A partial fix remains partial, and an unrun acceptance case is a verification gap rather than an invented passing feature.

## Repaired behavior

### Saved work, presets and measured process

New/Open first persist the outgoing and incoming jobs, then publish the new owner. Version creation, deletion and restore use the same durable boundary; failed writes preserve the active state and history. Named/recovery limits are explicit at **20/5**, without silent eviction. Undo excludes large retained-original/version payloads and preserves the latest engineering entry. Startup hydration is guarded against early edits, and an injected synchronous IndexedDB failure produces a recoverable error. A durable publication no longer triggers an immediate duplicate save that rotates away the outgoing record.

Portable admission now checks original bytes, hashes, import fields/units/transforms, diagnostics, border ownership, source associations and saved snapshots. Non-retained imports no longer reference nonexistent assets. Repeated imports receive distinct border namespaces. Canonicalization-v1 provenance matches Classic, drawing-only jobs keep legacy source associations, and main/recovery asset bounds agree. These address Project A1–A8 and A11; A10 is partial because main-app **Reload saved copy** is restored while previous-record recovery still uses download/open.

Preset shapes and versions 1–6 migrations are validated before use. Edited builtins cannot silently become the default; New applies defaults to both modes. Profile changes retain measured-process evidence, and selecting unchanged settings is a no-op. Process records use the full recipe-specific validator, staged Save/Discard, owned text drafts and one committed Undo. Custom rail matching checks all reusable settings; Settings update/delete retains its explicit selected target. These repair B1–B3 and B5–B9, with B4 partial.

### Embedded section and editing

The profile picker and driving visual section remain core controls. Halo authoring/off, held-dimension switches, custom/no snap, exact focused keyboard handles, zoom and Fit selected are restored. Revision-owned section drafts and gestures reject stale A→B→A changes. Backing Cancel protects unfinished inputs; complete trailing-decimal values such as `1.` are accepted. Source role/vertex edits preserve color fills, with affected stale fills still subject to validation. Shared Escape discards its draft without closing the surrounding dialog. These address C1–C5, C9, D6, D10 and E1; source vertex commits also gain a stale-owner guard.

### Geometry and delivered references

Unitless DXF imports reach the units chooser. Raw orphan VERTEX/SEQEND records and unsupported entity coverage are refused. Positive stock/tool/manual-depth and negative-rebate admission are restored, including the legitimate linked-zero glass-cutter exception. All eleven profile-specific nominal NONCUT study inventories, labels and stock/Z notes are restored in the supported domain; collapsed required regions are rejected. Machining/material notes return to outputs. Glass fabrication references mirror outlines, bores and shoulders around X=0 and show stock/remaining skin without changing cutting geometry. These address G01–G05 and G16–G17.

Input admission is bounded before sampling/cloning, raw group counts are bounded before splitting, and private producer seals bind native results to request/content/owner state. Forged public flags, altered geometry, late replies and failed cleanup are rejected. G09/G10 remain partial because the complete original allocation and capability architecture is not reproduced.

**G08 is partly addressed:** exact preparation now enforces a 240-second owner ceiling and ordered service phases of at most 90 seconds, with a shared 131,072 ms allowance for DXF inspection and parsing. Failed/cancelled retries retain their started leases; expiry requires explicit reset. Host and worker check absolute clocks, phase order and ownership through teardown/publication. The 43 critical/protocol checks include adversarial clock, retry and real-worker cases. Classic's complete source-proof/cache-generation graph is still different: unchanged successful repeats retain their owner ceiling and may require reset after it expires. See `validation/critical-geometry-fixes.md` for the precise boundary.

### Lighting

Classic Apply persists finished members and assessed entry anchors with lineage. Deleting a locked/manual strand member is refused. Classic manual edits restore full-body clearance/collision checks; historical models require explicit upgrade. Stock SVG/tiled print retain strands, entries and source envelopes, including a current unapplied Classic proposal. Mapped Apply recalculates fresh proof and requires exactly the reviewed poses and inputs. Worker startup, replies, decoding and teardown enforce absolute deadlines and ownership. Auto pitch reset restores the original values; fresh physical jobs use the adaptive default. Stale source-envelope drafts are refused, and verified Auto-wire references save automatically. These address L-01–L-08, L-19 and L-20.

L-09 remains partial: protected Classic relayout is restored, but adaptive upgrade conservatively retains active historical records plus their archive until explicit whole Regenerate. Classic immediately archived/cleared/tombstoned them. L-25 is partial because proposal printing is restored while smaller control-limit differences remain.

## Remaining differences and assurance gaps

| Area | Still open or partial |
| --- | --- |
| Saved work and drafts | Separate Studio database without automatic Classic job migration; reduced copy/provenance/version presentation; no one-click previous-record restore; local draft ownership instead of the complete external registry; broad revision invalidation and harder navigation blocking. |
| Editing and presentation | Simpler drawing annotations/origin tracing, invalid-drag feedback, modal/animation behavior and source-role feedback; different cross-family preservation; missing continuous manufacturing sliders and sample/reset command; support length/parallel distance and some keyboard controls; larger staged backing transactions. |
| Native/geometry assurance | Original aggregate parent/child allocation reservations and capability/session contracts remain partial; no separate bounded approximate-preview execution; coarser caches; reduced repair-target navigation; sampled display measures; narrower retained rectangular-drainage domain and repeated drainage confirmation after migration. |
| Shop/delivery detail | Live ordinary corner depiction, installation-print detail, physical-part identity preservation, quantity/BOM aggregation, case-collision ZIP admission and document-only archive routing remain audit differences. |
| Lighting interaction | Supplier revision/named-point controls, atomic primary pitch-plus-generation drafting, drag guides/repair navigation, direct manipulation and evidence views, on-canvas installation editing, positioning actions, richer wire/electrical/density readouts and narrower invalidation remain reduced. Standalone POINT reference availability still depends on manufacturing preparation. |
| Broader target | Two-surface/edge-datum measurement, movable annotations, incremental symbolic assembly, local replacement preview and linked region detail remain target gaps. The English/Estonian landing site is still missing. Import review/presentation differences H1–H3 remain. |
| Qualification | Full 137-workflow equivalence, all sixteen performance gates, Firefox/Safari/physical touch and independent engineering signoff remain uncompleted. TypeScript contracts and the full original quality suite are not restored. |

## How the repairs fit the allowance

Savings come from shared guarded transactions, Undo/Redo travel, source validation/digest traversal, ZIP header construction, print XML rendering and repeated UI fields/disclosures. Independent byte and behavior comparisons protect those consolidations. The same production-only counter and existing 300-column format remain; the repository and a conventionally reformatted version are not claimed to fit 30k. Exact final count and remaining allowance are in `LINE_COUNT.json` and `VALIDATION.md`.

The retained native kernels keep the offline HTML around 57.6 MiB. The optional timed-pilot wrapper is intentionally absent from public Pages. Joint profiles including P00 remain production inspection-only, and the original's unqualified nesting/CNC/developed-strip/Folded-Box/curved-support routes remain inherited limits. Neither the line cap nor these repairs establishes that all remaining differences are unavoidable.
