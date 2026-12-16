const asyncHandler = require('../middleware/asyncHandler');
const availability = require('../services/availability.service');
const { sendData } = require('../utils/response');

function createEmployeePortalController(prisma) {
  return {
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
