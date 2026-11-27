/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - EXCEL IMPORT SERVICE (PHASE 02.6)
 * Generates the official Data Barang Excel (.xlsx) template and performs
 * dry-run preview & transactional commit imports using ExcelJS.
 *
 * NOTE: Template headers follow O-Stock ACM Phase 02 foundation schema
 * (kode_barang, nama_barang, kategori, satuan, barcode, min_stock, deskripsi,
 * kode_area, stok_awal) since no company legacy Excel template was supplied.
 * =============================================================================
 */

const ExcelJS = require('exceljs');
const { pool } = require('../config/database');
const { logAudit } = require('./auditService');
const inventoryService = require('./inventoryService');
const {
  createServiceError,
  parseAndValidateQuantity
} = require('../utils/serviceHelpers');

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMPORT_ROWS = 2000;

const REQUIRED_HEADERS = ['kode_barang', 'nama_barang', 'kategori', 'satuan'];
const TEMPLATE_COLUMNS = [
  { header: 'kode_barang', key: 'kode_barang', width: 18 },
  { header: 'nama_barang', key: 'nama_barang', width: 32 },
  { header: 'kategori', key: 'kategori', width: 18 },
  { header: 'satuan', key: 'satuan', width: 14 },
  { header: 'barcode', key: 'barcode', width: 20 },
  { header: 'min_stock', key: 'min_stock', width: 14 },
  { header: 'deskripsi', key: 'deskripsi', width: 32 },
  { header: 'kode_area', key: 'kode_area', width: 18 },
  { header: 'stok_awal', key: 'stok_awal', width: 14 }
];

function extractCellValue(cell) {
  if (!cell) return '';
  const val = cell.value;
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || '').join('').trim();
    }
    if (val.text !== undefined) return String(val.text).trim();
    if (val.result !== undefined && val.result !== null) return String(val.result).trim();
  }
  return String(val).trim();
}

function normalizeHeaderKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

function assertValidXlsxBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw createServiceError('File Excel (.xlsx) kosong atau tidak dikirim.', 400, 'EMPTY_FILE');
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw createServiceError('Ukuran file Excel melebihi batas maksimal 2 MB.', 400, 'FILE_TOO_LARGE');
  }
  // Standard ZIP / OOXML signature ('PK')
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw createServiceError(
      'Format file tidak valid. Harap unggah file Excel berformat .xlsx yang sah.',
      400,
      'INVALID_EXCEL_FILE'
    );
  }
}

async function loadLookupMaps(executor = pool) {
  const [catRows] = await executor.query(
    'SELECT id, code, name FROM categories WHERE is_active = 1 ORDER BY name ASC'
  );
  const [unitRows] = await executor.query(
    'SELECT id, code, name, allow_decimal, decimal_precision FROM units WHERE is_active = 1 ORDER BY name ASC'
  );
  const [areaRows] = await executor.query(
    `SELECT wa.id, wa.code, wa.name AS area_name, w.id AS warehouse_id, w.code AS warehouse_code, w.name AS warehouse_name
     FROM warehouse_areas wa
     JOIN warehouses w ON w.id = wa.warehouse_id
     WHERE wa.is_active = 1 AND w.is_active = 1
     ORDER BY w.name ASC, wa.name ASC`
  );
  const [existingItems] = await executor.query(
    'SELECT id, item_code, barcode, name, is_active FROM items'
  );

  const categoryMap = new Map();
  catRows.forEach((c) => {
    categoryMap.set(String(c.code).trim().toLowerCase(), c);
    categoryMap.set(String(c.name).trim().toLowerCase(), c);
  });

  const unitMap = new Map();
  unitRows.forEach((u) => {
    unitMap.set(String(u.code).trim().toLowerCase(), u);
    unitMap.set(String(u.name).trim().toLowerCase(), u);
  });

  const areaMap = new Map();
  areaRows.forEach((a) => {
    areaMap.set(String(a.code).trim().toLowerCase(), a);
  });

  const itemMap = new Map();
  const barcodeMap = new Map();
  existingItems.forEach((item) => {
    itemMap.set(String(item.item_code).trim().toUpperCase(), item);
    if (item.barcode && String(item.barcode).trim()) {
      barcodeMap.set(String(item.barcode).trim().toLowerCase(), item);
    }
  });

  return {
    catRows,
    unitRows,
    areaRows,
    categoryMap,
    unitMap,
    areaMap,
    itemMap,
    barcodeMap
  };
}

/**
 * Generates an official .xlsx import template populated with live master reference sheets.
 */
async function generateImportTemplateBuffer() {
  const { catRows, unitRows, areaRows } = await loadLookupMaps();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'O-Stock ACM';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Template Data Barang');
  sheet.columns = TEMPLATE_COLUMNS;
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F294A' }
  };

  const sampleCat = catRows[0] ? catRows[0].name : 'Elektronik';
  const sampleUnit = unitRows[0] ? unitRows[0].name : 'Unit';
  const sampleArea = areaRows[0] ? areaRows[0].code : '';

  sheet.addRow({
    kode_barang: 'BRG-IMP-001',
    nama_barang: 'Contoh Barcode Scanner Industrial',
    kategori: sampleCat,
    satuan: sampleUnit,
    barcode: '8991234500011',
    min_stock: 5,
    deskripsi: 'Hapus atau ubah baris contoh ini sebelum import produksi',
    kode_area: sampleArea,
    stok_awal: sampleArea ? 10 : 0
  });

  const refSheet = workbook.addWorksheet('Referensi Master Sistem');
  refSheet.columns = [
    { header: 'Tipe Referensi', key: 'kind', width: 20 },
    { header: 'Kode (Untuk Kolom Import)', key: 'code', width: 24 },
    { header: 'Nama / Lokasi Lengkap', key: 'label', width: 42 },
    { header: 'Keterangan', key: 'note', width: 28 }
  ];
  refSheet.getRow(1).font = { bold: true };

  catRows.forEach((c) => {
    refSheet.addRow({ kind: 'Kategori', code: c.code, label: c.name, note: 'Isi ke kolom kategori' });
  });
  unitRows.forEach((u) => {
    refSheet.addRow({
      kind: 'Satuan',
      code: u.code,
      label: u.name,
      note: Number(u.allow_decimal) ? `Izinkan desimal (${u.decimal_precision} digit)` : 'Bilangan bulat'
    });
  });
  areaRows.forEach((a) => {
    refSheet.addRow({
      kind: 'Area Gudang',
      code: a.code,
      label: inventoryService.formatDisplayLocation(a.warehouse_name, a.area_name),
      note: 'Isi ke kolom kode_area'
    });
  });

  const rawArrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(rawArrayBuffer);
}

/**
 * Parses and dry-run validates an uploaded Excel workbook without mutating database state.
 */
async function previewImportWorkbook({ buffer, mode = 'skip' } = {}) {
  assertValidXlsxBuffer(buffer);
  const normalizedMode = String(mode || 'skip').trim().toLowerCase() === 'update' ? 'update' : 'skip';

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch (_err) {
    throw createServiceError(
      'File Excel rusak atau tidak dapat dibaca sebagai workbook .xlsx valid.',
      400,
      'CORRUPT_EXCEL_FILE'
    );
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw createServiceError('Workbook Excel tidak memiliki worksheet.', 400, 'EMPTY_WORKBOOK');
  }

  const headerRow = worksheet.getRow(1);
  const headerIndexMap = {};
  headerRow.eachCell((cell, colNumber) => {
    const key = normalizeHeaderKey(extractCellValue(cell));
    if (key && headerIndexMap[key] === undefined) {
      headerIndexMap[key] = colNumber;
    }
  });

  const missingHeaders = REQUIRED_HEADERS.filter((h) => !headerIndexMap[h]);
  if (missingHeaders.length > 0) {
    throw createServiceError(
      `Header Excel tidak sesuai template sistem. Kolom wajib yang kurang: ${missingHeaders.join(', ')}`,
      400,
      'INVALID_TEMPLATE_HEADERS',
      null,
      { missingHeaders, requiredHeaders: REQUIRED_HEADERS }
    );
  }

  const lookups = await loadLookupMaps();
  const seenFileCodes = new Map();
  const seenFileBarcodes = new Map();
  const parsedRows = [];

  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const rawValues = {
      kode_barang: extractCellValue(row.getCell(headerIndexMap.kode_barang)),
      nama_barang: extractCellValue(row.getCell(headerIndexMap.nama_barang)),
      kategori: extractCellValue(row.getCell(headerIndexMap.kategori)),
      satuan: extractCellValue(row.getCell(headerIndexMap.satuan)),
      barcode: headerIndexMap.barcode ? extractCellValue(row.getCell(headerIndexMap.barcode)) : '',
      min_stock: headerIndexMap.min_stock ? extractCellValue(row.getCell(headerIndexMap.min_stock)) : '',
      deskripsi: headerIndexMap.deskripsi ? extractCellValue(row.getCell(headerIndexMap.deskripsi)) : '',
      kode_area: headerIndexMap.kode_area ? extractCellValue(row.getCell(headerIndexMap.kode_area)) : '',
      stok_awal: headerIndexMap.stok_awal ? extractCellValue(row.getCell(headerIndexMap.stok_awal)) : ''
    };

    const isBlankRow = Object.values(rawValues).every((v) => v === '');
    if (isBlankRow) continue;

    if (parsedRows.length >= MAX_IMPORT_ROWS) {
      throw createServiceError(
        `Jumlah baris melebihi batas maksimal ${MAX_IMPORT_ROWS} item per batch import.`,
        400,
        'TOO_MANY_IMPORT_ROWS'
      );
    }

    const errors = [];
    const cleanCode = rawValues.kode_barang.toUpperCase();
    const cleanName = rawValues.nama_barang;

    if (cleanCode.length < 2 || cleanCode.length > 50) {
      errors.push('kode_barang harus antara 2 sampai 50 karakter.');
    }
    if (cleanName.length < 2 || cleanName.length > 150) {
      errors.push('nama_barang harus antara 2 sampai 150 karakter.');
    }

    if (cleanCode && seenFileCodes.has(cleanCode)) {
      errors.push(`Duplikat kode_barang "${cleanCode}" pada file Excel (baris ${seenFileCodes.get(cleanCode)}).`);
    } else if (cleanCode) {
      seenFileCodes.set(cleanCode, rowNumber);
    }

    const category = lookups.categoryMap.get(rawValues.kategori.toLowerCase());
    if (!category) {
      errors.push(`Kategori "${rawValues.kategori || '-'}" tidak ditemukan atau nonaktif.`);
    }

    const unit = lookups.unitMap.get(rawValues.satuan.toLowerCase());
    if (!unit) {
      errors.push(`Satuan "${rawValues.satuan || '-'}" tidak ditemukan atau nonaktif.`);
    }

    let minStockVal = 0;
    if (rawValues.min_stock !== '') {
      try {
        minStockVal = parseAndValidateQuantity(rawValues.min_stock, {
          allowDecimal: unit ? Boolean(Number(unit.allow_decimal)) : true,
          decimalPrecision: unit ? Number(unit.decimal_precision) : 3,
          allowNegative: false,
          fieldLabel: 'min_stock'
        });
      } catch (e) {
        errors.push(e.message);
      }
    }

    let area = null;
    if (rawValues.kode_area !== '') {
      area = lookups.areaMap.get(rawValues.kode_area.toLowerCase());
      if (!area) {
        errors.push(`Kode area "${rawValues.kode_area}" tidak ditemukan atau gudang/area nonaktif.`);
      }
    }

    let stokAwalVal = null;
    if (rawValues.stok_awal !== '') {
      try {
        stokAwalVal = parseAndValidateQuantity(rawValues.stok_awal, {
          allowDecimal: unit ? Boolean(Number(unit.allow_decimal)) : true,
          decimalPrecision: unit ? Number(unit.decimal_precision) : 3,
          allowNegative: false,
          fieldLabel: 'stok_awal'
        });
        if (stokAwalVal > 0 && !area) {
          errors.push('Kolom kode_area wajib valid jika stok_awal lebih dari 0.');
        }
      } catch (e) {
        errors.push(e.message);
      }
    }

    const cleanBarcode = rawValues.barcode ? String(rawValues.barcode).trim() : '';
    if (cleanBarcode.length > 100) {
      errors.push('Barcode maksimal 100 karakter.');
    }
    if (rawValues.deskripsi.length > 1000) {
      errors.push('Deskripsi maksimal 1000 karakter.');
    }

    const existingItem = cleanCode ? lookups.itemMap.get(cleanCode) || null : null;
    const willBeSkipped = Boolean(existingItem && normalizedMode !== 'update');

    if (cleanBarcode && !willBeSkipped) {
      const barcodeKey = cleanBarcode.toLowerCase();
      if (seenFileBarcodes.has(barcodeKey)) {
        errors.push(
          `Duplikat barcode "${cleanBarcode}" pada file Excel (baris ${seenFileBarcodes.get(barcodeKey)}).`
        );
      } else {
        seenFileBarcodes.set(barcodeKey, rowNumber);
        const existingBarcodeOwner = lookups.barcodeMap.get(barcodeKey) || null;
        if (existingBarcodeOwner && (!existingItem || Number(existingBarcodeOwner.id) !== Number(existingItem.id))) {
          errors.push(
            `Barcode "${cleanBarcode}" sudah digunakan oleh barang "${existingBarcodeOwner.name}" (${existingBarcodeOwner.item_code}).`
          );
        }
      }
    }

    let status = 'valid';
    let action = 'insert';
    if (errors.length > 0) {
      status = 'error';
      action = 'reject';
    } else if (existingItem) {
      status = 'duplicate';
      action = normalizedMode === 'update' ? 'update' : 'skip';
    }

    parsedRows.push({
      rowNumber,
      status,
      action,
      errors,
      raw: rawValues,
      normalized: {
        existingItemId: existingItem ? existingItem.id : null,
        item_code: cleanCode,
        barcode: rawValues.barcode || null,
        name: cleanName,
        category_id: category ? category.id : null,
        category_name: category ? category.name : rawValues.kategori,
        unit_id: unit ? unit.id : null,
        unit_name: unit ? unit.name : rawValues.satuan,
        unit_allow_decimal: unit ? Boolean(Number(unit.allow_decimal)) : true,
        min_stock: minStockVal,
        description: rawValues.deskripsi || null,
        warehouse_area_id: area ? area.id : null,
        display_location: area
          ? inventoryService.formatDisplayLocation(area.warehouse_name, area.area_name)
          : null,
        stok_awal: stokAwalVal
      }
    });
  }

  if (parsedRows.length === 0) {
    throw createServiceError('Tidak ditemukan baris data barang di dalam worksheet.', 400, 'NO_IMPORT_ROWS');
  }

  const validCount = parsedRows.filter((r) => r.status === 'valid').length;
  const duplicateCount = parsedRows.filter((r) => r.status === 'duplicate').length;
  const errorCount = parsedRows.filter((r) => r.status === 'error').length;
  const willInsertCount = parsedRows.filter((r) => r.action === 'insert').length;
  const willUpdateCount = parsedRows.filter((r) => r.action === 'update').length;
  const willSkipCount = parsedRows.filter((r) => r.action === 'skip').length;

  return {
    templateSchemaNote:
      'Format kolom menggunakan skema Data Barang O-Stock Phase 02 (kode_barang, nama_barang, kategori, satuan, barcode, min_stock, deskripsi, kode_area, stok_awal).',
    summary: {
      mode: normalizedMode,
      totalRows: parsedRows.length,
      validCount,
      duplicateCount,
      errorCount,
      willInsertCount,
      willUpdateCount,
      willSkipCount
    },
    rows: parsedRows
  };
}

/**
 * Commits a validated Excel import atomically inside a MySQL transaction.
 */
async function commitImportWorkbook({ buffer, mode = 'skip', allowPartial = false, actorId, req = null } = {}) {
  const preview = await previewImportWorkbook({ buffer, mode });

  if (preview.summary.errorCount > 0 && !allowPartial) {
    const errRows = preview.rows.filter((r) => r.status === 'error');
    throw createServiceError(
      `Import dibatalkan karena ditemukan ${errRows.length} baris tidak valid (contoh baris ${errRows[0].rowNumber}: ${errRows[0].errors[0]}).`,
      400,
      'IMPORT_VALIDATION_FAILED',
      null,
      {
        summary: preview.summary,
        errorRows: errRows.map((r) => ({ rowNumber: r.rowNumber, item_code: r.raw.kode_barang, errors: r.errors }))
      }
    );
  }

  const conn = await pool.getConnection();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let failedRows = 0;
  const committedItemIds = [];

  try {
    await conn.beginTransaction();

    for (const row of preview.rows) {
      if (row.action === 'reject') {
        failedRows += 1;
        continue;
      }
      if (row.action === 'skip') {
        skipped += 1;
        continue;
      }

      const data = row.normalized;
      let targetItemId = data.existingItemId;

      if (row.action === 'insert') {
        const [ins] = await conn.query(
          `INSERT INTO items
            (item_code, barcode, name, category_id, unit_id, min_stock, description, system_stock, is_active, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0.000, 1, ?, ?)`,
          [
            data.item_code,
            data.barcode,
            data.name,
            data.category_id,
            data.unit_id,
            data.min_stock,
            data.description,
            actorId || null,
            actorId || null
          ]
        );
        targetItemId = ins.insertId;
        inserted += 1;
      } else if (row.action === 'update' && targetItemId) {
        if (!data.unit_allow_decimal) {
          const [balRows] = await conn.query(
            'SELECT quantity FROM inventory_balances WHERE item_id = ? AND quantity > 0',
            [targetItemId]
          );
          if (balRows.some((b) => !Number.isInteger(Number(b.quantity)))) {
            throw createServiceError(
              `Tidak dapat mengubah satuan barang ${data.item_code} ke ${data.unit_name} karena masih terdapat stok pecahan.`,
              409,
              'FRACTIONAL_STOCK_CONFLICT'
            );
          }
        }
        await conn.query(
          `UPDATE items
           SET barcode = ?, name = ?, category_id = ?, unit_id = ?, min_stock = ?, description = ?, updated_by = ?
           WHERE id = ?`,
          [
            data.barcode,
            data.name,
            data.category_id,
            data.unit_id,
            data.min_stock,
            data.description,
            actorId || null,
            targetItemId
          ]
        );
        updated += 1;
      }

      if (targetItemId) {
        committedItemIds.push(targetItemId);
      }

      if (
        targetItemId &&
        data.warehouse_area_id &&
        data.stok_awal !== null &&
        (data.stok_awal > 0 || row.action === 'update')
      ) {
        await inventoryService.adjustBalanceTransactional({
          itemId: targetItemId,
          warehouseAreaId: data.warehouse_area_id,
          targetQty: data.stok_awal,
          movementType: 'import_balance',
          referenceType: 'excel_import',
          referenceId: targetItemId,
          notes: `Import Excel baris ${row.rowNumber} (${row.action})`,
          actorId,
          req,
          connection: conn
        });
      }
    }

    await logAudit({
      actorId: actorId || null,
      entityType: 'items',
      entityId: null,
      action: 'ITEMS_EXCEL_IMPORTED',
      details: {
        mode: preview.summary.mode,
        allowPartial: Boolean(allowPartial),
        inserted,
        updated,
        skipped,
        failedRows,
        committedItemIds
      },
      req,
      connection: conn
    });

    await conn.commit();

    return {
      mode: preview.summary.mode,
      summary: {
        totalRows: preview.summary.totalRows,
        inserted,
        updated,
        skipped,
        failedRows
      },
      committedItemIds
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  MAX_FILE_BYTES,
  MAX_IMPORT_ROWS,
  REQUIRED_HEADERS,
  generateImportTemplateBuffer,
  previewImportWorkbook,
  commitImportWorkbook
};
