# O-Stock ACM — Rencana Integrasi Frontend ke Backend API (Phase 02+)

Dokumen ini menjadi panduan integrasi bertahap antara frontend existing (`HTML + CSS + Vanilla JS`) dan backend Node.js/Express + MySQL menggunakan konfigurasi terpusat pada `api-config.js` (`window.OSTOCK_API_CONFIG`).

> **Prinsip Ketat:** Integrasi pada phase berikutnya hanya mengganti sumber data mock menjadi pemanggilan API nyata tanpa mengubah layout, warna, typography, navbar, maupun fixed/push sidebar existing.

---

## 1. Status Halaman Saat Ini vs Target Phase 02+

| Halaman | File Frontend | Status Integrasi Saat Ini | Endpoint Backend Target |
| :--- | :--- | :--- | :--- |
| **Login & Auth** | `index.html`, `script.js` | **Terintegrasi penuh** ke MySQL Session (`POST /api/auth/login`, `/api/auth/me`, `/api/auth/logout`) | Sudah aktif (`authRoutes.js`) |
| **Ubah Password Sementara** | `change-password.html`, `change-password.js` | **Terintegrasi penuh** ke DB (`POST /api/auth/change-temporary-password`) | Sudah aktif (`authRoutes.js`) |
| **Manage User** | `manage-user.html`, `manage-user.js` | **Terintegrasi penuh** ke MySQL (`GET/POST /api/users`, `PATCH /api/users/:id`, `/status`) | Sudah aktif (`userRoutes.js`) |
| **Dashboard** | `dashboard.html`, `dashboard.js` | Sesi user dari `/api/auth/me`, namun 4 stat cards (`1.248`, `1.120`, `85`, `3`), donut chart (`90%`, `4%`, `6%`), tabel **Aktivitas Stok Opname Terbaru** (12 baris HTML statis), modal `+ Buat Stok Opname`, dan notifikasi masih **mock/hardcoded** | - `GET /api/dashboard/summary` (4 kartu statistik & komposisi donut chart)<br>- `GET /api/opname/sessions?limit=12` (tabel aktivitas terbaru)<br>- `POST /api/opname/sessions` (submit modal `+ Buat Stok Opname`)<br>- `GET /api/warehouses` (opsi dropdown gudang di modal) |
| **Detail Stock Opname** | `detail-opname.html`, `detail-opname.js` | Sesi user dari `/api/auth/me`, namun `opnameItems` (10 baris `Laptop ASUS`), info panel (`Stock Opname Oktober 2026`, `03-11-2026`), 4 kartu statistik (`6`, `6`, `6`, `-192.1`), pencarian lokal, dan modal `+ Input Data` / `Edit` masih **mock JS array** | - `GET /api/opname/sessions` (dropdown periode/tanggal)<br>- `GET /api/opname/sessions/:id/items` (daftar item, statistik agregat & pencarian)<br>- `POST /api/opname/sessions/:id/items` (`+ Input Data`)<br>- `PATCH /api/opname/sessions/:id/items/:itemId` (tombol `Edit` row) |
| **Data Barang** | `data-barang.html`, `data-barang.js` | Sesi user dari `/api/auth/me`, namun `allBarang` (1.248 item generik di memori), pagination lokal, search lokal, serta Tambah/Edit/Hapus masih **mock JS array** | - `GET /api/items?search=&page=&limit=12`<br>- `POST /api/items` (`+ Tambah Barang`)<br>- `PATCH /api/items/:id` (`Edit`)<br>- `DELETE /api/items/:id` (`Hapus` / soft-deactivate)<br>- `GET /api/categories` & `GET /api/units` (opsi dropdown kategori/satuan) |
| **Laporan Stok Opname** | `laporan.html`, `laporan.js` | Sesi user dari `/api/auth/me`, namun `fullDataset` (128 item mock), filter `Periode`/`Gudang`/`Search`, 5 stat cards, Export CSV, dan modal `+ Tambahkan` masih **client-side mock** | - `GET /api/reports/opname?startDate=&endDate=&warehouseId=&search=&page=&limit=10`<br>- `GET /api/reports/opname/export` (ekspor server-side yang akurat untuk seluruh data terfilter)<br>- `GET /api/warehouses` (opsi dropdown gudang) |
| **Gudang (Sidebar Link)** | Link `href="#"` di semua sidebar | Belum memiliki halaman/modul terpisah | Disiapkan melalui tabel `warehouses` & `warehouse_areas` serta endpoint `/api/warehouses` |

---

## 2. Pola Pemakaian `api-config.js` di Phase 02+

Pada phase implementasi berikutnya, halaman existing cukup menyertakan `<script src="api-config.js"></script>` sebelum script halaman masing-masing, lalu memanggil:

```js
const { ok, status, data } = await window.OSTOCK_API_CONFIG.apiFetch(
  window.OSTOCK_API_CONFIG.ENDPOINTS.items.base + '?page=1&limit=12'
);
```

Keuntungan pola terpusat ini:
1. Menghapus duplikasi logika `const isPort3000 = ... const API_BASE = ...` dari tiap file JS halaman.
2. Menyeragamkan `credentials: 'include'`, `AbortController` timeout, dan header `X-CSRF-Token` untuk semua aksi `POST`/`PATCH`/`DELETE`.
3. Jika backend API tidak sedang berjalan dalam mode pratinjau statis, fallback error handling per modul dapat ditangani seragam.

---

## 3. Daftar Requirement Bisnis yang Masih Perlu Dikonfirmasi Sebelum Finalisasi Phase 02+

Skema database di `002_operational_foundation.sql` masih bersifat **fondasi awal yang fleksibel**. Hal bisnis berikut perlu dikonfirmasi tim PT Aditya Creatives Manufacturing sebelum endpoint operasional dibangun penuh:

1. **Multi-area per item dalam satu sesi Stock Opname:**
   Apakah satu kode barang (`item_id`) dalam satu `stock_opname_sessions` bisa muncul di lebih dari satu `warehouse_area_id`, atau wajib unik satu baris per `(session_id, item_id)`? Saat ini `stock_opname_items` menggunakan index non-unik agar siap untuk kedua skenario.
2. **Pembaruan otomatis `items.system_stock` setelah Opname selesai:**
   Ketika status `stock_opname_sessions` berubah menjadi `selesai`, apakah selisih fisik (`physical_qty - system_qty`) langsung menyesuaikan `items.system_stock` atau memerlukan tahap approval khusus oleh `Admin`/`Pimpinan` terlebih dahulu?
3. **Nilai Gudang pada modal Detail Opname (`detail-opname.js`):**
   Pada referensi UI Detail Opname, kolom `gudang` menampilkan angka (`30`) alih-alih nama gudang seperti di `Laporan` (`Gudang Utama`). Perlu dipastikan apakah kolom tersebut merujuk ke nomor rak/area (`warehouse_areas.code`), stok kapasitas gudang, atau nama gudang (`warehouses.name`).
4. **Soft delete vs Hard delete barang di `Data Barang`:**
   Barang yang sudah pernah tercatat di riwayat `stock_opname_items` saat ini dilindungi oleh constraint `ON DELETE RESTRICT`. Pada Phase 02 perlu disepakati penggunaan `is_active = 0` (soft archive) saat admin menekan tombol **Hapus**.
5. **Alur Lupa Password (`forgot-password.html`, `enter-code.html`, `create-new-password.html`, `contact-admin.html`):**
   Saat ini modul tersebut belum terhubung ke layanan email/OTP backend — perlu diputuskan apakah reset password sepenuhnya melalui Admin (via Manage User) atau memerlukan tabel `password_reset_tokens` + SMTP di phase terpisah.

