/**
 * ============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - CONTACT YOUR ADMINISTRATOR
 * ============================================================================
 * 
 * IMPORTANT NOTICE:
 * This script is a FRONTEND-ONLY SIMULATION for UI demonstration and user testing.
 * It is NOT connected to any backend, database, or real email service.
 * 
 * Features:
 * - Real-time and submit validation for Name, Email, and Message textarea
 * - Email format verification regex
 * - Button loading state animation
 * - Accessible field errors and toast notification feedback
 * ============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const form = document.getElementById('contactAdminForm');
  const nameInput = document.getElementById('nameInput');
  const emailInput = document.getElementById('emailInput');
  const messageInput = document.getElementById('messageInput');

  const nameGroup = document.getElementById('nameGroup');
  const emailGroup = document.getElementById('emailGroup');
  const messageGroup = document.getElementById('messageGroup');

  const nameError = document.getElementById('nameError');
  const emailError = document.getElementById('emailError');
  const messageError = document.getElementById('messageError');

  const sendBtn = document.getElementById('sendMessageBtn');
  const toastContainer = document.getElementById('toastContainer');

  // Email format regex
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // ---------------------------------------------------------------------------
  // 1. Live Error Clearing on Input
  // ---------------------------------------------------------------------------
  nameInput.addEventListener('input', () => clearFieldError(nameGroup, nameError));
  emailInput.addEventListener('input', () => clearFieldError(emailGroup, emailError));
  messageInput.addEventListener('input', () => clearFieldError(messageGroup, messageError));

  function setFieldError(group, errorElem, message) {
    group.classList.add('has-error');
    errorElem.textContent = message;
    errorElem.style.display = 'block';
  }

  function clearFieldError(group, errorElem) {
    group.classList.remove('has-error');
    errorElem.textContent = '';
    errorElem.style.display = 'none';
  }

  function clearAllErrors() {
    clearFieldError(nameGroup, nameError);
    clearFieldError(emailGroup, emailError);
    clearFieldError(messageGroup, messageError);
  }

  // ---------------------------------------------------------------------------
  // 2. Form Submission & Validation (Frontend Simulation)
  // ---------------------------------------------------------------------------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearAllErrors();

    const nameVal = nameInput.value.trim();
    const emailVal = emailInput.value.trim();
    const messageVal = messageInput.value.trim();

    let hasError = false;
    let firstErrorField = null;

    // Validate Name
    if (!nameVal) {
      setFieldError(nameGroup, nameError, 'Harap masukkan nama lengkap Anda.');
      hasError = true;
      if (!firstErrorField) firstErrorField = nameInput;
    } else if (nameVal.length < 2) {
      setFieldError(nameGroup, nameError, 'Nama minimal harus terdiri dari 2 karakter.');
      hasError = true;
      if (!firstErrorField) firstErrorField = nameInput;
    }

    // Validate Email
    if (!emailVal) {
      setFieldError(emailGroup, emailError, 'Harap masukkan alamat email Anda.');
      hasError = true;
      if (!firstErrorField) firstErrorField = emailInput;
    } else if (!EMAIL_REGEX.test(emailVal)) {
      setFieldError(emailGroup, emailError, 'Format email tidak valid (contoh: user@company.com).');
      hasError = true;
      if (!firstErrorField) firstErrorField = emailInput;
    }

    // Validate Message
    if (!messageVal) {
      setFieldError(messageGroup, messageError, 'Harap tuliskan kendala atau pesan Anda.');
      hasError = true;
      if (!firstErrorField) firstErrorField = messageInput;
    } else if (messageVal.length < 5) {
      setFieldError(messageGroup, messageError, 'Pesan terlalu singkat (minimal 5 karakter).');
      hasError = true;
      if (!firstErrorField) firstErrorField = messageInput;
    }

    // If there is any validation error, focus the first error field
    if (hasError) {
      if (firstErrorField) firstErrorField.focus();
      showToast('Harap lengkapi semua bidang dengan benar.', 'error', 3000);
      return;
    }

    // -------------------------------------------------------------------------
    // 3. Simulated Async Transmission
    // -------------------------------------------------------------------------
    sendBtn.classList.add('is-loading');
    sendBtn.disabled = true;

    // Frontend simulation timer (simulating API response time)
    setTimeout(() => {
      sendBtn.classList.remove('is-loading');
      sendBtn.disabled = false;

      // Show success notification
      showToast('Pesan berhasil dikirimkan ke Administrator! Tim kami akan segera menghubungi Anda.', 'success', 5000);

      // Reset form fields
      form.reset();
      clearAllErrors();
    }, 900);
  });

  // ---------------------------------------------------------------------------
  // 4. Toast Notification Utility
  // ---------------------------------------------------------------------------
  function showToast(message, type = 'info', duration = 3500) {
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let iconSvg = '';
    if (type === 'success') {
      iconSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 6L9 17l-5-5"/></svg>';
    } else if (type === 'error') {
      iconSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
    } else {
      iconSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
    }

    toast.innerHTML = `
      <span class="toast-icon">${iconSvg}</span>
      <span class="toast-message">${escapeHtml(message)}</span>
      <button type="button" class="toast-close" aria-label="Tutup notifikasi">&times;</button>
    `;

    toastContainer.appendChild(toast);

    toast.querySelector('.toast-close').addEventListener('click', () => {
      dismissToast(toast);
    });

    setTimeout(() => {
      dismissToast(toast);
    }, duration);
  }

  function dismissToast(toast) {
    toast.classList.add('toast-fadeout');
    toast.addEventListener('animationend', () => {
      if (toast.parentElement) toast.parentElement.removeChild(toast);
    });
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
});

