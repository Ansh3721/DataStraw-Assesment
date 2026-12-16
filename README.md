# Smart Roster Management System

## Phase 1: project setup and database foundation

This repository currently contains the first implementation phase only: a Prisma/PostgreSQL data model and repeatable fictional seed data. Backend APIs, the scheduling engine, validation services, and frontend pages are intentionally not part of this phase.

### Architecture and implementation plan

The application is planned as a React/Vite client calling a Node/Express REST API. The API will use Prisma to access Neon PostgreSQL; roster generation and validation will remain backend services independent of the UI.

Work is divided into these phases:

1. **Foundation (implemented now):** project conventions, Prisma schema, migration, and seed data.
2. **Backend:** configuration, API routes/controllers, CRUD services, and validation/error handling.
3. **Scheduling:** deterministic roster generation, coverage/conflict validation, and tested manual edits.
4. **Frontend:** dashboard, configuration pages, availability, roster views, and conflict resolution.
5. **Hardening and deployment:** end-to-end testing, security review, environment configuration, and deployment documentation.

The requested assignment asks to stop after Phase 1 and wait for confirmation before moving on.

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
```

For local schema iteration after Phase 1, use `npm run db:migrate` to create/apply a development migration. Use `npm run db:studio` to inspect the records.

## Seed data

The seed is idempotent and uses fictional names/emails. It creates 30 employees across five pods, 20 brands (16 configured as single-resource brands and four with shared staffing), four operational processes, brand/process assignments, multiple calendar modes, coverage rules, weekly offs, public holidays, leave requests, availability exceptions, and a calendar exception. Demo dates are based on the next UTC calendar month.

## Verify Phase 1

After setting a valid database URL and running the commands above:

1. `npm run db:validate` should report a valid Prisma schema.
2. `npm run db:deploy` should apply the migration successfully.
3. `npm run db:seed` should print the seed completion summary.
4. `npm run db:studio` should show the seeded entities and relationships.

No sample login exists yet because authentication/API work is outside Phase 1.

## Next steps

Wait for confirmation before implementing Phase 2. Known later work includes backend CRUD and validation, deterministic roster generation, API-level tests, React pages, authentication decision, and deployment setup.
