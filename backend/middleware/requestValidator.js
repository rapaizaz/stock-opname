/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ZOD REQUEST VALIDATOR MIDDLEWARE
 * Validates req.body, req.query, and req.params consistently across endpoints.
 * =============================================================================
 */

const { ZodError } = require('zod');

/**
 * Formats Zod validation issues into clean field-level messages.
 * @param {import('zod').ZodIssue[]} issues
 */
function formatZodIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path && issue.path.length > 0 ? issue.path.join('.') : 'root',
    message: issue.message,
    code: issue.code
  }));
}

/**
 * Middleware factory for validating Express request body, query, and params via Zod.
 * @param {object} schemas
 * @param {import('zod').ZodTypeAny} [schemas.body]
 * @param {import('zod').ZodTypeAny} [schemas.query]
 * @param {import('zod').ZodTypeAny} [schemas.params]
 */
function validateRequest(schemas = {}) {
  return (req, res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      return next();
    } catch (error) {
      if (error instanceof ZodError) {
        const formatted = formatZodIssues(error.issues || []);
        const firstMessage =
          formatted.length > 0
            ? formatted[0].message
            : 'Data permintaan tidak valid.';

        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: firstMessage,
          errors: formatted
        });
      }
      return next(error);
    }
  };
}

module.exports = {
  validateRequest,
  formatZodIssues
};

