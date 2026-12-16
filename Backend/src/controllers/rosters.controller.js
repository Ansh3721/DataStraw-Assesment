const asyncHandler = require('../middleware/asyncHandler');
const rosters = require('../services/rosters.service');
const { sendData, sendPage } = require('../utils/response');

function createRostersController(prisma) {
  return {
    list: asyncHandler(async (req, res) => sendPage(
      res,
      await rosters.list(prisma, req.validated.query),
    )),
    get: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.get(prisma, req.validated.params.id),
    )),
    summary: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.summary(prisma),
    )),
  };
}

module.exports = createRostersController;
