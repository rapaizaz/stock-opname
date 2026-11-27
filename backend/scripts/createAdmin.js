/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - CREATE INITIAL ADMIN SCRIPT
 * Usage:
 *   node createAdmin.js --name "Admin ACM" --username "acm.admin" --email "admin@adityacreatives.co.id" --password "YourStrongPassword"
 * Or set environment variables:
 *   ADMIN_NAME, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD
 * Or run interactively:
 *   node createAdmin.js
 * =============================================================================
 */

const path = require('path');
const readline = require('readline');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const { pool } = require('../config/database');
const authService = require('../services/authService');

// Parse CLI flags
function parseArgs() {
  const args = process.argv.slice(2);
  const params = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2);
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
      params[key] = val;
    }
  }
  return params;
}

// Prompt terminal input if running interactively
function prompt(question, isPassword = false) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function run() {
  console.log('=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - ADMIN USER GENERATOR');
  console.log('=============================================================================\n');

  const args = parseArgs();

  let name = args.name || process.env.ADMIN_NAME;
  let username = args.username || process.env.ADMIN_USERNAME;
  let email = args.email || process.env.ADMIN_EMAIL;
  let password = args.password || process.env.ADMIN_PASSWORD;

  if (!name) name = await prompt('Enter Admin Full Name: ');
  if (!username) username = await prompt('Enter Admin Username: ');
  if (!email) email = await prompt('Enter Admin Email: ');
  if (!password) password = await prompt('Enter Admin Password (min. 8 characters): ');

  if (!name || !username || !email || !password) {
    console.error('\n[ERROR] All fields (name, username, email, password) are strictly required.');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('\n[ERROR] Password must be at least 8 characters long for security compliance.');
    process.exit(1);
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    console.error('\n[ERROR] Invalid email address format.');
    process.exit(1);
  }

  try {
    // Check if username or email already exists
    const existing = await authService.findUserByUsernameOrEmail(username);
    if (existing) {
      if (existing.username.toLowerCase() === username.toLowerCase()) {
        console.error(`\n[ERROR] Username '${username}' is already in use.`);
        process.exit(1);
      }
      if (existing.email.toLowerCase() === email.toLowerCase()) {
        console.error(`\n[ERROR] Email '${email}' is already in use.`);
        process.exit(1);
      }
    }

    const emailCheck = await authService.findUserByUsernameOrEmail(email);
    if (emailCheck) {
      console.error(`\n[ERROR] Email '${email}' is already registered.`);
      process.exit(1);
    }

    // Create the admin user
    const newAdmin = await authService.createUser({
      name,
      username,
      email,
      password,
      role: 'admin',
      is_active: 1
    });

    console.log('\n[SUCCESS] Administrator account successfully created!');
    console.log('-----------------------------------------------------------------------------');
    console.log(`ID       : ${newAdmin.id}`);
    console.log(`Name     : ${newAdmin.name}`);
    console.log(`Username : ${newAdmin.username}`);
    console.log(`Email    : ${newAdmin.email}`);
    console.log(`Role     : ${newAdmin.role}`);
    console.log(`Status   : Active (1)`);
    console.log('-----------------------------------------------------------------------------');
    console.log('Password has been securely hashed using bcrypt (cost factor 12).\n');

    process.exit(0);
  } catch (err) {
    console.error('\n[ERROR] Failed to create admin user:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

run();
