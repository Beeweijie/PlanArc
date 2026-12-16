<table>
  <thead>
    <tr>
      <th align="left" width="210">Variable</th>
      <th align="left" width="620">Value</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><h3>Railway URL</h3></td>
      <td><h3><a href="https://planarc-production.up.railway.app/">planarc-production.up.railway.app</a></h3></td>
    </tr>
    <tr>
      <td><h3>YouTube</h3></td>
      <td><h3><a href="https://youtu.be/oCuzV38lZUg">PlanArc Product Demo</a></h3>
        Watch a 58-second walkthrough of AI meeting analysis, financial data entry and side-by-side plan comparisons.
        <a href="https://github.com/Beeweijie/PlanArc/raw/refs/heads/main/docs/demos/PlanArc-Product-Demo.mp4">Download the MP4 (1080p)</a>
      </td>
    </tr>
  </tbody>
</table>

## PlanArc demo login

<table>
  <tbody>
    <tr>
      <td width="210"><h3>Username</h3></td>
      <td width="620"><h3><code>demo</code></h3></td>
    </tr>
    <tr>
      <td><h3>Password</h3></td>
      <td><h3><code>PlanArc-Demo-2026</code></h3></td>
    </tr>
  </tbody>
</table>

Open the [demo](https://planarc-production.up.railway.app/) in a desktop browser. The username and password are already filled in. Select **Sign in** to open **Workspace**. If you’re already signed in, Workspace opens directly.

Select **View clients** to explore the sample records, or open **User manual** at the bottom left for the [five-minute walkthrough](https://planarc-production.up.railway.app/guide.html#sample). Select **Sign out** at the top right when you finish.

**Use fictional data only.** Everyone using this login can see and edit the same sample records.

The offline guide and local preview require no login.

# PlanArc · Financial Advice Workspace

PlanArc is a desktop web app for Australian financial advisers. It keeps a client's question, meeting notes, financial records and decision together in one case.

| Feature | What the adviser can do |
| --- | --- |
| [Client cases](#1-create-a-case-around-the-clients-question) | Organise meetings and files by question, assign an adviser and track open follow-ups. |
| [Financial snapshots](#2-check-the-starting-figures) | Review assets, debts, cash flow and Super on a specific date. Reuse the same starting figures across Plans. |
| [Meeting analysis](#3-turn-meeting-notes-into-two-plans) | Check a suggested change against the speaker's own words before creating a Plan. |
| [Plan comparison](#4-find-the-year-the-money-runs-short) | See which inputs changed, compare balances and jump to the first spending shortfall. |
| [Decision history](#5-record-the-decision-and-show-the-client) | Save the client's reason, reopen both file versions and show a client summary. |

## Walkthrough · A first home deposit

> How much can I give my daughter and still cover 25 years of living costs?

Nora Ellis is a fictional client retiring at 65. She wants to spend A$48,000 a year and help her daughter buy a first home. **Only the size of the one-off gift changes** between the two Plans.

| What changes for Nora? | A$30,000 gift | A$120,000 gift |
| --- | ---: | ---: |
| Year 1 budget, including the gift | A$78,000 | A$168,000 |
| Annual budget from year 2 | A$48,000 | A$48,000 |
| First spending shortfall | None in 25 years | A$657 at age 88 |
| Retirement funds left after 25 years | **A$45,487** | **A$0** |

These illustrative projections use 16 December 2026 prices, a constant 4.5% annual net return and 2.5% inflation. They assume no other income or government payments. Figures are rounded to the nearest dollar.

### 1. Create a case around the client's question

Select **New case**, enter Nora's question and attach the meeting and her existing financial file. The overview shows her current position and the follow-up from the meeting.

![Creating Nora's First home deposit case and attaching the meeting and financial file](docs/demos/case.gif)

### 2. Check the starting figures

An **Actual** captures the client's finances on a specific date. Switch from **Table** to **Chart** to see the asset mix, then choose **Annual** to check living costs. Nora draws from her A$150,000 ETF first, then from A$850,000 in superannuation. Her home and emergency savings stay outside the projection.

![Switching the asset breakdown to a chart and checking that monthly costs of A$4,000 equal A$48,000 a year](docs/demos/actual.gif)

### 3. Turn meeting notes into two Plans

Select **Turn 4** to check Nora's exact words in the transcript. Back in **Analysis**, choose **Review plans**, select both suggestions and confirm their names. Each **Plan** starts from the same Actual, which stays unchanged.

![Following a transcript reference, reviewing both gift amounts and saving two independent Plans](docs/demos/meeting.gif)

### 4. Find the year the money runs short

In **Compare**, hover over **Super in retirement** to read both balances. Jump to year 23, when Nora turns 88. The larger gift leaves her A$657 short of that year's budget. The smaller gift leaves A$137,024 in Super at the same point.

![Comparing the solid green and dashed blue Super balances at age 88 and at the end of year 25](docs/demos/compare.gif)

### 5. Record the decision and show the client

Nora chooses the smaller gift. Select **Record decision** on that Plan, enter her reason and confirm. **View client summary** brings back her question, both budgets and the projected shortfalls. The case stays open for follow-up.

![Saving Nora's decision and opening the client summary with both saved file versions](docs/demos/decision.gif)

**Try it yourself.** Start the [interactive preview from source](#interactive-preview), then open [Nora's meeting](http://127.0.0.1:5181/#meetings/nora-ellis-demo/deposit-review/analysis?case=first-home) or [compare the two Plans](http://127.0.0.1:5181/#compare/nora-ellis-demo/gift-30k/gift-120k?case=first-home). The case and both Plans are ready. The decision is yours to record.

## Try v0.1.0

| What would you like to do? | Where to start | What happens to changes? |
| --- | --- | --- |
| Explore two examples offline | Open `PlanArc-v0.1.0-guide.html` in a desktop browser. Start with the illustrated travel case, then see **Retirement spending** for the car example. | The manual includes the screenshots and works without a server or installation. |
| Edit a Plan or record a decision | Follow the [packaged preview instructions](docs/private-preview.md) for `PlanArc-v0.1.0-preview.zip`, or run the [interactive preview](#interactive-preview) from source. | Each server start creates a fresh sample database. All tabs share the running preview. |
| Create clients, review meetings and keep a history | Run the [local adviser workspace](#local-adviser-workspace) from source. | The workspace saves records and audio on this computer. |

### Five minutes with Jamie Parker

Jamie is a fictional client who plans to retire at 65 on an annual budget of A$40,500. The two cases share the same Actual and explore different questions.

1. **Five years of travel.** Follow the meeting references to the two travel budgets. Compare an extra A$6,000 with A$10,000 a year for five years. In year six, both budgets return to A$40,500. Open **Decisions → View saved selection** in the interactive preview to see why Jamie chose the smaller allowance.
2. **Replacing the car.** Compare a one-off A$18,000 purchase with A$28,000 in retirement year two. Check the spending increase in that year, then choose **Record decision** on a Plan, enter a fictional reason and reopen the saved comparison.

The figures use the example's saved assumptions. See the [walkthrough and release notes](docs/private-preview.md) for the projection period, inflation rate and limitations.

## Run from source on Windows

Use Python 3.12 and Node.js 22.12 or later in the 22.x series. Run these commands once in PowerShell from the project root.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd --prefix frontend ci
```

### Interactive preview

```powershell
.\start-preview.ps1
```

Open the [five-minute guide](http://127.0.0.1:5181/guide.html). The preview includes reviewed transcripts and local drafting rules. Recording, audio uploads, transcription and external AI are disabled. Press Ctrl+C to stop the server. Restart it and use a fresh browser session to clear saved edits and browser drafts.

To build the offline HTML guide and the preview ZIP in `dist/` without starting a server, run `.\.venv\Scripts\python.exe -B -m preview.package`.

### Local adviser workspace

```powershell
.\start.ps1
```

Open the [adviser workspace](http://127.0.0.1:5173/#workspace). The React frontend uses Vite on port 5173 and the FastAPI backend serves the [API documentation](http://127.0.0.1:8000/docs) on port 8000. The script skips ports already in use.

- **Meetings.** Open [Jamie's meeting](http://127.0.0.1:5173/#meetings/retirement-outlook-demo/retirement-travel-review). Create a new meeting to try the [synthetic recording](docs/fictional-advice.wav). Run `.\setup-speech.ps1` once for optional local English transcription and semantic analysis. Text import and rule-based drafting work without the models.
- **Super and retirement.** Open [Jamie's Super account](http://127.0.0.1:5173/#file/retirement-outlook-demo/current-review/super) and select **Compare Super products**. In [Compare files](http://127.0.0.1:5173/#compare/retirement-outlook-demo/current-review/five-year-travel), check **Input differences**, then compare when Super runs out and when spending first exceeds available funds.
- **New cases.** Find or create a client in [Clients](http://127.0.0.1:5173/#clients). Open a case, create a dated Actual in **Financial file** and copy it into a Plan. Editing the Plan leaves the Actual unchanged.

The default SQLite database is `.local/folio.sqlite`. Recordings are in `.local/audio/`. Set `FOLIO_DATA` before starting the backend to use a different data directory. Keep the database and recordings together when backing up.

## Release and development

Both startup scripts run on this computer. The hosted demo uses a single shared account. Follow the [cloud demo checklist](docs/release-v0.1.md) before sharing a link. Keep local records, recordings and private credentials out of release files.

| Topic | Documentation |
| --- | --- |
| Adviser workflow | [Product requirements](docs/product.md) · [Meeting analysis and Super comparison](docs/meeting-ai-super.md) · [Workflow review](docs/adviser-workflow-review-2026-12-16.md) |
| Calculations and checks | [Financial specification](docs/financial-spec.md) · [Acceptance record](docs/acceptance.md) · [Risk register](docs/risk-management.md) |
| Engineering | [Architecture](docs/architecture.md) · [Development, testing and troubleshooting](docs/development.md) · [Railway deployment](docs/railway.md) |
| Project direction | [Design decisions](docs/decisions.md) · [Future development](docs/future-development.md) · [Documentation index](docs/README.md) |
