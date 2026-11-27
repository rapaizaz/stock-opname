/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - SHARED CONTROLLER HELPERS
 * Normalizes operational service errors uniformly across REST controllers.
 * =============================================================================
 */

/**
 * Sends a structured JSON error when a service throws a known operational error,
 * or forwards unexpected errors to centralized Express errorHandler.
 */
function handleControllerError(err, res, next) {
  if (err && err.statusCode) {
    const payload = {
      success: false,
      code: err.code || 'ERROR',
      message: err.message
    };
    if (err.errors) {
      payload.errors = err.errors;
    }
    if (err.details) {
      payload.details = err.details;
    }
    return res.status(err.statusCode).json(payload);
  }
  return next(err);
}

module.exports = {
  handleControllerError
};

