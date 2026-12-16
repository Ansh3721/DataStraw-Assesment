const asyncHandler = require('./asyncHandler');
const HttpError = require('../utils/httpError');
const { hashSessionToken, publicUser } = require('../services/auth.service');

const COOKIE_NAME = 'datastraw_session';

function sessionCookie(token, expiresAt, secure) {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  return `${COOKIE_NAME}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function expiredCookie(secure) {
  return `${COOKIE_NAME}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure ? '; Secure' : ''}`;
}

function readSessionToken(cookieHeader = '') {
  const cookie = cookieHeader.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return cookie ? cookie.slice(COOKIE_NAME.length + 1) : null;
}

function createAuthMiddleware(prisma, { secureCookies = process.env.NODE_ENV === 'production' } = {}) {
  const authenticate = asyncHandler(async (req, res, next) => {
    const token = readSessionToken(req.headers.cookie);
    if (!token || !/^[A-Za-z0-9_-]{40,}$/.test(token)) {
      res.setHeader('Set-Cookie', expiredCookie(secureCookies));
      throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Sign-in is required.');
    }

    const session = await prisma.userSession.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: {
        user: {
          include: {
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
        },
      },
    });
    if (
      !session
      || session.expiresAt <= new Date()
      || !session.user.isActive
      || (session.user.role === 'EMPLOYEE' && session.user.employee?.status !== 'ACTIVE')
    ) {
      if (session) {
        await prisma.userSession.delete({ where: { id: session.id } });
      }
      res.setHeader('Set-Cookie', expiredCookie(secureCookies));
      throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Sign-in is required.');
    }

    req.auth = {
      user: publicUser(session.user),
      sessionId: session.id,
      tokenHash: hashSessionToken(token),
    };
    return next();
  });

  const requireRole = (role) => (req, res, next) => {
    if (req.auth?.user.role !== role) {
      return next(new HttpError(403, 'FORBIDDEN', 'You do not have permission to access this resource.'));
    }
    return next();
  };

  const requireChangedPassword = (req, res, next) => {
    if (req.auth?.user.mustChangePassword) {
      return next(new HttpError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        'Change your temporary password before continuing.',
      ));
    }
    return next();
  };

  const requireTrustedOrigin = (allowedOrigins = []) => (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('Origin');
    if (origin && !allowedOrigins.includes(origin)) {
      return next(new HttpError(403, 'CORS_ORIGIN_DENIED', 'This origin is not allowed.'));
    }
    return next();
  };

  return {
    authenticate,
    requireChangedPassword,
    requireRole,
    requireTrustedOrigin,
  };
}

module.exports = {
  COOKIE_NAME,
  createAuthMiddleware,
  expiredCookie,
  sessionCookie,
};
