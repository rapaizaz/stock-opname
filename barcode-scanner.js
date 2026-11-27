/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - REUSABLE BARCODE SCANNER MODULE
 * Supports Camera Decoding (html5-qrcode), Multi-Camera Selection (Rear-First
 * on Mobile), USB/Bluetooth HID Keyboard Input, Manual Lookup, Deduplication &
 * Clean Stream Lifecycle Management.
 * =============================================================================
 */

(function (global) {
  'use strict';

  let instanceCounter = 0;

  function isMobileDevice() {
    const ua = String(navigator.userAgent || '');
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  }

  function getSupportedFormats() {
    const F = global.Html5QrcodeSupportedFormats;
    if (!F) return undefined;
    // Note: QR_CODE === 0, so filter strictly by number/definedness (not truthiness)
    const list = [
      F.CODE_128,
      F.CODE_39,
      F.EAN_13,
      F.EAN_8,
      F.UPC_A,
      F.QR_CODE
    ].filter((fmt) => typeof fmt === 'number');
    return list.length > 0 ? list : undefined;
  }

  function formatCameraDisplayLabel(cam, index) {
    const rawLabel = cam && cam.label ? String(cam.label).trim() : '';
    if (!rawLabel) {
      return `Kamera: Default (${index === 0 ? 'USB' : index + 1})`;
    }
    return `Kamera: ${rawLabel}`;
  }

  function pickPreferredCameraId(cameras, currentSelection) {
    if (!Array.isArray(cameras) || cameras.length === 0) return null;
    if (currentSelection && cameras.some((c) => c.id === currentSelection)) {
      return currentSelection;
    }
    if (isMobileDevice()) {
      const rear = cameras.find((c) =>
        /back|rear|environment|belakang/i.test(String(c.label || ''))
      );
      if (rear) return rear.id;
    }
    return cameras[0].id;
  }

  function mapCameraError(err) {
    const name = String((err && err.name) || '');
    const msg = String((err && err.message) || err || '');
    const combined = `${name} ${msg}`.toLowerCase();

    if (
      combined.includes('notallowederror') ||
      combined.includes('permissiondeniederror') ||
      combined.includes('permission denied') ||
      combined.includes('permission dismissed') ||
      combined.includes('not allowed')
    ) {
      return {
        title: 'Izin Kamera Ditolak',
        desc: 'Izinkan akses kamera pada pengaturan browser Anda, lalu klik Coba Lagi atau gunakan Input Manual.'
      };
    }

    if (
      combined.includes('notfounderror') ||
      combined.includes('devicesnotfounderror') ||
      combined.includes('no camera') ||
      combined.includes('requested device not found') ||
      combined.includes('could not start video source') ||
      combined.includes('notreadableerror')
    ) {
      if (combined.includes('notreadable') || combined.includes('could not start')) {
        return {
          title: 'Kamera Tidak Dapat Diakses',
          desc: 'Kamera mungkin sedang digunakan aplikasi lain. Tutup aplikasi tersebut atau gunakan Input Manual / scanner USB.'
        };
      }
      return {
        title: 'Kamera Tidak Ditemukan',
        desc: 'Perangkat kamera tidak terdeteksi. Hubungkan kamera USB atau gunakan tab Input Manual / scanner USB.'
      };
    }

    return {
      title: 'Kamera Tidak Tersedia',
      desc: 'Gagal mengakses kamera. Pastikan izin diberikan atau gunakan tab Input Manual / scanner USB.'
    };
  }

  class OStockBarcodeScanner {
    constructor(options = {}) {
      instanceCounter += 1;
      this.idPrefix = `osc_${instanceCounter}`;
      this.readerElementId = `${this.idPrefix}_reader`;

      this.container = options.container || null;
      this.embedded = Boolean(options.embedded);
      this.showCloseButton = options.showCloseButton !== false;
      this.submitLabel = options.submitLabel || 'Cari';
      this.manualHint =
        options.manualHint ||
        'Arahkan kursor ke kolom di bawah lalu scan dengan scanner USB/Bluetooth (Enter), atau ketik kode barcode.';
      this.dedupeCooldownMs = Number(options.dedupeCooldownMs) || 1200;

      this.onScan = typeof options.onScan === 'function' ? options.onScan : null;
      this.onClose = typeof options.onClose === 'function' ? options.onClose : null;
      this.onTabChange = typeof options.onTabChange === 'function' ? options.onTabChange : null;

      this.activeTab = options.initialTab === 'manual' ? 'manual' : 'camera';
      this.isMounted = false;
      this.isOpen = false;
      this.isProcessingResult = false;
      this.lastDecodedValue = '';
      this.lastDecodedAt = 0;

      this.cameras = [];
      this.selectedCameraId = null;
      this.qrInstance = null;
      this.isCameraRunning = false;
      this.cameraWanted = false;
      this.cameraSessionToken = 0;
      this.cameraMutex = Promise.resolve();
      this.trackedStreams = new Set();

      this.els = {};
      this.boundUnloadHandler = () => {
        this.forceStopTracksSync();
      };

      if (this.container) {
        this.mount(this.container);
      }
    }

    mount(containerEl) {
      if (!containerEl) return;
      this.container = containerEl;
      if (this.isMounted) return;

      containerEl.innerHTML = `
        <div class="scanner-panel ${this.embedded ? 'scanner-panel--embedded' : ''}" role="region" aria-label="Scanner Barcode">
          <div class="scanner-panel-header">
            <div class="scanner-tabs" role="tablist" aria-label="Metode Scan Barcode">
              <button type="button" class="scanner-tab-btn active" role="tab" aria-selected="true" id="${this.idPrefix}_tabCam" data-scanner-tab="camera">Scan Kamera</button>
              <button type="button" class="scanner-tab-btn" role="tab" aria-selected="false" id="${this.idPrefix}_tabManual" data-scanner-tab="manual">Input Manual</button>
            </div>
            ${
              this.showCloseButton
                ? `<button type="button" class="scanner-panel-close-btn" id="${this.idPrefix}_closeBtn" aria-label="Tutup panel scanner" title="Tutup">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                  </button>`
                : ''
            }
          </div>

          <div class="scanner-camera-pane" id="${this.idPrefix}_cameraPane" role="tabpanel" aria-labelledby="${this.idPrefix}_tabCam">
            <div class="scanner-viewport-box">
              <div class="scanner-reader-host" id="${this.readerElementId}"></div>
              <div class="scanner-guide-overlay" aria-hidden="true">
                <div class="scanner-guide-frame">
                  <span class="scanner-corner scanner-corner--tl"></span>
                  <span class="scanner-corner scanner-corner--tr"></span>
                  <span class="scanner-corner scanner-corner--bl"></span>
                  <span class="scanner-corner scanner-corner--br"></span>
                  <span class="scanner-laser-line"></span>
                </div>
              </div>
              <div class="scanner-state-overlay hidden" id="${this.idPrefix}_stateOverlay" role="status" aria-live="polite">
                <div class="scanner-state-title" id="${this.idPrefix}_stateTitle">Memulai kamera...</div>
                <div class="scanner-state-desc" id="${this.idPrefix}_stateDesc">Memeriksa perangkat kamera yang tersedia.</div>
                <div class="scanner-state-actions" id="${this.idPrefix}_stateActions">
                  <button type="button" class="scanner-state-btn" id="${this.idPrefix}_retryCamBtn">Coba Lagi</button>
                  <button type="button" class="scanner-state-btn scanner-state-btn--primary" id="${this.idPrefix}_switchManualBtn">Input Manual</button>
                </div>
              </div>
            </div>
            <p class="scanner-guide-hint">Arahkan barcode ke dalam kotak</p>
            <div class="scanner-controls-row">
              <div class="scanner-camera-select-wrap">
                <span class="scanner-camera-icon" aria-hidden="true">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                  </svg>
                </span>
                <select class="scanner-camera-select" id="${this.idPrefix}_cameraSelect" aria-label="Pilih kamera">
                  <option value="">Kamera: Default (USB)</option>
                </select>
              </div>
              <button type="button" class="scanner-refresh-btn" id="${this.idPrefix}_refreshCamBtn" aria-label="Muat ulang daftar kamera" title="Muat Ulang Kamera">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="23 4 23 10 17 10"></polyline>
                  <polyline points="1 20 1 14 7 14"></polyline>
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                </svg>
              </button>
            </div>
          </div>

          <div class="scanner-manual-pane" id="${this.idPrefix}_manualPane" role="tabpanel" aria-labelledby="${this.idPrefix}_tabManual" style="display: none;">
            <label for="${this.idPrefix}_manualInput" class="scanner-manual-label">Kode Barcode (Manual / Scanner USB)</label>
            <p class="scanner-manual-hint">${this.manualHint}</p>
            <form class="scanner-manual-form" id="${this.idPrefix}_manualForm" novalidate>
              <input type="text" class="scanner-manual-input" id="${this.idPrefix}_manualInput" placeholder="Scan atau ketik barcode..." maxlength="100" autocomplete="off">
              <button type="submit" class="scanner-manual-submit" id="${this.idPrefix}_manualSubmitBtn">${this.submitLabel}</button>
            </form>
            <div class="scanner-manual-error" id="${this.idPrefix}_manualError" role="alert"></div>
          </div>
        </div>
      `;

      this.els = {
        tabCam: document.getElementById(`${this.idPrefix}_tabCam`),
        tabManual: document.getElementById(`${this.idPrefix}_tabManual`),
        closeBtn: document.getElementById(`${this.idPrefix}_closeBtn`),
        cameraPane: document.getElementById(`${this.idPrefix}_cameraPane`),
        manualPane: document.getElementById(`${this.idPrefix}_manualPane`),
        readerHost: document.getElementById(this.readerElementId),
        stateOverlay: document.getElementById(`${this.idPrefix}_stateOverlay`),
        stateTitle: document.getElementById(`${this.idPrefix}_stateTitle`),
        stateDesc: document.getElementById(`${this.idPrefix}_stateDesc`),
        stateActions: document.getElementById(`${this.idPrefix}_stateActions`),
        retryCamBtn: document.getElementById(`${this.idPrefix}_retryCamBtn`),
        switchManualBtn: document.getElementById(`${this.idPrefix}_switchManualBtn`),
        cameraSelect: document.getElementById(`${this.idPrefix}_cameraSelect`),
        refreshCamBtn: document.getElementById(`${this.idPrefix}_refreshCamBtn`),
        manualForm: document.getElementById(`${this.idPrefix}_manualForm`),
        manualInput: document.getElementById(`${this.idPrefix}_manualInput`),
        manualSubmitBtn: document.getElementById(`${this.idPrefix}_manualSubmitBtn`),
        manualError: document.getElementById(`${this.idPrefix}_manualError`)
      };

      this.bindEvents();
      this.isMounted = true;
    }

    bindEvents() {
      if (this.els.tabCam) {
        this.els.tabCam.addEventListener('click', () => this.setTab('camera'));
      }
      if (this.els.tabManual) {
        this.els.tabManual.addEventListener('click', () => this.setTab('manual'));
      }
      if (this.els.closeBtn) {
        this.els.closeBtn.addEventListener('click', () => {
          this.stop().then(() => {
            if (this.onClose) this.onClose();
          });
        });
      }
      if (this.els.retryCamBtn) {
        this.els.retryCamBtn.addEventListener('click', () => this.refreshCameras({ startAfter: true }));
      }
      if (this.els.switchManualBtn) {
        this.els.switchManualBtn.addEventListener('click', () => this.setTab('manual'));
      }
      if (this.els.refreshCamBtn) {
        this.els.refreshCamBtn.addEventListener('click', () => this.refreshCameras({ startAfter: true }));
      }
      if (this.els.cameraSelect) {
        this.els.cameraSelect.addEventListener('change', (e) => {
          const nextId = e.target.value;
          if (!nextId) return;
          this.selectedCameraId = nextId;
          if (this.isOpen && this.activeTab === 'camera') {
            this.startCamera(nextId);
          }
        });
      }
      if (this.els.manualForm) {
        this.els.manualForm.addEventListener('submit', (e) => {
          e.preventDefault();
          this.handleManualSubmit();
        });
      }
      if (this.els.manualInput) {
        this.els.manualInput.addEventListener('input', () => {
          this.setManualError('');
        });
        this.els.manualInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            this.handleManualSubmit();
          }
        });
      }

      global.addEventListener('pagehide', this.boundUnloadHandler);
      global.addEventListener('beforeunload', this.boundUnloadHandler);
    }

    setStateOverlay(visible, title = '', desc = '', showActions = false) {
      if (!this.els.stateOverlay) return;
      if (!visible) {
        this.els.stateOverlay.classList.add('hidden');
        return;
      }
      if (this.els.stateTitle) this.els.stateTitle.textContent = title;
      if (this.els.stateDesc) this.els.stateDesc.textContent = desc;
      if (this.els.stateActions) {
        this.els.stateActions.style.display = showActions ? 'flex' : 'none';
      }
      this.els.stateOverlay.classList.remove('hidden');
    }

    setManualError(msg) {
      if (!this.els.manualError) return;
      if (!msg) {
        this.els.manualError.textContent = '';
        this.els.manualError.classList.remove('visible');
      } else {
        this.els.manualError.textContent = msg;
        this.els.manualError.classList.add('visible');
      }
    }

    clearManualInput() {
      if (this.els.manualInput) this.els.manualInput.value = '';
      this.setManualError('');
    }

    async open(options = {}) {
      if (!this.isMounted && this.container) {
        this.mount(this.container);
      }
      this.isOpen = true;
      this.isProcessingResult = false;
      this.clearManualInput();

      const targetTab = options.tab === 'manual' ? 'manual' : 'camera';
      await this.setTab(targetTab);
    }

    async setTab(tabName) {
      const nextTab = tabName === 'manual' ? 'manual' : 'camera';
      this.activeTab = nextTab;

      if (this.els.tabCam && this.els.tabManual && this.els.cameraPane && this.els.manualPane) {
        const isCam = nextTab === 'camera';
        this.els.tabCam.classList.toggle('active', isCam);
        this.els.tabCam.setAttribute('aria-selected', String(isCam));
        this.els.tabManual.classList.toggle('active', !isCam);
        this.els.tabManual.setAttribute('aria-selected', String(!isCam));

        this.els.cameraPane.style.display = isCam ? 'block' : 'none';
        this.els.manualPane.style.display = !isCam ? 'block' : 'none';
      }

      if (this.onTabChange) {
        this.onTabChange(nextTab);
      }

      if (nextTab === 'camera') {
        if (this.isOpen) {
          await this.startCamera(this.selectedCameraId);
        }
      } else {
        await this.stopCamera();
        setTimeout(() => {
          if (this.els.manualInput && this.isOpen && this.activeTab === 'manual') {
            this.els.manualInput.focus();
          }
        }, 40);
      }
    }

    populateCameraSelect() {
      if (!this.els.cameraSelect) return;
      if (!Array.isArray(this.cameras) || this.cameras.length === 0) {
        this.els.cameraSelect.innerHTML = '<option value="">Kamera: Default (USB)</option>';
        return;
      }

      this.els.cameraSelect.innerHTML = this.cameras
        .map((cam, idx) => {
          const label = formatCameraDisplayLabel(cam, idx);
          const selected = cam.id === this.selectedCameraId ? ' selected' : '';
          return `<option value="${String(cam.id).replace(/"/g, '&quot;')}"${selected}>${label.replace(/</g, '&lt;')}</option>`;
        })
        .join('');
    }

    async refreshCameras({ startAfter = false } = {}) {
      if (this.els.refreshCamBtn) this.els.refreshCamBtn.classList.add('spinning');
      try {
        await this.stopCamera();
        this.cameras = [];
        this.selectedCameraId = null;
        if (startAfter && this.isOpen && this.activeTab === 'camera') {
          await this.startCamera();
        }
      } finally {
        if (this.els.refreshCamBtn) this.els.refreshCamBtn.classList.remove('spinning');
      }
    }

    enqueueCameraOp(fn) {
      this.cameraMutex = this.cameraMutex.then(fn, fn);
      return this.cameraMutex;
    }

    async startCamera(preferredId = null) {
      this.cameraWanted = true;
      const myToken = ++this.cameraSessionToken;

      return this.enqueueCameraOp(async () => {
        if (!this.cameraWanted || myToken !== this.cameraSessionToken || !this.isOpen || this.activeTab !== 'camera') {
          return;
        }

        if (!global.isSecureContext) {
          this.setStateOverlay(
            true,
            'Koneksi Tidak Aman untuk Kamera',
            'Akses kamera memerlukan HTTPS atau localhost. Gunakan tab Input Manual atau scanner USB.',
            true
          );
          return;
        }

        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          this.setStateOverlay(
            true,
            'Kamera Tidak Didukung Browser',
            'Browser tidak menyediakan akses media kamera. Gunakan tab Input Manual atau scanner USB.',
            true
          );
          return;
        }

        if (typeof global.Html5Qrcode !== 'function') {
          this.setStateOverlay(
            true,
            'Modul Kamera Gagal Dimuat',
            'Library scanner kamera tidak tersedia. Silakan muat ulang halaman atau gunakan Input Manual.',
            true
          );
          return;
        }

        this.setStateOverlay(true, 'Mengakses kamera...', 'Mohon izinkan akses kamera apabila diminta oleh browser.', false);

        try {
          await this.stopCameraInternal();

          if (!this.cameraWanted || myToken !== this.cameraSessionToken) return;

          const discovered = await global.Html5Qrcode.getCameras();
          if (!this.cameraWanted || myToken !== this.cameraSessionToken) {
            this.forceStopTracksSync();
            return;
          }

          this.cameras = Array.isArray(discovered) ? discovered : [];
          if (this.cameras.length === 0) {
            this.populateCameraSelect();
            this.setStateOverlay(
              true,
              'Kamera Tidak Ditemukan',
              'Perangkat kamera tidak terdeteksi. Hubungkan webcam USB atau gunakan tab Input Manual / scanner USB.',
              true
            );
            return;
          }

          this.selectedCameraId = pickPreferredCameraId(
            this.cameras,
            preferredId || this.selectedCameraId
          );
          this.populateCameraSelect();

          const supportedFormats = getSupportedFormats();
          this.qrInstance = new global.Html5Qrcode(this.readerElementId, {
            verbose: false,
            formatsToSupport: supportedFormats,
            useBarCodeDetectorIfSupported: true
          });

          const boxEl = this.els.readerHost ? this.els.readerHost.parentElement : null;
          const width = boxEl ? boxEl.clientWidth : 290;
          const height = boxEl ? boxEl.clientHeight : 170;
          const qrboxSize = {
            width: Math.max(150, Math.round(width * 0.72)),
            height: Math.max(90, Math.round(height * 0.68))
          };

          await this.qrInstance.start(
            this.selectedCameraId,
            {
              fps: 10,
              qrbox: qrboxSize,
              disableFlip: false
            },
            (decodedText, decodedResult) => {
              this.handleDecodedSuccess(decodedText, decodedResult, 'camera');
            },
            () => {
              // Ignore per-frame miss noise while waiting for valid barcode
            }
          );

          this.captureActiveStreams();
          this.isCameraRunning = true;

          if (!this.cameraWanted || myToken !== this.cameraSessionToken) {
            await this.stopCameraInternal();
            return;
          }

          this.setStateOverlay(false);
        } catch (err) {
          await this.stopCameraInternal();
          if (!this.cameraWanted || myToken !== this.cameraSessionToken) return;
          const mapped = mapCameraError(err);
          this.setStateOverlay(true, mapped.title, mapped.desc, true);
        }
      });
    }

    captureActiveStreams() {
      try {
        if (!this.els.readerHost) return;
        const videos = this.els.readerHost.querySelectorAll('video');
        videos.forEach((video) => {
          if (video.srcObject && typeof video.srcObject.getTracks === 'function') {
            this.trackedStreams.add(video.srcObject);
          }
        });
      } catch (_err) {
        // Ignore DOM stream inspection failures
      }
    }

    async stopCameraInternal() {
      this.captureActiveStreams();
      if (this.qrInstance) {
        try {
          const videos = this.els.readerHost ? this.els.readerHost.querySelectorAll('video') : [];
          videos.forEach((v) => {
            v.onabort = null;
            v.onerror = null;
          });
          const state = typeof this.qrInstance.getState === 'function' ? this.qrInstance.getState() : null;
          const isQrActive =
            state !== null
              ? state > 1
              : this.isCameraRunning || Boolean(this.qrInstance.isScanning);
          if (isQrActive) {
            await this.qrInstance.stop();
          }
        } catch (_err) {
          // Safe cleanup even if scanner state transitioned concurrently
        }
        // Stop tracks BEFORE clear() removes <video> nodes from readerHost
        this.forceStopTracksSync();
        try {
          this.qrInstance.clear();
        } catch (_err) {
          // Ignore DOM clear error
        }
        this.qrInstance = null;
      }
      this.isCameraRunning = false;
      this.forceStopTracksSync();
    }

    forceStopTracksSync() {
      try {
        this.captureActiveStreams();
        if (this.els.readerHost) {
          const videos = this.els.readerHost.querySelectorAll('video');
          videos.forEach((video) => {
            video.onabort = null;
            video.onerror = null;
            const stream = video.srcObject;
            if (stream && typeof stream.getTracks === 'function') {
              stream.getTracks().forEach((track) => {
                try {
                  track.stop();
                } catch (_e) {
                  // Ignore track stop failures
                }
              });
            }
            video.srcObject = null;
          });
        }
        this.trackedStreams.forEach((stream) => {
          if (stream && typeof stream.getTracks === 'function') {
            stream.getTracks().forEach((track) => {
              try {
                track.stop();
              } catch (_e) {
                // Ignore track stop failures
              }
            });
          }
        });
        this.trackedStreams.clear();
      } catch (_err) {
        // Ignore cleanup failures during unload
      }
    }

    async stopCamera() {
      this.cameraWanted = false;
      this.cameraSessionToken += 1;
      this.forceStopTracksSync();
      return this.enqueueCameraOp(async () => {
        await this.stopCameraInternal();
      });
    }

    async stop() {
      this.isOpen = false;
      await this.stopCamera();
    }

    async handleManualSubmit() {
      if (!this.els.manualInput) return;
      const rawValue = String(this.els.manualInput.value || '').trim();
      if (!rawValue) {
        this.setManualError('Masukkan atau pindai kode barcode terlebih dahulu.');
        this.els.manualInput.focus();
        return;
      }
      if (rawValue.length > 100) {
        this.setManualError('Barcode maksimal 100 karakter.');
        this.els.manualInput.focus();
        return;
      }
      this.setManualError('');
      await this.handleDecodedSuccess(rawValue, { source: 'manual' }, 'manual');
    }

    async handleDecodedSuccess(rawText, decodedMeta, source) {
      const code = String(rawText ?? '').trim();
      if (!code) return;

      const now = Date.now();
      if (source === 'camera') {
        if (this.isProcessingResult) return;
        if (code === this.lastDecodedValue && now - this.lastDecodedAt < this.dedupeCooldownMs) {
          return;
        }
      } else if (this.isProcessingResult) {
        return;
      }

      this.isProcessingResult = true;
      this.lastDecodedValue = code;
      this.lastDecodedAt = now;

      if (source === 'camera') {
        await this.stopCamera();
      }

      try {
        if (this.onScan) {
          await this.onScan(code, { source, result: decodedMeta });
        }
      } finally {
        this.isProcessingResult = false;
      }
    }

    destroy() {
      this.stop();
      global.removeEventListener('pagehide', this.boundUnloadHandler);
      global.removeEventListener('beforeunload', this.boundUnloadHandler);
      if (this.container) {
        this.container.innerHTML = '';
      }
      this.isMounted = false;
    }
  }

  /**
   * Positions a floating scanner popover next to an anchor button without overflowing viewport.
   */
  OStockBarcodeScanner.positionPopover = function positionPopover(popoverEl, anchorEl) {
    if (!popoverEl || !anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const vw = global.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = global.innerHeight || document.documentElement.clientHeight || 800;

    const popWidth = Math.min(320, vw - 24);
    const estHeight = 330;

    // Align cleanly below & slightly rightward past the modal edge (matching Figma) while clamped in viewport
    let left = rect.right - Math.round(popWidth * 0.62);
    if (left + popWidth > vw - 12) {
      left = vw - popWidth - 12;
    }
    if (left < 12) left = 12;

    let top = rect.bottom + 8;
    if (top + estHeight > vh - 12) {
      top = Math.max(12, rect.top - estHeight - 8);
      if (top < 12) {
        top = Math.max(12, vh - estHeight - 12);
      }
    }

    popoverEl.style.width = `${popWidth}px`;
    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;
  };

  global.OStockBarcodeScanner = OStockBarcodeScanner;
})(window);
