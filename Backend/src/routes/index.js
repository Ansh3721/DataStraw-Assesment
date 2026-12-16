const express = require('express');
const createEmployeesRoutes = require('./employees.routes');
const createResourcesRoutes = require('./resources.routes');
const createAvailabilityRoutes = require('./availability.routes');
const createRostersRoutes = require('./rosters.routes');
const createRostersController = require('../controllers/rosters.controller');

function createApiRoutes(prisma) {
  const router = express.Router();
  const rosters = createRostersController(prisma);
  router.get('/summary', rosters.summary);
  router.use('/employees', createEmployeesRoutes(prisma));
  router.use('/', createResourcesRoutes(prisma));
  router.use('/', createAvailabilityRoutes(prisma));
  router.use('/rosters', createRostersRoutes(prisma));
  return router;
}

module.exports = createApiRoutes;
