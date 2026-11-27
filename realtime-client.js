/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - SHARED FRONTEND REAL-TIME CLIENT (PHASE 4)
 * Single Socket.IO connection per browser tab with session auth, event
 * deduplication, debounced refresh coalescing, connection recovery, and
 * persistent navbar notification bell synchronization.
 * =============================================================================
 */

(function (globalScope) {
  'use strict';

  if (globalScope.OSTOCK_REALTIME) {
    return;
  }

  const MAX_SEEN_EVENTS = 250;
  const seenEventIds = [];
  const seenEventSet = new Set();
  const subscribers = new Map(); // eventName -> Set<{ handler, debounceMs, timer }>
  const reconnectCallbacks = new Set();

  let socket = null;
  let initialized = false;
  let activeOpnameRoomId = null;
  let hasConnectedOnce = false;
  let notificationsState = { notifications: [], unreadCount: 0 };
  let notificationsBound = false;

  function resolveSocketOrigin() {
    const apiConfig = globalScope.OSTOCK_API_CONFIG;
    if (apiConfig && apiConfig.API_BASE_URL) {
      try {
        return new URL(apiConfig.API_BASE_URL, globalScope.location.href).origin;
      } catch (_e) {
        // fallback below
      }
    }
    return globalScope.location.origin;
  }

  function isDuplicateEvent(payload) {
    if (!payload || !payload.eventId) return false;
    if (seenEventSet.has(payload.eventId)) return true;
    seenEventSet.add(payload.eventId);
    seenEventIds.push(payload.eventId);
    if (seenEventIds.length > MAX_SEEN_EVENTS) {
      const oldest = seenEventIds.shift();
      seenEventSet.delete(oldest);
    }
    return false;
  }

  function dispatchEvent(eventName, payload) {
    if (isDuplicateEvent(payload)) return;

    const list = subscribers.get(eventName);
    if (!list || list.size === 0) return;

    list.forEach((entry) => {
      if (entry.debounceMs > 0) {
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          entry.timer = null;
          try {
            entry.handler(payload, eventName);
          } catch (err) {
            console.error(`[OSTOCK_REALTIME] Subscriber error for ${eventName}:`, err);
          }
        }, entry.debounceMs);
      } else {
        try {
          entry.handler(payload, eventName);
        } catch (err) {
          console.error(`[OSTOCK_REALTIME] Subscriber error for ${eventName}:`, err);
        }
      }
    });
  }

  function ensureSocketListener(eventName) {
    if (!socket) return;
    if (socket.hasListeners && socket.hasListeners(eventName)) return;
    socket.on(eventName, (payload) => {
      dispatchEvent(eventName, payload);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str === undefined || str === null ? '' : String(str);
    return div.innerHTML;
  }

  function formatNotifTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function renderNotificationBell() {
    const badge = document.getElementById('notiBadgeCount');
    const dropdown = document.getElementById('notificationDropdown');
    const unread = Number(notificationsState.unreadCount || 0);

    if (badge) {
      badge.textContent = unread > 0 ? `${unread} Baru` : '0';
    }

    const bellBtn = document.getElementById('notificationBtn');
    if (bellBtn) {
      let dot = bellBtn.querySelector('.notification-dot, .noti-dot');
      if (dot) {
        dot.style.display = unread > 0 ? 'block' : 'none';
      }
    }

    if (!dropdown) return;

    let listContainer = dropdown.querySelector('.realtime-notif-list');
    if (!listContainer) {
      const existingMenu = dropdown.querySelector('.dropdown-menu, ul');
      if (existingMenu) {
        existingMenu.classList.add('realtime-notif-list');
        listContainer = existingMenu;
      } else {
        listContainer = document.createElement('ul');
        listContainer.className = 'dropdown-menu realtime-notif-list';
        listContainer.style.cssText = 'max-height: 280px; overflow-y: auto; list-style: none; padding: 6px; margin: 0;';
        dropdown.appendChild(listContainer);
      }
    }

    let headerEl = dropdown.querySelector('.dropdown-header');
    if (headerEl && !headerEl.querySelector('#btnMarkAllNotifRead')) {
      const markAllBtn = document.createElement('button');
      markAllBtn.type = 'button';
      markAllBtn.id = 'btnMarkAllNotifRead';
      markAllBtn.textContent = 'Tandai dibaca';
      markAllBtn.style.cssText = 'background:none;border:none;color:#0066FF;font-size:11px;font-weight:600;cursor:pointer;margin-left:8px;';
      markAllBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await markAllNotificationsRead();
      });
      headerEl.appendChild(markAllBtn);
    }

    const items = notificationsState.notifications || [];
    if (items.length === 0) {
      listContainer.innerHTML = '<li style="padding: 16px 12px; text-align: center; color: #64748B; font-size: 12px;">Belum ada notifikasi.</li>';
      return;
    }

    listContainer.innerHTML = items.map((n) => {
      const bg = n.is_read ? '#FFFFFF' : '#EFF6FF';
      const weight = n.is_read ? '500' : '700';
      return `
        <li class="realtime-notif-item" data-id="${n.id}" data-entity-type="${escapeHtml(n.related_entity_type || '')}" data-entity-id="${n.related_entity_id || ''}"
            style="padding: 10px 12px; border-radius: 8px; background: ${bg}; cursor: pointer; border-bottom: 1px solid #F1F5F9;">
          <div style="font-size: 12px; font-weight: ${weight}; color: #0F172A; margin-bottom: 2px;">${escapeHtml(n.title)}</div>
          <div style="font-size: 11px; color: #475569; line-height: 1.4;">${escapeHtml(n.message)}</div>
          <div style="font-size: 10px; color: #94A3B8; margin-top: 4px;">${escapeHtml(formatNotifTime(n.created_at))}</div>
        </li>
      `;
    }).join('');

    listContainer.querySelectorAll('.realtime-notif-item').forEach((el) => {
      el.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = Number(el.dataset.id);
        const entityType = el.dataset.entityType;
        const entityId = el.dataset.entityId;
        if (id) await markNotificationRead(id);
        if (entityType === 'stock_opname_sessions' && entityId) {
          const isPersetujuanPage = globalScope.location.pathname.includes('persetujuan');
          globalScope.location.href = isPersetujuanPage
            ? `persetujuan.html?id=${entityId}`
            : `detail-opname.html?id=${entityId}`;
        }
      });
    });
  }

  async function fetchNotifications() {
    const apiConfig = globalScope.OSTOCK_API_CONFIG;
    if (!apiConfig || typeof apiConfig.apiFetch !== 'function') return;
    try {
      const res = await apiConfig.apiFetch('/notifications?limit=15');
      if (res && res.ok && res.data) {
        notificationsState = {
          notifications: Array.isArray(res.data.notifications) ? res.data.notifications : [],
          unreadCount: Number(res.data.unreadCount || 0)
        };
        renderNotificationBell();
      }
    } catch (_err) {
      // ignore non-fatal notification fetch error
    }
  }

  async function markNotificationRead(notificationId) {
    const apiConfig = globalScope.OSTOCK_API_CONFIG;
    if (!apiConfig || typeof apiConfig.apiFetch !== 'function') return;
    try {
      const res = await apiConfig.apiFetch(`/notifications/${notificationId}/read`, { method: 'PATCH' });
      if (res && res.ok) {
        await fetchNotifications();
      }
    } catch (_err) {}
  }

  async function markAllNotificationsRead() {
    const apiConfig = globalScope.OSTOCK_API_CONFIG;
    if (!apiConfig || typeof apiConfig.apiFetch !== 'function') return;
    try {
      const res = await apiConfig.apiFetch('/notifications/read-all', { method: 'PATCH' });
      if (res && res.ok) {
        await fetchNotifications();
      }
    } catch (_err) {}
  }

  function bindNotificationBell() {
    if (notificationsBound) return;
    notificationsBound = true;

    const btn = document.getElementById('notificationBtn');
    const dropdown = document.getElementById('notificationDropdown');
    if (btn && dropdown) {
      fetchNotifications();
    }

    subscribe(
      ['notification:created', 'notification:read', 'notification:updated'],
      () => {
        fetchNotifications();
      },
      { debounceMs: 150 }
    );
  }

  function init() {
    if (initialized) return socket;
    if (typeof globalScope.io !== 'function') {
      return null;
    }

    initialized = true;
    const origin = resolveSocketOrigin();
    socket = globalScope.io(origin, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000
    });

    socket.on('connect', () => {
      if (activeOpnameRoomId) {
        socket.emit('opname:join', { sessionId: activeOpnameRoomId });
      }
      if (hasConnectedOnce) {
        fetchNotifications();
        reconnectCallbacks.forEach((cb) => {
          try {
            cb();
          } catch (_e) {}
        });
      }
      hasConnectedOnce = true;
    });

    socket.on('auth:revoked', () => {
      try {
        if (socket) socket.disconnect();
      } catch (_e) {}
      globalScope.location.replace('index.html');
    });

    socket.on('connect_error', (err) => {
      if (err && (err.message === 'ACCOUNT_INACTIVE' || err.message === 'AUTH_INVALID_USER')) {
        globalScope.location.replace('index.html');
      }
    });

    // Attach listeners for any subscribers registered before init()
    subscribers.forEach((_set, eventName) => {
      ensureSocketListener(eventName);
    });

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindNotificationBell);
    } else {
      bindNotificationBell();
    }

    return socket;
  }

  function subscribe(events, handler, options = {}) {
    const eventList = Array.isArray(events) ? events : [events];
    const debounceMs = options.debounceMs !== undefined ? Number(options.debounceMs) : 250;
    const entries = [];

    eventList.forEach((eventName) => {
      if (!subscribers.has(eventName)) {
        subscribers.set(eventName, new Set());
      }
      const entry = { handler, debounceMs, timer: null };
      subscribers.get(eventName).add(entry);
      entries.push({ eventName, entry });
      ensureSocketListener(eventName);
    });

    return function unsubscribe() {
      entries.forEach(({ eventName, entry }) => {
        if (entry.timer) clearTimeout(entry.timer);
        const set = subscribers.get(eventName);
        if (set) set.delete(entry);
      });
    };
  }

  function onReconnect(callback) {
    if (typeof callback !== 'function') return () => {};
    reconnectCallbacks.add(callback);
    return () => reconnectCallbacks.delete(callback);
  }

  function joinOpnameSession(sessionId) {
    const numId = Number(sessionId);
    if (!Number.isInteger(numId) || numId <= 0) return;
    activeOpnameRoomId = numId;
    if (socket && socket.connected) {
      socket.emit('opname:join', { sessionId: numId });
    }
  }

  function leaveOpnameSession(sessionId) {
    const numId = Number(sessionId || activeOpnameRoomId);
    if (activeOpnameRoomId === numId) activeOpnameRoomId = null;
    if (socket && socket.connected && numId) {
      socket.emit('opname:leave', { sessionId: numId });
    }
  }

  globalScope.OSTOCK_REALTIME = {
    init,
    subscribe,
    onReconnect,
    joinOpnameSession,
    leaveOpnameSession,
    fetchNotifications,
    markNotificationRead,
    markAllNotificationsRead
  };

  init();
})(window);
