const HttpError = require('../utils/httpError');
const { revalidateAll } = require('./rosters.service');

function pageArgs(query) {
  return {
    skip: (query.page - 1) * query.pageSize,
    take: query.pageSize,
  };
}

async function revokeEmployeeSessions(tx, employeeId) {
  const user = await tx.user.findUnique({
    where: { employeeId },
    select: { id: true },
  });
  if (user) {
    await tx.userSession.deleteMany({ where: { userId: user.id } });
  }
}

async function list(prisma, query) {
  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.podId ? { podId: query.podId } : {}),
    ...(query.q ? {
      OR: [
        { firstName: { contains: query.q, mode: 'insensitive' } },
        { lastName: { contains: query.q, mode: 'insensitive' } },
        { employeeCode: { contains: query.q, mode: 'insensitive' } },
        { email: { contains: query.q, mode: 'insensitive' } },
      ],
    } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.employee.findMany({
      where,
      ...pageArgs(query),
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      include: { pod: true, _count: { select: { assignments: true } } },
    }),
    prisma.employee.count({ where }),
  ]);
  return { items, total, pageNumber: query.page, pageSize: query.pageSize };
}

async function get(prisma, id) {
  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      pod: true,
      assignments: {
        include: { brandProcess: { include: { brand: true, process: true } } },
        orderBy: { assignedAt: 'desc' },
      },
      weeklyOffs: { orderBy: { dayOfWeek: 'asc' } },
      preferences: { orderBy: [{ dayOfWeek: 'asc' }, { preference: 'asc' }] },
    },
  });
  if (!employee) {
    throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
  }
  return employee;
}

async function create(prisma, data) {
  return prisma.employee.create({ data, include: { pod: true } });
}

async function update(prisma, id, data) {
  return prisma.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({
      where: { id },
      include: { leadsPod: true },
    });
    if (!employee) {
      throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
    }
    if (
      Object.hasOwn(data, 'podId')
      && employee.leadsPod
      && employee.leadsPod.id !== data.podId
    ) {
      throw new HttpError(
        409,
        'POD_LEAD_MEMBERSHIP_CONFLICT',
        'Remove this employee as pod lead before changing their pod.',
      );
    }
    if (data.status === 'INACTIVE' && employee.leadsPod) {
      await tx.pod.update({
        where: { id: employee.leadsPod.id },
        data: { leadEmployeeId: null },
      });
    }
    if (data.status === 'INACTIVE' && employee.status !== 'INACTIVE') {
      await revokeEmployeeSessions(tx, id);
    }
    if (data.status === 'ACTIVE' && employee.status === 'INACTIVE') {
      await tx.user.updateMany({
        where: { employeeId: id },
        data: { isActive: true },
      });
    }
    const updated = await tx.employee.update({
      where: { id },
      data,
      include: { pod: true },
    });
    if (data.email && data.email !== employee.email) {
      await tx.user.updateMany({
        where: { employeeId: id },
        data: { email: data.email },
      });
    }
    const revalidatedRosters = data.status && data.status !== employee.status
      ? await revalidateAll(tx)
      : [];
    return { employee: updated, revalidatedRosters };
  });
}

async function deactivate(prisma, id) {
  return prisma.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({
      where: { id },
      include: { leadsPod: true },
    });
    if (!employee) {
      throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
    }
    if (employee.leadsPod) {
      await tx.pod.update({
        where: { id: employee.leadsPod.id },
        data: { leadEmployeeId: null },
      });
    }
    if (employee.status !== 'INACTIVE') {
      await revokeEmployeeSessions(tx, id);
    }
    const updated = await tx.employee.update({
      where: { id },
      data: { status: 'INACTIVE' },
      include: { pod: true },
    });
    const revalidatedRosters = employee.status === 'INACTIVE' ? [] : await revalidateAll(tx);
    return { employee: updated, revalidatedRosters };
  });
}

module.exports = { list, get, create, update, deactivate };
