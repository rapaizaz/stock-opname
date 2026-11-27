/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - EMAIL DELIVERY SERVICE (PHASE 02.7)
 * Sends transactional OTP emails using Nodemailer + SMTP environment variables.
 * Never fakes email delivery when SMTP credentials are absent.
 * =============================================================================
 */

const nodemailer = require('nodemailer');
const { envConfig } = require('../config/env');
const { createServiceError } = require('../utils/serviceHelpers');

let cachedTransporter = null;
let testTransporterOverride = null;

function isSmtpConfigured() {
  if (process.env.NODE_ENV === 'test' && testTransporterOverride) {
    return true;
  }
  const { host, user, pass } = envConfig.smtp;
  return Boolean(host && user && pass);
}

/**
 * Strictly gated test hook for automated integration verification without
 * live external SMTP credentials. Rejected outside NODE_ENV=test.
 */
function setTransporterForTesting(customTransport) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Test mail transporter override is strictly forbidden outside NODE_ENV=test.');
  }
  testTransporterOverride = customTransport || null;
}

function getTransporter() {
  if (process.env.NODE_ENV === 'test' && testTransporterOverride) {
    return testTransporterOverride;
  }

  if (!isSmtpConfigured()) {
    throw createServiceError(
      'Layanan email SMTP belum dikonfigurasi pada server. Hubungi Administrator sistem untuk mengatur SMTP_HOST, SMTP_USER, dan SMTP_PASS.',
      503,
      'SMTP_NOT_CONFIGURED'
    );
  }

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: envConfig.smtp.host,
      port: envConfig.smtp.port,
      secure: envConfig.smtp.secure,
      auth: {
        user: envConfig.smtp.user,
        pass: envConfig.smtp.pass
      }
    });
  }

  return cachedTransporter;
}

async function sendPasswordResetOtpEmail({ toEmail, recipientName, otpCode, expiresInSeconds }) {
  const transporter = getTransporter();
  const minutes = Math.max(1, Math.ceil((Number(expiresInSeconds) || 300) / 60));
  const safeName = String(recipientName || 'Pengguna').replace(/[<>]/g, '');

  const subject = '[O-Stock ACM] Kode Verifikasi Reset Password';
  const text = [
    `Halo ${safeName},`,
    '',
    'Kami menerima permintaan untuk mereset password akun O-Stock ACM Anda.',
    `Kode OTP Anda adalah: ${otpCode}`,
    '',
    `Kode ini berlaku selama ${minutes} menit dan hanya dapat digunakan satu kali.`,
    'Jangan bagikan kode ini kepada siapa pun termasuk pihak IT atau admin.',
    'Jika Anda tidak meminta reset password, abaikan email ini.',
    '',
    'PT Aditya Creatives Manufacturing — O-Stock System'
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0F172A; max-width: 520px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 10px; padding: 24px;">
      <h2 style="margin: 0 0 12px; color: #0B192C;">Verifikasi Reset Password O-Stock</h2>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">Halo <strong>${safeName}</strong>,</p>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">Gunakan kode OTP 6 digit berikut untuk melanjutkan reset password akun Anda:</p>
      <div style="margin: 20px 0; padding: 16px; background: #F1F5F9; border-radius: 8px; text-align: center; letter-spacing: 8px; font-size: 28px; font-weight: 700; color: #0066FF;">
        ${otpCode}
      </div>
      <p style="font-size: 13px; color: #475569; line-height: 1.5;">
        Kode berlaku selama <strong>${minutes} menit</strong> dan hanya dapat dipakai satu kali. Demi keamanan, jangan pernah membagikan kode ini kepada siapa pun.
      </p>
      <p style="font-size: 12px; color: #94A3B8; margin-top: 20px;">
        PT Aditya Creatives Manufacturing &mdash; Integrated Inventory &amp; Stocktaking System
      </p>
    </div>
  `;

  return transporter.sendMail({
    from: envConfig.smtp.from,
    to: toEmail,
    subject,
    text,
    html
  });
}

async function sendEmailChangeVerificationEmail({ toEmail, recipientName, otpCode, expiresInSeconds }) {
  const transporter = getTransporter();
  const minutes = Math.max(1, Math.ceil((Number(expiresInSeconds) || 600) / 60));
  const safeName = String(recipientName || 'Pengguna').replace(/[<>]/g, '');

  const subject = '[O-Stock ACM] Verifikasi Perubahan Email Akun';
  const text = [
    `Halo ${safeName},`,
    '',
    'Kami menerima permintaan untuk mengubah alamat email login akun O-Stock ACM Anda ke alamat ini.',
    `Kode Verifikasi Email Anda adalah: ${otpCode}`,
    '',
    `Kode ini berlaku selama ${minutes} menit dan hanya dapat digunakan satu kali.`,
    'Jika Anda tidak meminta perubahan email ini, abaikan pesan ini dan segera ganti password akun Anda.',
    '',
    'PT Aditya Creatives Manufacturing — O-Stock System'
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0F172A; max-width: 520px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 10px; padding: 24px;">
      <h2 style="margin: 0 0 12px; color: #0B192C;">Verifikasi Email Baru O-Stock</h2>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">Halo <strong>${safeName}</strong>,</p>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">Masukkan kode verifikasi 6 digit berikut untuk mengonfirmasi perubahan email akun Anda:</p>
      <div style="margin: 20px 0; padding: 16px; background: #F1F5F9; border-radius: 8px; text-align: center; letter-spacing: 8px; font-size: 28px; font-weight: 700; color: #0066FF;">
        ${otpCode}
      </div>
      <p style="font-size: 13px; color: #475569; line-height: 1.5;">
        Kode berlaku selama <strong>${minutes} menit</strong>. Jika Anda tidak merasa melakukan permintaan ini, segera hubungi Administrator.
      </p>
      <p style="font-size: 12px; color: #94A3B8; margin-top: 20px;">
        PT Aditya Creatives Manufacturing &mdash; Integrated Inventory &amp; Stocktaking System
      </p>
    </div>
  `;

  return transporter.sendMail({
    from: envConfig.smtp.from,
    to: toEmail,
    subject,
    text,
    html
  });
}

module.exports = {
  isSmtpConfigured,
  setTransporterForTesting,
  sendPasswordResetOtpEmail,
  sendEmailChangeVerificationEmail
};

