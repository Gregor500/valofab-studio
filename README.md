# Valofab Studio — Workshop deployment

This branch publishes the five-tab Workshop build to
[Valofab Studio](https://gregor500.github.io/valofab-studio/):
Source drawing → Profile → Chamfer → Vinyl colors → Frame.

[Valofab Classic](https://gregor500.github.io/valofab-classic/) remains the
unchanged comparison baseline. This deployment does not merge or modify Studio
`main`, and it does not change the Classic repository.

## Release contents

`classic-dist.zip` contains only the compiled Workshop application, native
kernels and licenses, recovery pages, and its build receipt. The archive name
is retained for compatibility with the existing release verifier.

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
