/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - NOTIFICATION ROUTES (PHASE 4)
 * Mounted at /api/notifications
 * =============================================================================
 */

const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { requireAuth, requireCsrf } = require('../middleware/authMiddleware');

router.use(requireAuth);

router.get('/', notificationController.index);
router.patch('/read-all', requireCsrf, notificationController.markAllRead);
router.patch('/:id/read', requireCsrf, notificationController.markRead);

module.exports = router;
