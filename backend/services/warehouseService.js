/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - WAREHOUSE & AREA SERVICE (PHASE 02.3)
 * Manages warehouses, warehouse_areas (racks/zones), duplicate checks,
 * stock safety checks before deactivation, and structured audit trails.
 * =============================================================================
 */

const { pool } = require('../config/database');
const { logAudit } = require('./auditService');
const { emitWarehouseEvent } = require('../realtime/eventBus');
const {
  isScopedOperator,
  buildWarehouseScopeCondition,
  buildAreaScopeCondition,
  assertWarehouseAccess,
  summarizeStockByUnit
} = require('./warehouseScopeService');
const { formatDisplayLocation } = require('./inventoryService');
const {
  createServiceError,
  escapeLikePattern,
  normalizeBooleanFlag,
  parsePositiveInt,
  parsePagination
} = require('../utils/serviceHelpers');

function formatWarehouseRow(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    location: row.location || null,
    description: row.description || null,
    is_active: Boolean(Number(row.is_active)),
    area_count: Number(row.area_count || 0),
    active_area_count: Number(row.active_area_count || 0),
    total_quantity: Number(row.total_quantity || 0),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function formatAreaRow(row) {
  return {
    id: row.id,
    warehouse_id: row.warehouse_id,
    warehouse_code: row.warehouse_code,
    warehouse_name: row.warehouse_name,
    code: row.code,
    name: row.name,
    display_location: formatDisplayLocation(row.warehouse_name, row.name),
    description: row.description || null,
    is_active: Boolean(Number(row.is_active)),
    sku_count: Number(row.sku_count || 0),
    total_quantity: Number(row.total_quantity || 0),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

async function listWarehouses(query = {}, actor = null) {
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 50, maxLimit: 100 });
  const cleanSearch = typeof query.search === 'string' ? query.search.trim() : '';
  const cleanStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : 'active';
  const includeAreas =
    String(query.includeAreas || '').toLowerCase() === 'true' ||
    String(query.includeAreas || '') === '1';

  const conditions = [];
  const params = [];

  const scope = buildWarehouseScopeCondition(actor, 'w');
  if (scope.clause) {
    conditions.push(scope.clause);
    params.push(...scope.params);
  }

  if (cleanSearch) {
    const pat = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push("(w.code LIKE ? ESCAPE '\\\\' OR w.name LIKE ? ESCAPE '\\\\' OR w.location LIKE ? ESCAPE '\\\\')");
    params.push(pat, pat, pat);
  }

  if (cleanStatus === 'active' || cleanStatus === 'aktif') {
    conditions.push('w.is_active = 1');
  } else if (cleanStatus === 'inactive' || cleanStatus === 'nonaktif') {
    conditions.push('w.is_active = 0');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM warehouses w ${whereClause}`,
    params
  );
  const totalItems = Number(countRow ? countRow.total : 0);

  const [rows] = await pool.query(
    `SELECT w.id, w.code, w.name, w.location, w.description, w.is_active,
            w.created_at, w.updated_at,
            COUNT(DISTINCT wa.id) AS area_count,
            COUNT(DISTINCT CASE WHEN wa.is_active = 1 THEN wa.id END) AS active_area_count,
            COUNT(DISTINCT CASE WHEN wa.is_active = 1 AND i.is_active = 1 AND ib.quantity > 0 THEN ib.item_id END) AS sku_count,
            COALESCE(SUM(CASE WHEN wa.is_active = 1 THEN ib.quantity ELSE 0 END), 0) AS total_quantity
     FROM warehouses w
     LEFT JOIN warehouse_areas wa ON wa.warehouse_id = w.id
     LEFT JOIN inventory_balances ib ON ib.warehouse_area_id = wa.id
     LEFT JOIN items i ON i.id = ib.item_id
     ${whereClause}
     GROUP BY w.id
     ORDER BY w.name ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const warehouses = rows.map((row) => ({
    ...formatWarehouseRow(row),
    sku_count: Number(row.sku_count || 0)
  }));

  if (includeAreas && warehouses.length > 0) {
    const whIds = warehouses.map((w) => w.id);
    const placeholders = whIds.map(() => '?').join(', ');
    const areaStatusFilter =
      cleanStatus === 'active' || cleanStatus === 'aktif' ? 'AND wa.is_active = 1' : '';

    const [areaRows] = await pool.query(
      `SELECT wa.id, wa.warehouse_id, wa.code, wa.name, wa.description, wa.is_active,
              wa.created_at, wa.updated_at,
              w.code AS warehouse_code, w.name AS warehouse_name,
              COUNT(DISTINCT CASE WHEN ib.quantity > 0 AND i.is_active = 1 THEN ib.item_id END) AS sku_count,
              COALESCE(SUM(ib.quantity), 0) AS total_quantity
       FROM warehouse_areas wa
       JOIN warehouses w ON w.id = wa.warehouse_id
       LEFT JOIN inventory_balances ib ON ib.warehouse_area_id = wa.id
       LEFT JOIN items i ON i.id = ib.item_id
       WHERE wa.warehouse_id IN (${placeholders}) ${areaStatusFilter}
       GROUP BY wa.id
       ORDER BY wa.name ASC`,
      whIds
    );

    const areasByWarehouse = new Map();
    const whById = new Map(warehouses.map((w) => [Number(w.id), w]));
    for (const area of areaRows) {
      const parentWh = whById.get(Number(area.warehouse_id));
      if (isScopedOperator(actor) && parentWh) {
        const areaScopeCheck = buildAreaScopeCondition(actor, parentWh, 'wa');
        if (areaScopeCheck.clause) {
          const assigned = String(actor.area_gudang || '').trim().toLowerCase();
          const aName = String(area.name || '').trim().toLowerCase();
          const aCode = String(area.code || '').trim().toLowerCase();
          const wName = String(parentWh.name || '').trim().toLowerCase();
          if (
            aName !== assigned &&
            aCode !== assigned &&
            `${wName} / ${aName}` !== assigned &&
            `${wName} - ${aName}` !== assigned
          ) {
            continue;
          }
        }
      }
      const list = areasByWarehouse.get(area.warehouse_id) || [];
      list.push(formatAreaRow(area));
      areasByWarehouse.set(area.warehouse_id, list);
    }

    for (const wh of warehouses) {
      wh.areas = areasByWarehouse.get(wh.id) || [];
    }
  }

  return {
    warehouses,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / limit))
    }
  };
}

async function getWarehouseById(warehouseId) {
  const numericId = parsePositiveInt(warehouseId, 'Warehouse ID');
  const [rows] = await pool.query(
    `SELECT w.id, w.code, w.name, w.location, w.description, w.is_active,
            w.created_at, w.updated_at,
            COUNT(DISTINCT wa.id) AS area_count,
            COUNT(DISTINCT CASE WHEN wa.is_active = 1 THEN wa.id END) AS active_area_count,
            COALESCE(SUM(ib.quantity), 0) AS total_quantity
     FROM warehouses w
     LEFT JOIN warehouse_areas wa ON wa.warehouse_id = w.id
     LEFT JOIN inventory_balances ib ON ib.warehouse_area_id = wa.id
     WHERE w.id = ?
     GROUP BY w.id
     LIMIT 1`,
    [numericId]
  );
  if (rows.length === 0) {
    throw createServiceError('Gudang tidak ditemukan.', 404, 'WAREHOUSE_NOT_FOUND');
  }
  return formatWarehouseRow(rows[0]);
}

async function createWarehouse(payload, actorId, req = null) {
  const cleanCode = String(payload.code || '').trim().toUpperCase();
  const cleanName = String(payload.name || '').trim();
  const cleanLocation = payload.location ? String(payload.location).trim() : null;
  const cleanDescription = payload.description ? String(payload.description).trim() : null;
  const isActive = normalizeBooleanFlag(payload.is_active, 1);

  const [dupRows] = await pool.query(
    'SELECT id, code, name FROM warehouses WHERE LOWER(code) = ? OR LOWER(name) = ? LIMIT 1',
    [cleanCode.toLowerCase(), cleanName.toLowerCase()]
  );

  if (dupRows.length > 0) {
    const conflictCode = dupRows[0].code.toLowerCase() === cleanCode.toLowerCase();
    const dupMsg = conflictCode
      ? `Kode gudang "${cleanCode}" sudah terdaftar.`
      : `Nama gudang "${cleanName}" sudah terdaftar.`;
    const dupErr = createServiceError(dupMsg, 409, 'DUPLICATE_WAREHOUSE');
    dupErr.errors = [{ field: conflictCode ? 'code' : 'name', message: dupMsg }];
    throw dupErr;
  }

  const [result] = await pool.query(
    `INSERT INTO warehouses (code, name, location, description, is_active, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [cleanCode, cleanName, cleanLocation, cleanDescription, isActive, actorId || null, actorId || null]
  );

  const created = await getWarehouseById(result.insertId);

  await logAudit({
    actorId: actorId || null,
    entityType: 'warehouses',
    entityId: created.id,
    action: 'WAREHOUSE_CREATED',
    details: { code: created.code, name: created.name, is_active: created.is_active },
    req
  });

  try {
    emitWarehouseEvent(
      created && created.warehouse_id ? 'area:created' : 'warehouse:created',
      created && created.warehouse_id
        ? { warehouseId: created.warehouse_id, areaId: created.id }
        : { warehouseId: created.id }
    );
  } catch (_rtErr) {}
  return created;
}

async function updateWarehouse(warehouseId, payload, actorId, req = null) {
  const numericId = parsePositiveInt(warehouseId, 'Warehouse ID');
  const existing = await getWarehouseById(numericId);

  const nextCode =
    payload.code !== undefined ? String(payload.code).trim().toUpperCase() : existing.code;
  const nextName =
    payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const nextLocation =
    payload.location !== undefined
      ? (payload.location ? String(payload.location).trim() : null)
      : existing.location;
  const nextDescription =
    payload.description !== undefined
      ? (payload.description ? String(payload.description).trim() : null)
      : existing.description;
  const nextActive =
    payload.is_active !== undefined
      ? normalizeBooleanFlag(payload.is_active, existing.is_active ? 1 : 0)
      : (existing.is_active ? 1 : 0);

  if (!nextActive && existing.is_active) {
    const [[stockCheck]] = await pool.query(
      `SELECT COUNT(DISTINCT ib.item_id) AS item_count
       FROM inventory_balances ib
       JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
       WHERE wa.warehouse_id = ? AND ib.quantity > 0`,
      [numericId]
    );
    if (stockCheck && Number(stockCheck.item_count) > 0) {
      const errMsg = `Gudang "${existing.name}" masih memiliki ${Number(stockCheck.item_count)} jenis barang dengan stok aktif. Kosongkan stok terlebih dahulu.`;
      const stockErr = createServiceError(errMsg, 409, 'WAREHOUSE_HAS_ACTIVE_STOCK');
      stockErr.errors = [{ field: 'is_active', message: errMsg }];
      throw stockErr;
    }
  }

  const [dupRows] = await pool.query(
    'SELECT id, code, name FROM warehouses WHERE (LOWER(code) = ? OR LOWER(name) = ?) AND id <> ? LIMIT 1',
    [nextCode.toLowerCase(), nextName.toLowerCase(), numericId]
  );
  if (dupRows.length > 0) {
    const conflictCode = dupRows[0].code.toLowerCase() === nextCode.toLowerCase();
    const dupMsg = conflictCode
      ? `Kode gudang "${nextCode}" sudah digunakan.`
      : `Nama gudang "${nextName}" sudah digunakan.`;
    const dupErr = createServiceError(dupMsg, 409, 'DUPLICATE_WAREHOUSE');
    dupErr.errors = [{ field: conflictCode ? 'code' : 'name', message: dupMsg }];
    throw dupErr;
  }

  await pool.query(
    `UPDATE warehouses
     SET code = ?, name = ?, location = ?, description = ?, is_active = ?, updated_by = ?
     WHERE id = ?`,
    [nextCode, nextName, nextLocation, nextDescription, nextActive, actorId || null, numericId]
  );

  const updated = await getWarehouseById(numericId);

  await logAudit({
    actorId: actorId || null,
    entityType: 'warehouses',
    entityId: updated.id,
    action: 'WAREHOUSE_UPDATED',
    details: { before: existing, after: updated },
    req
  });

  try {
    emitWarehouseEvent(
      updated && updated.warehouse_id ? 'area:updated' : 'warehouse:updated',
      updated && updated.warehouse_id
        ? { warehouseId: updated.warehouse_id, areaId: updated.id }
        : { warehouseId: updated.id }
    );
  } catch (_rtErr) {}
  return updated;
}

async function listWarehouseAreas(warehouseId, query = {}, actor = null) {
  const warehouse = await assertWarehouseAccess(actor, warehouseId);
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 50, maxLimit: 100 });
  const cleanSearch = typeof query.search === 'string' ? query.search.trim() : '';
  const cleanStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : 'active';

  const conditions = ['wa.warehouse_id = ?'];
  const params = [warehouse.id];

  const areaScope = buildAreaScopeCondition(actor, warehouse, 'wa');
  if (areaScope.clause) {
    conditions.push(areaScope.clause);
    params.push(...areaScope.params);
  }

  if (cleanSearch) {
    const pat = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push("(wa.code LIKE ? ESCAPE '\\\\' OR wa.name LIKE ? ESCAPE '\\\\')");
    params.push(pat, pat);
  }

  if (cleanStatus === 'active' || cleanStatus === 'aktif') {
    conditions.push('wa.is_active = 1');
  } else if (cleanStatus === 'inactive' || cleanStatus === 'nonaktif') {
    conditions.push('wa.is_active = 0');
  }

  const whereClause = conditions.join(' AND ');

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM warehouse_areas wa WHERE ${whereClause}`,
    params
  );
  const totalItems = Number(countRow ? countRow.total : 0);

  const [rows] = await pool.query(
    `SELECT wa.id, wa.warehouse_id, wa.code, wa.name, wa.description, wa.is_active,
            wa.created_at, wa.updated_at,
            w.code AS warehouse_code, w.name AS warehouse_name,
            COUNT(DISTINCT CASE WHEN ib.quantity > 0 AND i.is_active = 1 THEN ib.item_id END) AS sku_count,
            COALESCE(SUM(CASE WHEN ib.quantity > 0 AND i.is_active = 1 THEN ib.quantity ELSE 0 END), 0) AS total_quantity
     FROM warehouse_areas wa
     JOIN warehouses w ON w.id = wa.warehouse_id
     LEFT JOIN inventory_balances ib ON ib.warehouse_area_id = wa.id
     LEFT JOIN items i ON i.id = ib.item_id
     WHERE ${whereClause}
     GROUP BY wa.id
     ORDER BY wa.code ASC, wa.name ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const unitSummaryByArea = new Map();
  if (rows.length > 0) {
    const areaIds = rows.map((r) => Number(r.id));
    const areaPh = areaIds.map(() => '?').join(',');
    const [unitRows] = await pool.query(
      `SELECT
         ib.warehouse_area_id,
         u.id AS unit_id,
         u.code AS unit_code,
         u.name AS unit_name,
         u.allow_decimal,
         u.decimal_precision,
         SUM(ib.quantity) AS total_quantity
       FROM inventory_balances ib
       INNER JOIN items i ON i.id = ib.item_id
       INNER JOIN units u ON u.id = i.unit_id
       WHERE ib.warehouse_area_id IN (${areaPh})
         AND ib.quantity > 0
         AND i.is_active = 1
       GROUP BY ib.warehouse_area_id, u.id, u.code, u.name, u.allow_decimal, u.decimal_precision
       ORDER BY u.code ASC`,
      areaIds
    );

    const groupedRows = new Map();
    for (const uRow of unitRows) {
      const aId = Number(uRow.warehouse_area_id);
      if (!groupedRows.has(aId)) groupedRows.set(aId, []);
      groupedRows.get(aId).push(uRow);
    }

    for (const aId of areaIds) {
      unitSummaryByArea.set(aId, summarizeStockByUnit(groupedRows.get(aId) || []));
    }
  }

  const formattedAreas = rows.map((row) => {
    const formatted = formatAreaRow(row);
    const unitSummary = unitSummaryByArea.get(Number(row.id)) || {
      stock_by_unit: [],
      has_mixed_units: false,
      total_stock_display: '0',
      total_quantity: 0
    };
    return {
      ...formatted,
      item_count: formatted.sku_count,
      stock_by_unit: unitSummary.stock_by_unit,
      has_mixed_units: unitSummary.has_mixed_units,
      total_stock_display: unitSummary.total_stock_display,
      total_quantity: unitSummary.has_mixed_units ? null : unitSummary.total_quantity
    };
  });

  return {
    warehouse: {
      id: Number(warehouse.id),
      code: warehouse.code,
      name: warehouse.name,
      location: warehouse.location || null,
      description: warehouse.description || null,
      is_active: Boolean(warehouse.is_active)
    },
    areas: formattedAreas,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / limit))
    }
  };
}

async function getAreaById(areaId) {
  const numericAreaId = parsePositiveInt(areaId, 'Area ID');
  const [rows] = await pool.query(
    `SELECT wa.id, wa.warehouse_id, wa.code, wa.name, wa.description, wa.is_active,
            wa.created_at, wa.updated_at,
            w.code AS warehouse_code, w.name AS warehouse_name,
            COUNT(DISTINCT CASE WHEN ib.quantity > 0 THEN ib.item_id END) AS sku_count,
            COALESCE(SUM(ib.quantity), 0) AS total_quantity
     FROM warehouse_areas wa
     JOIN warehouses w ON w.id = wa.warehouse_id
     LEFT JOIN inventory_balances ib ON ib.warehouse_area_id = wa.id
     WHERE wa.id = ?
     GROUP BY wa.id
     LIMIT 1`,
    [numericAreaId]
  );

  if (rows.length === 0) {
    throw createServiceError('Area / rak gudang tidak ditemukan.', 404, 'AREA_NOT_FOUND');
  }
  return formatAreaRow(rows[0]);
}

async function createWarehouseArea(warehouseId, payload, actorId, req = null) {
  const warehouse = await getWarehouseById(warehouseId);
  const cleanCode = String(payload.code || '').trim().toUpperCase();
  const cleanName = String(payload.name || '').trim();
  const cleanDescription = payload.description ? String(payload.description).trim() : null;
  const isActive = normalizeBooleanFlag(payload.is_active, 1);

  const [dupRows] = await pool.query(
    `SELECT id, code, name FROM warehouse_areas
     WHERE warehouse_id = ? AND (LOWER(code) = ? OR LOWER(name) = ?)
     LIMIT 1`,
    [warehouse.id, cleanCode.toLowerCase(), cleanName.toLowerCase()]
  );

  if (dupRows.length > 0) {
    const conflictCode = dupRows[0].code.toLowerCase() === cleanCode.toLowerCase();
    const dupMsg = conflictCode
      ? `Kode area "${cleanCode}" sudah terdaftar di ${warehouse.name}.`
      : `Nama area "${cleanName}" sudah terdaftar di ${warehouse.name}.`;
    const dupErr = createServiceError(dupMsg, 409, 'DUPLICATE_AREA');
    dupErr.errors = [{ field: conflictCode ? 'code' : 'name', message: dupMsg }];
    throw dupErr;
  }

  const [result] = await pool.query(
    `INSERT INTO warehouse_areas (warehouse_id, code, name, description, is_active)
     VALUES (?, ?, ?, ?, ?)`,
    [warehouse.id, cleanCode, cleanName, cleanDescription, isActive]
  );

  const created = await getAreaById(result.insertId);

  await logAudit({
    actorId: actorId || null,
    entityType: 'warehouse_areas',
    entityId: created.id,
    action: 'WAREHOUSE_AREA_CREATED',
    details: { warehouse_id: warehouse.id, code: created.code, name: created.name },
    req
  });

  try {
    emitWarehouseEvent(
      created && created.warehouse_id ? 'area:created' : 'warehouse:created',
      created && created.warehouse_id
        ? { warehouseId: created.warehouse_id, areaId: created.id }
        : { warehouseId: created.id }
    );
  } catch (_rtErr) {}
  return created;
}

async function updateArea(areaId, payload, actorId, req = null) {
  const existing = await getAreaById(areaId);
  let targetWarehouseId = existing.warehouse_id;

  if (payload.warehouse_id !== undefined && Number(payload.warehouse_id) !== existing.warehouse_id) {
    const targetWh = await getWarehouseById(payload.warehouse_id);
    targetWarehouseId = targetWh.id;
  }

  const nextCode =
    payload.code !== undefined ? String(payload.code).trim().toUpperCase() : existing.code;
  const nextName =
    payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const nextDescription =
    payload.description !== undefined
      ? (payload.description ? String(payload.description).trim() : null)
      : existing.description;
  const nextActive =
    payload.is_active !== undefined
      ? normalizeBooleanFlag(payload.is_active, existing.is_active ? 1 : 0)
      : (existing.is_active ? 1 : 0);

  if (!nextActive && existing.is_active) {
    const [[stockCheck]] = await pool.query(
      'SELECT COUNT(DISTINCT item_id) AS item_count FROM inventory_balances WHERE warehouse_area_id = ? AND quantity > 0',
      [existing.id]
    );
    if (stockCheck && Number(stockCheck.item_count) > 0) {
      const errMsg = `Area "${existing.display_location}" masih menyimpan ${Number(stockCheck.item_count)} jenis barang dengan stok aktif. Kosongkan stok terlebih dahulu.`;
      const stockErr = createServiceError(errMsg, 409, 'AREA_HAS_ACTIVE_STOCK');
      stockErr.errors = [{ field: 'is_active', message: errMsg }];
      throw stockErr;
    }
  }

  const [dupRows] = await pool.query(
    `SELECT id, code, name FROM warehouse_areas
     WHERE warehouse_id = ? AND (LOWER(code) = ? OR LOWER(name) = ?) AND id <> ?
     LIMIT 1`,
    [targetWarehouseId, nextCode.toLowerCase(), nextName.toLowerCase(), existing.id]
  );

  if (dupRows.length > 0) {
    const conflictCode = dupRows[0].code.toLowerCase() === nextCode.toLowerCase();
    const dupMsg = conflictCode
      ? `Kode area "${nextCode}" sudah digunakan pada gudang ini.`
      : `Nama area "${nextName}" sudah digunakan pada gudang ini.`;
    const dupErr = createServiceError(dupMsg, 409, 'DUPLICATE_AREA');
    dupErr.errors = [{ field: conflictCode ? 'code' : 'name', message: dupMsg }];
    throw dupErr;
  }

  await pool.query(
    `UPDATE warehouse_areas
     SET warehouse_id = ?, code = ?, name = ?, description = ?, is_active = ?
     WHERE id = ?`,
    [targetWarehouseId, nextCode, nextName, nextDescription, nextActive, existing.id]
  );

  const updated = await getAreaById(existing.id);

  await logAudit({
    actorId: actorId || null,
    entityType: 'warehouse_areas',
    entityId: updated.id,
    action: 'WAREHOUSE_AREA_UPDATED',
    details: { before: existing, after: updated },
    req
  });

  try {
    emitWarehouseEvent(
      updated && updated.warehouse_id ? 'area:updated' : 'warehouse:updated',
      updated && updated.warehouse_id
        ? { warehouseId: updated.warehouse_id, areaId: updated.id }
        : { warehouseId: updated.id }
    );
  } catch (_rtErr) {}
  return updated;
}

module.exports = {
  listWarehouses,
  getWarehouseById,
  createWarehouse,
  updateWarehouse,
  listWarehouseAreas,
  getAreaById,
  createWarehouseArea,
  updateArea
};

