const HttpError = require('../utils/httpError');
const { revalidateAll, revalidateDateRange } = require('./rosters.service');

function pageArgs(query) {
  return {
    skip: (query.page - 1) * query.pageSize,
    take: query.pageSize,
  };
}

async function listPage(prisma, model, where, query, options = {}) {
  const [items, total] = await prisma.$transaction([
    prisma[model].findMany({
      where,
      ...pageArgs(query),
      orderBy: options.orderBy || { createdAt: 'desc' },
      ...(options.include ? { include: options.include } : {}),
    }),
    prisma[model].count({ where }),
  ]);
  return { items, total, pageNumber: query.page, pageSize: query.pageSize };
}

async function listAvailability(prisma, query) {
  const where = {
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.startDate || query.endDate ? {
      date: {
        ...(query.startDate ? { gte: query.startDate } : {}),
        ...(query.endDate ? { lte: query.endDate } : {}),
      },
    } : {}),
  };
  return listPage(prisma, 'employeeAvailability', where, query, {
    include: { employee: true },
    orderBy: [{ date: 'asc' }, { employeeId: 'asc' }],
  });
}

async function createAvailability(prisma, data) {
  const { record, created } = await prisma.$transaction(async (tx) => {
    const where = {
      employeeId_date: { employeeId: data.employeeId, date: data.date },
    };
    const existing = await tx.employeeAvailability.findUnique({
      where,
      select: { id: true },
    });
    const availability = await tx.employeeAvailability.upsert({
      where,
      create: data,
      update: { status: data.status, note: data.note },
      include: { employee: true },
    });
    return { record: availability, created: !existing };
  });
  const revalidatedRosters = await revalidateAvailability(prisma, record.date, record.date);
  return { availability: record, revalidatedRosters, created };
}

async function getAvailability(prisma, id) {
  const record = await prisma.employeeAvailability.findUnique({
    where: { id },
    include: { employee: true },
  });
  if (!record) throw new HttpError(404, 'AVAILABILITY_NOT_FOUND', 'Availability record was not found.');
  return record;
}

async function updateAvailability(prisma, id, data) {
  const { record, startDate, endDate } = await prisma.$transaction(async (tx) => {
    const current = await tx.employeeAvailability.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, 'AVAILABILITY_NOT_FOUND', 'Availability record was not found.');
    const record = await tx.employeeAvailability.update({
      where: { id },
      data,
      include: { employee: true },
    });
    const startDate = current.date < record.date ? current.date : record.date;
    const endDate = current.date > record.date ? current.date : record.date;
    return { record, startDate, endDate };
  });
  const revalidatedRosters = await revalidateAvailability(prisma, startDate, endDate);
  return { availability: record, revalidatedRosters };
}

async function deleteAvailability(prisma, id) {
  const record = await prisma.$transaction(async (tx) => {
    const current = await tx.employeeAvailability.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, 'AVAILABILITY_NOT_FOUND', 'Availability record was not found.');
    return tx.employeeAvailability.delete({ where: { id } });
  });
  const revalidatedRosters = await revalidateAvailability(prisma, record.date, record.date);
  return { availability: record, revalidatedRosters };
}

async function revalidateAvailability(prisma, startDate, endDate) {
  try {
    return await revalidateDateRange(prisma, startDate, endDate);
  } catch (error) {
    throw new HttpError(
      503,
      'AVAILABILITY_SAVED_VALIDATION_FAILED',
      'Availability was saved, but roster validation could not be refreshed. Re-run roster validation before publishing.',
      undefined,
      { cause: error },
    );
  }
}

async function listLeaves(prisma, query) {
  const where = {
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  return listPage(prisma, 'leaveRequest', where, query, {
    include: { employee: { include: { pod: true } } },
    orderBy: [{ startDate: 'asc' }, { createdAt: 'desc' }],
  });
}

async function getLeave(prisma, id) {
  const leave = await prisma.leaveRequest.findUnique({
    where: { id },
    include: { employee: { include: { pod: true } } },
  });
  if (!leave) throw new HttpError(404, 'LEAVE_NOT_FOUND', 'Leave request was not found.');
  return leave;
}

async function createLeave(prisma, data) {
  return prisma.leaveRequest.create({
    data,
    include: { employee: { include: { pod: true } } },
  });
}

async function updatePendingLeave(prisma, id, data) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.leaveRequest.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, 'LEAVE_NOT_FOUND', 'Leave request was not found.');
    if (current.status !== 'PENDING') {
      throw new HttpError(409, 'LEAVE_ALREADY_REVIEWED', 'Only pending leave requests can be edited.');
    }
    const startDate = data.startDate || current.startDate;
    const endDate = data.endDate || current.endDate;
    if (startDate > endDate) {
      throw new HttpError(400, 'INVALID_LEAVE_RANGE', 'endDate must be on or after startDate.');
    }
    const result = await tx.leaveRequest.updateMany({
      where: { id, status: 'PENDING' },
      data,
    });
    if (result.count === 0) {
      const current = await tx.leaveRequest.findUnique({ where: { id } });
      if (!current) throw new HttpError(404, 'LEAVE_NOT_FOUND', 'Leave request was not found.');
      throw new HttpError(409, 'LEAVE_ALREADY_REVIEWED', 'Only pending leave requests can be edited.');
    }
    return tx.leaveRequest.findUnique({
      where: { id },
      include: { employee: { include: { pod: true } } },
    });
  });
}

async function reviewLeave(prisma, id, status) {
  const leave = await prisma.$transaction(async (tx) => {
    const result = await tx.leaveRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, reviewedAt: new Date() },
    });
    if (result.count === 0) {
      const current = await tx.leaveRequest.findUnique({ where: { id } });
      if (!current) throw new HttpError(404, 'LEAVE_NOT_FOUND', 'Leave request was not found.');
      throw new HttpError(409, 'LEAVE_ALREADY_REVIEWED', 'This leave request has already been reviewed.');
    }
    const leave = await tx.leaveRequest.findUnique({
      where: { id },
      include: { employee: { include: { pod: true } } },
    });
    return leave;
  });
  const revalidatedRosters = status === 'APPROVED'
    ? await revalidateLeaveRosters(prisma, leave, 'approved')
    : [];
  return { leave, revalidatedRosters };
}

async function cancelApprovedLeave(prisma, id, message) {
  const leave = await prisma.$transaction(async (tx) => {
    const result = await tx.leaveRequest.updateMany({
      where: { id, status: 'APPROVED' },
      data: {
        status: 'CANCELLED',
        cancellationMessage: message || null,
        cancelledAt: new Date(),
      },
    });
    if (result.count === 0) {
      const current = await tx.leaveRequest.findUnique({ where: { id } });
      if (!current) throw new HttpError(404, 'LEAVE_NOT_FOUND', 'Leave request was not found.');
      throw new HttpError(409, 'LEAVE_NOT_APPROVED', 'Only an approved leave request can be cancelled.');
    }
    return tx.leaveRequest.findUnique({
      where: { id },
      include: { employee: { include: { pod: true } } },
    });
  });
  const revalidatedRosters = await revalidateLeaveRosters(prisma, leave, 'cancelled');
  return { leave, revalidatedRosters };
}

async function revalidateLeaveRosters(prisma, leave, action) {
  try {
    return await revalidateDateRange(prisma, leave.startDate, leave.endDate);
  } catch (error) {
    throw new HttpError(
      503,
      'LEAVE_SAVED_VALIDATION_FAILED',
      `Leave was ${action}, but roster validation could not be refreshed. Re-run roster validation before publishing.`,
      undefined,
      { cause: error },
    );
  }
}

async function deletePendingLeave(prisma, id) {
  return prisma.$transaction(async (tx) => {
    const leave = await tx.leaveRequest.findUnique({ where: { id } });
    if (!leave) throw new HttpError(404, 'LEAVE_NOT_FOUND', 'Leave request was not found.');
    if (leave.status !== 'PENDING') {
      throw new HttpError(409, 'LEAVE_ALREADY_REVIEWED', 'Reviewed leave requests cannot be deleted.');
    }
    return tx.leaveRequest.delete({ where: { id } });
  });
}

async function replaceWeeklyOffs(prisma, employeeId, daysOfWeek) {
  return prisma.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
    await tx.employeeWeeklyOff.deleteMany({ where: { employeeId } });
    if (daysOfWeek.length > 0) {
      await tx.employeeWeeklyOff.createMany({
        data: daysOfWeek.map((dayOfWeek) => ({ employeeId, dayOfWeek })),
      });
    }
    const weeklyOffs = await tx.employeeWeeklyOff.findMany({
      where: { employeeId },
      orderBy: { dayOfWeek: 'asc' },
    });
    const revalidatedRosters = await revalidateAll(tx);
    return { weeklyOffs, revalidatedRosters };
  });
}

async function replacePreferences(prisma, employeeId, preferences) {
  return prisma.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
    await tx.employeeSchedulingPreference.deleteMany({ where: { employeeId } });
    if (preferences.length > 0) {
      await tx.employeeSchedulingPreference.createMany({
        data: preferences.map((preference) => ({ ...preference, employeeId })),
      });
    }
    const result = await tx.employeeSchedulingPreference.findMany({
      where: { employeeId },
      orderBy: [{ dayOfWeek: 'asc' }, { preference: 'asc' }],
    });
    const revalidatedRosters = await revalidateAll(tx);
    return { preferences: result, revalidatedRosters };
  });
}

async function getWeeklyOffs(prisma, employeeId) {
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
  if (!employee) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
  return prisma.employeeWeeklyOff.findMany({
    where: { employeeId },
    orderBy: { dayOfWeek: 'asc' },
  });
}

async function getPreferences(prisma, employeeId) {
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
  if (!employee) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
  return prisma.employeeSchedulingPreference.findMany({
    where: { employeeId },
    orderBy: [{ dayOfWeek: 'asc' }, { preference: 'asc' }],
  });
}

module.exports = {
  listAvailability,
  createAvailability,
  getAvailability,
  updateAvailability,
  deleteAvailability,
  listLeaves,
  getLeave,
  createLeave,
  updatePendingLeave,
  reviewLeave,
  cancelApprovedLeave,
  deletePendingLeave,
  replaceWeeklyOffs,
  replacePreferences,
  getWeeklyOffs,
  getPreferences,
};
