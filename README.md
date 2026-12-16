# Smart Roster Management System

## Current delivery: Phases 1 and 2

The database foundation and a working Express CRUD API are implemented. The deterministic roster generator, reusable roster validation, frontend, authentication, and deployment hardening remain future phases.

### Architecture and implementation plan

The application is planned as a React/Vite client calling a Node/Express REST API. The API will use Prisma to access Neon PostgreSQL; roster generation and validation will remain backend services independent of the UI.

Work is divided into these phases:

1. **Foundation (implemented):** project conventions, Prisma schema, migration, and seed data.
2. **Backend (implemented):** Express app, validated REST routes, CRUD services, centralized errors, and API tests.
3. **Scheduling (next):** deterministic roster generation, coverage/conflict validation, and tested manual edits.
4. **Frontend:** dashboard, configuration pages, availability, roster views, and conflict resolution.
5. **Hardening and deployment:** authentication, end-to-end testing, security review, and deployment.

Roster generation and validation are deliberately not exposed as placeholder actions. They belong to Phase 3.

## Data model

The schema is normalized around these relationships:

- `Pod` has many `Employee` members. Its optional `leadEmployeeId` points to one employee; `Employee.podId` records team membership separately.
- `Brand` and `Process` are connected through `BrandProcess`. That join stores the operating-calendar configuration for that brand/process pair.
- `EmployeeBrandProcessAssignment` connects employees to configured brand/process pairs. One employee can cover multiple processes within a brand; assignments across brands are retained as data, while the future scheduler will prevent simultaneous multi-brand responsibility by default.
- `CoverageRequirement` stores baseline and weekday-specific minimum staffing rules, with optional effective dates. `BrandProcessCalendarException` stores date-specific operating overrides.
- `EmployeeWeeklyOff`, `EmployeeSchedulingPreference`, `EmployeeAvailability`, `LeaveRequest`, and `PublicHoliday` represent distinct sources of availability constraints/preferences rather than combining them into a single schedule field.
- `Roster` is versioned by year, month, and version. `RosterEntry` stores daily employee-to-brand/process work assignments. `RosterConflict` stores validation results with severity, affected date/context, explanation, and a suggested action.

All schedule dates use PostgreSQL `DATE` columns. The seed uses UTC date construction to avoid local-time shifts. Day-of-week values follow JavaScript's convention: Sunday `0` through Saturday `6`.

### Assumptions for the MVP

- An employee can have multiple process assignments under the same brand on one date.
- The later scheduler will permit only one brand per employee per date unless capacity rules are deliberately expanded.
- Approved leave and explicit unavailability block work; pending leave is not treated as approved.
- Roster rows record work assignments. Non-working reasons are kept in availability/leave/weekly-off data and will be composed into the roster view.
- Calendar modes are stored with explicit Sunday/holiday switches so calendar behavior can be applied per brand/process pair.

## Requirements

- Node.js 20 or newer
- npm
- A PostgreSQL database. Neon is the intended hosted option.
- The API currently has no authentication. Do not expose it publicly until manager authentication and authorization are implemented.

## Install and configure

From the repository root:

```powershell
cd Backend
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Set `DATABASE_URL` in `Backend/.env` to the Neon pooled PostgreSQL connection string and `DIRECT_URL` to its direct/unpooled connection string. Do not commit `.env`; it is ignored by git.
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
| Availability and leave | CRUD at `/api/availability` and `/api/leaves`; leave review at `PATCH /api/leaves/:id/review` |
| Public holidays | CRUD at `/api/holidays` |
| Existing rosters | `GET /api/rosters`, `GET /api/rosters/:id` |

List endpoints accept `page` and `pageSize` (maximum 100). Request bodies and query parameters are validated with strict Zod schemas. Employee, brand, and process deactivation is non-destructive; reviewed leave cannot be deleted. Weekly-off/preference replacement and leave review use transactions. Leave approval does not yet revalidate an existing roster; that is part of Phase 3.

The API uses Helmet, a configured CORS allowlist, a 1 MB JSON body limit, generated request IDs, and centralized Prisma/validation error mapping. No credentials or database URLs are sent to the frontend. Authentication is intentionally not faked or included in this phase.

`npm audit --omit=dev` still reports four high-severity advisories in Prisma 6's transitive tooling dependencies; npm's suggested fix is a major Prisma upgrade that requires migrating to the newer PostgreSQL adapter setup. Resolve this before deployment. Zod was upgraded to its patched major release.

## Seed data

The seed is idempotent and uses fictional names/emails. It creates 30 employees across five pods, 20 brands (16 configured as single-resource brands and four with shared staffing), four operational processes, brand/process assignments, multiple calendar modes, coverage rules, weekly offs, public holidays, leave requests, availability exceptions, and a calendar exception. Demo dates are based on the next UTC calendar month.

## Verify Phases 1 and 2

After setting a valid database URL and running the commands above:

1. `npm run db:validate` should report a valid Prisma schema.
2. `npm run db:deploy` should apply the migration successfully.
3. `npm run db:seed` should print the seed completion summary.
4. `npm test` should pass the API validation, error-handling, and calendar configuration tests.
5. `npm run dev` starts the API; `GET /health` checks its database connection.

No sample login exists. Add authentication before deploying this API to a public environment.

## Next steps

Next is Phase 3: deterministic roster generation, roster validation, conflict suggestions, manual edits, and revalidation after employee availability changes.
