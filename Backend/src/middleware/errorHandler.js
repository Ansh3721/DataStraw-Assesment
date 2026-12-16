const { ZodError } = require('zod');
const HttpError = require('../utils/httpError');

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request data is invalid.',
        details: error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
        requestId: req.requestId,
      },
    });
  }

  if (error instanceof HttpError) {
    if (error.status >= 500) {
      console.error(`[${req.requestId}] ${error.code}:`, error.cause || error);
    }
    return res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
        requestId: req.requestId,
      },
    });
  }

  if (error && error.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must contain valid JSON.',
        requestId: req.requestId,
      },
    });
  }

  if (error && error.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'REQUEST_TOO_LARGE',
        message: 'Request body exceeds the 1 MB limit.',
        requestId: req.requestId,
      },
    });
  }

  if (error && error.code === 'P2000' && error.clientVersion) {
    return res.status(400).json({
      error: {
        code: 'INVALID_FIELD_VALUE',
        message: 'One or more values exceed the allowed database field size.',
        requestId: req.requestId,
      },
    });
  }

  if (error && error.code === 'P2002' && error.clientVersion) {
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: 'A record with the same unique value already exists.',
        requestId: req.requestId,
      },
    });
  }

  if (error && error.code === 'P2025' && error.clientVersion) {
    return res.status(404).json({
      error: {
        code: 'RESOURCE_NOT_FOUND',
        message: 'The requested record does not exist.',
        requestId: req.requestId,
      },
    });
  }

  if (
    error
    && (error.code === 'P2003' || error.code === 'P2014')
    && error.clientVersion
  ) {
    return res.status(409).json({
      error: {
        code: 'RELATION_CONFLICT',
        message: 'This change conflicts with related records.',
        requestId: req.requestId,
      },
    });
  }

  if (error && ['P1001', 'P1002'].includes(error.code) && error.clientVersion) {
    return res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'The database is temporarily unavailable.',
        requestId: req.requestId,
      },
    });
  }

  console.error(`[${req.requestId}] Unhandled request error:`, error);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
      requestId: req.requestId,
    },
  });
}

module.exports = errorHandler;
