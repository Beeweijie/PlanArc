# Design decisions and open questions

Started 10 December 2026. This log records requirements and choices. See the [acceptance record](acceptance.md) for test coverage and implementation gaps. When replacing a decision, record the date, rationale and superseded behaviour in its entry. Update proposal status after product owner confirmation.

## Confirmed constraints

| Topic | Decision | Adviser experience |
| --- | --- | --- |
| User and setting | One adviser works with individual clients in an English desktop browser. Audio can be imported after a meeting. | The adviser can find records, take notes, enter data, model outcomes and record choices independently. |
| Desktop scope, 14 Dec 2026 | Development and acceptance cover desktop browsers only. | Prioritise side-by-side reading, drag and drop and keyboard controls. |
| Advice cases, 14 Dec 2026 | A client can have several cases. Each Plan and Meeting belongs to at most one. Recordings and transcripts follow the meeting. Actuals may be shared. Decisions follow the chosen Plan. | Older material starts in Unassigned. Removing a link preserves originals, history and decisions. |
| Individual profile, 14 Dec 2026, option C phase 1 | Each individual has a client ID. Creation and editing use the same flat form with basic information, personal circumstances, contact preferences, addresses, employment and client management visible. | Start a record and complete it later. Relationship status and dependants describe the individual. Partner links and household assets are deferred. Client status and adviser are descriptive fields without access controls. |
| Names, 14 Dec 2026 | Separate First name and Last name. Only First name is required on creation. Allow a blank surname for a single name. Store Preferred name independently. | Migration keeps the old display name. It generally takes the last space-separated token as surname and handles some compound surnames, comma-separated surname-first forms and common Chinese names. Correct exceptions in Edit details. |
| Birth and retirement, 14 Dec 2026 | Use the profile birth date for age today. New Actuals and Plans use that date, falling back to the source file. Prefer meeting retirement age, then source retirement date or age, then personal expected age. | Profile edits affect future files. Existing files use their saved birth and balance dates. After checking, import an older client's birth date manually from the latest Actual containing one. |
| Ownership | A client may have multiple dated Actuals and Plans with matching categories. Copies have independent values. | Reopen older versions to explain decisions after editing Plans or adding later Actuals. |
| Bank inheritance, 15 Dec 2026, option C | Start with Transaction account and Savings account. Edit Actual directly. Plans inherit by account ID from a specific immediate source version. Inherited accounts are read-only until Override, with a reason. New independent accounts are editable. | Plan and Compare share an editor. Restore affects only the current account in this Plan and can be cancelled before saving. Disable whole-account restore for unverifiable sources or Plan-specific opening credits. Enter future transfers in Cash movements. |
| Editing and comparison | Select, swap and copy either side quickly. Explicitly enter edit mode for existing files and confirm each save separately. | Preview changes during meetings and keep the version selected by the client. |
| File navigation | Group by asset category. Show fields directly with common types first and required parameters available. Historical net worth belongs in the library. | Find account rates, cash flow and tax information without scanning unrelated fields. |
| Projections | Use Actuals for history. Show a baseline or selected Plan for the future. Select available charts by default. For applicable assets, baseline growth defaults to 0% without writing back missing rates. | Distinguish dated valuations, baseline assumptions and Plan projections. Missing deposit interest still follows its own rules. |
| Retirement | Explain Super, available income and shortfalls separately. Align ages, years and purchasing power. | Answer when spending first exceeds resources and where each year's money comes from. |

## Implementation updates and open questions

| Requirement | Status and next decision |
| --- | --- |
| Post-meeting transcription, speakers, summary and MCP drafting | By 14 Dec 2026, local English transcription, speaker grouping, optional Codex CLI analysis preview, evidence review and MCP drafts were available. Confirming analysis, updating Actual and creating a Plan remain separate actions. Codex was tested with fictional text. See the [walkthrough](meeting-ai-super.md). |
| Individual and combined goals | Both uses were requested. A Goals entry point, temporary See impact calculation, effective dates and propagation are open. Decide how changed goals affect existing Plans while retaining traceable versions. |
| Actual, Plan and Compare | Separate home pages and a shared record editor arrived on 11 Dec 2026. Plan and Compare share editors for base and time-limited spending. On 13 Dec 2026, five funds' retirement options, Cash allocations and a five-year illustration of two withdrawal methods were added. Product research and household net return assumptions are stored separately. |
| Separate account details, benefit checks and retirement results. Split Records and Trends in the library. | Proposal under discussion. The current Super account still links to retirement payment checks and the library shows trends after the list. |
| Multi-adviser firms | Future work needs separate decisions about identity, client assignment, access and storage granularity. The current delivery is local and single-adviser. |
