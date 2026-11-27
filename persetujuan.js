/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PERSETUJUAN STOCK OPNAME CONTROLLER
 * Frontend-Only Implementation matching reference media_1794985914597_0e6ec88d.jpg
 * Role: Pimpinan ACM
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const apiConfig = window.OSTOCK_API_CONFIG;
  const apiFetch = apiConfig && typeof apiConfig.apiFetch === 'function' ? apiConfig.apiFetch : null;
  const ENDPOINTS = apiConfig ? apiConfig.ENDPOINTS : null;

  // ---------------------------------------------------------------------------
  // 1. DATA STATE & PAGINATION
  // ---------------------------------------------------------------------------
  let activitiesData = [];
  let currentViewingActivity = null;

  const state = {
    searchQuery: '',
    statusFilter: 'all',
    currentPage: 1,
    pageSize: 5,
    totalItems: 0,
    totalPages: 1
  };

  function formatDate(dStr) {
    if (!dStr) return '-';
    try {
      const d = new Date(dStr);
      if (isNaN(d.getTime())) return String(dStr);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return String(dStr);
    }
  };

  // 2. DOM ELEMENTS
  // ---------------------------------------------------------------------------
  const appLayout = document.getElementById('appLayout');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');
  const sidebarPimpinanName = document.getElementById('sidebarPimpinanName');
  const persetujuanSidebarBadge = document.getElementById('persetujuanSidebarBadge');

  // Navbar elements
  const notificationBtn = document.getElementById('notificationBtn');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const notiBadgeCount = document.getElementById('notiBadgeCount');
  const logoutBtn = document.getElementById('logoutBtn');

  // Banner
  const approvalAlertBanner = document.getElementById('approvalAlertBanner');
  const approvalAlertMessage = document.getElementById('approvalAlertMessage');
  const approvalAlertIcon = document.getElementById('approvalAlertIcon');

  // Views
  const approvalListView = document.getElementById('approvalListView');
  const approvalDetailView = document.getElementById('approvalDetailView');

  // Summary counts
  const countPending = document.getElementById('countPending');
  const countApproved = document.getElementById('countApproved');
  const countRejected = document.getElementById('countRejected');

  // List filters & table
  const searchApprovalInput = document.getElementById('searchApprovalInput');
  const filterApprovalStatus = document.getElementById('filterApprovalStatus');
  const btnFilterToggle = document.getElementById('btnFilterToggle');
  const approvalTableBody = document.getElementById('approvalTableBody');
  const approvalEmptyState = document.getElementById('approvalEmptyState');
  const btnResetEmptyFilter = document.getElementById('btnResetEmptyFilter');
  const paginationSummary = document.getElementById('paginationSummary');
  const paginationControls = document.getElementById('paginationControls');

  // Detail view elements
  const btnBackToList = document.getElementById('btnBackToList');
  const detailSubActivity = document.getElementById('detailSubActivity');
  const detailSubWarehouse = document.getElementById('detailSubWarehouse');
  const detailStatusBadge = document.getElementById('detailStatusBadge');
  const infoNamaKegiatan = document.getElementById('infoNamaKegiatan');
  const infoGudang = document.getElementById('infoGudang');
  const infoTanggal = document.getElementById('infoTanggal');
  const infoOperator = document.getElementById('infoOperator');
  const detailStatTotal = document.getElementById('detailStatTotal');
  const detailStatMatch = document.getElementById('detailStatMatch');
  const detailStatDiff = document.getElementById('detailStatDiff');

  // Detail tabs
  const tabBtnItems = document.getElementById('tabBtnItems');
  const tabBtnNotes = document.getElementById('tabBtnNotes');
  const tabPanelItems = document.getElementById('tabPanelItems');
  const tabPanelNotes = document.getElementById('tabPanelNotes');
  const detailItemsTableBody = document.getElementById('detailItemsTableBody');
  const detailOperatorNotesText = document.getElementById('detailOperatorNotesText');

  // Decision elements
  const decisionActionSection = document.getElementById('decisionActionSection');
  const decisionNoteInput = document.getElementById('decisionNoteInput');
  const btnTriggerReject = document.getElementById('btnTriggerReject');
  const btnTriggerApprove = document.getElementById('btnTriggerApprove');
  const decisionReadOnlyCard = document.getElementById('decisionReadOnlyCard');
  const readonlyDecisionTitle = document.getElementById('readonlyDecisionTitle');
  const readonlyDecisionMeta = document.getElementById('readonlyDecisionMeta');
  const readonlyDecisionNotesText = document.getElementById('readonlyDecisionNotesText');

  // Modals
  const approveModal = document.getElementById('approveModal');
  const modalApproveActivityName = document.getElementById('modalApproveActivityName');
  const modalApproveWarehouseName = document.getElementById('modalApproveWarehouseName');
  const modalApproveNotePreview = document.getElementById('modalApproveNotePreview');
  const modalApproveNoteText = document.getElementById('modalApproveNoteText');
  const btnCancelApprove = document.getElementById('btnCancelApprove');
  const btnConfirmApprove = document.getElementById('btnConfirmApprove');

  const rejectModal = document.getElementById('rejectModal');
  const modalRejectActivityName = document.getElementById('modalRejectActivityName');
  const modalRejectWarehouseName = document.getElementById('modalRejectWarehouseName');
  const rejectReasonTextarea = document.getElementById('rejectReasonTextarea');
  const rejectReasonError = document.getElementById('rejectReasonError');
  const btnCancelReject = document.getElementById('btnCancelReject');
  const btnConfirmReject = document.getElementById('btnConfirmReject');

  const toastContainer = document.getElementById('toastContainer');

  // ---------------------------------------------------------------------------
  // 3. TOAST & NOTIFICATION HELPERS
  // ---------------------------------------------------------------------------
  function showToast(message, type = 'info') {
    if (!toastContainer) return;
    const cleanMsg = String(message || '');
    const existing = Array.from(toastContainer.children).find(
      (el) => el.dataset && el.dataset.toastMsg === cleanMsg && el.dataset.toastType === type
    );
    if (existing) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.dataset.toastMsg = cleanMsg;
    toast.dataset.toastType = type;
    toast.textContent = cleanMsg;
    toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, 3500);
  }

  function showAlertBanner(message, type = 'info') {
    if (!approvalAlertBanner || !approvalAlertMessage) return;
    approvalAlertBanner.className = `approval-alert-banner is-${type}`;
    approvalAlertMessage.textContent = message;
    approvalAlertBanner.style.display = 'flex';
  }

  function hideAlertBanner() {
    if (approvalAlertBanner) approvalAlertBanner.style.display = 'none';
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text === undefined || text === null ? '' : String(text);
    return div.innerHTML;
  }

  // ---------------------------------------------------------------------------
  // 4. FETCH SESSIONS & RECALCULATE SUMMARY
  // ---------------------------------------------------------------------------
  let listLoadState = 'idle'; // idle | loading | ready | error
  let listErrorMessage = '';
  let searchDebounceTimer = null;

  function renderListMessageState(titleText, descText, showReset = true) {
    if (approvalTableBody) approvalTableBody.innerHTML = '';
    if (approvalEmptyState) {
      const h4 = approvalEmptyState.querySelector('h4');
      const p = approvalEmptyState.querySelector('p');
      if (h4) h4.textContent = titleText;
      if (p) p.textContent = descText;
      if (btnResetEmptyFilter) {
        btnResetEmptyFilter.style.display = showReset ? 'inline-flex' : 'none';
      }
      approvalEmptyState.style.display = 'flex';
    }
    if (paginationControls) paginationControls.innerHTML = '';
  }

  async function fetchApprovalActivities() {
    listLoadState = 'loading';
    listErrorMessage = '';
    if (approvalEmptyState) approvalEmptyState.style.display = 'none';
    if (approvalTableBody) {
      approvalTableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748B;padding:24px;">Memuat data persetujuan stock opname...</td></tr>';
    }
    if (paginationSummary) paginationSummary.textContent = 'Memuat data...';

    try {
      const params = new URLSearchParams({
        page: state.currentPage,
        limit: state.pageSize,
        approval_only: 'true'
      });
      if (state.searchQuery && state.searchQuery.trim()) {
        params.append('search', state.searchQuery.trim());
      }
      if (state.statusFilter === 'pending') params.append('status', 'pending_approval');
      else if (state.statusFilter === 'approved') params.append('status', 'approved');
      else if (state.statusFilter === 'rejected') params.append('status', 'rejected');

      const res = await (apiFetch || window.OSTOCK_API_CONFIG.apiFetch)(`/opname/sessions?${params.toString()}`);

      if (!res || !res.ok) {
        const status = res ? res.status : 0;
        if (status === 401) {
          showAlertBanner('Sesi Anda telah berakhir. Mengalihkan ke halaman login...', 'error');
          setTimeout(() => window.location.replace('index.html'), 900);
          return;
        }
        if (status === 403) {
          listLoadState = 'error';
          listErrorMessage = 'Anda tidak memiliki izin untuk melihat daftar persetujuan.';
          renderListMessageState('Akses Ditolak', listErrorMessage, false);
          if (paginationSummary) paginationSummary.textContent = 'Akses ditolak';
          return;
        }
        throw new Error((res && res.data && res.data.message) || `Gagal mengambil data (HTTP ${status})`);
      }

      const payload = res.data || {};
      const list = Array.isArray(payload.sessions)
        ? payload.sessions
        : (Array.isArray(payload.data) ? payload.data : []);

      activitiesData = list.map((s) => {
        const raw = String(s.status || '').toLowerCase();
        let st = 'pending';
        if (raw === 'approved' || raw === 'selesai') st = 'approved';
        else if (raw === 'rejected' || raw === 'ditolak') st = 'rejected';
        else if (raw === 'pending_approval' || raw === 'submitted') st = 'pending';

        return {
          id: s.id,
          namaKegiatan: s.title || s.session_code || `Kegiatan #${s.id}`,
          gudang: s.warehouse_name || '-',
          tanggal: formatDate(s.opname_date || s.created_at),
          operator: s.pic_operator || s.pic_operator_name || s.submitted_by_name || '-',
          status: st,
          rawStatus: s.status,
          summary: s.summary || { total: 0, match: 0, diff: 0 },
          operatorNotes: s.notes || '',
          decisionNotes: s.approval_notes || s.rejection_reason || '',
          decidedAt: s.approved_at || s.rejected_at ? formatDate(s.approved_at || s.rejected_at) : null,
          decidedBy: s.approved_by_name || s.rejected_by_name || 'Pimpinan ACM'
        };
      });

      if (payload.pagination) {
        const parsedTotal = payload.pagination.totalItems !== undefined
          ? Number(payload.pagination.totalItems)
          : Number(payload.pagination.total || 0);
        state.totalItems = isNaN(parsedTotal) ? activitiesData.length : parsedTotal;
        state.totalPages = Math.max(1, Number(payload.pagination.totalPages || Math.ceil(state.totalItems / state.pageSize)));
      } else {
        state.totalItems = activitiesData.length;
        state.totalPages = Math.max(1, Math.ceil(state.totalItems / state.pageSize));
      }

      if (payload.summary) {
        const pending = Number(payload.summary.pending_approval || 0);
        const approved = Number(payload.summary.approved || 0);
        const rejected = Number(payload.summary.rejected || 0);

        if (countPending) countPending.textContent = pending;
        if (countApproved) countApproved.textContent = approved;
        if (countRejected) countRejected.textContent = rejected;

        if (persetujuanSidebarBadge) {
          persetujuanSidebarBadge.textContent = pending;
          persetujuanSidebarBadge.style.display = pending > 0 ? 'inline-flex' : 'none';
        }
        if (notiBadgeCount) {
          notiBadgeCount.textContent = `${pending} Baru`;
        }
      }

      listLoadState = 'ready';
      renderActivitiesTable();
    } catch (err) {
      console.error('Error fetching approval activities:', err);
      listLoadState = 'error';
      listErrorMessage = (err && err.message) ? err.message : 'Terjadi kesalahan saat memuat data dari server.';
      showToast('Gagal memuat daftar kegiatan persetujuan.', 'error');
      renderListMessageState('Gagal Memuat Data', listErrorMessage, true);
      if (paginationSummary) paginationSummary.textContent = 'Gagal memuat data';
    }
  }

  function renderStatusPillHtml(status) {
    if (status === 'approved') {
      return `
        <span class="status-pill status-approved">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="badge-icon">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span class="badge-text">Disetujui</span>
        </span>
      `;
    }
    if (status === 'rejected') {
      return `
        <span class="status-pill status-rejected">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="badge-icon">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
          <span class="badge-text">Ditolak</span>
        </span>
      `;
    }
    return `
      <span class="status-pill status-pending">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="badge-icon">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
        <span class="badge-text">Menunggu</span>
      </span>
    `;
  }

  function renderActivitiesTable() {
    if (!approvalTableBody) return;
    if (listLoadState === 'error') return;

    const totalCount = Number(state.totalItems || 0);

    if (activitiesData.length === 0) {
      const hasFilter = Boolean((state.searchQuery && state.searchQuery.trim()) || state.statusFilter !== 'all');
      if (hasFilter) {
        renderListMessageState(
          'Tidak Ada Kegiatan Ditemukan',
          'Tidak ada kegiatan stock opname yang sesuai dengan filter atau pencarian Anda.',
          true
        );
      } else {
        renderListMessageState(
          'Belum Ada Pengajuan',
          'Belum ada kegiatan stock opname yang diajukan untuk persetujuan.',
          false
        );
      }
      if (paginationSummary) paginationSummary.textContent = 'Menampilkan 0 kegiatan';
      return;
    }

    if (approvalEmptyState) approvalEmptyState.style.display = 'none';

    const startIdx = (state.currentPage - 1) * state.pageSize;
    const endIdx = Math.min(startIdx + activitiesData.length, totalCount || activitiesData.length);

    let html = '';
    activitiesData.forEach((act, index) => {
      const rowNumber = startIdx + index + 1;
      html += `
        <tr data-id="${act.id}">
          <td style="color: #64748B; font-weight: 600;">${rowNumber}</td>
          <td><span class="table-activity-name">${escapeHtml(act.namaKegiatan)}</span></td>
          <td><span class="table-warehouse-name">${escapeHtml(act.gudang)}</span></td>
          <td>
            <span class="table-date-cell">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              ${escapeHtml(act.tanggal)}
            </span>
          </td>
          <td>
            <span class="table-operator-cell">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              ${escapeHtml(act.operator)}
            </span>
          </td>
          <td>${renderStatusPillHtml(act.status)}</td>
          <td style="text-align: right;">
            <button type="button" class="btn-action-detail" data-id="${act.id}" title="Lihat rincian persetujuan">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
              Detail
            </button>
          </td>
        </tr>
      `;
    });

    approvalTableBody.innerHTML = html;

    approvalTableBody.querySelectorAll('.btn-action-detail').forEach((btn) => {
      btn.addEventListener('click', () => {
        openApprovalDetail(Number(btn.dataset.id));
      });
    });

    if (paginationSummary) {
      paginationSummary.textContent = `Menampilkan ${startIdx + 1} – ${endIdx} dari ${totalCount} kegiatan`;
    }
    renderPaginationControls(state.totalPages);
  }

  function renderPaginationControls(totalPages) {
    if (!paginationControls) return;
    if (totalPages <= 1) {
      paginationControls.innerHTML = '';
      return;
    }

    let html = `
      <button type="button" class="pagination-btn" id="btnPrevPage" ${state.currentPage === 1 ? 'disabled' : ''} aria-label="Halaman sebelumnya">
        &lt;
      </button>
    `;

    for (let p = 1; p <= totalPages; p++) {
      html += `
        <button type="button" class="pagination-btn ${p === state.currentPage ? 'is-active' : ''}" data-page="${p}">
          ${p}
        </button>
      `;
    }

    html += `
      <button type="button" class="pagination-btn" id="btnNextPage" ${state.currentPage === totalPages ? 'disabled' : ''} aria-label="Halaman berikutnya">
        &gt;
      </button>
    `;

    paginationControls.innerHTML = html;

    const btnPrev = document.getElementById('btnPrevPage');
    if (btnPrev) {
      btnPrev.addEventListener('click', () => {
        if (state.currentPage > 1) {
          state.currentPage--;
          fetchApprovalActivities();
        }
      });
    }

    const btnNext = document.getElementById('btnNextPage');
    if (btnNext) {
      btnNext.addEventListener('click', () => {
        if (state.currentPage < totalPages) {
          state.currentPage++;
          fetchApprovalActivities();
        }
      });
    }

    paginationControls.querySelectorAll('.pagination-btn[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.currentPage = Number(btn.dataset.page);
        fetchApprovalActivities();
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 6. DETAIL VIEW LOGIC & RENDERING
  // ---------------------------------------------------------------------------
  async function openApprovalDetail(activityId, { pushState = true } = {}) {
    try {
      const res = await (apiFetch || window.OSTOCK_API_CONFIG.apiFetch)(`/opname/sessions/${activityId}`);
      const payload = res && res.data ? res.data : res;
      const s = payload.session || payload;
      if (!s || !s.id) {
        showToast('Kegiatan stock opname tidak ditemukan.', 'error');
        return;
      }

      const raw = String(s.status || '').toLowerCase();
      let st = 'pending';
      if (raw === 'approved' || raw === 'selesai') st = 'approved';
      else if (raw === 'rejected' || raw === 'ditolak') st = 'rejected';

      const rawItems = Array.isArray(payload.items) ? payload.items : (Array.isArray(s.items) ? s.items : []);
      const approvalsList = Array.isArray(payload.approvals) ? payload.approvals : (Array.isArray(s.approvals) ? s.approvals : []);
      const extraMembers = Array.isArray(s.team_members)
        ? s.team_members
            .filter((m) => String(m.role_in_team || '').toLowerCase() === 'member' && m.name)
            .map((m) => m.name)
        : [];
      const picLabel = s.pic_operator || s.pic_operator_name || s.submitted_by_name || 'Operator';
      const operatorDisplay = extraMembers.length > 0 ? `${picLabel} (Tim: ${extraMembers.join(', ')})` : picLabel;
      const warehouseDisplay = s.covered_areas_label
        ? `${s.warehouse_name || '-'} (${s.covered_areas_label})`
        : (s.warehouse_name || '-');
      const submittedDisplay = s.submitted_at
        ? `${formatDate(s.opname_date || s.created_at)} (Diajukan: ${formatDate(s.submitted_at)})`
        : formatDate(s.opname_date || s.created_at);

      currentViewingActivity = {
        id: s.id,
        namaKegiatan: s.title,
        gudang: warehouseDisplay,
        tanggal: submittedDisplay,
        operator: operatorDisplay,
        status: st,
        rawStatus: s.status,
        summary: s.summary || {},
        operatorNotes: s.notes || '',
        decisionNotes: s.approval_notes || s.rejection_reason || '',
        decidedAt: s.approved_at || s.rejected_at ? formatDate(s.approved_at || s.rejected_at) : null,
        decidedBy: s.approved_by_name || s.rejected_by_name || 'Pimpinan ACM',
        approvals: approvalsList,
        items: rawItems.map((it) => ({
          kode: it.item_code,
          nama: it.item_name,
          area: it.area_name || '-',
          satuan: it.unit_code || '',
          stokSistem: it.system_qty,
          stokFisik: it.physical_qty !== null && it.physical_qty !== undefined ? it.physical_qty : null,
          discrepancy: it.discrepancy_qty
        }))
      };

      if (detailSubActivity) detailSubActivity.textContent = currentViewingActivity.namaKegiatan;
      if (detailSubWarehouse) detailSubWarehouse.textContent = currentViewingActivity.gudang;
      if (infoNamaKegiatan) infoNamaKegiatan.textContent = currentViewingActivity.namaKegiatan;
      if (infoGudang) infoGudang.textContent = currentViewingActivity.gudang;
      if (infoTanggal) infoTanggal.textContent = currentViewingActivity.tanggal;
      if (infoOperator) infoOperator.textContent = currentViewingActivity.operator;

      renderDetailHeaderStatus(currentViewingActivity.status);

      const items = currentViewingActivity.items || [];
      const sum = currentViewingActivity.summary || {};
      const totalExamined = sum.examined !== undefined ? sum.examined : (sum.total || items.length);
      const totalMatched = sum.matched !== undefined ? sum.matched : items.filter(i => Number(i.discrepancy) === 0).length;
      const totalDiff = sum.discrepancy !== undefined ? sum.discrepancy : items.filter(i => Number(i.discrepancy) !== 0).length;

      if (detailStatTotal) detailStatTotal.textContent = totalExamined;
      if (detailStatMatch) detailStatMatch.textContent = totalMatched;
      if (detailStatDiff) detailStatDiff.textContent = totalDiff;

      renderDetailItemsTable(items);

      if (detailOperatorNotesText) {
        let notesHtml = escapeHtml(currentViewingActivity.operatorNotes || 'Tidak ada catatan yang dimasukkan oleh operator untuk kegiatan stock opname ini.');
        if (currentViewingActivity.approvals && currentViewingActivity.approvals.length > 0) {
          notesHtml += '<div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #E2E8F0;"><strong>Riwayat Keputusan:</strong><ul style="margin: 8px 0 0 18px; padding: 0; font-size: 13px; color: #334155;">';
          currentViewingActivity.approvals.forEach((ap) => {
            const label = String(ap.decision || '').toLowerCase() === 'approved' ? 'Disetujui' : 'Ditolak';
            const who = escapeHtml(ap.decided_by_name || 'Pimpinan');
            const when = ap.decided_at ? formatDate(ap.decided_at) : '-';
            const reason = ap.notes ? ` — ${escapeHtml(ap.notes)}` : '';
            notesHtml += `<li style="margin-bottom: 4px;"><strong>${label}</strong> oleh ${who} (${when})${reason}</li>`;
          });
          notesHtml += '</ul></div>';
        }
        detailOperatorNotesText.innerHTML = notesHtml;
      }

      configureDecisionSection(currentViewingActivity);
      switchDetailTab('items');

      if (approvalListView) approvalListView.style.display = 'none';
      if (approvalDetailView) approvalDetailView.style.display = 'block';

      if (pushState) {
        window.history.pushState({ activityId: currentViewingActivity.id }, '', `persetujuan.html?id=${currentViewingActivity.id}`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Error loading session detail:', err);
      showToast('Gagal memuat rincian sesi stock opname.', 'error');
    }
  }

  function closeApprovalDetail({ pushState = true } = {}) {
    currentViewingActivity = null;
    if (approvalDetailView) approvalDetailView.style.display = 'none';
    if (approvalListView) approvalListView.style.display = 'block';

    if (pushState) {
      window.history.pushState({}, '', 'persetujuan.html');
    }

    fetchApprovalActivities();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderDetailHeaderStatus(status) {
    if (!detailStatusBadge) return;
    if (status === 'approved') {
      detailStatusBadge.className = 'status-pill status-approved';
      detailStatusBadge.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="badge-icon">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
        <span class="badge-text">Disetujui</span>
      `;
    } else if (status === 'rejected') {
      detailStatusBadge.className = 'status-pill status-rejected';
      detailStatusBadge.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="badge-icon">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
        <span class="badge-text">Ditolak</span>
      `;
    } else {
      detailStatusBadge.className = 'status-pill status-pending';
      detailStatusBadge.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="badge-icon">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
        <span class="badge-text">Menunggu Persetujuan</span>
      `;
    }
  }

  function renderDetailItemsTable(items) {
    if (!detailItemsTableBody) return;
    if (!items || items.length === 0) {
      detailItemsTableBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align: center; color: #64748B; padding: 24px;">
            Tidak ada data rincian barang untuk kegiatan ini.
          </td>
        </tr>
      `;
      return;
    }

    let html = '';
    items.forEach((it, idx) => {
      const unitLabel = it.satuan ? ` ${escapeHtml(it.satuan)}` : '';
      const isExamined = it.stokFisik !== null && it.stokFisik !== undefined && it.stokFisik !== '-';
      let diffBadge = '';

      if (!isExamined) {
        diffBadge = `<span class="diff-badge diff-zero" style="background:#F1F5F9;color:#64748B;">Belum Diperiksa</span>`;
      } else {
        const diff = Number(it.discrepancy !== undefined && it.discrepancy !== null ? it.discrepancy : (Number(it.stokFisik) - Number(it.stokSistem || 0)));
        if (diff > 0) {
          diffBadge = `<span class="diff-badge diff-positive">+${diff}${unitLabel}</span>`;
        } else if (diff < 0) {
          diffBadge = `<span class="diff-badge diff-negative">${diff}${unitLabel}</span>`;
        } else {
          diffBadge = `<span class="diff-badge diff-zero">0${unitLabel}</span>`;
        }
      }

      html += `
        <tr>
          <td style="color: #64748B; font-weight: 600;">${idx + 1}</td>
          <td style="font-weight: 700; color: #0F172A;">${escapeHtml(it.kode)}</td>
          <td>${escapeHtml(it.nama)}</td>
          <td><span style="font-weight: 600; color: #475569;">${escapeHtml(it.area || '-')}</span></td>
          <td style="text-align: right; font-weight: 600; color: #334155;">${it.stokSistem}${unitLabel}</td>
          <td style="text-align: right; font-weight: 700; color: #0F172A;">${isExamined ? `${it.stokFisik}${unitLabel}` : '-'}</td>
          <td style="text-align: center;">${diffBadge}</td>
        </tr>
      `;
    });

    detailItemsTableBody.innerHTML = html;
  }

  function switchDetailTab(tabKey) {
    if (tabBtnItems) {
      tabBtnItems.classList.toggle('is-active', tabKey === 'items');
      tabBtnItems.setAttribute('aria-selected', tabKey === 'items' ? 'true' : 'false');
    }
    if (tabBtnNotes) {
      tabBtnNotes.classList.toggle('is-active', tabKey === 'notes');
      tabBtnNotes.setAttribute('aria-selected', tabKey === 'notes' ? 'true' : 'false');
    }
    if (tabPanelItems) tabPanelItems.style.display = tabKey === 'items' ? 'block' : 'none';
    if (tabPanelNotes) tabPanelNotes.style.display = tabKey === 'notes' ? 'block' : 'none';
  }

  function configureDecisionSection(activity) {
    if (activity.status === 'pending') {
      if (decisionActionSection) decisionActionSection.style.display = 'block';
      if (decisionReadOnlyCard) decisionReadOnlyCard.style.display = 'none';
      if (decisionNoteInput) decisionNoteInput.value = '';
    } else {
      if (decisionActionSection) decisionActionSection.style.display = 'none';
      if (decisionReadOnlyCard) {
        decisionReadOnlyCard.style.display = 'flex';
        decisionReadOnlyCard.className = `detail-decision-readonly is-${activity.status}`;

        const isApp = activity.status === 'approved';
        if (readonlyDecisionTitle) {
          readonlyDecisionTitle.textContent = isApp ? 'Hasil Telah Disetujui' : 'Hasil Telah Ditolak';
        }

        const dateStr = activity.decidedAt || 'Telah diproses';
        const decider = activity.decidedBy || 'Pimpinan ACM';
        if (readonlyDecisionMeta) {
          readonlyDecisionMeta.textContent = `${isApp ? 'Disetujui' : 'Ditolak'} oleh ${decider} pada ${dateStr}`;
        }

        if (readonlyDecisionNotesText) {
          readonlyDecisionNotesText.textContent = activity.decisionNotes
            ? activity.decisionNotes
            : (isApp ? 'Disetujui tanpa catatan tambahan.' : 'Ditolak tanpa rincian catatan.');
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. APPROVE & REJECT DECISION MODALS
  // ---------------------------------------------------------------------------
  function openApproveModal() {
    if (!currentViewingActivity) return;
    if (modalApproveActivityName) modalApproveActivityName.textContent = currentViewingActivity.namaKegiatan;
    if (modalApproveWarehouseName) modalApproveWarehouseName.textContent = currentViewingActivity.gudang;

    const note = (decisionNoteInput ? decisionNoteInput.value : '').trim();
    if (modalApproveNotePreview && modalApproveNoteText) {
      if (note) {
        modalApproveNoteText.textContent = `"${note}"`;
        modalApproveNotePreview.style.display = 'block';
      } else {
        modalApproveNotePreview.style.display = 'none';
      }
    }

    if (approveModal) {
      approveModal.classList.add('is-active');
      approveModal.setAttribute('aria-hidden', 'false');
    }
  }

  function closeApproveModal() {
    if (approveModal) {
      approveModal.classList.remove('is-active');
      approveModal.setAttribute('aria-hidden', 'true');
    }
  }

  let isSubmittingApprove = false;
  let isSubmittingReject = false;

  async function executeApprove() {
    if (!currentViewingActivity || isSubmittingApprove) return;
    isSubmittingApprove = true;
    const note = (decisionNoteInput ? decisionNoteInput.value : '').trim();

    try {
      if (btnConfirmApprove) {
        btnConfirmApprove.disabled = true;
        btnConfirmApprove.textContent = 'Memproses...';
      }

      const res = await (apiFetch || window.OSTOCK_API_CONFIG.apiFetch)(`/opname/sessions/${currentViewingActivity.id}/approve`, {
        method: 'POST',
        body: { notes: note || null }
      });

      const data = res && res.data ? res.data : res;
      if (res && res.ok) {
        closeApproveModal();
        hideAlertBanner();
        showToast(`Stock Opname "${currentViewingActivity.namaKegiatan}" berhasil disetujui. Stok sistem telah disesuaikan.`, 'success');
        await openApprovalDetail(currentViewingActivity.id, { pushState: false });
      } else {
        closeApproveModal();
        const msg = (data && data.message) || 'Gagal menyetujui kegiatan.';
        if (res && res.status === 409 && data && data.code === 'STALE_STOCK_CONFLICT') {
          const conflicts = Array.isArray(data.errors)
            ? data.errors
            : (data.details && Array.isArray(data.details.conflicts) ? data.details.conflicts : []);
          const detailText = conflicts.length > 0
            ? ' (' + conflicts.map((c) => `${c.item_code}: v${c.expected_version} -> v${c.actual_version}, stok ${c.snapshot_qty} -> ${c.live_qty}`).join('; ') + ')'
            : '';
          showAlertBanner(
            `${msg}${detailText} Silakan klik "Tolak" untuk mengembalikan kegiatan ke Operator agar dilakukan rekonsiliasi dan hitung ulang.`,
            'error'
          );
          showToast(msg, 'error');
        } else {
          showAlertBanner(msg, 'error');
          showToast(msg, 'error');
        }
      }
    } catch (err) {
      console.error('Approve error:', err);
      closeApproveModal();
      showToast('Gagal memproses persetujuan: ' + err.message, 'error');
    } finally {
      isSubmittingApprove = false;
      if (btnConfirmApprove) {
        btnConfirmApprove.disabled = false;
        btnConfirmApprove.textContent = 'Ya, Setujui Hasil';
      }
    }
  }

  function openRejectModal() {
    if (!currentViewingActivity) return;
    if (modalRejectActivityName) modalRejectActivityName.textContent = currentViewingActivity.namaKegiatan;
    if (modalRejectWarehouseName) modalRejectWarehouseName.textContent = currentViewingActivity.gudang;

    if (rejectReasonTextarea) {
      rejectReasonTextarea.value = (decisionNoteInput ? decisionNoteInput.value : '').trim();
    }
    if (rejectReasonError) rejectReasonError.style.display = 'none';

    if (rejectModal) {
      rejectModal.classList.add('is-active');
      rejectModal.setAttribute('aria-hidden', 'false');
    }
  }

  function closeRejectModal() {
    if (rejectModal) {
      rejectModal.classList.remove('is-active');
      rejectModal.setAttribute('aria-hidden', 'true');
    }
  }

  async function executeReject() {
    if (!currentViewingActivity || isSubmittingReject) return;
    const reason = (rejectReasonTextarea ? rejectReasonTextarea.value : '').trim();

    if (!reason || reason.length < 3) {
      if (rejectReasonError) rejectReasonError.style.display = 'block';
      if (rejectReasonTextarea) rejectReasonTextarea.focus();
      return;
    }

    isSubmittingReject = true;
    try {
      if (btnConfirmReject) {
        btnConfirmReject.disabled = true;
        btnConfirmReject.textContent = 'Menolak...';
      }

      const res = await (apiFetch || window.OSTOCK_API_CONFIG.apiFetch)(`/opname/sessions/${currentViewingActivity.id}/reject`, {
        method: 'POST',
        body: { reason: reason }
      });

      const data = res && res.data ? res.data : res;
      if (res && res.ok) {
        closeRejectModal();
        hideAlertBanner();
        showToast(`Hasil Stock Opname "${currentViewingActivity.namaKegiatan}" telah ditolak dan dikembalikan ke operator.`, 'info');
        await openApprovalDetail(currentViewingActivity.id, { pushState: false });
      } else {
        closeRejectModal();
        const msg = (data && data.message) || 'Gagal menolak kegiatan.';
        showToast(msg, 'error');
      }
    } catch (err) {
      console.error('Reject error:', err);
      closeRejectModal();
      showToast('Gagal menolak kegiatan: ' + err.message, 'error');
    } finally {
      isSubmittingReject = false;
      if (btnConfirmReject) {
        btnConfirmReject.disabled = false;
        btnConfirmReject.textContent = 'Ya, Tolak Hasil';
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. EVENT LISTENERS SETUP
  // ---------------------------------------------------------------------------
  let listenersAttached = false;

  function attachEventListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    // Search input (debounced live API query)
    if (searchApprovalInput) {
      searchApprovalInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        state.currentPage = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          fetchApprovalActivities();
        }, 250);
      });
    }

    // Status filter
    if (filterApprovalStatus) {
      filterApprovalStatus.addEventListener('change', (e) => {
        state.statusFilter = e.target.value;
        state.currentPage = 1;
        fetchApprovalActivities();
      });
    }

    // Reset / Refresh filter buttons
    const resetFn = () => {
      state.searchQuery = '';
      state.statusFilter = 'all';
      state.currentPage = 1;
      if (searchApprovalInput) searchApprovalInput.value = '';
      if (filterApprovalStatus) filterApprovalStatus.value = 'all';
      fetchApprovalActivities();
    };

    if (btnFilterToggle) btnFilterToggle.addEventListener('click', resetFn);
    if (btnResetEmptyFilter) btnResetEmptyFilter.addEventListener('click', resetFn);

    // Back to list button
    if (btnBackToList) {
      btnBackToList.addEventListener('click', () => {
        closeApprovalDetail({ pushState: true });
      });
    }

    // Detail tabs
    if (tabBtnItems) {
      tabBtnItems.addEventListener('click', () => switchDetailTab('items'));
    }
    if (tabBtnNotes) {
      tabBtnNotes.addEventListener('click', () => switchDetailTab('notes'));
    }

    // Trigger Decision Modals
    if (btnTriggerApprove) {
      btnTriggerApprove.addEventListener('click', openApproveModal);
    }
    if (btnTriggerReject) {
      btnTriggerReject.addEventListener('click', openRejectModal);
    }

    // Approve Modal actions
    if (btnCancelApprove) btnCancelApprove.addEventListener('click', closeApproveModal);
    if (btnConfirmApprove) btnConfirmApprove.addEventListener('click', executeApprove);

    // Reject Modal actions
    if (btnCancelReject) btnCancelReject.addEventListener('click', closeRejectModal);
    if (btnConfirmReject) btnConfirmReject.addEventListener('click', executeReject);

    // Close modals on clicking overlay backdrop
    [approveModal, rejectModal].filter(Boolean).forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          closeApproveModal();
          closeRejectModal();
        }
      });
    });

    // Keyboard navigation (ESC closes modals and notifications)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeApproveModal();
        closeRejectModal();
        if (notificationDropdown) notificationDropdown.classList.remove('is-open');
        if (appLayout && appLayout.classList.contains('sidebar-open') && window.innerWidth <= 768) {
          if (window.OSTOCK_SIDEBAR) window.OSTOCK_SIDEBAR.close();
        }
      }
    });

    // Notification dropdown toggle
    if (notificationBtn && notificationDropdown) {
      notificationBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notificationDropdown.classList.toggle('is-open');
      });

      document.addEventListener('click', (e) => {
        if (!notificationDropdown.contains(e.target) && !notificationBtn.contains(e.target)) {
          notificationDropdown.classList.remove('is-open');
        }
      });
    }

    // Logout handlers (both navbar dropdown and sidebar bottom)
    const doLogout = async () => {
      try {
        if (apiFetch && ENDPOINTS && ENDPOINTS.auth && ENDPOINTS.auth.logout) {
          await apiFetch(ENDPOINTS.auth.logout, { method: 'POST', body: {} });
        }
      } catch (_e) {
        // ignore
      }
      window.location.replace('index.html');
    };

    if (logoutBtn) logoutBtn.addEventListener('click', doLogout);
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', doLogout);

    // Browser back / forward buttons (popstate)
    window.addEventListener('popstate', (e) => {
      const params = new URLSearchParams(window.location.search || '');
      const id = params.get('id');
      if (id) {
        openApprovalDetail(id, { pushState: false });
      } else {
        closeApprovalDetail({ pushState: false });
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 9. AUTH BOOTSTRAP & PAGE INITIALIZATION
  // ---------------------------------------------------------------------------
  async function initApprovalPage() {
    try {
      if (apiFetch && ENDPOINTS && ENDPOINTS.auth && ENDPOINTS.auth.me) {
        const res = await apiFetch(ENDPOINTS.auth.me);
        if (!res || !res.ok || !res.data || !res.data.authenticated || !res.data.user) {
          window.location.replace('index.html');
          return;
        }
        const user = res.data.user;

        if (user.must_change_password) {
          window.location.replace('change-password.html');
          return;
        }

        const role = String(user.role || '').toLowerCase();
        if (role !== 'pimpinan') {
          showAlertBanner('Halaman Persetujuan Stock Opname khusus untuk hak akses Pimpinan.', 'error');
          setTimeout(() => {
            window.location.replace('dashboard.html');
          }, 1200);
          return;
        }

        if (sidebarPimpinanName) {
          sidebarPimpinanName.textContent = user.name || 'Pimpinan ACM';
        }
      }
    } catch (_err) {
      showAlertBanner('Gagal memverifikasi sesi pengguna.', 'error');
    }

    attachEventListeners();

    // Check if URL has ?id=... on initial load
    const params = new URLSearchParams(window.location.search || '');
    const initialId = params.get('id');
    if (initialId) {
      await fetchApprovalActivities();
      await openApprovalDetail(initialId, { pushState: false });
    } else {
      await fetchApprovalActivities();
    }

    if (window.OSTOCK_REALTIME) {
      const syncApprovalView = (payload) => {
        fetchApprovalActivities();
        if (currentViewingActivity && payload && Number(payload.sessionId || payload.entityId) === Number(currentViewingActivity.id)) {
          openApprovalDetail(currentViewingActivity.id, { pushState: false });
        }
      };
      window.OSTOCK_REALTIME.subscribe(
        ['opname:submitted', 'opname:approved', 'opname:rejected', 'approval:updated'],
        syncApprovalView,
        { debounceMs: 250 }
      );
      window.OSTOCK_REALTIME.onReconnect(() => syncApprovalView(null));
    }
  }

  initApprovalPage();
});
