/**
 * =============================================================================
 * Seed Test Users for Phase 3 Authentication Verification
 * =============================================================================
 */

const { pool } = require('../config/database');
const authService = require('../services/authService');

async function seed() {
  console.log('Seeding test users for authentication verification...');

  // 1. Regular active user
  const regular = await authService.findUserByUsernameOrEmail('john.doe');
  if (!regular) {
    await authService.createUser({
      name: 'John Doe',
      username: 'john.doe',
      email: 'john.doe@adityacreatives.co.id',
      password: 'Password123!',
      role: 'user',
      is_active: 1
    });
    console.log('[OK] Seeded regular active user: john.doe / Password123!');
  } else {
    console.log('[EXISTS] User john.doe already exists.');
  }

  // 2. Inactive user (is_active = 0)
  const inactive = await authService.findUserByUsernameOrEmail('inactive.user');
  if (!inactive) {
    await authService.createUser({
      name: 'Inactive Staff',
      username: 'inactive.user',
      email: 'inactive@adityacreatives.co.id',
      password: 'Password123!',
      role: 'user',
      is_active: 0
    });
    console.log('[OK] Seeded inactive user: inactive.user / Password123! (is_active: 0)');
  } else {
    console.log('[EXISTS] User inactive.user already exists.');
  }

  await pool.end();
  console.log('Seeding complete.');
}

seed().catch(err => {
  console.error('Seeding error:', err);
  process.exit(1);
});

