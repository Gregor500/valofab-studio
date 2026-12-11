# Valofab Studio — Workshop deployment

This branch publishes the seven-tab Workshop build to
[Valofab Studio](https://gregor500.github.io/valofab-studio/):
Source drawing → Profile → Chamfer → Vinyl colors → Frame → LED centres → Sheets.

New profile fit gaps start at 0 mm. Existing jobs retain their settings.
Select a part in Profile to highlight its drawing edges and codes.
Missing mounting holes and reduced clearances are counted separately.
Download DXFs runs drawing checks directly. Shop review and the preparation
panel have been removed from the workspace.

Native DXF output retains supported source SPLINE, POLYLINE and LWPOLYLINE
definitions on unchanged outlines. Closed polylines keep circular bulges.
Derived spline offsets have their own verified control points. Unsupported
changes in entity type block the drawing export.

Backing and LED drawings share saved LED crosses on `LED_CENTRES_NONCUT`.
The backing preview flags centres on mounting holes. Exclude the reference
layer from CAM. Changes after a download trigger a fresh drawing check.

Backing and Rear supports share Ø3 mm mounting references. Frame exposes
hole spacing and edge clearance. The paired circles in the drawing DXFs
are on `DRAWING_MOUNTING_HOLES_NONCUT`. Review clearance warnings before fabrication.
The [check link](https://gregor500.github.io/valofab-studio/check/) opens this build.

[Valofab Classic](https://gregor500.github.io/valofab-classic/) remains the
unchanged comparison baseline. This deployment does not merge or modify Studio
`main`, and it does not change the Classic repository.

## Release contents

The compiled Workshop ZIP is stored in two volumes, `classic-dist.zip.001`
and `classic-dist.zip.002`. The release verifier joins them in order and
checks the SHA-256 of the entire ZIP before extraction. It contains the
application, native kernels and licences, recovery pages and build receipt.

`release.json` records its SHA-256 and exact private source-snapshot identity.
`scripts/verify-release.py` verifies the archive, every extracted file and the
served application before a deployment is considered complete. Full Workshop
source, customer drawings, and private validation files are excluded from this
public release.

The compact Studio source inherited from `main` remains in this branch as
history. It is not the source of the compiled Workshop artifact and is not
built by this branch's deployment workflow.

## Saved work

Workshop uses a separate pair of browser databases and preset key under this
Pages path. Existing Classic and compact Studio stores remain intact.

- [Recover Workshop jobs](https://gregor500.github.io/valofab-studio/recovery.html)
- [Recover earlier Studio jobs and presets](https://gregor500.github.io/valofab-studio/studio-recovery.html)

Recovery reads retained data in the same browser profile. Portable jobs can be
downloaded from earlier Studio and explicitly opened in Workshop; no silent
migration or overwrite is performed.

## Controlled deployment

The workflow at `.github/workflows/pages.yml` is manual-only and restricted to
`pages-workshop-2026-12-10`. It checks out the exact dispatched commit, verifies
and extracts the compiled archive, publishes through the existing `github-pages`
environment, and verifies the live application and native kernels.

The environment must explicitly allow this exact branch in addition to its
existing `main` rule. Other deployment protections remain in force.

Studio `main` retains its existing automatic Pages workflow. A later push to
`main` can publish the compact Studio build again; this branch is the release
route for the Workshop build.
