# PlanArc documentation

PlanArc is a desktop workspace for one adviser working with individual Australian clients. A consultation starts with a meeting, establishes a dated **Actual**, compares alternative **Plans** and records the client's decision for the next review.

## Start here

1. Explore the [offline guide or interactive preview](private-preview.md) to compare Jamie’s two travel budgets and consider a car purchase.
2. Follow the [Windows setup instructions](../README.md#run-from-source-on-windows) to run the full adviser workspace with persistent local data.
3. Try [meeting analysis, Plan drafting and Super comparison](meeting-ai-super.md) in the full workspace. Use the [two-speaker recording](fictional-advice.wav) or [three-speaker recording](fictional-retirement-review.wav).
4. Check the results in the [acceptance record](acceptance.md). It separates the five-year travel goal from the higher budget that lasts throughout retirement.

## Find the right document

| Question | Read |
| --- | --- |
| What should I check before sharing the hosted preview? | [v0.1 cloud demo checklist](release-v0.1.md) |
| What does each page do, and how do cases, meetings and files fit together? | [Product requirements](product.md) |
| Which choices are settled and which need a decision? | [Design decisions](decisions.md) |
| How should amounts, dates, missing inputs and comparisons work? | [Financial specification](financial-spec.md) |
| Which scenarios have been tested, with what results and limitations? | [Acceptance record](acceptance.md) |
| How do requests, calculations, versions and SQLite storage interact? | [Architecture](architecture.md) |
| How do I run each service, inspect the API or run tests? | [Development and operations](development.md) |
| Which risks remain and how can they be retested? | [Risk register](risk-management.md) |
| Which ideas are deferred, partially available or still being evaluated? | [Future development](future-development.md) |
| Where did the latest workflow review find gaps? | [Adviser workflow review, 16 December 2026](adviser-workflow-review-2026-12-16.md) |

The financial specification describes intended behaviour. Use the dated acceptance evidence to check implementation. Recommendations in the workflow review remain proposals until adopted in the decision log.

Keep superseded drafts, earlier layouts and their supporting evidence in the local archive. Exclude them from release files.
