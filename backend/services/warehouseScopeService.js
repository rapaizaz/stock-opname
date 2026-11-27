/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - WAREHOUSE RBAC SCOPE & QUERY SERVICE
 * Operator warehouse/area scoping, unit-safe stock summaries, warehouse detail,
 * multi-area warehouse item list, and area item detail queries.
 * =============================================================================
 */

const { pool } = require('../config/database');
const {
  createServiceError,
  escapeLikePattern,
  parsePagination,
  parsePositiveInt,
  toMilliUnits,
  fromMilliUnits
} = require('../utils/serviceHelpers');

function serviceError(statusCode, code, message, errors = null) {
  const err = createServiceError(message, statusCode, code);
  if (errors) {
    err.errors = errors;
  }
  return err;
}

function normalizeScopeValue(value) {
  return String(value || '').trim().toLowerCase();
}

function isScopedOperator(actor) {
  return Boolean(actor && String(actor.role || '').trim().toLowerCase() === 'operator');
}

function buildWarehouseScopeCondition(actor, warehouseAlias = 'w') {
  if (!isScopedOperator(actor)) {
    return { clause: '', params: [] };
  }

  const assigned = String(actor.area_gudang || '').trim();
  if (!assigned) {
    return { clause: '1 = 0', params: [] };
  }

  return {
    clause: `(
      LOWER(TRIM(${warehouseAlias}.name)) = LOWER(?)
      OR LOWER(TRIM(${warehouseAlias}.code)) = LOWER(?)
      OR EXISTS (
        SELECT 1
        FROM warehouse_areas wa_scp
        WHERE wa_scp.warehouse_id = ${warehouseAlias}.id
          AND (
            LOWER(TRIM(wa_scp.name)) = LOWER(?)
            OR LOWER(TRIM(wa_scp.code)) = LOWER(?)
            OR LOWER(CONCAT(TRIM(${warehouseAlias}.name), ' / ', TRIM(wa_scp.name))) = LOWER(?)
            OR LOWER(CONCAT(TRIM(${warehouseAlias}.name), ' - ', TRIM(wa_scp.name))) = LOWER(?)
          )
      )
    )`,
    params: [assigned, assigned, assigned, assigned, assigned, assigned]
  };
}

function isDirectWarehouseScopeMatch(actor, warehouseRow) {
  if (!isScopedOperator(actor)) return true;
  const assigned = normalizeScopeValue(actor.area_gudang);
  if (!assigned || !warehouseRow) return false;

  return (
    normalizeScopeValue(warehouseRow.name) === assigned ||
    normalizeScopeValue(warehouseRow.code) === assigned
  );
}

function isAreaMatchedByScope(actor, warehouseRow, areaRow) {
  if (!isScopedOperator(actor)) return true;
  const assigned = normalizeScopeValue(actor.area_gudang);
  if (!assigned || !warehouseRow || !areaRow) return false;
  if (isDirectWarehouseScopeMatch(actor, warehouseRow)) return true;

  const wName = normalizeScopeValue(warehouseRow.name);
  const aName = normalizeScopeValue(areaRow.name);
  const aCode = normalizeScopeValue(areaRow.code);

  return (
    aName === assigned ||
    aCode === assigned ||
    `${wName} / ${aName}` === assigned ||
    `${wName} - ${aName}` === assigned
  );
}

function buildAreaScopeCondition(actor, warehouseRow, areaAlias = 'wa') {
  if (!isScopedOperator(actor) || isDirectWarehouseScopeMatch(actor, warehouseRow)) {
    return { clause: '', params: [] };
  }

  const assigned = String(actor.area_gudang || '').trim();
  if (!assigned) {
    return { clause: '1 = 0', params: [] };
  }

  const wName = String((warehouseRow && warehouseRow.name) || '').trim();
  return {
    clause: `(
      LOWER(TRIM(${areaAlias}.name)) = LOWER(?)
      OR LOWER(TRIM(${areaAlias}.code)) = LOWER(?)
      OR LOWER(CONCAT(TRIM(?), ' / ', TRIM(${areaAlias}.name))) = LOWER(?)
      OR LOWER(CONCAT(TRIM(?), ' - ', TRIM(${areaAlias}.name))) = LOWER(?)
    )`,
    params: [assigned, assigned, wName, assigned, wName, assigned]
  };
}

async function assertWarehouseAccess(actor, warehouseId, connOrPool = pool) {
  const id = parsePositiveInt(warehouseId, 'Warehouse ID');
  const [rows] = await connOrPool.query(
    `SELECT id, code, name, location, description, is_active, created_by, updated_by, created_at, updated_at
     FROM warehouses
     WHERE id = ?
     LIMIT 1`,
    [id]
  );

  if (!rows.length) {
    throw serviceError(404, 'WAREHOUSE_NOT_FOUND', 'Gudang tidak ditemukan.');
  }

  const warehouse = rows[0];
  if (!isScopedOperator(actor)) {
    return warehouse;
  }

  if (isDirectWarehouseScopeMatch(actor, warehouse)) {
    return warehouse;
  }

  const assigned = String(actor.area_gudang || '').trim();
  if (assigned) {
    const [matchedAreas] = await connOrPool.query(
      `SELECT id
       FROM warehouse_areas
       WHERE warehouse_id = ?
         AND (
           LOWER(TRIM(name)) = LOWER(?)
           OR LOWER(TRIM(code)) = LOWER(?)
           OR LOWER(CONCAT(TRIM(?), ' / ', TRIM(name))) = LOWER(?)
           OR LOWER(CONCAT(TRIM(?), ' - ', TRIM(name))) = LOWER(?)
         )
       LIMIT 1`,
      [id, assigned, assigned, warehouse.name, assigned, warehouse.name, assigned]
    );
    if (matchedAreas.length > 0) {
      return warehouse;
    }
  }

  throw serviceError(
    403,
    'FORBIDDEN',
    'Anda tidak memiliki akses ke gudang di luar area tugas Anda.'
  );
}

async function assertAreaAccess(actor, areaId, connOrPool = pool) {
  const id = parsePositiveInt(areaId, 'Area ID');
  const [rows] = await connOrPool.query(
    `SELECT wa.*, w.code AS warehouse_code, w.name AS warehouse_name, w.is_active AS warehouse_is_active
     FROM warehouse_areas wa
     INNER JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE wa.id = ?
     LIMIT 1`,
    [id]
  );

  if (!rows.length) {
    throw serviceError(404, 'AREA_NOT_FOUND', 'Area/Rak gudang tidak ditemukan.');
  }

  const areaRow = rows[0];
  const warehouseRow = {
    id: areaRow.warehouse_id,
    code: areaRow.warehouse_code,
    name: areaRow.warehouse_name,
    is_active: areaRow.warehouse_is_active
  };

  if (isScopedOperator(actor) && !isAreaMatchedByScope(actor, warehouseRow, areaRow)) {
    throw serviceError(
      403,
      'FORBIDDEN',
      'Anda tidak memiliki akses ke area/rak di luar area tugas Anda.'
    );
  }

  return { area: areaRow, warehouse: warehouseRow };
}

function formatStockNumber(value, allowDecimal = false, precision = 3) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return '0';
  const maxFrac = allowDecimal ? Math.min(3, Math.max(0, Number(precision) || 2)) : 0;
  return num.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac
  });
}

/**
 * Aggregates positive stock rows strictly per identical unit.
 * NEVER adds quantities across different units (e.g., kg + unit).
 *
 * @param {Array<object>} unitRows
 * @returns {object}
 */
function summarizeStockByUnit(unitRows = []) {
  const grouped = new Map();

  for (const row of unitRows) {
    const unitId = Number(row.unit_id);
    const rawQty = row.total_quantity !== undefined ? row.total_quantity : row.quantity;
    const milli = toMilliUnits(rawQty || 0);
    if (!Number.isFinite(unitId) || milli <= 0) continue;

    if (!grouped.has(unitId)) {
      grouped.set(unitId, {
        unit_id: unitId,
        unit_code: String(row.unit_code || '').trim(),
        unit_name: String(row.unit_name || '').trim(),
        allow_decimal: Boolean(row.allow_decimal),
        decimal_precision: Number(row.decimal_precision || 0),
        milli_total: 0
      });
    }
    grouped.get(unitId).milli_total += milli;
  }

  const stockByUnit = Array.from(grouped.values()).map((entry) => {
    const quantity = fromMilliUnits(entry.milli_total);
    const formattedQuantity = formatStockNumber(
      quantity,
      entry.allow_decimal,
      entry.decimal_precision
    );
    const unitShort = (entry.unit_code || entry.unit_name || '').toLowerCase();
    return {
      unit_id: entry.unit_id,
      unit_code: entry.unit_code,
      unit_name: entry.unit_name,
      allow_decimal: entry.allow_decimal,
      decimal_precision: entry.decimal_precision,
      quantity,
      formatted_quantity: formattedQuantity,
      label: unitShort ? `${formattedQuantity} ${unitShort}` : formattedQuantity
    };
  });

  if (stockByUnit.length === 0) {
    return {
      stock_by_unit: [],
      has_mixed_units: false,
      total_stock_display: '0',
      total_quantity: 0
    };
  }

  if (stockByUnit.length === 1) {
    return {
      stock_by_unit: stockByUnit,
      has_mixed_units: false,
      total_stock_display: stockByUnit[0].label,
      total_quantity: stockByUnit[0].quantity
    };
  }

  return {
    stock_by_unit: stockByUnit,
    has_mixed_units: true,
    total_stock_display: stockByUnit.map((u) => u.label).join(' • '),
    total_quantity: null
  };
}

async function getWarehouseSummary(actor = null) {
  const scope = buildWarehouseScopeCondition(actor, 'w');
  const scopeWhere = scope.clause ? `WHERE ${scope.clause}` : '';
  const scopeAnd = scope.clause ? `AND ${scope.clause}` : '';

  const [[whStats]] = await pool.query(
    `SELECT
       SUM(CASE WHEN w.is_active = 1 THEN 1 ELSE 0 END) AS total_warehouses,
       COUNT(*) AS total_warehouses_all
     FROM warehouses w
     ${scopeWhere}`,
    scope.params
  );

  // Load scoped active areas & active warehouses for exact area & opname computation
  const [activeAreas] = await pool.query(
    `SELECT wa.id, wa.warehouse_id, wa.code, wa.name, w.code AS warehouse_code, w.name AS warehouse_name
     FROM warehouse_areas wa
     INNER JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE w.is_active = 1 AND wa.is_active = 1 ${scopeAnd}`,
    scope.params
  );

  const scopedActiveAreas = isScopedOperator(actor)
    ? activeAreas.filter((row) =>
        isAreaMatchedByScope(
          actor,
          { id: row.warehouse_id, code: row.warehouse_code, name: row.warehouse_name },
          row
        )
      )
    : activeAreas;

  const scopedAreaIds = scopedActiveAreas.map((a) => Number(a.id));
  const totalAreas = scopedAreaIds.length;

  let totalAreasAll = 0;
  if (isScopedOperator(actor)) {
    const [allAreas] = await pool.query(
      `SELECT wa.id, wa.warehouse_id, wa.code, wa.name, w.code AS warehouse_code, w.name AS warehouse_name
       FROM warehouse_areas wa
       INNER JOIN warehouses w ON w.id = wa.warehouse_id
       ${scopeWhere}`,
      scope.params
    );
    totalAreasAll = allAreas.filter((row) =>
      isAreaMatchedByScope(
        actor,
        { id: row.warehouse_id, code: row.warehouse_code, name: row.warehouse_name },
        row
      )
    ).length;
  } else {
    const [[allAreaRow]] = await pool.query('SELECT COUNT(*) AS cnt FROM warehouse_areas');
    totalAreasAll = Number(allAreaRow.cnt || 0);
  }

  let uniqueItemsCount = 0;
  let checkedAreas = {
    available: false,
    checked_count: null,
    total_count: totalAreas,
    display: 'Belum tersedia',
    period_label: null
  };

  if (scopedAreaIds.length > 0) {
    const placeholders = scopedAreaIds.map(() => '?').join(',');
    const [[skuRow]] = await pool.query(
      `SELECT COUNT(DISTINCT ib.item_id) AS unique_items_count
       FROM inventory_balances ib
       INNER JOIN items i ON i.id = ib.item_id
       WHERE ib.warehouse_area_id IN (${placeholders})
         AND ib.quantity > 0
         AND i.is_active = 1`,
      scopedAreaIds
    );
    uniqueItemsCount = Number((skuRow && skuRow.unique_items_count) || 0);

    // Check real stock_opname_sessions + stock_opname_items tied to scoped active warehouse_areas
    const [opnameAreaRows] = await pool.query(
      `SELECT
         sos.id AS session_id,
         sos.warehouse_id,
         COALESCE(NULLIF(TRIM(sos.period_label), ''), sos.title) AS period_label,
         sos.opname_date,
         soi.warehouse_area_id,
         COUNT(soi.id) AS total_rows,
         SUM(
           CASE
             WHEN soi.checked_at IS NOT NULL
               OR soi.physical_qty IS NOT NULL
               OR soi.status <> 'tidak_diperiksa'
             THEN 0
             ELSE 1
           END
         ) AS unchecked_rows
       FROM stock_opname_items soi
       INNER JOIN stock_opname_sessions sos ON sos.id = soi.session_id
       WHERE soi.warehouse_area_id IN (${placeholders})
         AND sos.status <> 'dibatalkan'
       GROUP BY sos.id, sos.warehouse_id, period_label, sos.opname_date, soi.warehouse_area_id
       ORDER BY sos.opname_date DESC, sos.id DESC`,
      scopedAreaIds
    );

    if (opnameAreaRows.length > 0) {
      const latestSessionPerWarehouse = new Map();
      for (const row of opnameAreaRows) {
        const whId = Number(row.warehouse_id);
        if (!latestSessionPerWarehouse.has(whId)) {
          latestSessionPerWarehouse.set(whId, Number(row.session_id));
        }
      }

      const activeLatestSessionIds = new Set(latestSessionPerWarehouse.values());
      const checkedSet = new Set();
      for (const row of opnameAreaRows) {
        if (!activeLatestSessionIds.has(Number(row.session_id))) continue;
        if (Number(row.total_rows) > 0 && Number(row.unchecked_rows) === 0) {
          checkedSet.add(Number(row.warehouse_area_id));
        }
      }

      const latestPeriodLabel = opnameAreaRows[0].period_label || null;
      const checkedCount = checkedSet.size;
      checkedAreas = {
        available: true,
        checked_count: checkedCount,
        total_count: totalAreas,
        display: `${checkedCount} / ${totalAreas}`,
        period_label: latestPeriodLabel
      };
    }
  }

  return {
    total_warehouses: Number((whStats && whStats.total_warehouses) || 0),
    total_warehouses_all: Number((whStats && whStats.total_warehouses_all) || 0),
    total_areas: totalAreas,
    total_areas_all: totalAreasAll,
    unique_items_count: uniqueItemsCount,
    checked_areas: checkedAreas
  };
}

async function getWarehouseDetail(warehouseId, actor = null) {
  const warehouse = await assertWarehouseAccess(actor, warehouseId);
  const areaScope = buildAreaScopeCondition(actor, warehouse, 'wa');
  const areaScopeAnd = areaScope.clause ? `AND ${areaScope.clause}` : '';

  const [allAreas] = await pool.query(
    `SELECT wa.id, wa.is_active
     FROM warehouse_areas wa
     WHERE wa.warehouse_id = ? ${areaScopeAnd}`,
    [warehouse.id, ...areaScope.params]
  );

  const activeAreaIds = allAreas.filter((a) => Boolean(a.is_active)).map((a) => Number(a.id));

  let skuCount = 0;
  let unitRows = [];
  if (activeAreaIds.length > 0) {
    const ph = activeAreaIds.map(() => '?').join(',');
    const [[skuRow]] = await pool.query(
      `SELECT COUNT(DISTINCT ib.item_id) AS sku_count
       FROM inventory_balances ib
       INNER JOIN items i ON i.id = ib.item_id
       WHERE ib.warehouse_area_id IN (${ph})
         AND ib.quantity > 0
         AND i.is_active = 1`,
      activeAreaIds
    );
    skuCount = Number((skuRow && skuRow.sku_count) || 0);

    const [uRows] = await pool.query(
      `SELECT
         u.id AS unit_id,
         u.code AS unit_code,
         u.name AS unit_name,
         u.allow_decimal,
         u.decimal_precision,
         SUM(ib.quantity) AS total_quantity
       FROM inventory_balances ib
       INNER JOIN items i ON i.id = ib.item_id
       INNER JOIN units u ON u.id = i.unit_id
       WHERE ib.warehouse_area_id IN (${ph})
         AND ib.quantity > 0
         AND i.is_active = 1
       GROUP BY u.id, u.code, u.name, u.allow_decimal, u.decimal_precision
       ORDER BY u.code ASC`,
      activeAreaIds
    );
    unitRows = uRows;
  }

  const unitSummary = summarizeStockByUnit(unitRows);

  return {
    id: Number(warehouse.id),
    code: warehouse.code,
    name: warehouse.name,
    location: warehouse.location || null,
    description: warehouse.description || null,
    is_active: Boolean(warehouse.is_active),
    area_count: activeAreaIds.length,
    total_area_count: allAreas.length,
    sku_count: skuCount,
    stock_by_unit: unitSummary.stock_by_unit,
    has_mixed_units: unitSummary.has_mixed_units,
    total_stock_display: unitSummary.total_stock_display,
    created_at: warehouse.created_at,
    updated_at: warehouse.updated_at
  };
}

async function listWarehouseItems(warehouseId, query = {}, actor = null) {
  const warehouse = await assertWarehouseAccess(actor, warehouseId);
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 10, maxLimit: 100 });
  const cleanSearch = query.search ? String(query.search).trim() : '';
  const cleanStatus = query.status ? String(query.status).trim().toLowerCase() : 'active';
  const filterAreaId = query.area_id ? parsePositiveInt(query.area_id, 'Area ID') : null;

  const areaScope = buildAreaScopeCondition(actor, warehouse, 'wa');
  const areaScopeAnd = areaScope.clause ? `AND ${areaScope.clause}` : '';

  const [accessibleAreas] = await pool.query(
    `SELECT wa.id, wa.code, wa.name, wa.is_active
     FROM warehouse_areas wa
     WHERE wa.warehouse_id = ? ${areaScopeAnd}
     ORDER BY wa.code ASC, wa.name ASC`,
    [warehouse.id, ...areaScope.params]
  );

  if (filterAreaId) {
    const matched = accessibleAreas.find((a) => Number(a.id) === filterAreaId);
    if (!matched) {
      throw serviceError(
        404,
        'AREA_NOT_FOUND',
        'Area/Rak filter tidak ditemukan di gudang yang dapat Anda akses.'
      );
    }
  }

  const whereClauses = ['wa.warehouse_id = ?', 'ib.quantity > 0'];
  const params = [warehouse.id];

  if (areaScope.clause) {
    whereClauses.push(areaScope.clause);
    params.push(...areaScope.params);
  }

  if (filterAreaId) {
    whereClauses.push('wa.id = ?');
    params.push(filterAreaId);
  }

  if (cleanStatus === 'active') {
    whereClauses.push('i.is_active = 1');
    whereClauses.push('wa.is_active = 1');
  } else if (cleanStatus === 'inactive') {
    whereClauses.push('(i.is_active = 0 OR wa.is_active = 0)');
  }

  if (cleanSearch) {
    const escaped = `%${escapeLikePattern(cleanSearch)}%`;
    whereClauses.push(
      "(i.item_code LIKE ? ESCAPE '\\\\' OR i.name LIKE ? ESCAPE '\\\\' OR COALESCE(i.barcode, '') LIKE ? ESCAPE '\\\\' OR wa.code LIKE ? ESCAPE '\\\\' OR wa.name LIKE ? ESCAPE '\\\\')"
    );
    params.push(escaped, escaped, escaped, escaped, escaped);
  }

  const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM inventory_balances ib
     INNER JOIN items i ON i.id = ib.item_id
     INNER JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     ${whereSql}`,
    params
  );
  const total = Number((countRow && countRow.total) || 0);

  // Per-item total across all accessible active balances within this warehouse (for transparent multi-area context)
  const itemTotalsParams = [warehouse.id, ...areaScope.params];
  const [itemTotalsRows] = await pool.query(
    `SELECT
       ib.item_id,
       SUM(ib.quantity) AS warehouse_total_qty,
       COUNT(*) AS area_locations_count
     FROM inventory_balances ib
     INNER JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     WHERE wa.warehouse_id = ?
       AND ib.quantity > 0
       AND wa.is_active = 1
       ${areaScopeAnd}
     GROUP BY ib.item_id`,
    itemTotalsParams
  );

  const itemTotalsMap = new Map();
  for (const row of itemTotalsRows) {
    itemTotalsMap.set(Number(row.item_id), {
      warehouse_total_qty: Number(row.warehouse_total_qty || 0),
      area_locations_count: Number(row.area_locations_count || 0)
    });
  }

  const [rows] = await pool.query(
    `SELECT
       ib.id AS balance_id,
       ib.item_id,
       ib.warehouse_area_id,
       ib.quantity,
       ib.last_adjusted_at,
       i.item_code,
       i.barcode,
       i.name AS item_name,
       i.min_stock,
       i.is_active AS item_is_active,
       c.id AS category_id,
       c.name AS category_name,
       u.id AS unit_id,
       u.code AS unit_code,
       u.name AS unit_name,
       u.allow_decimal,
       u.decimal_precision,
       wa.code AS area_code,
       wa.name AS area_name,
       wa.is_active AS area_is_active
     FROM inventory_balances ib
     INNER JOIN items i ON i.id = ib.item_id
     INNER JOIN categories c ON c.id = i.category_id
     INNER JOIN units u ON u.id = i.unit_id
     INNER JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     ${whereSql}
     ORDER BY i.item_code ASC, wa.code ASC, ib.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const items = rows.map((row) => {
    const totals = itemTotalsMap.get(Number(row.item_id)) || {
      warehouse_total_qty: Number(row.quantity || 0),
      area_locations_count: 1
    };
    return {
      balance_id: Number(row.balance_id),
      item_id: Number(row.item_id),
      item_code: row.item_code,
      barcode: row.barcode || null,
      item_name: row.item_name,
      category_id: Number(row.category_id),
      category_name: row.category_name,
      unit_id: Number(row.unit_id),
      unit_code: row.unit_code,
      unit_name: row.unit_name,
      allow_decimal: Boolean(row.allow_decimal),
      decimal_precision: Number(row.decimal_precision || 0),
      warehouse_area_id: Number(row.warehouse_area_id),
      area_code: row.area_code,
      area_name: row.area_name,
      area_is_active: Boolean(row.area_is_active),
      item_is_active: Boolean(row.item_is_active),
      quantity: Number(row.quantity || 0),
      min_stock: Number(row.min_stock || 0),
      warehouse_total_qty: totals.warehouse_total_qty,
      warehouse_area_locations_count: totals.area_locations_count,
      last_adjusted_at: row.last_adjusted_at || null
    };
  });

  return {
    warehouse: {
      id: Number(warehouse.id),
      code: warehouse.code,
      name: warehouse.name,
      is_active: Boolean(warehouse.is_active)
    },
    areas_filter: accessibleAreas.map((a) => ({
      id: Number(a.id),
      code: a.code,
      name: a.name,
      is_active: Boolean(a.is_active)
    })),
    items,
    pagination: {
      page,
      limit,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

async function getAreaDetailAndItems(areaId, query = {}, actor = null) {
  const { area, warehouse } = await assertAreaAccess(actor, areaId);
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 10, maxLimit: 100 });
  const cleanSearch = query.search ? String(query.search).trim() : '';
  const cleanStatus = query.status ? String(query.status).trim().toLowerCase() : 'active';

  const whereClauses = ['ib.warehouse_area_id = ?', 'ib.quantity > 0'];
  const params = [area.id];

  if (cleanStatus === 'active') {
    whereClauses.push('i.is_active = 1');
  } else if (cleanStatus === 'inactive') {
    whereClauses.push('i.is_active = 0');
  }

  if (cleanSearch) {
    const escaped = `%${escapeLikePattern(cleanSearch)}%`;
    whereClauses.push(
      "(i.item_code LIKE ? ESCAPE '\\\\' OR i.name LIKE ? ESCAPE '\\\\' OR COALESCE(i.barcode, '') LIKE ? ESCAPE '\\\\' OR c.name LIKE ? ESCAPE '\\\\')"
    );
    params.push(escaped, escaped, escaped, escaped);
  }

  const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM inventory_balances ib
     INNER JOIN items i ON i.id = ib.item_id
     INNER JOIN categories c ON c.id = i.category_id
     ${whereSql}`,
    params
  );
  const total = Number((countRow && countRow.total) || 0);

  // Stock summary across active items in this area (honoring no-mixed-unit sum rule)
  const [unitRows] = await pool.query(
    `SELECT
       u.id AS unit_id,
       u.code AS unit_code,
       u.name AS unit_name,
       u.allow_decimal,
       u.decimal_precision,
       SUM(ib.quantity) AS total_quantity
     FROM inventory_balances ib
     INNER JOIN items i ON i.id = ib.item_id
     INNER JOIN units u ON u.id = i.unit_id
     WHERE ib.warehouse_area_id = ?
       AND ib.quantity > 0
       AND i.is_active = 1
     GROUP BY u.id, u.code, u.name, u.allow_decimal, u.decimal_precision
     ORDER BY u.code ASC`,
    [area.id]
  );
  const [[skuSummaryRow]] = await pool.query(
    `SELECT COUNT(DISTINCT ib.item_id) AS sku_count
     FROM inventory_balances ib
     INNER JOIN items i ON i.id = ib.item_id
     WHERE ib.warehouse_area_id = ?
       AND ib.quantity > 0
       AND i.is_active = 1`,
    [area.id]
  );
  const unitSummary = summarizeStockByUnit(unitRows);

  const [rows] = await pool.query(
    `SELECT
       ib.id AS balance_id,
       ib.item_id,
       ib.quantity,
       ib.last_adjusted_at,
       i.item_code,
       i.barcode,
       i.name AS item_name,
       i.min_stock,
       i.is_active AS item_is_active,
       c.id AS category_id,
       c.name AS category_name,
       u.id AS unit_id,
       u.code AS unit_code,
       u.name AS unit_name,
       u.allow_decimal,
       u.decimal_precision
     FROM inventory_balances ib
     INNER JOIN items i ON i.id = ib.item_id
     INNER JOIN categories c ON c.id = i.category_id
     INNER JOIN units u ON u.id = i.unit_id
     ${whereSql}
     ORDER BY i.item_code ASC, ib.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const items = rows.map((row) => ({
    balance_id: Number(row.balance_id),
    item_id: Number(row.item_id),
    item_code: row.item_code,
    barcode: row.barcode || null,
    item_name: row.item_name,
    category_id: Number(row.category_id),
    category_name: row.category_name,
    unit_id: Number(row.unit_id),
    unit_code: row.unit_code,
    unit_name: row.unit_name,
    allow_decimal: Boolean(row.allow_decimal),
    decimal_precision: Number(row.decimal_precision || 0),
    quantity: Number(row.quantity || 0),
    min_stock: Number(row.min_stock || 0),
    item_is_active: Boolean(row.item_is_active),
    last_adjusted_at: row.last_adjusted_at || null
  }));

  return {
    area: {
      id: Number(area.id),
      warehouse_id: Number(area.warehouse_id),
      warehouse_code: warehouse.code,
      warehouse_name: warehouse.name,
      code: area.code,
      name: area.name,
      description: area.description || null,
      is_active: Boolean(area.is_active),
      display_location: `${warehouse.name} / ${area.name}`
    },
    stock_summary: {
      sku_count: Number((skuSummaryRow && skuSummaryRow.sku_count) || 0),
      stock_by_unit: unitSummary.stock_by_unit,
      has_mixed_units: unitSummary.has_mixed_units,
      total_stock_display: unitSummary.total_stock_display,
      total_quantity: unitSummary.total_quantity
    },
    items,
    pagination: {
      page,
      limit,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

module.exports = {
  normalizeScopeValue,
  isScopedOperator,
  buildWarehouseScopeCondition,
  isDirectWarehouseScopeMatch,
  isAreaMatchedByScope,
  buildAreaScopeCondition,
  assertWarehouseAccess,
  assertAreaAccess,
  formatStockNumber,
  summarizeStockByUnit,
  getWarehouseSummary,
  getWarehouseDetail,
  listWarehouseItems,
  getAreaDetailAndItems
};
