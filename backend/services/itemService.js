/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DATA MASTER SERVICE (PHASE 02.2)
 * Manages items catalog, categories, units, soft delete (archive), restore,
 * multi-area opening balances, and audit logging.
 * =============================================================================
 */

const { pool } = require('../config/database');
const { logAudit } = require('./auditService');
const inventoryService = require('./inventoryService');
const { emitItemEvent } = require('../realtime/eventBus');
const {
  createServiceError,
  escapeLikePattern,
  parsePositiveInt,
  parsePagination,
  parseAndValidateQuantity,
  toMilliUnits,
  fromMilliUnits
} = require('../utils/serviceHelpers');

async function listCategories({ status = 'active' } = {}) {
  const cleanStatus = String(status || 'active').trim().toLowerCase();
  const where =
    cleanStatus === 'active'
      ? 'WHERE is_active = 1'
      : cleanStatus === 'inactive'
      ? 'WHERE is_active = 0'
      : '';

  const [rows] = await pool.query(
    `SELECT id, code, name, description, is_active, created_at, updated_at
     FROM categories
     ${where}
     ORDER BY name ASC`
  );
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description || null,
    is_active: Boolean(Number(row.is_active))
  }));
}

async function listUnits({ status = 'active' } = {}) {
  const cleanStatus = String(status || 'active').trim().toLowerCase();
  const where =
    cleanStatus === 'active'
      ? 'WHERE is_active = 1'
      : cleanStatus === 'inactive'
      ? 'WHERE is_active = 0'
      : '';

  const [rows] = await pool.query(
    `SELECT id, code, name, allow_decimal, decimal_precision, description, is_active
     FROM units
     ${where}
     ORDER BY id ASC`
  );
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    allow_decimal: Boolean(Number(row.allow_decimal)),
    decimal_precision: Number(row.decimal_precision),
    description: row.description || null,
    is_active: Boolean(Number(row.is_active))
  }));
}

function normalizeBarcode(rawBarcode, { required = false } = {}) {
  if (rawBarcode === undefined || rawBarcode === null) {
    if (required) {
      throw createServiceError('Barcode wajib diisi.', 400, 'INVALID_BARCODE');
    }
    return null;
  }
  if (typeof rawBarcode !== 'string') {
    throw createServiceError('Barcode harus berupa string yang valid.', 400, 'INVALID_BARCODE');
  }
  const trimmed = rawBarcode.trim();
  if (!trimmed) {
    if (required) {
      throw createServiceError('Barcode tidak boleh kosong.', 400, 'INVALID_BARCODE');
    }
    return null;
  }
  if (trimmed.length > 100) {
    throw createServiceError('Barcode maksimal 100 karakter.', 400, 'INVALID_BARCODE');
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    throw createServiceError('Format barcode mengandung karakter yang tidak valid.', 400, 'INVALID_BARCODE');
  }
  return trimmed;
}

async function assertUniqueBarcode(barcode, excludeItemId = null, executor = pool) {
  if (!barcode) return;
  const params = excludeItemId ? [barcode, excludeItemId] : [barcode];
  const [dupBarcodeRows] = await executor.query(
    `SELECT id, item_code, name, is_active
     FROM items
     WHERE barcode = ?${excludeItemId ? ' AND id <> ?' : ''}
     LIMIT 1`,
    params
  );
  if (dupBarcodeRows.length > 0) {
    const conflict = dupBarcodeRows[0];
    const archivedNote = Number(conflict.is_active) ? '' : ' [Diarsipkan]';
    throw createServiceError(
      `Barcode "${barcode}" sudah digunakan oleh barang "${conflict.name}" (${conflict.item_code})${archivedNote}.`,
      409,
      'DUPLICATE_BARCODE',
      null,
      {
        conflicting_item: {
          id: conflict.id,
          item_code: conflict.item_code,
          name: conflict.name,
          is_active: Boolean(Number(conflict.is_active))
        }
      }
    );
  }
}

function mapDuplicateConstraintError(err, codeValue, barcodeValue) {
  if (!err || err.code !== 'ER_DUP_ENTRY') return null;
  const msg = String(err.message || '');
  if (msg.includes('uq_items_barcode')) {
    return createServiceError(
      `Barcode "${barcodeValue || ''}" sudah digunakan oleh barang lain.`,
      409,
      'DUPLICATE_BARCODE'
    );
  }
  if (msg.includes('uq_items_code')) {
    return createServiceError(
      `Kode barang "${codeValue || ''}" sudah digunakan barang lain.`,
      409,
      'DUPLICATE_ITEM_CODE'
    );
  }
  return null;
}

function formatItemRow(row) {
  return {
    id: row.id,
    item_code: row.item_code,
    barcode: row.barcode || null,
    name: row.name,
    category_id: row.category_id,
    category_code: row.category_code,
    category_name: row.category_name,
    unit_id: row.unit_id,
    unit_code: row.unit_code,
    unit_name: row.unit_name,
    allow_decimal: Boolean(Number(row.allow_decimal)),
    decimal_precision: Number(row.decimal_precision),
    min_stock: Number(row.min_stock || 0),
    total_stock: Number(row.total_stock || 0),
    locations_count: Number(row.locations_count || 0),
    locations_summary: row.locations_summary || null,
    description: row.description || null,
    is_active: Boolean(Number(row.is_active)),
    archived_at: row.archived_at || null,
    restored_at: row.restored_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

async function listItems(query = {}, activeUser = null) {
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 12, maxLimit: 100 });
  const cleanSearch = typeof query.search === 'string' ? query.search.trim() : '';
  const cleanCategoryId = query.category_id ? parsePositiveInt(query.category_id, 'Kategori ID') : null;
  const cleanWarehouseId = query.warehouse_id ? parsePositiveInt(query.warehouse_id, 'Gudang ID') : null;
  const rawStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : 'active';
  const userRole = String((activeUser && activeUser.role) || '').toLowerCase();

  // BR-04: Archived/inactive items filter is visible only to Admin
  if (rawStatus !== 'active' && rawStatus !== 'aktif' && userRole !== 'admin') {
    throw createServiceError(
      'Hanya Admin yang berwenang melihat data barang yang diarsipkan/nonaktif.',
      403,
      'FORBIDDEN'
    );
  }

  const conditions = [];
  const params = [];

  if (rawStatus === 'inactive' || rawStatus === 'nonaktif' || rawStatus === 'archived') {
    conditions.push('i.is_active = 0');
  } else if (rawStatus === 'all' || rawStatus === 'semua') {
    // Admin inspecting both active & archived
  } else {
    conditions.push('i.is_active = 1');
  }

  if (cleanSearch) {
    const pat = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push('(i.item_code LIKE ? OR i.barcode LIKE ? OR i.name LIKE ? OR c.name LIKE ?)');
    params.push(pat, pat, pat, pat);
  }

  if (cleanCategoryId) {
    conditions.push('i.category_id = ?');
    params.push(cleanCategoryId);
  }

  if (cleanWarehouseId) {
    conditions.push(
      `EXISTS (
        SELECT 1 FROM inventory_balances ibf
        JOIN warehouse_areas waf ON waf.id = ibf.warehouse_area_id
        WHERE ibf.item_id = i.id AND waf.warehouse_id = ? AND waf.is_active = 1
      )`
    );
    params.push(cleanWarehouseId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM items i
     JOIN categories c ON c.id = i.category_id
     ${whereClause}`,
    params
  );

  const totalItems = Number(countRow ? countRow.total : 0);

  const [rows] = await pool.query(
    `SELECT i.id, i.item_code, i.barcode, i.name, i.category_id, i.unit_id,
            i.min_stock, i.description, i.is_active, i.archived_at, i.restored_at,
            i.created_at, i.updated_at,
            c.code AS category_code, c.name AS category_name,
            u.code AS unit_code, u.name AS unit_name, u.allow_decimal, u.decimal_precision,
            COALESCE(SUM(CASE WHEN wa.is_active = 1 AND w.is_active = 1 THEN ib.quantity ELSE 0 END), 0) AS total_stock,
            COUNT(DISTINCT CASE WHEN wa.is_active = 1 AND w.is_active = 1 AND ib.quantity > 0 THEN ib.warehouse_area_id END) AS locations_count,
            GROUP_CONCAT(
              DISTINCT CASE
                WHEN wa.is_active = 1 AND w.is_active = 1 AND ib.quantity > 0
                THEN CONCAT(w.name, ' / ', wa.name)
              END
              ORDER BY w.name ASC, wa.name ASC
              SEPARATOR '; '
            ) AS locations_summary
     FROM items i
     JOIN categories c ON c.id = i.category_id
     JOIN units u ON u.id = i.unit_id
     LEFT JOIN inventory_balances ib ON ib.item_id = i.id
     LEFT JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     LEFT JOIN warehouses w ON w.id = wa.warehouse_id
     ${whereClause}
     GROUP BY i.id
     ORDER BY i.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const [[summaryRow]] = await pool.query(
    `SELECT
       COUNT(*) AS allCount,
       SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS activeCount,
       SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactiveCount
     FROM items`
  );

  return {
    items: rows.map(formatItemRow),
    summary: {
      activeCount: Number((summaryRow && summaryRow.activeCount) || 0),
      inactiveCount: userRole === 'admin' ? Number((summaryRow && summaryRow.inactiveCount) || 0) : 0
    },
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / limit))
    }
  };
}

async function getItemById(itemId, activeUser = null) {
  const numericId = parsePositiveInt(itemId, 'Item ID');

  const [rows] = await pool.query(
    `SELECT i.id, i.item_code, i.barcode, i.name, i.category_id, i.unit_id,
            i.min_stock, i.description, i.is_active, i.archived_at, i.restored_at,
            i.created_at, i.updated_at,
            c.code AS category_code, c.name AS category_name,
            u.code AS unit_code, u.name AS unit_name, u.allow_decimal, u.decimal_precision,
            COALESCE(SUM(CASE WHEN wa.is_active = 1 AND w.is_active = 1 THEN ib.quantity ELSE 0 END), 0) AS total_stock,
            COUNT(DISTINCT CASE WHEN wa.is_active = 1 AND w.is_active = 1 AND ib.quantity > 0 THEN ib.warehouse_area_id END) AS locations_count,
            GROUP_CONCAT(
              DISTINCT CASE
                WHEN wa.is_active = 1 AND w.is_active = 1 AND ib.quantity > 0
                THEN CONCAT(w.name, ' / ', wa.name)
              END
              ORDER BY w.name ASC, wa.name ASC
              SEPARATOR '; '
            ) AS locations_summary
     FROM items i
     JOIN categories c ON c.id = i.category_id
     JOIN units u ON u.id = i.unit_id
     LEFT JOIN inventory_balances ib ON ib.item_id = i.id
     LEFT JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     LEFT JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE i.id = ?
     GROUP BY i.id
     LIMIT 1`,
    [numericId]
  );

  if (rows.length === 0) {
    throw createServiceError('Barang tidak ditemukan.', 404, 'ITEM_NOT_FOUND');
  }

  const item = formatItemRow(rows[0]);
  const userRole = String((activeUser && activeUser.role) || '').toLowerCase();
  if (!item.is_active && userRole !== 'admin') {
    throw createServiceError('Barang tidak ditemukan atau sudah diarsipkan.', 404, 'ITEM_NOT_FOUND');
  }

  const locationData = await inventoryService.getItemStockByLocations(numericId);
  return {
    ...item,
    locations: locationData.locations
  };
}

/**
 * Parameterized exact barcode lookup preserving leading zeros and distinguishing:
 * active item found vs archived/inactive item vs not registered.
 */
async function findItemByBarcode(rawBarcode, activeUser = null) {
  const cleanBarcode = normalizeBarcode(rawBarcode, { required: true });

  const [rows] = await pool.query(
    `SELECT i.id, i.item_code, i.barcode, i.name, i.category_id, i.unit_id,
            i.min_stock, i.description, i.is_active, i.archived_at, i.restored_at,
            i.created_at, i.updated_at,
            c.code AS category_code, c.name AS category_name,
            u.code AS unit_code, u.name AS unit_name, u.allow_decimal, u.decimal_precision,
            COALESCE(SUM(CASE WHEN wa.is_active = 1 AND w.is_active = 1 THEN ib.quantity ELSE 0 END), 0) AS total_stock,
            COUNT(DISTINCT CASE WHEN wa.is_active = 1 AND w.is_active = 1 AND ib.quantity > 0 THEN ib.warehouse_area_id END) AS locations_count,
            GROUP_CONCAT(
              DISTINCT CASE
                WHEN wa.is_active = 1 AND w.is_active = 1 AND ib.quantity > 0
                THEN CONCAT(w.name, ' / ', wa.name)
              END
              ORDER BY w.name ASC, wa.name ASC
              SEPARATOR '; '
            ) AS locations_summary
     FROM items i
     JOIN categories c ON c.id = i.category_id
     JOIN units u ON u.id = i.unit_id
     LEFT JOIN inventory_balances ib ON ib.item_id = i.id
     LEFT JOIN warehouse_areas wa ON wa.id = ib.warehouse_area_id
     LEFT JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE i.barcode = ?
     GROUP BY i.id
     LIMIT 1`,
    [cleanBarcode]
  );

  if (rows.length === 0) {
    return {
      found: false,
      status: 'not_found',
      item: null
    };
  }

  const item = formatItemRow(rows[0]);
  const userRole = String((activeUser && activeUser.role) || '').toLowerCase();

  if (!item.is_active) {
    const safeInactiveSummary =
      userRole === 'admin'
        ? item
        : {
            id: item.id,
            item_code: item.item_code,
            barcode: item.barcode,
            name: item.name,
            category_name: item.category_name,
            unit_name: item.unit_name,
            is_active: false
          };

    return {
      found: true,
      status: 'inactive',
      item: safeInactiveSummary
    };
  }

  const locationData = await inventoryService.getItemStockByLocations(item.id);
  return {
    found: true,
    status: 'found',
    item: {
      ...item,
      locations: locationData.locations
    }
  };
}

async function resolveCategoryAndUnit(categoryId, unitId, executor = pool) {
  const numericCatId = parsePositiveInt(categoryId, 'Kategori');
  const numericUnitId = parsePositiveInt(unitId, 'Satuan');

  const [[cat]] = await executor.query(
    'SELECT id, code, name, is_active FROM categories WHERE id = ? LIMIT 1',
    [numericCatId]
  );
  if (!cat || !Number(cat.is_active)) {
    throw createServiceError('Kategori barang tidak valid atau sedang nonaktif.', 400, 'INVALID_CATEGORY');
  }

  const [[unit]] = await executor.query(
    'SELECT id, code, name, allow_decimal, decimal_precision, is_active FROM units WHERE id = ? LIMIT 1',
    [numericUnitId]
  );
  if (!unit || !Number(unit.is_active)) {
    throw createServiceError('Satuan barang tidak valid atau sedang nonaktif.', 400, 'INVALID_UNIT');
  }

  return { cat, unit };
}

async function createItem(payload, actorId, req = null) {
  const cleanCode = String(payload.item_code || '').trim().toUpperCase();
  const cleanName = String(payload.name || '').trim();
  const cleanBarcode = normalizeBarcode(payload.barcode, { required: false });
  const cleanDescription =
    payload.description !== undefined && payload.description !== null && String(payload.description).trim() !== ''
      ? String(payload.description).trim()
      : null;

  const { unit } = await resolveCategoryAndUnit(payload.category_id, payload.unit_id);

  const minStock =
    payload.min_stock !== undefined && payload.min_stock !== null && payload.min_stock !== ''
      ? parseAndValidateQuantity(payload.min_stock, {
          allowDecimal: Boolean(Number(unit.allow_decimal)),
          decimalPrecision: Number(unit.decimal_precision),
          allowNegative: false,
          fieldLabel: 'Stok minimum'
        })
      : 0;

  // Prepare optional multi-area opening balances (single source of truth in inventory_balances)
  const openingBalances = [];
  if (Array.isArray(payload.opening_balances)) {
    const seenAreas = new Set();
    for (const entry of payload.opening_balances) {
      const areaId = parsePositiveInt(entry.warehouse_area_id, 'Area / Gudang');
      if (seenAreas.has(areaId)) {
        throw createServiceError(
          'Duplikat area pada daftar stok awal tidak diperbolehkan.',
          400,
          'DUPLICATE_OPENING_AREA'
        );
      }
      seenAreas.add(areaId);
      const qty = parseAndValidateQuantity(entry.quantity, {
        allowDecimal: Boolean(Number(unit.allow_decimal)),
        decimalPrecision: Number(unit.decimal_precision),
        allowNegative: false,
        fieldLabel: 'Stok awal'
      });
      openingBalances.push({ warehouseAreaId: areaId, quantity: qty });
    }
  } else if (
    payload.initial_stock !== undefined &&
    payload.initial_stock !== null &&
    payload.initial_stock !== '' &&
    Number(payload.initial_stock) > 0
  ) {
    if (!payload.warehouse_area_id) {
      throw createServiceError(
        'Area / Gudang wajib dipilih apabila ingin mencatat stok awal lebih dari 0.',
        400,
        'AREA_REQUIRED'
      );
    }
    const areaId = parsePositiveInt(payload.warehouse_area_id, 'Area / Gudang');
    const qty = parseAndValidateQuantity(payload.initial_stock, {
      allowDecimal: Boolean(Number(unit.allow_decimal)),
      decimalPrecision: Number(unit.decimal_precision),
      allowNegative: false,
      fieldLabel: 'Stok awal'
    });
    openingBalances.push({ warehouseAreaId: areaId, quantity: qty });
  }

  const [dupRows] = await pool.query(
    'SELECT id FROM items WHERE LOWER(item_code) = ? LIMIT 1',
    [cleanCode.toLowerCase()]
  );
  if (dupRows.length > 0) {
    throw createServiceError(`Kode barang "${cleanCode}" sudah terdaftar.`, 409, 'DUPLICATE_ITEM_CODE');
  }

  await assertUniqueBarcode(cleanBarcode);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const defaultAreaId =
      payload.default_area_id
        ? parsePositiveInt(payload.default_area_id, 'Area Default')
        : openingBalances.length > 0
        ? openingBalances[0].warehouseAreaId
        : null;

    let defaultWarehouseId = payload.default_warehouse_id
      ? parsePositiveInt(payload.default_warehouse_id, 'Gudang Default')
      : null;

    if (defaultAreaId && !defaultWarehouseId) {
      const [[areaRow]] = await conn.query(
        'SELECT warehouse_id FROM warehouse_areas WHERE id = ? LIMIT 1',
        [defaultAreaId]
      );
      if (areaRow) defaultWarehouseId = areaRow.warehouse_id;
    }

    // Legacy system_stock remains 0.0000; live stock lives solely in inventory_balances
    const [ins] = await conn.query(
      `INSERT INTO items
        (item_code, barcode, name, category_id, unit_id, default_warehouse_id, default_area_id,
         system_stock, min_stock, description, is_active, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0.0000, ?, ?, 1, ?, ?)`,
      [
        cleanCode,
        cleanBarcode,
        cleanName,
        payload.category_id,
        payload.unit_id,
        defaultWarehouseId,
        defaultAreaId,
        minStock,
        cleanDescription,
        actorId || null,
        actorId || null
      ]
    );

    const newItemId = ins.insertId;

    for (const ob of openingBalances) {
      await inventoryService.adjustBalanceTransactional({
        itemId: newItemId,
        warehouseAreaId: ob.warehouseAreaId,
        targetQty: ob.quantity,
        movementType: 'opening_balance',
        referenceType: 'items',
        referenceId: newItemId,
        notes: 'Stok awal saat pembuatan master barang',
        actorId,
        req,
        connection: conn
      });
    }

    await logAudit({
      actorId: actorId || null,
      entityType: 'items',
      entityId: newItemId,
      action: 'ITEM_CREATED',
      details: {
        item_code: cleanCode,
        barcode: cleanBarcode,
        name: cleanName,
        opening_locations_count: openingBalances.length
      },
      req,
      connection: conn
    });

    await conn.commit();
    const createdItem = await getItemById(newItemId, { role: 'admin' });
    try {
      emitItemEvent('item:created', { itemId: newItemId });
    } catch (_rtErr) {}
    return createdItem;
  } catch (err) {
    await conn.rollback();
    throw mapDuplicateConstraintError(err, cleanCode, cleanBarcode) || err;
  } finally {
    conn.release();
  }
}

async function updateItem(itemId, payload, actorId, req = null) {
  const numericId = parsePositiveInt(itemId, 'Item ID');
  const existing = await getItemById(numericId, { role: 'admin' });

  const nextCode =
    payload.item_code !== undefined ? String(payload.item_code).trim().toUpperCase() : existing.item_code;
  const nextName =
    payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const nextBarcode =
    payload.barcode !== undefined
      ? normalizeBarcode(payload.barcode, { required: false })
      : existing.barcode;
  const nextDescription =
    payload.description !== undefined
      ? (payload.description && String(payload.description).trim() !== '' ? String(payload.description).trim() : null)
      : existing.description;

  const nextCatId = payload.category_id !== undefined ? payload.category_id : existing.category_id;
  const nextUnitId = payload.unit_id !== undefined ? payload.unit_id : existing.unit_id;
  const { unit } = await resolveCategoryAndUnit(nextCatId, nextUnitId);

  // If unit changes to integer-only, ensure existing balances contain no fractional decimals
  if (!Number(unit.allow_decimal) && Number(nextUnitId) !== Number(existing.unit_id)) {
    const [balRows] = await pool.query(
      'SELECT quantity FROM inventory_balances WHERE item_id = ? AND quantity > 0',
      [numericId]
    );
    const hasFractional = balRows.some((r) => !Number.isInteger(Number(r.quantity)));
    if (hasFractional) {
      throw createServiceError(
        `Tidak dapat mengubah satuan ke ${unit.name} karena masih ada stok pecahan di gudang.`,
        409,
        'FRACTIONAL_STOCK_CONFLICT'
      );
    }
  }

  const nextMinStock =
    payload.min_stock !== undefined
      ? parseAndValidateQuantity(payload.min_stock, {
          allowDecimal: Boolean(Number(unit.allow_decimal)),
          decimalPrecision: Number(unit.decimal_precision),
          allowNegative: false,
          fieldLabel: 'Stok minimum'
        })
      : existing.min_stock;

  const [dupRows] = await pool.query(
    'SELECT id FROM items WHERE LOWER(item_code) = ? AND id <> ? LIMIT 1',
    [nextCode.toLowerCase(), numericId]
  );
  if (dupRows.length > 0) {
    throw createServiceError(`Kode barang "${nextCode}" sudah digunakan barang lain.`, 409, 'DUPLICATE_ITEM_CODE');
  }

  await assertUniqueBarcode(nextBarcode, numericId);

  try {
    await pool.query(
      `UPDATE items
       SET item_code = ?, barcode = ?, name = ?, category_id = ?, unit_id = ?,
           min_stock = ?, description = ?, updated_by = ?
       WHERE id = ?`,
      [
        nextCode,
        nextBarcode,
        nextName,
        nextCatId,
        nextUnitId,
        nextMinStock,
        nextDescription,
        actorId || null,
        numericId
      ]
    );
  } catch (err) {
    throw mapDuplicateConstraintError(err, nextCode, nextBarcode) || err;
  }

  const updated = await getItemById(numericId, { role: 'admin' });

  await logAudit({
    actorId: actorId || null,
    entityType: 'items',
    entityId: numericId,
    action: 'ITEM_UPDATED',
    details: {
      before: {
        item_code: existing.item_code,
        barcode: existing.barcode,
        name: existing.name,
        category_id: existing.category_id,
        unit_id: existing.unit_id
      },
      after: {
        item_code: updated.item_code,
        barcode: updated.barcode,
        name: updated.name,
        category_id: updated.category_id,
        unit_id: updated.unit_id
      }
    },
    req
  });

  try {
    emitItemEvent('item:updated', { itemId: updated.id });
  } catch (_rtErr) {}
  return updated;
}

/**
 * BR-04: Soft delete item (never hard-delete), blocking silent archival if active stock exists.
 */
async function archiveItem(itemId, actorId, req = null) {
  const numericId = parsePositiveInt(itemId, 'Item ID');
  const existing = await getItemById(numericId, { role: 'admin' });

  if (!existing.is_active) {
    throw createServiceError('Barang ini sudah berstatus arsip (nonaktif).', 400, 'ALREADY_ARCHIVED');
  }

  // Check ALL location balances strictly
  const locationInfo = await inventoryService.getItemStockByLocations(numericId, {
    includeInactiveAreas: true
  });
  const totalMilli = locationInfo.locations.reduce(
    (sum, loc) => sum + toMilliUnits(loc.quantity),
    0
  );

  if (totalMilli > 0) {
    const activeTotal = fromMilliUnits(totalMilli);
    throw createServiceError(
      `Barang "${existing.name}" (${existing.item_code}) masih memiliki stok aktif sebesar ${activeTotal} ${existing.unit_name}. Lakukan penyesuaian/pengosongan stok terlebih dahulu sebelum mengarsipkan.`,
      409,
      'ITEM_HAS_ACTIVE_STOCK',
      null,
      {
        item_id: numericId,
        total_stock: activeTotal,
        unit_name: existing.unit_name,
        locations: locationInfo.locations.filter((l) => l.quantity > 0)
      }
    );
  }

  const [[openOpnameRow]] = await pool.query(
    `SELECT COUNT(*) AS cnt
     FROM stock_opname_items oi
     JOIN stock_opname_sessions s ON s.id = oi.session_id
     WHERE oi.item_id = ?
       AND s.status IN ('draft', 'in_progress', 'submitted', 'pending_approval', 'berjalan')`,
    [numericId]
  );
  if (openOpnameRow && Number(openOpnameRow.cnt) > 0) {
    throw createServiceError(
      `Barang "${existing.name}" masih tercatat pada sesi stock opname yang belum selesai/disetujui.`,
      409,
      'ITEM_IN_ACTIVE_OPNAME'
    );
  }

  await pool.query(
    `UPDATE items
     SET is_active = 0, archived_at = NOW(), archived_by = ?, updated_by = ?
     WHERE id = ?`,
    [actorId || null, actorId || null, numericId]
  );

  const archived = await getItemById(numericId, { role: 'admin' });

  await logAudit({
    actorId: actorId || null,
    entityType: 'items',
    entityId: numericId,
    action: 'ITEM_ARCHIVED',
    details: { item_code: archived.item_code, name: archived.name },
    req
  });

  try {
    emitItemEvent('item:archived', { itemId: archived.id });
  } catch (_rtErr) {}
  return archived;
}

/**
 * BR-04: Restores an archived (soft-deleted) item back to active catalog.
 */
async function restoreItem(itemId, actorId, req = null) {
  const numericId = parsePositiveInt(itemId, 'Item ID');
  const existing = await getItemById(numericId, { role: 'admin' });

  if (existing.is_active) {
    throw createServiceError('Barang ini sudah berstatus aktif.', 400, 'ALREADY_ACTIVE');
  }

  await pool.query(
    `UPDATE items
     SET is_active = 1, restored_at = NOW(), restored_by = ?, updated_by = ?
     WHERE id = ?`,
    [actorId || null, actorId || null, numericId]
  );

  const restored = await getItemById(numericId, { role: 'admin' });

  await logAudit({
    actorId: actorId || null,
    entityType: 'items',
    entityId: numericId,
    action: 'ITEM_RESTORED',
    details: { item_code: restored.item_code, name: restored.name },
    req
  });

  try {
    emitItemEvent('item:restored', { itemId: restored.id });
  } catch (_rtErr) {}
  return restored;
}

module.exports = {
  listCategories,
  listUnits,
  listItems,
  getItemById,
  findItemByBarcode,
  createItem,
  updateItem,
  archiveItem,
  restoreItem
};

