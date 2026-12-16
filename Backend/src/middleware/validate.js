function validate(schemas) {
  return function validateRequest(req, res, next) {
    try {
      req.validated = {};
      for (const [part, schema] of Object.entries(schemas)) {
        req.validated[part] = schema.parse(req[part]);
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = validate;
