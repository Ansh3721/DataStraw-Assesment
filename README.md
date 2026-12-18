# Smart Roster Management System

## Current delivery: Phases 1–4 and Phase 5 authentication

The database foundation, Express CRUD API, deterministic monthly roster generator, reusable validator, guarded draft edits, and React roster-planning interface are implemented. Phase 5 now adds self-hosted manager/employee authentication and an employee self-service portal; end-to-end testing, security review, and production rollout remain.

### Architecture and implementation plan

The application is planned as a React/Vite client calling a Node/Express REST API. The API will use Prisma to access Neon PostgreSQL; roster generation and validation will remain backend services independent of the UI.

Work is divided into these phases:

1. **Foundation (implemented):** project conventions, Prisma schema, migrations, and seed data.
2. **Backend (implemented):** Express app, validated REST routes, CRUD services, centralized errors, and API tests.
3. **Scheduling (implemented):** deterministic generation, coverage/conflict validation, revalidation after configuration changes, and guarded manual edits.
4. **Frontend (MVP implemented):** dashboard, team directory, leave and availability workflows, monthly roster views, conflict review, draft edits, and publishing.
5. **Hardening and deployment (in progress):** manager/employee authentication, employee schedule and leave self-service, end-to-end testing, security review, and deployment.

## Data model

The schema is normalized around these relationships:

- `Pod` has many `Employee` members. Its optional `leadEmployeeId` points to one employee; `Employee.podId` records team membership separately.
- `Brand` and `Process` are connected through `BrandProcess`. That join stores the operating-calendar configuration for that brand/process pair.
- `EmployeeBrandProcessAssignment` connects employees to configured brand/process pairs. One employee can cover multiple processes within a brand; assignments across brands are retained as data, while the future scheduler will prevent simultaneous multi-brand responsibility by default.
- `CoverageRequirement` stores baseline and weekday-specific minimum staffing rules, with optional effective dates. `BrandProcessCalendarException` stores date-specific operating overrides.
- `EmployeeWeeklyOff`, `EmployeeSchedulingPreference`, `EmployeeAvailability`, `LeaveRequest`, and `PublicHoliday` represent distinct sources of availability constraints/preferences rather than combining them into a single schedule field.
- `Roster` is versioned by year, month, and version. `RosterEntry` stores daily employee-to-brand/process work assignments. `RosterConflict` stores validation results with severity, affected date/context, explanation, suggested action, and available backup employee IDs.

All schedule dates use PostgreSQL `DATE` columns. The seed uses UTC date construction to avoid local-time shifts. Day-of-week values follow JavaScript's convention: Sunday `0` through Saturday `6`.

### Assumptions for the MVP

- An employee can have multiple process assignments under the same brand on one date.
- The scheduler permits only one brand per employee per date; this capacity rule is deliberately explicit.
- Approved leave and explicit unavailability block work; pending leave is not treated as approved.
- Roster rows record work assignments. Non-working reasons are kept in availability/leave/weekly-off data and will be composed into the roster view.
- Calendar modes are stored with explicit Sunday/holiday switches so calendar behavior can be applied per brand/process pair.
- Public holidays are treated as company-wide because the current schema has no employee/brand region mapping.
- If an operational brand-process has no applicable staffing rule, generation assumes one employee and validation records a hard `COVERAGE_MISSING` error until a rule is configured.

## Requirements

- Node.js 20 or newer
- npm
- A PostgreSQL database. Neon is the intended hosted option.
- Operational API routes require a manager or employee session. The health endpoint remains public; employee access is limited to the signed-in employee's published assignments and leave requests.

## Install and configure

From the repository root:

```powershell
cd Backend
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Set `DATABASE_URL` in `Backend/.env` to the Neon pooled PostgreSQL connection string for the running API, and `DIRECT_URL` to its direct/unpooled connection string for Prisma CLI commands such as migrations. Do not commit `.env`; it is ignored by git.
If `Backend/.env` already exists, preserve its current values and add `DIRECT_URL` rather than replacing the file.

Generate Prisma Client, apply the checked-in migrations, and load seed data:

```powershell
npm run db:generate
npm run db:deploy
npm run db:seed
npm test
npm run dev
```

The API listens on `http://localhost:3000` by default. `FRONTEND_ORIGINS` is a comma-separated allowlist; the example permits the Vite development origin. For local schema iteration, use `npm run db:migrate` to create/apply a development migration. Use `npm run db:studio` to inspect the records.

Start the frontend in a second terminal:

```powershell
cd Frontend
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

The Vite app runs at `http://localhost:5173` and calls `http://localhost:3000/api` by default. On localhost during development, set `VITE_API_BASE_URL` in `Frontend/.env` to override the API base URL. Start the backend separately; ensure its `FRONTEND_ORIGINS` includes the frontend origin. The manager workspace provides dashboard summaries, roster generation and review, validation/publish controls, grouped conflict explanations, guarded manual assignment changes, team directory search and account provisioning, leave review, availability exceptions, and scheduling configuration. Employee sign-in opens a self-service view of published work assignments and the employee's own leave requests. Existing employee, brand, process, and workstream editing/deactivation remain outside this phase.

### Deploying frontend and backend as Vercel services

The root `vercel.json` defines two Vercel services in one project. Configure the Vercel project with the repository root as its root directory. The `backend` service receives public traffic under `/api/*`; the `frontend` service receives all other public paths. Vercel preserves the incoming path, so the backend's existing `/api/...` Express routes match without a prefix rewrite. `/api/health` is a database-readiness check.

Use the project-level deployment URL (the domain configured for the root Vercel project), not an individual `frontend-...vercel.app` service URL. The frontend service alias serves only the UI and does not include the root project's `/api/*` rewrite, so authentication and other API calls return 404 there.

Set the shared Vercel project environment variables `DATABASE_URL` to the Neon pooled PostgreSQL URL and `DIRECT_URL` to its direct/unpooled URL, both with SSL enabled. Enable access to Vercel System Environment Variables so the backend can automatically allow the current deployment, branch, and production hostnames for CORS; `FRONTEND_ORIGINS` can still list additional exact origins. In production the frontend always uses same-origin `/api`, so do not set `VITE_API_BASE_URL` to a localhost address in Vercel. Apply all checked-in migrations, including the leave-cancellation migration, and create the initial manager account before opening the app to users.

Apply database migrations separately with `npm run db:deploy` from `Backend` after configuring the direct URL. Verify `https://<deployment>/api/health`, then sign in and inspect the browser network panel if requests fail. Vercel service bindings are intentionally not configured: the browser calls the backend through the public `/api/*` rewrite, and neither service makes a server-side call to the other. Keep database and manager bootstrap credentials out of source control and deployment logs.

## Backend API (Phase 2)

All API responses use `{ "data": ... }`; list responses also include pagination metadata. Validation and application errors use `{ "error": { "code", "message", "requestId" } }`.

| Area | Routes |
| --- | --- |
| Health and summary | `GET /health`, `GET /api/summary` |
| Employees | `GET/POST /api/employees`, `GET/PATCH/DELETE /api/employees/:id` |
| Employee schedules | `GET/PUT /api/employees/:employeeId/weekly-offs`, `GET/PUT /api/employees/:employeeId/preferences` |
| Pods | CRUD at `/api/pods` |
| Brands and processes | CRUD at `/api/brands` and `/api/processes`; `DELETE` archives them to preserve references |
| Brand/process configuration | CRUD at `/api/brand-processes` |
| Assignments | `GET/POST /api/assignments`, `GET/DELETE /api/assignments/:id` |
| Coverage and calendar exceptions | CRUD at `/api/coverage-requirements` and `/api/calendar-exceptions` |
| Availability and leave | CRUD at `/api/availability` and `/api/leaves`; leave review at `PATCH /api/leaves/:id/review`; cancel approved leave at `PATCH /api/leaves/:id/cancel` |
| Public holidays | CRUD at `/api/holidays` |
| Roster management | `GET /api/rosters`, `GET /api/rosters/:id`, `POST /api/rosters/generate`, `POST /api/rosters/:id/validate`, `POST /api/rosters/:id/publish` |
| Manual roster edits | `POST /api/rosters/:id/entries`, `PATCH /api/rosters/:id/entries/:entryId`, `DELETE /api/rosters/:id/entries/:entryId` |

List endpoints accept `page` and `pageSize` (maximum 100). Request bodies and query parameters are validated with strict Zod schemas. Employee, brand, and process deactivation is non-destructive; reviewed leave cannot be deleted. Managers may cancel an approved leave request with `PATCH /api/leaves/:id/cancel`; its optional `{ "message": "..." }` is shown to the employee. Weekly-off/preference replacement and leave status changes use transactions. Availability, leave, weekly-off, assignment removal, operating-calendar updates, holidays, and coverage changes revalidate affected saved rosters without changing their entries. Creating new assignments, workstreams, or coverage rules does not synchronously revalidate every saved roster; new drafts are validated during generation and every roster is revalidated before publishing.

The API uses Helmet, a configured CORS allowlist, a 1 MB JSON body limit, generated request IDs, and centralized Prisma/validation error mapping. No password hashes, session tokens, or database URLs are sent to the frontend. Manager routes require a manager session; employee routes derive the employee ID from the session and never accept it from the request body.

## Authentication and employee access (Phase 5)

`User` accounts are invite-only and use the `MANAGER` or `EMPLOYEE` role. Employee accounts are linked one-to-one to an existing active employee record; there is no public registration. Passwords are hashed with Node's scrypt implementation. Sessions use random opaque tokens stored as SHA-256 hashes in PostgreSQL and are sent in `HttpOnly`, `SameSite=Strict` cookies (`Secure` in production). Sessions expire after 12 hours. Unsafe requests with an untrusted browser origin are rejected.

After applying migrations, create the first manager from `Backend` by setting `BOOTSTRAP_MANAGER_EMAIL` for the one-time `npm run auth:bootstrap-manager` command. It creates a manager with a generated temporary password, prints that password once, and requires a password change at first sign-in. Do not commit the temporary password or store it in Vercel build logs. In the manager's Team directory, create employee logins or reset a password; share each generated temporary password with that employee using a separate secure channel. Employees can view only their own published roster assignments and submit/view their own leave requests. The employee portal also shows their employee ID, pod, assigned brands and processes, and weekly offs through the session-scoped `GET /api/employee/profile` route. Requests remain pending until the manager reviews them.

On PowerShell, bootstrap the first manager after `npm run db:deploy`:

```powershell
$env:BOOTSTRAP_MANAGER_EMAIL = 'manager@example.com'
npm run auth:bootstrap-manager
Remove-Item Env:BOOTSTRAP_MANAGER_EMAIL
```

If the manager account already exists and the password has been forgotten, reset it against the same database:

```powershell
cd Backend
$env:BOOTSTRAP_MANAGER_EMAIL = 'your-email@example.com'
npm run auth:reset-manager-password
Remove-Item Env:BOOTSTRAP_MANAGER_EMAIL
```

The command generates a temporary password once, activates the existing manager account, requires a password change at the next sign-in, and revokes existing manager sessions.

## Scheduling engine (Phase 3)

`POST /api/rosters/generate` creates a new versioned draft; it never overwrites an existing month. For each operational date/process, the greedy scheduler orders combinations by eligible headcount, then uses stable brand/process and employee identifiers as tie-breakers. It filters inactive staff, approved leave, weekly offs, and unavailable/comp-off dates; balances monthly workdays; and uses preferences only as soft tie-breakers. One employee can cover multiple processes for one brand on a date, but not multiple brands.

The separate validator checks applicable coverage rules, missing/insufficient staffing, leave, weekly offs, holidays/non-operational dates, unavailability, incompatible brand assignments, unconfigured assignments, preferences, and workload fairness. Hard conflicts keep a roster invalid and prevent publishing; warnings do not. `POST /api/rosters/:id/validate` stores a fresh report. Coverage gaps include IDs of configured, available backups when any exist.

Manual edits are draft-only and immediately revalidated. If an edit adds or worsens a hard conflict, the API returns `409 MANUAL_EDIT_HAS_HARD_CONFLICTS` with the affected conflicts and makes no change. The manager must explicitly resubmit with `confirmConflicts: true` (or `?confirmConflicts=true` for a delete). Published rosters cannot be manually edited.

`npm audit --omit=dev` still reports four high-severity advisories in Prisma 6's transitive tooling dependencies; npm's suggested fix is a major Prisma upgrade that requires migrating to the newer PostgreSQL adapter setup. Resolve this before deployment. Zod was upgraded to its patched major release.

## Seed data

The seed is idempotent and uses fictional names/emails. It creates 30 employees across five pods, 20 brands (16 configured as single-resource brands and four with shared staffing), four operational processes, brand/process assignments, coverage rules, weekly offs, and one public holiday. Seeded workstreams are closed on Sundays and holidays, every process has enough assigned employees for its baseline coverage rule, and seeded employees take Sundays off. It does not seed approved/pending leave, availability exceptions, personal preferences, or calendar exceptions, so new generated rosters start without seed-created hard conflicts.

To remove existing generated rosters and seed-provided constraints from a demo database, run:

```powershell
cd Backend
$env:RESET_DEMO_DATABASE = 'YES'
npm run db:reset-demo
npm run db:seed
Remove-Item Env:RESET_DEMO_DATABASE
```

## Verify the application

After configuring a valid database URL and starting the services:

1. From `Backend`, `npm run db:validate` should report a valid Prisma schema.
2. From `Backend`, `npm run db:deploy` should apply the migrations and `npm run db:seed` should print its completion summary.
3. Generate the Prisma Client with `npm run db:generate`, then create a manager with `BOOTSTRAP_MANAGER_EMAIL` and `npm run auth:bootstrap-manager`.
4. From `Backend`, `npm test` should pass the API, authentication, scheduling, conflict, manual-edit, and date-boundary tests.
5. Start `Backend` with `npm run dev` and `Frontend` with `npm run dev` in separate terminals.
6. Open `http://localhost:5173`, sign in as the bootstrapped manager, and create an employee login from the Team directory to test both roles.

Run `npm run db:deploy` before bootstrapping the first manager. Only run migrations against the intended database, and do not share temporary credentials in build logs.

## Submission and deployment checklist

| Deliverable | Status |
| --- | --- |
| Publicly accessible application | [https://datastraw-assesment-o3zx.vercel.app/](https://datastraw-assesment-o3zx.vercel.app/) |
| GitHub source and setup instructions | Complete |
| README and `.env.example` files | Complete |
| 3–5 minute demo walkthrough | See [DEMO.md](./DEMO.md) |
| Architecture and approach note | See [APPROACH.md](./APPROACH.md) |
| LinkedIn profile | [https://www.linkedin.com/in/ansh3721/](https://www.linkedin.com/in/ansh3721/) |

## Technical interview answers

### 1. Why PostgreSQL and how are many-to-many relationships modeled?

PostgreSQL is used for transactional scheduling data and strong relational constraints. Neon provides a hosted PostgreSQL service. Many-to-many relationships use explicit join models: `EmployeeBrandProcessAssignment` joins `Employee` to `BrandProcess`, and `BrandProcess` joins `Brand` to `Process`. The join models preserve which employees can cover which combinations and also record extra metadata or constraints without duplicating catalog data.

### 2. How does the scheduling algorithm work?

The generator processes each operational date in the target month. It finds operational brand/process combinations, filters employees by active status, assigned capability, weekly off, approved leave, and explicit availability, and orders candidates by eligible headcount and deterministic tie-breakers. It balances unique worked dates across employees; preferences are soft tie-breakers only. A candidate is blocked from a second brand on the same date, but can be assigned to multiple processes belonging to that same brand.

### 3. How do you guarantee that a generated roster satisfies hard constraints?

Generation applies eligibility constraints and the maximum-one-brand-per-employee rule. The separate validator then rechecks coverage, employee/assignment validity, leave, weekly offs, operating calendars, availability, and incompatible multi-brand assignments. It stores `ERROR` conflicts and `WARNING` conflicts. A roster cannot be published while `ERROR` conflicts remain. Manual draft edits are revalidated, and edits that introduce or worsen hard conflicts require explicit confirmation.

### 4. What happens when a single-resource brand employee takes leave?

Approved leave removes that employee as eligible for the leave dates. The generator records no work for that employee and the validator detects the existing or newly generated staffing gap. The conflict includes the affected brand/process/date and configured backup employee IDs when available. Generation does not silently invent staffing: the manager must assign an eligible backup or revise the requirement.

### 5. How do you avoid incompatible responsibilities?

Actual assignments are compared by brand and date. Multiple processes within one brand are not treated as double-booked because the application creates one employee-day capacity unit and separate process assignments. The validator raises `INCOMPATIBLE_ASSIGNMENT` only when one employee is assigned to multiple different brands on the same date. Employee eligibility is also checked against the exact brand/process assignment.

### 6. How do you handle insufficient employees?

The validator calculates distinct eligible employees assigned to each operational brand/process and compares that count with the applicable coverage rule. Missing coverage rules default to one required employee but produce a hard `COVERAGE_MISSING` conflict until configured. `INSUFFICIENT_STAFFING` conflicts include available configured backup employee IDs and prevent publishing.

### 7. Can you regenerate only the affected part of a roster?

Changes to leave, availability, weekly offs, preferences, assignments, operating calendars, holidays, and coverage rules revalidate only rosters overlapping the changed date range when possible; the full saved roster set is revalidated for configuration changes that affect every date. Draft entries are preserved rather than regenerated automatically. `POST /api/rosters/:id/validate` performs a fresh validation, and manual edits call the validator immediately. Full month regeneration remains a separate, versioned draft operation.

### 8. How would you scale to 100 employees and 100 brands?

The normalized schema already supports indexed employee, brand/process, coverage, leave, availability, and roster lookups. Prisma transactions keep writes consistent. For scale, production work would add pagination and targeted indexes, move expensive validation/generation to a queue, use row/operation limits and bounded conflict payloads, cache stable catalog data, and consider read replicas or partitioning for large roster history. The greedy scheduler should be benchmarked and replaced or supplemented by an optimization step only if monthly runtimes or constraint quality require it.
