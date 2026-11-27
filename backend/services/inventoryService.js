/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - INVENTORY BALANCE SERVICE (PHASE 02.4)
 * Multi-area inventory source of truth, location reads, aggregate totals,
 * opname system snapshot capture, concurrency-safe adjustments & audit trails.
 * =============================================================================
 */

const { pool } = require('../config/database');
const { logAudit } = require('./auditService');
const {
  createServiceError,
  escapeLikePattern,
  parsePositiveInt,
  parsePagination,
  parseAndValidateQuantity,
  toMilliUnits,
  fromMilliUnits
} = require('../utils/serviceHelpers');

/**
 * Formats location display strictly as "Nama Gudang / Nama Area" (BR-03).
 */
function formatDisplayLocation(warehouseName, areaName) {
  const wh = warehouseName ? String(warehouseName).trim() : '';
  const area = areaName ? String(areaName).trim() : '';
  if (wh && area) return `${wh} / ${area}`;
  return wh || area || '-';
}

/**
 * Computes authoritative total stock of an item from active warehouse & area balances.
 * Never reads deprecated items.system_stock.
 */
async function calculateItemTotalStock(itemId, { activeLocationsOnly = true, connection = null } = {}) {
  const numericItemId = parsePositiveInt(itemId, 'Item ID');
  const executor = connection || pool;

  const activeCondition = activeLocationsOnly
    ? 'AND wa.is_active = 1 AND w.is_active = 1'
    : '';

  const [[row]] = await executor.query(
    `SELECT COALESCE(SUM(ib.quantity), 0) AS total_stock
     FROM inventory_balances ib
     JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE ib.item_id = ? ${activeCondition}`,
    [numericItemId]
  );

  return Number(row && row.total_stock ? row.total_stock : 0);
}

/**
 * Reads per-location balances for a single item, including total stock across locations.
 */
async function getItemStockByLocations(
  itemId,
  { includeInactiveAreas = false, connection = null } = {}
) {
  const numericItemId = parsePositiveInt(itemId, 'Item ID');
  const executor = connection || pool;

  const [[item]] = await executor.query(
    `SELECT i.id, i.item_code, i.barcode, i.name, i.is_active,
            c.id AS category_id, c.name AS category_name,
            u.id AS unit_id, u.code AS unit_code, u.name AS unit_name,
            u.allow_decimal, u.decimal_precision
     FROM items i
     JOIN categories c ON c.id = i.category_id
     JOIN units u ON u.id = i.unit_id
     WHERE i.id = ?
     LIMIT 1`,
    [numericItemId]
  );

  if (!item) {
    throw createServiceError('Barang tidak ditemukan.', 404, 'ITEM_NOT_FOUND');
  }

  const activeCondition = includeInactiveAreas
    ? ''
    : 'AND wa.is_active = 1 AND w.is_active = 1';

  const [rows] = await executor.query(
    `SELECT ib.id AS balance_id, ib.item_id, ib.warehouse_area_id,
            ib.quantity, ib.version, ib.last_adjusted_by, ib.last_adjusted_at,
            ib.created_at, ib.updated_at,
            wa.code AS area_code, wa.name AS area_name, wa.is_active AS area_is_active,
            w.id AS warehouse_id, w.code AS warehouse_code, w.name AS warehouse_name, w.is_active AS warehouse_is_active
     FROM inventory_balances ib
     JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE ib.item_id = ? ${activeCondition}
     ORDER BY w.name ASC, wa.name ASC`,
    [numericItemId]
  );

  let totalMilli = 0;
  const locations = rows.map((row) => {
    const qty = Number(row.quantity);
    if (Number(row.area_is_active) === 1 && Number(row.warehouse_is_active) === 1) {
      totalMilli += toMilliUnits(qty);
    }
    return {
      balance_id: row.balance_id,
      item_id: row.item_id,
      warehouse_id: row.warehouse_id,
      warehouse_code: row.warehouse_code,
      warehouse_name: row.warehouse_name,
      warehouse_is_active: Boolean(Number(row.warehouse_is_active)),
      warehouse_area_id: row.warehouse_area_id,
      area_code: row.area_code,
      area_name: row.area_name,
      area_is_active: Boolean(Number(row.area_is_active)),
      display_location: formatDisplayLocation(row.warehouse_name, row.area_name),
      quantity: qty,
      version: Number(row.version),
      last_adjusted_by: row.last_adjusted_by || null,
      last_adjusted_at: row.last_adjusted_at || null
    };
  });

  return {
    item: {
      id: item.id,
      item_code: item.item_code,
      barcode: item.barcode || null,
      name: item.name,
      category_id: item.category_id,
      category_name: item.category_name,
      unit_id: item.unit_id,
      unit_code: item.unit_code,
      unit_name: item.unit_name,
      allow_decimal: Boolean(Number(item.allow_decimal)),
      decimal_precision: Number(item.decimal_precision),
      is_active: Boolean(Number(item.is_active))
    },
    total_stock: fromMilliUnits(totalMilli),
    locations
  };
}

/**
 * Reads all inventory balances located within a specific warehouse.
 */
async function getWarehouseStockSummary(warehouseId, { search = '', includeInactiveItems = false } = {}) {
  const numericWhId = parsePositiveInt(warehouseId, 'Warehouse ID');

  const [[warehouse]] = await pool.query(
    'SELECT id, code, name, location, is_active FROM warehouses WHERE id = ? LIMIT 1',
    [numericWhId]
  );
  if (!warehouse) {
    throw createServiceError('Gudang tidak ditemukan.', 404, 'WAREHOUSE_NOT_FOUND');
  }

  const conditions = ['w.id = ?'];
  const params = [numericWhId];

  if (!includeInactiveItems) {
    conditions.push('i.is_active = 1');
  }

  const cleanSearch = typeof search === 'string' ? search.trim() : '';
  if (cleanSearch) {
    const pat = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push('(i.item_code LIKE ? OR i.name LIKE ? OR wa.name LIKE ? OR wa.code LIKE ?)');
    params.push(pat, pat, pat, pat);
  }

  const [rows] = await pool.query(
    `SELECT ib.id AS balance_id, ib.item_id, ib.warehouse_area_id, ib.quantity, ib.version,
            i.item_code, i.barcode, i.name AS item_name, i.is_active AS item_is_active,
            u.code AS unit_code, u.name AS unit_name,
            wa.code AS area_code, wa.name AS area_name,
            w.code AS warehouse_code, w.name AS warehouse_name
     FROM inventory_balances ib
     JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     JOIN warehouses w ON w.id = wa.warehouse_id
     JOIN items i ON i.id = ib.item_id
     JOIN units u ON u.id = i.unit_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY wa.name ASC, i.item_code ASC`,
    params
  );

  let totalMilli = 0;
  const items = rows.map((row) => {
    const qty = Number(row.quantity);
    totalMilli += toMilliUnits(qty);
    return {
      balance_id: row.balance_id,
      item_id: row.item_id,
      item_code: row.item_code,
      barcode: row.barcode || null,
      item_name: row.item_name,
      unit_code: row.unit_code,
      unit_name: row.unit_name,
      warehouse_area_id: row.warehouse_area_id,
      area_code: row.area_code,
      area_name: row.area_name,
      display_location: formatDisplayLocation(row.warehouse_name, row.area_name),
      quantity: qty,
      version: Number(row.version)
    };
  });

  return {
    warehouse: {
      id: warehouse.id,
      code: warehouse.code,
      name: warehouse.name,
      location: warehouse.location || null,
      is_active: Boolean(Number(warehouse.is_active))
    },
    total_locations_rows: items.length,
    total_quantity: fromMilliUnits(totalMilli),
    balances: items
  };
}

/**
 * Reads paginated inventory balances for a single warehouse area.
 */
async function getAreaStock(warehouseAreaId, query = {}) {
  const numericAreaId = parsePositiveInt(warehouseAreaId, 'Area ID');
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });

  const [[area]] = await pool.query(
    `SELECT wa.id, wa.warehouse_id, wa.code, wa.name, wa.is_active,
            w.code AS warehouse_code, w.name AS warehouse_name
     FROM warehouse_areas wa
     JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE wa.id = ?
     LIMIT 1`,
    [numericAreaId]
  );

  if (!area) {
    throw createServiceError('Area / rak gudang tidak ditemukan.', 404, 'AREA_NOT_FOUND');
  }

  const conditions = ['ib.warehouse_area_id = ?', 'i.is_active = 1'];
  const params = [numericAreaId];

  const cleanSearch = typeof query.search === 'string' ? query.search.trim() : '';
  if (cleanSearch) {
    const pat = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push('(i.item_code LIKE ? OR i.name LIKE ? OR i.barcode LIKE ?)');
    params.push(pat, pat, pat);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;
  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM inventory_balances ib
     JOIN items i ON i.id = ib.item_id
     ${whereClause}`,
    params
  );

  const totalItems = Number(countRow ? countRow.total : 0);
  const [rows] = await pool.query(
    `SELECT ib.id AS balance_id, ib.item_id, ib.quantity, ib.version, ib.last_adjusted_at,
            i.item_code, i.barcode, i.name AS item_name,
            c.name AS category_name, u.name AS unit_name, u.code AS unit_code
     FROM inventory_balances ib
     JOIN items i ON i.id = ib.item_id
     JOIN categories c ON c.id = i.category_id
     JOIN units u ON u.id = i.unit_id
     ${whereClause}
     ORDER BY i.item_code ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    area: {
      id: area.id,
      warehouse_id: area.warehouse_id,
      warehouse_code: area.warehouse_code,
      warehouse_name: area.warehouse_name,
      code: area.code,
      name: area.name,
      display_location: formatDisplayLocation(area.warehouse_name, area.name),
      is_active: Boolean(Number(area.is_active))
    },
    balances: rows.map((row) => ({
      balance_id: row.balance_id,
      item_id: row.item_id,
      item_code: row.item_code,
      barcode: row.barcode || null,
      item_name: row.item_name,
      category_name: row.category_name,
      unit_code: row.unit_code,
      unit_name: row.unit_name,
      display_location: formatDisplayLocation(area.warehouse_name, area.name),
      quantity: Number(row.quantity),
      version: Number(row.version),
      last_adjusted_at: row.last_adjusted_at || null
    })),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / limit))
    }
  };
}

/**
 * Generates an immutable system-stock snapshot per (item_id, warehouse_area_id)
 * for stock opname planning without mutating any live balances.
 */
async function generateOpnameSystemSnapshot(
  { warehouseId = null, warehouseAreaId = null, warehouseAreaIds = null, itemIds = null, connection = null } = {}
) {
  const executor = connection || pool;
  const conditions = ['i.is_active = 1', 'wa.is_active = 1', 'w.is_active = 1'];
  const params = [];

  if (warehouseId !== null && warehouseId !== undefined) {
    conditions.push('w.id = ?');
    params.push(parsePositiveInt(warehouseId, 'Warehouse ID'));
  }

  if (Array.isArray(warehouseAreaIds) && warehouseAreaIds.length > 0) {
    const cleanAreaIds = warehouseAreaIds.map((id) => parsePositiveInt(id, 'Area ID'));
    const placeholders = cleanAreaIds.map(() => '?').join(', ');
    conditions.push(`wa.id IN (${placeholders})`);
    params.push(...cleanAreaIds);
  } else if (warehouseAreaId !== null && warehouseAreaId !== undefined) {
    conditions.push('wa.id = ?');
    params.push(parsePositiveInt(warehouseAreaId, 'Area ID'));
  }

  if (Array.isArray(itemIds) && itemIds.length > 0) {
    const cleanIds = itemIds.map((id) => parsePositiveInt(id, 'Item ID'));
    const placeholders = cleanIds.map(() => '?').join(', ');
    conditions.push(`ib.item_id IN (${placeholders})`);
    params.push(...cleanIds);
  }

  const [rows] = await executor.query(
    `SELECT ib.id AS balance_id, ib.item_id, ib.warehouse_area_id,
            ib.quantity AS system_qty, ib.version AS balance_version_snapshot,
            i.item_code, i.barcode, i.name AS item_name,
            u.name AS unit_name, u.code AS unit_code,
            wa.code AS area_code, wa.name AS area_name,
            w.id AS warehouse_id, w.code AS warehouse_code, w.name AS warehouse_name
     FROM inventory_balances ib
     JOIN items i ON i.id = ib.item_id
     JOIN units u ON u.id = i.unit_id
     JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY w.name ASC, wa.name ASC, i.item_code ASC`,
    params
  );

  return rows.map((row) => ({
    balance_id: row.balance_id,
    item_id: row.item_id,
    item_code: row.item_code,
    barcode: row.barcode || null,
    item_name: row.item_name,
    unit_code: row.unit_code,
    unit_name: row.unit_name,
    warehouse_id: row.warehouse_id,
    warehouse_code: row.warehouse_code,
    warehouse_name: row.warehouse_name,
    warehouse_area_id: row.warehouse_area_id,
    area_code: row.area_code,
    area_name: row.area_name,
    display_location: formatDisplayLocation(row.warehouse_name, row.area_name),
    system_qty: Number(row.system_qty),
    balance_version_snapshot: Number(row.balance_version_snapshot)
  }));
}

/**
 * Executes a transactional, row-locked balance adjustment at one (item, warehouse_area).
 * Enforces:
 * - active item + unit decimal precision
 * - active warehouse + area integrity
 * - optional optimistic version checking (conflict detection across concurrent changes)
 * - nonnegative balance invariant
 * - immutable movement history in inventory_movements + security audit log
 */
async function adjustBalanceTransactional(
  {
    itemId,
    warehouseAreaId,
    deltaQty = null,
    targetQty = null,
    expectedVersion = null,
    movementType = 'manual_adjustment',
    referenceType = null,
    referenceId = null,
    notes = null,
    actorId,
    req = null,
    connection = null
  }
) {
  const numericItemId = parsePositiveInt(itemId, 'Item ID');
  const numericAreaId = parsePositiveInt(warehouseAreaId, 'Area ID');

  const ownsConnection = !connection;
  const conn = connection || (await pool.getConnection());

  try {
    if (ownsConnection) {
      await conn.beginTransaction();
    }

    const [[item]] = await conn.query(
      `SELECT i.id, i.item_code, i.name, i.is_active, u.allow_decimal, u.decimal_precision
       FROM items i
       JOIN units u ON u.id = i.unit_id
       WHERE i.id = ? LIMIT 1`,
      [numericItemId]
    );
    if (!item) {
      throw createServiceError('Barang tidak ditemukan.', 404, 'ITEM_NOT_FOUND');
    }
    if (!Number(item.is_active)) {
      throw createServiceError(
        `Barang ${item.item_code} sedang nonaktif dan stoknya tidak dapat diubah.`,
        409,
        'ITEM_INACTIVE'
      );
    }

    const [[area]] = await conn.query(
      `SELECT wa.id, wa.warehouse_id, wa.name AS area_name, wa.is_active AS area_active,
              w.name AS warehouse_name, w.is_active AS warehouse_active
       FROM warehouse_areas wa
       JOIN warehouses w ON w.id = wa.warehouse_id
       WHERE wa.id = ? LIMIT 1`,
      [numericAreaId]
    );
    if (!area) {
      throw createServiceError('Area / rak gudang tidak ditemukan.', 404, 'AREA_NOT_FOUND');
    }
    if (!Number(area.area_active) || !Number(area.warehouse_active)) {
      throw createServiceError(
        'Gudang atau area tujuan sedang nonaktif.',
        409,
        'LOCATION_INACTIVE'
      );
    }

    const [[existing]] = await conn.query(
      `SELECT id, quantity, version
       FROM inventory_balances
       WHERE item_id = ? AND warehouse_area_id = ?
       FOR UPDATE`,
      [numericItemId, numericAreaId]
    );

    const qtyBeforeMilli = existing ? toMilliUnits(existing.quantity) : 0;
    const versionBefore = existing ? Number(existing.version) : 0;

    if (expectedVersion !== null && expectedVersion !== undefined) {
      const numericExpected = Number(expectedVersion);
      if (versionBefore !== numericExpected) {
        throw createServiceError(
          `Konflik versi stok terdeteksi pada ${item.item_code} (${formatDisplayLocation(area.warehouse_name, area.area_name)}). Stok telah berubah sebelum transaksi diterapkan.`,
          409,
          'STALE_STOCK_CONFLICT',
          null,
          {
            item_id: numericItemId,
            item_code: item.item_code,
            warehouse_area_id: numericAreaId,
            display_location: formatDisplayLocation(area.warehouse_name, area.area_name),
            expected_version: numericExpected,
            actual_version: versionBefore,
            actual_quantity: fromMilliUnits(qtyBeforeMilli)
          }
        );
      }
    }

    let qtyAfterMilli;
    if (targetQty !== null && targetQty !== undefined) {
      const validatedTarget = parseAndValidateQuantity(targetQty, {
        allowDecimal: Boolean(Number(item.allow_decimal)),
        decimalPrecision: Number(item.decimal_precision),
        allowNegative: false,
        fieldLabel: 'Kuantitas stok'
      });
      qtyAfterMilli = toMilliUnits(validatedTarget);
    } else if (deltaQty !== null && deltaQty !== undefined) {
      const validatedDelta = parseAndValidateQuantity(deltaQty, {
        allowDecimal: Boolean(Number(item.allow_decimal)),
        decimalPrecision: Number(item.decimal_precision),
        allowNegative: true,
        fieldLabel: 'Selisih stok'
      });
      qtyAfterMilli = qtyBeforeMilli + toMilliUnits(validatedDelta);
    } else {
      throw createServiceError('Nilai stok target atau selisih perubahan wajib diberikan.', 400, 'VALIDATION_ERROR');
    }

    if (qtyAfterMilli < 0) {
      throw createServiceError(
        `Stok di ${formatDisplayLocation(area.warehouse_name, area.area_name)} tidak mencukupi (tersedia ${fromMilliUnits(qtyBeforeMilli)}).`,
        400,
        'INSUFFICIENT_STOCK'
      );
    }

    const qtyChangeMilli = qtyAfterMilli - qtyBeforeMilli;
    const qtyBefore = fromMilliUnits(qtyBeforeMilli);
    const qtyAfter = fromMilliUnits(qtyAfterMilli);
    const qtyChange = fromMilliUnits(qtyChangeMilli);

    let balanceId;
    let versionAfter;

    if (!existing) {
      versionAfter = 1;
      const [ins] = await conn.query(
        `INSERT INTO inventory_balances
          (item_id, warehouse_area_id, quantity, version, last_adjusted_by, last_adjusted_at)
         VALUES (?, ?, ?, 1, ?, NOW())`,
        [numericItemId, numericAreaId, qtyAfter, actorId || null]
      );
      balanceId = ins.insertId;
    } else {
      versionAfter = versionBefore + 1;
      const [upd] = await conn.query(
        `UPDATE inventory_balances
         SET quantity = ?, version = ?, last_adjusted_by = ?, last_adjusted_at = NOW()
         WHERE id = ? AND version = ?`,
        [qtyAfter, versionAfter, actorId || null, existing.id, versionBefore]
      );
      if (!upd || upd.affectedRows !== 1) {
        throw createServiceError(
          'Konflik konkurensi saat memperbarui stok lokasi.',
          409,
          'CONCURRENCY_CONFLICT'
        );
      }
      balanceId = existing.id;
    }

    await conn.query(
      `INSERT INTO inventory_movements
        (item_id, warehouse_area_id, movement_type, reference_type, reference_id,
         qty_before, qty_change, qty_after, balance_version_before, balance_version_after, notes, actor_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        numericItemId,
        numericAreaId,
        movementType,
        referenceType,
        referenceId,
        qtyBefore,
        qtyChange,
        qtyAfter,
        existing ? versionBefore : null,
        versionAfter,
        notes ? String(notes).trim().slice(0, 255) : null,
        actorId || null
      ]
    );

    await logAudit({
      actorId: actorId || null,
      entityType: 'inventory_balances',
      entityId: balanceId,
      action: 'INVENTORY_BALANCE_ADJUSTED',
      details: {
        item_id: numericItemId,
        item_code: item.item_code,
        warehouse_area_id: numericAreaId,
        location: formatDisplayLocation(area.warehouse_name, area.area_name),
        movement_type: movementType,
        qty_before: qtyBefore,
        qty_change: qtyChange,
        qty_after: qtyAfter,
        version_before: versionBefore,
        version_after: versionAfter
      },
      req,
      connection: conn
    });

    if (ownsConnection) {
      await conn.commit();
    }

    return {
      balance_id: balanceId,
      item_id: numericItemId,
      warehouse_area_id: numericAreaId,
      display_location: formatDisplayLocation(area.warehouse_name, area.area_name),
      qty_before: qtyBefore,
      qty_change: qtyChange,
      qty_after: qtyAfter,
      version: versionAfter
    };
  } catch (err) {
    if (ownsConnection) {
      await conn.rollback();
    }
    throw err;
  } finally {
    if (ownsConnection) {
      conn.release();
    }
  }
}

module.exports = {
  formatDisplayLocation,
  calculateItemTotalStock,
  getItemStockByLocations,
  getWarehouseStockSummary,
  getAreaStock,
  generateOpnameSystemSnapshot,
  adjustBalanceTransactional
};

