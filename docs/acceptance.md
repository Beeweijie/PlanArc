# Acceptance record

On **15 December 2026**, 131 Python tests, 46 frontend tests, frontend lint and the production build passed. Each entry records the evidence and scope at the time. The [16 December workflow review](adviser-workflow-review-2026-12-16.md) reports a later test run and additional findings.

## Bank accounts, 15 December 2026

- In an isolated demo database at 1440 × 900 and 1280 × 720, Actual quick entry included bank, holder, balance, available balance, reserve and rate. A blank reserve left available cash pending. Entering 0 enabled calculation. The savings filter survived refresh.
- Inherited Plan accounts started locked. Balance, rate and reserve overrides required a reason. Reopening showed the difference and reason. Cancelling restore wrote nothing. Confirmation restored original evidence and fields without changing other branches. Even after source edits, accounts inherited from Actual v1 and Plan v2 restored from v1 and v2 respectively.
- Changing the right draft in Compare from 14,500 to 10,100 produced an opening net worth difference of −4,400. Applying the draft still required confirmation to save. Legacy files without source versions and accounts with two-sided opening transfers both blocked individual resets.
- The desktop editor validates overrides and reasons. `details.product_reference` stores the bank name and the Plan's `details.assumption_source` records the rationale. The save API contract is unchanged.

## Cases, 15 December 2026

- Jamie Parker's local Retirement planning case had 2 meetings, 1 shared Actual and 3 Plans. Annual review shared that Actual. Home loan review had one meeting. Unassigned listed one meeting and one Plan. Alex Chen had one filed Actual and one meeting. Four Plans remained unassigned. Only a text label linked plan1 to Recorded financial position v2.
- The desktop client home showed the latest Actual summary, open cases, follow-ups and recent material. Cases showed summaries, status, creation time, counts by type and an expandable source tree on the left. Unassigned was a flat dated list on the right. Case overview kept notes, follow-ups, recommendations and decision records. Meetings, files and comparison used dedicated tabs.
- Isolated checks covered shared Actuals, moving, unlinking and reassigning records, variations, preserving ancestors in child-only searches, saving notes on tab change, creation and comparison within cases. Invalid moves made no partial writes. Plans created from the client home inherited the case. A shared Actual required a case choice. Moves could include multiple generations in the same case.

### Jamie's source tree

- [Open Cases](http://127.0.0.1:5173/#cases/retirement-outlook-demo). Each case is a root without empty nodes above Meetings or Financial files. Collapse Retirement planning and find the same Current retirement budget v1 in Annual review.
- The two sibling Plans share a base annual budget of 40,500 AUD with additional travel of 6,000 or 10,000 annually in retirement years 1–5. Expand Five years of retirement travel. Its child keeps the extra 10,000 and separately sets annual Super withdrawals to 30,000. Child and parent may link to different meetings.
- No decision was recorded on the client's behalf. These inputs belong to a local fictional example. Default seed data for empty databases stayed unchanged.

## Financial files, 14 December 2026

- Desktop checks with Alex Chen covered 1366 and 950 pixels and a 622-pixel split view. Recorded financial position v2 was the latest Actual, with net worth of 549,200 AUD. Of 4 Plans, plan1 showed the source and v2. The other 3 had no recorded source. Empty Plans followed populated Plans on the same day.
- Checks covered search, historical snapshots, versions, comparison defaults and Balances over time. An isolated database supported Actual → Plan A → Plan B variation, comparison, copying Actual and same-day creation without changing older files. Creating a Plan within a case and returning to the list also worked.
- [Frontend tests](../frontend/tests/variations.test.js) cover date order, same-day snapshots, blank Plans and variation sources.

## Actual Overview, 14 December 2026

- Jamie's first version had 9 records. In AUD, net worth was 890,500, available cash 32,500, monthly surplus 1,950 and Super 240,000. Assets totalled 1,040,500 and liabilities 150,000. Monthly income of 7,200 less spending of 5,250 gave annualised surplus of 23,400. Checks covered all four expandable metrics, editing, category creation, chart navigation, Create plan, version history, custom and blank files.
- An isolated meeting transcript disagreed with savings and triggered a review. Confirming 18,000 → 20,000 cleared the warning. Actual v2 net worth became 892,500. Recent changes displayed the amount and meeting source. The previous Plan was unchanged.
- In another isolated test, copy the 10 December Actual to 14 December and change savings from 18,000 to 19,000. Previous Actual showed total at-call cash rising from 32,500 to 33,500 with drill-down.
- No page overflow appeared at 622 pixels in desktop split view or 950, 1366 and 1440 pixels. [Frontend tests](../frontend/tests/actualReview.test.js) cover sources, record IDs, missing and zero values, Super dates, case scope and cross-date comparison.

## Meeting workspace, 14 December 2026

### Codex meeting analysis

In an independent database, Jamie's 12 sample turns could only be submitted to Codex CLI after authorisation. The preview found retirement at 65, savings of 20,000 AUD, travel alternatives of 10,000 or 6,000 annually for the first five years, and a task to supply a statement. Preview left client data unchanged.

The adviser changed the first alternative to 9,500 and saved. After refresh, turn 7 still showed the original 10,000. Plans flagged the edit. Only the confirmed new Plan used 9,500. Reverting a transcript edit before saving preserved analysis. Saving real changes invalidated old references and preserved created Plans. Desktop checks covered 950, 1366 and 1440 pixels. [API tests](../tests/test_meeting_analysis.py) cover outgoing data, roles, concurrent edits during generation and saved Plan lineage.

### One-hour meeting file

Chrome imported a 60-minute WebM of about 30.1 MB into an isolated database. Repeated synthetic English dialogue included unique markers at minute 30 and near the end. Local Whisper took about 176 seconds and produced 873 segments and 42,064 characters. All 60 minute intervals contained speech with ordered timestamps. Two short “Thank you.” segments lacked speakers. Other assignments were not individually verified.

Saving took about 0.51 seconds. After refresh the count and final sentence matched. Searching Tuesday returned one result. Its timestamp replayed the final sentence from 59 minutes 57 seconds. Evidence covers import, transcription and transcript operations. Continuous hour-long recording, crash recovery, real-world accuracy and Plan generation from long transcripts remain unverified. See [risks](risk-management.md) and [future development](future-development.md).

### Short recordings and drafts

In a temporary database, Chrome's virtual microphone supported switching inputs, level testing, remembering the device and releasing tracks. Windows synthetic English WAV files covered one, two and three speakers. A three-person sample of about 37 seconds produced 10 segments, correctly identifying age 65, extra spending of 6,000 AUD per year for five years and savings of 32,000. Assigned roles supported timestamp playback and combined speaker and text filters. Editing, undo, save, reload and TXT, SRT and VTT imports passed. Samples lacked noise and overlap, so real-world accuracy remains unknown.

A two-line fictional exchange tested Codex CLI drafting. Unauthorised requests were blocked. After authorisation the draft identified age 65 and a five-year travel budget, citing Client turn 2. Creation required confirmation.

1. Test recording, pause, resume, stop, playback and save with a simulated Chrome microphone. A separate run using Jamie's three-person English sample produced 15 local Whisper segments with timestamp playback. A, B and C represented adviser, client and companion. Other recordings may segment and label differently.
2. Load sample text, assign roles in bulk, save and open Analysis. Confirming savings creates Actual v2 separately. Create independent Plans for both travel options and check amounts, evidence and source versions.
3. Jump to Transcript from the meeting list. Switch between two meetings and check History, tab restoration after refresh and protection of unsaved work. Desktop widths covered 950 and 1366 pixels.

## Plan variations and updates, 14 December 2026

1. Open Jamie's Current retirement budget in an isolated database. Select **Start plan from actual**. Name it Plan 1, set the annual budget to 4,000 and leave Super withdrawals blank to isolate the base budget.
2. Choose **Create variation** and name it Plan 2. Keep the budget and set only annual Super withdrawals to 5,000. In file-date prices, year 1 shows withdrawals of 5,000, spending of 4,000 and cash surplus of 1,000. **Compare files** defaults to Plan 1 and Plan 2.
3. Change Plan 1 spending to 4,200 and withdrawals to 6,000. Save as v2. Plan 2 still references Plan 1 v1. **Review changes** selects the budget by default and retains withdrawals of 5,000. Cancellation writes nothing. After confirmation Plan 2 v2 uses 4,200 and 5,000. Click the version in the header to check history. The source and other branches stay unchanged.
4. Switch tree and list views in Case and Financial files. In Meeting, select Plan 2 under **Create plan from meeting** and check inherited values and meeting link. Alternatively save the sample transcript, choose Plan 2 and Local rules + MCP, review the draft and confirm an independent Plan.
5. These checks used a temporary database in desktop Chrome, keeping test Plans out of the working database.

## Case Overview, 15 December 2026

- [Open Jamie's Retirement planning case](http://127.0.0.1:5173/#overview/retirement-outlook-demo?case=0f4943462d564026a16d76b8b1582c12). Last meeting leads to the case's 14 December meeting. Notes and follow-ups appear side by side with open tasks first.
- Differences only leaves travel budget and Super withdrawal rows. Check names, dates and versions. Titles open source Plans. Compare plans selects two files. The summary shows original inputs at their dates without projecting investment returns.
- In an isolated database, switching Actuals changed only Current position on this page. Open Actual opened the chosen file. Checks covered links to two Plans, saved reasons and snapshots, editing and completing follow-ups, and status and notes after refresh. Empty cases allowed meetings and Actuals and hid Plan comparison.
- [Summary tests](../frontend/tests/caseComparison.test.js) cover missing amounts, on-demand and zero withdrawals, identically named goals in different years, variations, loan amounts and investments.

The 14 December checks covered an earlier case detail screen and side-by-side assignment workflow.

## Client home, 14 December 2026

- [Open Jamie's home page](http://127.0.0.1:5173/#overview/retirement-outlook-demo). Last meeting and the travel budget follow-up lead to the original meeting. For a filed meeting, open its case from the right.
- Check phone and email links on a test client with contact information. View profile opens complete details. Change Next review and check Overdue for a past date. Refresh to verify groups and contact details remain unchanged.
- Open cases shows in-progress and awaiting-decision cases. Awaiting decision narrows the list. Show all restores all cases. A new client can still create a first case and meeting.
- Choose a case from New meeting, New actual, New plan and Add recording. Verify ownership after save. Without a choice, material remains Unassigned. Selecting a case restricts source files to that case.
- File the travel meeting, Current retirement budget and Five years of retirement travel together. Choose Compare plans, record a decision and use View saved selection. After removing the Plan, reopen the decision under Unassigned → Saved decisions.

## Individual profiles, 14 December 2026

- Isolated Chrome checks covered separate first and last names, a single name, custom title and gender, existing groups, a separate postal address and finding and editing by preferred name. Verify future birth date validation, postcodes with leading zeros and 0 dependants. Historical form checks recorded widths of 1366, 768, 390 and 320 pixels.
- Migration checks covered single names, compound surnames, Chinese names, sample client markers and manual splitting. Two starts preserved original display names and history.
- A client born 1985-05-27 was 41 on 2026-12-14 and 39 in an Actual dated 2025-05-26. A changed profile birth date carried into a new comparison draft. Old files retained their dates.
- [Profile tests](../tests/test_client_directory.py) cover round trips, stale edits, directory search, financial file defaults and meeting overrides. [Storage tests](../tests/test_storage_boundaries.py) cover upgrades. [Age tests](../frontend/tests/age.test.js) cover birthdays and leap days.

## Meeting audio, MCP and Super products, 13 December 2026

The [end-to-end walkthrough](meeting-ai-super.md) used desktop Chrome and an isolated database. Regression checks repeated three adviser workflows and 21 chart and window scenarios.

| Check | Result |
| --- | --- |
| [Fictional two-speaker audio](fictional-advice.wav) | Local English transcription produced four alternating A/B turns. After role assignment, save and refresh, drafting remained available. Accuracy on real client audio was not assessed. |
| [MCP and Plans](../tests/test_meeting_assistant.py) | A real stdio call changed 40,500 to 50,500, then 46,500 after setting the additional amount to 6,000. Only the confirmed new Plan used 6,000. The quote retained 10,000. Tests covered multiple goals, non-client speech, missing duration, stale versions, repeat confirmation and external consent. Cloud responses were simulated. |
| [Super products](../tests/test_super_products.py) | Five funds, 11 multi-asset options and Cash for each fund. At 240,000, 12% Cash and annual withdrawals of 20,000, AustralianSuper Indexed Diversified had illustrated first-year investment and transaction costs of 162.24. Checks covered five-year withdrawal order, insufficient balances and reopening a saved review. Household net returns and balances were unchanged. |

## Five years of travel and adviser editing, 11 December 2026

Open Jamie's [Travel in the first five years](http://127.0.0.1:5173/#meetings/retirement-outlook-demo/retirement-travel-review) in a fresh demo database and choose **Create plan from meeting**. In an existing database, start a Plan from Jamie's same-day Actual and enter the same goal in Plan overview. Retain the long-term travel file for regression.

Alternatively, [open the five-year comparison](http://127.0.0.1:5173/#compare/retirement-outlook-demo/current-review/five-year-travel). Startup adds the time-limited Plan and meeting to untouched original Jamie examples. For edited clients the adviser creates the Plan.

| Same Actual, retirement at 65 | Annual budget, years 1–5 | Year 6 | Super depletion age | First spending shortfall age |
| --- | ---: | ---: | ---: | ---: |
| Base | 40,500 | 40,500 | 81 | 86 |
| Extra 10,000 a year for travel | 50,500 | 40,500 | 79 | 83 |
| Extra 6,000 a year for travel | 46,500 | 40,500 | 80 | 84 |

These year-end readings use the case assumptions and purchasing power at 2026-12-10. [Calculation and independent copy tests](../tests/test_retirement_review.py) check that annual spending sources plus the gap equal the budget. They cover delayed starts, overlapping goals, first-year one-off costs and goals outside the horizon.

In an isolated browser run, the adviser used Actual quick entry, edited the meeting, copied Actual with goals, previewed and undid Plan changes, changed 10,000 to 6,000 in Compare, checked years 5 and 6, saved and reopened. The original Actual and meeting amounts stayed independent.

### Three practical checks

| Scenario | Actions and observations |
| --- | --- |
| First file | Enter 6,500 net monthly salary and 3,200 spending in a blank Actual. The surplus is 3,300. Add a property with unknown value. Net worth becomes Pending and the review panel reopens the property. |
| Edit during a meeting | Edit follow-ups and create a travel Plan from Actual. Change the Plan to 9,000 and undo. Type successive amounts in Compare and save 6,000. Budget is 46,500 in year 5 and 40,500 in year 6. Annual details separate account withdrawals from funding spent. |
| Review and client summary | Save the 6,000 Plan and reasons against the baseline. Change the live Plan to 8,000. The decision still shows 6,000, both versions and the question. Check print, A4 output, latest Actual reconciliation and cross-date budget conversion. Keeping the current strategy saves an independent Plan and the price assumption used for comparison. |

### Charts, 12 December 2026

1. Select Budget in the five-year comparison. The original extra 10,000 example shows two stages. Years 1–5 show 40,500 and 50,500. Years 6–27 show 40,500 on both sides. Click the second stage to select year 6.
2. Switch to Funding and check that year selection persists. In year 5 all extra 10,000 comes from Super. Click the first gap on the right. Inspect hatching, gap, paid spending and account withdrawals. Align matching sources across rows.
3. Switch to Super balance. At year 6 end, left is 231,303, right is 179,065 and the difference is −52,238 AUD in 2026-12-10 purchasing power. The balances reach zero in years 16 and 14 respectively.
4. In an independent database check actual assets, monthly deficits, a single date, history alone, history with forecast, two identical projections and cross-date prices. Desktop widths covered 1024, 1280 and 1366 pixels.

From the project root, run `node --test frontend/tests/charts.test.js` for the [seven chart tests](../frontend/tests/charts.test.js) covering duration, purchasing power, zeros, missing observations, value axes and time axes. Browser simulations use temporary clients to preserve saved Plans.

## Retirement comparison baseline

[Jamie's long-term travel example](http://127.0.0.1:5173/#compare/retirement-outlook-demo/current-review/travel-budget) compares a same-day Actual and copied Plan. Both start retirement at 65 and project 27 years, drawing from Super then ETF. Government benefits are scenario inputs starting in retirement year 3. Both annual targets use purchasing power at 2026-12-10. See [sample inputs](../backend/samples/retirement.py) and [regression tests](../tests/test_retirement_review.py).

| Measure | Current budget | Higher travel budget |
| --- | ---: | ---: |
| Annual spending target (AUD) | 40,500 | 52,000 |
| Year-end age at depletion of selected Super | 81 | 76 |
| Year-end age at first spending shortfall | 86 | 79 |
| First annual shortfall in rounded file-date AUD | 21,875 | 27,475 |

1. Open the comparison in a clean demo database and verify all four rows. On the right at 79, expect a budget of about 52,000 and funding of about 24,525 in file-date prices. Switch to Future dollars for a gap of about 48,483.
2. Use **Edit right retirement assumptions**, set annual spending to 40,500 and **Apply to draft**. Both sides now have their first gap at 86. Cancel right-side edits to restore age 79.
3. Swap sides and check results follow the files. Copy one side as an independent Plan, save only the copy and reopen the source to confirm its original value.

The [calculation](../backend/planning/retirement.py) reports balances and shortfalls at each retirement year-end. Real amounts use the file date. Excess compulsory withdrawals go to cash. Only amounts spent appear as that year's funding.

## Evidence by module

| Specification area | Checks | Evidence and limits |
| --- | --- | --- |
| Clients and meetings | Combined directory filters, favourites, groups and meeting and audio ownership. | [Directory](../tests/test_client_directory.py) and [meetings](../tests/test_meeting_log.py). See above for local transcription and AI drafts. |
| Common files and desktop comparison, sections 1 and 10 | Blank and copied files, legacy reads, same-file conflicts, independent previews and selection snapshots. | [File versions](../tests/test_file_versions.py) and [storage boundaries](../tests/test_storage_boundaries.py). Use the browser steps above for charts and two-sided edits. |
| Deposits, loans and property, sections 2–4 | Maturity principal and interest, repayment caps, offsets, sale settlement and cash records. | [Module workflow](../tests/test_module_workflow.py) and [cash flow](../tests/test_cash_summary.py). Product terms are covered only for the tested cases. |
| Investments and Super, sections 5–6 | Double counting between holdings and accounts, trading costs, fund transition, tax, fees and withdrawals. | [Investment accounts](../tests/test_investment_accounts.py) and [module workflow](../tests/test_module_workflow.py). |
| Cash flows and personal tax, sections 7 and 9 | Salary sacrifice, separation of personal and fund tax, employer contributions versus bank receipts and assessment override for the relevant Actual. | [Module workflow](../tests/test_module_workflow.py) and [tax calculation and years](../backend/planning/tax.py). |
| Retirement and purchasing power, section 8 | Separate Super depletion and spending gaps, annual sources plus gap equalling target, balance and minimum withdrawal cross-checks. | [Retirement tests](../tests/test_retirement_review.py) and [trends and inflation](../tests/test_timeline.py). |

## Known differences and limits

- **Different balance dates.** The specification calls for a common price basis. The [Super comparison lines](../frontend/src/features/compare/RetirementOutlook.jsx) still use each file's date. Jamie's files above share a date. Agree a common conversion basis and labels and test across dates.
- **Age Pension.** The [separate check](../backend/planning/pension_check.py) covers the single homeowner example and conditions labelled 2026-09-20 in code. Retirement flows use the file's income schedule. Jamie's benefits are assumptions. Recheck sources and expected results when policy scope or version changes.
- **Baseline projections.** Some Actual baseline assets use 0% for missing growth while retaining missing source values. Key gaps such as deposit rates can leave dependent measures pending. See [baseline logic](../backend/planning/timeline.py) and [tests](../tests/test_retirement_review.py).
