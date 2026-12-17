# 3–5 Minute Demo Walkthrough

## Before recording

1. Start the backend and frontend using the README setup instructions.
2. Confirm `/api/health` reports the database is connected.
3. Sign in to the manager workspace.
4. Use the fictional seeded data and the next UTC calendar month.

## Recording script

### 0:00–0:45 — Manager dashboard

- Show the dashboard summary and explain the pods, employees, brands, processes, and current month.
- Open the team directory and show employee search and account provisioning.

### 0:45–1:30 — Scheduling configuration

- Open roster planning and explain the monthly draft.
- Demonstrate the brand/process operating calendar and coverage requirement.
- Generate a draft and show that the operation creates a versioned draft rather than overwriting an existing roster.

### 1:30–2:30 — Conflicts and guarded edits

- Open conflict review and explain the difference between hard `ERROR` conflicts and soft `WARNING` conflicts.
- Select a conflict and show the affected date, process, and backup suggestions.
- Make a draft-only manual edit or explain the guarded confirmation behavior if no safe edit is available.

### 2:30–3:15 — Publishing and employee experience

- Validate the draft, then publish only if hard conflicts are clear.
- Sign out of the manager account.
- Sign in as an employee and show the employee's published schedule and own leave requests.
- Submit a leave request and explain that it remains pending until manager review.

### 3:15–4:00 — Architecture and close

- Briefly show the README, Prisma schema, and API route structure.
- Explain that operating calendars are separate from employee leave, weekly-off, availability, and preference data.
- Close with the deployed URL and key future improvements.
