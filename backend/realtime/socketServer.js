/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - SOCKET.IO REAL-TIME SERVER (PHASE 4)
 * Shares Express HTTP server & MySQL session authentication.
 * Enforces server-controlled room membership & immediate privilege revocation.
 * =============================================================================
 */

const { Server } = require('socket.io');
const signature = require('cookie-signature');
const { envConfig } = require('../config/env');
const { pool } = require('../config/database');
const {
  isDirectWarehouseScopeMatch,
  isAreaMatchedByScope,
  normalizeScopeValue
} = require('../services/warehouseScopeService');

let ioInstance = null;

async function resolveAuthorizedScopeRooms(user) {
  const rooms = [`user:${user.id}`, `role:${user.role}`];
  const role = String(user.role || '').toLowerCase();

  const [warehouses] = await pool.query(
    'SELECT id, code, name, is_active FROM warehouses WHERE is_active = 1'
  );
  const [areas] = await pool.query(
    'SELECT id, warehouse_id, code, name, is_active FROM warehouse_areas WHERE is_active = 1'
  );

  if (role === 'admin' || role === 'pimpinan') {
    for (const w of warehouses) rooms.push(`warehouse:${w.id}`);
    for (const a of areas) rooms.push(`area:${a.id}`);
    return rooms;
  }

  if (role === 'operator') {
    const assigned = normalizeScopeValue(user.area_gudang);
    const isAllWarehouses =
      assigned === 'seluruh gudang' || assigned === 'semua gudang' || assigned === 'all';
    const whById = new Map(warehouses.map((w) => [Number(w.id), w]));

    for (const w of warehouses) {
      if (isAllWarehouses || isDirectWarehouseScopeMatch(user, w)) {
        rooms.push(`warehouse:${w.id}`);
      }
    }
    for (const a of areas) {
      const parentWh = whById.get(Number(a.warehouse_id));
      if (!parentWh) continue;
      if (isAllWarehouses || isAreaMatchedByScope(user, parentWh, a)) {
        rooms.push(`area:${a.id}`);
        if (!rooms.includes(`warehouse:${parentWh.id}`)) {
          rooms.push(`warehouse:${parentWh.id}`);
        }
      }
    }
  }

  return Array.from(new Set(rooms));
}

async function canAccessOpnameSessionRoom(user, sessionId) {
  const numericId = Number(sessionId);
  if (!Number.isInteger(numericId) || numericId <= 0) return false;

  const role = String(user.role || '').toLowerCase();
  if (role === 'admin' || role === 'pimpinan') return true;
  if (role !== 'operator') return false;

  const [[session]] = await pool.query(
    'SELECT id, warehouse_id, pic_operator_id FROM stock_opname_sessions WHERE id = ? LIMIT 1',
    [numericId]
  );
  if (!session) return false;
  if (session.pic_operator_id && Number(session.pic_operator_id) === Number(user.id)) {
    return true;
  }

  const [members] = await pool.query(
    'SELECT user_id FROM stock_opname_session_members WHERE session_id = ? AND user_id = ? LIMIT 1',
    [numericId, user.id]
  );
  if (members.length > 0) return true;

  const [[wh]] = await pool.query('SELECT id, code, name FROM warehouses WHERE id = ? LIMIT 1', [session.warehouse_id]);
  if (!wh) return false;

  const assigned = normalizeScopeValue(user.area_gudang);
  if (assigned === 'seluruh gudang' || assigned === 'semua gudang' || assigned === 'all') {
    return true;
  }
  if (isDirectWarehouseScopeMatch(user, wh)) return true;

  const [sessionAreas] = await pool.query(
    `SELECT wa.id, wa.warehouse_id, wa.code, wa.name
     FROM stock_opname_session_areas sa
     JOIN warehouse_areas wa ON wa.id = sa.warehouse_area_id
     WHERE sa.session_id = ?`,
    [numericId]
  );
  return sessionAreas.some((a) => isAreaMatchedByScope(user, wh, a));
}

function extractSignedSessionId(cookieHeader, cookieName, secret) {
  if (!cookieHeader || !cookieName || !secret) return null;
  const parts = String(cookieHeader).split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name !== cookieName) continue;
    let raw = part.slice(idx + 1).trim();
    try {
      raw = decodeURIComponent(raw);
    } catch (_e) {}
    if (raw.startsWith('s:')) {
      const unsigned = signature.unsign(raw.slice(2), secret);
      return unsigned || null;
    }
    return raw || null;
  }
  return null;
}

function initSocketServer(httpServer, { sessionMiddleware, sessionStore, corsOptions }) {
  if (ioInstance) return ioInstance;

  const io = new Server(httpServer, {
    cors: corsOptions,
    pingTimeout: 20000,
    pingInterval: 25000,
    transports: ['websocket', 'polling']
  });

  // Share Express session middleware with Socket.IO handshake
  if (sessionMiddleware) {
    io.engine.use((req, res, next) => {
      if (req.session) return next();
      if (!req.originalUrl) req.originalUrl = req.url || '/socket.io/';
      return sessionMiddleware(req, res, next);
    });
  }

  // Authenticate every socket connection via trusted server-side session
  io.use(async (socket, next) => {
    try {
      const req = socket.request;
      let userId = req && req.session
        ? ((req.session.user && req.session.user.id) || req.session.userId || null)
        : null;

      if (!userId && sessionStore && req && req.headers && req.headers.cookie) {
        const sid = extractSignedSessionId(
          req.headers.cookie,
          envConfig.session.name,
          envConfig.session.secret
        );
        if (sid) {
          const sessData = await new Promise((resolve) => {
            sessionStore.get(sid, (_err, sess) => resolve(sess || null));
          });
          const sessUid = sessData
            ? ((sessData.user && sessData.user.id) || sessData.userId || null)
            : null;
          if (sessUid) {
            userId = sessUid;
            req.session = sessData;
          }
        }
      }

      if (!userId) {
        return next(new Error('AUTH_REQUIRED'));
      }

      const [rows] = await pool.query(
        `SELECT id, name, username, role, area_gudang, is_active, must_change_password
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [userId]
      );
      if (rows.length === 0) {
        return next(new Error('AUTH_INVALID_USER'));
      }

      const u = rows[0];
      if (!Number(u.is_active)) {
        return next(new Error('ACCOUNT_INACTIVE'));
      }
      if (Number(u.must_change_password)) {
        return next(new Error('PASSWORD_CHANGE_REQUIRED'));
      }

      socket.user = {
        id: Number(u.id),
        name: u.name,
        username: u.username,
        role: String(u.role || '').toLowerCase(),
        area_gudang: u.area_gudang || null
      };

      return next();
    } catch (err) {
      return next(new Error('AUTH_CHECK_FAILED'));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.user;
    try {
      const authorizedRooms = await resolveAuthorizedScopeRooms(user);
      for (const room of authorizedRooms) {
        socket.join(room);
      }

      if (process.env.NODE_ENV !== 'test') {
        console.log(`[Socket.IO] Connected userId=${user.id} role=${user.role} socketId=${socket.id}`);
      }

      socket.emit('realtime:ready', {
        userId: user.id,
        role: user.role,
        connectedAt: new Date().toISOString()
      });
    } catch (err) {
      console.error('[Socket.IO] Room setup error:', err.message);
      socket.disconnect(true);
      return;
    }

    // Controlled Opname session room subscription
    socket.on('opname:join', async (payload = {}, ack) => {
      try {
        const sessionId = payload && payload.sessionId ? Number(payload.sessionId) : 0;
        const allowed = await canAccessOpnameSessionRoom(socket.user, sessionId);
        if (!allowed) {
          if (typeof ack === 'function') ack({ ok: false, code: 'FORBIDDEN' });
          return;
        }
        socket.join(`opname:${sessionId}`);
        if (typeof ack === 'function') ack({ ok: true, room: `opname:${sessionId}` });
      } catch (_err) {
        if (typeof ack === 'function') ack({ ok: false, code: 'ERROR' });
      }
    });

    socket.on('opname:leave', (payload = {}) => {
      const sessionId = payload && payload.sessionId ? Number(payload.sessionId) : 0;
      if (Number.isInteger(sessionId) && sessionId > 0) {
        socket.leave(`opname:${sessionId}`);
      }
    });

    // Explicitly block any arbitrary room subscription attempts
    socket.on('room:join', (_payload, ack) => {
      if (typeof ack === 'function') ack({ ok: false, code: 'ARBITRARY_ROOM_FORBIDDEN' });
    });

    socket.on('disconnect', (reason) => {
      if (process.env.NODE_ENV !== 'test') {
        console.log(`[Socket.IO] Disconnected userId=${user.id} socketId=${socket.id} reason=${reason}`);
      }
    });
  });

  ioInstance = io;
  return io;
}

function getIO() {
  return ioInstance;
}

async function disconnectUserSockets(userId, reason = 'ACCOUNT_REVOKED') {
  if (!ioInstance) return;
  const targetRoom = `user:${Number(userId)}`;
  const sockets = await ioInstance.in(targetRoom).fetchSockets();
  for (const s of sockets) {
    s.emit('auth:revoked', { reason, timestamp: new Date().toISOString() });
    s.disconnect(true);
  }
}

async function refreshUserSocketRooms(userId) {
  if (!ioInstance) return;
  const [[u]] = await pool.query(
    'SELECT id, name, username, role, area_gudang, is_active, must_change_password FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  if (!u || !Number(u.is_active) || Number(u.must_change_password)) {
    await disconnectUserSockets(userId, 'ACCOUNT_INACTIVE');
    return;
  }

  const freshUser = {
    id: Number(u.id),
    name: u.name,
    username: u.username,
    role: String(u.role || '').toLowerCase(),
    area_gudang: u.area_gudang || null
  };
  const authorizedRooms = await resolveAuthorizedScopeRooms(freshUser);
  const targetRoom = `user:${freshUser.id}`;
  const sockets = await ioInstance.in(targetRoom).fetchSockets();

  for (const s of sockets) {
    s.user = freshUser;
    for (const existingRoom of s.rooms) {
      if (existingRoom !== s.id && !existingRoom.startsWith('opname:')) {
        s.leave(existingRoom);
      }
    }
    for (const room of authorizedRooms) {
      s.join(room);
    }
    s.emit('auth:permissions-refreshed', {
      role: freshUser.role,
      area_gudang: freshUser.area_gudang,
      timestamp: new Date().toISOString()
    });
  }
}

module.exports = {
  initSocketServer,
  getIO,
  disconnectUserSockets,
  refreshUserSocketRooms
};
