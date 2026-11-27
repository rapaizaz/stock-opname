/**
 * =============================================================================
 * Standard API Response Formatter
 * =============================================================================
 */

function successResponse(res, message = 'Success', data = null, statusCode = 200) {
  const payload = {
    success: true,
    message
  };

  if (data !== null && data !== undefined) {
    if (typeof data === 'object' && !Array.isArray(data)) {
      Object.assign(payload, data);
    } else {
      payload.data = data;
    }
  }

  return res.status(statusCode).json(payload);
}

function errorResponse(res, message = 'Error', statusCode = 500, details = null) {
  const payload = {
    success: false,
    message
  };

  if (details !== null && details !== undefined) {
    payload.details = details;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  successResponse,
  errorResponse
};

