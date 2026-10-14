# FinPath

A planned financial advice workflow application for advisers working with fictional client data.

FinPath brings client information, input validation, retirement projections, scenario comparison and report preparation into one workflow. It is inspired by digital transformation in Australian financial services and superannuation, with a focus on reducing repetitive preparation work while keeping review and decisions with people.

> **Project status:** Architecture skeleton and product plan. Application features, database integration, automated tests and deployment are not implemented in this version.
>
> **Educational use:** All client and financial data must be fictional. FinPath does not provide financial advice, recommend financial products or claim to reproduce any company's internal systems.

## The problem

Financial advice preparation can involve collecting information across multiple forms, checking incomplete inputs, repeating calculations in spreadsheets and transferring results into reports. When inputs change, several documents may need updating, making it harder to keep assumptions and results consistent.

FinPath explores how a connected application could support this work by:

- Capturing a client's information once and validating it before calculation.
- Applying the same deterministic calculation model to every scenario.
- Keeping assumptions, results and review status together.
- Preparing a report from the reviewed data.

## Target user and workflow

The primary user is a **financial adviser** preparing and reviewing scenarios for fictional clients. An adviser account represents the person using FinPath; a client record represents the person whose financial circumstances are being modelled.

The intended workflow is:

```text
Client financial profile
    → Input validation
    → Advice case and profile snapshot
    → Scenario calculation
    → Scenario comparison
    → Human review
    → Educational scenario report
```

For example, an adviser creates a fictional client with a starting super balance, opens a retirement case and compares two annual contribution assumptions. FinPath calculates both scenarios, presents the differences and prepares a report after the adviser reviews the inputs and results.

The application presents the effect of assumptions. It does not determine which scenario is suitable for a real person.

## Planned capabilities

All capabilities below are planned.

| Capability | Intended behaviour |
| --- | --- |
| Client profiles | Create, view and update fictional clients and the financial inputs needed for a projection. |
| Input validation | Check required fields, numeric limits and relationships such as retirement age being greater than current age. |
| Retirement projections | Calculate annual balances from explicit assumptions using a deterministic Python calculation. |
| Advice cases | Group a client's analysis, a profile snapshot, scenarios and review status. |
| Scenario comparison | Compare two scenarios using the same starting profile, with summaries and a chart. |
| Human review | Support Draft, Ready for review and Reviewed states, with review invalidated when report inputs change. |
| Reports | Present reviewed inputs, assumptions and results in an English report that can be saved as PDF using Browser Print. |
| Adviser access | Add Register, Login and record ownership so advisers can access their own client and case data. |

The first working increment will be a small projection form connected to the API, without persistence. Client management, authentication and the wider case workflow will follow in separate increments.

## Initial calculation scope

The first complete projection model will estimate **super accumulation before retirement** using fictional inputs:

- Current age and retirement age.
- Starting super balance in AUD.
- Assumed annual net contribution.
- Assumed annual return rate.

The planned annual calculation is:

```text
growth = opening_balance × annual_return_rate
closing_balance = opening_balance + growth + annual_net_contribution
```

Contributions are assumed to arrive at the end of each year. The return rate stays constant throughout the projection. A rate of 0.05 represents an assumed 5% return.

The initial model excludes contribution tax, fees, insurance, inflation, wage growth, withdrawals and Age Pension. It will not answer whether someone has enough money to retire.

The full model will use Python Decimal with an explicit rounding rule. Monetary values will cross the API as decimal strings and use PostgreSQL NUMERIC columns when persistence is introduced. Charts may convert values to numbers for display; financial calculations remain in the Backend.

## Planned architecture

FinPath will use a **modular monolith**: one React application, one FastAPI application and one PostgreSQL database.

The source structure is **feature-first**, with small layers inside each business feature. This keeps related changes together while separating HTTP handling, business logic and persistence.

```mermaid
flowchart TD
    UI["React + TypeScript"] -->|"JSON REST API"| API["FastAPI routers + Pydantic schemas"]
    API --> Services["Application services"]
    Services --> Calculation["Pure Python calculation"]
    Services --> Stores["Persistence stores + SQLAlchemy"]
    Stores --> DB[("PostgreSQL")]
```

### Technology choices

| Technology | Planned responsibility |
| --- | --- |
| React | Forms, case workspace, results and report pages. |
| TypeScript | Frontend types and component/API contracts. |
| Vite | Frontend development server and production build. |
| Python | Application logic and deterministic calculations. |
| FastAPI | REST endpoints and application assembly. |
| Pydantic | Request parsing, validation and response schemas. |
| PostgreSQL | Persistent client, account, case and scenario records. |
| SQLAlchemy | ORM mapping, database queries and transactions. |
| Alembic | Database schema migrations. |
| pytest | Calculation, workflow and API checks. |
| Docker | Reproducible application and database environments. |
| GitHub / GitHub Actions | Version control and automated checks. |
| Microsoft Azure | Hosting for the eventual demonstration application. |

Dependency versions and executable configuration will be added and verified when each part is implemented.

### Feature ownership

| Backend feature | Owns |
| --- | --- |
| `auth` | Adviser accounts, password handling and authentication operations. |
| `clients` | Current fictional client profiles and profile access. |
| `projections` | Calculation inputs, assumptions, model version and annual results. |
| `cases` | Cases, profile snapshots, scenarios, comparison and review transitions. |
| `reports` | Report data assembled from a reviewed case. |

Scenarios belong to the case feature because scenario changes affect case review status. Reports consume saved case results rather than implementing a second calculation.

### Layer responsibilities

| File | Responsibility when implemented |
| --- | --- |
| `router.py` | HTTP endpoints, calling the feature service and constructing responses. |
| `schemas.py` | Pydantic request and response contracts. |
| `service.py` | Use-case orchestration, business checks and transaction boundaries. |
| `store.py` | Database read and write operations. |
| `models.py` | SQLAlchemy mappings and database constraints. |
| `calculation.py` | Pure projection logic, independent of HTTP and persistence. |
| `workflow.py` | Case status transitions and review invalidation rules. |

Routers call services; services call calculation functions and stores as needed. A projection preview does not need a database call. The service owns the transaction, while stores do not independently commit.

Calculation code will not import FastAPI or SQLAlchemy. Pydantic schemas and ORM models have separate responsibilities. Cross-feature calls use explicit operations rather than modifying another feature's internal records.

## Repository structure

The folders below exist as a skeleton. Python and TypeScript source placeholders contain only descriptions; they do not implement features. Empty folders use `.gitkeep` so they can be included in Git.

```text
.
├── README.md
├── .gitignore
├── .github/
│   └── workflows/              # Future CI workflows
├── backend/
│   ├── app/
│   │   ├── main.py             # Application assembly
│   │   ├── config.py           # Application settings
│   │   ├── database.py         # Engine, Session factory and ORM Base
│   │   ├── api_dependencies.py # Request-scoped dependencies
│   │   ├── errors.py           # Application errors and HTTP mapping
│   │   ├── auth/
│   │   ├── clients/
│   │   ├── projections/
│   │   ├── cases/
│   │   └── reports/
│   ├── migrations/
│   │   └── versions/
│   ├── tests/
│   │   ├── unit/
│   │   └── integration/
│   └── requirements.txt       # Dependencies to be added during implementation
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── main.tsx
│   │   ├── app/
│   │   ├── features/
│   │   │   ├── projections/
│   │   │   ├── clients/
│   │   │   ├── auth/
│   │   │   ├── cases/
│   │   │   └── reports/
│   │   └── shared/
│   │       ├── api/
│   │       ├── components/
│   │       └── formatting/
│   └── tests/
├── deploy/
│   ├── docker/
│   └── azure/
└── docs/                       # Future project-specific technical documentation
```

Frontend feature folders will hold their pages, components, API calls and types. Shared folders are reserved for code used across features. Backend layers begin as individual Python modules; further nesting will be introduced only when useful.

Local backups, personal exercises, virtual environments, editor settings, generated output and secrets are excluded from Git.

## Data and consistency rules

The planned core records are Adviser, Client, AdviceCase and Scenario. An adviser owns client records; cases belong to a client, and scenarios belong to a case.

The implementation will preserve these relationships:

1. A case captures a profile snapshot. Editing the current client profile does not silently change an existing case.
2. Scenarios within a case share the same starting profile. Their assumptions and projection horizons remain visible during comparison.
3. The Backend calculates results. It does not accept client-supplied results as authoritative.
4. Scenario inputs, results and model version are saved together. A change also returns the case to Draft and clears its previous review.
5. Changes to other report inputs, such as the case title, also invalidate review.
6. Comparison, charts and reports use the same saved results. Reading an old scenario does not recalculate it using a newer formula.
7. Record ownership is checked in the Backend; hiding a Frontend control does not restrict data access.

The initial review workflow is an adviser checking their own example case. Reviewed is an application state, not independent approval or a claim of regulatory compliance.

## Delivery roadmap

Each increment will produce a small, demonstrable result. These are implementation milestones, not completed features.

| Increment | Deliverable | Completion evidence |
| --- | --- | --- |
| 1. Projection preview | English React form, FastAPI endpoint, Pydantic validation and one calculation. | A request travels from form to API and back; valid results, invalid inputs and request failures are handled. |
| 2. Persistent clients | PostgreSQL, SQLAlchemy, migrations and client CRUD. | A fictional client can be created, updated and loaded after restarting the application. |
| 3. Adviser access | Register, Login, Logout and record ownership. | Passwords are hashed; an adviser cannot read or change another adviser's records. |
| 4. Cases and scenarios | Profile snapshots, saved scenarios and comparison charts. | Two scenarios use the same starting profile; stored results remain consistent with their assumptions and model version. |
| 5. Review and reports | Case transitions, review invalidation and printable reports. | Editing reviewed inputs requires another review; the report matches the reviewed case data. |
| 6. Delivery and demonstration | Docker, CI, Azure deployment and operational documentation. | A clean environment can build the application, checks run in CI and the deployed demonstration completes the core workflow. |

Validation and tests will be added with the behaviour they protect, rather than deferred to the final increment. Authentication and ownership must be implemented before enabling saved personal workspaces in a shared public demo.

## Planned verification

- **Calculation:** Hand-checkable examples, zero contributions, zero and negative returns, rounding and invalid age relationships.
- **API:** Request validation, response contracts, missing records and workflow conflicts.
- **Persistence:** Migrations, save/read behaviour, rollback and consistency between scenario changes and review status.
- **Access control:** Unauthenticated requests and attempts to access another adviser's client or case.
- **Frontend:** Form behaviour, loading and error states, result display and the core user journey.
- **Reports:** Agreement with reviewed inputs and results, readable print output and clear assumptions.
- **Delivery:** TypeScript checks, automated tests, production build and deployment smoke checks.

No automated checks are present yet. These are the verification goals for future implementation.

## Future extensions

Once the core workflow is working, extensions may include:

- More complete income, expense, asset and liability information.
- Australian tax and super contribution estimates with documented sources, financial-year rules and tests.
- Configurable financial assumptions and calculation model versions.
- Separate reviewer roles and audit history.
- Backend PDF generation, cloud file storage and background jobs.
- Monitoring and additional operational controls.

These extensions will be added when they support a concrete workflow. The initial scope stays focused on a coherent client-to-report demonstration.

## Running the project

This version contains documentation and source placeholders only. It does not start a web application.

Frontend package configuration, Backend dependencies, environment examples, migrations, Docker files and CI workflows will be added in the relevant implementation increments. Verified setup commands and demonstration screenshots will then be documented here.
