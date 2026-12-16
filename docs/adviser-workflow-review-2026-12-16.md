# PlanArc adviser workflow review

**Review date** — 16 December 2026  
**Scope** — One financial adviser serving individual Australian clients in a desktop browser

PlanArc can demonstrate a retirement planning consultation from the first meeting through to a saved client decision. An adviser can record the client's circumstances, build alternatives, compare projected outcomes and reopen the selected version with the client's reasons.

The largest gap appears when a client wants to **take a comparison away before deciding**. PlanArc can print a summary after a decision, but the adviser also needs a way to present options, explain a recommendation and flag outstanding questions while the decision remains open.

This review separates missing business content from problems in existing features. The proposed additions and delivery order are recommendations for discussion. No software changes were made during the review.

## 1. Current workflow coverage

**Largely covered** means the main steps are available for the desktop demonstration. **Partial** means some work still relies on manual notes or a separate process. **Missing** means the end-to-end process has no dedicated support.

| Stage | What the adviser can do today | Coverage |
| --- | --- | --- |
| 1. Workspace | Open the client directory or resume a client file. | Partial |
| 2. Client profile | Record personal details, contact preferences, employment, groups and the next review date. | Largely covered |
| 3. Advice cases | Create a case, organise meetings and files, set a status and keep internal notes. | Largely covered |
| 4. Meetings | Record or upload audio, review transcripts, assign speakers and check AI-assisted analysis against the original conversation. | Largely covered |
| 5. Client objectives | Capture the client's question, retirement objectives and spending goals. | Partial |
| 6. Actual | Record dated assets, liabilities, income, expenses, superannuation and tax inputs. Review historical balances. | Largely covered |
| 7. Information verification | Identify some missing values and compare recorded cash balances with statements made in a meeting. | Partial |
| 8. Plans and variations | Create a Plan from an Actual, branch an existing Plan, track source versions and forecast outcomes. | Largely covered |
| 9. Product research | Compare selected Super products, asset allocations, fees and withdrawal methods. | Partial |
| 10. Compare | Compare two files across 16 analysis sections, inspect differences and explore yearly charts. | Partial |
| 11. Recommendations | Write a free-text recommendation for a case. | Partial |
| 12. Client decisions | Record a chosen Plan or retain the current strategy, capture the reason and reopen saved snapshots. | Largely covered |
| 13. Client reports | Print a summary of a recorded decision. | Partial |
| 14. Implementation | Add and complete general follow-ups. A full implementation workflow is missing. | Missing |
| 15. Review | Schedule a review, reopen past decisions and compare forecasts with recorded balances for supported dates. | Partial |

## 2. Eight gaps in business content

### 2.1 Client goals

Goals currently sit within meetings and plans. An adviser needs to see the client's goals together, rank them by priority, distinguish essential goals from flexible ones and identify which goals each Plan meets.

For example, Jamie wants to retire, travel and replace a car. The adviser should be able to test each goal separately, combine compatible goals and compare the result with the baseline. The two car prices are alternatives. A combined Plan should include only one purchase.

### 2.2 Risk profile and advice constraints

Bring together the client's willingness to accept risk, financial capacity to absorb losses, investment horizon, liquidity needs and excluded strategies. Record what the adviser and client have agreed to cover and what falls outside the engagement.

These details help the adviser explain why a particular strategy fits the client's circumstances and why another option was set aside.

### 2.3 Fact finding and evidence

The adviser needs a checklist for bank and Super statements, loan contracts, payslips, tax documents and case-specific evidence such as vehicle quotes. Each item should identify its source, effective date, receipt and verification status, and the Actual or record it supports.

The checklist should distinguish missing evidence from a confirmed zero balance. In an isolated test, the backend accepted and retained a decision comparing an empty Actual with an empty Plan. The workflow needs to make the limits of incomplete information clear before the adviser records a decision.

### 2.4 Comparison report before a decision

Jamie asked to review the figures before choosing a car. The adviser needs a client-facing comparison that can be prepared while the case is still awaiting a decision.

The report should include the client's question, the options considered, relevant file dates and versions, changed inputs, costs, key years, projected outcomes, assumptions and outstanding checks. It should distinguish the adviser's recommendation from any choice the client later makes. Internal notes and transcripts should remain in the adviser workspace.

### 2.5 Structured adviser recommendations

The current Recommendations field holds free text. A complete recommendation should identify the preferred Plan and version, the reasons for recommending it, the alternatives considered, expected benefits, costs, risks, limitations and assumptions.

The case history should preserve what the adviser recommended at the time and whether the client followed that recommendation. A later edit to the case notes should leave that history intact.

### 2.6 Implementation and task tracking

One meeting can produce several commitments. In the current workflow, one checkbox may mark all follow-up text from a meeting as complete. Each action needs its own owner, due date, status and completion evidence.

The following fictional example shows how the actions could be tracked separately.

| Action | Owner | Due date | Status | Evidence of completion |
| --- | --- | --- | --- | --- |
| Provide bank statements | Client | 18 Dec 2026 | Awaiting documents | Attached statements |
| Verify the full vehicle price | Adviser | 20 Dec 2026 | In progress | Itemised dealer quote |
| Provide the comparison report | Adviser | 22 Dec 2026 | Planned | Delivered report version |

The same structure could track agreed implementation steps after the client makes a decision.

### 2.7 Ongoing review

At the next meeting, the adviser should be able to answer six questions from the case history.

1. What did the client decide last time?
2. Which agreed actions were completed?
3. What did the selected Plan predict for the review date?
4. What does the new Actual show?
5. What explains the differences, including new or unmatched accounts?
6. Does the client need a revised Plan or a new case?

PlanArc already supports part of this review. Retirement funding balances are available at projected year ends. Other account forecasts can be checked against an Actual within the Plan's forecast period. A review should make any date or account mismatch visible.

### 2.8 Daily adviser workspace

The Workspace currently focuses on finding and reopening clients. A daily work list could show upcoming meetings, outstanding client documents, plans to prepare, decisions awaiting a response, implementation tasks, upcoming reviews and overdue items. Each entry should open the relevant case or task.

## 3. Problems in existing features

Priority reflects the potential effect on a client discussion or the integrity of the saved case. It does not estimate how often a problem occurs.

| Priority | Finding | Why it matters |
| --- | --- | --- |
| High | Compare defaults to a 0% inflation preview. Recording a decision uses the inflation rate saved in each file. The confirmation dialog warns about this difference. | The saved summary can show a materially different result from the chart the client just saw. |
| High | The decision summary can omit the year in which a spending goal occurs. | In the car example, the budget table showed years 1 and 3 and skipped the purchase in year 2. |
| High | The case status menu allowed a case with no decision and two open follow-ups to be marked Completed. The status survived a reload. | The menu bypasses the conditions applied to the normal Mark case complete button. |
| High | Input differences omitted changes to a first-year one-off expense, the funding order and retirement income in separate tests. | The adviser can see different outcomes without seeing which assumption caused them. |
| Medium | The current Compare page lacks the earlier controls for editing retirement assumptions on either side. | The adviser must return to the Plan to change those inputs during a discussion. |
| Medium | A case still showed Awaiting decision after a decision had been saved and the page reloaded. | The case status and decision history can disagree. |
| Medium | Keep current strategy saved an empty client question when the question belonged to the alternative Plan's meeting. | The historical summary can lose the reason the comparison was requested. |
| Medium | Super product research remains separate from the long-term retirement forecast. | Saving a product review leaves the retirement return assumptions unchanged. |
| Medium | Recovery of an unsaved browser recording after an interruption remains unverified. | The adviser may lose part or all of a meeting if the browser closes unexpectedly. |

## 4. Worked example — Jamie's car replacement

Jamie wants to retire at 65, keep everyday spending at A$40,500 per year and buy one car in the second year of retirement. The adviser prepared three alternatives using the balances recorded on 10 December 2026.

1. Buy a used car for A$18,000 and draw from Super as needed.
2. Buy a newer car for A$28,000 and draw from Super as needed.
3. Buy the newer car and instead schedule annual Super withdrawals of A$30,000.

The [local comparison of the first two options](http://127.0.0.1:5173/#compare/retirement-outlook-demo/demo-car-18k/demo-car-28k?case=0f4943462d564026a16d76b8b1582c12) isolates the effect of the purchase price. This link requires the local PlanArc service and the existing fictional demo records.

| Measure | Used car | Newer car |
| --- | ---: | ---: |
| Purchase price | A$18,000 | A$28,000 |
| Base annual retirement budget | A$40,500 | A$40,500 |
| Total budget in retirement year 2 | A$58,500 | A$68,500 |
| First spending shortfall at 0% inflation | None within 27 years | None within 27 years |
| First spending shortfall at 2.5% inflation | Age 85 | Age 84 |
| Super depleted at 2.5% inflation | Age 80 | Age 80 |

Amounts are expressed in 10 December 2026 dollars. Ages refer to projected retirement year ends. The figures are outputs from a fictional scenario and depend on its assumptions.

**What the client needs to see.** Under the saved 2.5% inflation assumption, the more expensive car brings the first projected spending shortfall forward by one year. Both options exhaust Super at the same projected age. The default 0% preview shows no shortfall within the projection for either option.

**What the saved summary showed.** In the isolated test, the summary preserved both file versions, the client question, the reason for the decision and the projected shortfall ages. The selected car appeared under planned spending. The budget table showed A$40,500 for both plans in years 1 and 3, leaving out the year 2 comparison of A$58,500 against A$68,500. The funding explanation covered year 1 only.

## 5. Proposed end-to-end workflow

| Phase | Adviser workflow | Record available at the end |
| --- | --- | --- |
| Open the engagement | Workspace → Client profile → Advice case | Identified client and agreed scope |
| Understand the request | Meeting → Goals and risk profile | Client question, priorities and constraints |
| Establish the facts | Fact finding → Verification → Actual | Dated financial position with evidence and outstanding checks |
| Develop alternatives | Plan → Variations → Compare | Versioned alternatives and comparable outcomes |
| Present the advice | Recommendation → Comparison report | Client-facing options and the adviser's reasoning |
| Record the outcome | Client decision → Decision summary | Selected strategy, comparison, assumptions, versions and reasons |
| Follow through | Implementation → Follow-ups → Case completion | Assigned actions and evidence of completion |
| Review progress | Review → New Actual or advice case | Actual outcomes, explained differences and the next agreed step |

The workflow should allow the client to defer a decision after receiving the comparison. It should also preserve the option to keep the current strategy.

## 6. Suggested delivery order

| Phase | Focus | Intended result |
| --- | --- | --- |
| 1. Complete the business content | Goals, risk assessment, evidence, recommendations, comparison reports, implementation, review and the daily workspace | An adviser can follow one case from the initial question through to the next review. |
| 2. Correct existing behaviour | Calculation displays, source links, comparison inputs, decision snapshots and case status transitions | The figures and records remain consistent across the discussion, report and subsequent review. |
| 3. Improve usability | Desktop layout, navigation, keyboard operation, visual clarity and AI assistance | The adviser can carry out the same work with fewer repeated steps. |

Household accounts, multi-adviser permissions, cloud deployment and mobile support are outside this review.

## 7. Verification and limits

- The review covered the desktop interface, current frontend and backend code, product requirements and previous acceptance records.
- All **131 backend tests** and **66 frontend tests** passed during the review. Additional targeted checks identified the workflow gaps above.
- The existing Jamie case was inspected without saving a decision. A separate temporary database with fictional records was used to test decision recording, reopening the summary, completing follow-ups and closing a case. The temporary service was stopped and its data removed.
- The review did not independently recalculate every financial formula, verify every product term or assess regulatory compliance. Recording recovery remains an open risk from the project's existing risk register.

Related project documents include the [product requirements](product.md), [financial specifications](financial-spec.md), [acceptance record](acceptance.md), [risk register](risk-management.md) and [future development list](future-development.md).
