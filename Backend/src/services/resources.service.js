const HttpError = require('../utils/httpError');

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
      orderBy: options.orderBy || { name: 'asc' },
      ...(options.include ? { include: options.include } : {}),
    }),
    prisma[model].count({ where }),
  ]);
  return { items, total, pageNumber: query.page, pageSize: query.pageSize };
}

const podInclude = { lead: true, _count: { select: { employees: true } } };
const brandProcessInclude = {
  brand: true,
  process: true,
  _count: { select: { assignments: true } },
};

async function listPods(prisma, query) {
  const where = query.q
    ? { name: { contains: query.q, mode: 'insensitive' } }
    : {};
  return listPage(prisma, 'pod', where, query, { include: podInclude });
}

async function getPod(prisma, id) {
  const pod = await prisma.pod.findUnique({
    where: { id },
    include: {
      lead: true,
      employees: { orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }] },
    },
  });
  if (!pod) throw new HttpError(404, 'POD_NOT_FOUND', 'Pod was not found.');
  return pod;
}

async function createPod(prisma, data) {
  const { leadEmployeeId, ...podData } = data;
  return prisma.$transaction(async (tx) => {
    let lead = null;
    if (leadEmployeeId) {
      lead = await tx.employee.findUnique({ where: { id: leadEmployeeId } });
      if (!lead) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Pod lead employee was not found.');
      if (lead.podId) {
        throw new HttpError(409, 'POD_LEAD_MEMBERSHIP_CONFLICT', 'Pod lead must not belong to another pod.');
      }
      if (lead.status !== 'ACTIVE') {
        throw new HttpError(409, 'INACTIVE_POD_LEAD', 'An inactive employee cannot be assigned as pod lead.');
      }
    }

    const pod = await tx.pod.create({ data: podData });
    if (!lead) {
      return tx.pod.findUnique({ where: { id: pod.id }, include: podInclude });
    }
    await tx.employee.update({ where: { id: lead.id }, data: { podId: pod.id } });
    return tx.pod.update({
      where: { id: pod.id },
      data: { leadEmployeeId: lead.id },
      include: podInclude,
    });
  });
}

async function updatePod(prisma, id, data) {
  const current = await prisma.pod.findUnique({ where: { id } });
  if (!current) throw new HttpError(404, 'POD_NOT_FOUND', 'Pod was not found.');
  if (data.leadEmployeeId) {
    const employee = await prisma.employee.findUnique({ where: { id: data.leadEmployeeId } });
    if (!employee) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Pod lead employee was not found.');
    if (employee.podId !== id) {
      throw new HttpError(409, 'POD_LEAD_MEMBERSHIP_CONFLICT', 'Pod lead must be a member of this pod.');
    }
    if (employee.status !== 'ACTIVE') {
      throw new HttpError(409, 'INACTIVE_POD_LEAD', 'An inactive employee cannot be assigned as pod lead.');
    }
  }
  return prisma.pod.update({ where: { id }, data, include: podInclude });
}

const listBrands = (prisma, query) => listPage(
  prisma,
  'brand',
  {
    ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
    ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
  },
  query,
  { include: { _count: { select: { processes: true } } } },
);
const listProcesses = (prisma, query) => listPage(
  prisma,
  'process',
  {
    ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
    ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
  },
  query,
  { include: { _count: { select: { brands: true } } } },
);

async function getRecord(prisma, model, id, include, label) {
  const record = await prisma[model].findUnique({
    where: { id },
    ...(include ? { include } : {}),
  });
  if (!record) {
    const codeLabel = label.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    throw new HttpError(404, `${codeLabel}_NOT_FOUND`, `${label} was not found.`);
  }
  return record;
}

async function listBrandProcesses(prisma, query) {
  const filters = [];
  if (query.brandId) filters.push({ brandId: query.brandId });
  if (query.processId) filters.push({ processId: query.processId });
  if (query.q) {
    filters.push({
      OR: [
        { brand: { name: { contains: query.q, mode: 'insensitive' } } },
        { process: { name: { contains: query.q, mode: 'insensitive' } } },
      ],
    });
  }
  const where = filters.length > 0 ? { AND: filters } : {};
  return listPage(prisma, 'brandProcess', where, query, {
    include: brandProcessInclude,
    orderBy: [{ brand: { name: 'asc' } }, { process: { name: 'asc' } }],
  });
}

async function listAssignments(prisma, query) {
  const where = {
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.brandProcessId ? { brandProcessId: query.brandProcessId } : {}),
    ...(query.q ? {
      OR: [
        { employee: { firstName: { contains: query.q, mode: 'insensitive' } } },
        { employee: { lastName: { contains: query.q, mode: 'insensitive' } } },
        { brandProcess: { brand: { name: { contains: query.q, mode: 'insensitive' } } } },
        { brandProcess: { process: { name: { contains: query.q, mode: 'insensitive' } } } },
      ],
    } : {}),
  };
  return listPage(prisma, 'employeeBrandProcessAssignment', where, query, {
    include: {
      employee: true,
      brandProcess: { include: { brand: true, process: true } },
    },
    orderBy: { assignedAt: 'desc' },
  });
}

async function listCoverage(prisma, query) {
  const where = query.brandProcessId ? { brandProcessId: query.brandProcessId } : {};
  return listPage(prisma, 'coverageRequirement', where, query, {
    include: { brandProcess: { include: { brand: true, process: true } } },
    orderBy: [{ brandProcessId: 'asc' }, { dayOfWeek: 'asc' }],
  });
}

async function listCalendarExceptions(prisma, query) {
  const where = {
    ...(query.brandProcessId ? { brandProcessId: query.brandProcessId } : {}),
    ...(query.date ? { date: query.date } : {}),
  };
  return listPage(prisma, 'brandProcessCalendarException', where, query, {
    include: { brandProcess: { include: { brand: true, process: true } } },
    orderBy: { date: 'asc' },
  });
}

async function listHolidays(prisma, query) {
  const where = {};
  if (query.startDate || query.endDate) {
    where.date = {
      ...(query.startDate ? { gte: query.startDate } : {}),
      ...(query.endDate ? { lte: query.endDate } : {}),
    };
  }
  return listPage(prisma, 'publicHoliday', where, query, { orderBy: { date: 'asc' } });
}

function getCalendarSettings(data, current) {
  const defaults = {
    EVERY_DAY: { worksOnSunday: true, worksOnHoliday: true },
    EXCEPT_PUBLIC_HOLIDAYS: { worksOnSunday: true, worksOnHoliday: false },
    SUNDAYS_AND_HOLIDAYS_OFF: { worksOnSunday: false, worksOnHoliday: false },
    CUSTOM: { worksOnSunday: false, worksOnHoliday: false },
  };
  const calendarType = data.calendarType || current?.calendarType || 'SUNDAYS_AND_HOLIDAYS_OFF';
  const changedType = Boolean(current && data.calendarType && data.calendarType !== current.calendarType);
  const fallback = changedType ? defaults[calendarType] : current || defaults[calendarType];
  const settings = {
    calendarType,
    worksOnSunday: data.worksOnSunday ?? fallback.worksOnSunday,
    worksOnHoliday: data.worksOnHoliday ?? fallback.worksOnHoliday,
  };
  if (
    calendarType !== 'CUSTOM'
    && (
      settings.worksOnSunday !== defaults[calendarType].worksOnSunday
      || settings.worksOnHoliday !== defaults[calendarType].worksOnHoliday
    )
  ) {
    throw new HttpError(
      400,
      'INVALID_CALENDAR_CONFIGURATION',
      'Sunday and holiday switches must match the selected calendar type; use CUSTOM for exceptions.',
    );
  }
  return { ...data, ...settings };
}

async function ensureActiveCombination(tx, brandId, processId) {
  const [brand, process] = await Promise.all([
    tx.brand.findUnique({ where: { id: brandId } }),
    tx.process.findUnique({ where: { id: processId } }),
  ]);
  if (!brand) throw new HttpError(404, 'BRAND_NOT_FOUND', 'Brand was not found.');
  if (!process) throw new HttpError(404, 'PROCESS_NOT_FOUND', 'Process was not found.');
  if (!brand.isActive || !process.isActive) {
    throw new HttpError(409, 'INACTIVE_BRAND_PROCESS', 'Only active brands and processes can be configured.');
  }
}

async function createBrandProcess(prisma, data) {
  const normalized = getCalendarSettings(data);
  return prisma.$transaction(async (tx) => {
    await ensureActiveCombination(tx, normalized.brandId, normalized.processId);
    return tx.brandProcess.create({
      data: normalized,
      include: brandProcessInclude,
    });
  });
}

async function updateBrandProcess(prisma, id, data) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.brandProcess.findUnique({ where: { id } });
    if (!current) {
      throw new HttpError(404, 'BRAND_PROCESS_CONFIGURATION_NOT_FOUND', 'Brand-process configuration was not found.');
    }
    const normalized = getCalendarSettings(data, current);
    const brandId = normalized.brandId || current.brandId;
    const processId = normalized.processId || current.processId;
    await ensureActiveCombination(tx, brandId, processId);
    return tx.brandProcess.update({
      where: { id },
      data: normalized,
      include: brandProcessInclude,
    });
  });
}

async function createAssignment(prisma, data) {
  return prisma.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({ where: { id: data.employeeId } });
    if (!employee) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
    if (employee.status !== 'ACTIVE') {
      throw new HttpError(409, 'INACTIVE_EMPLOYEE', 'Assignments can only be created for active employees.');
    }
    const configuration = await tx.brandProcess.findUnique({
      where: { id: data.brandProcessId },
      include: { brand: true, process: true },
    });
    if (!configuration) {
      throw new HttpError(404, 'BRAND_PROCESS_CONFIGURATION_NOT_FOUND', 'Brand-process configuration was not found.');
    }
    if (!configuration.brand.isActive || !configuration.process.isActive) {
      throw new HttpError(409, 'INACTIVE_BRAND_PROCESS', 'Assignments require an active brand and process.');
    }
    return tx.employeeBrandProcessAssignment.create({
      data,
      include: {
        employee: true,
        brandProcess: { include: { brand: true, process: true } },
      },
    });
  });
}

async function updateCoverage(prisma, id, data) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.coverageRequirement.findUnique({ where: { id } });
    if (!current) {
      throw new HttpError(404, 'COVERAGE_REQUIREMENT_NOT_FOUND', 'Coverage requirement was not found.');
    }
    const effectiveFrom = data.effectiveFrom === undefined ? current.effectiveFrom : data.effectiveFrom;
    const effectiveTo = data.effectiveTo === undefined ? current.effectiveTo : data.effectiveTo;
    if (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo) {
      throw new HttpError(400, 'INVALID_COVERAGE_RANGE', 'effectiveTo must be on or after effectiveFrom.');
    }
    return tx.coverageRequirement.update({
      where: { id },
      data,
      include: { brandProcess: { include: { brand: true, process: true } } },
    });
  });
}

async function archive(prisma, model, id, label) {
  return prisma[model].update({
    where: { id },
    data: { isActive: false },
  }).catch((error) => {
    if (error && error.code === 'P2025') {
      throw new HttpError(404, `${label.toUpperCase()}_NOT_FOUND`, `${label} was not found.`);
    }
    throw error;
  });
}

module.exports = {
  listPods,
  getPod,
  createPod,
  updatePod,
  deletePod: (prisma, id) => prisma.pod.delete({ where: { id } }),
  listBrands,
  getBrand: (prisma, id) => getRecord(prisma, 'brand', id, { processes: true }, 'Brand'),
  listProcesses,
  getProcess: (prisma, id) => getRecord(prisma, 'process', id, { brands: true }, 'Process'),
  listBrandProcesses,
  getBrandProcess: (prisma, id) => getRecord(prisma, 'brandProcess', id, {
    ...brandProcessInclude,
    assignments: { include: { employee: true } },
    coverageRules: true,
    exceptions: { orderBy: { date: 'asc' } },
  }, 'Brand-process configuration'),
  listAssignments,
  getAssignment: (prisma, id) => getRecord(prisma, 'employeeBrandProcessAssignment', id, {
    employee: true,
    brandProcess: { include: { brand: true, process: true } },
  }, 'Employee assignment'),
  listCoverage,
  listCalendarExceptions,
  listHolidays,
  createBrand: (prisma, data) => prisma.brand.create({ data }),
  updateBrand: (prisma, id, data) => prisma.brand.update({ where: { id }, data }),
  createProcess: (prisma, data) => prisma.process.create({ data }),
  updateProcess: (prisma, id, data) => prisma.process.update({ where: { id }, data }),
  createBrandProcess,
  updateBrandProcess,
  deleteBrandProcess: (prisma, id) => prisma.brandProcess.delete({ where: { id } }),
  createAssignment,
  deleteAssignment: (prisma, id) => prisma.employeeBrandProcessAssignment.delete({ where: { id } }),
  createCoverage: (prisma, data) => prisma.coverageRequirement.create({
    data,
    include: { brandProcess: { include: { brand: true, process: true } } },
  }),
  getCoverage: (prisma, id) => getRecord(prisma, 'coverageRequirement', id, {
    brandProcess: { include: { brand: true, process: true } },
  }, 'Coverage requirement'),
  updateCoverage,
  deleteCoverage: (prisma, id) => prisma.coverageRequirement.delete({ where: { id } }),
  createCalendarException: (prisma, data) => prisma.brandProcessCalendarException.create({
    data,
    include: { brandProcess: { include: { brand: true, process: true } } },
  }),
  getCalendarException: (prisma, id) => getRecord(prisma, 'brandProcessCalendarException', id, {
    brandProcess: { include: { brand: true, process: true } },
  }, 'Calendar exception'),
  updateCalendarException: (prisma, id, data) => prisma.brandProcessCalendarException.update({
    where: { id },
    data,
    include: { brandProcess: { include: { brand: true, process: true } } },
  }),
  deleteCalendarException: (prisma, id) => prisma.brandProcessCalendarException.delete({ where: { id } }),
  createHoliday: (prisma, data) => prisma.publicHoliday.create({ data }),
  getHoliday: (prisma, id) => getRecord(prisma, 'publicHoliday', id, null, 'Public holiday'),
  updateHoliday: (prisma, id, data) => prisma.publicHoliday.update({ where: { id }, data }),
  deleteHoliday: (prisma, id) => prisma.publicHoliday.delete({ where: { id } }),
  archiveBrand: (prisma, id) => archive(prisma, 'brand', id, 'Brand'),
  archiveProcess: (prisma, id) => archive(prisma, 'process', id, 'Process'),
};
