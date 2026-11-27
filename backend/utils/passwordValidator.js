/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PASSWORD STRENGTH & SECURITY VALIDATOR
 * Enforces >= 12 chars, blocks common/weak passwords, sequential & repeating chars
 * =============================================================================
 */

const MIN_PASSWORD_LENGTH = 12;

const COMMON_WEAK_SUBSTRINGS = [
  'password',
  'passw0rd',
  '123456',
  '234567',
  '345678',
  '456789',
  '654321',
  'qwerty',
  'asdfgh',
  'zxcvbn',
  'admin123',
  'administrator',
  'welcome',
  'letmein',
  'stockopname',
  'adityacreatives',
  'ostock',
  'perusahaan',
  'changeme',
  'iloveyou',
  'abc123',
  '111111',
  '000000',
  'default',
  'temp123'
];

/**
 * Validate a candidate password against ACM security policy
 * @param {string} password
 * @param {object} context - optional { username, email, name }
 * @returns {{ valid: boolean, message: string|null, errors: string[], score: number }}
 */
function validatePasswordPolicy(password, context = {}) {
  const errors = [];

  if (typeof password !== 'string' || password.length === 0) {
    return {
      valid: false,
      message: 'Password wajib diisi.',
      errors: ['Password wajib diisi.'],
      score: 0
    };
  }

  // 1. Minimum length check (12 characters)
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`Password minimal harus ${MIN_PASSWORD_LENGTH} karakter.`);
  }

  if (password.length > 128) {
    errors.push('Password maksimal 128 karakter.');
  }

  // 2. Character classes check
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const classesCount = [hasLower, hasUpper, hasDigit, hasSpecial].filter(Boolean).length;

  if (!hasLower || !hasUpper || !hasDigit) {
    errors.push('Password harus mengandung huruf besar, huruf kecil, dan angka.');
  } else if (classesCount < 3) {
    errors.push('Password harus mengombinasikan minimal 3 jenis karakter (huruf besar, huruf kecil, angka, simbol).');
  }

  // 3. Repeated character runs (e.g., 'aaaa', '1111')
  if (/(.)\1{3,}/.test(password)) {
    errors.push('Password tidak boleh mengandung karakter yang berulang secara berturut-turut.');
  }

  // 4. Common / weak password blocklist
  const lowerPwd = password.toLowerCase();
  for (const weak of COMMON_WEAK_SUBSTRINGS) {
    if (lowerPwd.includes(weak)) {
      errors.push('Password terlalu umum atau mudah ditebak. Gunakan kombinasi yang lebih unik.');
      break;
    }
  }

  // 5. Avoid containing user identity (username / email local-part)
  const cleanUsername = context.username ? String(context.username).trim().toLowerCase() : '';
  const cleanEmailLocal = context.email ? String(context.email).trim().toLowerCase().split('@')[0] : '';

  if (cleanUsername.length >= 3 && lowerPwd.includes(cleanUsername)) {
    errors.push('Password tidak boleh mengandung username Anda.');
  }
  if (cleanEmailLocal.length >= 3 && lowerPwd.includes(cleanEmailLocal)) {
    errors.push('Password tidak boleh mengandung bagian email Anda.');
  }

  // Calculate score (0-4)
  let score = 0;
  if (password.length >= MIN_PASSWORD_LENGTH) score++;
  if (hasLower && hasUpper) score++;
  if (hasDigit) score++;
  if (hasSpecial || password.length >= 16) score++;
  if (errors.length > 0 && score > 1) score = Math.min(score, 2);

  return {
    valid: errors.length === 0,
    message: errors.length > 0 ? errors[0] : null,
    errors,
    score
  };
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  validatePasswordPolicy
};

