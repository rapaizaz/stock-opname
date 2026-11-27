/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DATABASE CONFIGURATION
 * MySQL Connection Pool using mysql2/promise
 * =============================================================================
 */

const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const path = require('path');

// Ensure environment variables are loaded
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT, 10) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'acm_authentication',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0
};

// Create the connection pool
const pool = mysql.createPool(dbConfig);

/**
 * Test the database connectivity
 * @returns {Promise<{connected: boolean, error?: string, code?: string}>}
 */
async function testConnection() {
  try {
    const connection = await pool.getConnection();
    try {
      await connection.query('SELECT 1 + 1 AS health_check');
      return { connected: true };
    } finally {
      connection.release();
    }
  } catch (error) {
    return {
      connected: false,
      error: error.message,
      code: error.code || 'UNKNOWN_ERROR'
    };
  }
}

module.exports = {
  pool,
  testConnection,
  dbConfig: {
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    database: dbConfig.database
  }
};

