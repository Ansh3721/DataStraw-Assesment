const express = require('express');
const createEmployeesController = require('../controllers/employees.controller');
const createAvailabilityController = require('../controllers/availability.controller');
const validate = require('../middleware/validate');
const schemas = require('../validation/schemas');

function createEmployeesRoutes(prisma) {
  const router = express.Router();
  const employees = createEmployeesController(prisma);
  const availability = createAvailabilityController(prisma);

  router.get('/', validate({ query: schemas.employeeListQuery }), employees.list);
  router.post('/', validate({ body: schemas.employeeCreate }), employees.create);
  router.get(
    '/:employeeId/weekly-offs',
    validate({ params: schemas.employeeIdParams }),
    availability.getWeeklyOffs,
  );
  router.put(
    '/:employeeId/weekly-offs',
    validate({
      params: schemas.employeeIdParams,
      body: schemas.weeklyOffsReplace,
    }),
    availability.replaceWeeklyOffs,
  );
  router.get(
    '/:employeeId/preferences',
    validate({ params: schemas.employeeIdParams }),
    availability.getPreferences,
  );
  router.put(
    '/:employeeId/preferences',
    validate({
      params: schemas.employeeIdParams,
      body: schemas.preferencesReplace,
    }),
    availability.replacePreferences,
  );
  router.get('/:id', validate({ params: schemas.idParams }), employees.get);
  router.patch(
    '/:id',
    validate({ params: schemas.idParams, body: schemas.employeeUpdate }),
    employees.update,
  );
  router.delete('/:id', validate({ params: schemas.idParams }), employees.deactivate);
  return router;
}

module.exports = createEmployeesRoutes;
