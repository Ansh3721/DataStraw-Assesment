const asyncHandler = require('../middleware/asyncHandler');
const resources = require('../services/resources.service');
const { sendData, sendPage } = require('../utils/response');

function createResourcesController(prisma) {
  const handlers = {
    listPods: (service) => asyncHandler(async (req, res) => sendPage(
      res,
      await service(prisma, req.validated.query),
    )),
    getPod: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id),
    )),
    createPod: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.body),
      201,
    )),
    updatePod: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id, req.validated.body),
    )),
    deletePod: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id),
    )),
    list: (service) => asyncHandler(async (req, res) => sendPage(
      res,
      await service(prisma, req.validated.query),
    )),
    get: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id),
    )),
    create: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.body),
      201,
    )),
    update: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id, req.validated.body),
    )),
    archive: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id),
    )),
    delete: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id),
    )),
    createWithService: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.body),
      201,
    )),
    updateWithService: (service) => asyncHandler(async (req, res) => sendData(
      res,
      await service(prisma, req.validated.params.id, req.validated.body),
    )),
  };

  return {
    pods: {
      list: handlers.listPods(resources.listPods),
      get: handlers.getPod(resources.getPod),
      create: handlers.createPod(resources.createPod),
      update: handlers.updatePod(resources.updatePod),
      delete: handlers.deletePod(resources.deletePod),
    },
    brands: {
      list: handlers.list(resources.listBrands),
      get: handlers.get(resources.getBrand),
      create: handlers.create(resources.createBrand),
      update: handlers.update(resources.updateBrand),
      archive: handlers.archive(resources.archiveBrand),
    },
    processes: {
      list: handlers.list(resources.listProcesses),
      get: handlers.get(resources.getProcess),
      create: handlers.create(resources.createProcess),
      update: handlers.update(resources.updateProcess),
      archive: handlers.archive(resources.archiveProcess),
    },
    brandProcesses: {
      list: handlers.list(resources.listBrandProcesses),
      get: handlers.get(resources.getBrandProcess),
      create: handlers.createWithService(resources.createBrandProcess),
      update: handlers.updateWithService(resources.updateBrandProcess),
      delete: handlers.delete(resources.deleteBrandProcess),
    },
    assignments: {
      list: handlers.list(resources.listAssignments),
      get: handlers.get(resources.getAssignment),
      create: handlers.createWithService(resources.createAssignment),
      delete: handlers.delete(resources.deleteAssignment),
    },
    coverage: {
      list: handlers.list(resources.listCoverage),
      get: handlers.get(resources.getCoverage),
      create: handlers.createWithService(resources.createCoverage),
      update: handlers.updateWithService(resources.updateCoverage),
      delete: handlers.delete(resources.deleteCoverage),
    },
    calendarExceptions: {
      list: handlers.list(resources.listCalendarExceptions),
      get: handlers.get(resources.getCalendarException),
      create: handlers.createWithService(resources.createCalendarException),
      update: handlers.updateWithService(resources.updateCalendarException),
      delete: handlers.delete(resources.deleteCalendarException),
    },
    holidays: {
      list: handlers.list(resources.listHolidays),
      get: handlers.get(resources.getHoliday),
      create: handlers.createWithService(resources.createHoliday),
      update: handlers.updateWithService(resources.updateHoliday),
      delete: handlers.delete(resources.deleteHoliday),
    },
  };
}

module.exports = createResourcesController;
