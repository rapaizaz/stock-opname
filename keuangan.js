/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - KEUANGAN CONTROLLER (PHASE 5.1 PREVIEW)
 * Isolated read-only UI/UX simulation module.
 * - Does NOT touch production inventory, stock opname, or backend financial APIs.
 * - Uses a replaceable FinanceSimulationProvider interface for future Phase 5.2+.
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const now = new Date();
  const DEFAULT_MONTH = now.getMonth() + 1;
  const DEFAULT_YEAR = now.getFullYear();

  const MONTH_NAMES = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  const EXPENSE_CATEGORIES = [
    { name: 'Material Painting', color: '#0066FF' },
    { name: 'Operasional', color: '#10B981' },
    { name: 'Peralatan', color: '#F59E0B' },
    { name: 'Maintenance', color: '#8B5CF6' },
    { name: 'Lainnya', color: '#64748B' }
  ];

  /* =========================================================================
     1. ISOLATED SIMULATION DATA PROVIDER (REPLACEABLE INTERFACE)
     ========================================================================= */
  function buildMockSimulationDataset() {
    const records = [];
    let seq = 1;

    function pad2(n) {
      return String(n).padStart(2, '0');
    }

    function addTx(year, month, day, type, category, description, amount) {
      const mm = pad2(month);
      const dd = pad2(day);
      records.push({
        id: seq,
        code: `SIM-${year}${mm}-${String(seq).padStart(4, '0')}`,
        date: `${year}-${mm}-${dd}`,
        year,
        month,
        day,
        type, // 'income' | 'expense'
        category,
        description,
        amount
      });
      seq += 1;
    }

    // Current Month & Year: exactly 128 transactions ->
    // Total Pemasukan = Rp 125.000.000, Total Pengeluaran = Rp 82.500.000, Selisih = Rp 42.500.000
    const daysInCurMonth = new Date(DEFAULT_YEAR, DEFAULT_MONTH, 0).getDate();
    const incomeTemplates = [
      'Penerimaan pembayaran jasa painting batch',
      'Pelunasan jasa pengecatan komponen otomotif',
      'Penerimaan kontrak jasa finishing painting',
      'Pembayaran termin layanan powder & spray painting'
    ];
    const expenseCatalog = [
      { category: 'Material Painting', desc: 'Pembelian cat industri primer & top coat' },
      { category: 'Material Painting', desc: 'Pembelian thinner & pelarut industri' },
      { category: 'Material Painting', desc: 'Pembelian material pendukung masking & amplas' },
      { category: 'Operasional', desc: 'Biaya operasional produksi & utilitas bengkel' },
      { category: 'Peralatan', desc: 'Pengadaan nozzle spray gun & perlengkapan kerja' },
      { category: 'Maintenance', desc: 'Biaya maintenance mesin painting & kompresor' },
      { category: 'Lainnya', desc: 'Biaya logistik & perlengkapan K3 area kerja' }
    ];

    // 48 Income transactions summing exactly to Rp 125.000.000
    // 40 x 2.500.000 = 100.000.000 + 8 x 3.125.000 = 25.000.000 -> 125.000.000
    for (let i = 0; i < 48; i++) {
      const day = (i % daysInCurMonth) + 1;
      const amt = i < 40 ? 2500000 : 3125000;
      const desc = `${incomeTemplates[i % incomeTemplates.length]} #${i + 1}`;
      addTx(DEFAULT_YEAR, DEFAULT_MONTH, day, 'income', 'Jasa Painting', desc, amt);
    }

    // 80 Expense transactions summing exactly to Rp 82.500.000
    // Distribution:
    // Material Painting: 32 x 1.250.000 = 40.000.000
    // Operasional:       20 x 1.000.000 = 20.000.000
    // Peralatan:         10 x 900.000   =  9.000.000
    // Maintenance:       10 x 850.000   =  8.500.000
    // Lainnya:            8 x 625.000   =  5.000.000
    // Total = 80 tx, Rp 82.500.000
    const expensePlan = [
      { count: 32, amount: 1250000, catIdx: [0, 1, 2] },
      { count: 20, amount: 1000000, catIdx: [3] },
      { count: 10, amount: 900000, catIdx: [4] },
      { count: 10, amount: 850000, catIdx: [5] },
      { count: 8, amount: 625000, catIdx: [6] }
    ];
    let expCounter = 0;
    expensePlan.forEach((plan) => {
      for (let j = 0; j < plan.count; j++) {
        const day = (expCounter % daysInCurMonth) + 1;
        const tmpl = expenseCatalog[plan.catIdx[j % plan.catIdx.length]];
        addTx(DEFAULT_YEAR, DEFAULT_MONTH, day, 'expense', tmpl.category, `${tmpl.desc} #${expCounter + 1}`, plan.amount);
        expCounter += 1;
      }
    });

    // Other months in DEFAULT_YEAR so Yearly view (Jan..Des) & month switching are rich
    for (let m = 1; m <= 12; m++) {
      if (m === DEFAULT_MONTH) continue;
      for (let k = 0; k < 4; k++) {
        addTx(DEFAULT_YEAR, m, 5 + k * 6, 'income', 'Jasa Painting', `${incomeTemplates[k % incomeTemplates.length]} (${MONTH_SHORT[m - 1]})`, 22000000 + (m * 500000));
      }
      addTx(DEFAULT_YEAR, m, 6, 'expense', 'Material Painting', `Pembelian cat industri (${MONTH_SHORT[m - 1]})`, 28000000 + (m * 250000));
      addTx(DEFAULT_YEAR, m, 12, 'expense', 'Operasional', `Biaya operasional produksi (${MONTH_SHORT[m - 1]})`, 15000000);
      addTx(DEFAULT_YEAR, m, 18, 'expense', 'Peralatan', `Pengadaan perlengkapan spray (${MONTH_SHORT[m - 1]})`, 7500000);
      addTx(DEFAULT_YEAR, m, 22, 'expense', 'Maintenance', `Biaya maintenance mesin painting (${MONTH_SHORT[m - 1]})`, 6500000);
      addTx(DEFAULT_YEAR, m, 26, 'expense', 'Lainnya', `Biaya pendukung workshop (${MONTH_SHORT[m - 1]})`, 4000000);
    }

    // Previous year sample transactions
    for (let m = 1; m <= 12; m++) {
      addTx(DEFAULT_YEAR - 1, m, 10, 'income', 'Jasa Painting', `Penerimaan pembayaran jasa painting (${MONTH_SHORT[m - 1]} ${DEFAULT_YEAR - 1})`, 78000000 + (m * 1000000));
      addTx(DEFAULT_YEAR - 1, m, 15, 'expense', 'Material Painting', `Pembelian cat industri & thinner (${MONTH_SHORT[m - 1]} ${DEFAULT_YEAR - 1})`, 32000000);
      addTx(DEFAULT_YEAR - 1, m, 20, 'expense', 'Operasional', `Biaya operasional produksi (${MONTH_SHORT[m - 1]} ${DEFAULT_YEAR - 1})`, 18000000);
      addTx(DEFAULT_YEAR - 1, m, 24, 'expense', 'Maintenance', `Biaya maintenance mesin painting (${MONTH_SHORT[m - 1]} ${DEFAULT_YEAR - 1})`, 7000000);
    }

    return records;
  }

  const FinanceSimulationProvider = {
    _data: buildMockSimulationDataset(),

    async queryTransactions({ mode, month, year }) {
      const periodTx = this._data.filter((tx) => {
        if (tx.year !== Number(year)) return false;
        if (mode === 'monthly') {
          return tx.month === Number(month);
        }
        return true;
      });
      return periodTx.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    },

    async queryChartSeries({ anchorYear, anchorMonth, mode, rangeKey }) {
      const yAnchor = Number(anchorYear);
      const mAnchor = mode === 'yearly' ? 12 : Number(anchorMonth);
      const pad2 = (n) => String(n).padStart(2, '0');

      const monthCountMap = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 };
      const monthsSpan = monthCountMap[rangeKey] || 1;
      const differsFromPagePeriod =
        (mode === 'monthly' && rangeKey !== '1M') ||
        (mode === 'yearly' && rangeKey !== '1Y');

      if (rangeKey === '1M') {
        const targetMonth = mode === 'yearly' ? 12 : mAnchor;
        const daysCount = new Date(yAnchor, targetMonth, 0).getDate();
        const dailyIncome = new Array(daysCount).fill(0);
        const dailyExpense = new Array(daysCount).fill(0);

        this._data.forEach((tx) => {
          if (tx.year === yAnchor && tx.month === targetMonth) {
            const idx = Number(tx.day) - 1;
            if (idx >= 0 && idx < daysCount) {
              if (tx.type === 'income') dailyIncome[idx] += Number(tx.amount || 0);
              else if (tx.type === 'expense') dailyExpense[idx] += Number(tx.amount || 0);
            }
          }
        });

        const mm = pad2(targetMonth);
        const points = [];
        let hasAnyTx = false;
        for (let d = 1; d <= daysCount; d++) {
          const dd = pad2(d);
          const inc = dailyIncome[d - 1];
          const exp = dailyExpense[d - 1];
          if (inc !== 0 || exp !== 0) hasAnyTx = true;
          points.push({
            time: `${yAnchor}-${mm}-${dd}`,
            labelDate: `${d} ${MONTH_NAMES[targetMonth - 1]} ${yAnchor}`,
            income: inc,
            expense: exp,
            net: inc - exp
          });
        }

        return {
          points,
          hasData: hasAnyTx,
          granularity: 'daily',
          startLabel: `1 ${MONTH_SHORT[targetMonth - 1]} ${yAnchor}`,
          endLabel: `${daysCount} ${MONTH_SHORT[targetMonth - 1]} ${yAnchor}`,
          differsFromPagePeriod
        };
      }

      // 3M, 6M, 1Y -> chronological monthly buckets ending at (yAnchor, mAnchor)
      const buckets = [];
      for (let offset = monthsSpan - 1; offset >= 0; offset--) {
        const d = new Date(yAnchor, mAnchor - 1 - offset, 1);
        const by = d.getFullYear();
        const bm = d.getMonth() + 1;
        buckets.push({
          year: by,
          month: bm,
          time: `${by}-${pad2(bm)}-01`,
          labelDate: `${MONTH_NAMES[bm - 1]} ${by}`,
          income: 0,
          expense: 0
        });
      }

      const bucketMap = new Map(buckets.map((b) => [`${b.year}-${b.month}`, b]));
      let hasAnyTx = false;
      this._data.forEach((tx) => {
        const key = `${tx.year}-${tx.month}`;
        const bucket = bucketMap.get(key);
        if (!bucket) return;
        hasAnyTx = true;
        if (tx.type === 'income') bucket.income += Number(tx.amount || 0);
        else if (tx.type === 'expense') bucket.expense += Number(tx.amount || 0);
      });

      const points = buckets.map((b) => ({
        time: b.time,
        labelDate: b.labelDate,
        income: b.income,
        expense: b.expense,
        net: b.income - b.expense
      }));

      const first = buckets[0];
      const last = buckets[buckets.length - 1];
      return {
        points,
        hasData: hasAnyTx,
        granularity: 'monthly',
        startLabel: `${MONTH_SHORT[first.month - 1]} ${first.year}`,
        endLabel: `${MONTH_SHORT[last.month - 1]} ${last.year}`,
        differsFromPagePeriod
      };
    }
  };

  /* =========================================================================
     2. STATE & DOM REFERENCES
     ========================================================================= */
  const state = {
    mode: 'monthly', // 'monthly' | 'yearly'
    month: DEFAULT_MONTH,
    year: DEFAULT_YEAR,
    chartRange: '1M', // '1M' | '3M' | '6M' | '1Y'
    showIncome: true,
    showExpense: true,
    search: '',
    typeFilter: 'all',
    categoryFilter: 'all',
    page: 1,
    pageSize: 8,
    periodTransactions: [],
    filteredTransactions: [],
    chartPointsByTime: new Map()
  };

  const els = {
    notificationBtn: document.getElementById('notificationBtn'),
    notificationDropdown: document.getElementById('notificationDropdown'),
    userDropdown: document.getElementById('userDropdown'),

    btnModeMonthly: document.getElementById('btnModeMonthly'),
    btnModeYearly: document.getElementById('btnModeYearly'),
    filterMonth: document.getElementById('filterMonth'),
    filterYear: document.getElementById('filterYear'),
    btnResetPeriod: document.getElementById('btnResetPeriod'),
    btnExportFinanceExcel: document.getElementById('btnExportFinanceExcel'),
    btnPrintFinance: document.getElementById('btnPrintFinance'),
    printOnlyBanner: document.getElementById('printOnlyBanner'),

    statTotalIncome: document.getElementById('statTotalIncome'),
    statTotalExpense: document.getElementById('statTotalExpense'),
    statCashFlowDiff: document.getElementById('statCashFlowDiff'),
    statTotalTx: document.getElementById('statTotalTx'),

    tvChartStage: document.getElementById('tvChartStage'),
    areaChartContainer: document.getElementById('financeAreaChart'),
    tvChartTooltip: document.getElementById('tvChartTooltip'),
    chartRangeLabel: document.getElementById('chartRangeLabel'),
    toggleIncomeSeries: document.getElementById('toggleIncomeSeries'),
    toggleExpenseSeries: document.getElementById('toggleExpenseSeries'),
    btnChartZoomIn: document.getElementById('btnChartZoomIn'),
    btnChartZoomOut: document.getElementById('btnChartZoomOut'),
    btnChartResetZoom: document.getElementById('btnChartResetZoom'),
    barChartState: document.getElementById('barChartState'),
    doughnutCanvas: document.getElementById('expenseDoughnutChart'),
    doughnutChartState: document.getElementById('doughnutChartState'),
    expenseLegendList: document.getElementById('expenseLegendList'),
    expenseTotalFooterVal: document.getElementById('expenseTotalFooterVal'),

    searchTxInput: document.getElementById('searchTxInput'),
    filterTxType: document.getElementById('filterTxType'),
    filterTxCategory: document.getElementById('filterTxCategory'),
    txTableBody: document.getElementById('txTableBody'),
    txEmptyState: document.getElementById('txEmptyState'),
    txPaginationSummary: document.getElementById('txPaginationSummary'),
    txPaginationControls: document.getElementById('txPaginationControls'),
    toastContainer: document.getElementById('toastContainer')
  };

  let tvChartInstance = null;
  let incomeSeriesApi = null;
  let expenseSeriesApi = null;
  let tvResizeObserver = null;
  let doughnutChartInstance = null;

  /* =========================================================================
     3. FORMATTERS & HELPERS
     ========================================================================= */
  function formatRupiah(value) {
    const num = Number(value || 0);
    const abs = Math.abs(Math.round(num));
    const formatted = abs.toLocaleString('id-ID');
    return num < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
  }

  function formatDateId(isoDate) {
    if (!isoDate) return '-';
    const parts = String(isoDate).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str === undefined || str === null ? '' : String(str);
    return div.innerHTML;
  }

  function showToast(message, type = 'info') {
    if (!els.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, 3000);
  }

  function getPeriodLabel() {
    if (state.mode === 'yearly') {
      return `Tahun ${state.year} (Januari – Desember)`;
    }
    return `${MONTH_NAMES[state.month - 1]} ${state.year}`;
  }

  /* =========================================================================
     4. AUTH & SIDEBAR ROLE HYDRATION (NON-INTRUSIVE)
     ========================================================================= */
  async function hydrateSessionUser() {
    const apiConfig = window.OSTOCK_API_CONFIG;
    if (!apiConfig || typeof apiConfig.apiFetch !== 'function') return;
    try {
      const res = await apiConfig.apiFetch('/auth/me');
      if (!res || !res.ok || !res.data || !res.data.authenticated || !res.data.user) {
        window.location.replace('index.html');
        return;
      }
      const user = res.data.user;
      if (user.must_change_password) {
        window.location.replace('change-password.html');
        return;
      }
      const role = String(user.role || '').trim().toLowerCase();
      if (role !== 'pimpinan') {
        showToast('Akses ditolak. Halaman Keuangan hanya dapat diakses oleh Pimpinan.', 'error');
        setTimeout(() => window.location.replace('dashboard.html'), 600);
        return;
      }
      const navPersetujuan = document.getElementById('navPersetujuanItem');
      const navKeuangan = document.getElementById('navKeuanganItem');
      const navManageUser = document.getElementById('navManageUserItem');
      if (navPersetujuan) navPersetujuan.style.display = 'block';
      if (navKeuangan) navKeuangan.style.display = 'block';
      if (navManageUser) navManageUser.style.display = 'none';
    } catch (_err) {
      // Allow isolated preview if backend unreachable
    }
  }

  /* =========================================================================
     5. RENDER SUMMARY CARDS, CHARTS & TABLE
     ========================================================================= */
  function renderSummaryCards(transactions) {
    let totalIncome = 0;
    let totalExpense = 0;
    transactions.forEach((tx) => {
      if (tx.type === 'income') totalIncome += Number(tx.amount || 0);
      else if (tx.type === 'expense') totalExpense += Number(tx.amount || 0);
    });
    const cashFlowDiff = totalIncome - totalExpense;

    if (els.statTotalIncome) els.statTotalIncome.textContent = formatRupiah(totalIncome);
    if (els.statTotalExpense) els.statTotalExpense.textContent = formatRupiah(totalExpense);
    if (els.statCashFlowDiff) els.statCashFlowDiff.textContent = formatRupiah(cashFlowDiff);
    if (els.statTotalTx) els.statTotalTx.textContent = transactions.length.toLocaleString('id-ID');
  }

  function formatCompactRupiah(val) {
    const n = Number(val || 0);
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1000000000) return `${sign}Rp ${(abs / 1000000000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
    if (abs >= 1000000) return `${sign}Rp ${(abs / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
    if (abs >= 1000) return `${sign}Rp ${(abs / 1000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb`;
    return `${sign}Rp ${Math.round(abs)}`;
  }

  function formatTvDateShort(timeStr) {
    if (!timeStr) return '';
    const parts = String(timeStr).split('-');
    if (parts.length !== 3) return String(timeStr);
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    if (state.chartRange === '1M') {
      return `${d} ${MONTH_SHORT[m - 1] || ''}`;
    }
    return `${MONTH_SHORT[m - 1] || ''} ${y}`;
  }

  function hideTvTooltip() {
    if (els.tvChartTooltip) {
      els.tvChartTooltip.classList.remove('is-visible');
    }
  }

  function ensureTvAreaChart() {
    if (tvChartInstance) return tvChartInstance;
    if (!els.areaChartContainer || !window.LightweightCharts) return null;

    const LWC = window.LightweightCharts;
    const initWidth = Math.max(260, els.areaChartContainer.clientWidth || 600);
    const initHeight = Math.max(220, els.areaChartContainer.clientHeight || 310);

    tvChartInstance = LWC.createChart(els.areaChartContainer, {
      width: initWidth,
      height: initHeight,
      layout: {
        background: { type: LWC.ColorType ? LWC.ColorType.Solid : 'solid', color: '#FFFFFF' },
        textColor: '#64748B',
        fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        fontSize: 11,
        attributionLogo: true
      },
      grid: {
        vertLines: { color: '#F1F5F9' },
        horzLines: { color: '#F1F5F9' }
      },
      crosshair: {
        mode: LWC.CrosshairMode ? LWC.CrosshairMode.Normal : 0,
        vertLine: {
          color: '#94A3B8',
          width: 1,
          style: LWC.LineStyle ? LWC.LineStyle.Dashed : 2,
          labelBackgroundColor: '#0F172A'
        },
        horzLine: {
          color: '#94A3B8',
          width: 1,
          style: LWC.LineStyle ? LWC.LineStyle.Dashed : 2,
          labelBackgroundColor: '#0F172A'
        }
      },
      rightPriceScale: {
        borderColor: '#E2E8F0',
        scaleMargins: { top: 0.16, bottom: 0.12 }
      },
      timeScale: {
        borderColor: '#E2E8F0',
        timeVisible: false,
        rightOffset: 1,
        barSpacing: 18,
        minBarSpacing: 4,
        tickMarkFormatter: (time) => formatTvDateShort(time)
      },
      localization: {
        locale: 'id-ID',
        priceFormatter: (price) => formatCompactRupiah(price),
        dateFormatter: (time) => {
          const pt = state.chartPointsByTime.get(String(time));
          return pt ? pt.labelDate : formatTvDateShort(time);
        }
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true
      }
    });

    const areaOptionsIncome = {
      lineColor: '#10B981',
      topColor: 'rgba(16, 185, 129, 0.28)',
      bottomColor: 'rgba(16, 185, 129, 0.0)',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 5,
      priceFormat: {
        type: 'custom',
        minMove: 1,
        formatter: (price) => formatCompactRupiah(price)
      }
    };

    const areaOptionsExpense = {
      lineColor: '#EF4444',
      topColor: 'rgba(239, 68, 68, 0.22)',
      bottomColor: 'rgba(239, 68, 68, 0.0)',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 5,
      priceFormat: {
        type: 'custom',
        minMove: 1,
        formatter: (price) => formatCompactRupiah(price)
      }
    };

    if (typeof tvChartInstance.addSeries === 'function' && LWC.AreaSeries) {
      incomeSeriesApi = tvChartInstance.addSeries(LWC.AreaSeries, areaOptionsIncome);
      expenseSeriesApi = tvChartInstance.addSeries(LWC.AreaSeries, areaOptionsExpense);
    } else if (typeof tvChartInstance.addAreaSeries === 'function') {
      incomeSeriesApi = tvChartInstance.addAreaSeries(areaOptionsIncome);
      expenseSeriesApi = tvChartInstance.addAreaSeries(areaOptionsExpense);
    }

    tvChartInstance.subscribeCrosshairMove((param) => {
      if (!els.tvChartTooltip || !els.tvChartStage) return;
      if (
        !param ||
        !param.point ||
        !param.time ||
        param.point.x < 0 ||
        param.point.y < 0 ||
        param.point.x > els.areaChartContainer.clientWidth ||
        param.point.y > els.areaChartContainer.clientHeight
      ) {
        hideTvTooltip();
        return;
      }

      const key = String(param.time);
      const pt = state.chartPointsByTime.get(key);
      if (!pt) {
        hideTvTooltip();
        return;
      }

      const netClass = pt.net >= 0 ? 'is-net-pos' : 'is-net-neg';
      const netPrefix = pt.net >= 0 ? '+' : '';
      els.tvChartTooltip.innerHTML = `
        <div class="tv-tooltip-date">${escapeHtml(pt.labelDate)}</div>
        ${state.showIncome ? `<div class="tv-tooltip-row"><span class="tv-tooltip-label"><span class="legend-dot" style="background:#10B981;"></span>Pemasukan</span><span class="tv-tooltip-val is-income">${formatRupiah(pt.income)}</span></div>` : ''}
        ${state.showExpense ? `<div class="tv-tooltip-row"><span class="tv-tooltip-label"><span class="legend-dot" style="background:#EF4444;"></span>Pengeluaran</span><span class="tv-tooltip-val is-expense">${formatRupiah(pt.expense)}</span></div>` : ''}
        <div class="tv-tooltip-row" style="margin-top:4px;padding-top:4px;border-top:1px solid #F1F5F9;">
          <span class="tv-tooltip-label">Arus Kas Bersih</span>
          <span class="tv-tooltip-val ${netClass}">${netPrefix}${formatRupiah(pt.net)}</span>
        </div>
      `;
      els.tvChartTooltip.classList.add('is-visible');

      const stageW = els.tvChartStage.clientWidth || 300;
      const stageH = els.tvChartStage.clientHeight || 310;
      const tipW = els.tvChartTooltip.offsetWidth || 210;
      const tipH = els.tvChartTooltip.offsetHeight || 100;
      let left = param.point.x + 14;
      if (left + tipW > stageW - 8) {
        left = Math.max(8, param.point.x - tipW - 14);
      }
      let top = param.point.y - tipH - 12;
      if (top < 8) {
        top = Math.min(stageH - tipH - 8, param.point.y + 14);
      }
      els.tvChartTooltip.style.left = `${Math.round(left)}px`;
      els.tvChartTooltip.style.top = `${Math.round(Math.max(8, top))}px`;
    });

    if (typeof window.ResizeObserver === 'function') {
      tvResizeObserver = new window.ResizeObserver((entries) => {
        if (!tvChartInstance || !entries || !entries[0]) return;
        const rect = entries[0].contentRect;
        if (rect.width > 0 && rect.height > 0) {
          tvChartInstance.applyOptions({
            width: Math.floor(rect.width),
            height: Math.floor(rect.height)
          });
        }
      });
      tvResizeObserver.observe(els.areaChartContainer);
    }

    return tvChartInstance;
  }

  function applyChartZoom(scaleFactor) {
    if (!tvChartInstance) return;
    const ts = tvChartInstance.timeScale();
    const logicalRange = ts.getVisibleLogicalRange();
    if (!logicalRange) return;
    const span = logicalRange.to - logicalRange.from;
    if (span <= 0) return;
    const center = (logicalRange.from + logicalRange.to) / 2;
    const nextSpan = Math.max(3, span * scaleFactor);
    ts.setVisibleLogicalRange({
      from: center - nextSpan / 2,
      to: center + nextSpan / 2
    });
  }

  async function renderMainAreaChart() {
    const chart = ensureTvAreaChart();
    const result = await FinanceSimulationProvider.queryChartSeries({
      anchorYear: state.year,
      anchorMonth: state.month,
      mode: state.mode,
      rangeKey: state.chartRange
    });

    state.chartPointsByTime = new Map(result.points.map((p) => [p.time, p]));

    if (els.chartRangeLabel) {
      const baseText = `Rentang Grafik: ${result.startLabel} – ${result.endLabel} (Data Simulasi)`;
      els.chartRangeLabel.textContent = result.differsFromPagePeriod
        ? `${baseText} • Ringkasan kartu mengikuti filter halaman (${getPeriodLabel()})`
        : baseText;
    }

    if (els.barChartState) {
      els.barChartState.textContent = 'Tidak ada data simulasi pada rentang grafik ini.';
      els.barChartState.classList.toggle('is-visible', !result.hasData);
    }

    if (!chart || !incomeSeriesApi || !expenseSeriesApi) return;

    incomeSeriesApi.setData(result.points.map((p) => ({ time: p.time, value: p.income })));
    expenseSeriesApi.setData(result.points.map((p) => ({ time: p.time, value: p.expense })));
    incomeSeriesApi.applyOptions({ visible: state.showIncome });
    expenseSeriesApi.applyOptions({ visible: state.showExpense });
    chart.timeScale().fitContent();
    hideTvTooltip();
  }

  function renderExpenseDoughnut(transactions) {
    if (!els.doughnutCanvas || typeof window.Chart !== 'function') return;

    const totalsMap = new Map(EXPENSE_CATEGORIES.map((c) => [c.name, 0]));
    let totalExpenses = 0;

    transactions.forEach((tx) => {
      if (tx.type !== 'expense') return;
      const cat = totalsMap.has(tx.category) ? tx.category : 'Lainnya';
      totalsMap.set(cat, totalsMap.get(cat) + Number(tx.amount || 0));
      totalExpenses += Number(tx.amount || 0);
    });

    const isEmpty = totalExpenses === 0;
    if (els.doughnutChartState) {
      els.doughnutChartState.textContent = 'Belum ada pengeluaran pada periode ini.';
      els.doughnutChartState.classList.toggle('is-visible', isEmpty);
    }

    const labels = EXPENSE_CATEGORIES.map((c) => c.name);
    const values = EXPENSE_CATEGORIES.map((c) => totalsMap.get(c.name) || 0);
    const colors = EXPENSE_CATEGORIES.map((c) => c.color);

    if (els.expenseLegendList) {
      els.expenseLegendList.innerHTML = EXPENSE_CATEGORIES.map((c, idx) => {
        const amt = values[idx];
        const pct = totalExpenses > 0 ? ((amt / totalExpenses) * 100).toFixed(1) : '0.0';
        return `
          <div class="expense-legend-row">
            <span class="expense-legend-left">
              <span class="legend-dot" style="background:${c.color};"></span>
              <span>${escapeHtml(c.name)}</span>
            </span>
            <span class="expense-legend-right">${formatRupiah(amt)} (${pct}%)</span>
          </div>
        `;
      }).join('');
    }
    if (els.expenseTotalFooterVal) {
      els.expenseTotalFooterVal.textContent = formatRupiah(totalExpenses);
    }

    if (doughnutChartInstance) {
      doughnutChartInstance.data.labels = labels;
      doughnutChartInstance.data.datasets[0].data = values;
      doughnutChartInstance.update('none');
      return;
    }

    doughnutChartInstance = new window.Chart(els.doughnutCanvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderWidth: 2,
            borderColor: '#FFFFFF'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        cutout: '64%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.parsed || 0);
                const dataset = (ctx.dataset && Array.isArray(ctx.dataset.data)) ? ctx.dataset.data : [];
                const sum = dataset.reduce((acc, item) => acc + Number(item || 0), 0);
                const pct = sum > 0 ? ((val / sum) * 100).toFixed(1) : '0.0';
                return `${ctx.label}: ${formatRupiah(val)} (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }

  function applyTableFilters() {
    const q = state.search.trim().toLowerCase();
    state.filteredTransactions = state.periodTransactions.filter((tx) => {
      if (state.typeFilter !== 'all' && tx.type !== state.typeFilter) return false;
      if (state.categoryFilter !== 'all' && tx.category !== state.categoryFilter) return false;
      if (q) {
        const matchCode = tx.code.toLowerCase().includes(q);
        const matchDesc = tx.description.toLowerCase().includes(q);
        const matchCat = tx.category.toLowerCase().includes(q);
        if (!matchCode && !matchDesc && !matchCat) return false;
      }
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(state.filteredTransactions.length / state.pageSize));
    if (state.page > totalPages) state.page = 1;
    renderTransactionsTable();
  }

  function renderTransactionsTable() {
    if (!els.txTableBody) return;
    const total = state.filteredTransactions.length;

    if (total === 0) {
      els.txTableBody.innerHTML = '';
      if (els.txEmptyState) els.txEmptyState.classList.add('is-visible');
      if (els.txPaginationSummary) els.txPaginationSummary.textContent = 'Menampilkan 0 transaksi';
      if (els.txPaginationControls) els.txPaginationControls.innerHTML = '';
      return;
    }

    if (els.txEmptyState) els.txEmptyState.classList.remove('is-visible');

    const startIdx = (state.page - 1) * state.pageSize;
    const pageRows = state.filteredTransactions.slice(startIdx, startIdx + state.pageSize);
    const endIdx = startIdx + pageRows.length;

    els.txTableBody.innerHTML = pageRows.map((tx, idx) => {
      const isIncome = tx.type === 'income';
      const badgeCls = isIncome ? 'is-income' : 'is-expense';
      const badgeLabel = isIncome ? 'Pemasukan' : 'Pengeluaran';
      const amtCls = isIncome ? 'tx-amount-income' : 'tx-amount-expense';
      const amtPrefix = isIncome ? '+' : '-';

      return `
        <tr>
          <td style="color:#64748B;font-weight:600;">${startIdx + idx + 1}</td>
          <td>${escapeHtml(formatDateId(tx.date))}</td>
          <td style="font-weight:700;color:#0F172A;">${escapeHtml(tx.code)}</td>
          <td>${escapeHtml(tx.description)}</td>
          <td>${escapeHtml(tx.category)}</td>
          <td><span class="tx-badge ${badgeCls}">${badgeLabel}</span></td>
          <td style="text-align:right;" class="${amtCls}">${amtPrefix} ${formatRupiah(tx.amount)}</td>
        </tr>
      `;
    }).join('');

    if (els.txPaginationSummary) {
      els.txPaginationSummary.textContent = `Menampilkan ${startIdx + 1} – ${endIdx} dari ${total} transaksi`;
    }

    renderPagination(Math.ceil(total / state.pageSize));
  }

  function renderPagination(totalPages) {
    if (!els.txPaginationControls) return;
    if (totalPages <= 1) {
      els.txPaginationControls.innerHTML = '';
      return;
    }

    let html = `<button type="button" class="page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>&lt;</button>`;
    for (let p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - state.page) <= 1) {
        html += `<button type="button" class="page-btn ${p === state.page ? 'is-active' : ''}" data-page="${p}">${p}</button>`;
      } else if (Math.abs(p - state.page) === 2) {
        html += `<span style="padding:0 4px;color:#64748B;">...</span>`;
      }
    }
    html += `<button type="button" class="page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>&gt;</button>`;
    els.txPaginationControls.innerHTML = html;

    els.txPaginationControls.querySelectorAll('.page-btn[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.dataset.page);
        if (target >= 1 && target <= totalPages && target !== state.page) {
          state.page = target;
          renderTransactionsTable();
        }
      });
    });
  }

  async function refreshPeriodData() {
    if (els.barChartState) {
      els.barChartState.textContent = 'Memuat grafik...';
      els.barChartState.classList.add('is-visible');
    }
    if (els.doughnutChartState) {
      els.doughnutChartState.textContent = 'Memuat komposisi...';
      els.doughnutChartState.classList.add('is-visible');
    }

    state.periodTransactions = await FinanceSimulationProvider.queryTransactions({
      mode: state.mode,
      month: state.month,
      year: state.year
    });
    state.page = 1;

    renderSummaryCards(state.periodTransactions);
    await renderMainAreaChart();
    renderExpenseDoughnut(state.periodTransactions);
    applyTableFilters();

    if (els.printOnlyBanner) {
      els.printOnlyBanner.textContent = `DATA SIMULASI — Pratinjau Laporan Keuangan PT Aditya Creatives Manufacturing | Periode: ${getPeriodLabel()} (Bukan Data Keuangan Resmi)`;
    }
  }

  /* =========================================================================
     6. EXPORT SIMULATION EXCEL & PRINT
     ========================================================================= */
  function exportSimulationExcel() {
    const rows = state.filteredTransactions;
    if (!rows || rows.length === 0) {
      showToast('Tidak ada transaksi simulasi untuk diekspor.', 'error');
      return;
    }

    const csvEscape = (val) => `"${String(val === undefined || val === null ? '' : val).replace(/"/g, '""')}"`;
    const lines = [
      csvEscape('DATA SIMULASI - PRATINJAU KEUANGAN PT ADITYA CREATIVES MANUFACTURING (BUKAN DATA RESMI)'),
      csvEscape(`Periode: ${getPeriodLabel()}`),
      '',
      ['No', 'Tanggal', 'Kode Transaksi', 'Deskripsi', 'Kategori', 'Jenis', 'Nominal (IDR)'].map(csvEscape).join(',')
    ];

    rows.forEach((tx, idx) => {
      lines.push([
        idx + 1,
        formatDateId(tx.date),
        tx.code,
        tx.description,
        tx.category,
        tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        tx.amount
      ].map(csvEscape).join(','));
    });

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `simulasi-keuangan-${state.year}${state.mode === 'monthly' ? '-' + String(state.month).padStart(2, '0') : ''}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Ekspor data simulasi keuangan berhasil diunduh.', 'success');
  }

  /* =========================================================================
     7. INITIALIZE CONTROLS & LISTENERS
     ========================================================================= */
  function initControls() {
    if (els.filterYear) {
      const years = [DEFAULT_YEAR + 1, DEFAULT_YEAR, DEFAULT_YEAR - 1, DEFAULT_YEAR - 2];
      els.filterYear.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join('');
      els.filterYear.value = String(state.year);
    }
    if (els.filterMonth) {
      els.filterMonth.value = String(state.month);
    }

    if (els.btnModeMonthly) {
      els.btnModeMonthly.addEventListener('click', () => {
        if (state.mode === 'monthly') return;
        state.mode = 'monthly';
        state.chartRange = '1M';
        document.querySelectorAll('.tv-range-btn[data-range]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.range === '1M');
        });
        els.btnModeMonthly.classList.add('is-active');
        if (els.btnModeYearly) els.btnModeYearly.classList.remove('is-active');
        if (els.filterMonth) els.filterMonth.disabled = false;
        refreshPeriodData();
      });
    }

    if (els.btnModeYearly) {
      els.btnModeYearly.addEventListener('click', () => {
        if (state.mode === 'yearly') return;
        state.mode = 'yearly';
        state.chartRange = '1Y';
        document.querySelectorAll('.tv-range-btn[data-range]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.range === '1Y');
        });
        els.btnModeYearly.classList.add('is-active');
        if (els.btnModeMonthly) els.btnModeMonthly.classList.remove('is-active');
        if (els.filterMonth) els.filterMonth.disabled = true;
        refreshPeriodData();
      });
    }

    if (els.filterMonth) {
      els.filterMonth.addEventListener('change', (e) => {
        state.month = Number(e.target.value);
        refreshPeriodData();
      });
    }

    if (els.filterYear) {
      els.filterYear.addEventListener('change', (e) => {
        state.year = Number(e.target.value);
        refreshPeriodData();
      });
    }

    if (els.btnResetPeriod) {
      els.btnResetPeriod.addEventListener('click', () => {
        state.mode = 'monthly';
        state.month = DEFAULT_MONTH;
        state.year = DEFAULT_YEAR;
        state.chartRange = '1M';
        state.search = '';
        state.typeFilter = 'all';
        state.categoryFilter = 'all';
        document.querySelectorAll('.tv-range-btn[data-range]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.range === '1M');
        });
        if (els.btnModeMonthly) els.btnModeMonthly.classList.add('is-active');
        if (els.btnModeYearly) els.btnModeYearly.classList.remove('is-active');
        if (els.filterMonth) {
          els.filterMonth.disabled = false;
          els.filterMonth.value = String(DEFAULT_MONTH);
        }
        if (els.filterYear) els.filterYear.value = String(DEFAULT_YEAR);
        if (els.searchTxInput) els.searchTxInput.value = '';
        if (els.filterTxType) els.filterTxType.value = 'all';
        if (els.filterTxCategory) els.filterTxCategory.value = 'all';
        refreshPeriodData();
        showToast('Filter periode simulasi direset.', 'info');
      });
    }

    if (els.searchTxInput) {
      els.searchTxInput.addEventListener('input', (e) => {
        state.search = e.target.value;
        state.page = 1;
        applyTableFilters();
      });
    }

    if (els.filterTxType) {
      els.filterTxType.addEventListener('change', (e) => {
        state.typeFilter = e.target.value;
        state.page = 1;
        applyTableFilters();
      });
    }

    if (els.filterTxCategory) {
      els.filterTxCategory.addEventListener('change', (e) => {
        state.categoryFilter = e.target.value;
        state.page = 1;
        applyTableFilters();
      });
    }

    if (els.btnExportFinanceExcel) {
      els.btnExportFinanceExcel.addEventListener('click', exportSimulationExcel);
    }

    if (els.btnPrintFinance) {
      els.btnPrintFinance.addEventListener('click', () => {
        if (els.printOnlyBanner) {
          els.printOnlyBanner.textContent = `DATA SIMULASI — Pratinjau Laporan Keuangan PT Aditya Creatives Manufacturing | Periode: ${getPeriodLabel()} (Bukan Data Keuangan Resmi)`;
        }
        window.print();
      });
    }
    if (els.notificationBtn && els.notificationDropdown) {
      els.notificationBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (els.userDropdown) els.userDropdown.classList.remove('is-open', 'active');
        els.notificationDropdown.classList.toggle('is-open');
      });

      document.addEventListener('click', (e) => {
        if (!els.notificationDropdown.contains(e.target) && !els.notificationBtn.contains(e.target)) {
          els.notificationDropdown.classList.remove('is-open');
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          els.notificationDropdown.classList.remove('is-open');
        }
      });
    }

    document.querySelectorAll('.tv-range-btn[data-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextRange = btn.dataset.range;
        if (!nextRange || state.chartRange === nextRange) return;
        state.chartRange = nextRange;
        document.querySelectorAll('.tv-range-btn[data-range]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.range === nextRange);
        });
        renderMainAreaChart();
      });
    });

    if (els.toggleIncomeSeries) {
      els.toggleIncomeSeries.addEventListener('click', () => {
        state.showIncome = !state.showIncome;
        els.toggleIncomeSeries.classList.toggle('is-active', state.showIncome);
        els.toggleIncomeSeries.setAttribute('aria-pressed', state.showIncome ? 'true' : 'false');
        if (incomeSeriesApi) incomeSeriesApi.applyOptions({ visible: state.showIncome });
      });
    }

    if (els.toggleExpenseSeries) {
      els.toggleExpenseSeries.addEventListener('click', () => {
        state.showExpense = !state.showExpense;
        els.toggleExpenseSeries.classList.toggle('is-active', state.showExpense);
        els.toggleExpenseSeries.setAttribute('aria-pressed', state.showExpense ? 'true' : 'false');
        if (expenseSeriesApi) expenseSeriesApi.applyOptions({ visible: state.showExpense });
      });
    }

    if (els.btnChartZoomIn) {
      els.btnChartZoomIn.addEventListener('click', () => applyChartZoom(0.7));
    }
    if (els.btnChartZoomOut) {
      els.btnChartZoomOut.addEventListener('click', () => applyChartZoom(1.4));
    }
    if (els.btnChartResetZoom) {
      els.btnChartResetZoom.addEventListener('click', () => {
        if (tvChartInstance) tvChartInstance.timeScale().fitContent();
        hideTvTooltip();
      });
    }

    let chartResizeTimer = null;
    window.addEventListener('resize', () => {
      if (chartResizeTimer) clearTimeout(chartResizeTimer);
      chartResizeTimer = setTimeout(() => {
        if (tvChartInstance && els.areaChartContainer) {
          const w = els.areaChartContainer.clientWidth;
          const h = els.areaChartContainer.clientHeight;
          if (w > 0 && h > 0) {
            tvChartInstance.applyOptions({ width: Math.floor(w), height: Math.floor(h) });
          }
        }
        if (doughnutChartInstance) doughnutChartInstance.resize();
      }, 80);
    });

    window.addEventListener('pagehide', () => {
      if (tvResizeObserver) {
        tvResizeObserver.disconnect();
        tvResizeObserver = null;
      }
      if (tvChartInstance) {
        tvChartInstance.remove();
        tvChartInstance = null;
      }
    });
  }

  // Expose provider for automated verification if needed
  window.__OSTOCK_FINANCE_PREVIEW__ = {
    getState: () => ({ ...state }),
    getPeriodLabel
  };

  hydrateSessionUser();
  initControls();
  refreshPeriodData();
});
