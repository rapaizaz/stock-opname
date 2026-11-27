/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - CENTRALIZED FRONTEND API CONFIG
 * Phase 01 Integration Preparation (O-Stock ACM)
 *
 * Purpose:
 * - Provides a single source of truth for API base URL, timeout, credentials,
 *   CSRF header injection, and endpoint definitions across all frontend pages.
 * - Existing mock datasets on Dashboard, Stock Opname, Data Barang, and Laporan
 *   remain intact during Phase 01 and will migrate step-by-step in Phase 02+.
 * =============================================================================
 */

(function (globalScope) {
  'use strict';

  const DEV_STATIC_PORTS = ['5500', '5501', '5502', '8080', '5173'];

  function resolveApiBaseUrl() {
    if (globalScope.__OSTOCK_API_BASE__) {
      return String(globalScope.__OSTOCK_API_BASE__).replace(/\/+$/, '');
    }

    const loc = globalScope.location;
    if (
      loc &&
      loc.protocol &&
      loc.protocol.startsWith('http') &&
      !DEV_STATIC_PORTS.includes(loc.port)
    ) {
      return `${loc.origin}/api`;
    }

    const apiHost = loc && loc.hostname === '127.0.0.1' ? '127.0.0.1' : 'localhost';
    return `http://${apiHost}:3000/api`;
  }

  function resolveFrontendOrigin() {
    if (globalScope.__OSTOCK_FRONTEND_ORIGIN__) {
      return String(globalScope.__OSTOCK_FRONTEND_ORIGIN__).replace(/\/+$/, '');
    }

    const loc = globalScope.location;
    if (loc && loc.protocol && loc.protocol.startsWith('http')) {
      return new URL('.', loc.href).href.replace(/\/+$/, '');
    }

    return 'http://localhost:3000';
  }

  function resolveRedirectUrl(targetPath, defaultPath = 'dashboard.html') {
    const fallbackRelative = String(defaultPath || 'dashboard.html').replace(/^\/+/, '');
    const base = resolveFrontendOrigin();
    const raw = targetPath === undefined || targetPath === null ? '' : String(targetPath).trim();

    if (!raw) {
      return `${base}/${fallbackRelative}`;
    }

    // Never redirect to drive-letter paths (e.g. C:/dashboard.html) or file:// URLs
    if (/^[a-zA-Z]:[\\/]/.test(raw) || /^file:/i.test(raw)) {
      return `${base}/${fallbackRelative}`;
    }

    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw);
        const baseOrigin = new URL(base).origin;
        if (parsed.origin === baseOrigin) {
          return parsed.href;
        }
      } catch (_err) {
        // Fall through to safe base + fallback
      }
      return `${base}/${fallbackRelative}`;
    }

    const normalizedRelative = raw.replace(/^\/+/, '');
    return `${base}/${normalizedRelative}`;
  }

  const API_BASE_URL = resolveApiBaseUrl();
  const FRONTEND_ORIGIN = resolveFrontendOrigin();

  const ENDPOINTS = Object.freeze({
    system: Object.freeze({
      health: '/health',
      foundation: '/foundation'
    }),
    auth: Object.freeze({
      login: '/auth/login',
      me: '/auth/me',
      logout: '/auth/logout',
      csrfToken: '/auth/csrf-token',
      changeTemporaryPassword: '/auth/change-temporary-password',
      forgotPassword: '/auth/forgot-password',
      verifyResetOtp: '/auth/verify-reset-otp',
      resetPassword: '/auth/reset-password',
      resendResetOtp: '/auth/resend-reset-otp'
    }),
    users: Object.freeze({
      base: '/users',
      byId: (id) => `/users/${encodeURIComponent(id)}`,
      status: (id) => `/users/${encodeURIComponent(id)}/status`
    }),
    // Planned for Phase 02 & Phase 03 operational modules (backend contracts documented)
    dashboard: Object.freeze({
      overview: '/dashboard/overview',
      summary: '/dashboard/summary',
      chart: '/dashboard/opname-chart',
      recentActivities: '/dashboard/recent-activities'
    }),
    master: Object.freeze({
      warehouses: '/warehouses',
      warehouseSummary: '/warehouses/summary',
      warehouseById: (id) => `/warehouses/${encodeURIComponent(id)}`,
      warehouseAreas: (id) => `/warehouses/${encodeURIComponent(id)}/areas`,
      warehouseItems: (id) => `/warehouses/${encodeURIComponent(id)}/items`,
      warehouseStock: (id) => `/warehouses/${encodeURIComponent(id)}/stock`,
      areaById: (id) => `/areas/${encodeURIComponent(id)}`,
      areaItems: (id) => `/areas/${encodeURIComponent(id)}/items`,
      areaStock: (id) => `/areas/${encodeURIComponent(id)}/stock`,
      categories: '/categories',
      units: '/units'
    }),
    items: Object.freeze({
      base: '/items',
      byId: (id) => `/items/${encodeURIComponent(id)}`,
      byBarcode: (barcode) => `/items/by-barcode/${encodeURIComponent(String(barcode ?? '').trim())}`,
      byBarcodeQuery: (barcode) => `/items/by-barcode?barcode=${encodeURIComponent(String(barcode ?? '').trim())}`,
      locations: (id) => `/items/${encodeURIComponent(id)}/locations`,
      restore: (id) => `/items/${encodeURIComponent(id)}/restore`,
      importTemplate: '/items/import/template',
      importPreview: '/items/import/preview',
      importCommit: '/items/import/commit'
    }),
    opname: Object.freeze({
      sessions: '/opname/sessions',
      sessionById: (id) => `/opname/sessions/${encodeURIComponent(id)}`,
      sessionItems: (id) => `/opname/sessions/${encodeURIComponent(id)}/items`,
      submit: (id) => `/opname/sessions/${encodeURIComponent(id)}/submit`,
      approve: (id) => `/opname/sessions/${encodeURIComponent(id)}/approve`,
      reject: (id) => `/opname/sessions/${encodeURIComponent(id)}/reject`,
      approvals: (id) => `/opname/sessions/${encodeURIComponent(id)}/approvals`
    }),
    reports: Object.freeze({
      opname: '/reports/opname',
      exportExcel: '/reports/opname/export'
    }),
    profile: Object.freeze({
      base: '/profile',
      verifyEmail: '/profile/verify-email',
      avatar: '/profile/avatar',
      changePassword: '/profile/change-password',
      sessions: '/profile/sessions',
      sessionById: (id) => `/profile/sessions/${encodeURIComponent(id)}`,
      activities: '/profile/activities',
      preferences: '/profile/preferences'
    })
  });

  let cachedCsrfToken = null;

  function setCsrfToken(token) {
    cachedCsrfToken = token || null;
  }

  async function ensureCsrfToken() {
    if (cachedCsrfToken) return cachedCsrfToken;
    const response = await fetch(`${API_BASE_URL}${ENDPOINTS.auth.csrfToken}`, {
      method: 'GET',
      credentials: 'include'
    });
    if (response.ok) {
      const payload = await response.json().catch(() => ({}));
      cachedCsrfToken = payload.csrfToken || null;
    }
    return cachedCsrfToken;
  }

  async function apiFetch(endpointPath, options = {}) {
    const {
      method = 'GET',
      body = null,
      headers = {},
      timeoutMs = 15000,
      includeCsrf = !['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase())
    } = options;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const finalHeaders = {
        Accept: 'application/json',
        ...headers
      };

      const isFormDataBody = typeof FormData !== 'undefined' && body instanceof FormData;
      const isBinaryBody =
        isFormDataBody ||
        (typeof ArrayBuffer !== 'undefined' &&
          (body instanceof ArrayBuffer || ArrayBuffer.isView(body))) ||
        (typeof Blob !== 'undefined' && body instanceof Blob);

      if (body !== null && body !== undefined && !isBinaryBody && !finalHeaders['Content-Type']) {
        finalHeaders['Content-Type'] = 'application/json';
      }

      if (includeCsrf && !finalHeaders['X-CSRF-Token']) {
        const token = await ensureCsrfToken();
        if (token) finalHeaders['X-CSRF-Token'] = token;
      }

      const response = await fetch(`${API_BASE_URL}${endpointPath}`, {
        method,
        credentials: 'include',
        headers: finalHeaders,
        body:
          body !== null && body !== undefined && typeof body !== 'string' && !isBinaryBody
            ? JSON.stringify(body)
            : body,
        signal: controller ? controller.signal : undefined
      });

      const data = await response.json().catch(() => ({}));
      if (data && data.csrfToken) {
        cachedCsrfToken = data.csrfToken;
      }

      return {
        ok: response.ok,
        status: response.status,
        data
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  let userPreferencesState = {
    date_format: 'DD_MMM_YYYY',
    rows_per_page: 10,
    in_app_notifications: true
  };

  function setUserPreferences(prefs) {
    if (!prefs || typeof prefs !== 'object') return userPreferencesState;
    userPreferencesState = {
      date_format: prefs.date_format || userPreferencesState.date_format,
      rows_per_page: Number(prefs.rows_per_page) || userPreferencesState.rows_per_page,
      in_app_notifications:
        prefs.in_app_notifications !== undefined
          ? Boolean(prefs.in_app_notifications)
          : userPreferencesState.in_app_notifications
    };
    globalScope.__OSTOCK_USER_PREFERENCES__ = { ...userPreferencesState };
    return userPreferencesState;
  }

  function getUserPreferences() {
    return { ...userPreferencesState };
  }

  function formatDateByPreference(rawDate, { includeTime = false, overrideFormat = null } = {}) {
    if (!rawDate) return 'Belum tersedia';
    const d = rawDate instanceof Date ? rawDate : new Date(rawDate);
    if (Number.isNaN(d.getTime())) return 'Belum tersedia';

    const format = overrideFormat || userPreferencesState.date_format || 'DD_MMM_YYYY';
    const day = String(d.getDate()).padStart(2, '0');
    const dayUnpadded = String(d.getDate());
    const monthIdx = d.getMonth();
    const monthNum = String(monthIdx + 1).padStart(2, '0');
    const year = d.getFullYear();

    let dateStr;
    if (format === 'YYYY_MM_DD') {
      dateStr = `${year}-${monthNum}-${day}`;
    } else if (format === 'DD_MM_YYYY') {
      dateStr = `${day}/${monthNum}/${year}`;
    } else {
      dateStr = `${dayUnpadded} ${MONTH_SHORT_ID[monthIdx]} ${year}`;
    }

    if (!includeTime) return dateStr;

    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${dateStr} • ${hours}:${minutes} WIB`;
  }

  globalScope.OSTOCK_API_CONFIG = Object.freeze({
    API_BASE_URL,
    FRONTEND_ORIGIN,
    ENDPOINTS,
    resolveApiBaseUrl,
    resolveFrontendOrigin,
    resolveRedirectUrl,
    setCsrfToken,
    ensureCsrfToken,
    apiFetch,
    setUserPreferences,
    getUserPreferences,
    formatDateByPreference
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = globalScope.OSTOCK_API_CONFIG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
