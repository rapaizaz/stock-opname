/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - USER MANAGEMENT ROUTES
 * Admin-only protected API routes (/api/users)
 * =============================================================================
 */

const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { requireAuth, requireRole, requireCsrf } = require('../middleware/authMiddleware');

// All user management routes strictly require active Admin authentication (and cleared temp password)
router.use(requireAuth, requireRole(['admin']));

router.get('/', userController.index);
router.get('/:id', userController.show);
router.post('/', requireCsrf, userController.create);
router.patch('/:id', requireCsrf, userController.update);
router.patch('/:id/status', requireCsrf, userController.toggleStatus);

module.exports = router;

