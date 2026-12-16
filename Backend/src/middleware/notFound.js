const HttpError = require('../utils/httpError');

function notFound(req, res, next) {
  next(new HttpError(404, 'NOT_FOUND', `No route matches ${req.method} ${req.path}`));
}

module.exports = notFound;
