/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - SHARED SERVICE HELPERS
 * Reusable validation, formatting, pagination, and decimal arithmetic helpers.
 * =============================================================================
 */

function createServiceError(
  message,
  statusCode = 400,
  code = 'VALIDATION_ERROR',
  errors = null,
  details = null
) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  if (errors) err.errors = errors;
  if (details) err.details = details;
  return err;
}

function escapeLikePattern(str) {
  return String(str).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function normalizeBooleanFlag(val, defaultVal = 1) {
  if (val === undefined || val === null || val === '') return defaultVal;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return val ? 1 : 0;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'aktif', 'active', 'yes', 'ya'].includes(s)) return 1;
  if (['0', 'false', 'nonaktif', 'inactive', 'no', 'tidak'].includes(s)) return 0;
  return defaultVal;
}

function parsePositiveInt(val, fieldLabel = 'ID') {
  const parsed = Number(val);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw createServiceError(`${fieldLabel} tidak valid.`, 400, 'INVALID_ID');
  }
  return parsed;
}

function parsePagination(query = {}, { defaultLimit = 12, maxLimit = 100 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

/**
 * Validates and rounds numeric quantity respecting unit decimal capabilities.
 * Uses integer scaling to prevent IEEE 754 float precision artifacts.
 */
function parseAndValidateQuantity(
  rawValue,
  { allowDecimal = true, decimalPrecision = 3, allowNegative = false, fieldLabel = 'Jumlah stok' } = {}
) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    throw createServiceError(`${fieldLabel} wajib diisi.`, 400, 'INVALID_QUANTITY');
  }

  const normalized =
    typeof rawValue === 'string' ? rawValue.trim().replace(',', '.') : String(rawValue);
  const parsed = Number(normalized);

  if (!Number.isFinite(parsed)) {
    throw createServiceError(`${fieldLabel} harus berupa angka yang valid.`, 400, 'INVALID_QUANTITY');
  }

  if (!allowNegative && parsed < 0) {
    throw createServiceError(`${fieldLabel} tidak boleh bernilai negatif.`, 400, 'NEGATIVE_QUANTITY');
  }

  if (!allowDecimal && !Number.isInteger(parsed)) {
    throw createServiceError(
      `${fieldLabel} harus berupa bilangan bulat untuk satuan yang dipilih.`,
      400,
      'DECIMAL_NOT_ALLOWED'
    );
  }

  const precision = allowDecimal ? Math.min(4, Math.max(0, Number(decimalPrecision) || 3)) : 0;
  const factor = Math.pow(10, precision);
  return Math.round((parsed + Number.EPSILON) * factor) / factor;
}

/**
 * Exact 3-decimal scaling helper for DECIMAL(18,3) inventory arithmetic without float drift.
 */
function toMilliUnits(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + (num >= 0 ? Number.EPSILON : -Number.EPSILON)) * 1000);
}

function fromMilliUnits(milli) {
  return Number((milli / 1000).toFixed(3));
}

module.exports = {
  createServiceError,
  escapeLikePattern,
  normalizeBooleanFlag,
  parsePositiveInt,
  parsePagination,
  parseAndValidateQuantity,
  toMilliUnits,
  fromMilliUnits
};

