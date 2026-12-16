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
    generate: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.generate(prisma, req.validated.body),
      201,
    )),
    validate: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.validate(prisma, req.validated.params.id),
    )),
    publish: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.publish(prisma, req.validated.params.id),
    )),
    addEntry: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.addEntry(prisma, req.validated.params.id, req.validated.body),
      201,
    )),
    updateEntry: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.updateEntry(
        prisma,
        req.validated.params.id,
        req.validated.params.entryId,
        req.validated.body,
      ),
    )),
    removeEntry: asyncHandler(async (req, res) => sendData(
      res,
      await rosters.removeEntry(
        prisma,
        req.validated.params.id,
        req.validated.params.entryId,
        req.validated.query.confirmConflicts,
      ),
    )),
  };
}

module.exports = createRostersController;
