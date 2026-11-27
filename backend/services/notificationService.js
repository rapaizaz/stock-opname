/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PERSISTENT NOTIFICATION SERVICE (PHASE 4)
 * Deduplicated DB notifications + post-commit real-time Socket.IO push.
 * =============================================================================
 */

const { pool } = require('../config/database');
const {
  emitNotificationCreated,
  emitNotificationRead,
  emitNotificationsUpdated
} = require('../realtime/eventBus');
const { createServiceError, parsePositiveInt } = require('../utils/serviceHelpers');

async function createNotification({
  recipientUserId,
  type,
  title,
  message,
  relatedEntityType = null,
  relatedEntityId = null,
  dedupKey = null
}) {
  const uid = parsePositiveInt(recipientUserId, 'Recipient User ID');
  const [res] = await pool.query(
    `INSERT IGNORE INTO notifications
      (recipient_user_id, type, title, message, related_entity_type, related_entity_id, dedup_key)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      uid,
      String(type || 'system').slice(0, 80),
      String(title || 'Notifikasi').slice(0, 160),
      String(message || ''),
      relatedEntityType ? String(relatedEntityType).slice(0, 60) : null,
      relatedEntityId ? Number(relatedEntityId) : null,
      dedupKey ? String(dedupKey).slice(0, 120) : null
    ]
  );

  if (res.affectedRows > 0 && res.insertId) {
    const [[row]] = await pool.query('SELECT * FROM notifications WHERE id = ? LIMIT 1', [res.insertId]);
    if (row) {
      emitNotificationCreated(uid, row);
      return row;
    }
  }
  return null;
}

async function notifyUsers(recipientIds = [], payload) {
  const uniqueIds = Array.from(new Set(recipientIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)));
  const created = [];
  for (const uid of uniqueIds) {
    const row = await createNotification({ ...payload, recipientUserId: uid });
    if (row) created.push(row);
  }
  return created;
}

async function listUserNotifications(userId, { limit = 20, unreadOnly = false } = {}) {
  const uid = parsePositiveInt(userId, 'User ID');
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const whereClause = unreadOnly ? 'WHERE recipient_user_id = ? AND is_read = 0' : 'WHERE recipient_user_id = ?';
  const [rows] = await pool.query(
    `SELECT id, type, title, message, related_entity_type, related_entity_id, is_read, read_at, created_at
     FROM notifications
     ${whereClause}
     ORDER BY id DESC
     LIMIT ?`,
    [uid, safeLimit]
  );

  const [[unreadRow]] = await pool.query(
    'SELECT COUNT(*) AS unread_count FROM notifications WHERE recipient_user_id = ? AND is_read = 0',
    [uid]
  );

  return {
    notifications: rows.map((r) => ({
      ...r,
      is_read: Boolean(Number(r.is_read))
    })),
    unreadCount: Number(unreadRow ? unreadRow.unread_count : 0)
  };
}

async function markAsRead(userId, notificationId) {
  const uid = parsePositiveInt(userId, 'User ID');
  const nid = parsePositiveInt(notificationId, 'Notification ID');

  const [res] = await pool.query(
    `UPDATE notifications
     SET is_read = 1, read_at = COALESCE(read_at, NOW())
     WHERE id = ? AND recipient_user_id = ?`,
    [nid, uid]
  );
  if (res.affectedRows === 0) {
    throw createServiceError('Notifikasi tidak ditemukan.', 404, 'NOTIFICATION_NOT_FOUND');
  }

  emitNotificationRead(uid, nid);
  return { id: nid, is_read: true };
}

async function markAllAsRead(userId) {
  const uid = parsePositiveInt(userId, 'User ID');
  await pool.query(
    `UPDATE notifications
     SET is_read = 1, read_at = COALESCE(read_at, NOW())
     WHERE recipient_user_id = ? AND is_read = 0`,
    [uid]
  );
  emitNotificationsUpdated(uid);
  return { ok: true };
}

module.exports = {
  createNotification,
  notifyUsers,
  listUserNotifications,
  markAsRead,
  markAllAsRead
};
