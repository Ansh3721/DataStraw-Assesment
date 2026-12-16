const { frontendOrigins } = require('./src/config/env');
const prisma = require('./src/db/prisma');
const { createApp } = require('./src/app');

module.exports = createApp({ prismaClient: prisma, frontendOrigins });
