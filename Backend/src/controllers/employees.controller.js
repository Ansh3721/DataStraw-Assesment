const asyncHandler = require('../middleware/asyncHandler');
const employees = require('../services/employees.service');
const { sendData, sendPage } = require('../utils/response');

function createEmployeesController(prisma) {
  return {
    list: asyncHandler(async (req, res) => sendPage(
      res,
      await employees.list(prisma, req.validated.query),
    )),
    get: asyncHandler(async (req, res) => sendData(
      res,
      await employees.get(prisma, req.validated.params.id),
    )),
    create: asyncHandler(async (req, res) => sendData(
      res,
      await employees.create(prisma, req.validated.body),
      201,
    )),
    update: asyncHandler(async (req, res) => sendData(
      res,
      await employees.update(prisma, req.validated.params.id, req.validated.body),
    )),
    deactivate: asyncHandler(async (req, res) => sendData(
      res,
      await employees.deactivate(prisma, req.validated.params.id),
    )),
  };
}

module.exports = createEmployeesController;
