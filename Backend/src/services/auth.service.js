const { promisify } = require('node:util');
const {
  createHash,
  randomBytes,
  scrypt: scryptCallback,
  timingSafeEqual,
} = require('node:crypto');
const HttpError = require('../utils/httpError');

const scrypt = promisify(scryptCallback);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64, SCRYPT_OPTIONS);
  return `scrypt$16384$8$1$${salt.toString('hex')}$${derivedKey.toString('hex')}`;
}

async function verifyPassword(password, encodedHash) {
  const [algorithm, cost, blockSize, parallelization, saltHex, keyHex] = encodedHash.split('$');
  if (
    algorithm !== 'scrypt'
    || cost !== '16384'
    || blockSize !== '8'
    || parallelization !== '1'
    || !/^[a-f0-9]{32}$/.test(saltHex || '')
    || !/^[a-f0-9]{128}$/.test(keyHex || '')
  ) {
    return false;
  }

  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(
    password,
    Buffer.from(saltHex, 'hex'),
    expected.length,
    SCRYPT_OPTIONS,
  );
  return timingSafeEqual(actual, expected);
}

function hashSessionToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createTemporaryPassword() {
  return randomBytes(24).toString('base64url');
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    employeeId: user.employeeId,
    mustChangePassword: user.mustChangePassword,
    employee: user.employee
      ? {
        id: user.employee.id,
        employeeCode: user.employee.employeeCode,
        firstName: user.employee.firstName,
        lastName: user.employee.lastName,
      }
      : null,
  };
}

async function createSession(prisma, user) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const session = await prisma.userSession.create({
    data: {
      userId: user.id,
      tokenHash: hashSessionToken(token),
      expiresAt,
    },
  });
  return { token, expiresAt, session };
}

async function login(prisma, email, password) {
  const user = await prisma.user.findUnique({
    where: { email: normalizeEmail(email) },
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
  });

  let passwordMatches = false;
  if (user) {
    passwordMatches = await verifyPassword(password, user.passwordHash);
  } else {
    await scrypt(password, Buffer.alloc(16), 64, SCRYPT_OPTIONS);
  }
  if (
    !user
    || !passwordMatches
    || !user.isActive
    || (user.role === 'EMPLOYEE' && user.employee?.status !== 'ACTIVE')
  ) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  const { token, expiresAt } = await createSession(prisma, user);
  return { user: publicUser(user), token, expiresAt };
}

async function changePassword(prisma, auth, currentPassword, newPassword) {
  const user = await prisma.user.findUnique({
    where: { id: auth.user.id },
    include: { employee: true },
  });
  if (!user || !user.isActive) {
    throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Sign-in is required.');
  }
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'CURRENT_PASSWORD_INVALID', 'Current password is incorrect.');
  }

  const passwordHash = await hashPassword(newPassword);
  const updatedUser = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
      include: { employee: true },
    });
    await tx.userSession.deleteMany({
      where: { userId: user.id, id: { not: auth.sessionId } },
    });
    return updated;
  });
  return publicUser(updatedUser);
}

async function provisionEmployeeAccount(prisma, employeeId) {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: { user: { select: { id: true } } },
  });
  if (!employee) {
    throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee was not found.');
  }
  if (employee.status !== 'ACTIVE') {
    throw new HttpError(409, 'EMPLOYEE_INACTIVE', 'Only active employees can receive accounts.');
  }
  if (employee.user) {
    throw new HttpError(409, 'ACCOUNT_ALREADY_EXISTS', 'This employee already has a login account.');
  }
  if (await prisma.user.findUnique({ where: { email: employee.email } })) {
    throw new HttpError(409, 'EMAIL_ALREADY_IN_USE', 'This email is already used by another account.');
  }

  const temporaryPassword = createTemporaryPassword();
  const user = await prisma.user.create({
    data: {
      email: employee.email,
      passwordHash: await hashPassword(temporaryPassword),
      role: 'EMPLOYEE',
      employeeId: employee.id,
      mustChangePassword: true,
    },
    include: { employee: true },
  });
  return { user: publicUser(user), temporaryPassword };
}

async function resetEmployeePassword(prisma, userId) {
  const existing = await prisma.user.findFirst({
    where: { id: userId, role: 'EMPLOYEE' },
    include: { employee: true },
  });
  if (!existing) {
    throw new HttpError(404, 'EMPLOYEE_ACCOUNT_NOT_FOUND', 'Employee account was not found.');
  }

  const temporaryPassword = createTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const updatedUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: true,
      },
      include: { employee: true },
    });
    await tx.userSession.deleteMany({ where: { userId } });
    return user;
  });
  return { user: publicUser(updatedUser), temporaryPassword };
}

module.exports = {
  SESSION_TTL_MS,
  changePassword,
  createSession,
  createTemporaryPassword,
  hashPassword,
  hashSessionToken,
  login,
  normalizeEmail,
  provisionEmployeeAccount,
  publicUser,
  resetEmployeePassword,
  verifyPassword,
};
