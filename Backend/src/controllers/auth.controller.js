const asyncHandler = require('../middleware/asyncHandler');
const auth = require('../services/auth.service');
const { expiredCookie, sessionCookie } = require('../middleware/auth');
const { sendData } = require('../utils/response');

function createAuthController(prisma, { secureCookies = process.env.NODE_ENV === 'production' } = {}) {
  return {
    login: asyncHandler(async (req, res) => {
      const { user, token, expiresAt } = await auth.login(
        prisma,
        req.validated.body.email,
        req.validated.body.password,
      );
      res.setHeader('Set-Cookie', sessionCookie(token, expiresAt, secureCookies));
      return sendData(res, user);
    }),
    me: asyncHandler(async (req, res) => sendData(res, req.auth.user)),
    logout: asyncHandler(async (req, res) => {
      await prisma.userSession.delete({ where: { id: req.auth.sessionId } });
      res.setHeader('Set-Cookie', expiredCookie(secureCookies));
      return sendData(res, { loggedOut: true });
    }),
    changePassword: asyncHandler(async (req, res) => sendData(
      res,
      await auth.changePassword(
        prisma,
        req.auth,
        req.validated.body.currentPassword,
        req.validated.body.newPassword,
      ),
    )),
    listUsers: asyncHandler(async (req, res) => {
      const users = await prisma.user.findMany({
        where: { role: 'EMPLOYEE' },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          employee: {
            select: {
              id: true,
              employeeCode: true,
              firstName: true,
              lastName: true,
              status: true,
            },
          },
        },
        orderBy: { email: 'asc' },
      });
      return sendData(res, users);
    }),
    provisionUser: asyncHandler(async (req, res) => sendData(
      res,
      await auth.provisionEmployeeAccount(prisma, req.validated.body.employeeId),
      201,
    )),
    resetEmployeePassword: asyncHandler(async (req, res) => sendData(
      res,
      await auth.resetEmployeePassword(prisma, req.validated.params.id),
    )),
  };
}

module.exports = createAuthController;
