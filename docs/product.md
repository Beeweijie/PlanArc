# Product requirements and page responsibilities

## Users and scope

PlanArc supports desktop browsers only. Design, interaction and acceptance focus on the adviser's desktop demonstration. Mobile adaptation and testing are outside scope.

One financial adviser should be able to deliver an individual planning consultation in English. Start from the decision raised in a meeting, record dated financial facts, compare alternatives with the client and save the chosen strategy and reasons for the next review.

The adviser operates PlanArc. The client explains goals, checks assumptions and chooses a strategy. The first release prioritises data entry, reading and explanation. Retirement spending, Super and retirement income are central. Property, cash, debt, income and expenses supply the underlying facts. Firm-wide collaboration and client access across advisers are future work.

The bottom-left **User manual** link opens an [illustrated manual](../frontend/guide.html). Its five-minute example follows one fictional travel decision from meeting notes to the saved reason. The same text and static screenshots are available in a single offline HTML file. Search, the table of contents and printing are independent of the client database.

## A client consultation

| Stage | Adviser action | Record retained |
| --- | --- | --- |
| Find the client | Search by surname, first, full or preferred name, combined with mobile, alternate phone or email. Open existing clients through favourites or groups. Enter new clients' names separately. | Recordings, files and decisions belong to this client. |
| Capture the meeting | Record in the browser or upload afterwards. Enter date, speaker labels and internal notes. | Transcribe English locally. Replay to check roles and quotes. Select an Actual or Plan, draft through MCP and confirm before creating an independent Plan. See the [meeting and Super walkthrough](meeting-ai-super.md). |
| Establish the facts | In Financial file, create a dated Actual from scratch or a copy. Update balances, income, rates and tax evidence by category. | After review, an independent Actual with a valid date can join the client's historical trend. |
| Create a Plan | Start from this Actual or another saved file. Adjust the budget, sources and projection assumptions. | The Plan has its own inputs, start date and version. Copy it to explore alternatives. |
| Discuss outcomes | In Compare files, select two files. Review annual budgets, Super balances and shortfalls. Adjust one side in its editor or retirement assumptions. | Preview a draft. Save or cancel edits on that side before switching files. |
| Record and revisit a decision | Save both files. Choose Record decision on a Plan or Keep current strategy on an Actual. Enter a reason. Reopen the choice from the case's Decisions page. | Preserve the selected strategy, version, calculations and reason for review. |

## Cases and Financial files

Open **Cases** in the sidebar for all cases belonging to the client. See [Jamie Parker](http://127.0.0.1:5173/#cases/retirement-outlook-demo) for a classified tree and [Alex Chen](http://127.0.0.1:5173/#cases/alex-chen) for sources across groups. Older client-level Financial files links open Cases. Direct file links remain valid.

- The left pane lists newest cases first. Filter by **All**, **In progress**, **Awaiting decision** or **Completed**. Each shows status, creation time, summary, meeting and file counts by type, and outstanding task count where applicable. Expand Meetings and Financial files to follow immediate sources from Actual → Plan → Variation. Search expands matching branches.
- The right **Unassigned** pane lists files, meetings and recordings by descending date. Sources appear as text without parent nodes. Status filters affect cases only. Search covers both panes, which scroll independently.
- Creating a case opens its Overview. Clicking a case title opens **Overview / Meetings / Financial files / Compare / Decisions**. **All cases** returns to the directory. Financial files offers tree and list views. Each file's menu offers version history, creating a Plan or copy from an Actual, or branching a Plan.
- Choose **Add to case** or drag an unassigned item onto a case. **Move to case** moves one item by default. **Include related plans** moves all descendants in the group and preserves version lineage. Recordings, notes and transcripts follow meetings. Actuals can be shared. **Remove from case** only unlinks.
- New material created within a case belongs to it. A Plan created at client level from a filed Actual or Plan inherits the source case. Choose a case explicitly for a shared Actual without case context. Historical files retain their classification. Plans from unassigned sources stay in Unassigned.
- **Client meetings** lists all client meetings, newest first, searchable by title or case. **Meetings** within a case lists just its meetings, even for a single result. Click a title to reopen the last tab or go directly to recording, transcript, analysis or plans.
- In a meeting's **Plans**, create a missing Actual first, then create a linked Plan. **Back to meeting** reopens Plans. Compare two meeting Plans directly. With more than two, select a pair first.
- **Compare client files** spans cases. **Compare** inside a case limits choices to its files. The browser tab remembers the last pair and side order separately for each client and case. Explicit meeting or file selections take precedence. Open **Balances over time** from the client directory or case Financial files.

## Actual Overview

Open [Jamie's Current retirement budget](http://127.0.0.1:5173/#file/retirement-outlook-demo/current-review). Click net worth, available cash, monthly surplus or deficit, or Super balance to expand and edit records. Available cash excludes reserves and term deposits.

- **Assets & liabilities** and **Income & expenses** support inline creation, click-to-edit and account expansion. Switch assets to the distribution chart. Annual multiplies monthly averages by 12. Expand Average monthly cash flow under Monthly. Recorded cash flow shows actual receipts, payments and interest over the last 1, 3 or 12 months.
- **Recent changes** appears only for differences. Compare fields with the previous version of this file or category totals with the most recent earlier Actual in the case. Across dates, include only categories valued on both sides. Compare unassigned files only with other unassigned files. Open Version history from the file menu for detail.
- **Information to review** flags missing amounts, missing rates on some interest-bearing accounts, Super balances over a year old at the file date and matching cash discrepancies from the latest eligible meeting. Use the newest transcript in scope with Client turns on or after the file date and Meeting's local matching rules. Open the record to check. Confirm empty categories in Financial records.
- **Create plan** starts an independent Plan from this Actual.

## Plan sources and versions

Save corrected facts in Actual. Create the first Plan from that Actual. **Create variation** inherits inputs, goals, meeting source and file date from any saved Plan. A normal save increments only that file's version. A branch begins at v1 and pins its immediate source and original Actual versions. Expand lineage in Cases or Financial files.

**Review changes** compares the source at creation, the current Plan and the latest source. Defaults accept new source changes while retaining local adjustments. **Update baseline** can select another Actual as the immediate source. Review saves a new version of this Plan alone. Descendants and recorded decisions stay unchanged. A missing legacy source version prompts a warning and defaults to existing values.

Enter the base budget and annual Super withdrawal in file-date purchasing power. Leave the withdrawal blank to fund expenses in source order. A specified amount schedules annual withdrawals subject to balance, access date and entered minimums. Excess remains in cash. Other accessible accounts cover outstanding spending. This setting affects annual retirement projections without posting bank transactions.

## First-release acceptance questions

The breakdown dates from 11 December 2026. See the [acceptance record](acceptance.md) for evidence. Suggested priorities remain open to discussion.

| Requirement | Adviser question | Coverage and next step |
| --- | --- | --- |
| Clients and meetings | Who met, what was discussed and what was decided? | Search, favourites, groups, meetings, uploaded audio, internal notes and historical choices exist. Navigate between Meetings and the client overview. |
| Actual | What does the client own, owe and retain each month at this date? What needs checking? | Independent dated records cover cash, deposits, property, investments, Super, debt, income and expenses. Explain gross-to-net differences with income and tax data. Review multi-Actual history in the library. |
| Goals and Plans | What is the goal, when does it start, how long does it last, what does it cost and what changes? | Create independent Plans from a meeting using an Actual or Plan. The overview shows budget and goal changes. Overlapping time-limited expenses add together. |
| Retirement | When does retirement start, what is the budget, which sources pay each year and when is the first gap? | Show budgets, balances, funding, gaps and purchasing power. Separate personal Super from government Age Pension and label verified payments versus assumptions. |
| Compare | What does each alternative gain or give up? | Switch, copy, swap, preview and save independently. Review one topic, then edit one input below and explain the difference. Cross-date purchasing power has known limits. |
| Decision and review | Why did the client choose this option? How did actual results differ? | Freeze both files, versions, projections, question and reason. Print an English client summary. Compare the original Plan with the latest Actual alongside the decision. Older decisions show the information available at selection. |

### Super within each file

Super is a Financial records category. Accounts include balance, fund name, investment option text and contributions or payments. The retirement model orders funding accounts and uses a common net return during retirement. See [account fields](../frontend/src/features/files/recordFields.js) and [retirement calculations](../backend/planning/retirement.py).

On 13 December 2026 the account view gained a comparison of five funds' retirement products, target allocations, risk, fees and time horizons. Set a Cash percentage, compare cash-first and proportional withdrawals over five years and save a choice with reasons. Research adds no asset and leaves household net returns unchanged. See [coverage and sources](meeting-ai-super.md).

### Suggested delivery order

1. **Validate a full consultation.** Starting with an English meeting and notes, create an Actual and two Plans, compare them, save the client's decision and reopen it. Identify duplicate entry and results requiring navigation elsewhere to explain.
2. **Connect goals to Plans.** For an extra A$10,000 of annual travel for five years from retirement year 1, identify the active years, year 6 budget, sources and shortfall. Explain the driving assumption in both Plan and Compare. Keep the full-retirement travel example as a separate test.
3. **Improve calculations that affect decisions.** Prioritise cross-date purchasing power, Super allocations and debits. Add product terms for specific use cases and retain sources and dates.
4. **Evaluate post-meeting AI.** Local integration arrived on 13 December 2026. Review the attributed transcript, summary, outstanding facts and proposed goals before drafting a Plan. Validate the manual route first and use the same case to measure saved steps. Defer firm permissions and assignments to multi-adviser deployment.

## Page responsibilities

Actual and Plan have separate landing pages and share account editors. Design references include RightCapital's [Net Worth Blueprint](https://help.rightcapital.com/knowledge-base/client-portal/profile/blueprint/net-worth-blueprint) for data entry, [Retirement Analysis](https://help.rightcapital.com/module-overview/client-portal/retirement/analysis-module) for changes and [Cash Flows](https://help.rightcapital.com/module-overview/client-portal/retirement/cash-flows) for yearly review. PlanArc uses Australian categories, deterministic retirement projections and file-date purchasing power.

| Page | Purpose |
| --- | --- |
| Clients / Client overview | Search and edit profiles, favourites and groups. Contact a client, resume a meeting, schedule a review and see the latest Actual, follow-ups, up to three unfinished cases and four recent meetings or files. View all cases opens the directory. |
| Case overview | Suggest a next step from meetings, files, comparisons and decisions. Edit status, summary and internal notes. Last meeting reopens the latest meeting. Current position defaults to the newest case Actual and allows switching. Plan comparison highlights differing saved inputs. Open a Plan by name or use Compare plans. |
| Decisions | After confirmation in Compare, enter Recommendations, manage Follow-ups and view Decision history. Meeting and manual tasks show incomplete items first. History retains chosen versions and reasons. Quotes stay in meetings. After a recorded decision and completion of all tasks, the adviser can confirm Mark case complete. |
| Advice case | Organise multiple meetings, recordings, snapshots, Plans and decisions around one objective. Create records or use Add existing. |
| Meetings | Capture the original question, open checks and confirmed retirement spending goals alongside notes and audio. Assign roles, check quotes and balances, edit summaries and notes, then confirm independent Plans from an Actual or existing Plan. |
| Financial files | Find, create and copy dated Actuals and Plans. Select a metric in Balances over time and compare all balances on the right. Set past and future ranges independently. |
| Financial records | Use shared category pages with Quick entry above All fields. Lists show subtotals and missing data. All cash accounts shows reserves and available balances by account. |
| Actual overview | Add assets, debts, income or expenses quickly. Inspect the position, allocation, monthly averages and actual period flows. Click categories for details. |
| Plan overview | Check source, budget differences, funding order, retirement outcomes, opening position and allocation. Edit base spending, goal amounts, start year and duration, then preview and save. |
| Forecast | Inspect projected flows and interest for 1, 3 or 12 months. Check closing balances and transactions by period end. |
| Compare files | Choose, copy, swap, preview and save each side. Expand retirement goal editing and read both budgets, sources, withdrawals and gaps for one selected year. |

## Which chart answers the client's question?

| Question | How to read the display |
| --- | --- |
| Where are my assets concentrated and what is left each month? | Actual's doughnut uses recorded assets with complete amounts. Debt is separate. Negative balances stay out of percentages. The cash waterfall subtracts spending from income and places deficits below zero. Expand Asset allocation in either overview for categories in descending value order. |
| What did we record last time and what comes next? | With one record and no usable trend, Financial files shows a snapshot of assets, liabilities and net worth. Multiple observations support dated bars. Projections use distinct line styles and a marked forecast range. Missing months break the line. |
| How long will travel spending last? | Budget in Plan and Compare groups consecutive years when each Plan's budget stays constant. Each row gives the annual amount. Click to select the first year. Many stages switch to yearly display. |
| What funds the first five years of travel? | Funding uses one vertical scale for both sides. Each annual bar shows spending sources by colour and unfunded amounts by hatching. Click a year for sources, account withdrawals and balances on both sides. |
| Does restoring the budget also restore the money? | Keep year 6 selected and switch to Super balance for closing balances and differences. Separate controls locate the first zero closing balance and first spending shortfall. |
| How do the files differ? | Balance sheet and Monthly cash flow show amounts side by side with bars extending from a central zero. Equal amounts stay visible. Pending values have no calculated difference. |

Annual funding draws on [RightCapital Retirement Details](https://help.rightcapital.com/knowledge-base/client-portal/retirement/analysis/retirement-details-tab-retirement-analysis). Time navigation and display selection draw on [Voyant AdviserGo AU](https://support.planwithvoyant.com/hc/en-us/articles/44900656753819-AdviserGo-Advanced-Features-AU). PlanArc calculates the figures using the [financial specification](financial-spec.md).

## Three figures the adviser should explain

In Jamie's example, **annual budget** uses file-date purchasing power. **Super depletion age** is when the selected Super sources run out. **First spending shortfall age** is when income and accessible funds together first fail to meet the budget. Investments and expected benefits may separate those ages by several years. See [retirement acceptance checks](acceptance.md) for year-end readings, assumptions and examples.

[Design decisions](decisions.md) tracks individual goals, combined goals and the Plan overview split. Navigation and controls use the English UI labels.
