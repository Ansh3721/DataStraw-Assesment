const express = require('express');
const createAvailabilityController = require('../controllers/availability.controller');
const validate = require('../middleware/validate');
const schemas = require('../validation/schemas');

function createAvailabilityRoutes(prisma) {
  const router = express.Router();
  const controller = createAvailabilityController(prisma);

  router.get(
    '/availability',
    validate({ query: schemas.availabilityListQuery }),
    controller.listAvailability,
  );
  router.post(
    '/availability',
    validate({ body: schemas.availabilityCreate }),
    controller.createAvailability,
  );
  router.get(
    '/availability/:id',
    validate({ params: schemas.idParams }),
    controller.getAvailability,
  );
  router.patch(
    '/availability/:id',
    validate({ params: schemas.idParams, body: schemas.availabilityUpdate }),
    controller.updateAvailability,
  );
  router.delete(
    '/availability/:id',
    validate({ params: schemas.idParams }),
    controller.deleteAvailability,
  );

  router.get('/leaves', validate({ query: schemas.leaveListQuery }), controller.listLeaves);
  router.post('/leaves', validate({ body: schemas.leaveCreate }), controller.createLeave);
  router.get('/leaves/:id', validate({ params: schemas.idParams }), controller.getLeave);
  router.patch(
    '/leaves/:id',
    validate({ params: schemas.idParams, body: schemas.leaveUpdate }),
    controller.updateLeave,
  );
  router.patch(
    '/leaves/:id/review',
    validate({ params: schemas.idParams, body: schemas.leaveReview }),
    controller.reviewLeave,
  );
  router.patch(
    '/leaves/:id/cancel',
    validate({ params: schemas.idParams, body: schemas.leaveCancel }),
    controller.cancelApprovedLeave,
  );
  router.delete('/leaves/:id', validate({ params: schemas.idParams }), controller.deleteLeave);
  return router;
}

module.exports = createAvailabilityRoutes;
