<table>
  <thead>
    <tr>
      <th align="left" width="210">Variable</th>
      <th align="left" width="620">Value</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><h3>URL</h3></td>
      <td></td>
    </tr>
    <tr>
      <td><h3>YouTube</h3></td>
      <td></td>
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

**Hosted demo pending.** Once the URL is available above, open it in a desktop browser and enter these details when prompted. Everyone shares the same sample records. Use fictional data only.

The offline guide and local preview require no login.

# PlanArc · Financial Advice Workspace

PlanArc helps a financial adviser work through retirement decisions with individual Australian clients. Start with the client's question and record their financial position on a specific date in an **Actual**. Create separate **Plans** from that snapshot, compare how long each budget can be funded and save the client's decision with both file versions and their reasons.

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
