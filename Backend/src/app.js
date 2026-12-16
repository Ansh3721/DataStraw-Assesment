const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const prisma = require('./db/prisma');
const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const requestId = require('./middleware/requestId');
const apiRoutes = require('./routes');
const HttpError = require('./utils/httpError');
const asyncHandler = require('./middleware/asyncHandler');
const { sendData } = require('./utils/response');

function createApp({ prismaClient = prisma, frontendOrigins = ['http://localhost:5173'] } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || frontendOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new HttpError(403, 'CORS_ORIGIN_DENIED', 'This origin is not allowed.'));
    },
  }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (req, res) => sendData(res, {
    service: 'Smart Roster API',
    health: '/health',
  }));

  const healthCheck = asyncHandler(async (req, res) => {
    try {
      await prismaClient.$queryRawUnsafe('SELECT 1');
      return sendData(res, { status: 'ok', database: 'connected' });
    } catch (error) {
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'The database is temporarily unavailable.',
        undefined,
        { cause: error },
      );
    }
  });
  app.get(['/health', '/api/health'], healthCheck);

  app.use('/api', apiRoutes(prismaClient));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
