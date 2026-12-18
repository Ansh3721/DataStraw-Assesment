const express = require('express');
const createEmployeePortalController = require('../controllers/employeePortal.controller');
const validate = require('../middleware/validate');
const schemas = require('../validation/schemas');

function createEmployeePortalRoutes(prisma) {
  const router = express.Router();
  const controller = createEmployeePortalController(prisma);

  router.get('/profile', controller.profile);
  router.get('/schedule', validate({ query: schemas.employeeScheduleQuery }), controller.schedule);
  router.get('/leaves', controller.leaves);
  router.post(
    '/leaves',
    validate({ body: schemas.employeeSelfLeaveCreate }),
    controller.requestLeave,
  );
  return router;
}

module.exports = createEmployeePortalRoutes;
