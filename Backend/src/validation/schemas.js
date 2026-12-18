const { z } = require('zod');

const idParams = z.object({ id: z.string().min(1) }).strict();
const employeeIdParams = z.object({ employeeId: z.string().min(1) }).strict();
const rosterEntryParams = z.object({
  id: z.string().min(1),
  entryId: z.string().min(1),
}).strict();
const dateOnly = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Date is not valid')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));
const nullableText = (max) => z.string().trim().max(max).nullable().optional();
const nullableId = z.string().min(1).nullable().optional();
const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
};
const searchablePagination = {
  ...pagination,
  q: z.string().trim().max(100).optional(),
};

function nonEmptyUpdate(schema) {
  return schema.partial().refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });
}

const employeeCreate = z.object({
  employeeCode: z.string().trim().min(1).max(32),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  podId: nullableId,
}).strict();

const podCreate = z.object({
  name: z.string().trim().min(1).max(100),
  description: nullableText(500),
  leadEmployeeId: nullableId,
}).strict();

const podUpdate = nonEmptyUpdate(podCreate);
const brandCreate = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(140).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: nullableText(1000),
  isActive: z.boolean().optional(),
}).strict();
const processCreate = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(30).transform((value) => value.toUpperCase()),
  description: nullableText(1000),
  isActive: z.boolean().optional(),
}).strict();

const brandProcessCreate = z.object({
  brandId: z.string().min(1),
  processId: z.string().min(1),
  calendarType: z.enum([
    'EVERY_DAY',
    'EXCEPT_PUBLIC_HOLIDAYS',
    'SUNDAYS_AND_HOLIDAYS_OFF',
    'CUSTOM',
  ]).optional(),
  worksOnSunday: z.boolean().optional(),
  worksOnHoliday: z.boolean().optional(),
}).strict();
const assignmentCreate = z.object({
  employeeId: z.string().min(1),
  brandProcessId: z.string().min(1),
}).strict();
const coverageFields = z.object({
  brandProcessId: z.string().min(1),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  effectiveFrom: dateOnly.nullable().optional(),
  effectiveTo: dateOnly.nullable().optional(),
  minimumStaff: z.number().int().min(1).max(100),
}).strict();
const validCoverageRange = (value) => (
  !value.effectiveFrom
  || !value.effectiveTo
  || value.effectiveFrom <= value.effectiveTo
);
const coverageCreate = coverageFields.refine(validCoverageRange, {
  message: 'effectiveTo must be on or after effectiveFrom.',
});
const coverageUpdate = nonEmptyUpdate(coverageFields).refine(validCoverageRange, {
  message: 'effectiveTo must be on or after effectiveFrom.',
});
const calendarExceptionCreate = z.object({
  brandProcessId: z.string().min(1),
  date: dateOnly,
  isOperational: z.boolean(),
  note: nullableText(500),
}).strict();
const holidayCreate = z.object({
  date: dateOnly,
  name: z.string().trim().min(1).max(120),
  region: z.string().trim().min(1).max(80).optional(),
}).strict();
const availabilityCreate = z.object({
  employeeId: z.string().min(1),
  date: dateOnly,
  status: z.enum(['AVAILABLE', 'UNAVAILABLE', 'COMP_OFF']),
  note: nullableText(500),
}).strict();
const weeklyOffsReplace = z.object({
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7)
    .refine((days) => new Set(days).size === days.length, 'Weekly-off days must be unique.'),
}).strict();
const preferencesReplace = z.object({
  preferences: z.array(z.object({
    dayOfWeek: z.number().int().min(0).max(6),
    preference: z.enum(['PREFERRED_WEEKLY_OFF', 'PREFERRED_WORKING_DAY']),
    note: nullableText(500),
  }).strict()).max(14)
    .refine((values) => (
      new Set(values.map((value) => `${value.dayOfWeek}:${value.preference}`)).size === values.length
    ), 'Preference day/type pairs must be unique.'),
}).strict();
const leaveCreate = z.object({
  employeeId: z.string().min(1),
  startDate: dateOnly,
  endDate: dateOnly,
  type: z.enum(['PLANNED', 'SICK', 'OTHER']).optional(),
  reason: nullableText(1000),
}).strict().refine((value) => value.startDate <= value.endDate, {
  message: 'endDate must be on or after startDate.',
});
const employeeSelfLeaveCreate = z.object({
  startDate: dateOnly,
  endDate: dateOnly,
  type: z.enum(['PLANNED', 'SICK', 'OTHER']).optional(),
  reason: nullableText(1000),
}).strict().refine((value) => value.startDate <= value.endDate, {
  message: 'endDate must be on or after startDate.',
});
const employeeScheduleQuery = z.object({
  year: z.coerce.number().int().min(2000).max(9999),
  month: z.coerce.number().int().min(1).max(12),
}).strict();
const leaveReview = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
}).strict();
const leaveCancel = z.object({
  message: nullableText(1000),
}).strict();
const leaveUpdate = nonEmptyUpdate(z.object({
  startDate: dateOnly,
  endDate: dateOnly,
  type: z.enum(['PLANNED', 'SICK', 'OTHER']),
  reason: nullableText(1000),
}).strict()).refine((value) => (
  !value.startDate || !value.endDate || value.startDate <= value.endDate
), { message: 'endDate must be on or after startDate.' });

const employeeListQuery = z.object({
  ...searchablePagination,
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  podId: z.string().min(1).optional(),
}).strict();
const podListQuery = z.object({ ...searchablePagination }).strict();
const resourceListQuery = z.object({
  ...searchablePagination,
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
}).strict();
const assignmentListQuery = z.object({
  ...searchablePagination,
  employeeId: z.string().min(1).optional(),
  brandProcessId: z.string().min(1).optional(),
}).strict();
const brandProcessListQuery = z.object({
  ...searchablePagination,
  brandId: z.string().min(1).optional(),
  processId: z.string().min(1).optional(),
}).strict();
const coverageListQuery = z.object({
  ...pagination,
  brandProcessId: z.string().min(1).optional(),
}).strict();
const calendarExceptionListQuery = z.object({
  ...pagination,
  brandProcessId: z.string().min(1).optional(),
  date: dateOnly.optional(),
}).strict();
const availabilityListQuery = z.object({
  ...pagination,
  employeeId: z.string().min(1).optional(),
  startDate: dateOnly.optional(),
  endDate: dateOnly.optional(),
  status: z.enum(['AVAILABLE', 'UNAVAILABLE', 'COMP_OFF']).optional(),
}).strict().refine((value) => (
  !value.startDate || !value.endDate || value.startDate <= value.endDate
), { message: 'endDate must be on or after startDate.' });
const leaveListQuery = z.object({
  ...pagination,
  employeeId: z.string().min(1).optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
}).strict();
const holidayListQuery = z.object({
  ...pagination,
  startDate: dateOnly.optional(),
  endDate: dateOnly.optional(),
}).strict();
const rosterListQuery = z.object({
  ...pagination,
  year: z.coerce.number().int().min(2000).max(9999).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
}).strict();
const rosterGenerateBody = z.object({
  year: z.number().int().min(2000).max(9999),
  month: z.number().int().min(1).max(12),
}).strict();
const rosterEntryCreate = z.object({
  date: dateOnly,
  employeeId: z.string().min(1),
  brandProcessId: z.string().min(1),
  note: nullableText(500),
  confirmConflicts: z.boolean().default(false),
}).strict();
const rosterEntryUpdate = z.object({
  date: dateOnly.optional(),
  employeeId: z.string().min(1).optional(),
  brandProcessId: z.string().min(1).optional(),
  note: nullableText(500),
  confirmConflicts: z.boolean().optional(),
}).strict().refine((value) => (
  Object.keys(value).some((key) => key !== 'confirmConflicts')
), { message: 'At least one roster entry field must be provided.' });
const confirmConflictsQuery = z.object({
  confirmConflicts: z.enum(['true', 'false'])
    .transform((value) => value === 'true')
    .default('false'),
}).strict();
module.exports = {
  idParams,
  employeeIdParams,
  rosterEntryParams,
  nonEmptyUpdate,
  employeeCreate,
  employeeUpdate: nonEmptyUpdate(employeeCreate),
  podCreate,
  podUpdate,
  brandCreate,
  brandUpdate: nonEmptyUpdate(brandCreate),
  processCreate,
  processUpdate: nonEmptyUpdate(processCreate),
  brandProcessCreate,
  brandProcessUpdate: nonEmptyUpdate(brandProcessCreate),
  assignmentCreate,
  coverageCreate,
  coverageUpdate,
  calendarExceptionCreate,
  calendarExceptionUpdate: nonEmptyUpdate(calendarExceptionCreate),
  holidayCreate,
  holidayUpdate: nonEmptyUpdate(holidayCreate),
  availabilityCreate,
  availabilityUpdate: nonEmptyUpdate(availabilityCreate),
  weeklyOffsReplace,
  preferencesReplace,
  leaveCreate,
  employeeSelfLeaveCreate,
  employeeScheduleQuery,
  leaveReview,
  leaveCancel,
  leaveUpdate,
  employeeListQuery,
  podListQuery,
  resourceListQuery,
  assignmentListQuery,
  brandProcessListQuery,
  coverageListQuery,
  calendarExceptionListQuery,
  availabilityListQuery,
  leaveListQuery,
  holidayListQuery,
  rosterListQuery,
  rosterGenerateBody,
  rosterEntryCreate,
  rosterEntryUpdate,
  confirmConflictsQuery,
};
