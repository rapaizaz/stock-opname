/**
 * ============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ENTER YOUR CODE (OTP VERIFICATION)
 * Real Backend Integration via /api/auth/verify-reset-otp & resend-reset-otp
 * ============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  const COUNTDOWN_INITIAL_SECONDS = 60;
  const API = window.OSTOCK_API_CONFIG;

  // DOM Elements
  const form = document.getElementById('otpForm');
  const inputsWrapper = document.getElementById('otpInputsWrapper');
  const otpInputs = Array.from(document.querySelectorAll('.otp-input'));
  const otpError = document.getElementById('otpError');
  const resendBtn = document.getElementById('resendCodeBtn');
  const countdownDisplay = document.getElementById('countdownDisplay');
  const verifyBtn = document.getElementById('verifyBtn');
  const toastContainer = document.getElementById('toastContainer');

  let countdownTimer = null;
  let remainingSeconds = COUNTDOWN_INITIAL_SECONDS;
  let resetEmail = '';

  // ---------------------------------------------------------------------------
  // 1. Initial State, Reset Email Check & Auto Focus
  // ---------------------------------------------------------------------------
  try {
    resetEmail = (sessionStorage.getItem('resetEmail') || '').trim();
    if (!resetEmail) {
      window.location.replace('forgot-password.html');
      return;
    }

    const maskedEl = document.querySelector('.masked-email');
    if (maskedEl) {
      const atIdx = resetEmail.indexOf('@');
      if (atIdx > 0) {
        const userPart = resetEmail.slice(0, atIdx);
        const domainPart = resetEmail.slice(atIdx);
        const firstChar = userPart.charAt(0).toUpperCase();
        const maskedUser = firstChar + '*'.repeat(Math.max(userPart.length - 1, 5));
        maskedEl.textContent = maskedUser + domainPart;
      } else {
        maskedEl.textContent = resetEmail;
      }
    }
  } catch (_e) {
    // Ignore storage access errors in restricted modes
  }

  if (otpInputs.length > 0) {
    // Focus first input automatically on load
    setTimeout(() => {
      otpInputs[0].focus();
      otpInputs[0].select();
    }, 100);
  }

  // ---------------------------------------------------------------------------
  // 2. OTP Input Handling (Digits, Advance, Backspace, Arrows)
  // ---------------------------------------------------------------------------
  otpInputs.forEach((input, index) => {
    // Handle keydown for Backspace, Arrow keys, Delete
    input.addEventListener('keydown', (e) => {
      clearError();

      if (e.key === 'Backspace') {
        if (!input.value && index > 0) {
          // If current input is empty, move to previous and clear it
          e.preventDefault();
          otpInputs[index - 1].value = '';
          otpInputs[index - 1].focus();
        } else {
          // Current input has value, clear it
          input.value = '';
        }
        return;
      }

      if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault();
        otpInputs[index - 1].focus();
        otpInputs[index - 1].select();
        return;
      }

      if (e.key === 'ArrowRight' && index < otpInputs.length - 1) {
        e.preventDefault();
        otpInputs[index + 1].focus();
        otpInputs[index + 1].select();
        return;
      }

      // Allow control keys: Tab, Escape, Enter, Ctrl/Cmd shortcuts
      if (
        e.key === 'Tab' ||
        e.key === 'Enter' ||
        e.key === 'Escape' ||
        e.ctrlKey ||
        e.metaKey
      ) {
        return;
      }

      // If user types a single digit (0-9)
      if (/^[0-9]$/.test(e.key)) {
        // Prevent default only if input is already filled to replace it cleanly
        e.preventDefault();
        input.value = e.key;
        input.classList.remove('is-invalid');

        // Advance to next input if available
        if (index < otpInputs.length - 1) {
          otpInputs[index + 1].focus();
          otpInputs[index + 1].select();
        } else {
          // Last input filled: check if all complete
          checkCompleteAndSubmitIfDesired();
        }
        return;
      }

      // Reject non-numeric keys (letters, symbols)
      if (e.key.length === 1 && !/^[0-9]$/.test(e.key)) {
        e.preventDefault();
      }
    });

    // Handle input event as fallback (for mobile virtual keyboards, autocorrect)
    input.addEventListener('input', (e) => {
      clearError();
      const val = input.value.replace(/\D/g, ''); // strip non-digits

      if (val.length === 0) {
        input.value = '';
        return;
      }

      if (val.length === 1) {
        input.value = val;
        if (index < otpInputs.length - 1) {
          otpInputs[index + 1].focus();
          otpInputs[index + 1].select();
        } else {
          checkCompleteAndSubmitIfDesired();
        }
      } else if (val.length > 1) {
        // If multiple digits were somehow entered in a single input
        handlePastedDigits(val, index);
      }
    });

    // Select all content on click / focus
    input.addEventListener('focus', () => {
      input.select();
    });

    // Handle Paste event on any box
    input.addEventListener('paste', (e) => {
      e.preventDefault();
      clearError();
      const pasteData = (e.clipboardData || window.clipboardData).getData('text');
      const digitsOnly = pasteData.replace(/\D/g, '');
      if (digitsOnly.length > 0) {
        handlePastedDigits(digitsOnly, 0); // Always distribute from beginning or current box
      }
    });
  });

  /**
   * Distribute pasted digits across the 6 boxes
   */
  function handlePastedDigits(digitsStr, startIndex = 0) {
    const chars = digitsStr.split('');
    let targetIndex = startIndex;

    for (let i = 0; i < chars.length && targetIndex < otpInputs.length; i++) {
      otpInputs[targetIndex].value = chars[i];
      otpInputs[targetIndex].classList.remove('is-invalid');
      targetIndex++;
    }

    // Focus the next empty box, or the last box if all are filled
    const nextEmptyIndex = otpInputs.findIndex(inp => !inp.value);
    if (nextEmptyIndex !== -1) {
      otpInputs[nextEmptyIndex].focus();
    } else {
      otpInputs[otpInputs.length - 1].focus();
      showToast('Kode berhasil ditempel dari clipboard', 'info', 2000);
    }
  }

  /**
   * Optional helper to highlight completed inputs
   */
  function checkCompleteAndSubmitIfDesired() {
    const code = getEnteredCode();
    if (code.length === 6) {
      // All 6 digits filled
      clearError();
    }
  }

  /**
   * Get the combined 6-digit code string from all inputs
   */
  function getEnteredCode() {
    return otpInputs.map(inp => inp.value.trim()).join('');
  }

  // ---------------------------------------------------------------------------
  // 3. Countdown Timer & Resend Code Logic
  // ---------------------------------------------------------------------------
  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `(${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')})`;
  }

  function startCountdown(initialSec = COUNTDOWN_INITIAL_SECONDS) {
    if (countdownTimer) {
      clearInterval(countdownTimer);
    }

    remainingSeconds = Math.max(1, Number(initialSec) || COUNTDOWN_INITIAL_SECONDS);
    resendBtn.disabled = true;
    resendBtn.classList.add('is-disabled');
    countdownDisplay.textContent = formatTime(remainingSeconds - 1);
    countdownDisplay.style.display = 'inline';

    countdownTimer = setInterval(() => {
      remainingSeconds--;

      if (remainingSeconds > 0) {
        countdownDisplay.textContent = formatTime(remainingSeconds - 1);
      } else {
        clearInterval(countdownTimer);
        countdownTimer = null;
        remainingSeconds = 0;
        resendBtn.disabled = false;
        resendBtn.classList.remove('is-disabled');
        countdownDisplay.textContent = '';
        showToast('Anda sekarang dapat meminta kode OTP baru jika belum menerimanya.', 'info', 3000);
      }
    }, 1000);
  }

  startCountdown(COUNTDOWN_INITIAL_SECONDS);

  // Handle Resend Code Click (Real API)
  resendBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    if (resendBtn.disabled) return;
    if (!API || typeof API.apiFetch !== 'function') {
      showError('Konfigurasi API tidak tersedia.');
      return;
    }

    resendBtn.disabled = true;
    resendBtn.classList.add('is-loading');

    try {
      const res = await API.apiFetch(API.ENDPOINTS.auth.resendResetOtp, {
        method: 'POST',
        includeCsrf: false,
        body: { email: resetEmail }
      });

      if (!res.ok || !res.data || !res.data.success) {
        const msg = (res.data && res.data.message) || 'Gagal mengirim ulang kode OTP.';
        showError(msg);
        showToast(msg, 'error', 4000);
        if (res.data && res.data.retryAfterSeconds) {
          startCountdown(res.data.retryAfterSeconds);
        } else {
          resendBtn.disabled = false;
        }
        return;
      }

      showToast(res.data.message || 'Permintaan kirim ulang kode OTP diproses.', 'success', 4000);
      otpInputs.forEach((inp) => {
        inp.value = '';
        inp.classList.remove('is-invalid', 'is-valid');
      });
      clearError();
      if (otpInputs[0]) otpInputs[0].focus();
      startCountdown(res.data.cooldownSeconds || COUNTDOWN_INITIAL_SECONDS);
    } catch (err) {
      showError(err.message || 'Terjadi kesalahan jaringan saat mengirim ulang OTP.');
      resendBtn.disabled = false;
    } finally {
      resendBtn.classList.remove('is-loading');
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Form Submission & OTP Verification (Real API)
  // ---------------------------------------------------------------------------
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = getEnteredCode();

    if (code.length < 6) {
      showError('Harap masukkan 6 digit kode konfirmasi secara lengkap.');
      shakeInputs();
      const firstEmpty = otpInputs.find((inp) => !inp.value);
      if (firstEmpty) firstEmpty.focus();
      return;
    }

    if (!API || typeof API.apiFetch !== 'function') {
      showError('Konfigurasi API tidak tersedia.');
      return;
    }

    setVerifyLoading(true);
    clearError();

    try {
      const res = await API.apiFetch(API.ENDPOINTS.auth.verifyResetOtp, {
        method: 'POST',
        includeCsrf: false,
        body: { email: resetEmail, otp: code }
      });

      if (!res.ok || !res.data || !res.data.success || !res.data.resetToken) {
        const msg = (res.data && res.data.message) || 'Kode OTP tidak valid atau sudah kedaluwarsa.';
        showError(msg);
        shakeInputs();
        otpInputs.forEach((inp) => inp.classList.add('is-invalid'));
        showToast(msg, 'error', 3500);
        if (otpInputs[0]) {
          otpInputs[0].focus();
          otpInputs[0].select();
        }
        return;
      }

      sessionStorage.setItem('resetToken', res.data.resetToken);
      otpInputs.forEach((inp) => {
        inp.classList.remove('is-invalid');
        inp.classList.add('is-valid');
      });

      showToast(res.data.message || 'Verifikasi Berhasil! Mengalihkan ke pembuatan password baru...', 'success', 3000);
      setTimeout(() => {
        window.location.href = 'create-new-password.html';
      }, 900);
    } catch (err) {
      const msg = err.message || 'Gagal menghubungi server untuk verifikasi OTP.';
      showError(msg);
      showToast(msg, 'error', 3500);
    } finally {
      setVerifyLoading(false);
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Helper Functions (UI States, Toasts, Shake)
  // ---------------------------------------------------------------------------
  function showError(msg) {
    otpError.textContent = msg;
    otpError.style.display = 'block';
  }

  function clearError() {
    otpError.textContent = '';
    otpError.style.display = 'none';
    otpInputs.forEach(inp => inp.classList.remove('is-invalid'));
  }

  function shakeInputs() {
    inputsWrapper.classList.remove('shake');
    // Force DOM reflow to allow repeating animation
    void inputsWrapper.offsetWidth;
    inputsWrapper.classList.add('shake');
  }

  function setVerifyLoading(isLoading) {
    if (isLoading) {
      verifyBtn.classList.add('is-loading');
      verifyBtn.disabled = true;
    } else {
      verifyBtn.classList.remove('is-loading');
      verifyBtn.disabled = false;
    }
  }

  /**
   * Display toast notification
   */
  function showToast(message, type = 'info', duration = 3000) {
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    // Choose icon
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

    // Close button
    toast.querySelector('.toast-close').addEventListener('click', () => {
      dismissToast(toast);
    });

    // Auto dismiss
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

