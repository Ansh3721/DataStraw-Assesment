require('dotenv').config();

const prisma = require('../src/db/prisma');

async function main() {
  if (process.env.RESET_DEMO_DATABASE !== 'YES') {
    throw new Error('Set RESET_DEMO_DATABASE=YES to remove generated demo rosters and seed constraints.');
  }

  await prisma.$transaction([
    prisma.roster.deleteMany({}),
    prisma.leaveRequest.deleteMany({}),
    prisma.employeeAvailability.deleteMany({}),
    prisma.employeeSchedulingPreference.deleteMany({}),
    prisma.brandProcessCalendarException.deleteMany({}),
  ]);

  console.log('Demo reset complete: rosters, leave requests, availability exceptions, preferences, and calendar exceptions removed.');
  console.log('Run npm run db:seed to restore the clean 30-employee demo catalog.');
}

main()
  .catch((error) => {
    console.error('Demo reset failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
