# PlanArc v0.1 · Cloud demo checklist

**16 December 2026 · Local desktop checks and hosted HTTPS login checks passed.**

The [PlanArc sign-in page](https://planarc-production.up.railway.app/login) runs on Railway. The sign-in update reused release ID `20261216104803` and the existing four fictional client files. In a desktop browser, the [README login](../README.md#planarc-demo-login) opened Workspace directly. Refreshing kept the session active. The five-minute guide opened from the sidebar and returned to Workspace. Signing out and using the browser’s Back button both showed the sign-in page.

Signed-out requests for the workspace and guide redirected to the sign-in page. Client data, a sample screenshot and example audio returned HTTP 401 without a browser authentication challenge. The HTTPS check verified 45 web files and the example recording against the package. The signed-out session could no longer read the directory.

See [Railway setup and local verification](railway.md) for the release workflow, access settings and data lifecycle.

The proposed audience is a small group of invited desktop users working with fictional records. Start with the [five-minute walkthrough](private-preview.md). Jamie’s travel case demonstrates a saved decision. The car case lets a reviewer make one.

For a private first look, share only the built `PlanArc-v0.1.0-guide.html` attachment. The illustrated manual includes a five-minute travel example and a one-off car purchase. All screenshots are embedded. The local ZIP contains Python source and requires a Python environment. A loopback URL works only on the machine running the preview.

## Before sharing a URL

- [x] **Check the local package contents.** The preview ZIP and offline guide exclude the local archive, historical documents and working database. Keep these materials out of every upload. Check the file list again when preparing a hosted build.
- [ ] **Verify the tagged release.** The [release workflow](../.github/workflows/railway-release.yml) builds the hosted app from the tagged source. Confirm that Railway runs the [hosted entry point](../preview/railway.py) and serves the guide and API on the same HTTPS domain. Keep the desktop ZIP local.
- [ ] **Check demo access.** Require sign-in for the guide, assets, API and example audio. Verify that a signed-out browser cannot read records or save changes. Keep private credentials out of the URL, repository and logs. Anyone using the public demo login can see and edit shared fictional data. Retain the preview restrictions on recording, uploads, transcription and external AI.
- [ ] **Verify the reset policy.** All visitors share one fictional database per GitHub release. Check that a restart preserves a saved edit and a new release starts with fresh examples. Keep the working database, personal recordings, models, secrets and `.local/` out of every upload.
- [ ] **Check the deployed build in a desktop browser.** Open the guide in a fresh session. Follow Meeting → Actual → Plan → Compare → Decisions. Check the figures below, save a fictional car decision, reload and reopen both versions and the reason. Confirm that links stay on the hosted domain. Test a restart and the promised reset behaviour.
- [x] **Record the local build.** The guide, ZIP, [frontend manifest](../frontend/package.json) and [lockfile](../frontend/package-lock.json) use version 0.1.0. Keep the clean source snapshot and the checksums below. Record the hosted build separately if it changes.
- [ ] **Plan for shutdown.** Check the hosting cost limit and practise disabling access or restoring the previous build.
- [x] **Verify the tester login before sharing.** A fresh HTTPS connection confirmed the published URL and credentials from the [project README](../README.md). All visitors can view and edit the shared fictional records. For an invitation-only demo, use a different password and send the link and login details privately.

## Decision workflow checks

The [local preview tests](../tests/test_private_preview.py) use a fresh temporary database. Repeat these checks on any hosted build.

| Action in Jamie’s car case | Local result | Acceptance check |
| --- | --- | --- |
| Set the case status to Completed before choosing a Plan, with a follow-up still open. | The API rejects early completion. A case with linked work requires a decision and closed follow-ups. Empty folders can still be closed. | Try the status menu, edit form and **Mark case complete**. |
| Select the $18,000 car over the $28,000 car and save a reason. | The selected version and reason persist. The case changes from Awaiting decision to In progress. | Confirm the outstanding follow-up remains open. |
| Compare the Actual with the $18,000 car Plan and choose **Keep current strategy**. | The saved question comes from the alternative Plan’s meeting. | Reopen the decision and verify the original question, versions and rationale. |

## Local evidence

Run the [development checks](development.md#verify-changes) against the final source and rebuild with `.\.venv\Scripts\python.exe -B -m preview.package`. On 16 December, 136 Python tests, 77 frontend tests, lint, the normal build, the demo build and the offline HTML build passed.

The checked ZIP contained 105 files and passed the archive integrity and file list checks. Its 19 manual screenshots matched the offline HTML byte for byte. Record fresh SHA-256 values after each rebuild.

| Local build | SHA-256 |
| --- | --- |
| `PlanArc-v0.1.0-preview.zip` | `4f7c16f8b39715a3667023c0007423b32bd33f9c41355f64f012ea2c8087b219` |
| `PlanArc-v0.1.0-guide.html` | `d133fc8fca3287fbf76ed1ab1a69765b333b25ba9c3d924e4f46720666705fb8` |

Desktop checks covered the bottom-left User manual link, transcript citations, the travel comparison and summary, the 0% preview guard, and saving a fictional car decision. With external resources blocked, the offline manual displayed every screenshot. Searching for “Years to fund” and pressing Enter opened the spending goal instructions. The following results use the saved 2.5% inflation rate.

| Fictional scenario | Annual spending in AUD at 10 December 2026 prices | First shortfall age |
| --- | --- | --- |
| Current budget | $40,500 | 86 |
| Extra travel of $6,000 or $10,000 a year | $46,500 or $50,500 in years 1–5, then $40,500 | 84 or 83 |
| One car costing $18,000 or $28,000 | $58,500 or $68,500 in year 2, then $40,500 | 85 or 84 |

These projection checks used the local Python environment. The complete decision workflow, restart with a saved edit and rollback still need verification on the hosted service.
