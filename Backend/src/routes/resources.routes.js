const express = require('express');
const createResourcesController = require('../controllers/resources.controller');
const validate = require('../middleware/validate');
const schemas = require('../validation/schemas');

function createResourcesRoutes(prisma) {
  const router = express.Router();
  const controllers = createResourcesController(prisma);

  const pods = express.Router();
  pods.get('/', validate({ query: schemas.podListQuery }), controllers.pods.list);
  pods.post('/', validate({ body: schemas.podCreate }), controllers.pods.create);
  pods.get('/:id', validate({ params: schemas.idParams }), controllers.pods.get);
  pods.patch(
    '/:id',
    validate({ params: schemas.idParams, body: schemas.podUpdate }),
    controllers.pods.update,
  );
  pods.delete('/:id', validate({ params: schemas.idParams }), controllers.pods.delete);
  router.use('/pods', pods);

  const brands = express.Router();
  brands.get('/', validate({ query: schemas.resourceListQuery }), controllers.brands.list);
  brands.post('/', validate({ body: schemas.brandCreate }), controllers.brands.create);
  brands.get('/:id', validate({ params: schemas.idParams }), controllers.brands.get);
  brands.patch(
    '/:id',
    validate({ params: schemas.idParams, body: schemas.brandUpdate }),
    controllers.brands.update,
  );
  brands.delete('/:id', validate({ params: schemas.idParams }), controllers.brands.archive);
  router.use('/brands', brands);

  const processes = express.Router();
  processes.get('/', validate({ query: schemas.resourceListQuery }), controllers.processes.list);
  processes.post('/', validate({ body: schemas.processCreate }), controllers.processes.create);
  processes.get('/:id', validate({ params: schemas.idParams }), controllers.processes.get);
  processes.patch(
    '/:id',
    validate({ params: schemas.idParams, body: schemas.processUpdate }),
    controllers.processes.update,
  );
  processes.delete('/:id', validate({ params: schemas.idParams }), controllers.processes.archive);
  router.use('/processes', processes);

  const brandProcesses = express.Router();
  brandProcesses.get(
    '/',
    validate({ query: schemas.brandProcessListQuery }),
    controllers.brandProcesses.list,
  );
  brandProcesses.post(
    '/',
    validate({ body: schemas.brandProcessCreate }),
    controllers.brandProcesses.create,
  );
  brandProcesses.get(
    '/:id',
    validate({ params: schemas.idParams }),
    controllers.brandProcesses.get,
  );
  brandProcesses.patch(
    '/:id',
    validate({
      params: schemas.idParams,
      body: schemas.brandProcessUpdate,
    }),
    controllers.brandProcesses.update,
  );
  brandProcesses.delete(
    '/:id',
    validate({ params: schemas.idParams }),
    controllers.brandProcesses.delete,
  );
  router.use('/brand-processes', brandProcesses);

  const assignments = express.Router();
  assignments.get(
    '/',
    validate({ query: schemas.assignmentListQuery }),
    controllers.assignments.list,
  );
  assignments.post(
    '/',
    validate({ body: schemas.assignmentCreate }),
    controllers.assignments.create,
  );
  assignments.get(
    '/:id',
    validate({ params: schemas.idParams }),
    controllers.assignments.get,
  );
  assignments.delete(
    '/:id',
    validate({ params: schemas.idParams }),
    controllers.assignments.delete,
  );
  router.use('/assignments', assignments);

  const coverage = express.Router();
  coverage.get(
    '/',
    validate({ query: schemas.coverageListQuery }),
    controllers.coverage.list,
  );
  coverage.post(
    '/',
    validate({ body: schemas.coverageCreate }),
    controllers.coverage.create,
  );
  coverage.get('/:id', validate({ params: schemas.idParams }), controllers.coverage.get);
  coverage.patch(
    '/:id',
    validate({ params: schemas.idParams, body: schemas.coverageUpdate }),
    controllers.coverage.update,
  );
  coverage.delete('/:id', validate({ params: schemas.idParams }), controllers.coverage.delete);
  router.use('/coverage-requirements', coverage);

  const calendarExceptions = express.Router();
  calendarExceptions.get(
    '/',
    validate({ query: schemas.calendarExceptionListQuery }),
    controllers.calendarExceptions.list,
  );
  calendarExceptions.post(
    '/',
    validate({ body: schemas.calendarExceptionCreate }),
    controllers.calendarExceptions.create,
  );
  calendarExceptions.get(
    '/:id',
    validate({ params: schemas.idParams }),
    controllers.calendarExceptions.get,
  );
  calendarExceptions.patch(
    '/:id',
    validate({
      params: schemas.idParams,
      body: schemas.calendarExceptionUpdate,
    }),
    controllers.calendarExceptions.update,
  );
  calendarExceptions.delete(
    '/:id',
    validate({ params: schemas.idParams }),
    controllers.calendarExceptions.delete,
  );
  router.use('/calendar-exceptions', calendarExceptions);

  const holidays = express.Router();
  holidays.get('/', validate({ query: schemas.holidayListQuery }), controllers.holidays.list);
  holidays.post('/', validate({ body: schemas.holidayCreate }), controllers.holidays.create);
  holidays.get('/:id', validate({ params: schemas.idParams }), controllers.holidays.get);
  holidays.patch(
    '/:id',
    validate({ params: schemas.idParams, body: schemas.holidayUpdate }),
    controllers.holidays.update,
  );
  holidays.delete('/:id', validate({ params: schemas.idParams }), controllers.holidays.delete);
  router.use('/holidays', holidays);

  return router;
}

module.exports = createResourcesRoutes;
