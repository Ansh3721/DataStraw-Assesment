const HttpError = require('../utils/httpError');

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

module.exports = { list, get, summary };
