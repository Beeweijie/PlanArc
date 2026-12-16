# PlanArc architecture

A single FastAPI process serves the React desktop application. One SQLite file holds client records, revisions and query indexes. Start the application with `start.ps1`. The backend entry point is `backend.main:app`.

See [development and operations](development.md) for commands, APIs and tests, and [product requirements](product.md) for the adviser workflow.

Time-limited spending lives in confirmed meeting goals and Plan retirement inputs. Creating a file with `meeting_id` copies the specified Actual, goals and meeting retirement age in one transaction. Selection checks the client revision and can accept `compared_id` and an inflation assumption between file dates. It freezes both sets of inputs and results. Resubmitting the same committed decision returns the existing record. New fields are optional when reading older documents.

## Request flow

```mermaid
flowchart TD
    UI["React navigation and features"] --> HTTP["FastAPI · backend/main.py"]
    HTTP --> C["clients · directory, cases and favourites"]
    HTTP --> M["meetings · meetings and recordings"]
    HTTP --> F["financial_files · Actual, Plan, copies and selections"]
    HTTP --> P["planning · previews and reports"]
    C --> R["clients/repository.py · client records and revisions"]
    M --> R
    F --> R
    P --> R
    F --> Calc["planning · valuation, projections, tax and retirement"]
    P --> Calc
    R --> DB[("SQLite · folio.sqlite")]
    C --> Index["Directory, groups and meeting indexes"]
    M --> Index
    Index --> DB
    M --> Audio["audio table for ownership, .local/audio for files"]
```

## Code map

| Area | Entry points | Responsibility |
| --- | --- | --- |
| Startup and upgrades | `backend/main.py`, `backend/bootstrap.py` | Register routers, detect schema version and prepare tables and indexes in the startup transaction. |
| Advice cases | `backend/clients/cases.py` | Validate revision, ownership and case links. Cases reference meetings and files by ID. Legacy documents default to an empty list. |
| Directory | `backend/clients/directory.py` | Combined name, phone and email search, pagination, groups and favourites. |
| Meetings and recordings | `backend/meetings/routes.py`, `recordings.py` | Ownership, creation retries, global index and audio storage. |
| Financial files | `backend/financial_files/service.py`, `routes.py` | Create blank or derived files, check individual versions and save client selections. |
| Assets and cash flow | `backend/planning/finance.py`, `cash_summary.py` | Ownership, conversions, liabilities, net worth and cash flow. |
| Projections and retirement | `backend/planning/projection.py`, `tax.py`, `retirement.py` | Project dated balances, estimate annual tax and assess retirement coverage. `reports.py` is the shared entry point. |
| Models and older files | `backend/domain/models.py`, `snapshots.py` | Pydantic models, legacy reads and the client summary based on the latest Actual. |
| Storage | `backend/core/database.py`, `backend/clients/repository.py` | Connections, transactions, single-file reads, archiving and concurrent update protection. |

`frontend/src/main.jsx` mounts React. Navigation and the client home page have their own components.

```text
frontend/src/
  app/                   Page assembly, URLs, sidebar and workspace
  features/
    clients/             Search, contact details and client home
    meetings/            Meeting list, notes and recording forms
    files/               Library, categories, record editing and asset timeline
    compare/             File selection, separate drafts, differences and charts
    planning/            Cash movements, tax settings and retirement income
    super/               Super product research and comparison
  shared/                API requests, common controls, formatting and chart helpers
```

## Follow a save

1. An adviser edits a right-side balance in Compare. The UI submits that draft to `POST /api/clients/{cid}/preview`. The calculation returns without changing the saved file.
2. On confirmation, `PUT /api/clients/{cid}/files/{fid}` enters the file module. The repository opens a write transaction, reads the latest client and checks that file's version. The left side can save independently.
3. The repository archives the previous client document, writes the replacement and increments the client revision in one transaction. A stale edit to the same file returns HTTP 409. After commit, the application assembles the financial summary.
4. When a client chooses a Plan, the application calculates results, then checks the client revision at save time. The selection preserves the Plan, results and reason for review at the next meeting.

## Storage and integrity

| Table | Contents | Consistency and access |
| --- | --- | --- |
| `clients` | Current document with independent Actuals, Plans, meetings and choices | Client ID is the primary key. Revision guards writes. Single-file reports extract the file from client JSON. |
| `revisions` | Full document before each change | Composite key of client ID and revision. Commits with the current document. |
| `client_directory` | Full and preferred names, mobile, alternate phone, email, favourite and profile version | Triggers synchronise searchable fields. Other profile or group changes also advance the version. |
| `client_groups` | Client-to-group mappings | Unique client and label pairs support group lookup. |
| `meeting_log` | Title, date, client and meeting ID | Triggers maintain the index. Global pagination uses dates. The client document holds the meeting body. |
| `audio` | Recording ID, client and media type | Files live on disk. Meeting creation and editing validate ownership. |

SQLite suits the local single-adviser version. Favourites, groups and meetings have separate query structures. Schema v2 added preferred name and alternate phone to the v1 directory and updated triggers. Version 3 backfills `first_name` and `last_name` once for clients with the file schema, preserving `name` and historical revisions. Earlier documents without a file schema version split names on read and persist them on first save. Search uses display and preferred names.

The `clients` document holds profile fields. A `null` postal address uses the residential address. `GET /api/directory/{cid}` returns profile, groups, version and file details for checking date of birth. The corresponding PUT validates and saves in one transaction, preserving fields omitted by older requests. Directory lists omit dates of birth, addresses and internal notes. Internal notes appear in profile editing only and stay out of client decision summaries.

**Historical check on 10 December 2026.** The local sample contained 3 clients, 9 financial files and 8 historical revisions. SQLite integrity checks passed. Every ownership reference across the six tables resolved to a client. Initialising a copy twice produced identical content digests for all six tables. See [bootstrap](../backend/bootstrap.py) for the current fictional examples.

## Priorities for a multi-adviser deployment

- **Write scope.** The largest sample document was about 474 KiB. Even one note change rewrites the document and archives the previous copy. If write contention or history size grows, separate files, versions and meetings so saves touch only the edited entity.
- **Search scale.** Favourites and meeting order have indexes. Substring search scans the compact directory and normalises names or numbers. If measurements show slow searches, persist normalised values first and index the required match types.
- **Ownership and permissions.** Application code and transactions enforce ownership. The tables have no declared foreign keys. Favourites and groups belong to the workspace. Define adviser assignments, access scope and per-adviser favourites. Add foreign keys when migrating entities to separate tables.
