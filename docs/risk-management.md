# Risk register

Updated 14 December 2026. This register covers the PlanArc desktop application for one adviser and individual clients. It includes observed issues and risks awaiting reproduction. See [future development](future-development.md) for proposals and the [acceptance record](acceptance.md) for evidence.

**Recording loss is the highest priority.** A one-hour file transcribed successfully. Recovery of an unsaved recording after a browser crash remains unverified. Work on longer meetings is deferred and the risk stays open.

## Reading the register

- **High** indicates possible loss of original material, exposure of client information or a changed financial conclusion. **Medium** mainly concerns usability, efficiency or recoverable data quality. Ratings describe potential impact. They do not estimate probability.
- **Open** means effective protection is still missing. **Mitigated** means a safeguard or specific fix exists but other cases need monitoring. **Unverified** means there is insufficient evidence. **Closed** requires a retest date and result.
- Keep IDs stable. Record triggers, impact and safeguards, then update status after retesting. F numbers refer to [future development](future-development.md).

## Recording and transcription

| ID | Impact and status | Risk and evidence | Current action | Next check |
| --- | --- | --- | --- | --- |
| R01 | High, open | Browser recording chunks stay in memory. Stopping still requires a save. A crash, power loss or forced close can lose the entire meeting despite navigation warnings. | Save and replay promptly. For important meetings, consider importing a file already saved by a local recorder. | F01. After forced closure in a test, reopen and check ownership, recovered duration and final sentence. |
| R02 | Medium, open | Recordings stop near 50 MiB and larger imports are rejected. The 60-minute test was about 30.1 MB. An hour at 128 kbps takes about 57.6 MB. | Check size before import. Replay the end after an early-stop warning. | F02. Test recording and upload for 60, 90 and 120 minutes at various bitrates around the limit. |
| R03 | Medium, open | Transcription needs the meeting page open. The backend runs one job at a time for up to 30 minutes. The UI cannot resume progress after interruption. | Save audio first. Retry from the saved file or import text. | F03. Check state and ownership after refresh, client changes, service restarts and duplicate submissions. |
| R04 | High, mitigated | Initial words in silent intervals caused wrong speaker assignments in a three-person WAV and a browser WebM. Both examples were fixed. Two short segments remained unclassified in the hour-long sample. | A/B/C identify voice groups only. After assigning roles, verify amounts, negations and corrections. Unassigned turns are excluded from client fact extraction. | F04, F05. Use labelled samples with accents, noise and overlap to check speaker assignment and key figures. |
| R05 | High, mitigated | Replacing audio clears the linked transcript and summary after confirmation. Existing Plans remain. An unlinked manual transcript may no longer match. | Check meeting, audio and transcript before confirming. Create a separate Meeting for each session. | F01. Check cancellation, recovery of the old transcript and evidence links from historical Plans. |
| R06 | Medium, unverified | The one-hour sample saved and searched 873 segments. Limits are 4,000 segments and 250,000 characters. Long continuous recording and editing near these limits remain untested. | Filter by speaker, search quotations and click timestamps to replay. | F02, F04. Test loading, editing across segments, saving, reopening and preserving the original on overflow. |

## Adviser review and client records

| ID | Impact and status | Risk and evidence | Current action | Next check |
| --- | --- | --- | --- | --- |
| R07 | High, mitigated | “We have $32,000 in our savings account.” once transcribed correctly but yielded no balance. This phrasing is now covered. Approximation, conditions and duplicate account names still need judgement. | Verify account, amount and date against the transcript. Financial updates require confirmation before changing Actual. | F05. Test duplicate names, corrections, conflicting figures and adviser examples. Check that nothing writes automatically. |
| R08 | High, mitigated | Wrong source versions or summing alternatives changes projections. The system checks references, records source versions and marks adviser edits while preserving quotes. Client attribution alone cannot establish correct interpretation. | Verify source, annual amount, years and which options are alternatives before creation. | F06. Trace Actual → Plan 1 → Plan 2 and confirm that child edits leave the parent unchanged. |
| R09 | High, mitigated | Codex CLI analysis and drafting use an external service. Text can identify clients or disclose finances even without audio. Each confirmed request sends adviser and client text, roles and IDs. Drafting also sends the projection horizon. | Use local methods without authorisation. Test only with fictional material. | F07. Inspect outgoing fields. Verify zero requests on refusal or in local mode and no automatic fallback after failure. |
| R10 | Medium, unverified | CLI testing covered a short exchange. The hour-long test covered transcription and transcript operations only. Long drafts may time out, omit later content or encounter contradictions. | Keep the transcript and check evidence and questions. Choose local rules or create a Plan manually if CLI is unavailable. | F05, F07. Place contradictions and corrections at the beginning, middle and end. Check evidence, retries after timeout and duplicates. |
| R11 | Medium, mitigated | Legacy name splitting can misread compound surnames, name order or single names. Original display names remain and manual correction is available. | Verify First name, Last name and Preferred name in Edit details. | Expand migration samples and retest repeated migration, search and historical links. |
| R12 | High, mitigated | Editing, reordering or changing roles can redirect a turn ID to someone else. The server compares transcript and roles and removes linked analysis and scenarios on change. Old summaries and follow-ups can become stale. | Review summaries and follow-ups after edits. Regenerate analysis and check against original turns. | F05. Test repeated edits, handwritten content retention, regeneration and historical Plan references. |
| R13 | Medium, mitigated | Cross-date comparison uses only categories with amounts on both sides. Missing information can hide changes. Annualised surplus is the monthly average × 12. | Distinguish previous version from previous Actual. Verify dates and category coverage. See Financial records for period amounts. Meeting checks cover matched balances in the latest eligible transcript only. | F11. Add evidence for records added or removed across dates. |

## Evidence and implementation

- See [short and hour-long tests](acceptance.md) for coverage and the [meeting walkthrough](meeting-ai-super.md) for external drafting boundaries.
- The [recording panel](../frontend/src/features/meetings/RecordingDesk.jsx) and [upload endpoint](../backend/meetings/recordings.py) manage storage and limits. The [transcription service](../backend/meetings/speech.py) and [speech worker](../backend/meetings/speech_worker.py) handle jobs and grouping.
- [Fact extraction](../backend/meetings/review.py), [draft approval](../backend/meetings/ai_routes.py) and [version checks](../backend/meetings/drafts.py) handle client facts, authorisation and Plan sources respectively.
