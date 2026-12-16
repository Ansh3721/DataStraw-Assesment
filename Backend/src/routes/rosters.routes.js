const express = require('express');
const createRostersController = require('../controllers/rosters.controller');
const validate = require('../middleware/validate');
const schemas = require('../validation/schemas');

function createRostersRoutes(prisma) {
  const router = express.Router();
  const controller = createRostersController(prisma);
  router.get('/', validate({ query: schemas.rosterListQuery }), controller.list);
  router.get('/:id', validate({ params: schemas.idParams }), controller.get);
  return router;
}

module.exports = createRostersRoutes;
