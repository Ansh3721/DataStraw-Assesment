const express = require('express');
const createRostersController = require('../controllers/rosters.controller');
const validate = require('../middleware/validate');
const schemas = require('../validation/schemas');

function createRostersRoutes(prisma) {
  const router = express.Router();
  const controller = createRostersController(prisma);
  router.post(
    '/generate',
    validate({ body: schemas.rosterGenerateBody }),
    controller.generate,
  );
  router.get('/', validate({ query: schemas.rosterListQuery }), controller.list);
  router.post(
    '/:id/validate',
    validate({ params: schemas.idParams }),
    controller.validate,
  );
  router.post(
    '/:id/publish',
    validate({ params: schemas.idParams }),
    controller.publish,
  );
  router.post(
    '/:id/entries',
    validate({ params: schemas.idParams, body: schemas.rosterEntryCreate }),
    controller.addEntry,
  );
  router.patch(
    '/:id/entries/:entryId',
    validate({ params: schemas.rosterEntryParams, body: schemas.rosterEntryUpdate }),
    controller.updateEntry,
  );
  router.delete(
    '/:id/entries/:entryId',
    validate({
      params: schemas.rosterEntryParams,
      query: schemas.confirmConflictsQuery,
    }),
    controller.removeEntry,
  );
  router.get('/:id', validate({ params: schemas.idParams }), controller.get);
  return router;
}

module.exports = createRostersRoutes;
