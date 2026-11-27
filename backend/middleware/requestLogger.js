/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - SAFE HTTP REQUEST LOGGER
 * Logs method, URL path, status code, and latency without leaking headers,
 * cookies, tokens, or request payloads.
 * =============================================================================
 */

function requestLogger(req, res, next) {
  if (process.env.NODE_ENV === 'test') {
    return next();
  }

  const startHr = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startHr) / 1e6;
    const cleanPath = String(req.originalUrl || req.url || '').split('?')[0];
    console.info(
      `[HTTP] ${req.method} ${cleanPath} -> ${res.statusCode} (${durationMs.toFixed(1)} ms)`
    );
  });

  next();
}

module.exports = requestLogger;

