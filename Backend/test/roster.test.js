const test = require('node:test');
const assert = require('node:assert/strict');
const { generateSchedule } = require('../src/services/rosterGenerator');
const { validateRosterData, newlyIntroducedHardConflicts } = require('../src/services/rosterValidator');
const { dateKey, monthDates } = require('../src/services/rosterRules');
const rosterService = require('../src/services/rosters.service');
const availabilityService = require('../src/services/availability.service');

function makeEmployee(id, employeeCode = id) {
  return {
    id,
    employeeCode,
    firstName: id,
    status: 'ACTIVE',
    weeklyOffs: [],
    preferences: [],
  };
}

function makeBrandProcess(id, brandId, assignments, minimumStaff = 1, overrides = {}) {
  return {
    id,
    brandId,
    processId: `process-${id}`,
    brand: { id: brandId, name: brandId, isActive: true },
    process: { id: `process-${id}`, code: id, isActive: true },
    worksOnSunday: true,
    worksOnHoliday: true,
    assignments: assignments.map((employeeId) => ({ employeeId })),
    coverageRules: [{
      id: `coverage-${id}`,
      dayOfWeek: null,
      effectiveFrom: null,
      effectiveTo: null,
      minimumStaff,
    }],
    exceptions: [],
    ...overrides,
  };
}

function makeContext({ employees, brandProcesses, year = 2026, month = 1, availability = [], leaves = [], holidays = [], entries = [] }) {
  return {
    roster: { id: 'roster-1', year, month, entries },
    employees,
    brandProcesses,
    availability,
    leaves,
    holidays,
  };
}

function date(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day));
}

test('a single-resource brand is scheduled on every operational day', () => {
  const context = makeContext({
    employees: [makeEmployee('employee-1')],
    brandProcesses: [makeBrandProcess('bp-1', 'brand-1', ['employee-1'])],
  });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });

  assert.equal(entries.length, 31);
  assert.ok(entries.every((entry) => entry.employeeId === 'employee-1'));
});

test('approved leave excludes a single-resource employee from generation', () => {
  const context = makeContext({
    employees: [makeEmployee('employee-1')],
    brandProcesses: [makeBrandProcess('bp-1', 'brand-1', ['employee-1'])],
    leaves: [{
      employeeId: 'employee-1',
      status: 'APPROVED',
      startDate: date(2026, 1, 1),
      endDate: date(2026, 1, 1),
    }],
  });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });

  assert.equal(entries.some((entry) => dateKey(entry.date) === '2026-01-01'), false);
});

test('a multi-employee brand uses the remaining available employee', () => {
  const context = makeContext({
    employees: [makeEmployee('employee-1'), makeEmployee('employee-2')],
    brandProcesses: [makeBrandProcess('bp-1', 'brand-1', ['employee-1', 'employee-2'])],
    availability: [{
      employeeId: 'employee-1',
      date: date(2026, 1, 1),
      status: 'UNAVAILABLE',
    }],
  });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });

  assert.equal(
    entries.find((entry) => dateKey(entry.date) === '2026-01-01').employeeId,
    'employee-2',
  );
});

test('a two-person requirement remains uncovered when only one employee is eligible', () => {
  const context = makeContext({
    employees: [makeEmployee('employee-1')],
    brandProcesses: [makeBrandProcess('bp-1', 'brand-1', ['employee-1'], 2)],
  });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });
  const report = validateRosterData({ ...context, roster: { ...context.roster, entries } });

  assert.equal(entries.filter((entry) => dateKey(entry.date) === '2026-01-01').length, 1);
  assert.ok(report.conflicts.some((conflict) => (
    conflict.type === 'INSUFFICIENT_STAFFING'
    && dateKey(conflict.date) === '2026-01-01'
  )));
  assert.equal(report.isValid, false);
});

test('weekday-specific staffing requirements override the baseline', () => {
  const employees = [makeEmployee('employee-1'), makeEmployee('employee-2')];
  const brandProcess = makeBrandProcess('bp-1', 'brand-1', ['employee-1', 'employee-2'], 1, {
    coverageRules: [
      {
        id: 'baseline',
        dayOfWeek: null,
        effectiveFrom: null,
        effectiveTo: null,
        minimumStaff: 1,
      },
      {
        id: 'monday',
        dayOfWeek: 1,
        effectiveFrom: null,
        effectiveTo: null,
        minimumStaff: 2,
      },
    ],
  });
  const context = makeContext({ employees, brandProcesses: [brandProcess] });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });
  const mondayAssignments = entries.filter((entry) => dateKey(entry.date) === '2026-01-05');

  assert.equal(mondayAssignments.length, 2);
});

test('an employee assigned across brands is not scheduled for both on one date', () => {
  const employees = [makeEmployee('employee-1')];
  const brandProcesses = [
    makeBrandProcess('bp-1', 'brand-1', ['employee-1']),
    makeBrandProcess('bp-2', 'brand-2', ['employee-1']),
  ];
  const context = makeContext({ employees, brandProcesses });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });
  const dateAssignments = entries.filter((entry) => dateKey(entry.date) === '2026-01-05');
  const report = validateRosterData({ ...context, roster: { ...context.roster, entries } });

  assert.equal(dateAssignments.length, 1);
  assert.ok(report.conflicts.some((conflict) => (
    conflict.type === 'INSUFFICIENT_STAFFING'
    && dateKey(conflict.date) === '2026-01-05'
  )));
});

test('Sunday-operating brand-processes receive Sunday assignments', () => {
  const context = makeContext({
    employees: [makeEmployee('employee-1')],
    brandProcesses: [makeBrandProcess('bp-1', 'brand-1', ['employee-1'])],
  });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });

  assert.ok(entries.some((entry) => dateKey(entry.date) === '2026-01-04'));
});

test('a process closed on public holidays is not assigned on a holiday', () => {
  const context = makeContext({
    employees: [makeEmployee('employee-1')],
    brandProcesses: [makeBrandProcess('bp-1', 'brand-1', ['employee-1'], 1, {
      worksOnHoliday: false,
    })],
    holidays: [{ date: date(2026, 1, 1), name: 'Test Holiday' }],
  });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 });

  assert.equal(entries.some((entry) => dateKey(entry.date) === '2026-01-01'), false);
});

test('validator detects incompatible simultaneous brand assignments', () => {
  const employees = [makeEmployee('employee-1')];
  const brandProcesses = [
    makeBrandProcess('bp-1', 'brand-1', ['employee-1']),
    makeBrandProcess('bp-2', 'brand-2', ['employee-1']),
  ];
  const entries = brandProcesses.map((brandProcess, index) => ({
    id: `entry-${index}`,
    date: date(2026, 1, 5),
    employeeId: 'employee-1',
    brandProcessId: brandProcess.id,
  }));
  const report = validateRosterData(makeContext({ employees, brandProcesses, entries }));

  assert.ok(report.conflicts.some((conflict) => conflict.type === 'INCOMPATIBLE_ASSIGNMENT'));
});

test('removing a required roster entry is reported as a new hard conflict', () => {
  const employee = makeEmployee('employee-1');
  const brandProcess = makeBrandProcess('bp-1', 'brand-1', ['employee-1']);
  const entry = {
    id: 'entry-1',
    date: date(2026, 1, 1),
    employeeId: 'employee-1',
    brandProcessId: 'bp-1',
  };
  const context = makeContext({ employees: [employee], brandProcesses: [brandProcess], entries: [entry] });
  const before = validateRosterData(context);
  const after = validateRosterData({ ...context, roster: { ...context.roster, entries: [] } });
  const newConflicts = newlyIntroducedHardConflicts(before, after);

  assert.ok(newConflicts.some((conflict) => conflict.type === 'INSUFFICIENT_STAFFING'));
});

test('manual confirmation is still required when an existing coverage gap gets worse', () => {
  const context = makeContext({
    employees: [makeEmployee('employee-1')],
    brandProcesses: [makeBrandProcess('bp-1', 'brand-1', ['employee-1'], 2)],
    entries: [{
      id: 'entry-1',
      date: date(2026, 1, 1),
      employeeId: 'employee-1',
      brandProcessId: 'bp-1',
    }],
  });
  const before = validateRosterData(context);
  const after = validateRosterData({
    ...context,
    roster: { ...context.roster, entries: [] },
  });

  assert.ok(newlyIntroducedHardConflicts(before, after).some((conflict) => (
    conflict.type === 'INSUFFICIENT_STAFFING'
  )));
});

function makeTransactionalRosterPrisma(context) {
  const entries = context.roster.entries;
  const roster = { status: 'DRAFT', ...context.roster };
  const tx = {
    roster: {
      findUnique: async () => ({ ...roster, entries: [...entries] }),
    },
    employee: { findMany: async () => context.employees },
    brandProcess: { findMany: async () => context.brandProcesses },
    employeeAvailability: { findMany: async () => context.availability },
    leaveRequest: { findMany: async () => context.leaves },
    publicHoliday: { findMany: async () => context.holidays },
    rosterEntry: {
      delete: async ({ where }) => {
        const index = entries.findIndex((entry) => entry.id === where.id);
        const [deleted] = entries.splice(index, 1);
        return deleted;
      },
    },
    rosterConflict: {
      deleteMany: async () => ({ count: 0 }),
      createMany: async ({ data }) => ({ count: data.length }),
    },
  };
  return {
    $transaction: (callback) => callback(tx),
  };
}

test('manual roster deletion requires explicit confirmation when it creates a hard conflict', async () => {
  const employee = makeEmployee('employee-1');
  const brandProcess = makeBrandProcess('bp-1', 'brand-1', ['employee-1']);
  const generated = generateSchedule({
    year: 2026,
    month: 1,
    employees: [employee],
    brandProcesses: [brandProcess],
    availability: [],
    leaves: [],
    holidays: [],
  });
  const entries = generated.map((entry, index) => ({ ...entry, id: `entry-${index}` }));
  const context = makeContext({
    employees: [employee],
    brandProcesses: [brandProcess],
    entries,
  });
  const prisma = makeTransactionalRosterPrisma(context);

  await assert.rejects(
    rosterService.removeEntry(prisma, 'roster-1', 'entry-0', false),
    (error) => (
      error.status === 409
      && error.code === 'MANUAL_EDIT_HAS_HARD_CONFLICTS'
      && error.details.newConflicts.some((conflict) => conflict.type === 'INSUFFICIENT_STAFFING')
    ),
  );
  assert.equal(entries.length, 31);

  const result = await rosterService.removeEntry(prisma, 'roster-1', 'entry-0', true);
  assert.equal(entries.length, 30);
  assert.equal(result.validation.isValid, false);
  assert.ok(result.validation.errorCount > 0);
});

test('revalidation after approved leave flags the existing assignment and coverage gap', () => {
  const employee = makeEmployee('employee-1');
  const brandProcess = makeBrandProcess('bp-1', 'brand-1', ['employee-1']);
  const context = makeContext({ employees: [employee], brandProcesses: [brandProcess] });
  const entries = generateSchedule({ ...context, year: 2026, month: 1 })
    .map((entry, index) => ({ ...entry, id: `entry-${index}` }));
  context.roster.entries = entries;
  const before = validateRosterData(context);
  const after = validateRosterData({
    ...context,
    leaves: [{
      employeeId: 'employee-1',
      status: 'APPROVED',
      startDate: date(2026, 1, 6),
      endDate: date(2026, 1, 6),
    }],
  });

  assert.equal(before.isValid, true);
  assert.ok(after.conflicts.some((conflict) => conflict.type === 'APPROVED_LEAVE'));
  assert.ok(after.conflicts.some((conflict) => conflict.type === 'INSUFFICIENT_STAFFING'));
});

test('coverage gaps include available configured backup employee IDs', () => {
  const employees = [makeEmployee('employee-1'), makeEmployee('employee-2')];
  const brandProcess = makeBrandProcess('bp-1', 'brand-1', ['employee-1', 'employee-2']);
  const report = validateRosterData(makeContext({
    employees,
    brandProcesses: [brandProcess],
    entries: [{
      id: 'entry-1',
      date: date(2026, 1, 6),
      employeeId: 'employee-1',
      brandProcessId: 'bp-1',
    }],
    leaves: [{
      employeeId: 'employee-1',
      status: 'APPROVED',
      startDate: date(2026, 1, 6),
      endDate: date(2026, 1, 6),
    }],
  }));
  const coverageGap = report.conflicts.find((conflict) => (
    conflict.type === 'INSUFFICIENT_STAFFING' && dateKey(conflict.date) === '2026-01-06'
  ));

  assert.deepEqual(coverageGap.suggestedEmployeeIds, ['employee-2']);
});

test('approving leave automatically revalidates overlapping stored rosters', async () => {
  const employee = makeEmployee('employee-1');
  const brandProcess = makeBrandProcess('bp-1', 'brand-1', ['employee-1']);
  const generated = generateSchedule({
    year: 2026,
    month: 1,
    employees: [employee],
    brandProcesses: [brandProcess],
    availability: [],
    leaves: [],
    holidays: [],
  });
  const entries = generated.map((entry, index) => ({ ...entry, id: `entry-${index}` }));
  const context = makeContext({ employees: [employee], brandProcesses: [brandProcess], entries });
  const pendingLeave = {
    id: 'leave-1',
    employeeId: employee.id,
    status: 'PENDING',
    startDate: date(2026, 1, 6),
    endDate: date(2026, 1, 6),
  };
  const tx = {
    leaveRequest: {
      updateMany: async ({ data }) => {
        pendingLeave.status = data.status;
        pendingLeave.reviewedAt = data.reviewedAt;
        return { count: 1 };
      },
      findUnique: async () => ({ ...pendingLeave, employee }),
      findMany: async () => (pendingLeave.status === 'APPROVED' ? [pendingLeave] : []),
    },
    roster: {
      findMany: async () => [{ id: 'roster-1' }],
      findUnique: async () => ({ ...context.roster, status: 'DRAFT', entries }),
    },
    employee: { findMany: async () => context.employees },
    brandProcess: { findMany: async () => context.brandProcesses },
    employeeAvailability: { findMany: async () => [] },
    publicHoliday: { findMany: async () => [] },
    rosterConflict: {
      deleteMany: async () => ({ count: 0 }),
      createMany: async ({ data }) => ({ count: data.length }),
    },
  };
  const prisma = { $transaction: (callback) => callback(tx) };
  prisma.roster = { findMany: async () => [{ id: 'roster-1' }] };

  const result = await availabilityService.reviewLeave(prisma, pendingLeave.id, 'APPROVED');

  assert.equal(result.leave.status, 'APPROVED');
  assert.equal(result.revalidatedRosters.length, 1);
  assert.ok(result.revalidatedRosters[0].errorCount > 0);
  assert.ok(result.revalidatedRosters[0].conflicts.some((conflict) => (
    conflict.type === 'APPROVED_LEAVE'
  )));
});

test('cancelling approved leave refreshes roster conflicts and restores eligibility', async () => {
  const employee = makeEmployee('employee-1');
  const brandProcess = makeBrandProcess('bp-1', 'brand-1', ['employee-1']);
  const entries = generateSchedule({
    year: 2026,
    month: 1,
    employees: [employee],
    brandProcesses: [brandProcess],
    availability: [],
    leaves: [],
    holidays: [],
  }).map((entry, index) => ({ ...entry, id: `entry-${index}` }));
  const leave = {
    id: 'leave-1',
    employeeId: employee.id,
    status: 'APPROVED',
    startDate: date(2026, 1, 6),
    endDate: date(2026, 1, 6),
  };
  const context = makeContext({
    employees: [employee],
    brandProcesses: [brandProcess],
    entries,
  });
  const tx = {
    leaveRequest: {
      updateMany: async ({ data }) => {
        Object.assign(leave, data);
        return { count: 1 };
      },
      findUnique: async () => ({ ...leave, employee }),
      findMany: async () => (leave.status === 'APPROVED' ? [leave] : []),
    },
    roster: {
      findUnique: async () => ({ ...context.roster, status: 'DRAFT', entries }),
    },
    employee: { findMany: async () => context.employees },
    brandProcess: { findMany: async () => context.brandProcesses },
    employeeAvailability: { findMany: async () => [] },
    publicHoliday: { findMany: async () => [] },
    rosterConflict: {
      deleteMany: async () => ({ count: 0 }),
      createMany: async ({ data }) => ({ count: data.length }),
    },
  };
  const prisma = {
    $transaction: (callback) => callback(tx),
    roster: { findMany: async () => [{ id: 'roster-1' }] },
  };

  const result = await availabilityService.cancelApprovedLeave(
    prisma,
    leave.id,
    'Please coordinate a new date.',
  );

  assert.equal(result.leave.status, 'CANCELLED');
  assert.equal(result.leave.cancellationMessage, 'Please coordinate a new date.');
  assert.equal(result.revalidatedRosters.length, 1);
  assert.equal(result.revalidatedRosters[0].errorCount, 0);
});

test('February month boundaries handle leap and common years', () => {
  const leapYearDates = monthDates(2024, 2);
  const commonYearDates = monthDates(2025, 2);

  assert.equal(leapYearDates.length, 29);
  assert.equal(commonYearDates.length, 28);
  assert.equal(dateKey(leapYearDates[28]), '2024-02-29');
});
