const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../src/app');
const { hashSessionToken } = require('../src/services/auth.service');

const managerToken = 'test-manager-session-token-0123456789abcdef';
const managerCookie = `datastraw_session=${managerToken}`;

function managerRequest(app) {
  const withCookie = (method) => (path) => request(app)[method](path)
    .set('Cookie', managerCookie)
    .set('Origin', 'http://localhost:5173');
  return {
    delete: withCookie('delete'),
    get: withCookie('get'),
    patch: withCookie('patch'),
    post: withCookie('post'),
  };
}

function createTestPrisma(overrides = {}) {
  const prisma = {
    $queryRawUnsafe: async () => [{ '?column?': 1 }],
    $transaction: async (operation) => (
      Array.isArray(operation) ? Promise.all(operation) : operation(prisma)
    ),
    employee: {
      create: async () => {
        throw new Error('Unexpected database write.');
      },
    },
    userSession: {
      findUnique: async ({ where }) => (
        where.tokenHash === hashSessionToken(managerToken)
          ? {
            id: 'manager-session',
            expiresAt: new Date(Date.now() + 60_000),
            user: {
              id: 'manager-1',
              email: 'manager@example.com',
              role: 'MANAGER',
              employeeId: null,
              isActive: true,
              mustChangePassword: false,
              employee: null,
            },
          }
          : null
      ),
      delete: async () => ({}),
    },
    roster: { findMany: async () => [] },
    ...overrides,
  };
  return prisma;
}

test('root endpoint confirms the API is deployed', async () => {
  const app = createApp({ prismaClient: createTestPrisma() });
  const response = await request(app).get('/');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, {
    service: 'Smart Roster API',
    health: '/health',
  });
});

test('health endpoint reports database readiness', async () => {
  const app = createApp({ prismaClient: createTestPrisma() });
  const response = await request(app).get('/health');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, { status: 'ok', database: 'connected' });
  assert.ok(response.headers['x-request-id']);
});

test('health endpoint is also reachable through the shared API path', async () => {
  const app = createApp({ prismaClient: createTestPrisma() });
  const response = await request(app).get('/api/health');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, { status: 'ok', database: 'connected' });
});

test('invalid employee payload is rejected before database access', async () => {
  let createCalled = false;
  const app = createApp({
    prismaClient: createTestPrisma({
      employee: {
        create: async () => {
          createCalled = true;
          return {};
        },
      },
    }),
  });
  const response = await managerRequest(app)
    .post('/api/employees')
    .send({
      employeeCode: 'DS-999',
      firstName: 'Test',
      lastName: 'Employee',
      email: 'not-an-email',
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  assert.equal(createCalled, false);
});

test('duplicate Prisma records return a conflict response', async () => {
  const app = createApp({
    prismaClient: createTestPrisma({
      employee: {
        create: async () => {
          throw Object.assign(new Error('database detail'), {
            code: 'P2002',
            clientVersion: 'test',
          });
        },
      },
    }),
  });
  const response = await managerRequest(app)
    .post('/api/employees')
    .send({
      employeeCode: 'DS-999',
      firstName: 'Test',
      lastName: 'Employee',
      email: 'employee@example.com',
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'DUPLICATE_RESOURCE');
  assert.equal(response.body.error.message.includes('database detail'), false);
});

test('unknown routes return the standard not-found response', async () => {
  const app = createApp({ prismaClient: createTestPrisma() });
  const response = await managerRequest(app).get('/api/does-not-exist');

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('employee lists return bounded pagination metadata', async () => {
  const prismaClient = createTestPrisma({
    $transaction: async (queries) => Promise.all(queries),
    employee: {
      findMany: async () => [{ id: 'employee-1' }],
      count: async () => 1,
    },
  });
  const app = createApp({ prismaClient });
  const response = await managerRequest(app).get('/api/employees?page=1&pageSize=10');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, [{ id: 'employee-1' }]);
  assert.deepEqual(response.body.meta, {
    page: 1,
    pageSize: 10,
    total: 1,
    pageCount: 1,
  });
});

test('disallowed browser origins are rejected by CORS', async () => {
  const app = createApp({
    prismaClient: createTestPrisma(),
    frontendOrigins: ['http://localhost:5173'],
  });
  const response = await request(app)
    .get('/health')
    .set('Origin', 'https://untrusted.example');

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'CORS_ORIGIN_DENIED');
});

test('invalid and reversed leave dates are rejected', async () => {
  const app = createApp({ prismaClient: createTestPrisma() });
  const response = await managerRequest(app)
    .post('/api/leaves')
    .send({
      employeeId: 'employee-id',
      startDate: '2026-02-31',
      endDate: '2026-02-01',
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('manager can cancel approved leave with an optional employee message', async () => {
  const leave = {
    id: 'leave-1',
    employeeId: 'employee-1',
    startDate: new Date('2026-12-20T00:00:00.000Z'),
    endDate: new Date('2026-12-21T00:00:00.000Z'),
    status: 'APPROVED',
    reason: null,
    reviewedAt: new Date('2026-12-10T00:00:00.000Z'),
  };
  const tx = {
    leaveRequest: {
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where, { id: 'leave-1', status: 'APPROVED' });
        Object.assign(leave, data);
        return { count: 1 };
      },
      findUnique: async () => ({ ...leave, employee: { id: 'employee-1' } }),
    },
  };
  const app = createApp({
    prismaClient: createTestPrisma({
      $transaction: async (callback) => callback(tx),
      roster: { findMany: async () => [] },
    }),
  });

  const response = await managerRequest(app)
    .patch('/api/leaves/leave-1/cancel')
    .send({ message: 'Please coordinate a new date with your lead.' });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.leave.status, 'CANCELLED');
  assert.equal(response.body.data.leave.cancellationMessage, 'Please coordinate a new date with your lead.');
  assert.ok(response.body.data.leave.cancelledAt);
});

test('brand-process calendar presets resolve Sunday and holiday behavior', async () => {
  let created;
  let rosterQueryCalled = false;
  const tx = {
    brand: { findUnique: async () => ({ id: 'brand-1', isActive: true }) },
    process: { findUnique: async () => ({ id: 'process-1', isActive: true }) },
    brandProcess: {
      create: async ({ data }) => {
        created = data;
        return data;
      },
    },
    roster: {
      findMany: async () => {
        rosterQueryCalled = true;
        return [];
      },
    },
  };
  const app = createApp({
    prismaClient: createTestPrisma({
      $transaction: async (callback) => callback(tx),
    }),
  });
  const response = await managerRequest(app)
    .post('/api/brand-processes')
    .send({
      brandId: 'brand-1',
      processId: 'process-1',
      calendarType: 'EXCEPT_PUBLIC_HOLIDAYS',
    });

  assert.equal(response.status, 201);
  assert.equal(created.worksOnSunday, true);
  assert.equal(created.worksOnHoliday, false);
  assert.equal(rosterQueryCalled, false);
});

test('inconsistent preset calendar switches are rejected', async () => {
  let transactionCalled = false;
  const app = createApp({
    prismaClient: createTestPrisma({
      $transaction: async () => {
        transactionCalled = true;
      },
    }),
  });
  const response = await managerRequest(app)
    .post('/api/brand-processes')
    .send({
      brandId: 'brand-1',
      processId: 'process-1',
      calendarType: 'EVERY_DAY',
      worksOnSunday: false,
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'INVALID_CALENDAR_CONFIGURATION');
  assert.equal(transactionCalled, false);
});
