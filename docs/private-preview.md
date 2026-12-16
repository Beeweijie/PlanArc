# PlanArc v0.1.0 · Private desktop preview

16 December 2026

PlanArc helps an adviser trace a client question from a meeting to a financial comparison and a saved decision. This build contains fictional examples. Use only fictional information. It is intended for an individual portfolio review.

## Quick look without installation

Open the separate `PlanArc-v0.1.0-guide.html` attachment in a desktop browser. Read the five illustrated steps at the top, then choose **Retirement spending** for the car example. The screenshots and text work offline, even without JavaScript. Use the ZIP for editable files, live calculations and decision recording.

## Run the packaged preview

The ZIP includes the built browser application and Python source. Extract it to a new folder. On Windows, open PowerShell in that folder with Python 3.12 or 3.13 available and run the following commands. The first installation requires access to the package index.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m preview.server
```

Open [the five-minute walkthrough](http://127.0.0.1:5181/guide.html) in a desktop browser on the same computer. Keep the server window open. Press Ctrl+C to stop it. In the development checkout, use `.\start-preview.ps1` with the project dependencies installed to rebuild and run the preview.

## Five minutes with Jamie Parker

| Time | Open | What to look for |
| --- | --- | --- |
| 0–1 min | Meeting | Read the highlighted source references 4 and 5. In the preview, use **Open workspace → Clients → Jamie Parker → Cases → Retirement travel → Meetings** to follow along. |
| 1–2 min | Actual | Review the starting position on 10 December 2026. Super holds $240,000 and the ETF holds $68,000. |
| 2–3 min | Plan | Check the extra $6,000 in retirement years 1–5. Year 6 returns to $40,500. |
| 3–4 min | Compare | Look for the single changed goal. The $6,000 and $10,000 travel options bring the first shortfall to ages 84 and 83 respectively. |
| 4–5 min | Decisions | Open **View saved selection** to see the reason, both versions and the year-six budget. **Print client summary** opens the browser’s print dialog. |

Both options still have a later shortfall. Amounts are in AUD at 10 December 2026 prices. The projection starts at retirement age 65, runs for 27 years and assumes 2.5% inflation and a 4% net return. An indexed annual government payment of $19,000 in first retirement-year dollars starts in year three as an assumption. Payment eligibility and the personal tax review remain open.

For a second example choose **Car replacement**. The same Actual supports two independent purchases, $18,000 or $28,000 in retirement year two. Look for $58,500 and $68,500 that year, then $40,500 in year three. Compare a fixed $30,000 annual Super withdrawal with withdrawals as needed on the larger purchase. The car case starts without a decision so you can record one and inspect the saved result.

## Release notes

- Plan and Compare start with saved inflation. A temporary 0% sensitivity check cannot be recorded when it changes the underlying retirement assumptions.
- Decision summaries include changes at the start, end and first year after each goal across both saved versions.
- Input differences cover one-off spending, reserves, closing targets, income periods, payment status and funding order.
- Jamie’s two cases include reviewed transcripts, source references, separate Plans and a completed travel decision.
- Recording a choice moves an awaiting case to In progress for follow-up. Keeping the current strategy preserves the alternative Plan’s meeting question. Closing a case with linked work requires a decision and completed follow-ups.
- A fresh local preview runs independently of the adviser database. The bottom-left **User manual** link opens the illustrated quick start and detailed instructions.

## Boundaries

The server listens on 127.0.0.1 only. It creates a new temporary SQLite database on launch and removes it on normal shutdown. All tabs share the same running preview. Restart the server and use a fresh browser session to reset saved edits and browser drafts. The example audio is a separate fictional clip. Microphone capture, uploads, transcription and remote AI are disabled here.

This prototype has no production login or multi-user access controls. Keep it on the local computer. Financial projections and fee illustrations depend on assumptions and require adviser review. The preview does not provide regulated advice or a compliance document.
