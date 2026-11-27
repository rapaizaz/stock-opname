/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - OPNAME APPROVAL CONTROLLER (PHASE 02.8)
 * =============================================================================
 */

const opnameApprovalService = require('../services/opnameApprovalService');
const { handleControllerError } = require('../utils/controllerHelpers');

async function index(req, res, next) {
  try {
    const result = await opnameApprovalService.listOpnameSessions(req.query);
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function show(req, res, next) {
  try {
    const detail = await opnameApprovalService.getOpnameSessionDetail(req.params.id);
    return res.status(200).json({ success: true, ...detail });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function createDraft(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const detail = await opnameApprovalService.createDraftSessionFoundation(
      req.body || {},
      actorId,
      req
    );
    return res.status(201).json({
      success: true,
      message: `Sesi stock opname "${detail.session.title}" berhasil dibuat dalam status draft.`,
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function recordCounts(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const counts = req.body && req.body.items;
    const detail = await opnameApprovalService.recordPhysicalCounts(
      req.params.id,
      counts,
      actorId,
      req
    );
    return res.status(200).json({
      success: true,
      message: 'Hasil stok fisik opname berhasil disimpan tanpa mengubah stok sistem.',
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function submit(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const detail = await opnameApprovalService.submitSessionForApproval(
      req.params.id,
      actorId,
      req
    );
    return res.status(200).json({
      success: true,
      message: 'Sesi stock opname diajukan dan menunggu persetujuan Admin.',
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function approve(req, res, next) {
  try {
    const adminId = req.user && req.user.id;
    const notes = req.body && req.body.notes ? req.body.notes : null;
    const detail = await opnameApprovalService.approveOpnameSession(
      req.params.id,
      adminId,
      { notes },
      req
    );
    return res.status(200).json({
      success: true,
      message: 'Stock opname berhasil disetujui dan saldo inventaris gudang telah disesuaikan secara atomik.',
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function reject(req, res, next) {
  try {
    const adminId = req.user && req.user.id;
    const reason = req.body && req.body.reason;
    const detail = await opnameApprovalService.rejectOpnameSession(
      req.params.id,
      adminId,
      reason,
      req
    );
    return res.status(200).json({
      success: true,
      message: 'Sesi stock opname ditolak. Saldo stok sistem gudang tetap tidak berubah.',
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function approvals(req, res, next) {
  try {
    const data = await opnameApprovalService.listApprovalHistory(req.params.id);
    return res.status(200).json({ success: true, ...data });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function listOperators(req, res, next) {
  try {
    const query = req.query || {};
    const warehouseId = query.warehouse_id ? query.warehouse_id : null;
    let areaIds = [];
    if (Array.isArray(query.area_ids)) {
      areaIds = query.area_ids;
    } else if (typeof query.area_ids === 'string' && query.area_ids.trim()) {
      areaIds = query.area_ids.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (query.area_id) {
      areaIds = [query.area_id];
    }

    const operators = await opnameApprovalService.listActiveOperators({ warehouseId, areaIds });
    return res.status(200).json({ success: true, operators });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function exportSession(req, res, next) {
  try {
    const { filename, buffer } = await opnameApprovalService.exportSessionToExcel(req.params.id);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(Buffer.from(buffer));
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function start(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const detail = await opnameApprovalService.startOpnameSession(req.params.id, actorId, req);
    return res.status(200).json({
      success: true,
      message: 'Pemeriksaan stock opname dimulai (status: Berjalan).',
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function reopen(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const detail = await opnameApprovalService.reopenRejectedSession(req.params.id, actorId, req);
    return res.status(200).json({
      success: true,
      message: 'Kegiatan dibuka kembali untuk revisi (status: Berjalan).',
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function reconcile(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const items = req.body && Array.isArray(req.body.items) ? req.body.items : [];
    const detail = await opnameApprovalService.reconcileSessionConflicts(req.params.id, items, actorId, req);
    return res.status(200).json({
      success: true,
      message: `Snapshot ${detail.reconciled_items.length} barang berhasil disinkronkan dengan saldo gudang terkini. Silakan verifikasi ulang stok fisik sebelum mengajukan persetujuan.`,
      ...detail
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  index,
  show,
  listOperators,
  createDraft,
  start,
  reopen,
  reconcile,
  recordCounts,
  submit,
  approve,
  reject,
  approvals,
  exportSession
};

