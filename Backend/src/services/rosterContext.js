const HttpError = require('../utils/httpError');
const { monthRange } = require('./rosterRules');

async function loadMonthContext(prisma, roster, entries = []) {
  const range = monthRange(roster.year, roster.month);

  const [employees, brandProcesses, availability, leaves, holidays] = await Promise.all([
    prisma.employee.findMany({
      include: { weeklyOffs: true, preferences: true },
    }),
    prisma.brandProcess.findMany({
      include: {
        brand: true,
        process: true,
        assignments: true,
        coverageRules: true,
        exceptions: {
          where: { date: { gte: range.start, lte: range.end } },
        },
      },
    }),
    prisma.employeeAvailability.findMany({
      where: { date: { gte: range.start, lte: range.end } },
    }),
    prisma.leaveRequest.findMany({
      where: {
        status: 'APPROVED',
        startDate: { lte: range.end },
        endDate: { gte: range.start },
      },
    }),
    prisma.publicHoliday.findMany({
      where: { date: { gte: range.start, lte: range.end } },
    }),
  ]);
  return {
    roster: { ...roster, entries },
    employees,
    brandProcesses,
    availability,
    leaves,
    holidays,
  };
}

async function loadRosterContext(prisma, rosterId) {
  const roster = await prisma.roster.findUnique({
    where: { id: rosterId },
    include: { entries: { orderBy: [{ date: 'asc' }, { employeeId: 'asc' }] } },
  });
  if (!roster) throw new HttpError(404, 'ROSTER_NOT_FOUND', 'Roster was not found.');
  const { entries, ...rosterDetails } = roster;
  return loadMonthContext(prisma, rosterDetails, entries);
}

module.exports = { loadMonthContext, loadRosterContext };
