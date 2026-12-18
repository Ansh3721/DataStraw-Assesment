const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../src/app');
const {
  hashPassword,
  hashSessionToken,
  provisionEmployeeAccount,
  verifyPassword,
} = require('../src/services/auth.service');

const employeeToken = 'test-employee-session-token-0123456789abcdef';
const employee = {
  id: 'employee-1',
  employeeCode: 'DS-001',
  firstName: 'Asha',
  lastName: 'Rao',
  status: 'ACTIVE',
};

function createPrisma(overrides = {}) {
  const prisma = {
    $queryRawUnsafe: async () => [{ '?column?': 1 }],
    $transaction: async (operation) => (
      Array.isArray(operation) ? Promise.all(operation) : operation(prisma)
    ),
    userSession: {
      findUnique: async () => null,
      delete: async () => ({}),
    },
    ...overrides,
  };
  return prisma;
}

function employeeSession() {
  return {
    findUnique: async ({ where }) => (
      where.tokenHash === hashSessionToken(employeeToken)
        ? {
          id: 'employee-session',
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: 'user-employee-1',
            email: 'asha@example.com',
            role: 'EMPLOYEE',
            employeeId: employee.id,
            isActive: true,
            mustChangePassword: false,
            employee,
          },
        }
        : null
    ),
    delete: async () => ({}),
  };
}

test('password hashes verify without storing plaintext', async () => {
  const password = 'a-long-test-password-2026';
  const encoded = await hashPassword(password);

  assert.notEqual(encoded, password);
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword('wrong-password', encoded), false);
  assert.equal(await verifyPassword(password, 'invalid-hash'), false);
});

test('login creates an HttpOnly, SameSite session cookie and returns no password hash', async () => {
  const passwordHash = await hashPassword('a-long-manager-password');
  const prismaClient = createPrisma({
    user: {
      findUnique: async () => ({
        id: 'manager-1',
        email: 'manager@example.com',
        passwordHash,
        role: 'MANAGER',
        employeeId: null,
        isActive: true,
        mustChangePassword: false,
        employee: null,
      }),
    },
    userSession: {
      create: async ({ data }) => ({ id: 'session-1', ...data }),
    },
  });
  const app = createApp({ prismaClient, secureCookies: true });

  const response = await request(app)
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .send({ email: 'MANAGER@example.com', password: 'a-long-manager-password' });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.role, 'MANAGER');
  assert.equal(Object.hasOwn(response.body.data, 'passwordHash'), false);
  assert.match(response.headers['set-cookie'][0], /HttpOnly/);
  assert.match(response.headers['set-cookie'][0], /SameSite=Strict/);
  assert.match(response.headers['set-cookie'][0], /Secure/);
});

test('manager APIs require an authenticated session', async () => {
  const app = createApp({ prismaClient: createPrisma() });
  const response = await request(app).get('/api/employees');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
});

test('employee schedule access is scoped to the signed-in employee and published rosters', async () => {
  let scheduleWhere;
  const prismaClient = createPrisma({
    userSession: employeeSession(),
    rosterEntry: {
      findMany: async ({ where }) => {
        scheduleWhere = where;
        return [];
      },
    },
  });
  const app = createApp({ prismaClient });

  const response = await request(app)
    .get('/api/employee/schedule?year=2026&month=12')
    .set('Cookie', `datastraw_session=${employeeToken}`);

  assert.equal(response.status, 200);
  assert.equal(scheduleWhere.employeeId, employee.id);
  assert.deepEqual(scheduleWhere.roster, { is: { status: 'PUBLISHED' } });
});

test('employee profile returns only the signed-in employee ID, pod, assignments, and weekly offs', async () => {
  let employeeQuery;
  const prismaClient = createPrisma({
    userSession: employeeSession(),
    employee: {
      findUnique: async (query) => {
        employeeQuery = query;
        return {
          id: employee.id,
          employeeCode: employee.employeeCode,
          pod: { id: 'pod-1', name: 'Coastal Pod' },
          assignments: [{
            brandProcess: {
              brand: { id: 'brand-1', name: 'Aster & Oak' },
              process: { id: 'process-1', name: 'Customer Support' },
            },
          }],
          weeklyOffs: [{ dayOfWeek: 0 }, { dayOfWeek: 3 }],
        };
      },
    },
  });
  const app = createApp({ prismaClient });

  const response = await request(app)
    .get('/api/employee/profile')
    .set('Cookie', `datastraw_session=${employeeToken}`);

  assert.equal(response.status, 200);
  assert.deepEqual(employeeQuery.where, { id: employee.id });
  assert.deepEqual(response.body.data, {
    id: employee.id,
    employeeCode: employee.employeeCode,
    pod: { id: 'pod-1', name: 'Coastal Pod' },
    assignments: [{
      brand: { id: 'brand-1', name: 'Aster & Oak' },
      process: { id: 'process-1', name: 'Customer Support' },
    }],
    weeklyOffs: [0, 3],
  });
});

test('employees cannot use manager endpoints', async () => {
  const app = createApp({ prismaClient: createPrisma({ userSession: employeeSession() }) });
  const response = await request(app)
    .get('/api/employees')
    .set('Cookie', `datastraw_session=${employeeToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});

test('users with a temporary password cannot access manager endpoints', async () => {
  const app = createApp({
    prismaClient: createPrisma({
      userSession: {
        findUnique: async () => ({
          id: 'manager-session',
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: 'manager-1',
            email: 'manager@example.com',
            role: 'MANAGER',
            employeeId: null,
            isActive: true,
            mustChangePassword: true,
            employee: null,
          },
        }),
      },
    }),
  });
  const response = await request(app)
    .get('/api/employees')
    .set('Cookie', `datastraw_session=${employeeToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'PASSWORD_CHANGE_REQUIRED');
});

test('employee leave requests always use the authenticated employee identity', async () => {
  let created;
  const prismaClient = createPrisma({
    userSession: employeeSession(),
    leaveRequest: {
      create: async ({ data }) => {
        created = data;
        return { id: 'leave-1', ...data };
      },
    },
  });
  const app = createApp({ prismaClient });

  const response = await request(app)
    .post('/api/employee/leaves')
    .set('Cookie', `datastraw_session=${employeeToken}`)
    .set('Origin', 'http://localhost:5173')
    .send({
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      type: 'PLANNED',
    });

  assert.equal(response.status, 201);
  assert.equal(created.employeeId, employee.id);
  assert.equal(created.status, undefined);
});

test('employees cannot submit leave for another employee', async () => {
  let createCalled = false;
  const prismaClient = createPrisma({
    userSession: employeeSession(),
    leaveRequest: {
      create: async () => {
        createCalled = true;
        return {};
      },
    },
  });
  const app = createApp({ prismaClient });

  const response = await request(app)
    .post('/api/employee/leaves')
    .set('Cookie', `datastraw_session=${employeeToken}`)
    .set('Origin', 'http://localhost:5173')
    .send({
      employeeId: 'employee-2',
      startDate: '2026-12-20',
      endDate: '2026-12-21',
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  assert.equal(createCalled, false);
});

test('employee account provisioning requires an active existing employee', async () => {
  let created;
  const prismaClient = createPrisma({
    employee: {
      findUnique: async () => ({
        ...employee,
        email: 'asha@example.com',
        user: null,
      }),
    },
    user: {
      findUnique: async () => null,
      create: async ({ data }) => {
        created = data;
        return {
          ...data,
          id: 'user-employee-1',
          isActive: true,
          employee,
        };
      },
    },
  });

  const result = await provisionEmployeeAccount(prismaClient, employee.id);

  assert.equal(result.user.role, 'EMPLOYEE');
  assert.equal(result.user.mustChangePassword, true);
  assert.equal(await verifyPassword(result.temporaryPassword, created.passwordHash), true);
});
