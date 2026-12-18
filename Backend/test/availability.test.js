const assert = require('node:assert/strict');
const test = require('node:test');
const availabilityService = require('../src/services/availability.service');

test('availability is committed before roster versions are revalidated separately', async () => {
  let inTransaction = false;
  const date = new Date(Date.UTC(2026, 11, 18));
  const record = {
    id: 'availability-1',
    employeeId: 'employee-1',
    date,
    status: 'UNAVAILABLE',
    note: null,
    employee: { id: 'employee-1' },
  };
  const tx = {
    employeeAvailability: {
      findUnique: async () => null,
      upsert: async ({ create }) => {
        assert.equal(inTransaction, true);
        assert.equal(create.employeeId, 'employee-1');
        return record;
      },
      findMany: async () => [],
    },
    roster: {
      findUnique: async () => ({
        id: 'roster-1',
        year: 2026,
        month: 12,
        status: 'DRAFT',
        entries: [],
      }),
    },
    employee: { findMany: async () => [] },
    brandProcess: { findMany: async () => [] },
    leaveRequest: { findMany: async () => [] },
    publicHoliday: { findMany: async () => [] },
    rosterConflict: {
      deleteMany: async () => ({ count: 0 }),
      createMany: async () => ({ count: 0 }),
    },
  };
  const prisma = {
    $transaction: async (callback) => {
      assert.equal(inTransaction, false);
      inTransaction = true;
      try {
        return await callback(tx);
      } finally {
        inTransaction = false;
      }
    },
    roster: {
      findMany: async () => {
        assert.equal(inTransaction, false);
        return [{ id: 'roster-1' }];
      },
    },
  };

  const result = await availabilityService.createAvailability(prisma, {
    employeeId: 'employee-1',
    date,
    status: 'UNAVAILABLE',
    note: null,
  });

  assert.equal(result.availability, record);
  assert.equal(result.created, true);
  assert.equal(result.revalidatedRosters.length, 1);
});
