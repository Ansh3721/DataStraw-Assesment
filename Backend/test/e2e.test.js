const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../src/app');
const { hashPassword, hashSessionToken } = require('../src/services/auth.service');

test('manager provisioning and employee self-service form a complete authenticated workflow', async () => {
  const managerPassword = 'Manager-password-2026';
  const managerPasswordHash = await hashPassword(managerPassword);
  const employee = {
    id: 'employee-1',
    employeeCode: 'DS-001',
    firstName: 'Asha',
    lastName: 'Rao',
    email: 'asha@example.com',
    status: 'ACTIVE',
  };
  const manager = {
    id: 'manager-1',
    email: 'manager@example.com',
    passwordHash: managerPasswordHash,
    role: 'MANAGER',
    employeeId: null,
    isActive: true,
    mustChangePassword: false,
    employee: null,
  };
  let employeeUser = null;
  const sessions = new Map();

  const prismaClient = {
    $queryRawUnsafe: async () => [{ '?column?': 1 }],
    $transaction: async (operation) => (
      typeof operation === 'function' ? operation(prismaClient) : Promise.all(operation)
    ),
    user: {
      findUnique: async ({ where }) => {
        if (where.email === manager.email) return manager;
        if (where.email === employee.email) return employeeUser;
        if (where.id === manager.id) return manager;
        if (where.id === employeeUser?.id) return employeeUser;
        return null;
      },
      create: async ({ data }) => {
        employeeUser = {
          id: 'employee-user-1',
          ...data,
          isActive: true,
          role: 'EMPLOYEE',
          mustChangePassword: true,
          employee,
        };
        return employeeUser;
      },
      update: async ({ data }) => {
        employeeUser = { ...employeeUser, ...data };
        return employeeUser;
      },
    },
    employee: {
      findUnique: async () => ({ ...employee, user: null }),
    },
    userSession: {
      create: async ({ data }) => {
        const session = {
          id: `session-${sessions.size + 1}`,
          ...data,
          expiresAt: data.expiresAt,
        };
        const user = data.userId === manager.id ? manager : employeeUser;
        sessions.set(data.tokenHash, { ...session, user });
        return session;
      },
      findUnique: async ({ where }) => {
        const session = sessions.get(where.tokenHash);
        if (!session) return null;
        return {
          ...session,
          user: session.user.role === 'EMPLOYEE' ? employeeUser : session.user,
        };
      },
      delete: async () => ({}),
      deleteMany: async () => ({ count: 0 }),
    },
    rosterEntry: {
      findMany: async ({ where }) => [{
        id: 'entry-1',
        employeeId: where.employeeId,
        date: new Date('2026-12-20T00:00:00.000Z'),
        brandProcess: {
          brand: { name: 'Retail' },
          process: { name: 'Claims' },
        },
      }],
    },
    leaveRequest: {
      create: async ({ data }) => ({
        id: 'leave-1',
        ...data,
        status: 'PENDING',
      }),
      findMany: async ({ where }) => [{
        id: 'leave-1',
        employeeId: where.employeeId,
        startDate: new Date('2026-12-20T00:00:00.000Z'),
        endDate: new Date('2026-12-21T00:00:00.000Z'),
        type: 'PLANNED',
        status: 'PENDING',
      }],
    },
  };

  const app = createApp({
    prismaClient,
    frontendOrigins: ['http://localhost:5173'],
  });
  const managerAgent = request.agent(app);

  const managerLogin = await managerAgent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .send({ email: 'MANAGER@example.com', password: managerPassword });
  assert.equal(managerLogin.status, 200);
  assert.equal(managerLogin.body.data.role, 'MANAGER');

  const provision = await managerAgent
    .post('/api/auth/users')
    .set('Origin', 'http://localhost:5173')
    .send({ employeeId: employee.id });
  assert.equal(provision.status, 201);
  assert.equal(provision.body.data.user.role, 'EMPLOYEE');
  assert.equal(provision.body.data.user.mustChangePassword, true);
  assert.ok(provision.body.data.temporaryPassword);

  const employeeAgent = request.agent(app);
  const employeeLogin = await employeeAgent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .send({
      email: employee.email,
      password: provision.body.data.temporaryPassword,
    });
  assert.equal(employeeLogin.status, 200);
  assert.equal(employeeLogin.body.data.role, 'EMPLOYEE');
  assert.equal(employeeLogin.body.data.mustChangePassword, true);

  const blockedSchedule = await employeeAgent
    .get('/api/employee/schedule?year=2026&month=12')
    .set('Origin', 'http://localhost:5173');
  assert.equal(blockedSchedule.status, 403);
  assert.equal(blockedSchedule.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

  const changedPassword = await employeeAgent
    .post('/api/auth/change-password')
    .set('Origin', 'http://localhost:5173')
    .send({
      currentPassword: provision.body.data.temporaryPassword,
      newPassword: 'Employee-password-2026',
    });
  assert.equal(changedPassword.status, 200);
  assert.equal(changedPassword.body.data.mustChangePassword, false);

  const schedule = await employeeAgent
    .get('/api/employee/schedule?year=2026&month=12')
    .set('Origin', 'http://localhost:5173');
  assert.equal(schedule.status, 200);
  assert.equal(schedule.body.data[0].employeeId, employee.id);

  const leave = await employeeAgent
    .post('/api/employee/leaves')
    .set('Origin', 'http://localhost:5173')
    .send({
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      type: 'PLANNED',
    });
  assert.equal(leave.status, 201);
  assert.equal(leave.body.data.employeeId, employee.id);

  const leaves = await employeeAgent
    .get('/api/employee/leaves')
    .set('Origin', 'http://localhost:5173');
  assert.equal(leaves.status, 200);
  assert.equal(leaves.body.data[0].employeeId, employee.id);
});
