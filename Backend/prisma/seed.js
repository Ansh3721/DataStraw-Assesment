const {
  PrismaClient,
  WorkingCalendarType,
  AvailabilityStatus,
  PreferenceType,
  LeaveType,
  LeaveStatus,
} = require('@prisma/client');

const prisma = new PrismaClient();
const dateOnly = (year, monthIndex, day) => new Date(Date.UTC(year, monthIndex, day));
const addDays = (date, days) => new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

const processes = [
  { code: 'CS', name: 'Customer Support', description: 'Customer queries and service recovery' },
  { code: 'ACC', name: 'Abandoned Cart Conversions', description: 'Cart recovery and conversion support' },
  { code: 'RET', name: 'Retention', description: 'Customer retention and repeat-purchase support' },
  { code: 'NDR', name: 'Non-Delivery Report Management', description: 'Delivery exception and NDR resolution' },
];

const brandNames = [
  'Aster & Oak', 'Blue Harbor', 'Cedar Lane', 'Daylight Goods', 'Elm & Iron',
  'Fern Collective', 'Golden Hour', 'Hearthside', 'Indigo Market', 'Juniper House',
  'Kindred Supply', 'Lumen Living', 'Mosaic Works', 'Northstar Co.', 'Olive & Thread',
  'Pinecrest Goods', 'Quiet River', 'Riverstone', 'Solstice Studio', 'True North',
];

const firstNames = [
  'Aarav', 'Aditi', 'Advait', 'Anaya', 'Arjun', 'Diya', 'Ishaan', 'Kavya', 'Kabir', 'Meera',
  'Neel', 'Nisha', 'Pranav', 'Riya', 'Samar', 'Sara', 'Tara', 'Vihaan', 'Zoya', 'Mihir',
  'Ira', 'Reyansh', 'Myra', 'Dev', 'Sana', 'Om', 'Anika', 'Kian', 'Pihu', 'Rohan',
];

const lastNames = [
  'Shah', 'Mehta', 'Rao', 'Kapoor', 'Nair', 'Iyer', 'Das', 'Joshi', 'Patel', 'Khan',
  'Menon', 'Bose', 'Kulkarni', 'Reddy', 'Sethi', 'Pillai', 'Malhotra', 'Jain', 'Sen', 'Ghosh',
];

async function main() {
  const pods = await Promise.all(
    ['Coastal', 'Highland', 'Metro', 'River', 'Summit'].map((name, index) =>
      prisma.pod.upsert({
        where: { name: `${name} Pod` },
        update: { description: `Operations pod ${index + 1}` },
        create: { name: `${name} Pod`, description: `Operations pod ${index + 1}` },
      }),
    ),
  );

  const employees = [];
  for (let index = 0; index < 30; index += 1) {
    const employee = await prisma.employee.upsert({
      where: { employeeCode: `DS-${String(index + 1).padStart(3, '0')}` },
      update: {
        firstName: firstNames[index],
        lastName: lastNames[index % lastNames.length],
        podId: pods[index % pods.length].id,
      },
      create: {
        employeeCode: `DS-${String(index + 1).padStart(3, '0')}`,
        firstName: firstNames[index],
        lastName: lastNames[index % lastNames.length],
        email: `employee${String(index + 1).padStart(2, '0')}@example.com`,
        podId: pods[index % pods.length].id,
      },
    });
    employees.push(employee);
  }

  for (let index = 0; index < pods.length; index += 1) {
    await prisma.pod.update({
      where: { id: pods[index].id },
      data: { leadEmployeeId: employees[index * 6].id },
    });
  }

  const processRecords = [];
  for (const process of processes) {
    processRecords.push(await prisma.process.upsert({
      where: { code: process.code },
      update: { name: process.name, description: process.description },
      create: process,
    }));
  }

  const brands = [];
  for (let index = 0; index < brandNames.length; index += 1) {
    const name = brandNames[index];
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    brands.push(await prisma.brand.upsert({
      where: { slug },
      update: { name },
      create: { name, slug },
    }));
  }

  const brandProcessRecords = [];
  for (let brandIndex = 0; brandIndex < brands.length; brandIndex += 1) {
    const brand = brands[brandIndex];
    const processIndexes = [0, 1, 2, 3].filter((processIndex) => {
      if (brandIndex % 4 === 0) return true;
      return (brandIndex + processIndex) % 3 !== 0;
    });

    for (const processIndex of processIndexes) {
      const process = processRecords[processIndex];
      const calendarType = [
        WorkingCalendarType.EVERY_DAY,
        WorkingCalendarType.EXCEPT_PUBLIC_HOLIDAYS,
        WorkingCalendarType.SUNDAYS_AND_HOLIDAYS_OFF,
        WorkingCalendarType.CUSTOM,
      ][(brandIndex + processIndex) % 4];
      const brandProcess = await prisma.brandProcess.upsert({
        where: { brandId_processId: { brandId: brand.id, processId: process.id } },
        update: {
          calendarType,
          worksOnSunday: [
            WorkingCalendarType.EVERY_DAY,
            WorkingCalendarType.EXCEPT_PUBLIC_HOLIDAYS,
          ].includes(calendarType),
          worksOnHoliday: calendarType === WorkingCalendarType.EVERY_DAY,
        },
        create: {
          brandId: brand.id,
          processId: process.id,
          calendarType,
          worksOnSunday: [
            WorkingCalendarType.EVERY_DAY,
            WorkingCalendarType.EXCEPT_PUBLIC_HOLIDAYS,
          ].includes(calendarType),
          worksOnHoliday: calendarType === WorkingCalendarType.EVERY_DAY,
        },
      });
      brandProcessRecords.push({ brandIndex, processIndex, brandProcess });
    }
  }

  for (const { brandIndex, processIndex, brandProcess } of brandProcessRecords) {
    let employeeIndexes;
    if (brandIndex < 16) {
      employeeIndexes = [brandIndex];
    } else {
      const multiBrandIndex = brandIndex - 16;
      const teamSize = multiBrandIndex < 2 ? 2 : 3;
      const start = 16 + multiBrandIndex * 3;
      employeeIndexes = Array.from({ length: teamSize }, (_, offset) => start + offset);
    }

    const selectedEmployees = brandIndex < 16
      ? employeeIndexes
      : employeeIndexes.filter((employeeIndex, teamIndex) => (
        processIndex === (brandIndex - 16) % 4
          ? true
          : (employeeIndex + processIndex + teamIndex) % 2 === 0
      ));

    for (const employeeIndex of selectedEmployees) {
      await prisma.employeeBrandProcessAssignment.upsert({
        where: {
          employeeId_brandProcessId: {
            employeeId: employees[employeeIndex].id,
            brandProcessId: brandProcess.id,
          },
        },
        update: {},
        create: {
          employeeId: employees[employeeIndex].id,
          brandProcessId: brandProcess.id,
        },
      });
    }

    const baseStaff = brandIndex < 16 ? 1 : (brandIndex < 18 ? 2 : 3);
    const coverageRules = [
      { dayOfWeek: null, minimumStaff: baseStaff },
      ...(brandIndex % 5 === 0
        ? [{ dayOfWeek: 1, minimumStaff: baseStaff + 1 }]
        : []),
    ];
    for (const rule of coverageRules) {
      const existingRule = await prisma.coverageRequirement.findFirst({
        where: {
          brandProcessId: brandProcess.id,
          dayOfWeek: rule.dayOfWeek,
          effectiveFrom: null,
          effectiveTo: null,
        },
      });
      if (existingRule) {
        await prisma.coverageRequirement.update({
          where: { id: existingRule.id },
          data: { minimumStaff: rule.minimumStaff },
        });
      } else {
        await prisma.coverageRequirement.create({
          data: { brandProcessId: brandProcess.id, ...rule },
        });
      }
    }
  }

  const today = new Date();
  const nextMonthStart = dateOnly(today.getUTCFullYear(), today.getUTCMonth() + 1, 1);
  for (let index = 0; index < employees.length; index += 1) {
    const firstOff = index % 7;
    await prisma.employeeWeeklyOff.upsert({
      where: { employeeId_dayOfWeek: { employeeId: employees[index].id, dayOfWeek: firstOff } },
      update: {},
      create: { employeeId: employees[index].id, dayOfWeek: firstOff },
    });
    if (index % 3 === 0) {
      const secondOff = (firstOff + 3) % 7;
      await prisma.employeeWeeklyOff.upsert({
        where: { employeeId_dayOfWeek: { employeeId: employees[index].id, dayOfWeek: secondOff } },
        update: {},
        create: { employeeId: employees[index].id, dayOfWeek: secondOff },
      });
    }

    const preference = index % 2 === 0
      ? PreferenceType.PREFERRED_WEEKLY_OFF
      : PreferenceType.PREFERRED_WORKING_DAY;
    const preferredDay = (firstOff + (index % 2 === 0 ? 1 : 2)) % 7;
    await prisma.employeeSchedulingPreference.upsert({
      where: {
        employeeId_dayOfWeek_preference: {
          employeeId: employees[index].id,
          dayOfWeek: preferredDay,
          preference,
        },
      },
      update: {},
      create: {
        employeeId: employees[index].id,
        dayOfWeek: preferredDay,
        preference,
        note: 'Non-binding scheduling preference for roster balancing',
      },
    });
  }

  const publicHolidays = [
    { date: nextMonthStart, name: 'Demo Company Holiday', region: 'COMPANY' },
    { date: addDays(nextMonthStart, 14), name: 'Regional Operations Holiday', region: 'WEST' },
  ];
  for (const holiday of publicHolidays) {
    await prisma.publicHoliday.upsert({
      where: { date_name_region: holiday },
      update: {},
      create: holiday,
    });
  }

  await prisma.leaveRequest.upsert({
    where: { id: 'seed-approved-leave' },
    update: {},
    create: {
      id: 'seed-approved-leave',
      employeeId: employees[0].id,
      startDate: addDays(nextMonthStart, 4),
      endDate: addDays(nextMonthStart, 5),
      type: LeaveType.PLANNED,
      status: LeaveStatus.APPROVED,
      reason: 'Scheduled personal leave for roster validation demo',
    },
  });
  await prisma.leaveRequest.upsert({
    where: { id: 'seed-pending-leave' },
    update: {},
    create: {
      id: 'seed-pending-leave',
      employeeId: employees[1].id,
      startDate: addDays(nextMonthStart, 9),
      endDate: addDays(nextMonthStart, 9),
      type: LeaveType.OTHER,
      status: LeaveStatus.PENDING,
      reason: 'Pending request for demo',
    },
  });

  await prisma.employeeAvailability.upsert({
    where: {
      employeeId_date: {
        employeeId: employees[2].id,
        date: addDays(nextMonthStart, 7),
      },
    },
    update: { status: AvailabilityStatus.UNAVAILABLE },
    create: {
      employeeId: employees[2].id,
      date: addDays(nextMonthStart, 7),
      status: AvailabilityStatus.UNAVAILABLE,
      note: 'Unavailable for a scheduled appointment',
    },
  });
  await prisma.employeeAvailability.upsert({
    where: {
      employeeId_date: {
        employeeId: employees[3].id,
        date: addDays(nextMonthStart, 11),
      },
    },
    update: { status: AvailabilityStatus.COMP_OFF },
    create: {
      employeeId: employees[3].id,
      date: addDays(nextMonthStart, 11),
      status: AvailabilityStatus.COMP_OFF,
      note: 'Earned compensatory day off',
    },
  });

  const exceptionTarget = brandProcessRecords.find((record) => record.brandIndex === 0);
  await prisma.brandProcessCalendarException.upsert({
    where: {
      brandProcessId_date: {
        brandProcessId: exceptionTarget.brandProcess.id,
        date: addDays(nextMonthStart, 2),
      },
    },
    update: { isOperational: true, note: 'One-off extended operations day' },
    create: {
      brandProcessId: exceptionTarget.brandProcess.id,
      date: addDays(nextMonthStart, 2),
      isOperational: true,
      note: 'One-off extended operations day',
    },
  });

  console.log('Seed complete: 30 employees, 5 pods, 20 brands, 4 processes and roster configuration data.');
}

main()
  .catch((error) => {
    console.error('Database seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
