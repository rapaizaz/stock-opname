/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - HEALTH CHECK CONTROLLER
 * Distinguishes Express server runtime state from MySQL database connectivity.
 * =============================================================================
 */

const db = require('../config/database');
const { envConfig } = require('../config/env');

async function getHealth(req, res, next) {
  try {
    const dbStatus = await db.testConnection();
    const serverInfo = {
      status: 'running',
      environment: envConfig.nodeEnv,
      uptimeSeconds: Math.floor(process.uptime())
    };

    if (dbStatus.connected) {
      return res.status(200).json({
        success: true,
        service: 'O-Stock ACM API',
        message: 'ACM Backend is running',
        server: serverInfo,
        database: 'connected',
        databaseDetails: {
          status: 'connected',
          name: envConfig.db.name
        },
        timestamp: new Date().toISOString()
      });
    }

    // Server is running, but MySQL connection is unavailable -> 503
    return res.status(503).json({
      success: false,
      service: 'O-Stock ACM API',
      message: 'ACM Backend is running, but database connection failed',
      server: serverInfo,
      database: 'disconnected',
      error: dbStatus.error,
      code: dbStatus.code,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getHealth
};
