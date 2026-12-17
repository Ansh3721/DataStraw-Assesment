const {
  PrismaClient,
  WorkingCalendarType,
  AvailabilityStatus,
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
  await prisma.leaveRequest.deleteMany({
    where: { id: { in: ['seed-approved-leave', 'seed-pending-leave'] } },
  });
  await prisma.employeeSchedulingPreference.deleteMany({});
  await prisma.employeeAvailability.deleteMany({
    where: {
      OR: [
        { status: AvailabilityStatus.UNAVAILABLE },
        { status: AvailabilityStatus.COMP_OFF },
      ],
    },
  });
  await prisma.brandProcessCalendarException.deleteMany({});
  await prisma.publicHoliday.deleteMany({
    where: { region: { in: ['COMPANY', 'WEST'] } },
  });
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
      const calendarType = WorkingCalendarType.SUNDAYS_AND_HOLIDAYS_OFF;
      const brandProcess = await prisma.brandProcess.upsert({
        where: { brandId_processId: { brandId: brand.id, processId: process.id } },
        update: {
          calendarType,
          worksOnSunday: false,
          worksOnHoliday: false,
        },
        create: {
          brandId: brand.id,
          processId: process.id,
          calendarType,
          worksOnSunday: false,
          worksOnHoliday: false,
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

    for (const employeeIndex of employeeIndexes) {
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
    await prisma.coverageRequirement.deleteMany({
      where: {
        brandProcessId: brandProcess.id,
        dayOfWeek: 1,
        effectiveFrom: null,
        effectiveTo: null,
      },
    });
    const coverageRules = [{ dayOfWeek: null, minimumStaff: baseStaff }];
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
  await prisma.employeeWeeklyOff.deleteMany({
    where: { employeeId: { in: employees.map((employee) => employee.id) } },
  });
  await prisma.employeeWeeklyOff.createMany({
    data: employees.map((employee) => ({ employeeId: employee.id, dayOfWeek: 0 })),
  });

  const publicHolidays = [
    { date: addDays(nextMonthStart, 14), name: 'Demo Company Holiday', region: 'COMPANY' },
  ];
  for (const holiday of publicHolidays) {
    await prisma.publicHoliday.upsert({
      where: { date_name_region: holiday },
      update: {},
      create: holiday,
    });
  }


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
