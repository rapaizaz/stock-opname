/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - CENTRALIZED REAL-TIME EVENT BUS (PHASE 4)
 * Publishes minimal, authorized metadata ONLY after successful DB commits.
 * =============================================================================
 */

const crypto = require('crypto');
const { getIO, disconnectUserSockets, refreshUserSocketRooms } = require('./socketServer');

function buildEventEnvelope(eventType, data = {}) {
  const eventId = typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return {
    eventId,
    eventType,
    timestamp: new Date().toISOString(),
    ...data
  };
}

function publishToRooms(rooms, eventName, data = {}) {
  const io = getIO();
  if (!io) return null;

  const uniqueRooms = Array.from(new Set((Array.isArray(rooms) ? rooms : [rooms]).filter(Boolean)));
  if (uniqueRooms.length === 0) return null;

  const payload = buildEventEnvelope(eventName, data);
  let broadcaster = io;
  for (const r of uniqueRooms) {
    broadcaster = broadcaster.to(r);
  }
  broadcaster.emit(eventName, payload);
  return payload;
}

function emitOpnameEvent(eventName, {
  sessionId,
  warehouseId = null,
  areaIds = [],
  status = null,
  version = null,
  actorId = null,
  actorName = null,
  itemId = null,
  warehouseAreaId = null
} = {}) {
  const rooms = ['role:admin', 'role:pimpinan'];
  if (warehouseId) rooms.push(`warehouse:${warehouseId}`);
  if (sessionId) rooms.push(`opname:${sessionId}`);
  if (Array.isArray(areaIds)) {
    for (const aId of areaIds) {
      if (aId) rooms.push(`area:${aId}`);
    }
  }

  const meta = {
    entityId: sessionId || null,
    sessionId: sessionId || null,
    warehouseId: warehouseId || null,
    status: status || null,
    version: version !== null && version !== undefined ? Number(version) : null,
    actorId: actorId || null,
    actorName: actorName || null,
    itemId: itemId || null,
    warehouseAreaId: warehouseAreaId || null
  };

  publishToRooms(rooms, eventName, meta);
  publishToRooms(rooms, 'dashboard:updated', { source: eventName, entityId: sessionId || null });

  if (['opname:submitted', 'opname:approved', 'opname:rejected'].includes(eventName)) {
    publishToRooms(['role:pimpinan', 'role:admin'], 'approval:updated', {
      source: eventName,
      entityId: sessionId || null,
      status
    });
  }

  if (eventName === 'opname:approved') {
    publishToRooms(['role:admin', 'role:pimpinan', 'role:operator'], 'inventory:updated', {
      source: eventName,
      warehouseId: warehouseId || null,
      entityId: sessionId || null
    });
    publishToRooms(['role:admin', 'role:pimpinan', 'role:operator'], 'report:updated', {
      source: eventName,
      entityId: sessionId || null
    });
  }
}

function emitItemEvent(eventName, { itemId, classification = null, version = null } = {}) {
  const rooms = ['role:admin', 'role:operator', 'role:pimpinan'];
  publishToRooms(rooms, eventName, {
    entityId: itemId || null,
    classification,
    version
  });
  publishToRooms(rooms, 'dashboard:updated', { source: eventName, entityId: itemId || null });
}

function emitWarehouseEvent(eventName, { warehouseId = null, areaId = null, version = null } = {}) {
  const rooms = ['role:admin', 'role:pimpinan'];
  if (warehouseId) rooms.push(`warehouse:${warehouseId}`);
  if (areaId) rooms.push(`area:${areaId}`);

  publishToRooms(rooms, eventName, {
    entityId: areaId || warehouseId || null,
    warehouseId,
    areaId,
    version
  });
  publishToRooms(['role:admin', 'role:pimpinan', 'role:operator'], 'dashboard:updated', {
    source: eventName,
    warehouseId
  });
}

async function emitUserEvent(eventName, { userId, role = null } = {}) {
  publishToRooms(['role:admin'], eventName, {
    entityId: userId || null,
    role
  });

  if (userId) {
    if (eventName === 'user:deactivated') {
      await disconnectUserSockets(userId, 'ACCOUNT_DEACTIVATED');
    } else if (eventName === 'user:permissions-updated' || eventName === 'user:updated') {
      await refreshUserSocketRooms(userId);
    }
  }
}

function emitNotificationCreated(recipientUserId, notification) {
  if (!recipientUserId || !notification) return;
  publishToRooms([`user:${recipientUserId}`], 'notification:created', {
    entityId: notification.id,
    notification
  });
}

function emitNotificationRead(recipientUserId, notificationId) {
  if (!recipientUserId) return;
  publishToRooms([`user:${recipientUserId}`], 'notification:read', {
    entityId: notificationId || null
  });
}

function emitNotificationsUpdated(recipientUserId) {
  if (!recipientUserId) return;
  publishToRooms([`user:${recipientUserId}`], 'notification:updated', {});
}

module.exports = {
  publishToRooms,
  emitOpnameEvent,
  emitItemEvent,
  emitWarehouseEvent,
  emitUserEvent,
  emitNotificationCreated,
  emitNotificationRead,
  emitNotificationsUpdated
};
