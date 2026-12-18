const asyncHandler = require('../middleware/asyncHandler');
const availability = require('../services/availability.service');
const { sendData, sendPage } = require('../utils/response');

function createAvailabilityController(prisma) {
  return {
    listAvailability: asyncHandler(async (req, res) => sendPage(
      res,
      await availability.listAvailability(prisma, req.validated.query),
    )),
    createAvailability: asyncHandler(async (req, res) => {
      const result = await availability.createAvailability(prisma, req.validated.body);
      return sendData(res, result, result.created ? 201 : 200);
    }),
    getAvailability: asyncHandler(async (req, res) => sendData(
      res,
      await availability.getAvailability(prisma, req.validated.params.id),
    )),
    updateAvailability: asyncHandler(async (req, res) => sendData(
      res,
      await availability.updateAvailability(
        prisma,
        req.validated.params.id,
        req.validated.body,
      ),
    )),
    deleteAvailability: asyncHandler(async (req, res) => sendData(
      res,
      await availability.deleteAvailability(prisma, req.validated.params.id),
    )),
    listLeaves: asyncHandler(async (req, res) => sendPage(
      res,
      await availability.listLeaves(prisma, req.validated.query),
    )),
    getLeave: asyncHandler(async (req, res) => sendData(
      res,
      await availability.getLeave(prisma, req.validated.params.id),
    )),
    createLeave: asyncHandler(async (req, res) => sendData(
      res,
      await availability.createLeave(prisma, req.validated.body),
      201,
    )),
    updateLeave: asyncHandler(async (req, res) => sendData(
      res,
      await availability.updatePendingLeave(
        prisma,
        req.validated.params.id,
        req.validated.body,
      ),
    )),
    reviewLeave: asyncHandler(async (req, res) => sendData(
      res,
      await availability.reviewLeave(
        prisma,
        req.validated.params.id,
        req.validated.body.status,
      ),
    )),
    cancelApprovedLeave: asyncHandler(async (req, res) => sendData(
      res,
      await availability.cancelApprovedLeave(
        prisma,
        req.validated.params.id,
        req.validated.body.message,
      ),
    )),
    deleteLeave: asyncHandler(async (req, res) => sendData(
      res,
      await availability.deletePendingLeave(prisma, req.validated.params.id),
    )),
    getWeeklyOffs: asyncHandler(async (req, res) => sendData(
      res,
      await availability.getWeeklyOffs(prisma, req.validated.params.employeeId),
    )),
    replaceWeeklyOffs: asyncHandler(async (req, res) => sendData(
      res,
      await availability.replaceWeeklyOffs(
        prisma,
        req.validated.params.employeeId,
        req.validated.body.daysOfWeek,
      ),
    )),
    getPreferences: asyncHandler(async (req, res) => sendData(
      res,
      await availability.getPreferences(prisma, req.validated.params.employeeId),
    )),
    replacePreferences: asyncHandler(async (req, res) => sendData(
      res,
      await availability.replacePreferences(
        prisma,
        req.validated.params.employeeId,
        req.validated.body.preferences,
      ),
    )),
  };
}

module.exports = createAvailabilityController;
