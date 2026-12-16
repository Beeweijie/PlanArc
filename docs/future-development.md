# Future development

Updated 14 December 2026. These ideas have no scheduled delivery dates. The current focus is an English desktop demonstration for one adviser serving individuals.

**Deferred** means discussed and set aside. **Candidate** means scope still needs evaluation. **Partial** identifies remaining work on an existing capability. R numbers refer to the [risk register](risk-management.md).

## Long meetings

When this work resumes, test recovery before increasing duration or expanding transcript navigation. Reuse the [one-hour test](acceptance.md) as a baseline.

| ID | Direction and status | Proposed approach | Acceptance example |
| --- | --- | --- | --- |
| F01 | Recovery and replacement protection, deferred | Save local chunks periodically and show the last save time. Allow resume, restore or discard on reopening. Preserve the old recording and its transcript link before replacement. | After a simulated browser crash, recover saved chunks, identify missing time and protect other meetings. Covers R01 and R05. |
| F02 | Meetings of 60–120 minutes, deferred | Evaluate chunked uploads, compression before import and a higher limit. The proposed 500 MB depends on storage and processing time. Warn about remaining capacity. | Record and import 60, 90 and 120 minutes at different bitrates. Verify the final sentence, size, transcription time and disk use. Covers R02 and R06. |
| F03 | Background transcription, deferred | After saving audio, create a job with queued, processing, complete and failed states. Let advisers change clients, check progress later and retry. | Refresh preserves the job. Failure retains audio. Retries avoid duplicate transcripts. Old results cannot replace a newer recording's transcript. Covers R03. |
| F04 | Long transcript reading and playback, deferred | Add topic chapters, group consecutive turns for display, keep the player visible and offer speed and skip controls. Preserve original turn IDs and timestamps. | From a summary, jump to minute 50, hear context, correct a role and return to the same place. Covers R04 and R06. |

## From meeting to Plan

| ID | Direction and status | Current support and next steps | Acceptance example |
| --- | --- | --- | --- |
| F05 | AI-assisted review and analysis, partial | Optional Codex analysis, outstanding checks and source jumps exist. Explore detection of transcription errors, incorrect names and repeated corrections while preserving the original. | A client says 10,000 then 6,000. Distinguish a correction from a request to compare both. Flag ambiguity. Covers R04, R07 and R10. |
| F06 | Multiple drafts and custom requests, partial | Select an Actual or Plan, create batches of rule-based suggestions, branch Plans and review one MCP draft. Codex can list several supported alternatives. Consider requested counts, extra fields and adviser prompts. Separate quotes from added assumptions. | Update Actual, create Plan 1 with annual spending of 4,000, then change only the withdrawal for Plan 2. Trace source, version and differences. Exclude strategies the meeting never raised. Covers R08. |
| F07 | Local and external model choice, candidate | Currently uses Codex CLI. Evaluate a common interface, offline inference, transcript chunks and cross-chunk checks. Explain the payload before external processing. | Both methods trace the same test transcript to evidence. Preserve drafts on timeout or disconnection. Require authorisation before forwarding elsewhere. Covers R09 and R10. |
| F08 | AI-assisted client reports, deferred | A printable decision summary exists. Generate editable reports from confirmed file versions, results and reasons. Exclude internal notes and audio. | Trace amounts and assumptions to saved versions. Require adviser review before export. Later Plan edits leave prior reports intact. Covers R08 and R09. |

## Other directions

- **F09. Partners and households, deferred.** Keep individual IDs. Explore partner links, ownership of joint assets and a household view. Count a shared account once in household totals.
- **F10. Individual and combined goals, candidate.** Preview one goal before adding it to a Plan. When an adopted goal changes, preview affected Plans and retain previous versions.
- **F11. Actual reviews and historical comparisons, partial.** The overview can compare the previous version or previous Actual and use categories with amounts at both dates. Explore arbitrary reference dates, new, closed or renamed accounts, missing information and item-level evidence. Covers R13.

## Maintenance

Record the use case, current support and acceptance example for each new idea. Update [design decisions](decisions.md) and the delivery plan when scope is agreed. Keep IDs after completion, link to the [acceptance record](acceptance.md) and reassess the associated risks.
