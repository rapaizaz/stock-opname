/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - O-STOCK ACM
 * UNIFIED SIDEBAR CONTROLLER (Zero-Flicker & Cross-Page Persistence)
 * =============================================================================
 *
 * Responsibilities:
 * 1. Single source of truth for desktop and mobile sidebar states.
 * 2. Cross-page navigation & refresh persistence via localStorage:
 *    Storage key: 'ostock.sidebar.desktop.open' ('true' | 'false').
 *    Default on desktop (> 768px): true (open).
 * 3. Zero-flicker early hydration using MutationObserver before initial paint.
 * 4. Desktop push layout synchronization:
 *    - OPEN: sidebar visible, hamburger button completely hidden, 'X' button visible,
 *      main wrapper pushed (margin-left: 280px), zero backdrop overlay or blur.
 *    - CLOSED: sidebar hidden, hamburger button visible, main wrapper full width (margin-left: 0).
 * 5. Mobile overlay drawer synchronization (<= 768px):
 *    - Operates as temporary modal drawer with backdrop overlay.
 *    - Locks body scroll on open; closes on backdrop click, 'X' click, or Escape key.
 *    - Does NOT overwrite desktop localStorage state.
 * 6. Global API exposed at `window.OSTOCK_SIDEBAR`:
 *    `{ open, close, toggle, isOpen, getState, applyState, init }`.
 * =============================================================================
 */

(function (window, document) {
  'use strict';

  const STORAGE_KEY = 'ostock.sidebar.desktop.open';
  const MOBILE_BREAKPOINT = 768;

  function isDesktop() {
    return window.innerWidth > MOBILE_BREAKPOINT;
  }

  function getSavedDesktopState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === null) return true; // Default desktop state is OPEN
      return saved === 'true';
    } catch (e) {
      return true;
    }
  }

  function saveDesktopState(isOpen) {
    try {
      localStorage.setItem(STORAGE_KEY, isOpen ? 'true' : 'false');
    } catch (e) {
      // Ignore storage errors in restricted contexts
    }
  }

  function getElements() {
    return {
      appLayout: document.getElementById('appLayout'),
      sidebarDrawer: document.getElementById('sidebarDrawer'),
      hamburgerBtn: document.getElementById('hamburgerBtn'),
      sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
      sidebarOverlay: document.getElementById('sidebarOverlay')
    };
  }

  function isOpen() {
    const el = document.getElementById('appLayout');
    return el ? el.classList.contains('sidebar-open') : false;
  }

  function applyState(shouldOpen, persist) {
    const desktop = isDesktop();
    const els = getElements();

    if (desktop) {
      // Desktop Push Architecture
      if (shouldOpen) {
        if (els.appLayout) els.appLayout.classList.add('sidebar-open');
        if (els.sidebarDrawer) els.sidebarDrawer.setAttribute('aria-hidden', 'false');
        if (els.hamburgerBtn) {
          els.hamburgerBtn.setAttribute('aria-expanded', 'true');
          els.hamburgerBtn.setAttribute('aria-hidden', 'true');
          els.hamburgerBtn.tabIndex = -1;
        }
        if (els.sidebarOverlay) {
          els.sidebarOverlay.classList.remove('is-open', 'active');
          els.sidebarOverlay.setAttribute('aria-hidden', 'true');
        }
        document.body.style.overflow = '';
      } else {
        if (els.appLayout) els.appLayout.classList.remove('sidebar-open');
        if (els.sidebarDrawer) els.sidebarDrawer.setAttribute('aria-hidden', 'true');
        if (els.hamburgerBtn) {
          els.hamburgerBtn.setAttribute('aria-expanded', 'false');
          els.hamburgerBtn.setAttribute('aria-hidden', 'false');
          els.hamburgerBtn.tabIndex = 0;
        }
        if (els.sidebarOverlay) {
          els.sidebarOverlay.classList.remove('is-open', 'active');
          els.sidebarOverlay.setAttribute('aria-hidden', 'true');
        }
        document.body.style.overflow = '';
      }

      if (persist) {
        saveDesktopState(shouldOpen);
      }
    } else {
      // Mobile Drawer Architecture (<= 768px)
      if (shouldOpen) {
        if (els.appLayout) els.appLayout.classList.add('sidebar-open');
        if (els.sidebarDrawer) els.sidebarDrawer.setAttribute('aria-hidden', 'false');
        if (els.hamburgerBtn) {
          els.hamburgerBtn.setAttribute('aria-expanded', 'true');
          els.hamburgerBtn.setAttribute('aria-hidden', 'true');
          els.hamburgerBtn.tabIndex = -1;
        }
        if (els.sidebarOverlay) {
          els.sidebarOverlay.classList.add('is-open', 'active');
          els.sidebarOverlay.setAttribute('aria-hidden', 'false');
        }
        document.body.style.overflow = 'hidden';
      } else {
        if (els.appLayout) els.appLayout.classList.remove('sidebar-open');
        if (els.sidebarDrawer) els.sidebarDrawer.setAttribute('aria-hidden', 'true');
        if (els.hamburgerBtn) {
          els.hamburgerBtn.setAttribute('aria-expanded', 'false');
          els.hamburgerBtn.setAttribute('aria-hidden', 'false');
          els.hamburgerBtn.tabIndex = 0;
        }
        if (els.sidebarOverlay) {
          els.sidebarOverlay.classList.remove('is-open', 'active');
          els.sidebarOverlay.setAttribute('aria-hidden', 'true');
        }
        document.body.style.overflow = '';
      }
      // Mobile state does NOT touch desktop localStorage
    }

    // Trigger window resize event so responsive charts, grids and tables adapt smoothly
    try {
      window.dispatchEvent(new Event('resize'));
    } catch (e) {}
    setTimeout(() => {
      try {
        window.dispatchEvent(new Event('resize'));
      } catch (e) {}
    }, 320);
  }

  function open() {
    applyState(true, true);
  }

  function close() {
    applyState(false, true);
  }

  function toggle() {
    applyState(!isOpen(), true);
  }

  function getState() {
    return {
      isDesktop: isDesktop(),
      isOpen: isOpen(),
      savedDesktopState: getSavedDesktopState()
    };
  }

  // --- IMMEDIATE ZERO-FLICKER HYDRATION ---
  function syncEarlyLayout(appLayout) {
    if (!appLayout) return;
    if (isDesktop()) {
      const wantOpen = getSavedDesktopState();
      if (wantOpen) {
        appLayout.classList.add('sidebar-open');
      } else {
        appLayout.classList.remove('sidebar-open');
      }
    } else {
      appLayout.classList.remove('sidebar-open');
    }
  }

  // If appLayout is already present in DOM when script executes:
  const immediateLayout = document.getElementById('appLayout');
  if (immediateLayout) {
    syncEarlyLayout(immediateLayout);
  } else if (typeof MutationObserver !== 'undefined') {
    // Observe DOM insertion of #appLayout before paint occurs
    const observer = new MutationObserver(() => {
      const el = document.getElementById('appLayout');
      if (el) {
        syncEarlyLayout(el);
        observer.disconnect();
      }
    });
    observer.observe(document.documentElement || document, { childList: true, subtree: true });
  }

  // --- FULL DOMContentLoaded INITIALIZATION & EVENT BINDING ---
  let isInitialized = false;
  function init() {
    const els = getElements();
    if (!els.appLayout) return;
    if (isInitialized) return;
    isInitialized = true;

    // Apply baseline state
    if (isDesktop()) {
      applyState(getSavedDesktopState(), false);
    } else {
      applyState(false, false);
    }

    // Single source of truth event bindings
    if (els.hamburgerBtn) {
      els.hamburgerBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle();
      });
    }

    if (els.sidebarCloseBtn) {
      els.sidebarCloseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      });
    }

    if (els.sidebarOverlay) {
      els.sidebarOverlay.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      });
    }

    // Window resize handler: switch between mobile overlay and desktop push smoothly
    let lastWasDesktop = isDesktop();
    window.addEventListener('resize', () => {
      const currentIsDesktop = isDesktop();
      if (lastWasDesktop !== currentIsDesktop) {
        lastWasDesktop = currentIsDesktop;
        if (currentIsDesktop) {
          // Switched to desktop: remove mobile overlay/overflow and apply desktop saved state
          if (els.sidebarOverlay) {
            els.sidebarOverlay.classList.remove('is-open', 'active');
            els.sidebarOverlay.setAttribute('aria-hidden', 'true');
          }
          document.body.style.overflow = '';
          applyState(getSavedDesktopState(), false);
        } else {
          // Switched to mobile: ensure mobile starts closed with no body lock
          applyState(false, false);
        }
      }
    });

    // Keyboard accessibility: ESC closes mobile drawer, but never closes persistent desktop push sidebar
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!isDesktop() && isOpen()) {
          close();
        }
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose global controller
  window.OSTOCK_SIDEBAR = {
    open,
    close,
    toggle,
    isOpen,
    getState,
    applyState,
    init,
    STORAGE_KEY
  };

})(window, document);
