/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - API FOUNDATION ROUTES
 * Health, Foundation Diagnostics, Protected Overview & Error Verification
 * =============================================================================
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { getSafeConfigSummary } = require('../config/env');
const healthController = require('../controllers/healthController');
const itemController = require('../controllers/itemController');
const opnameApprovalController = require('../controllers/opnameApprovalController');
const { requireAuth, requireRole } = require('../middleware/authMiddleware');
const { successResponse } = require('../utils/response');

// Health check endpoint (distinguishes server and MySQL connectivity)
router.get('/health', healthController.getHealth);

// Phase 01 Foundation Architecture & Migration Readiness Check (non-sensitive)
router.get('/foundation', async (req, res, next) => {
  try {
    const [tablesRows] = await pool.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE()
       ORDER BY TABLE_NAME ASC`
    );

    return successResponse(res, 'O-Stock ACM Backend Foundation ready', {
      phase: '01-backend-foundation',
      config: getSafeConfigSummary(),
      tables: tablesRows.map((row) => row.TABLE_NAME),
      mountedModules: {
        auth: '/api/auth',
        users: '/api/users',
        profile: '/api/profile',
        health: '/api/health'
      },
      plannedModules: [
        '/api/dashboard',
        '/api/warehouses',
        '/api/categories',
        '/api/units',
        '/api/items',
        '/api/opname',
        '/api/reports'
      ]
    });
  } catch (error) {
    return next(error);
  }
});

// Reference master lookups for authenticated users
router.get('/categories', requireAuth, itemController.getCategories);
router.get('/units', requireAuth, itemController.getUnits);
router.get('/stock-opname/eligible-operators', requireAuth, requireRole(['operator']), opnameApprovalController.listOperators);

// Protected operational endpoint (live database metrics per user role)
router.get('/dashboard/overview', requireAuth, async (req, res, next) => {
  try {
    const user = req.user;
    const role = (user && user.role) ? user.role.toLowerCase() : 'user';

    const [[itemStats]] = await pool.query(
      'SELECT COUNT(*) AS total_items FROM items WHERE is_active = 1'
    );
    const [[sessionStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total_sessions,
        SUM(CASE WHEN status IN ('draft', 'in_progress', 'berjalan') THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status IN ('pending_approval', 'submitted') THEN 1 ELSE 0 END) AS pending_approval,
        SUM(CASE WHEN status IN ('approved', 'selesai') THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status IN ('rejected', 'ditolak') THEN 1 ELSE 0 END) AS rejected
      FROM stock_opname_sessions
    `);

    const [[checkedStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total_checked,
        SUM(CASE WHEN discrepancy_qty = 0 THEN 1 ELSE 0 END) AS stok_sesuai,
        SUM(CASE WHEN discrepancy_qty > 0 THEN 1 ELSE 0 END) AS stok_lebih,
        SUM(CASE WHEN discrepancy_qty < 0 THEN 1 ELSE 0 END) AS stok_kurang,
        SUM(CASE WHEN discrepancy_qty <> 0 THEN 1 ELSE 0 END) AS stok_selisih
      FROM stock_opname_items
      WHERE physical_qty IS NOT NULL
    `);

    const [recentActivities] = await pool.query(`
      SELECT s.id, s.session_code, s.title, s.opname_date, s.status,
             w.name AS warehouse_name, u.name AS pic_operator
      FROM stock_opname_sessions s
      JOIN warehouses w ON w.id = s.warehouse_id
      LEFT JOIN users u ON u.id = COALESCE(s.pic_operator_id, s.submitted_by)
      ORDER BY s.updated_at DESC
      LIMIT 5
    `);

    let assignedCount = 0;
    if (role === 'operator' && user && user.id) {
      const [[assignRow]] = await pool.query(`
        SELECT COUNT(DISTINCT s.id) AS total_assigned
        FROM stock_opname_sessions s
        LEFT JOIN stock_opname_session_members sm ON sm.session_id = s.id
        WHERE s.pic_operator_id = ? OR sm.user_id = ?
      `, [user.id, user.id]);
      assignedCount = Number(assignRow ? assignRow.total_assigned : 0);
    }

    const totalBarang = Number(itemStats ? itemStats.total_items : 0);
    const stokSesuai = Number(checkedStats ? checkedStats.stok_sesuai : 0);
    const stokLebih = Number(checkedStats ? checkedStats.stok_lebih : 0);
    const stokKurang = Number(checkedStats ? checkedStats.stok_kurang : 0);
    const stokSelisih = Number(checkedStats ? checkedStats.stok_selisih : 0);
    const prosesOpname = Number(sessionStats ? sessionStats.in_progress : 0);

    return successResponse(res, 'Dashboard overview ready', {
      user: req.user,
      kpis: {
        total_barang: totalBarang,
        stok_sesuai: stokSesuai,
        stok_lebih: stokLebih,
        stok_kurang: stokKurang,
        stok_selisih: stokSelisih,
        proses_opname: prosesOpname,
        pending_approval: Number(sessionStats ? sessionStats.pending_approval : 0),
        menunggu_persetujuan: Number(sessionStats ? sessionStats.pending_approval : 0)
      },
      metrics: {
        totalBarang,
        stokSesuai,
        stokSelisih,
        prosesOpname,
        totalKegiatan: Number(sessionStats ? sessionStats.total_sessions : 0),
        menungguPersetujuan: Number(sessionStats ? sessionStats.pending_approval : 0),
        kegiatanSelesai: Number(sessionStats ? sessionStats.approved : 0),
        kegiatanDitolak: Number(sessionStats ? sessionStats.rejected : 0),
        assignedToMe: assignedCount
      },
      recentActivities
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/dashboard/summary', requireAuth, async (req, res, next) => {
  try {
    const user = req.user;
    const role = (user && user.role) ? user.role.toLowerCase() : 'user';

    const [[itemStats]] = await pool.query('SELECT COUNT(*) AS total FROM items WHERE is_active = 1');
    const [[sessionStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('draft', 'in_progress', 'berjalan') THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status IN ('pending_approval', 'submitted') THEN 1 ELSE 0 END) AS pending_approval,
        SUM(CASE WHEN status IN ('approved', 'selesai') THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status IN ('rejected', 'ditolak') THEN 1 ELSE 0 END) AS rejected
      FROM stock_opname_sessions
    `);

    const [[itemCounts]] = await pool.query(`
      SELECT
        COUNT(*) AS examined,
        SUM(CASE WHEN discrepancy_qty = 0 THEN 1 ELSE 0 END) AS matched,
        SUM(CASE WHEN discrepancy_qty <> 0 THEN 1 ELSE 0 END) AS diff
      FROM stock_opname_items
      WHERE physical_qty IS NOT NULL
    `);

    const [recentSessions] = await pool.query(`
      SELECT s.id, s.session_code, s.title, s.opname_date, s.status,
             w.name AS warehouse_name, COALESCE(upic.name, usub.name) AS pic_operator
      FROM stock_opname_sessions s
      JOIN warehouses w ON w.id = s.warehouse_id
      LEFT JOIN users upic ON upic.id = s.pic_operator_id
      LEFT JOIN users usub ON usub.id = s.submitted_by
      ORDER BY s.updated_at DESC
      LIMIT 6
    `);

    // Classification distribution
    const [classRows] = await pool.query(`
      SELECT
        COALESCE(classification, 'RM') AS classification,
        COUNT(*) AS count
      FROM items
      WHERE is_active = 1
      GROUP BY classification
    `);

    return successResponse(res, 'Dashboard summary ready', {
      role,
      items: {
        total: Number(itemStats ? itemStats.total : 0),
        byClassification: classRows
      },
      sessions: {
        total: Number(sessionStats ? sessionStats.total : 0),
        in_progress: Number(sessionStats ? sessionStats.in_progress : 0),
        pending_approval: Number(sessionStats ? sessionStats.pending_approval : 0),
        approved: Number(sessionStats ? sessionStats.approved : 0),
        rejected: Number(sessionStats ? sessionStats.rejected : 0)
      },
      counts: {
        examined: Number(itemCounts ? itemCounts.examined : 0),
        matched: Number(itemCounts ? itemCounts.matched : 0),
        discrepancy: Number(itemCounts ? itemCounts.diff : 0)
      },
      recentSessions
    });
  } catch (error) {
    return next(error);
  }
});

// Internal test-error endpoint (for testing error handling middleware)
if (process.env.NODE_ENV !== 'production') {
  router.get('/test-error', (req, res, next) => {
    next(new Error('Test error for middleware verification'));
  });
}

module.exports = router;
