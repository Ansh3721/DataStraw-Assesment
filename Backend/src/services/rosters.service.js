const HttpError = require('../utils/httpError');
const { generateSchedule } = require('./rosterGenerator');
const { loadMonthContext, loadRosterContext } = require('./rosterContext');
const {
  validateRosterData,
  newlyIntroducedHardConflicts,
} = require('./rosterValidator');
const {
  validateAndStore,
  revalidateDateRange,
  revalidateAll,
} = require('./rosterValidation.service');
const { dateKey } = require('./rosterRules');

async function list(prisma, query) {
  const where = {
    ...(query.year ? { year: query.year } : {}),
    ...(query.month ? { month: query.month } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.roster.findMany({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      orderBy: [{ year: 'desc' }, { month: 'desc' }, { version: 'desc' }],
      include: {
        _count: { select: { entries: true, conflicts: true } },
      },
    }),
    prisma.roster.count({ where }),
  ]);
  return { items, total, pageNumber: query.page, pageSize: query.pageSize };
}

async function get(prisma, id) {
  const roster = await prisma.roster.findUnique({
    where: { id },
    include: {
      entries: {
        include: {
          employee: { include: { pod: true } },
          brandProcess: { include: { brand: true, process: true } },
        },
        orderBy: [{ date: 'asc' }, { employee: { lastName: 'asc' } }],
      },
      conflicts: { orderBy: [{ date: 'asc' }, { severity: 'asc' }] },
    },
  });
  if (!roster) throw new HttpError(404, 'ROSTER_NOT_FOUND', 'Roster was not found.');
  return roster;
}

async function summary(prisma, now = new Date()) {
  const [employees, brands, processes, pods, roster] = await Promise.all([
    prisma.employee.count({ where: { status: 'ACTIVE' } }),
    prisma.brand.count({ where: { isActive: true } }),
    prisma.process.count({ where: { isActive: true } }),
    prisma.pod.count(),
    prisma.roster.findFirst({
      where: { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 },
      orderBy: { version: 'desc' },
      include: { _count: { select: { entries: true, conflicts: true } } },
    }),
  ]);
  return { employees, brands, processes, pods, currentMonthRoster: roster };
}

function validationSummary(report) {
  return {
    isValid: report.isValid,
    errorCount: report.errorCount,
    warningCount: report.warningCount,
    conflicts: report.conflicts,
  };
}

async function generate(prisma, { year, month }) {
  return prisma.$transaction(async (tx) => {
    const previous = await tx.roster.findFirst({
      where: { year, month },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const version = (previous?.version || 0) + 1;
    const rosterInfo = { year, month, version };
    const context = await loadMonthContext(tx, rosterInfo);
    const entries = generateSchedule({ ...context, year, month });
    const roster = await tx.roster.create({
      data: { year, month, version, status: 'DRAFT' },
    });
    if (entries.length > 0) {
      await tx.rosterEntry.createMany({
        data: entries.map((entry) => ({ ...entry, rosterId: roster.id })),
      });
    }
    const validation = await validateAndStore(tx, roster.id);
    const result = await tx.roster.findUnique({
      where: { id: roster.id },
      include: {
        entries: { orderBy: [{ date: 'asc' }, { employeeId: 'asc' }] },
        conflicts: { orderBy: [{ date: 'asc' }, { severity: 'asc' }] },
      },
    });
    return { roster: result, validation };
  });
}

async function validate(prisma, rosterId) {
  return prisma.$transaction((tx) => validateAndStore(tx, rosterId));
}

async function publish(prisma, rosterId) {
  const result = await prisma.$transaction(async (tx) => {
    const roster = await tx.roster.findUnique({ where: { id: rosterId } });
    if (!roster) throw new HttpError(404, 'ROSTER_NOT_FOUND', 'Roster was not found.');
    if (roster.status !== 'DRAFT') {
      throw new HttpError(409, 'ROSTER_NOT_DRAFT', 'Only a draft roster can be published.');
    }
    const report = await validateAndStore(tx, rosterId);
    if (!report.isValid) return { published: false, report };
    const updated = await tx.roster.update({
      where: { id: rosterId },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    return { published: true, roster: updated, report };
  });
  if (!result.published) {
    throw new HttpError(
      409,
      'ROSTER_HAS_HARD_CONFLICTS',
      'Roster cannot be published while hard conflicts remain.',
      validationSummary(result.report),
    );
  }
  return { roster: result.roster, validation: validationSummary(result.report) };
}

function isWithinRosterMonth(date, roster) {
  return date.getUTCFullYear() === roster.year && date.getUTCMonth() + 1 === roster.month;
}

function hasDuplicateEntry(entries, entry) {
  return entries.some((existing) => (
    dateKey(existing.date) === dateKey(entry.date)
  )
    && existing.employeeId === entry.employeeId
    && existing.brandProcessId === entry.brandProcessId);
}

async function mutateDraft(prisma, rosterId, operation, confirmConflicts) {
  return prisma.$transaction(async (tx) => {
    const context = await loadRosterContext(tx, rosterId);
    if (context.roster.status !== 'DRAFT') {
      throw new HttpError(409, 'ROSTER_NOT_DRAFT', 'Only draft rosters can be manually edited.');
    }

    const before = validateRosterData(context);
    const proposedEntries = operation.propose(context.roster.entries, context.roster);
    const after = validateRosterData({
      ...context,
      roster: { ...context.roster, entries: proposedEntries },
    });
    const newHardConflicts = newlyIntroducedHardConflicts(before, after);
    if (newHardConflicts.length > 0 && !confirmConflicts) {
      throw new HttpError(
        409,
        'MANUAL_EDIT_HAS_HARD_CONFLICTS',
        'This edit introduces hard roster conflicts. Review them and resubmit with confirmConflicts=true to keep the edit.',
        { newConflicts: newHardConflicts },
      );
    }

    const entry = await operation.persist(tx, context.roster);
    const validation = await validateAndStore(tx, rosterId);
    return {
      entry,
      validation: validationSummary(validation),
    };
  });
}

async function addEntry(prisma, rosterId, data) {
  const { confirmConflicts, ...entryData } = data;
  const temporary = { ...entryData, id: 'proposed-roster-entry', status: 'WORKING' };
  return mutateDraft(prisma, rosterId, {
    propose(entries, roster) {
      if (!isWithinRosterMonth(entryData.date, roster)) {
        throw new HttpError(400, 'ENTRY_OUTSIDE_ROSTER_MONTH', 'Roster entries must be within the roster month.');
      }
      if (hasDuplicateEntry(entries, entryData)) {
        throw new HttpError(409, 'DUPLICATE_ROSTER_ENTRY', 'This employee is already assigned to this process on that date.');
      }
      return [...entries, temporary];
    },
    persist(tx, roster) {
      return tx.rosterEntry.create({
        data: { ...entryData, rosterId: roster.id },
      });
    },
  }, confirmConflicts);
}

async function updateEntry(prisma, rosterId, entryId, data) {
  const { confirmConflicts, ...changes } = data;
  return mutateDraft(prisma, rosterId, {
    propose(entries, roster) {
      const current = entries.find((entry) => entry.id === entryId);
      if (!current) throw new HttpError(404, 'ROSTER_ENTRY_NOT_FOUND', 'Roster entry was not found.');
      const updated = { ...current, ...changes };
      if (!isWithinRosterMonth(updated.date, roster)) {
        throw new HttpError(400, 'ENTRY_OUTSIDE_ROSTER_MONTH', 'Roster entries must be within the roster month.');
      }
      const rest = entries.filter((entry) => entry.id !== entryId);
      if (hasDuplicateEntry(rest, updated)) {
        throw new HttpError(409, 'DUPLICATE_ROSTER_ENTRY', 'This employee is already assigned to this process on that date.');
      }
      return [...rest, updated];
    },
    persist(tx) {
      return tx.rosterEntry.update({
        where: { id: entryId },
        data: changes,
      });
    },
  }, confirmConflicts);
}

async function removeEntry(prisma, rosterId, entryId, confirmConflicts) {
  return mutateDraft(prisma, rosterId, {
    propose(entries) {
      const remaining = entries.filter((entry) => entry.id !== entryId);
      if (remaining.length === entries.length) {
        throw new HttpError(404, 'ROSTER_ENTRY_NOT_FOUND', 'Roster entry was not found.');
      }
      return remaining;
    },
    persist(tx) {
      return tx.rosterEntry.delete({ where: { id: entryId } });
    },
  }, confirmConflicts);
}

module.exports = {
  list,
  get,
  summary,
  generate,
  validate,
  publish,
  addEntry,
  updateEntry,
  removeEntry,
  revalidateDateRange,
  revalidateAll,
};
