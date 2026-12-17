require('dotenv').config();

const prisma = require('../src/db/prisma');
const {
  hashPassword,
  createTemporaryPassword,
  normalizeEmail,
} = require('../src/services/auth.service');

async function main() {
  const email = process.env.BOOTSTRAP_MANAGER_EMAIL;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set BOOTSTRAP_MANAGER_EMAIL to the existing manager email before running this command.');
  }

  const normalizedEmail = normalizeEmail(email);
  const manager = await prisma.user.findFirst({
    where: { role: 'MANAGER', email: normalizedEmail },
  });
  if (!manager) {
    const managers = await prisma.user.findMany({
      where: { role: 'MANAGER' },
      select: { email: true },
    });
    if (managers.length === 0) {
      throw new Error('No manager account exists in this database.');
    }
    throw new Error(
      `No manager account exists with that email. Existing manager email(s): ${managers.map((item) => item.email).join(', ')}`,
    );
  }

  const temporaryPassword = createTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: manager.id },
      data: { passwordHash, isActive: true, mustChangePassword: true },
    });
    await tx.userSession.deleteMany({ where: { userId: manager.id } });
  });

  console.log(`Manager password reset for ${normalizedEmail}.`);
  console.log(`Temporary password (shown once): ${temporaryPassword}`);
  console.log('Sign in and change this password immediately.');
}

main()
  .catch((error) => {
    console.error('Manager password reset failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
