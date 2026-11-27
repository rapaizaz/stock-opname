/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - STOCK OPNAME REPORT SERVICE (PHASE 03)
 * Authoritative live queries, multi-filter aggregations, and Excel export
 * =============================================================================
 */

const { pool } = require('../config/database');
const ExcelJS = require('exceljs');
const {
  escapeLikePattern,
  parsePositiveInt,
  parsePagination
} = require('../utils/serviceHelpers');

async function getOpnameReport(query = {}) {
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 10, maxLimit: 100 });
  const conditions = [];
  const params = [];

  // Filter: Warehouse
  if (query.warehouse_id) {
    const whId = parsePositiveInt(query.warehouse_id, 'Warehouse ID');
    conditions.push('s.warehouse_id = ?');
    params.push(whId);
  }

  // Filter: Area / Rak
  if (query.area_id) {
    const areaId = parsePositiveInt(query.area_id, 'Area ID');
    conditions.push('oi.warehouse_area_id = ?');
    params.push(areaId);
  }

  // Filter: Classification (RM, WIP, FG, NG)
  if (query.classification) {
    const cls = String(query.classification).trim().toUpperCase();
    if (['RM', 'WIP', 'FG', 'NG'].includes(cls)) {
      conditions.push('(i.classification = ? OR i.item_code LIKE ?)');
      params.push(cls, `${cls}-%`);
    }
  }

  // Filter: Item Status (sesuai, kurang, lebih, belum_diperiksa / tidak_diperiksa)
  if (query.status) {
    const st = String(query.status).trim().toLowerCase();
    if (st === 'sesuai') {
      conditions.push('oi.physical_qty IS NOT NULL AND oi.discrepancy_qty = 0');
    } else if (st === 'kurang') {
      conditions.push('oi.physical_qty IS NOT NULL AND oi.discrepancy_qty < 0');
    } else if (st === 'lebih') {
      conditions.push('oi.physical_qty IS NOT NULL AND oi.discrepancy_qty > 0');
    } else if (st === 'selisih') {
      conditions.push('oi.physical_qty IS NOT NULL AND oi.discrepancy_qty <> 0');
    } else if (st === 'belum_diperiksa' || st === 'tidak_diperiksa') {
      conditions.push('oi.physical_qty IS NULL');
    }
  }

  // Filter: Session status (approved, pending_approval, in_progress, rejected, etc.)
  if (query.session_status) {
    const ss = String(query.session_status).trim().toLowerCase();
    if (ss === 'approved' || ss === 'disetujui' || ss === 'selesai') {
      conditions.push("s.status IN ('approved', 'selesai')");
    } else if (ss === 'pending_approval' || ss === 'menunggu') {
      conditions.push("s.status IN ('pending_approval', 'submitted')");
    } else if (ss === 'in_progress' || ss === 'berjalan') {
      conditions.push("s.status IN ('in_progress', 'berjalan', 'draft')");
    } else if (ss === 'rejected' || ss === 'ditolak') {
      conditions.push("s.status = 'rejected'");
    }
  }

  // Filter: Period (e.g. "November 2026", "2026-11", or exact month/year)
  if (query.period) {
    const rawPeriod = String(query.period).trim();
    if (rawPeriod.toLowerCase() !== 'all' && rawPeriod !== '') {
      const p = `%${escapeLikePattern(rawPeriod)}%`;
      conditions.push('(s.period_label LIKE ? OR s.title LIKE ? OR DATE_FORMAT(s.opname_date, "%M %Y") LIKE ?)');
      params.push(p, p, p);
    }
  }

  // Search keyword (item code, item name, barcode)
  if (query.search) {
    const pat = `%${escapeLikePattern(String(query.search).trim())}%`;
    conditions.push('(i.item_code LIKE ? OR i.name LIKE ? OR i.barcode LIKE ?)');
    params.push(pat, pat, pat);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // 1. Calculate Summary Counters for matching rows
  const [[sumRow]] = await pool.query(
    `SELECT
       COUNT(*) AS total_items,
       SUM(CASE WHEN oi.physical_qty IS NOT NULL AND oi.discrepancy_qty = 0 THEN 1 ELSE 0 END) AS sesuai,
       SUM(CASE WHEN oi.physical_qty IS NOT NULL AND oi.discrepancy_qty < 0 THEN 1 ELSE 0 END) AS kurang,
       SUM(CASE WHEN oi.physical_qty IS NOT NULL AND oi.discrepancy_qty > 0 THEN 1 ELSE 0 END) AS lebih,
       SUM(CASE WHEN oi.physical_qty IS NOT NULL AND oi.discrepancy_qty <> 0 THEN 1 ELSE 0 END) AS total_selisih,
       SUM(CASE WHEN oi.physical_qty IS NULL THEN 1 ELSE 0 END) AS belum_diperiksa
     FROM stock_opname_items oi
     JOIN stock_opname_sessions s ON s.id = oi.session_id
     JOIN items i ON i.id = oi.item_id
     JOIN warehouses w ON w.id = s.warehouse_id
     LEFT JOIN warehouse_areas wa ON wa.id = oi.warehouse_area_id
     ${whereClause}`,
    params
  );

  const totalItems = Number(sumRow ? sumRow.total_items : 0);

  // 2. Query Paginated Detailed Rows
  const [rows] = await pool.query(
    `SELECT
       oi.id AS opname_item_id,
       s.id AS session_id,
       s.session_code,
       s.title AS session_title,
       s.period_label,
       s.opname_date,
       s.status AS session_status,
       w.id AS warehouse_id,
       w.name AS warehouse_name,
       wa.id AS area_id,
       wa.name AS area_name,
       op.name AS pic_operator_name,
       app.name AS approved_by_name,
       s.approved_at,
       i.id AS item_id,
       i.item_code,
       i.barcode,
       i.name AS item_name,
       COALESCE(i.classification, CASE
         WHEN i.item_code LIKE 'RM-%' THEN 'RM'
         WHEN i.item_code LIKE 'WIP-%' THEN 'WIP'
         WHEN i.item_code LIKE 'FG-%' THEN 'FG'
         WHEN i.item_code LIKE 'NG-%' THEN 'NG'
         ELSE 'RM'
       END) AS classification,
       COALESCE(i.variant, '-') AS variant,
       u.code AS unit_code,
       u.name AS unit_name,
       oi.system_qty,
       oi.physical_qty,
       oi.discrepancy_qty,
       oi.status AS item_status,
       oi.notes AS item_notes,
       oi.checked_at
     FROM stock_opname_items oi
     JOIN stock_opname_sessions s ON s.id = oi.session_id
     JOIN items i ON i.id = oi.item_id
     JOIN units u ON u.id = i.unit_id
     JOIN warehouses w ON w.id = s.warehouse_id
     LEFT JOIN warehouse_areas wa ON wa.id = oi.warehouse_area_id
     LEFT JOIN users op ON op.id = COALESCE(s.pic_operator_id, s.submitted_by)
     LEFT JOIN users app ON app.id = s.approved_by
     ${whereClause}
     ORDER BY s.opname_date DESC, oi.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const items = rows.map((r) => {
    let statusLabel = 'Belum Diperiksa';
    if (r.physical_qty !== null) {
      const diff = Number(r.discrepancy_qty || 0);
      if (diff === 0) statusLabel = 'Sesuai';
      else if (diff < 0) statusLabel = 'Kurang';
      else statusLabel = 'Lebih';
    }

    return {
      id: r.opname_item_id,
      session_id: r.session_id,
      session_code: r.session_code,
      session_title: r.session_title,
      period_label: r.period_label || '-',
      opname_date: r.opname_date,
      session_status: r.session_status,
      warehouse_id: r.warehouse_id,
      warehouse_name: r.warehouse_name,
      area_id: r.area_id,
      area_name: r.area_name || '-',
      pic_operator: r.pic_operator_name || 'Rizki Pratama',
      approved_by: r.approved_by_name || (r.session_status === 'approved' ? 'Pimpinan ACM' : '-'),
      approved_at: r.approved_at || null,
      item_id: r.item_id,
      item_code: r.item_code,
      barcode: r.barcode || '-',
      item_name: r.item_name,
      classification: r.classification,
      variant: r.variant,
      unit: r.unit_code || 'pcs',
      system_qty: Number(r.system_qty),
      physical_qty: r.physical_qty !== null ? Number(r.physical_qty) : null,
      discrepancy_qty: r.discrepancy_qty !== null ? Number(r.discrepancy_qty) : null,
      status: statusLabel,
      notes: r.item_notes || '-',
      checked_at: r.checked_at
    };
  });

  return {
    summary: {
      total: Number(sumRow ? sumRow.total_items : 0),
      sesuai: Number(sumRow ? sumRow.sesuai : 0),
      kurang: Number(sumRow ? sumRow.kurang : 0),
      lebih: Number(sumRow ? sumRow.lebih : 0),
      total_selisih: Number(sumRow ? sumRow.total_selisih : 0),
      belum_diperiksa: Number(sumRow ? sumRow.belum_diperiksa : 0)
    },
    items,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / limit))
    }
  };
}

async function exportOpnameReportExcel(query = {}) {
  // Query all matching records up to 5000 rows
  const reportData = await getOpnameReport({ ...query, page: 1, limit: 5000 });
  const { items, summary } = reportData;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'O-Stock ACM';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Laporan Stock Opname', {
    views: [{ showGridLines: true }]
  });

  sheet.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'Kode Barang', key: 'item_code', width: 14 },
    { header: 'Nama Barang', key: 'item_name', width: 28 },
    { header: 'Klasifikasi', key: 'classification', width: 12 },
    { header: 'Varian', key: 'variant', width: 10 },
    { header: 'Gudang', key: 'warehouse_name', width: 20 },
    { header: 'Area / Rak', key: 'area_name', width: 16 },
    { header: 'Satuan', key: 'unit', width: 10 },
    { header: 'Stok Sistem', key: 'system_qty', width: 14 },
    { header: 'Stok Fisik', key: 'physical_qty', width: 14 },
    { header: 'Selisih', key: 'discrepancy_qty', width: 12 },
    { header: 'Status Stok', key: 'status', width: 15 },
    { header: 'Kegiatan Opname', key: 'session_title', width: 25 },
    { header: 'PIC Operator', key: 'pic_operator', width: 18 },
    { header: 'Status Approval', key: 'session_status', width: 16 },
    { header: 'Penyetuju (Pimpinan)', key: 'approved_by', width: 20 },
    { header: 'Catatan', key: 'notes', width: 30 }
  ];

  // Header styling
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' }
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 26;

  items.forEach((item, idx) => {
    const row = sheet.addRow({
      no: idx + 1,
      item_code: item.item_code,
      item_name: item.item_name,
      classification: item.classification,
      variant: item.variant,
      warehouse_name: item.warehouse_name,
      area_name: item.area_name,
      unit: item.unit,
      system_qty: item.system_qty,
      physical_qty: item.physical_qty !== null ? item.physical_qty : '-',
      discrepancy_qty: item.discrepancy_qty !== null ? item.discrepancy_qty : '-',
      status: item.status,
      session_title: item.session_title,
      pic_operator: item.pic_operator,
      session_status: item.session_status,
      approved_by: item.approved_by,
      notes: item.notes
    });

    row.alignment = { vertical: 'middle' };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `Laporan_Stock_Opname_ACM_${new Date().toISOString().slice(0, 10)}.xlsx`;

  return { filename, buffer };
}

module.exports = {
  getOpnameReport,
  exportOpnameReportExcel
};
