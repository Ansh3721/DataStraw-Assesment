const { loadRosterContext } = require('./rosterContext');
const { validateRosterData } = require('./rosterValidator');

async function validateAndStore(prisma, rosterId) {
  const context = await loadRosterContext(prisma, rosterId);
  const report = validateRosterData(context);
  await prisma.rosterConflict.deleteMany({ where: { rosterId } });
  if (report.conflicts.length > 0) {
    await prisma.rosterConflict.createMany({ data: report.conflicts });
  }
  return {
    rosterId,
    isValid: report.isValid,
    errorCount: report.errorCount,
    warningCount: report.warningCount,
    conflicts: report.conflicts,
  };
}

function monthFilters(startDate, endDate) {
  const start = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1));
  const end = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1));
  const months = [];
  for (const cursor = start; cursor <= end; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
    months.push({ year: cursor.getUTCFullYear(), month: cursor.getUTCMonth() + 1 });
  }
  return months;
}

async function revalidateDateRange(prisma, startDate, endDate) {
  const periods = monthFilters(startDate, endDate);
  const rosters = await prisma.roster.findMany({
    where: { OR: periods },
    select: { id: true },
  });
  const impacts = [];
  for (const roster of rosters) {
    const impact = typeof prisma.$transaction === 'function'
      ? await prisma.$transaction((tx) => validateAndStore(tx, roster.id))
      : await validateAndStore(prisma, roster.id);
    impacts.push(impact);
  }
  return impacts;
}

async function revalidateAll(prisma) {
  const rosters = await prisma.roster.findMany({ select: { id: true } });
  const impacts = [];
  for (const roster of rosters) {
    impacts.push(await validateAndStore(prisma, roster.id));
  }
  return impacts;
}

module.exports = { validateAndStore, revalidateDateRange, revalidateAll };
