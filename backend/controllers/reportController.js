/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - STOCK OPNAME REPORT CONTROLLER (PHASE 03)
 * =============================================================================
 */

const reportService = require('../services/reportService');
const { handleControllerError } = require('../utils/controllerHelpers');

async function index(req, res, next) {
  try {
    const result = await reportService.getOpnameReport(req.query || {});
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function exportExcel(req, res, next) {
  try {
    const { filename, buffer } = await reportService.exportOpnameReportExcel(req.query || {});
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(Buffer.from(buffer));
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  index,
  exportExcel
};
