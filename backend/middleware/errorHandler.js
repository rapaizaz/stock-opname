/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - CENTRALIZED ERROR HANDLER
 * Normalizes application, Zod validation, and MySQL errors safely.
 * =============================================================================
 */

const { ZodError } = require('zod');

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || err.status || 500;
  let errorCode = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Internal Server Error';
  let validationErrors = err.errors || null;

  if (err instanceof ZodError) {
    statusCode = 400;
    errorCode = 'VALIDATION_ERROR';
    validationErrors = (err.issues || []).map((issue) => ({
      field: issue.path && issue.path.length > 0 ? issue.path.join('.') : 'root',
      message: issue.message,
      code: issue.code
    }));
    message = validationErrors[0] ? validationErrors[0].message : 'Validasi input gagal.';
  } else if (err && err.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    errorCode = 'DUPLICATE_ENTRY';
    message = 'Data duplikat terdeteksi dan melanggar batasan unik database.';
  } else if (
    err &&
    (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_ROW_IS_REFERENCED_2')
  ) {
    statusCode = 400;
    errorCode = 'FOREIGN_KEY_CONSTRAINT';
    message = 'Referensi data terkait tidak valid atau masih digunakan oleh data lain.';
  } else if (err && err.type === 'entity.parse.failed') {
    statusCode = 400;
    errorCode = 'INVALID_JSON';
    message = 'Format JSON pada request body tidak valid.';
  } else if (err && err.type === 'entity.too.large') {
    statusCode = 413;
    errorCode = 'FILE_TOO_LARGE';
    message = 'Ukuran file atau payload request melebihi batas maksimal server.';
  }

  const isDev = process.env.NODE_ENV === 'development';

  const response = {
    success: false,
    code: errorCode,
    message
  };

  if (validationErrors) {
    response.errors = validationErrors;
  }

  // Only expose stack trace in development
  if (isDev && err.stack) {
    response.stack = err.stack;
  }

  // Prevent noisy test error logs during automated testing
  if (process.env.NODE_ENV !== 'test') {
    console.error(`[ERROR] ${req.method} ${req.originalUrl} -`, message);
  }

  res.status(statusCode).json(response);
}

module.exports = errorHandler;
