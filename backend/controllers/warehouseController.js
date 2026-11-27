/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - WAREHOUSE & AREA CONTROLLER (PHASE 02.3)
 * =============================================================================
 */

const warehouseService = require('../services/warehouseService');
const warehouseScopeService = require('../services/warehouseScopeService');
const inventoryService = require('../services/inventoryService');
const { handleControllerError } = require('../utils/controllerHelpers');

async function index(req, res, next) {
  try {
    const result = await warehouseService.listWarehouses(req.query, req.user);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function summary(req, res, next) {
  try {
    const result = await warehouseScopeService.getWarehouseSummary(req.user, req.query);
    return res.status(200).json({
      success: true,
      summary: result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function show(req, res, next) {
  try {
    const warehouse = await warehouseScopeService.getWarehouseDetail(req.params.id, req.user);
    return res.status(200).json({
      success: true,
      warehouse
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function create(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const warehouse = await warehouseService.createWarehouse(req.body || {}, actorId, req);
    return res.status(201).json({
      success: true,
      message: `Gudang "${warehouse.name}" berhasil ditambahkan.`,
      warehouse
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function update(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const warehouse = await warehouseService.updateWarehouse(req.params.id, req.body || {}, actorId, req);
    return res.status(200).json({
      success: true,
      message: `Data gudang "${warehouse.name}" berhasil diperbarui.`,
      warehouse
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function listAreas(req, res, next) {
  try {
    const result = await warehouseService.listWarehouseAreas(req.params.id, req.query, req.user);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function createArea(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const area = await warehouseService.createWarehouseArea(req.params.id, req.body || {}, actorId, req);
    return res.status(201).json({
      success: true,
      message: `Area "${area.display_location}" berhasil ditambahkan.`,
      area
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function updateArea(req, res, next) {
  try {
    const actorId = req.user && req.user.id;
    const area = await warehouseService.updateArea(req.params.id, req.body || {}, actorId, req);
    return res.status(200).json({
      success: true,
      message: `Data area "${area.display_location}" berhasil diperbarui.`,
      area
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function listItems(req, res, next) {
  try {
    const result = await warehouseScopeService.listWarehouseItems(req.params.id, req.query, req.user);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function getAreaItems(req, res, next) {
  try {
    const result = await warehouseScopeService.getAreaDetailAndItems(req.params.id, req.query, req.user);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function getWarehouseStock(req, res, next) {
  try {
    await warehouseScopeService.assertWarehouseAccess(req.user, req.params.id);
    const result = await inventoryService.getWarehouseStockSummary(req.params.id, req.query);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function getAreaStock(req, res, next) {
  try {
    await warehouseScopeService.assertAreaAccess(req.user, req.params.id);
    const result = await inventoryService.getAreaStock(req.params.id, req.query);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  index,
  summary,
  show,
  create,
  update,
  listAreas,
  createArea,
  updateArea,
  listItems,
  getAreaItems,
  getWarehouseStock,
  getAreaStock
};

