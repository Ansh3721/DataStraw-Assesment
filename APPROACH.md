# Architecture and Approach

## Architecture

The application is split into a React/Vite frontend and an Express REST backend. PostgreSQL is the system of record, accessed through Prisma, and Neon is used for hosted development and production database operations.

- The frontend provides manager planning tools and an employee self-service portal.
- Express routes validate request data with Zod and apply centralized authentication and error handling.
- Prisma manages catalog, roster, leave, availability, authentication, and session persistence.
- The scheduling generator and conflict validator are separate backend services.
- Vercel serves the frontend and backend through the same project and exposes the backend at `/api/*`.

## Important decisions

### Separate operating and personal calendars

`BrandProcess` owns operating-calendar settings and date exceptions. Employee data owns weekly offs, preferences, availability exceptions, and leave. This prevents a brand holiday or Sunday policy from being confused with an employee's personal working schedule.

### Many-to-many design

`EmployeeBrandProcessAssignment` is an explicit join table for employees and exact brand/process combinations. `CoverageRequirement` belongs to a brand/process and defines the minimum eligible staffing count. `RosterEntry` represents an employee working one process for one brand on one date.

### Multiple processes are not duplicate capacity

One employee can cover CS, ACC, and NDR for the same brand on a date. The generator tracks a distinct employee once in daily workload and does not count multiple process assignments as separate employee capacity. The validator counts distinct employees for each process and separately prohibits one employee from working multiple brands on the same date.

### Deterministic scheduling

The generator balances unique work dates, favors preferred working days, avoids preferred weekly-off days, and breaks ties with stable employee identifiers. Its deterministic ordering makes results reproducible for the same input data.

### Automation and human control

The system automates candidate filtering, draft generation, revalidation, conflict grouping, and backup suggestions. It does not auto-publish a roster or silently hide a coverage conflict. Publishing is blocked until hard conflicts are resolved or configuration is corrected. Manual draft changes also revalidate immediately and require explicit confirmation if they introduce or worsen a hard conflict.

### Security

Passwords use Node's scrypt implementation. Sessions use opaque random tokens stored only as SHA-256 hashes. Session cookies are `HttpOnly`, `SameSite=Strict`, and `Secure` in production. Employee APIs derive the employee identity from the session and do not accept another employee identity in the request body.
