/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - AUTHENTICATION BACKEND
 * Node.js + Express.js API Server with MySQL Session Authentication
 * =============================================================================
 */

const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const path = require('path');

const { envConfig, getSafeConfigSummary } = require('./config/env');
const { pool } = require('./config/database');
const apiRoutes = require('./routes/apiRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const itemRoutes = require('./routes/itemRoutes');
const warehouseRoutes = require('./routes/warehouseRoutes');
const areaRoutes = require('./routes/areaRoutes');
const opnameRoutes = require('./routes/opnameRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const { initSocketServer } = require('./realtime/socketServer');
const authService = require('./services/authService');
const requestLogger = require('./middleware/requestLogger');
const notFoundHandler = require('./middleware/notFoundHandler');
const errorHandler = require('./middleware/errorHandler');

const app = express();
const httpServer = http.createServer(app);
const PORT = envConfig.port;
const NODE_ENV = envConfig.nodeEnv;

// Trust first proxy if running behind reverse proxy
if (NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

// -----------------------------------------------------------------------------
// 1. Security Middlewares (Helmet & CORS)
// -----------------------------------------------------------------------------
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: NODE_ENV === 'production' ? undefined : {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
      fontSrc: ["'self'", 'https:', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'blob:', 'mediastream:'],
      workerSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'", 'http://localhost:*', 'http://127.0.0.1:*', 'ws://localhost:*', 'ws://127.0.0.1:*', 'wss:'],
      upgradeInsecureRequests: null
    }
  }
}));

// Whitelist allowed frontend origins (strictly validated)
const allowedOrigins = [
  envConfig.cors.frontendUrl,
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:5501',
  'http://127.0.0.1:5501',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
].filter(Boolean);

const corsOptions = {
  origin: function (origin, callback) {
    // Allow non-browser requests (e.g. curl, server-to-server, postman)
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) !== -1) {
      return callback(null, true);
    }
    // In development mode, allow HTTP localhost/127.0.0.1 on any port (never opaque file:// 'null')
    if (NODE_ENV === 'development') {
      if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
    }
    return callback(new Error(`Origin '${origin}' not allowed by CORS policy`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token']
};

app.use(cors(corsOptions));

// -----------------------------------------------------------------------------
// 2. Body Parsers
// -----------------------------------------------------------------------------
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(requestLogger);

// -----------------------------------------------------------------------------
// 3. MySQL Session Management (HTTP-only Cookie, MySQL Store)
// -----------------------------------------------------------------------------
const sessionStore = new MySQLStore({
  clearExpired: true,
  checkExpirationInterval: 15 * 60 * 1000, // Clean up expired sessions every 15 min
  expiration: 24 * 60 * 60 * 1000, // 24 hours default
  createDatabaseTable: false
}, pool);

const sessionMiddleware = session({
  name: envConfig.session.name,
  secret: envConfig.session.secret,
  resave: false,
  saveUninitialized: false,
  store: sessionStore,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: null // Session cookie by default, updated on Remember Me
  }
});

app.use(sessionMiddleware);

// Initialize Socket.IO on shared HTTP server & session middleware
initSocketServer(httpServer, { sessionMiddleware, sessionStore, corsOptions });

// -----------------------------------------------------------------------------
// 4. Rate Limiter (Protects general API from DDoS & Brute-force)
// -----------------------------------------------------------------------------
const apiLimiter = rateLimit({
  windowMs: envConfig.rateLimit.windowMs,
  max: envConfig.rateLimit.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes'
  }
});

app.use('/api', apiLimiter);

// -----------------------------------------------------------------------------
// 5. Routes
// -----------------------------------------------------------------------------
// Base root: serve Login UI for browser HTML requests, JSON info for API clients
app.get('/', (req, res) => {
  const acceptHeader = String(req.headers.accept || '');
  if (acceptHeader.includes('text/html')) {
    return res.sendFile(path.join(__dirname, '..', 'index.html'));
  }
  res.status(200).json({
    success: true,
    service: 'PT Aditya Creatives Manufacturing - Authentication API',
    version: '1.0.0',
    documentation: '/api/health'
  });
});

// Mount /api endpoints
const profileRoutes = require('./routes/profileRoutes');
const reportRoutes = require('./routes/reportRoutes');
app.use('/api', apiRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/warehouses', warehouseRoutes);
app.use('/api/areas', areaRoutes);
app.use('/api/opname', opnameRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/notifications', notificationRoutes);

// -----------------------------------------------------------------------------
// 6. Protected HTML Route Guards & Static Frontend Files
// -----------------------------------------------------------------------------
const SESSION_COOKIE_NAME = process.env.SESSION_NAME || 'acm_sid';
const PROTECTED_HTML_PATHS = new Set([
  '/dashboard.html',
  '/gudang.html',
  '/stock-opname.html',
  '/detail-opname.html',
  '/persetujuan.html',
  '/detail-persetujuan.html',
  '/data-barang.html',
  '/laporan.html',
  '/keuangan.html',
  '/manage-user.html',
  '/profile.html'
]);

app.get(['/dashboard', '/gudang', '/stock-opname', '/persetujuan', '/manage-user', '/change-password', '/profile', '/laporan', '/keuangan'], (req, res) => {
  return res.redirect(`${req.path}.html`);
});

app.use(async (req, res, next) => {
  if (req.method !== 'GET') return next();

  const isChangePasswordPage = req.path === '/change-password.html';
  const isProtectedAppPage = PROTECTED_HTML_PATHS.has(req.path);

  if (!isChangePasswordPage && !isProtectedAppPage) {
    return next();
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  try {
    const sessionUser = req.session && req.session.user;

    if (!sessionUser || !sessionUser.id) {
      if (
        isChangePasswordPage ||
        req.path === '/manage-user.html' ||
        req.path === '/persetujuan.html' ||
        req.path === '/detail-persetujuan.html' ||
        req.path === '/dashboard.html' ||
        req.path === '/gudang.html' ||
        req.path === '/keuangan.html' ||
        req.path === '/profile.html'
      ) {
        return res.redirect('/index.html');
      }
      return next();
    }

    const liveUser = await authService.findUserById(sessionUser.id);
    if (!liveUser || !Number(liveUser.is_active)) {
      return req.session.destroy(() => {
        res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
        return res.redirect('/index.html');
      });
    }

    const normalizedUser = authService.formatSessionUser(liveUser);
    req.session.user = normalizedUser;

    if (isChangePasswordPage) {
      if (!normalizedUser.must_change_password) {
        return res.redirect('/dashboard.html');
      }
      return next();
    }

    if (normalizedUser.must_change_password) {
      return res.redirect('/change-password.html');
    }

    if (req.path === '/manage-user.html' && normalizedUser.role !== 'admin') {
      return res
        .status(403)
        .type('html')
        .send(
          '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>403 Forbidden - O-Stock ACM</title></head><body style="font-family:Inter,sans-serif;padding:48px;text-align:center;color:#0F172A;"><h1>403 Forbidden</h1><p>Akses ditolak. Halaman Manage User hanya dapat diakses oleh Admin.</p><p><a href="/dashboard.html" style="color:#2563EB;text-decoration:none;font-weight:600;">Kembali ke Dashboard</a></p></body></html>'
        );
    }

    if (
      (req.path === '/persetujuan.html' || req.path === '/detail-persetujuan.html') &&
      normalizedUser.role !== 'pimpinan'
    ) {
      return res
        .status(403)
        .type('html')
        .send(
          '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>403 Forbidden - O-Stock ACM</title></head><body style="font-family:Inter,sans-serif;padding:48px;text-align:center;color:#0F172A;"><h1>403 Forbidden</h1><p>Akses ditolak. Halaman Persetujuan Stock Opname hanya dapat diakses oleh Pimpinan.</p><p><a href="/dashboard.html" style="color:#2563EB;text-decoration:none;font-weight:600;">Kembali ke Dashboard</a></p></body></html>'
        );
    }

    if (req.path === '/keuangan.html' && normalizedUser.role !== 'pimpinan') {
      return res
        .status(403)
        .type('html')
        .send(
          '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>403 Forbidden - O-Stock ACM</title></head><body style="font-family:Inter,sans-serif;padding:48px;text-align:center;color:#0F172A;"><h1>403 Forbidden</h1><p>Akses ditolak. Halaman Keuangan sementara hanya dapat diakses oleh Pimpinan.</p><p><a href="/dashboard.html" style="color:#2563EB;text-decoration:none;font-weight:600;">Kembali ke Dashboard</a></p></body></html>'
        );
    }

    return next();
  } catch (err) {
    return next(err);
  }
});

// Prevent direct static exposure of backend, uploads, database scripts, or dotfiles
app.use(['/backend', '/database', '/.git', '/.env'], (_req, res) => {
  return res.status(404).json({ success: false, message: 'Resource not found.' });
});

// index: false preserves GET / for the API specification root endpoint
app.use(express.static(path.join(__dirname, '..'), { index: false }));

// Convenience route for login page
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'index.html'));
});

// -----------------------------------------------------------------------------
// 7. Error & 404 Handlers
// -----------------------------------------------------------------------------
app.use(notFoundHandler);
app.use(errorHandler);

// -----------------------------------------------------------------------------
// 7. Server Activation
// -----------------------------------------------------------------------------
app.httpServer = httpServer;
app.listen = (...args) => httpServer.listen(...args);

if (require.main === module) {
  const safeConfig = getSafeConfigSummary();
  httpServer.listen(PORT, () => {
    console.log(`[ACM Backend] Server running in ${NODE_ENV} mode on port ${PORT}`);
    console.log('[ACM Backend] Safe Config:', JSON.stringify(safeConfig));
    console.log(`[ACM Backend] Health check endpoint: http://localhost:${PORT}/api/health`);
    console.log(`[ACM Backend] Foundation diagnostics: http://localhost:${PORT}/api/foundation`);
    console.log(`[ACM Backend] Auth endpoints: http://localhost:${PORT}/api/auth/login`);
    console.log(`[ACM Backend] Real-Time Socket.IO active on port ${PORT}`);
  });
}

module.exports = app;
