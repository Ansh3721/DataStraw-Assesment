const asyncHandler = require('../middleware/asyncHandler');
const availability = require('../services/availability.service');
const HttpError = require('../utils/httpError');
const { sendData } = require('../utils/response');

function createEmployeePortalController(prisma) {
  return {
    profile: asyncHandler(async (req, res) => {
      const employee = await prisma.employee.findUnique({
        where: { id: req.auth.user.employeeId },
        select: {
          id: true,
          employeeCode: true,
          pod: { select: { id: true, name: true } },
          assignments: {
            select: {
              brandProcess: {
                select: {
                  brand: { select: { id: true, name: true } },
                  process: { select: { id: true, name: true } },
                },
              },
            },
            orderBy: { assignedAt: 'asc' },
          },
          weeklyOffs: {
            select: { dayOfWeek: true },
            orderBy: { dayOfWeek: 'asc' },
          },
        },
      });
      if (!employee) {
        throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee profile was not found.');
      }

      return sendData(res, {
        id: employee.id,
        employeeCode: employee.employeeCode,
        pod: employee.pod,
        assignments: employee.assignments.map(({ brandProcess }) => ({
          brand: brandProcess.brand,
          process: brandProcess.process,
        })),
        weeklyOffs: employee.weeklyOffs.map(({ dayOfWeek }) => dayOfWeek),
      });
    }),
    schedule: asyncHandler(async (req, res) => {
      const { year, month } = req.validated.query;
      const startDate = new Date(Date.UTC(year, month - 1, 1));
      const endDate = new Date(Date.UTC(year, month, 1));
      const assignments = await prisma.rosterEntry.findMany({
        where: {
          employeeId: req.auth.user.employeeId,
          date: { gte: startDate, lt: endDate },
          roster: { is: { status: 'PUBLISHED' } },
        },
        include: {
          brandProcess: { include: { brand: true, process: true } },
          roster: { select: { year: true, month: true, version: true, publishedAt: true } },
        },
        orderBy: [{ date: 'asc' }, { brandProcess: { brand: { name: 'asc' } } }],
      });
      return sendData(res, assignments);
    }),
    leaves: asyncHandler(async (req, res) => {
      const leaves = await prisma.leaveRequest.findMany({
        where: { employeeId: req.auth.user.employeeId },
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      });
      return sendData(res, leaves);
    }),
    requestLeave: asyncHandler(async (req, res) => sendData(
      res,
      await availability.createLeave(prisma, {
        ...req.validated.body,
        employeeId: req.auth.user.employeeId,
      }),
      201,
    )),
  };
}

module.exports = createEmployeePortalController;
