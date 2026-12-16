const { PORT, NODE_ENV, frontendOrigins } = require('./config/env');
const prisma = require('./db/prisma');
const { createApp } = require('./app');

const app = createApp({ prismaClient: prisma, frontendOrigins });
const server = app.listen(PORT, () => {
  console.log(`Roster API listening on port ${PORT} (${NODE_ENV})`);
});

async function shutdown(signal) {
  console.log(`${signal} received; closing API server.`);
  server.close(async (closeError) => {
    if (closeError) {
      console.error('Failed to close HTTP server cleanly:', closeError);
      process.exitCode = 1;
    }
    await prisma.$disconnect();
    process.exit();
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
