const express = require('express');
const { z } = require('zod');
const createAuthController = require('../controllers/auth.controller');
const { createAuthMiddleware } = require('../middleware/auth');
const validate = require('../middleware/validate');
const schemas = require('../validation/schemas');

const loginBody = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(128),
}).strict();
const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
}).strict().refine((value) => value.currentPassword !== value.newPassword, {
  message: 'New password must be different from the current password.',
});
const provisionUserBody = z.object({
  employeeId: z.string().min(1),
}).strict();

function createAuthRoutes(prisma, options = {}) {
  const router = express.Router();
  const controller = createAuthController(prisma, options);
  const { authenticate, requireChangedPassword, requireRole } = createAuthMiddleware(prisma, options);

  router.post('/login', validate({ body: loginBody }), controller.login);
  router.get('/me', authenticate, controller.me);
  router.post('/logout', authenticate, controller.logout);
  router.post(
    '/change-password',
    authenticate,
    validate({ body: changePasswordBody }),
    controller.changePassword,
  );
  router.get(
    '/users',
    authenticate,
    requireChangedPassword,
    requireRole('MANAGER'),
    controller.listUsers,
  );
  router.post(
    '/users',
    authenticate,
    requireChangedPassword,
    requireRole('MANAGER'),
    validate({ body: provisionUserBody }),
    controller.provisionUser,
  );
  router.post(
    '/users/:id/reset-password',
    authenticate,
    requireChangedPassword,
    requireRole('MANAGER'),
    validate({ params: schemas.idParams }),
    controller.resetEmployeePassword,
  );
  return router;
}

module.exports = createAuthRoutes;
