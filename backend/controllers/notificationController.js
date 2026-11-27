/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - NOTIFICATION CONTROLLER (PHASE 4)
 * =============================================================================
 */

const notificationService = require('../services/notificationService');
const { handleControllerError } = require('../utils/controllerHelpers');

async function index(req, res, next) {
  try {
    const userId = req.user && req.user.id;
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const unreadOnly = String(req.query.unread_only || '').toLowerCase() === 'true';
    const data = await notificationService.listUserNotifications(userId, { limit, unreadOnly });
    return res.status(200).json({ success: true, ...data });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function markRead(req, res, next) {
  try {
    const userId = req.user && req.user.id;
    const result = await notificationService.markAsRead(userId, req.params.id);
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function markAllRead(req, res, next) {
  try {
    const userId = req.user && req.user.id;
    await notificationService.markAllAsRead(userId);
    return res.status(200).json({ success: true, message: 'Semua notifikasi ditandai telah dibaca.' });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  index,
  markRead,
  markAllRead
};
