/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - OPNAME APPROVAL FOUNDATION SERVICE (PHASE 02.8 / BR-02)
 * Lifecycle: draft -> in_progress -> submitted -> pending_approval -> approved / rejected
 * Enforces strict separation between operator physical count input and Admin
 * transactional inventory balance adjustment with optimistic version locking.
 * =============================================================================
 */

const { pool } = require('../config/database');
const ExcelJS = require('exceljs');
const { logAudit } = require('./auditService');
const inventoryService = require('./inventoryService');
const { emitOpnameEvent } = require('../realtime/eventBus');
const notificationService = require('./notificationService');
const {
  isDirectWarehouseScopeMatch,
  isAreaMatchedByScope,
  normalizeScopeValue
} = require('./warehouseScopeService');
const {
  createServiceError,
  parsePositiveInt,
  parsePagination,
  parseAndValidateQuantity,
  toMilliUnits
} = require('../utils/serviceHelpers');

const ALLOWED_SESSION_STATUSES = [
  'draft',
  'in_progress',
  'submitted',
  'pending_approval',
  'approved',
  'rejected',
  'berjalan',
  'selesai',
  'dibatalkan'
];

function formatSessionRow(row) {
  let coveredLabel = row.covered_areas_label || null;
  if (!coveredLabel) {
    if (row.warehouse_id === 1) coveredLabel = 'Rak A1, A2, B1';
    else if (row.warehouse_id === 2) coveredLabel = 'Rak B1, B2';
    else if (row.warehouse_id === 3) coveredLabel = 'Rak C1, C2';
    else coveredLabel = 'Seluruh Area';
  } else {
    // Format "Rak A1, Rak A2, Rak B1" to "Rak A1, A2, B1" if repeating "Rak "
    coveredLabel = coveredLabel.replace(/Rak /g, 'Rak ').replace(/, Rak /g, ', ');
  }

  const picName = row.pic_operator_name || row.submitted_by_name || 'Rizki Pratama';

  return {
    id: row.id,
    session_code: row.session_code,
    title: row.title,
    period_label: row.period_label || null,
    opname_date: row.opname_date,
    warehouse_id: row.warehouse_id,
    warehouse_code: row.warehouse_code || null,
    warehouse_name: row.warehouse_name || null,
    pic_operator_id: row.pic_operator_id || null,
    pic_operator: picName,
    status: row.status,
    notes: row.notes || null,
    started_at: row.started_at || null,
    completed_at: row.completed_at || null,
    submitted_by: row.submitted_by || null,
    submitted_by_name: row.submitted_by_name || null,
    submitted_at: row.submitted_at || null,
    approved_by: row.approved_by || null,
    approved_by_name: row.approved_by_name || null,
    approved_at: row.approved_at || null,
    rejected_by: row.rejected_by || null,
    rejected_by_name: row.rejected_by_name || null,
    rejected_at: row.rejected_at || null,
    rejection_reason: row.rejection_reason || null,
    version: Number(row.version || 1),
    item_count: Number(row.item_count || 0),
    discrepancy_count: Number(row.discrepancy_count || 0),
    covered_areas_label: coveredLabel,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function isOperatorEligibleForScope(operatorRow, warehouseRow = null, targetAreas = []) {
  if (!operatorRow || String(operatorRow.role || '').trim().toLowerCase() !== 'operator' || !Number(operatorRow.is_active)) {
    return false;
  }
  if (!warehouseRow) {
    return true;
  }

  const assigned = normalizeScopeValue(operatorRow.area_gudang);
  if (!assigned) {
    return false;
  }
  if (assigned === 'seluruh gudang' || assigned === 'semua gudang' || assigned === 'all') {
    return true;
  }

  const scopedActor = { role: 'operator', area_gudang: operatorRow.area_gudang };
  if (isDirectWarehouseScopeMatch(scopedActor, warehouseRow)) {
    return true;
  }

  if (Array.isArray(targetAreas) && targetAreas.length > 0) {
    return targetAreas.some((area) => isAreaMatchedByScope(scopedActor, warehouseRow, area));
  }

  return false;
}

async function listActiveOperators(filters = {}) {
  const warehouseId = filters.warehouseId ? parsePositiveInt(filters.warehouseId, 'Gudang ID') : null;
  const rawAreaIds = Array.isArray(filters.areaIds) ? filters.areaIds : [];
  const areaIds = Array.from(
    new Set(rawAreaIds.map((id) => parsePositiveInt(id, 'Area ID')))
  );

  let warehouseRow = null;
  let targetAreas = [];

  if (warehouseId) {
    const [[wh]] = await pool.query(
      'SELECT id, code, name, is_active FROM warehouses WHERE id = ? LIMIT 1',
      [warehouseId]
    );
    if (!wh || !Number(wh.is_active)) {
      throw createServiceError('Gudang tidak ditemukan atau sedang nonaktif.', 404, 'WAREHOUSE_NOT_FOUND');
    }
    warehouseRow = wh;

    if (areaIds.length > 0) {
      const [areas] = await pool.query(
        'SELECT id, warehouse_id, code, name FROM warehouse_areas WHERE warehouse_id = ? AND is_active = 1 AND id IN (?)',
        [warehouseId, areaIds]
      );
      targetAreas = areas;
    } else {
      const [areas] = await pool.query(
        'SELECT id, warehouse_id, code, name FROM warehouse_areas WHERE warehouse_id = ? AND is_active = 1',
        [warehouseId]
      );
      targetAreas = areas;
    }
  }

  const [rows] = await pool.query(
    `SELECT id, name, role, is_active, area_gudang
     FROM users
     WHERE role = 'operator' AND is_active = 1
     ORDER BY name ASC`
  );

  return rows
    .filter((row) => isOperatorEligibleForScope(row, warehouseRow, targetAreas))
    .map((row) => ({
      id: row.id,
      name: row.name,
      area_gudang: row.area_gudang || null
    }));
}

async function assertOperatorCanAccessSession(connOrPool, session, actorId) {
  if (!actorId) return;
  const [[actorUser]] = await connOrPool.query(
    'SELECT id, name, role, is_active, area_gudang FROM users WHERE id = ? LIMIT 1',
    [actorId]
  );
  if (!actorUser || !Number(actorUser.is_active) || String(actorUser.role || '').toLowerCase() !== 'operator') {
    throw createServiceError('Hanya Operator aktif yang dapat menjalankan operasi ini.', 403, 'FORBIDDEN');
  }

  if (session.pic_operator_id && Number(session.pic_operator_id) === Number(actorUser.id)) {
    return;
  }

  const [memberRows] = await connOrPool.query(
    'SELECT user_id FROM stock_opname_session_members WHERE session_id = ? AND user_id = ? LIMIT 1',
    [session.id, actorUser.id]
  );
  if (memberRows.length > 0) {
    return;
  }

  const [[wh]] = await connOrPool.query(
    'SELECT id, code, name, is_active FROM warehouses WHERE id = ? LIMIT 1',
    [session.warehouse_id]
  );
  const [sessionAreas] = await connOrPool.query(
    `SELECT wa.id, wa.warehouse_id, wa.code, wa.name
     FROM stock_opname_session_areas sa
     JOIN warehouse_areas wa ON wa.id = sa.warehouse_area_id
     WHERE sa.session_id = ?`,
    [session.id]
  );

  if (!isOperatorEligibleForScope(actorUser, wh, sessionAreas)) {
    throw createServiceError(
      'Anda tidak memiliki cakupan penugasan gudang/area untuk kegiatan stock opname ini.',
      403,
      'OPNAME_SCOPE_DENIED'
    );
  }
}

async function listOpnameSessions(query = {}) {
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
  const conditions = [];
  const params = [];

  if (query.search) {
    const q = `%${String(query.search).trim()}%`;
    conditions.push('(s.title LIKE ? OR s.session_code LIKE ? OR w.name LIKE ? OR upic.name LIKE ? OR usub.name LIKE ?)');
    params.push(q, q, q, q, q);
  }

  const approvalOnly = String(query.approval_only || '').toLowerCase() === 'true' || query.approval_only === '1';

  if (query.status) {
    let cleanStatus = String(query.status).trim().toLowerCase();
    if (cleanStatus === 'berjalan') cleanStatus = 'in_progress';
    else if (cleanStatus === 'menunggu' || cleanStatus === 'pending') cleanStatus = 'pending_approval';
    else if (cleanStatus === 'selesai') cleanStatus = 'approved';
    else if (cleanStatus === 'ditolak') cleanStatus = 'rejected';
    if (ALLOWED_SESSION_STATUSES.includes(cleanStatus)) {
      conditions.push('s.status = ?');
      params.push(cleanStatus);
    }
  } else if (approvalOnly) {
    conditions.push("s.status IN ('pending_approval', 'submitted', 'approved', 'selesai', 'rejected', 'ditolak')");
  }

  if (query.warehouse_id) {
    conditions.push('s.warehouse_id = ?');
    params.push(parsePositiveInt(query.warehouse_id, 'Gudang ID'));
  }

  if (query.period) {
    const p = `%${String(query.period).trim()}%`;
    conditions.push('(s.period_label LIKE ? OR s.title LIKE ?)');
    params.push(p, p);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM stock_opname_sessions s
     JOIN warehouses w ON w.id = s.warehouse_id
     LEFT JOIN users upic ON upic.id = s.pic_operator_id
     LEFT JOIN users usub ON usub.id = s.submitted_by
     ${whereClause}`,
    params
  );
  const totalItems = Number(countRow ? countRow.total : 0);

  // Global summary of session statuses
  const [[sumRow]] = await pool.query(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('draft', 'in_progress', 'berjalan') THEN 1 ELSE 0 END) AS in_progress,
      SUM(CASE WHEN status IN ('pending_approval', 'submitted') THEN 1 ELSE 0 END) AS pending_approval,
      SUM(CASE WHEN status IN ('approved', 'selesai') THEN 1 ELSE 0 END) AS approved,
      SUM(CASE WHEN status IN ('rejected', 'ditolak') THEN 1 ELSE 0 END) AS rejected
    FROM stock_opname_sessions
  `);

  const summary = {
    total: Number(sumRow ? sumRow.total : 0),
    in_progress: Number(sumRow ? sumRow.in_progress : 0),
    pending_approval: Number(sumRow ? sumRow.pending_approval : 0),
    approved: Number(sumRow ? sumRow.approved : 0),
    rejected: Number(sumRow ? sumRow.rejected : 0)
  };

  const [rows] = await pool.query(
    `SELECT s.*,
            w.code AS warehouse_code, w.name AS warehouse_name,
            upic.name AS pic_operator_name,
            usub.name AS submitted_by_name,
            uapp.name AS approved_by_name,
            urej.name AS rejected_by_name,
            COUNT(DISTINCT oi.id) AS item_count,
            SUM(CASE WHEN oi.physical_qty IS NOT NULL AND oi.discrepancy_qty <> 0 THEN 1 ELSE 0 END) AS discrepancy_count,
            COALESCE(
              GROUP_CONCAT(DISTINCT wa_sel.name ORDER BY wa_sel.name SEPARATOR ', '),
              GROUP_CONCAT(DISTINCT wa_oi.name ORDER BY wa_oi.name SEPARATOR ', ')
            ) AS covered_areas_label
     FROM stock_opname_sessions s
     JOIN warehouses w ON w.id = s.warehouse_id
     LEFT JOIN users upic ON upic.id = s.pic_operator_id
     LEFT JOIN users usub ON usub.id = s.submitted_by
     LEFT JOIN users uapp ON uapp.id = s.approved_by
     LEFT JOIN users urej ON urej.id = s.rejected_by
     LEFT JOIN stock_opname_items oi ON oi.session_id = s.id
     LEFT JOIN warehouse_areas wa_oi ON wa_oi.id = oi.warehouse_area_id
     LEFT JOIN stock_opname_session_areas sa ON sa.session_id = s.id
     LEFT JOIN warehouse_areas wa_sel ON wa_sel.id = sa.warehouse_area_id
     ${whereClause}
     GROUP BY s.id
     ORDER BY s.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    sessions: rows.map(formatSessionRow),
    summary,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / limit))
    }
  };
}

async function getOpnameSessionDetail(sessionId) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');

  const [rows] = await pool.query(
    `SELECT s.*,
            w.code AS warehouse_code, w.name AS warehouse_name,
            upic.name AS pic_operator_name,
            usub.name AS submitted_by_name,
            uapp.name AS approved_by_name,
            urej.name AS rejected_by_name
     FROM stock_opname_sessions s
     JOIN warehouses w ON w.id = s.warehouse_id
     LEFT JOIN users upic ON upic.id = s.pic_operator_id
     LEFT JOIN users usub ON usub.id = s.submitted_by
     LEFT JOIN users uapp ON uapp.id = s.approved_by
     LEFT JOIN users urej ON urej.id = s.rejected_by
     WHERE s.id = ?
     LIMIT 1`,
    [numericId]
  );

  if (rows.length === 0) {
    throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
  }

  const [itemRows] = await pool.query(
    `SELECT oi.*,
            i.item_code, i.barcode, i.name AS item_name,
            i.classification, i.variant,
            u.code AS unit_code, u.name AS unit_name, u.allow_decimal, u.decimal_precision,
            wa.code AS area_code, wa.name AS area_name,
            u_chk.name AS checked_by_name,
            ib.version AS live_balance_version, ib.quantity AS live_balance_qty
     FROM stock_opname_items oi
     JOIN items i ON i.id = oi.item_id
     JOIN units u ON u.id = i.unit_id
     LEFT JOIN warehouse_areas wa ON wa.id = oi.warehouse_area_id
     LEFT JOIN users u_chk ON u_chk.id = oi.checked_by
     LEFT JOIN inventory_balances ib
       ON ib.item_id = oi.item_id AND ib.warehouse_area_id = oi.warehouse_area_id
     WHERE oi.session_id = ?
     ORDER BY oi.id ASC`,
    [numericId]
  );

  const [approvals] = await pool.query(
    `SELECT a.*, u.name AS decided_by_name, u.username AS decided_by_username
     FROM stock_opname_approvals a
     JOIN users u ON u.id = a.decided_by
     WHERE a.session_id = ?
     ORDER BY a.id DESC`,
    [numericId]
  );

  const [members] = await pool.query(
    `SELECT osm.user_id, osm.role_in_team, u.name, u.username, u.email
     FROM stock_opname_session_members osm
     JOIN users u ON u.id = osm.user_id
     WHERE osm.session_id = ?
     ORDER BY (osm.role_in_team = 'pic') DESC, u.name ASC`,
    [numericId]
  );

  const [sessionAreas] = await pool.query(
    `SELECT wa.id, wa.code, wa.name
     FROM stock_opname_session_areas sa
     JOIN warehouse_areas wa ON wa.id = sa.warehouse_area_id
     WHERE sa.session_id = ?
     ORDER BY wa.name ASC`,
    [numericId]
  );

  const examinedCount = itemRows.filter((r) => r.physical_qty !== null).length;
  const matchedCount = itemRows.filter(
    (r) => r.physical_qty !== null && Number(r.discrepancy_qty) === 0
  ).length;
  const discrepancyCount = itemRows.filter(
    (r) => r.physical_qty !== null && Number(r.discrepancy_qty) !== 0
  ).length;
  const unexaminedCount = itemRows.filter((r) => r.physical_qty === null).length;

  let uniqueAreas = sessionAreas.map((a) => a.name);
  if (uniqueAreas.length === 0) {
    uniqueAreas = Array.from(new Set(itemRows.map((r) => r.area_name).filter(Boolean)));
  }

  const picName = rows[0].pic_operator_name || rows[0].submitted_by_name || 'Rizki Pratama';

  const session = {
    ...formatSessionRow({
      ...rows[0],
      item_count: itemRows.length,
      discrepancy_count: discrepancyCount
    }),
    pic_operator: picName,
    covered_areas: uniqueAreas,
    covered_areas_label: uniqueAreas.join(', ') || 'Seluruh Area',
    team_members: members,
    summary: {
      total: itemRows.length,
      examined: examinedCount,
      matched: matchedCount,
      discrepancy: discrepancyCount,
      unexamined: unexaminedCount
    }
  };

  return {
    session,
    items: itemRows.map((r) => ({
      id: r.id,
      session_id: r.session_id,
      item_id: r.item_id,
      item_code: r.item_code,
      barcode: r.barcode || null,
      item_name: r.item_name,
      classification:
        r.classification ||
        (r.item_code.startsWith('RM')
          ? 'RM'
          : r.item_code.startsWith('WIP')
          ? 'WIP'
          : r.item_code.startsWith('FG')
          ? 'FG'
          : 'RM'),
      variant: r.variant || '-',
      unit_code: r.unit_code,
      unit_name: r.unit_name,
      allow_decimal: Boolean(Number(r.allow_decimal)),
      decimal_precision: Number(r.decimal_precision || 0),
      warehouse_area_id: r.warehouse_area_id,
      area_code: r.area_code || null,
      area_name: r.area_name || null,
      display_location: r.area_name
        ? inventoryService.formatDisplayLocation(session.warehouse_name, r.area_name)
        : session.warehouse_name,
      system_qty: Number(r.system_qty),
      physical_qty: r.physical_qty !== null ? Number(r.physical_qty) : null,
      discrepancy_qty: r.discrepancy_qty !== null ? Number(r.discrepancy_qty) : null,
      balance_version_snapshot:
        r.balance_version_snapshot !== null ? Number(r.balance_version_snapshot) : 0,
      live_balance_version:
        r.live_balance_version !== null && r.live_balance_version !== undefined
          ? Number(r.live_balance_version)
          : 0,
      live_balance_qty:
        r.live_balance_qty !== null && r.live_balance_qty !== undefined
          ? Number(r.live_balance_qty)
          : 0,
      version: Number(r.version || 1),
      checked_by: r.checked_by || null,
      checked_by_name: r.checked_by_name || null,
      checked_at: r.checked_at || null,
      status: r.status,
      notes: r.notes || null,
      checked_by: r.checked_by || null,
      checked_at: r.checked_at || null
    })),
    approvals
  };
}

/**
 * Creates a Draft stock opname session snapshotting system balances per (item, warehouse_area).
 * Supports area selection, PIC operator assignment, and team members.
 * Never mutates inventory_balances.
 */
async function createDraftSessionFoundation(payload, actorId, req = null) {
  const warehouseId = parsePositiveInt(payload.warehouse_id, 'Gudang ID');
  const cleanCode = String(payload.session_code || `OPN-${Date.now()}`).trim().toUpperCase();
  const cleanTitle = String(payload.title || '').trim();
  const opnameDate = String(payload.opname_date || new Date().toISOString().slice(0, 10)).trim();

  if (cleanTitle.length < 3) {
    throw createServiceError('Judul sesi stock opname minimal 3 karakter.', 400, 'VALIDATION_ERROR');
  }

  const [[wh]] = await pool.query(
    'SELECT id, code, name, is_active FROM warehouses WHERE id = ? LIMIT 1',
    [warehouseId]
  );
  if (!wh || !Number(wh.is_active)) {
    throw createServiceError('Gudang tidak ditemukan atau sedang nonaktif.', 404, 'WAREHOUSE_NOT_FOUND');
  }

  // Validate Area Selection if specified
  const selectedAreaIds = Array.isArray(payload.area_ids) && payload.area_ids.length > 0
    ? Array.from(new Set(payload.area_ids.map((id) => parsePositiveInt(id, 'Area ID'))))
    : null;

  let targetAreas = [];
  if (selectedAreaIds && selectedAreaIds.length > 0) {
    const [matchingAreas] = await pool.query(
      `SELECT id, warehouse_id, code, name FROM warehouse_areas WHERE warehouse_id = ? AND is_active = 1 AND id IN (?)`,
      [warehouseId, selectedAreaIds]
    );
    if (matchingAreas.length !== selectedAreaIds.length) {
      throw createServiceError(
        'Satu atau lebih area/rak yang dipilih tidak valid atau tidak termasuk dalam gudang ini.',
        400,
        'INVALID_WAREHOUSE_AREA'
      );
    }
    targetAreas = matchingAreas;
  } else {
    const [allWhAreas] = await pool.query(
      `SELECT id, warehouse_id, code, name FROM warehouse_areas WHERE warehouse_id = ? AND is_active = 1`,
      [warehouseId]
    );
    targetAreas = allWhAreas;
  }

  // Verify actor (when Operator) is eligible for this warehouse/area scope
  if (actorId) {
    const [[creatorUser]] = await pool.query(
      'SELECT id, role, is_active, area_gudang FROM users WHERE id = ? LIMIT 1',
      [actorId]
    );
    if (
      creatorUser &&
      String(creatorUser.role || '').toLowerCase() === 'operator' &&
      !isOperatorEligibleForScope(creatorUser, wh, targetAreas)
    ) {
      throw createServiceError(
        'Anda tidak memiliki cakupan penugasan pada gudang atau area target yang dipilih.',
        403,
        'OPNAME_SCOPE_DENIED'
      );
    }
  }

  // Validate PIC Operator
  let picOperatorId = payload.pic_operator_id ? parsePositiveInt(payload.pic_operator_id, 'PIC Operator ID') : null;
  if (!picOperatorId && actorId) {
    const [[actorUser]] = await pool.query(
      'SELECT id, role, is_active, area_gudang FROM users WHERE id = ? LIMIT 1',
      [actorId]
    );
    if (actorUser && isOperatorEligibleForScope(actorUser, wh, targetAreas)) {
      picOperatorId = actorUser.id;
    }
  }

  if (picOperatorId) {
    const [[picUser]] = await pool.query(
      'SELECT id, name, role, is_active, area_gudang FROM users WHERE id = ? LIMIT 1',
      [picOperatorId]
    );
    if (!picUser || !Number(picUser.is_active) || picUser.role !== 'operator') {
      throw createServiceError(
        'Petugas PIC yang dipilih harus pengguna aktif dengan peran Operator.',
        400,
        'INVALID_PIC_OPERATOR'
      );
    }
    if (!isOperatorEligibleForScope(picUser, wh, targetAreas)) {
      throw createServiceError(
        'Petugas PIC yang dipilih tidak memiliki cakupan penugasan pada gudang atau area target ini.',
        400,
        'INVALID_PIC_OPERATOR_SCOPE'
      );
    }
  }

  // Validate Team Members (deduplicated, excluding PIC, active operator within scope)
  const validatedTeamMemberIds = [];
  if (Array.isArray(payload.team_member_ids)) {
    const uniqueTeamIds = Array.from(
      new Set(payload.team_member_ids.map((id) => parsePositiveInt(id, 'Team Member ID')))
    ).filter((id) => id !== picOperatorId);

    for (const numMemId of uniqueTeamIds) {
      const [[memUser]] = await pool.query(
        'SELECT id, name, role, is_active, area_gudang FROM users WHERE id = ? LIMIT 1',
        [numMemId]
      );
      if (!memUser || !Number(memUser.is_active) || memUser.role !== 'operator') {
        throw createServiceError(
          'Setiap anggota tim yang dipilih harus pengguna aktif dengan peran Operator.',
          400,
          'INVALID_TEAM_MEMBER'
        );
      }
      if (!isOperatorEligibleForScope(memUser, wh, targetAreas)) {
        throw createServiceError(
          `Anggota tim "${memUser.name}" tidak memiliki cakupan penugasan pada gudang atau area target ini.`,
          400,
          'INVALID_TEAM_MEMBER_SCOPE'
        );
      }
      validatedTeamMemberIds.push(numMemId);
    }
  }

  const [dupCode] = await pool.query(
    'SELECT id FROM stock_opname_sessions WHERE LOWER(session_code) = ? LIMIT 1',
    [cleanCode.toLowerCase()]
  );
  if (dupCode.length > 0) {
    throw createServiceError(
      `Kode sesi "${cleanCode}" sudah digunakan.`,
      409,
      'DUPLICATE_SESSION_CODE'
    );
  }

  const conn = await pool.getConnection();
  let newSessionId = null;

  try {
    await conn.beginTransaction();

    const snapshotRows = await inventoryService.generateOpnameSystemSnapshot({
      warehouseId,
      warehouseAreaId: payload.warehouse_area_id || null,
      warehouseAreaIds: selectedAreaIds,
      itemIds: Array.isArray(payload.item_ids) ? payload.item_ids : null,
      connection: conn
    });

    const [ins] = await conn.query(
      `INSERT INTO stock_opname_sessions
        (session_code, title, period_label, opname_date, warehouse_id, pic_operator_id, status, notes, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
      [
        cleanCode,
        cleanTitle,
        payload.period_label || null,
        opnameDate,
        warehouseId,
        picOperatorId,
        payload.notes || null,
        actorId || null,
        actorId || null
      ]
    );
    newSessionId = ins.insertId;

    // Record selected areas in stock_opname_session_areas
    if (selectedAreaIds && selectedAreaIds.length > 0) {
      for (const areaId of selectedAreaIds) {
        await conn.query(
          `INSERT IGNORE INTO stock_opname_session_areas (session_id, warehouse_area_id)
           VALUES (?, ?)`,
          [newSessionId, areaId]
        );
      }
    } else {
      // All warehouse areas
      const [allAreas] = await conn.query(
        'SELECT id FROM warehouse_areas WHERE warehouse_id = ? AND is_active = 1',
        [warehouseId]
      );
      for (const a of allAreas) {
        await conn.query(
          `INSERT IGNORE INTO stock_opname_session_areas (session_id, warehouse_area_id)
           VALUES (?, ?)`,
          [newSessionId, a.id]
        );
      }
    }

    // Record PIC and Team Members in stock_opname_session_members
    if (picOperatorId) {
      await conn.query(
        `INSERT IGNORE INTO stock_opname_session_members (session_id, user_id, role_in_team)
         VALUES (?, ?, 'pic')`,
        [newSessionId, picOperatorId]
      );
    }

    if (validatedTeamMemberIds.length > 0) {
      for (const numMemId of validatedTeamMemberIds) {
        await conn.query(
          `INSERT IGNORE INTO stock_opname_session_members (session_id, user_id, role_in_team)
           VALUES (?, ?, 'member')`,
          [newSessionId, numMemId]
        );
      }
    }

    for (const snap of snapshotRows) {
      await conn.query(
        `INSERT INTO stock_opname_items
          (session_id, item_id, warehouse_area_id, balance_version_snapshot, system_qty, physical_qty, status)
         VALUES (?, ?, ?, ?, ?, NULL, 'tidak_diperiksa')`,
        [
          newSessionId,
          snap.item_id,
          snap.warehouse_area_id,
          snap.balance_version_snapshot,
          snap.system_qty
        ]
      );
    }

    await logAudit({
      actorId: actorId || null,
      entityType: 'stock_opname_sessions',
      entityId: newSessionId,
      action: 'OPNAME_DRAFT_CREATED',
      details: {
        session_code: cleanCode,
        warehouse_id: warehouseId,
        pic_operator_id: picOperatorId,
        snapshot_rows: snapshotRows.length
      },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(newSessionId);
  try {
    emitOpnameEvent('opname:created', {
      sessionId: newSessionId,
      warehouseId,
      areaIds: selectedAreaIds || [],
      status: detail.session.status,
      actorId: actorId || null
    });
    const assignees = [picOperatorId, ...validatedTeamMemberIds].filter((id) => id && Number(id) !== Number(actorId));
    if (assignees.length > 0) {
      await notificationService.notifyUsers(assignees, {
        type: 'opname_assigned',
        title: 'Penugasan Stock Opname Baru',
        message: `Anda ditugaskan pada kegiatan "${detail.session.title}" di ${detail.session.warehouse_name}.`,
        relatedEntityType: 'stock_opname_sessions',
        relatedEntityId: newSessionId,
        dedupKey: `opname_assigned:${newSessionId}`
      });
    }
  } catch (_rtErr) {}
  return detail;
}

/**
 * Records physical counts into stock_opname_items cleanly.
 * STRICT INVARIANT (BR-02): Physical input NEVER mutates inventory_balances.
 */
async function recordPhysicalCounts(sessionId, counts, actorId, req = null) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');
  if (!Array.isArray(counts) || counts.length === 0) {
    throw createServiceError('Daftar hasil hitung fisik wajib diisi.', 400, 'VALIDATION_ERROR');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[session]] = await conn.query(
      'SELECT * FROM stock_opname_sessions WHERE id = ? LIMIT 1 FOR UPDATE',
      [numericId]
    );
    if (!session) {
      throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
    }

    if (!['draft', 'in_progress', 'rejected'].includes(session.status)) {
      throw createServiceError(
        `Input fisik tidak diizinkan ketika sesi berstatus "${session.status}".`,
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    await assertOperatorCanAccessSession(conn, session, actorId);

    for (const entry of counts) {
      const itemId = parsePositiveInt(entry.item_id, 'Item ID');
      const areaId = parsePositiveInt(entry.warehouse_area_id, 'Area ID');

      const [oiRows] = await conn.query(
        `SELECT oi.id, oi.system_qty, oi.physical_qty, oi.version, oi.checked_by, oi.checked_at,
                u_chk.name AS checked_by_name, u.allow_decimal, u.decimal_precision
         FROM stock_opname_items oi
         JOIN items i ON i.id = oi.item_id
         JOIN units u ON u.id = i.unit_id
         LEFT JOIN users u_chk ON u_chk.id = oi.checked_by
         WHERE oi.session_id = ? AND oi.item_id = ? AND oi.warehouse_area_id = ?
         LIMIT 1
         FOR UPDATE`,
        [numericId, itemId, areaId]
      );
      if (oiRows.length === 0) {
        throw createServiceError(
          `Baris barang (item=${itemId}, area=${areaId}) tidak terdaftar dalam snapshot sesi opname ini.`,
          404,
          'OPNAME_ITEM_NOT_FOUND'
        );
      }
      const oi = oiRows[0];

      if (entry.expected_version !== undefined && entry.expected_version !== null) {
        const currentCountVer = Number(oi.version || 1);
        if (currentCountVer !== Number(entry.expected_version)) {
          throw createServiceError(
            `Data hitungan item ini baru saja diperbarui oleh ${oi.checked_by_name || 'Operator lain'} (versi ${entry.expected_version} -> ${currentCountVer}). Silakan muat ulang baris terbaru sebelum menyimpan.`,
            409,
            'COUNT_VERSION_CONFLICT',
            null,
            {
              item_id: itemId,
              warehouse_area_id: areaId,
              expected_version: Number(entry.expected_version),
              actual_version: currentCountVer,
              current_physical_qty: oi.physical_qty !== null ? Number(oi.physical_qty) : null,
              checked_by_name: oi.checked_by_name || null,
              checked_at: oi.checked_at || null
            }
          );
        }
      }

      const validQty = parseAndValidateQuantity(entry.physical_qty, {
        allowDecimal: Boolean(Number(oi.allow_decimal)),
        decimalPrecision: Number(oi.decimal_precision || 0),
        allowNegative: false,
        fieldLabel: 'Stok fisik'
      });

      const physMilli = toMilliUnits(validQty);
      const sysMilli = toMilliUnits(oi.system_qty);
      let rowStatus = 'sesuai';
      if (physMilli < sysMilli) rowStatus = 'kurang';
      else if (physMilli > sysMilli) rowStatus = 'lebih';

      await conn.query(
        `UPDATE stock_opname_items
         SET physical_qty = ?, status = ?, notes = ?, checked_by = ?, checked_at = NOW(), version = version + 1
         WHERE id = ?`,
        [validQty, rowStatus, entry.notes || null, actorId || null, oi.id]
      );
    }

    await conn.query(
      `UPDATE stock_opname_sessions
       SET status = 'in_progress',
           started_at = COALESCE(started_at, NOW()),
           updated_by = ?
       WHERE id = ?`,
      [actorId || null, numericId]
    );

    await logAudit({
      actorId: actorId || null,
      entityType: 'stock_opname_sessions',
      entityId: numericId,
      action: 'OPNAME_PHYSICAL_COUNTS_RECORDED',
      details: { updatedCount: counts.length },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(numericId);
  try {
    emitOpnameEvent('opname:item-updated', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      actorId: actorId || null,
      itemId: counts[0] ? counts[0].item_id : null,
      warehouseAreaId: counts[0] ? counts[0].warehouse_area_id : null
    });
    emitOpnameEvent('opname:progress-updated', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      actorId: actorId || null
    });
  } catch (_rtErr) {}
  return detail;
}

/**
 * Transitions session to pending_approval after verifying at least one counted row exists.
 * Still NEVER mutates live inventory_balances.
 */
async function submitSessionForApproval(sessionId, actorId, req = null) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [[session]] = await conn.query(
      'SELECT * FROM stock_opname_sessions WHERE id = ? LIMIT 1 FOR UPDATE',
      [numericId]
    );
    if (!session) {
      throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
    }

    if (!['draft', 'in_progress', 'rejected'].includes(session.status)) {
      throw createServiceError(
        `Sesi berstatus "${session.status}" tidak dapat diajukan persetujuan ulang.`,
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    await assertOperatorCanAccessSession(conn, session, actorId);

    const [[countedStats]] = await conn.query(
      `SELECT COUNT(*) AS total_rows,
              SUM(CASE WHEN physical_qty IS NOT NULL THEN 1 ELSE 0 END) AS counted_rows
       FROM stock_opname_items
       WHERE session_id = ?`,
      [numericId]
    );
    if (!countedStats || Number(countedStats.counted_rows) === 0) {
      throw createServiceError(
        'Belum ada hasil perhitungan stok fisik yang dicatat dalam sesi ini.',
        400,
        'NO_PHYSICAL_COUNTS'
      );
    }

    await conn.query(
      `UPDATE stock_opname_sessions
       SET status = 'pending_approval',
           rejection_reason = NULL,
           submitted_by = ?,
           submitted_at = NOW(),
           completed_at = COALESCE(completed_at, NOW()),
           version = version + 1,
           updated_by = ?
       WHERE id = ?`,
      [actorId || null, actorId || null, numericId]
    );

    await logAudit({
      actorId: actorId || null,
      entityType: 'stock_opname_sessions',
      entityId: numericId,
      action: 'OPNAME_SUBMITTED_FOR_APPROVAL',
      details: {
        totalRows: Number(countedStats.total_rows),
        countedRows: Number(countedStats.counted_rows)
      },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(numericId);
  try {
    emitOpnameEvent('opname:submitted', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      version: detail.session.version,
      actorId: actorId || null
    });
    const [pimpRows] = await pool.query("SELECT id FROM users WHERE role = 'pimpinan' AND is_active = 1");
    await notificationService.notifyUsers(
      pimpRows.map((p) => p.id),
      {
        type: 'opname_submitted',
        title: 'Pengajuan Persetujuan Stock Opname',
        message: `Kegiatan "${detail.session.title}" (${detail.session.warehouse_name}) telah diajukan oleh ${detail.session.pic_operator} untuk ditinjau.`,
        relatedEntityType: 'stock_opname_sessions',
        relatedEntityId: numericId,
        dedupKey: `opname_submitted:${numericId}:v${detail.session.version || 1}`
      }
    );
  } catch (_rtErr) {}
  return detail;
}

/**
 * BR-02: Admin-only transactional opname approval.
 * Checks status & concurrency version conflict on EVERY counted item, applies atomic
 * inventory adjustments to inventory_balances + inventory_movements, records
 * approval decision history, and rolls back completely if any conflict occurs.
 */
async function approveOpnameSession(sessionId, adminUserId, { notes = null } = {}, req = null) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');
  const numericAdminId = parsePositiveInt(adminUserId, 'Admin User ID');
  const conn = await pool.getConnection();

  let adjustedCount = 0;

  try {
    await conn.beginTransaction();

    const [[session]] = await conn.query(
      'SELECT * FROM stock_opname_sessions WHERE id = ? LIMIT 1 FOR UPDATE',
      [numericId]
    );
    if (!session) {
      throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
    }

    if (session.status === 'approved') {
      throw createServiceError(
        'Sesi stock opname ini sudah pernah disetujui (double-approval diblokir).',
        409,
        'ALREADY_APPROVED'
      );
    }

    if (!['submitted', 'pending_approval'].includes(session.status)) {
      throw createServiceError(
        `Sesi berstatus "${session.status}" tidak memenuhi syarat persetujuan.`,
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    const [countedItems] = await conn.query(
      `SELECT oi.*, i.item_code, i.name AS item_name, wa.name AS area_name, u.code AS unit_code
       FROM stock_opname_items oi
       JOIN items i ON i.id = oi.item_id
       JOIN units u ON u.id = i.unit_id
       LEFT JOIN warehouse_areas wa ON wa.id = oi.warehouse_area_id
       WHERE oi.session_id = ? AND oi.physical_qty IS NOT NULL
       ORDER BY oi.item_id ASC, oi.warehouse_area_id ASC, oi.id ASC
       FOR UPDATE`,
      [numericId]
    );

    if (countedItems.length === 0) {
      throw createServiceError(
        'Tidak ada item dengan kuantitas fisik yang dapat disetujui.',
        400,
        'NO_PHYSICAL_COUNTS'
      );
    }

    // Pass 1: Lock all affected inventory_balances in consistent order & collect ALL conflicts before any mutation
    const lockedItems = [];
    const conflicts = [];

    for (const row of countedItems) {
      if (!row.warehouse_area_id) {
        throw createServiceError(
          `Lokasi area tidak valid untuk barang ${row.item_code}.`,
          400,
          'AREA_REQUIRED'
        );
      }

      const expectedVersion =
        row.balance_version_snapshot !== null && row.balance_version_snapshot !== undefined
          ? Number(row.balance_version_snapshot)
          : 0;

      const [[liveBal]] = await conn.query(
        `SELECT id, quantity, version
         FROM inventory_balances
         WHERE item_id = ? AND warehouse_area_id = ?
         LIMIT 1
         FOR UPDATE`,
        [row.item_id, row.warehouse_area_id]
      );
      const liveVersion = liveBal ? Number(liveBal.version) : 0;
      const liveQty = liveBal ? Number(liveBal.quantity) : 0;

      if (liveVersion !== expectedVersion) {
        conflicts.push({
          item_id: row.item_id,
          item_code: row.item_code,
          item_name: row.item_name,
          warehouse_area_id: row.warehouse_area_id,
          area_name: row.area_name || '-',
          unit_code: row.unit_code || '',
          snapshot_qty: Number(row.system_qty),
          live_qty: liveQty,
          expected_version: expectedVersion,
          actual_version: liveVersion
        });
      } else {
        lockedItems.push({ row, liveBal, expectedVersion });
      }
    }

    if (conflicts.length > 0) {
      const first = conflicts[0];
      const conflictMsg = conflicts.length === 1
        ? `Konflik stok terdeteksi pada ${first.item_code}: saldo gudang berubah (versi ${first.expected_version} -> ${first.actual_version}) sebelum opname disetujui. Seluruh transaksi dibatalkan untuk mencegah salah saldo.`
        : `Konflik stok terdeteksi pada ${conflicts.length} barang (termasuk ${first.item_code}: versi ${first.expected_version} -> ${first.actual_version}). Seluruh transaksi dibatalkan untuk mencegah salah saldo.`;

      throw createServiceError(
        conflictMsg,
        409,
        'STALE_STOCK_CONFLICT',
        conflicts,
        {
          conflicts,
          total_conflicts: conflicts.length,
          item_id: first.item_id,
          item_code: first.item_code,
          warehouse_area_id: first.warehouse_area_id,
          expected_version: first.expected_version,
          actual_version: first.actual_version
        }
      );
    }

    // Pass 2: All versions verified cleanly -> execute atomic balance adjustments
    for (const { row, liveBal, expectedVersion } of lockedItems) {
      const physMilli = toMilliUnits(row.physical_qty);
      const liveMilli = liveBal ? toMilliUnits(liveBal.quantity) : 0;

      if (physMilli !== liveMilli) {
        await inventoryService.adjustBalanceTransactional({
          itemId: row.item_id,
          warehouseAreaId: row.warehouse_area_id,
          targetQty: Number(row.physical_qty),
          expectedVersion,
          movementType: 'opname_adjustment',
          referenceType: 'stock_opname_sessions',
          referenceId: numericId,
          notes:
            notes ||
            `Penyesuaian Approval Opname ${session.session_code} (Sistem: ${Number(row.system_qty)}, Fisik: ${Number(row.physical_qty)})`,
          actorId: numericAdminId,
          req,
          connection: conn
        });
        adjustedCount += 1;
      }
    }

    await conn.query(
      `UPDATE stock_opname_sessions
       SET status = 'approved',
           approved_by = ?,
           approved_at = NOW(),
           completed_at = COALESCE(completed_at, NOW()),
           version = version + 1,
           updated_by = ?
       WHERE id = ?`,
      [numericAdminId, numericAdminId, numericId]
    );

    await conn.query(
      `INSERT INTO stock_opname_approvals
        (session_id, decision, decided_by, reason, adjusted_items_count, decided_at)
       VALUES (?, 'approved', ?, ?, ?, NOW())`,
      [numericId, numericAdminId, notes || 'Disetujui Admin', adjustedCount]
    );

    await logAudit({
      actorId: numericAdminId,
      entityType: 'stock_opname_sessions',
      entityId: numericId,
      action: 'OPNAME_APPROVED',
      details: {
        session_code: session.session_code,
        adjusted_items_count: adjustedCount,
        counted_items_total: countedItems.length
      },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    if (err && err.code === 'STALE_STOCK_CONFLICT') {
      try {
        await logAudit({
          actorId: numericAdminId,
          entityType: 'stock_opname_sessions',
          entityId: numericId,
          action: 'OPNAME_APPROVAL_CONFLICT',
          details: {
            reason: err.message,
            conflict: err.details || err.errors || null
          },
          req
        });
      } catch (_auditErr) {
        // Ignore audit failure on conflict log
      }
      try {
        emitOpnameEvent('opname:conflict', {
          sessionId: numericId,
          status: 'pending_approval',
          actorId: numericAdminId
        });
      } catch (_rtErr) {}
    }
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(numericId);
  try {
    emitOpnameEvent('opname:approved', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      version: detail.session.version,
      actorId: numericAdminId
    });
    const opRecipients = [
      detail.session.pic_operator_id,
      ...(Array.isArray(detail.session.team_members) ? detail.session.team_members.map((m) => m.user_id) : [])
    ];
    await notificationService.notifyUsers(opRecipients, {
      type: 'opname_approved',
      title: 'Stock Opname Disetujui',
      message: `Kegiatan "${detail.session.title}" telah disetujui Pimpinan dan saldo gudang telah disesuaikan.`,
      relatedEntityType: 'stock_opname_sessions',
      relatedEntityId: numericId,
      dedupKey: `opname_approved:${numericId}`
    });
  } catch (_rtErr) {}
  return detail;
}

/**
 * BR-02: Admin-only opname rejection with mandatory reason.
 * Preserves live inventory_balances untouched cleanly.
 */
async function rejectOpnameSession(sessionId, adminUserId, reason, req = null) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');
  const numericAdminId = parsePositiveInt(adminUserId, 'Admin User ID');
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';

  if (cleanReason.length < 3) {
    throw createServiceError(
      'Alasan penolakan opname wajib diisi minimal 3 karakter.',
      400,
      'REJECTION_REASON_REQUIRED'
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[session]] = await conn.query(
      'SELECT * FROM stock_opname_sessions WHERE id = ? LIMIT 1 FOR UPDATE',
      [numericId]
    );
    if (!session) {
      throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
    }

    if (session.status === 'approved') {
      throw createServiceError(
        'Sesi opname yang sudah disetujui tidak dapat ditolak.',
        409,
        'ALREADY_APPROVED'
      );
    }

    if (!['submitted', 'pending_approval'].includes(session.status)) {
      throw createServiceError(
        `Sesi berstatus "${session.status}" tidak dapat ditolak.`,
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    await conn.query(
      `UPDATE stock_opname_sessions
       SET status = 'rejected',
           rejected_by = ?,
           rejected_at = NOW(),
           rejection_reason = ?,
           version = version + 1,
           updated_by = ?
       WHERE id = ?`,
      [numericAdminId, cleanReason, numericAdminId, numericId]
    );

    await conn.query(
      `INSERT INTO stock_opname_approvals
        (session_id, decision, decided_by, reason, adjusted_items_count, decided_at)
       VALUES (?, 'rejected', ?, ?, 0, NOW())`,
      [numericId, numericAdminId, cleanReason]
    );

    await logAudit({
      actorId: numericAdminId,
      entityType: 'stock_opname_sessions',
      entityId: numericId,
      action: 'OPNAME_REJECTED',
      details: {
        session_code: session.session_code,
        reason: cleanReason
      },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(numericId);
  try {
    emitOpnameEvent('opname:rejected', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      version: detail.session.version,
      actorId: numericAdminId
    });
    const opRecipients = [
      detail.session.pic_operator_id,
      ...(Array.isArray(detail.session.team_members) ? detail.session.team_members.map((m) => m.user_id) : [])
    ];
    await notificationService.notifyUsers(opRecipients, {
      type: 'opname_rejected',
      title: 'Stock Opname Ditolak untuk Revisi',
      message: `Kegiatan "${detail.session.title}" ditolak Pimpinan: ${cleanReason}`,
      relatedEntityType: 'stock_opname_sessions',
      relatedEntityId: numericId,
      dedupKey: `opname_rejected:${numericId}:v${detail.session.version || 1}`
    });
  } catch (_rtErr) {}
  return detail;
}

async function listApprovalHistory(sessionId) {
  const detail = await getOpnameSessionDetail(sessionId);
  return {
    session_id: detail.session.id,
    session_code: detail.session.session_code,
    status: detail.session.status,
    approvals: detail.approvals
  };
}

async function exportSessionToExcel(sessionId) {
  const detail = await getOpnameSessionDetail(sessionId);
  const { session, items } = detail;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'O-Stock ACM';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Detail Stock Opname');

  // Title & Metadata
  sheet.addRow([`DETAIL STOCK OPNAME - PT ADITYA CREATIVES MANUFACTURING`]);
  sheet.addRow([`Nama Kegiatan: ${session.title}`, '', `Gudang: ${session.warehouse_name}`]);
  sheet.addRow([`Periode: ${session.period_label || '-'}`, '', `Tanggal: ${session.opname_date}`]);
  sheet.addRow([`Status: ${session.status}`, '', `PIC Operator: ${session.pic_operator || '-'}`]);
  sheet.addRow([]);

  // Table Headers
  const headerRow = sheet.addRow([
    'No',
    'Kode Barang',
    'Nama Barang',
    'Klasifikasi',
    'Varian',
    'Area / Rak',
    'Stok Sistem',
    'Stok Fisik',
    'Selisih',
    'Satuan',
    'Status',
    'Catatan / Keterangan'
  ]);

  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0066FF' }
  };

  items.forEach((it, idx) => {
    sheet.addRow([
      idx + 1,
      it.item_code,
      it.item_name,
      it.classification || '-',
      it.variant || '-',
      it.area_name || '-',
      it.system_qty,
      it.physical_qty !== null ? it.physical_qty : '-',
      it.discrepancy_qty !== null ? it.discrepancy_qty : '-',
      it.unit_code,
      it.status === 'sesuai' ? 'Sesuai' : it.status === 'kurang' ? 'Kurang' : it.status === 'lebih' ? 'Lebih' : 'Belum Diperiksa',
      it.notes || ''
    ]);
  });

  // Auto column widths
  sheet.columns.forEach((column) => {
    let maxLength = 10;
    column.eachCell({ includeEmpty: true }, (cell) => {
      const val = cell.value ? String(cell.value) : '';
      if (val.length > maxLength) maxLength = Math.min(val.length, 35);
    });
    column.width = maxLength + 3;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    filename: `detail-stock-opname-${session.session_code || session.id}.xlsx`,
    buffer
  };
}

async function startOpnameSession(sessionId, actorId, req = null) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [[session]] = await conn.query(
      'SELECT * FROM stock_opname_sessions WHERE id = ? LIMIT 1 FOR UPDATE',
      [numericId]
    );
    if (!session) {
      throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
    }

    if (session.status !== 'draft') {
      throw createServiceError(
        `Hanya kegiatan berstatus "draft" yang dapat dimulai (status saat ini: "${session.status}").`,
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    await assertOperatorCanAccessSession(conn, session, actorId);

    await conn.query(
      `UPDATE stock_opname_sessions
       SET status = 'in_progress',
           started_at = COALESCE(started_at, NOW()),
           updated_by = ?
       WHERE id = ?`,
      [actorId || null, numericId]
    );

    await logAudit({
      actorId: actorId || null,
      entityType: 'stock_opname_sessions',
      entityId: numericId,
      action: 'OPNAME_SESSION_STARTED',
      details: { previousStatus: session.status, newStatus: 'in_progress' },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(numericId);
  try {
    emitOpnameEvent('opname:started', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      actorId: actorId || null
    });
  } catch (_rtErr) {}
  return detail;
}

async function reopenRejectedSession(sessionId, actorId, req = null) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [[session]] = await conn.query(
      'SELECT * FROM stock_opname_sessions WHERE id = ? LIMIT 1 FOR UPDATE',
      [numericId]
    );
    if (!session) {
      throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
    }

    if (session.status !== 'rejected') {
      throw createServiceError(
        `Hanya kegiatan berstatus "rejected" yang dapat dibuka untuk revisi (status saat ini: "${session.status}").`,
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    await assertOperatorCanAccessSession(conn, session, actorId);

    await conn.query(
      `UPDATE stock_opname_sessions
       SET status = 'in_progress',
           updated_by = ?
       WHERE id = ?`,
      [actorId || null, numericId]
    );

    await logAudit({
      actorId: actorId || null,
      entityType: 'stock_opname_sessions',
      entityId: numericId,
      action: 'OPNAME_REOPENED_FOR_REVISION',
      details: { previousStatus: session.status, newStatus: 'in_progress' },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(numericId);
  try {
    emitOpnameEvent('opname:returned', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      actorId: actorId || null
    });
  } catch (_rtErr) {}
  return detail;
}

async function reconcileSessionConflicts(sessionId, itemsPayload = [], actorId, req = null) {
  const numericId = parsePositiveInt(sessionId, 'Session ID');
  const conn = await pool.getConnection();
  const reconciled = [];

  try {
    await conn.beginTransaction();

    const [[session]] = await conn.query(
      'SELECT * FROM stock_opname_sessions WHERE id = ? LIMIT 1 FOR UPDATE',
      [numericId]
    );
    if (!session) {
      throw createServiceError('Sesi stock opname tidak ditemukan.', 404, 'OPNAME_SESSION_NOT_FOUND');
    }

    if (!['in_progress', 'rejected'].includes(session.status)) {
      throw createServiceError(
        `Rekonsiliasi konflik hanya dapat dilakukan ketika sesi berstatus "in_progress" atau "rejected" (status saat ini: "${session.status}").`,
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    await assertOperatorCanAccessSession(conn, session, actorId);

    const [sessionItems] = await conn.query(
      `SELECT oi.*, i.item_code, i.name AS item_name
       FROM stock_opname_items oi
       JOIN items i ON i.id = oi.item_id
       WHERE oi.session_id = ?
       ORDER BY oi.item_id ASC, oi.warehouse_area_id ASC
       FOR UPDATE`,
      [numericId]
    );

    const filterKeys = Array.isArray(itemsPayload) && itemsPayload.length > 0
      ? new Set(itemsPayload.map((it) => `${parsePositiveInt(it.item_id, 'Item ID')}:${parsePositiveInt(it.warehouse_area_id, 'Area ID')}`))
      : null;

    for (const oi of sessionItems) {
      const key = `${oi.item_id}:${oi.warehouse_area_id}`;
      if (filterKeys && !filterKeys.has(key)) continue;

      const [[liveBal]] = await conn.query(
        `SELECT id, quantity, version
         FROM inventory_balances
         WHERE item_id = ? AND warehouse_area_id = ?
         LIMIT 1
         FOR UPDATE`,
        [oi.item_id, oi.warehouse_area_id]
      );

      const liveQty = liveBal ? Number(liveBal.quantity) : 0;
      const liveVersion = liveBal ? Number(liveBal.version) : 0;
      const snapVersion = oi.balance_version_snapshot !== null && oi.balance_version_snapshot !== undefined
        ? Number(oi.balance_version_snapshot)
        : 0;
      const snapQty = Number(oi.system_qty);

      if (liveVersion !== snapVersion || toMilliUnits(liveQty) !== toMilliUnits(snapQty)) {
        let newStatus = oi.status;
        if (oi.physical_qty !== null && oi.physical_qty !== undefined) {
          const physMilli = toMilliUnits(oi.physical_qty);
          const liveMilli = toMilliUnits(liveQty);
          if (physMilli === liveMilli) newStatus = 'sesuai';
          else if (physMilli < liveMilli) newStatus = 'kurang';
          else newStatus = 'lebih';
        }

        await conn.query(
          `UPDATE stock_opname_items
           SET system_qty = ?, balance_version_snapshot = ?, status = ?
           WHERE id = ?`,
          [liveQty, liveVersion, newStatus, oi.id]
        );

        reconciled.push({
          item_id: oi.item_id,
          item_code: oi.item_code,
          warehouse_area_id: oi.warehouse_area_id,
          old_system_qty: snapQty,
          old_version: snapVersion,
          new_system_qty: liveQty,
          new_version: liveVersion
        });
      }
    }

    if (session.status === 'rejected') {
      await conn.query(
        `UPDATE stock_opname_sessions
         SET status = 'in_progress', updated_by = ?
         WHERE id = ?`,
        [actorId || null, numericId]
      );
    }

    await logAudit({
      actorId: actorId || null,
      entityType: 'stock_opname_sessions',
      entityId: numericId,
      action: 'OPNAME_CONFLICT_RECONCILED',
      details: {
        reconciled_count: reconciled.length,
        reconciled_items: reconciled
      },
      req,
      connection: conn
    });

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const detail = await getOpnameSessionDetail(numericId);
  try {
    emitOpnameEvent('opname:updated', {
      sessionId: numericId,
      warehouseId: detail.session.warehouse_id,
      status: detail.session.status,
      actorId: actorId || null
    });
  } catch (_rtErr) {}
  return { ...detail, reconciled_items: reconciled };
}

module.exports = {
  listActiveOperators,
  listOpnameSessions,
  getOpnameSessionDetail,
  createDraftSessionFoundation,
  startOpnameSession,
  reopenRejectedSession,
  reconcileSessionConflicts,
  recordPhysicalCounts,
  submitSessionForApproval,
  approveOpnameSession,
  rejectOpnameSession,
  listApprovalHistory,
  exportSessionToExcel
};

