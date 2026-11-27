/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DATA MASTER CONTROLLER (PHASE 02.2)
 * =============================================================================
 */

const itemService = require('../services/itemService');
const inventoryService = require('../services/inventoryService');
const excelImportService = require('../services/excelImportService');
const { handleControllerError } = require('../utils/controllerHelpers');

async function getCategories(req, res, next) {
  try {
    const categories = await itemService.listCategories(req.query);
    return res.status(200).json({ success: true, categories });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function getUnits(req, res, next) {
  try {
    const units = await itemService.listUnits(req.query);
    return res.status(200).json({ success: true, units });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function index(req, res, next) {
  try {
    const result = await itemService.listItems(req.query, req.user);
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function show(req, res, next) {
  try {
    const item = await itemService.getItemById(req.params.id, req.user);
    return res.status(200).json({ success: true, item });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function findByBarcode(req, res, next) {
  try {
    const rawBarcode =
      req.params && req.params.barcode !== undefined
        ? req.params.barcode
        : req.query && req.query.barcode !== undefined
        ? req.query.barcode
        : '';

    const result = await itemService.findItemByBarcode(rawBarcode, req.user);

    if (result.status === 'not_found') {
      return res.status(404).json({
        success: false,
        status: 'not_found',
        code: 'BARCODE_NOT_FOUND',
        message: 'Barcode belum terdaftar.'
      });
    }

    if (result.status === 'inactive') {
      return res.status(409).json({
        success: false,
        status: 'inactive',
        code: 'ITEM_INACTIVE',
        message: 'Barang dengan barcode ini berstatus nonaktif / diarsipkan.',
        item: result.item
      });
    }

    return res.status(200).json({
      success: true,
      status: 'found',
      item: result.item
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function locations(req, res, next) {
  try {
    const includeInactive =
      String(req.query.includeInactive || '').toLowerCase() === 'true' &&
      String((req.user && req.user.role) || '').toLowerCase() === 'admin';
    const data = await inventoryService.getItemStockByLocations(req.params.id, {
      includeInactiveAreas: includeInactive
    });
    return res.status(200).json({ success: true, ...data });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function upsertLocationBalance(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const {
      warehouse_area_id,
      quantity,
      delta,
      expected_version,
      movement_type,
      notes
    } = req.body || {};

    const result = await inventoryService.adjustBalanceTransactional({
      itemId: req.params.id,
      warehouseAreaId: warehouse_area_id,
      targetQty: quantity !== undefined && quantity !== null ? quantity : null,
      deltaQty: delta !== undefined && delta !== null ? delta : null,
      expectedVersion: expected_version !== undefined && expected_version !== null ? expected_version : null,
      movementType: movement_type || 'manual_adjustment',
      referenceType: 'items',
      referenceId: Number(req.params.id),
      notes: notes || 'Penyesuaian lokasi stok oleh Admin',
      actorId,
      req
    });

    const totalStock = await inventoryService.calculateItemTotalStock(req.params.id);

    return res.status(200).json({
      success: true,
      message: `Stok lokasi ${result.display_location} berhasil diperbarui.`,
      adjustment: result,
      total_stock: totalStock
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function create(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const item = await itemService.createItem(req.body || {}, actorId, req);
    return res.status(201).json({
      success: true,
      message: `Barang ${item.name} (${item.item_code}) berhasil ditambahkan.`,
      item
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function update(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const item = await itemService.updateItem(req.params.id, req.body || {}, actorId, req);
    return res.status(200).json({
      success: true,
      message: `Data barang ${item.item_code} berhasil diperbarui.`,
      item
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function destroy(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const item = await itemService.archiveItem(req.params.id, actorId, req);
    return res.status(200).json({
      success: true,
      message: `Barang ${item.name} (${item.item_code}) berhasil diarsipkan.`,
      item
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function restore(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const item = await itemService.restoreItem(req.params.id, actorId, req);
    return res.status(200).json({
      success: true,
      message: `Barang ${item.name} (${item.item_code}) berhasil dipulihkan ke katalog aktif.`,
      item
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function downloadImportTemplate(_req, res, next) {
  try {
    const buffer = await excelImportService.generateImportTemplateBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="o-stock-template-data-barang.xlsx"'
    );
    return res.status(200).send(buffer);
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function previewImport(req, res, next) {
  try {
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const mode = req.query && req.query.mode ? String(req.query.mode) : 'skip';
    const preview = await excelImportService.previewImportWorkbook({ buffer, mode });
    return res.status(200).json({
      success: true,
      ...preview
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function commitImport(req, res, next) {
  try {
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const actorId = req.user && req.user.id;
    const mode = req.query && req.query.mode ? String(req.query.mode) : 'skip';
    const allowPartial =
      String((req.query && req.query.allowPartial) || '').toLowerCase() === 'true';
    const result = await excelImportService.commitImportWorkbook({
      buffer,
      mode,
      allowPartial,
      actorId,
      req
    });
    return res.status(200).json({
      success: true,
      message: `Import selesai: ${result.summary.inserted} ditambahkan, ${result.summary.updated} diperbarui, ${result.summary.skipped} dilewati.`,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  getCategories,
  getUnits,
  index,
  show,
  findByBarcode,
  locations,
  upsertLocationBalance,
  create,
  update,
  destroy,
  restore,
  downloadImportTemplate,
  previewImport,
  commitImport
};
