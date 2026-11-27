/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - USER MANAGEMENT CONTROLLER
 * Admin-only REST endpoints for Manage User
 * =============================================================================
 */

const userService = require('../services/userService');

function handleControllerError(err, res, next) {
  if (err && err.statusCode) {
    const payload = {
      success: false,
      code: err.code || 'ERROR',
      message: err.message
    };
    if (err.errors) {
      payload.errors = err.errors;
    }
    return res.status(err.statusCode).json(payload);
  }
  return next(err);
}

/**
 * GET /api/users
 */
async function index(req, res, next) {
  try {
    const { search, role, status, page, limit } = req.query;
    const result = await userService.listUsers({
      search,
      role,
      status,
      page,
      limit
    });

    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

/**
 * GET /api/users/:id
 */
async function show(req, res, next) {
  try {
    const user = await userService.getUserById(req.params.id);
    return res.status(200).json({
      success: true,
      user
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

/**
 * POST /api/users
 */
async function create(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const user = await userService.createManagedUser(req.body || {}, actorId, req);

    return res.status(201).json({
      success: true,
      message: 'Pengguna berhasil ditambahkan. Sampaikan password sementara melalui jalur internal yang aman.',
      user
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

/**
 * PATCH /api/users/:id
 */
async function update(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const user = await userService.updateManagedUser(req.params.id, req.body || {}, actorId, req);

    return res.status(200).json({
      success: true,
      message: 'Data pengguna berhasil diperbarui.',
      user
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

/**
 * PATCH /api/users/:id/status
 */
async function toggleStatus(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const { is_active, status } = req.body || {};
    const statusInput = is_active !== undefined ? is_active : status;
    const user = await userService.updateUserStatus(req.params.id, statusInput, actorId, req);

    return res.status(200).json({
      success: true,
      message: user.is_active
        ? `Akun ${user.name} berhasil diaktifkan.`
        : `Akun ${user.name} berhasil dinonaktifkan.`,
      user
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  index,
  show,
  create,
  update,
  toggleStatus
};

