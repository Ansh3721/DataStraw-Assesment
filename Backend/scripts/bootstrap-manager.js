require('dotenv').config();

const prisma = require('../src/db/prisma');
const { hashPassword, createTemporaryPassword, normalizeEmail } = require('../src/services/auth.service');

async function main() {
  const email = process.env.BOOTSTRAP_MANAGER_EMAIL;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set BOOTSTRAP_MANAGER_EMAIL to the initial manager email before running this command.');
  }
  const normalizedEmail = normalizeEmail(email);
  const existingManager = await prisma.user.findFirst({ where: { role: 'MANAGER' } });
  if (existingManager) {
    throw new Error('A manager account already exists; bootstrap is only available once.');
  }
  if (await prisma.user.findUnique({ where: { email: normalizedEmail } })) {
    throw new Error('That email is already assigned to an account.');
  }

  const temporaryPassword = createTemporaryPassword();
  await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash: await hashPassword(temporaryPassword),
      role: 'MANAGER',
      mustChangePassword: true,
    },
  });
  console.log(`Manager account created for ${normalizedEmail}.`);
  console.log(`Temporary password (shown once): ${temporaryPassword}`);
  console.log('Sign in and change this password immediately.');
}

main()
  .catch((error) => {
    console.error('Manager bootstrap failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
