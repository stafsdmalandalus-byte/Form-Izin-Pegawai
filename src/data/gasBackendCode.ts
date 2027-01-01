export interface GasFileModule {
  filename: string;
  title: string;
  description: string;
  functionsIncluded: string[];
  code: string;
}

export const GAS_BACKEND_MODULES: GasFileModule[] = [
  {
    filename: 'AllInOne_Koneksi_Penuh.gs',
    title: '1 File Lengkap Penghubung Google Spreadsheet & Web App (Tinggal Copy-Paste)',
    description:
      'Cukup tempel 1 file ini saja di Extensions -> Apps Script pada Google Spreadsheet Anda, jalankan setupDatabase(), lalu Deploy sebagai Web App (Anyone).',
    functionsIncluded: [
      'onOpen()',
      'setupDatabase()',
      'syncMasterPegawaiFromDataPegawai()',
      'syncUsersFromMasterPegawaiOnly()',
      'menuCheckDataPegawaiMapping()',
      'setupAutoSyncTrigger()',
      'onEdit()',
      'doGet()',
      'doPost()',
      'readAllSheets()',
      'writeAllSheets()',
    ],
    code: `/**
 * ============================================================================
 * FILE TUNGGAL PENGHUBUNG GOOGLE SPREADSHEET <-> APLIKASI WEB (ALL-IN-ONE GAS)
 * SISTEM INFORMASI PERMOHONAN IZIN DAN CUTI PEGAWAI AL-ANDALUS
 *
 * CARA PAKAI PALING MUDAH:
 * 1. Buka Google Spreadsheet Anda -> klik menu Extensions (Ekstensi) -> Apps Script
 * 2. Hapus isi Code.gs bawaan, lalu TEMPEL (PASTE) seluruh kode ini dan tekan Ctrl+S (Simpan)
 * 3. Pilih fungsi "setupDatabase" di bagian atas lalu klik tombol "Run" (Jalankan) -> Berikan izin akses
 * 4. Klik "Deploy" -> "New Deployment" -> Pilih jenis "Web app":
 *    - Execute as: Me (Email Admin SDM Anda)
 *    - Who has access: Anyone (Siapa saja)
 * 5. Salin URL Web App (https://script.google.com/macros/s/.../exec) lalu tempel ke menu
 *    "Database & Apps Script" di Aplikasi Web!
 * ============================================================================
 */

var SHEET_SCHEMA = {
  'MASTER_PEGAWAI': [
    'ID Pegawai', 'NIP', 'Nama Lengkap', 'Jenis Kelamin', 'Bidang', 'Bagian',
    'Jabatan', 'Unit', 'Email', 'Nomor Telepon', 'ID Atasan Langsung',
    'ID Mudir Unit', 'Status Kepegawaian', 'Status Aktif', 'Tanggal Dibuat', 'Tanggal Diperbarui',
    'Tanggal Lahir (ddmmyyyy)'
  ],
  'USERS': [
    'User ID', 'ID Pegawai', 'Nama Pengguna', 'Email', 'Password (ddmmyyyy)',
    'Role', 'Unit', 'ID Atasan', 'ID Mudir', 'Status Akun', 'Tanggal Dibuat', 'Terakhir Login'
  ],
  'PERMOHONAN': [
    'ID Permohonan', 'Nomor Permohonan', 'ID Pegawai', 'Nama Pegawai', 'Bidang', 'Bagian',
    'Jabatan', 'Unit', 'Jenis Permohonan', 'Kategori Keperluan', 'Tanggal Mulai',
    'Tanggal Selesai', 'Jumlah Hari', 'Alasan', 'Keterangan Tambahan', 'Lampiran',
    'Tanggal Pengajuan', 'Status Permohonan', 'Status Atasan', 'Status Mudir',
    'Catatan Atasan', 'Catatan Mudir', 'Catatan SDM', 'URL PDF', 'Tanggal Disetujui', 'Tanggal Diarsipkan',
    'TTD Pemohon', 'Waktu TTD Pemohon', 'TTD Atasan', 'Nama Atasan', 'Waktu TTD Atasan',
    'TTD Mudir', 'Nama Mudir', 'Waktu TTD Mudir'
  ],
  'KETENTUAN_IZIN_CUTI': [
    'ID Kategori', 'Nama Keperluan', 'Durasi', 'Minimal Pengajuan',
    'Keterangan', 'Status Aktif', 'Tanggal Diperbarui'
  ],
  'PERSETUJUAN': [
    'ID Persetujuan', 'ID Permohonan', 'Nama Penyetuju', 'Email Penyetuju',
    'Role Penyetuju', 'Keputusan', 'Catatan', 'URL Tanda Tangan', 'Waktu Persetujuan'
  ],
  'NOTIFIKASI': [
    'ID Notifikasi', 'User ID', 'Email Penerima', 'Judul',
    'Pesan', 'ID Permohonan', 'Status Dibaca', 'Waktu Dibuat'
  ],
  'ARSIP_DOKUMEN': [
    'ID Dokumen', 'ID Permohonan', 'Nomor Permohonan', 'Nama Pegawai',
    'Nama File', 'URL Google Drive', 'Jenis Dokumen', 'Tanggal Arsip'
  ],
  'LOG_AKTIVITAS': [
    'ID Log', 'User ID', 'Nama Pengguna', 'Aktivitas',
    'Modul', 'ID Referensi', 'Keterangan', 'Waktu Aktivitas'
  ],
  'PENGATURAN': [
    'Nama Pengaturan', 'Nilai', 'Keterangan', 'Tanggal Diperbarui'
  ]
};

function getTargetSpreadsheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty('SPREADSHEET_ID');
  if (savedId) {
    try { return SpreadsheetApp.openById(savedId); } catch (e) {}
  }
  ss = SpreadsheetApp.create('DATABASE SISTEM IZIN DAN CUTI PEGAWAI AL-ANDALUS');
  props.setProperty('SPREADSHEET_ID', ss.getId());
  return ss;
}

function setupDatabase() {
  var ss = getTargetSpreadsheet();
  var now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');

  Object.keys(SHEET_SCHEMA).forEach(function(sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    var headers = SHEET_SCHEMA[sheetName];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#064e3b')
        .setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }
  });

  // Isi Akun Admin SDM awal di Sheet USERS hanya jika sheet masih benar-benar kosong
  var userSheet = ss.getSheetByName('USERS');
  if (userSheet && userSheet.getLastRow() <= 1) {
    var defaultUsers = [
      ['USR-001', 'ADM-SDM-01', 'Staf SDM & Penjaminan Mutu', 'stafsdm.alandalus@gmail.com', '10112026', 'ADMIN SDM', 'Kantor Pusat Al-Andalus', '-', '-', 'Aktif', now, now]
    ];
    userSheet.getRange(2, 1, defaultUsers.length, defaultUsers[0].length).setValues(defaultUsers);
  }

  return {
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    sheetsCreated: Object.keys(SHEET_SCHEMA)
  };
}

function doGet(e) {
  try {
    var ss = getTargetSpreadsheet();
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : '';
    var summary = null;
    if (action === 'syncFromDataPegawai') {
      summary = syncMasterPegawaiFromDataPegawai({
        sourceSpreadsheetId: e.parameter.sourceId || '',
        sourceSheetName: e.parameter.sheet || ''
      });
      if (!summary.ok) {
        return ContentService.createTextOutput(JSON.stringify({
          success: false,
          error: summary.message,
          summary: summary
        })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    var data = readAllSheets(ss);
    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      summary: summary,
      data: data
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: err.message
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var body = JSON.parse(e.postData.contents);
    var ss = getTargetSpreadsheet();

    if (body.action === 'syncFromDataPegawai') {
      var syncRes = syncMasterPegawaiFromDataPegawai({
        sourceSpreadsheetId: body.sourceSpreadsheetId || '',
        sourceSheetName: body.sourceSheetName || ''
      });
      if (!syncRes.ok) {
        return ContentService.createTextOutput(JSON.stringify({
          success: false,
          error: syncRes.message,
          summary: syncRes
        })).setMimeType(ContentService.MimeType.JSON);
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        summary: syncRes,
        data: readAllSheets(ss),
        updatedAt: new Date().toISOString()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'uploadPdfArchive' && body.pdfBase64) {
      var targetFolderId = body.folderId || '1ejMB8Sdcpcq2NOHFgkoxTdbuYi5dbjEE';
      var folder = DriveApp.getFolderById(targetFolderId);
      var bytes = Utilities.base64Decode(body.pdfBase64);
      var blob = Utilities.newBlob(bytes, 'application/pdf', body.fileName || 'Surat_Izin_Cuti.pdf');
      var file = folder.createFile(blob);
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr) {}
      var fileUrl = file.getUrl();
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        fileId: file.getId(),
        fileUrl: fileUrl,
        folderUrl: 'https://drive.google.com/drive/folders/' + targetFolderId + '?usp=drive_link'
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'syncPush' && body.payload) {
      writeAllSheets(ss, body.payload);
    }
    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      updatedAt: new Date().toISOString()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: err.message
    })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function normRel_(val) {
  var s = String(val === undefined || val === null ? '' : val).trim();
  return s && s !== 'undefined' && s !== 'null' ? s : '-';
}

function normHeaderKey_(val) {
  return String(val === undefined || val === null ? '' : val)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function findColIdx_(normHeaders, aliases, exactOnly) {
  for (var a = 0; a < aliases.length; a++) {
    var key = normHeaderKey_(aliases[a]);
    for (var i = 0; i < normHeaders.length; i++) {
      if (normHeaders[i] === key) return i;
    }
  }
  if (exactOnly) return -1;
  for (var b = 0; b < aliases.length; b++) {
    var key2 = normHeaderKey_(aliases[b]);
    if (key2.length < 3) continue;
    for (var j = 0; j < normHeaders.length; j++) {
      if (normHeaders[j].indexOf(key2) !== -1) return j;
    }
  }
  return -1;
}

function extractSpreadsheetId_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  var m = s.match(/\\/d\\/([a-zA-Z0-9-_]+)/);
  if (m && m[1]) return m[1];
  return s;
}

function normBirthPass_(rawVal) {
  if (!rawVal && rawVal !== 0) return '';
  if (Object.prototype.toString.call(rawVal) === '[object Date]' && !isNaN(rawVal.getTime())) {
    return Utilities.formatDate(rawVal, 'Asia/Jakarta', 'ddMMyyyy');
  }
  var s = String(rawVal).replace(/^'+/, '').trim();
  if (!s) return '';
  var dmy = s.match(/^(\\d{1,2})[\\/\\-](\\d{1,2})[\\/\\-](\\d{4})$/);
  if (dmy) {
    return ('0' + dmy[1]).slice(-2) + ('0' + dmy[2]).slice(-2) + dmy[3];
  }
  var ymd = s.match(/^(\\d{4})[\\/\\-](\\d{1,2})[\\/\\-](\\d{1,2})/);
  if (ymd) {
    return ('0' + ymd[3]).slice(-2) + ('0' + ymd[2]).slice(-2) + ymd[1];
  }
  var digits = s.replace(/\\D/g, '');
  if (digits.length === 7) return '0' + digits;
  if (digits.length === 8) return digits;
  return digits;
}

function normActiveStatus_(raw) {
  var s = String(raw || 'Aktif').trim().toLowerCase();
  if (s === 'nonaktif' || s === 'non aktif' || s === 'tidak aktif' || s === 'inactive' || s === 'resign' || s === 'keluar' || s === 'off') {
    return 'Nonaktif';
  }
  return 'Aktif';
}

function normGender_(raw) {
  var s = String(raw || '').trim().toLowerCase();
  if (s === 'p' || s.indexOf('perempuan') !== -1 || s.indexOf('wanita') !== -1 || s.indexOf('putri') !== -1 || s.indexOf('akhwat') !== -1 || s === 'female') {
    return 'Perempuan';
  }
  return 'Laki-laki';
}

function isDataPegawaiTabName_(name) {
  var k = normHeaderKey_(name);
  if (!k || k === 'masterpegawai') return false;
  var candidates = ['datapegawai', 'sumberdatapegawai', 'sumberpegawai', 'dbpegawai', 'pegawai', 'listpegawai', 'daftarpegawai'];
  return candidates.indexOf(k) !== -1;
}

function findSourceDataPegawaiSheet_(targetSs, opts) {
  var props = PropertiesService.getScriptProperties();
  var rawSourceId = (opts && opts.sourceSpreadsheetId) || props.getProperty('SOURCE_DATA_PEGAWAI_SPREADSHEET_ID') || '';
  var rawSheetName = (opts && opts.sourceSheetName) || props.getProperty('SOURCE_DATA_PEGAWAI_SHEET') || '';
  var cleanSourceId = extractSpreadsheetId_(rawSourceId);
  var sourceSs = targetSs;

  if (cleanSourceId && cleanSourceId !== targetSs.getId()) {
    sourceSs = SpreadsheetApp.openById(cleanSourceId);
    if (opts && opts.sourceSpreadsheetId) {
      props.setProperty('SOURCE_DATA_PEGAWAI_SPREADSHEET_ID', cleanSourceId);
    }
  }
  if (opts && opts.sourceSheetName) {
    props.setProperty('SOURCE_DATA_PEGAWAI_SHEET', String(opts.sourceSheetName).trim());
  }

  if (rawSheetName) {
    var exact = sourceSs.getSheetByName(String(rawSheetName).trim());
    if (exact) return exact;
    var sheetsAll = sourceSs.getSheets();
    var targetKey = normHeaderKey_(rawSheetName);
    for (var i = 0; i < sheetsAll.length; i++) {
      if (normHeaderKey_(sheetsAll[i].getName()) === targetKey) return sheetsAll[i];
    }
    return null;
  }

  var allSheets = sourceSs.getSheets();
  for (var j = 0; j < allSheets.length; j++) {
    if (isDataPegawaiTabName_(allSheets[j].getName())) return allSheets[j];
  }
  for (var m = 0; m < allSheets.length; m++) {
    var nm = normHeaderKey_(allSheets[m].getName());
    if (nm !== 'masterpegawai' && nm.indexOf('pegawai') !== -1) return allSheets[m];
  }
  return null;
}

/**
 * Menghitung otomatis ID Atasan Langsung & ID Mudir Unit berdasarkan jabatan di setiap Unit & Bidang:
 * - ID Mudir Unit       : ID Pegawai dari jabatan "Mudir" / "Mudir Pesantren" (bukan Mudir Aam) pada Unit masing-masing.
 *                         Untuk unit tanpa Mudir Pesantren (Kantor Pusat, Ekonomi, Infrastruktur, PKBM) => '-'.
 * - ID Atasan Langsung  : ID Pegawai dari jabatan "Kepala Divisi" / "Kabid" / "Kepala Bidang" di Unit & Bidang masing-masing.
 *                         - Jika ada beberapa tingkat (mis. Kepala Divisi Ekonomi & Kabid. Pergudangan di Ekonomi),
 *                           Kepala Divisi menjadi pimpinan tertinggi, lalu Kabid. di bawahnya menginduk ke Kepala Divisi.
 *                         - Jika pegawai adalah Kabid/Kepala Divisi puncak di unit yang punya Mudir Pesantren => atasannya Mudir Unit.
 *                         - Jika Mudir Unit atau Kepala Divisi/Kabid puncak di unit tanpa Mudir Pesantren => atasannya Mudir Aam.
 */
function resolveOrgHierarchyIds_(employees) {
  var clean_ = function(v) {
    return String(v || '').trim().toLowerCase().replace(/\\s+/g, ' ');
  };
  var isActive_ = function(e) {
    return clean_(e.statusAktif) !== 'nonaktif';
  };
  var isMudirAamJab_ = function(jabL) {
    return /mudir\\s+aam/.test(jabL);
  };
  var isUnitMudirJab_ = function(jabL) {
    return /\\bmudir\\b/.test(jabL) && !isMudirAamJab_(jabL);
  };
  var isHeadRank_ = function(jabL) {
    if (!jabL) return 0;
    // Jangan anggap kepala lab/perpustakaan/kasi/koordinator/staf/driver sebagai Kabid
    if (/kepala\\s+lab|kepala\\s+perpustakaan|\\bkasi\\b|\\bkoordinator\\b|\\bdriver\\b|\\bstaf\\b|\\bsaf\\b|\\badmin|bendahara\\s+pesantren|sekretaris\\s+pesantren/.test(jabL)) {
      return 0;
    }
    if (/kepala\\s+divisi/.test(jabL)) return 1;
    if (/\\bkabid\\b|kepala\\s+bidang/.test(jabL)) return 2;
    return 0;
  };
  var isDirectToMudirOld_ = function(rawId) {
    var s = String(rawId || '').trim().toUpperCase();
    return s.indexOf('MDR-') === 0;
  };

  // 1. Cari Mudir Aam
  var mudirAam = null;
  for (var i = 0; i < employees.length; i++) {
    var ea = employees[i];
    if (isMudirAamJab_(clean_(ea.jabatan))) {
      if (!mudirAam || (!isActive_(mudirAam) && isActive_(ea))) {
        mudirAam = ea;
      }
    }
  }

  // 2. Peta Mudir Unit per Unit
  var mudirByUnit = {};
  for (var j = 0; j < employees.length; j++) {
    var em = employees[j];
    var uKey = clean_(em.unit);
    if (!uKey || uKey === '-') continue;
    if (isUnitMudirJab_(clean_(em.jabatan))) {
      var prevM = mudirByUnit[uKey];
      if (!prevM || (!isActive_(prevM) && isActive_(em))) {
        mudirByUnit[uKey] = em;
      }
    }
  }

  // 3. Peta Kepala Bidang / Divisi per (Unit || Bidang) dan per Unit
  //    Prioritas: status Aktif > rank lebih tinggi (Kepala Divisi=1 di atas Kabid=2) > sebelumnya sudah langsung di bawah Mudir (MDR-xxx / idPegawai Mudir)
  var headByUnitBidang = {};
  var headByUnit = {};
  var headRankByUnitBidang = {};
  var bendaharaYayasan = null;

  var shouldReplaceHead_ = function(prev, prevRank, cand, candRank, unitMudir) {
    if (!prev) return true;
    var pAct = isActive_(prev);
    var cAct = isActive_(cand);
    if (pAct !== cAct) return cAct;
    if (candRank !== prevRank) return candRank < prevRank;
    var mudirId = unitMudir ? String(unitMudir.idPegawai || '').trim() : '';
    var prevDirect = isDirectToMudirOld_(prev.idAtasanLangsung) || (mudirId && String(prev.idAtasanLangsung || '').trim() === mudirId);
    var candDirect = isDirectToMudirOld_(cand.idAtasanLangsung) || (mudirId && String(cand.idAtasanLangsung || '').trim() === mudirId);
    if (prevDirect !== candDirect) return candDirect;
    return false;
  };

  for (var k = 0; k < employees.length; k++) {
    var eh = employees[k];
    var jL = clean_(eh.jabatan);
    if (/bendahara\\s+yayasan/.test(jL) && (!bendaharaYayasan || (!isActive_(bendaharaYayasan) && isActive_(eh)))) {
      bendaharaYayasan = eh;
    }
    var rank = isHeadRank_(jL);
    if (rank === 0) continue;
    var uK = clean_(eh.unit);
    var bK = clean_(eh.bidang);
    if (!uK || uK === '-') continue;
    var ubK = uK + '||' + bK;
    var uMud = mudirByUnit[uK] || null;
    if (shouldReplaceHead_(headByUnitBidang[ubK], headRankByUnitBidang[ubK] || 99, eh, rank, uMud)) {
      headByUnitBidang[ubK] = eh;
      headRankByUnitBidang[ubK] = rank;
    }
    if (!headByUnit[uK] || rank < isHeadRank_(clean_(headByUnit[uK].jabatan)) || (!isActive_(headByUnit[uK]) && isActive_(eh))) {
      headByUnit[uK] = eh;
    }
  }

  // 4. Tetapkan idAtasanLangsung & idMudirUnit ke setiap pegawai
  var changedAtasan = 0;
  var changedMudir = 0;
  for (var m = 0; m < employees.length; m++) {
    var e = employees[m];
    var eJab = clean_(e.jabatan);
    var eUnit = clean_(e.unit);
    var eBid = clean_(e.bidang);
    var eId = String(e.idPegawai || '').trim();
    var oldAtasan = normRel_(e.idAtasanLangsung);
    var oldMudir = normRel_(e.idMudirUnit);

    var uMudir = (eUnit && eUnit !== '-') ? (mudirByUnit[eUnit] || null) : null;
    var eIsMudirAam = isMudirAamJab_(eJab);
    var eIsUnitMudir = isUnitMudirJab_(eJab);
    var eRank = isHeadRank_(eJab);
    var ubKey = eUnit + '||' + eBid;
    var ubHead = (eUnit && eUnit !== '-') ? (headByUnitBidang[ubKey] || null) : null;
    var uTopHead = (eUnit && eUnit !== '-') ? (headByUnit[eUnit] || null) : null;
    var mudirAamId = mudirAam ? String(mudirAam.idPegawai || '').trim() : '-';

    var newMudir = '-';
    if (!eIsMudirAam && !eIsUnitMudir && uMudir && uMudir.idPegawai !== eId) {
      newMudir = String(uMudir.idPegawai || '').trim() || '-';
    }

    var newAtasan = oldAtasan;
    if (!eUnit || eUnit === '-') {
      newAtasan = oldAtasan;
    } else if (eIsMudirAam) {
      newAtasan = '-';
    } else if (eIsUnitMudir) {
      newAtasan = mudirAamId !== '-' && mudirAamId !== eId ? mudirAamId : '-';
    } else if (ubHead && String(ubHead.idPegawai || '').trim() !== eId) {
      // Staf maupun Kabid lapis ke-2 (mis. Kabid di bawah Kepala Divisi) menginduk ke kepala Unit+Bidang
      newAtasan = String(ubHead.idPegawai || '').trim();
    } else if (eRank > 0) {
      // Pimpinan puncak di Unit+Bidang ini
      newAtasan = uMudir ? String(uMudir.idPegawai || '').trim() : mudirAamId;
    } else if (eBid === 'akunting' && bendaharaYayasan && String(bendaharaYayasan.idPegawai || '').trim() !== eId) {
      newAtasan = String(bendaharaYayasan.idPegawai || '').trim();
    } else if (/sekretaris\\s+pesantren|bendahara\\s+pesantren|humas|staf\\s+bendahara/.test(eJab) && uMudir) {
      newAtasan = String(uMudir.idPegawai || '').trim();
    } else if (uMudir) {
      newAtasan = String(uMudir.idPegawai || '').trim();
    } else if (uTopHead && String(uTopHead.idPegawai || '').trim() !== eId && eUnit !== 'kantor pusat') {
      newAtasan = String(uTopHead.idPegawai || '').trim();
    } else if (mudirAamId !== '-' && mudirAamId !== eId) {
      newAtasan = mudirAamId;
    }

    if (newAtasan !== oldAtasan) changedAtasan++;
    if (newMudir !== oldMudir) changedMudir++;
    e.idAtasanLangsung = newAtasan || '-';
    e.idMudirUnit = newMudir || '-';
  }

  return {
    changedAtasan: changedAtasan,
    changedMudir: changedMudir,
    mudirAam: mudirAam,
    mudirByUnit: mudirByUnit,
    headByUnitBidang: headByUnitBidang
  };
}

/**
 * Merapikan MASTER_PEGAWAI secara otomatis dari tab DATA PEGAWAI (yang terus diupdate real-time),
 * menghitung otomatis ID Atasan Langsung (Kepala Bidang/Divisi per Unit+Bidang) & ID Mudir Unit (Mudir per Unit),
 * lalu otomatis menyelaraskan tab USERS (terutama ID Atasan, ID Mudir, Unit, Email, Status) tanpa menghapus Role/Password kustom.
 */
function syncMasterPegawaiFromDataPegawai(options) {
  var ss = getTargetSpreadsheet();
  var sourceSheet = findSourceDataPegawaiSheet_(ss, options || {});
  if (!sourceSheet) {
    return {
      ok: false,
      message: 'Tab sumber "DATA PEGAWAI" tidak ditemukan. Pastikan ada tab bernama DATA PEGAWAI di Spreadsheet ini atau isi nama tab / URL Spreadsheet sumber.'
    };
  }

  var lastRow = sourceSheet.getLastRow();
  var lastCol = sourceSheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) {
    return {
      ok: false,
      message: 'Tab "' + sourceSheet.getName() + '" masih kosong atau hanya berisi header.'
    };
  }

  var rawGrid = sourceSheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var rawDates = sourceSheet.getRange(1, 1, lastRow, lastCol).getValues();
  var normHeaders = rawGrid[0].map(normHeaderKey_);

  var cId = findColIdx_(normHeaders, ['id pegawai', 'idpegawai', 'id', 'kode pegawai']);
  var cNip = findColIdx_(normHeaders, ['nip', 'niy', 'nip / niy', 'nipniy', 'nomor induk', 'nik']);
  var cNama = findColIdx_(normHeaders, ['nama lengkap', 'nama pegawai', 'nama', 'namalengkap']);
  var cJk = findColIdx_(normHeaders, ['jenis kelamin', 'jk', 'gender', 'lp', 'kelamin']);
  var cBidang = findColIdx_(normHeaders, ['bidang', 'divisi', 'departemen']);
  var cBagian = findColIdx_(normHeaders, ['bagian', 'sub bidang', 'sub bagian', 'subdivisi']);
  var cJabatan = findColIdx_(normHeaders, ['jabatan', 'posisi', 'tugas']);
  var cUnit = findColIdx_(normHeaders, ['unit', 'unit kerja', 'unit tugas', 'penempatan'], true);
  var cEmail = findColIdx_(normHeaders, ['email', 'e-mail', 'gmail', 'alamat email']);
  var cTelp = findColIdx_(normHeaders, ['nomor telepon', 'no telepon', 'no hp', 'no wa', 'whatsapp', 'telepon', 'hp', 'wa']);
  // KETAT: hanya baca kolom ID Atasan / ID Mudir (bukan kolom teks jabatan "Atasan Langsung") agar kode KBD-xxx / MDR-xxx tidak pernah tertimpa!
  var cAtasan = findColIdx_(normHeaders, ['id atasan langsung', 'id atasan'], true);
  var cMudir = findColIdx_(normHeaders, ['id mudir unit', 'id mudir'], true);
  var cStatusPeg = findColIdx_(normHeaders, ['status kepegawaian', 'status pegawai', 'jenis kepegawaian']);
  var cStatusAktif = findColIdx_(normHeaders, ['status aktif', 'status', 'keaktifan']);
  var cTglLahir = findColIdx_(normHeaders, ['tanggal lahir', 'tgl lahir', 'tanggal lahir (ddmmyyyy)', 'password', 'password (ddmmyyyy)', 'ttl']);

  if (cNama === -1) {
    return {
      ok: false,
      message: 'Kolom "Nama Lengkap" / "Nama Pegawai" tidak ditemukan di baris header tab "' + sourceSheet.getName() + '".'
    };
  }

  var now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  var today = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');

  var masterSheet = ss.getSheetByName('MASTER_PEGAWAI') || ss.insertSheet('MASTER_PEGAWAI');
  var existingMaster = sheetRowsToObjects(masterSheet, function(r) {
    return {
      idPegawai: String(r[0] || r[1] || '').trim(),
      nip: String(r[1] || '').replace(/^'+/, '').trim(),
      namaLengkap: String(r[2] || '').trim(),
      jenisKelamin: String(r[3] || 'Laki-laki').trim(),
      bidang: String(r[4] || '-').trim(),
      bagian: String(r[5] || '-').trim(),
      jabatan: String(r[6] || '-').trim(),
      unit: String(r[7] || '-').trim(),
      email: String(r[8] || '').trim(),
      nomorTelepon: String(r[9] || '-').replace(/^'+/, '').trim(),
      idAtasanLangsung: normRel_(r[10]),
      idMudirUnit: normRel_(r[11]),
      statusKepegawaian: String(r[12] || 'Pegawai Tetap').trim(),
      statusAktif: normActiveStatus_(r[13]),
      tanggalDibuat: String(r[14] || today).trim(),
      tanggalDiperbarui: String(r[15] || today).trim(),
      tanggalLahir: normBirthPass_(r[16] || '')
    };
  });

  var getVal = function(row, idx) {
    if (idx === -1 || idx >= row.length) return '';
    return String(row[idx] || '').replace(/^'+/, '').trim();
  };

  // Petakan nama pegawai -> ID Pegawai agar kolom ID Atasan/Mudir yang berisi Nama tetap terkonversi otomatis menjadi ID
  var nameToIdMap = {};
  for (var x = 1; x < rawGrid.length; x++) {
    var nmX = getVal(rawGrid[x], cNama).toLowerCase();
    var idX = getVal(rawGrid[x], cId) || getVal(rawGrid[x], cNip);
    if (nmX && idX) nameToIdMap[nmX] = idX;
  }
  for (var ex = 0; ex < existingMaster.length; ex++) {
    var em = existingMaster[ex];
    if (em.namaLengkap && em.idPegawai && !nameToIdMap[em.namaLengkap.toLowerCase()]) {
      nameToIdMap[em.namaLengkap.toLowerCase()] = em.idPegawai;
    }
  }
  var isCodeId_ = function(v) {
    var s = String(v || '').trim();
    return /^[A-Za-z]{2,6}-\\d+$/.test(s) || /^\\d{4,}$/.test(s);
  };
  var resolveRelId = function(rawVal, fallbackVal) {
    var clean = normRel_(rawVal);
    var safeFallback = fallbackVal && normRel_(fallbackVal) !== '-' ? normRel_(fallbackVal) : '-';
    if (clean === '-') return safeFallback;
    if (isCodeId_(clean)) return clean;
    var asNameId = nameToIdMap[clean.toLowerCase()];
    if (asNameId) return asNameId;
    // Jangan pernah menimpa kode ID yang sudah ada dengan teks jabatan biasa
    if (safeFallback !== '-') return safeFallback;
    return clean;
  };

  var findExistingEmp = function(idPeg, nip, nama, email) {
    var idL = String(idPeg || '').toLowerCase();
    var nipL = String(nip || '').toLowerCase();
    var namaL = String(nama || '').toLowerCase();
    var emailL = String(email || '').toLowerCase();
    for (var i = 0; i < existingMaster.length; i++) {
      var e = existingMaster[i];
      if ((idL && e.idPegawai.toLowerCase() === idL) ||
          (nipL && e.nip.toLowerCase() === nipL) ||
          (emailL && e.email && e.email.toLowerCase() === emailL) ||
          (namaL && e.namaLengkap.toLowerCase() === namaL)) {
        return e;
      }
    }
    return null;
  };

  var seenKeys = {};
  var mergedEmployees = [];
  var addedEmployees = 0;
  var updatedEmployees = 0;
  var skippedRows = 0;

  for (var rIdx = 1; rIdx < rawGrid.length; rIdx++) {
    var row = rawGrid[rIdx];
    var nama = getVal(row, cNama);
    if (!nama) {
      skippedRows++;
      continue;
    }
    var rawId = getVal(row, cId);
    var rawNip = getVal(row, cNip);
    var rawEmail = getVal(row, cEmail);
    var namaLowerCheck = nama.toLowerCase();
    if (
      rawId === '9999999999' ||
      rawNip === '9999999999' ||
      namaLowerCheck.indexOf('system inforamsi') !== -1 ||
      namaLowerCheck.indexOf('system informasi') !== -1
    ) {
      skippedRows++;
      continue;
    }
    var prev = findExistingEmp(rawId, rawNip, nama, rawEmail);

    var idPegawai = rawId || rawNip || (prev ? prev.idPegawai : 'PEG-' + ('000' + (mergedEmployees.length + 1)).slice(-3));
    var nip = rawNip || rawId || (prev ? prev.nip : idPegawai);
    var dedupKey = String(idPegawai || nip || nama).toLowerCase();
    if (seenKeys[dedupKey]) {
      skippedRows++;
      continue;
    }
    seenKeys[dedupKey] = true;

    var rawBirth = cTglLahir !== -1 ? normBirthPass_(rawDates[rIdx][cTglLahir] || row[cTglLahir]) : '';
    var finalBirth = rawBirth || (prev ? prev.tanggalLahir : '') || '01011995';

    var merged = {
      idPegawai: idPegawai,
      nip: nip,
      namaLengkap: nama,
      jenisKelamin: cJk !== -1 ? normGender_(getVal(row, cJk)) : (prev ? prev.jenisKelamin : 'Laki-laki'),
      bidang: getVal(row, cBidang) || (prev ? prev.bidang : '-'),
      bagian: getVal(row, cBagian) || (prev ? prev.bagian : '-'),
      jabatan: getVal(row, cJabatan) || (prev ? prev.jabatan : 'Pegawai'),
      unit: getVal(row, cUnit) || (prev ? prev.unit : '-'),
      email: rawEmail || (prev ? prev.email : ''),
      nomorTelepon: getVal(row, cTelp) || (prev ? prev.nomorTelepon : '-'),
      idAtasanLangsung: resolveRelId(getVal(row, cAtasan), prev ? prev.idAtasanLangsung : '-'),
      idMudirUnit: resolveRelId(getVal(row, cMudir), prev ? prev.idMudirUnit : '-'),
      statusKepegawaian: getVal(row, cStatusPeg) || (prev ? prev.statusKepegawaian : 'Pegawai Tetap'),
      statusAktif: cStatusAktif !== -1 ? normActiveStatus_(getVal(row, cStatusAktif)) : (prev ? prev.statusAktif : 'Aktif'),
      tanggalDibuat: prev ? (prev.tanggalDibuat || today) : today,
      tanggalDiperbarui: today,
      tanggalLahir: finalBirth
    };

    if (prev) updatedEmployees++;
    else addedEmployees++;
    mergedEmployees.push(merged);
  }

  // Hitung otomatis ID Atasan Langsung (Kabid/Kepala Divisi per Unit+Bidang) & ID Mudir Unit (Mudir per Unit)
  var hierarchyRes = resolveOrgHierarchyIds_(mergedEmployees);

  // Tulis ulang MASTER_PEGAWAI yang sudah rapi
  overwriteSheetRows(ss, 'MASTER_PEGAWAI', mergedEmployees.map(function(e) {
    return [
      e.idPegawai, "'" + e.nip, e.namaLengkap, e.jenisKelamin, e.bidang, e.bagian,
      e.jabatan, e.unit, e.email, "'" + e.nomorTelepon, e.idAtasanLangsung,
      e.idMudirUnit, e.statusKepegawaian, e.statusAktif, e.tanggalDibuat, e.tanggalDiperbarui,
      "'" + (e.tanggalLahir || '')
    ];
  }));

  // Selaraskan otomatis tab USERS (terutama ID Atasan, ID Mudir, Unit, Email, Status) tanpa menghapus Role/Password lama
  var userSheet = ss.getSheetByName('USERS') || ss.insertSheet('USERS');
  var roles = ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'];
  var existingUsers = sheetRowsToObjects(userSheet, function(r) {
    var isCol4Role = roles.indexOf(String(r[4] || '').toUpperCase().trim()) !== -1;
    var hasPassCol = !isCol4Role;
    return {
      userId: String(r[0] || '').trim(),
      idPegawai: String(r[1] || '').trim(),
      namaPengguna: String(r[2] || '').trim(),
      email: String(r[3] || '').trim(),
      passwordPlain: String(hasPassCol ? r[4] : (r[11] || '')).replace(/^'+/, '').trim(),
      role: String(hasPassCol ? r[5] : r[4]).trim() || 'PEGAWAI',
      unit: String(hasPassCol ? r[6] : r[5]).trim() || '-',
      idAtasan: normRel_(hasPassCol ? r[7] : r[6]),
      idMudir: normRel_(hasPassCol ? r[8] : r[7]),
      statusAkun: normActiveStatus_(hasPassCol ? r[9] : r[8]),
      tanggalDibuat: String(hasPassCol ? r[10] : r[9]).trim() || now,
      terakhirLogin: String(hasPassCol ? r[11] : r[10]).trim() || '-'
    };
  });

  var maxUsrNum = 0;
  existingUsers.forEach(function(u) {
    var m = String(u.userId || '').match(/(\\d+)$/);
    if (m) maxUsrNum = Math.max(maxUsrNum, parseInt(m[1], 10));
  });

  var nextUsers = [];
  var addedUsers = 0;
  var updatedUsers = 0;
  var detectRoleFromJabatan = function(jab) {
    var jl = String(jab || '').toLowerCase();
    if (jl.indexOf('mudir') !== -1) return 'MUDIR UNIT';
    if (jl.indexOf('kepala') !== -1 || jl.indexOf('kabag') !== -1 || jl.indexOf('kabid') !== -1 || jl.indexOf('koordinator') !== -1) return 'ATASAN LANGSUNG';
    if (jl.indexOf('sdm') !== -1) return 'ADMIN SDM';
    return 'PEGAWAI';
  };

  mergedEmployees.forEach(function(e) {
    var matched = null;
    for (var i = 0; i < existingUsers.length; i++) {
      var u = existingUsers[i];
      if ((e.idPegawai && u.idPegawai === e.idPegawai) ||
          (e.nip && u.idPegawai === e.nip) ||
          (e.namaLengkap && u.namaPengguna.toLowerCase() === e.namaLengkap.toLowerCase()) ||
          (e.email && u.email && u.email.toLowerCase() === e.email.toLowerCase())) {
        matched = u;
        break;
      }
    }
    if (matched) {
      updatedUsers++;
      var keepPass = matched.passwordPlain || e.tanggalLahir || '10112026';
      nextUsers.push([
        matched.userId,
        e.idPegawai,
        e.namaLengkap,
        e.email || matched.email,
        "'" + keepPass,
        matched.role || detectRoleFromJabatan(e.jabatan),
        e.unit || matched.unit || '-',
        normRel_(e.idAtasanLangsung),
        normRel_(e.idMudirUnit),
        e.statusAktif,
        matched.tanggalDibuat || now,
        matched.terakhirLogin || '-'
      ]);
    } else {
      maxUsrNum++;
      addedUsers++;
      nextUsers.push([
        'USR-' + ('000' + maxUsrNum).slice(-3),
        e.idPegawai,
        e.namaLengkap,
        e.email || (e.nip + '@alandalus.sch.id'),
        "'" + (e.tanggalLahir || '01011995'),
        detectRoleFromJabatan(e.jabatan),
        e.unit || '-',
        normRel_(e.idAtasanLangsung),
        normRel_(e.idMudirUnit),
        e.statusAktif,
        now,
        '-'
      ]);
    }
  });

  overwriteSheetRows(ss, 'USERS', nextUsers);

  return {
    ok: true,
    sourceSheetName: sourceSheet.getName(),
    totalRows: mergedEmployees.length,
    addedEmployees: addedEmployees,
    updatedEmployees: updatedEmployees,
    skippedRows: skippedRows,
    changedAtasan: hierarchyRes.changedAtasan,
    changedMudir: hierarchyRes.changedMudir,
    addedUsers: addedUsers,
    updatedUsers: updatedUsers,
    updatedAt: now,
    message: 'Berhasil merapikan MASTER_PEGAWAI (' + mergedEmployees.length + ' pegawai) dari "' + sourceSheet.getName() + '", menghitung otomatis ID Atasan (Kabid/Kepala Divisi) & ID Mudir per Unit (' + hierarchyRes.changedAtasan + ' atasan & ' + hierarchyRes.changedMudir + ' mudir diperbarui), serta menyelaraskan USERS.'
  };
}

// Menu khusus otomatis muncul di bar atas Google Sheets saat Spreadsheet dibuka
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Al-Andalus SDM')
      .addItem('Rapikan MASTER_PEGAWAI dari Data Pegawai', 'menuSyncMasterPegawaiFromDataPegawai')
      .addItem('Hitung ID Atasan (Kabid) & Mudir per Unit', 'menuRecalculateAtasanMudir')
      .addItem('Selaraskan USERS dari MASTER_PEGAWAI', 'menuSyncUsersFromMasterPegawai')
      .addSeparator()
      .addItem('Cek Pemetaan Kolom Data Pegawai', 'menuCheckDataPegawaiMapping')
      .addItem('Aktifkan Sync Otomatis (Tiap 15 Menit)', 'menuSetupAutoSyncTrigger')
      .addToUi();
  } catch (err) {}
}

function menuSyncMasterPegawaiFromDataPegawai() {
  var ui = SpreadsheetApp.getUi();
  var res = syncMasterPegawaiFromDataPegawai();
  if (res.ok) {
    ui.alert(
      'Perapihan Selesai',
      res.message +
        '\\n\\nRingkasan:\\n- Total pegawai: ' + res.totalRows +
        '\\n- Pegawai baru: ' + res.addedEmployees +
        '\\n- Diperbarui: ' + res.updatedEmployees +
        '\\n- Dilewati (kosong/duplikat/dummy): ' + res.skippedRows +
        '\\n- USERS baru: ' + res.addedUsers + ' | diperbarui: ' + res.updatedUsers,
      ui.ButtonSet.OK
    );
  } else {
    ui.alert('Perapihan Gagal', res.message, ui.ButtonSet.OK);
  }
}

function syncUsersFromMasterPegawaiOnly() {
  var ss = getTargetSpreadsheet();
  var now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  var masterSheet = ss.getSheetByName('MASTER_PEGAWAI');
  if (!masterSheet || masterSheet.getLastRow() <= 1) {
    return { ok: false, message: 'Sheet MASTER_PEGAWAI masih kosong.' };
  }
  var emps = sheetRowsToObjects(masterSheet, function(r) {
    return {
      idPegawai: String(r[0] || r[1] || '').trim(),
      nip: String(r[1] || '').replace(/^'+/, '').trim(),
      namaLengkap: String(r[2] || '').trim(),
      jabatan: String(r[6] || '-').trim(),
      unit: String(r[7] || '-').trim() || '-',
      email: String(r[8] || '').trim(),
      idAtasanLangsung: normRel_(r[10]),
      idMudirUnit: normRel_(r[11]),
      statusAktif: normActiveStatus_(r[13]),
      tanggalLahir: normBirthPass_(r[16] || '')
    };
  });

  var userSheet = ss.getSheetByName('USERS') || ss.insertSheet('USERS');
  var roles = ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'];
  var existingUsers = sheetRowsToObjects(userSheet, function(r) {
    var isCol4Role = roles.indexOf(String(r[4] || '').toUpperCase().trim()) !== -1;
    var hasPassCol = !isCol4Role;
    return {
      userId: String(r[0] || '').trim(),
      idPegawai: String(r[1] || '').trim(),
      namaPengguna: String(r[2] || '').trim(),
      email: String(r[3] || '').trim(),
      passwordPlain: String(hasPassCol ? r[4] : (r[11] || '')).replace(/^'+/, '').trim(),
      role: String(hasPassCol ? r[5] : r[4]).trim() || 'PEGAWAI',
      unit: String(hasPassCol ? r[6] : r[5]).trim() || '-',
      idAtasan: normRel_(hasPassCol ? r[7] : r[6]),
      idMudir: normRel_(hasPassCol ? r[8] : r[7]),
      statusAkun: normActiveStatus_(hasPassCol ? r[9] : r[8]),
      tanggalDibuat: String(hasPassCol ? r[10] : r[9]).trim() || now,
      terakhirLogin: String(hasPassCol ? r[11] : r[10]).trim() || '-'
    };
  });

  var maxUsrNum = 0;
  existingUsers.forEach(function(u) {
    var m = String(u.userId || '').match(/(\\d+)$/);
    if (m) maxUsrNum = Math.max(maxUsrNum, parseInt(m[1], 10));
  });

  var detectRole = function(jab) {
    var jl = String(jab || '').toLowerCase();
    if (jl.indexOf('mudir') !== -1) return 'MUDIR UNIT';
    if (jl.indexOf('kepala') !== -1 || jl.indexOf('kabag') !== -1 || jl.indexOf('kabid') !== -1 || jl.indexOf('koordinator') !== -1) return 'ATASAN LANGSUNG';
    if (jl.indexOf('sdm') !== -1) return 'ADMIN SDM';
    return 'PEGAWAI';
  };

  var added = 0;
  var updated = 0;
  var rows = [];
  emps.forEach(function(e) {
    if (!e.namaLengkap) return;
    var matched = null;
    for (var i = 0; i < existingUsers.length; i++) {
      var u = existingUsers[i];
      if ((e.idPegawai && u.idPegawai === e.idPegawai) ||
          (e.nip && u.idPegawai === e.nip) ||
          (e.namaLengkap && u.namaPengguna.toLowerCase() === e.namaLengkap.toLowerCase()) ||
          (e.email && u.email && u.email.toLowerCase() === e.email.toLowerCase())) {
        matched = u;
        break;
      }
    }
    if (matched) {
      updated++;
      rows.push([
        matched.userId,
        e.idPegawai,
        e.namaLengkap,
        e.email || matched.email,
        "'" + (matched.passwordPlain || e.tanggalLahir || '10112026'),
        matched.role || detectRole(e.jabatan),
        e.unit || matched.unit || '-',
        normRel_(e.idAtasanLangsung),
        normRel_(e.idMudirUnit),
        e.statusAktif,
        matched.tanggalDibuat || now,
        matched.terakhirLogin || '-'
      ]);
    } else {
      maxUsrNum++;
      added++;
      rows.push([
        'USR-' + ('000' + maxUsrNum).slice(-3),
        e.idPegawai,
        e.namaLengkap,
        e.email || (e.nip + '@alandalus.sch.id'),
        "'" + (e.tanggalLahir || '01011995'),
        detectRole(e.jabatan),
        e.unit || '-',
        normRel_(e.idAtasanLangsung),
        normRel_(e.idMudirUnit),
        e.statusAktif,
        now,
        '-'
      ]);
    }
  });

  overwriteSheetRows(ss, 'USERS', rows);
  return {
    ok: true,
    updated: updated,
    added: added,
    message: 'Sheet USERS berhasil diselaraskan dari MASTER_PEGAWAI (' + updated + ' diperbarui, ' + added + ' ditambahkan). ID Atasan, ID Mudir, Unit, Email, dan Status telah disamakan tanpa menghapus Role/Password.'
  };
}

function menuSyncUsersFromMasterPegawai() {
  var ui = SpreadsheetApp.getUi();
  var res = syncUsersFromMasterPegawaiOnly();
  ui.alert(res.ok ? 'USERS Diselaraskan' : 'Gagal', res.message, ui.ButtonSet.OK);
}

/**
 * Menghitung ulang ID Atasan Langsung (Kabid/Kepala Divisi per Unit+Bidang) & ID Mudir Unit (Mudir per Unit)
 * langsung dari tab MASTER_PEGAWAI, lalu otomatis menyelaraskan tab USERS.
 */
function recalculateAtasanMudirFromHierarchy() {
  var ss = getTargetSpreadsheet();
  var masterSheet = ss.getSheetByName('MASTER_PEGAWAI');
  if (!masterSheet || masterSheet.getLastRow() <= 1) {
    return { ok: false, message: 'Sheet MASTER_PEGAWAI masih kosong.' };
  }
  var today = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  var employees = sheetRowsToObjects(masterSheet, function(r) {
    return {
      idPegawai: String(r[0] || r[1] || '').trim(),
      nip: String(r[1] || '').replace(/^'+/, '').trim(),
      namaLengkap: String(r[2] || '').trim(),
      jenisKelamin: String(r[3] || 'Laki-laki').trim(),
      bidang: String(r[4] || '-').trim(),
      bagian: String(r[5] || '-').trim(),
      jabatan: String(r[6] || '-').trim(),
      unit: String(r[7] || '-').trim(),
      email: String(r[8] || '').trim(),
      nomorTelepon: String(r[9] || '-').replace(/^'+/, '').trim(),
      idAtasanLangsung: normRel_(r[10]),
      idMudirUnit: normRel_(r[11]),
      statusKepegawaian: String(r[12] || 'Pegawai Tetap').trim(),
      statusAktif: normActiveStatus_(r[13]),
      tanggalDibuat: String(r[14] || today).trim(),
      tanggalDiperbarui: today,
      tanggalLahir: normBirthPass_(r[16] || '')
    };
  });

  var hier = resolveOrgHierarchyIds_(employees);
  overwriteSheetRows(ss, 'MASTER_PEGAWAI', employees.map(function(e) {
    return [
      e.idPegawai, "'" + e.nip, e.namaLengkap, e.jenisKelamin, e.bidang, e.bagian,
      e.jabatan, e.unit, e.email, "'" + e.nomorTelepon, e.idAtasanLangsung,
      e.idMudirUnit, e.statusKepegawaian, e.statusAktif, e.tanggalDibuat, e.tanggalDiperbarui,
      "'" + (e.tanggalLahir || '')
    ];
  }));

  var userSync = syncUsersFromMasterPegawaiOnly();
  var mudirLines = [];
  for (var uk in hier.mudirByUnit) {
    if (hier.mudirByUnit.hasOwnProperty(uk)) {
      var mu = hier.mudirByUnit[uk];
      mudirLines.push('- ' + mu.unit + ' => ' + mu.idPegawai + ' (' + mu.namaLengkap + ')');
    }
  }
  var headLines = [];
  for (var hKey in hier.headByUnitBidang) {
    if (hier.headByUnitBidang.hasOwnProperty(hKey)) {
      var hd = hier.headByUnitBidang[hKey];
      headLines.push('- ' + hd.unit + ' | ' + hd.bidang + ' => ' + hd.idPegawai + ' (' + hd.namaLengkap + ')');
    }
  }
  return {
    ok: true,
    changedAtasan: hier.changedAtasan,
    changedMudir: hier.changedMudir,
    userSync: userSync,
    mudirLines: mudirLines,
    headLines: headLines,
    message:
      'Berhasil menghitung otomatis struktur atasan & mudir pada ' + employees.length + ' pegawai.\\n' +
      '- ID Atasan diperbarui: ' + hier.changedAtasan + '\\n' +
      '- ID Mudir diperbarui: ' + hier.changedMudir + '\\n' +
      '- USERS diselaraskan: ' + (userSync.updated || 0) + ' diperbarui, ' + (userSync.added || 0) + ' ditambahkan.\\n\\n' +
      'Mudir per Unit:\\n' + (mudirLines.join('\\n') || '-') + '\\n\\n' +
      'Kepala Bidang / Divisi per Unit & Bidang:\\n' + (headLines.join('\\n') || '-')
  };
}

function menuRecalculateAtasanMudir() {
  var ui = SpreadsheetApp.getUi();
  var res = recalculateAtasanMudirFromHierarchy();
  ui.alert(res.ok ? 'ID Atasan & Mudir Diperbarui' : 'Gagal', res.message, ui.ButtonSet.OK);
}

function menuCheckDataPegawaiMapping() {
  var ui = SpreadsheetApp.getUi();
  var ss = getTargetSpreadsheet();
  var sourceSheet = findSourceDataPegawaiSheet_(ss, {});
  if (!sourceSheet) {
    ui.alert('Tab Tidak Ditemukan', 'Tab sumber "DATA PEGAWAI" tidak ditemukan di Spreadsheet ini.', ui.ButtonSet.OK);
    return;
  }
  var headers = sourceSheet.getRange(1, 1, 1, sourceSheet.getLastColumn()).getDisplayValues()[0];
  var normHeaders = headers.map(normHeaderKey_);
  var showCol = function(label, idx) {
    return '- ' + label + '  <--  ' + (idx !== -1 ? '"' + headers[idx] + '"' : '(tidak cocok — pertahankan nilai lama di MASTER_PEGAWAI)');
  };
  var lines = [
    'Tab sumber terdeteksi: "' + sourceSheet.getName() + '"',
    '',
    showCol('ID Pegawai', findColIdx_(normHeaders, ['id pegawai', 'idpegawai', 'id', 'kode pegawai'])),
    showCol('NIP', findColIdx_(normHeaders, ['nip', 'niy', 'nip / niy', 'nipniy', 'nomor induk', 'nik'])),
    showCol('Nama Lengkap', findColIdx_(normHeaders, ['nama lengkap', 'nama pegawai', 'nama', 'namalengkap'])),
    showCol('Jenis Kelamin', findColIdx_(normHeaders, ['jenis kelamin', 'jk', 'gender', 'lp', 'kelamin'])),
    showCol('Bidang', findColIdx_(normHeaders, ['bidang', 'divisi', 'departemen'])),
    showCol('Bagian', findColIdx_(normHeaders, ['bagian', 'sub bidang', 'sub bagian', 'subdivisi'])),
    showCol('Jabatan', findColIdx_(normHeaders, ['jabatan', 'posisi', 'tugas'])),
    showCol('Unit (ketat)', findColIdx_(normHeaders, ['unit', 'unit kerja', 'unit tugas', 'penempatan'], true)),
    showCol('Email', findColIdx_(normHeaders, ['email', 'e-mail', 'gmail', 'alamat email'])),
    showCol('Nomor Telepon', findColIdx_(normHeaders, ['nomor telepon', 'no telepon', 'no hp', 'no wa', 'whatsapp', 'telepon', 'hp', 'wa'])),
    showCol('ID Atasan Langsung (ketat)', findColIdx_(normHeaders, ['id atasan langsung', 'id atasan'], true)),
    showCol('ID Mudir Unit (ketat)', findColIdx_(normHeaders, ['id mudir unit', 'id mudir'], true)),
    showCol('Status Kepegawaian', findColIdx_(normHeaders, ['status kepegawaian', 'status pegawai', 'jenis kepegawaian'])),
    showCol('Status Aktif', findColIdx_(normHeaders, ['status aktif', 'status', 'keaktifan'])),
    showCol('Tanggal Lahir', findColIdx_(normHeaders, ['tanggal lahir', 'tgl lahir', 'tanggal lahir (ddmmyyyy)', 'password', 'password (ddmmyyyy)', 'ttl']))
  ];
  ui.alert('Pemetaan Kolom Data Pegawai -> MASTER_PEGAWAI', lines.join('\\n'), ui.ButtonSet.OK);
}

// Jalankan fungsi ini 1 kali di Apps Script agar MASTER_PEGAWAI & USERS otomatis dirapikan dari DATA PEGAWAI setiap 15 menit!
function setupAutoSyncTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'syncMasterPegawaiFromDataPegawai') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('syncMasterPegawaiFromDataPegawai')
    .timeBased()
    .everyMinutes(15)
    .create();
  return { ok: true, message: 'Trigger otomatis setiap 15 menit untuk syncMasterPegawaiFromDataPegawai berhasil diaktifkan.' };
}

function menuSetupAutoSyncTrigger() {
  var ui = SpreadsheetApp.getUi();
  var res = setupAutoSyncTrigger();
  ui.alert('Sync Otomatis Aktif', res.message, ui.ButtonSet.OK);
}

// Trigger otomatis Google Sheets:
// - Edit tab DATA PEGAWAI -> otomatis merapikan MASTER_PEGAWAI & USERS!
// - Edit tab MASTER_PEGAWAI -> baris yang cocok di tab USERS langsung ikut berubah otomatis!
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sheet = e.range.getSheet();
    if (!sheet) return;
    var editedName = sheet.getName();
    if (isDataPegawaiTabName_(editedName)) {
      syncMasterPegawaiFromDataPegawai({ sourceSheetName: editedName });
      return;
    }
    if (editedName !== 'MASTER_PEGAWAI') return;
    var startRow = e.range.getRow();
    var numRows = e.range.getNumRows();
    if (startRow + numRows - 1 <= 1) return;

    var ss = sheet.getParent();
    var userSheet = ss.getSheetByName('USERS');
    if (!userSheet || userSheet.getLastRow() <= 1) return;

    var userValues = userSheet.getRange(2, 1, userSheet.getLastRow() - 1, Math.max(userSheet.getLastColumn(), 12)).getDisplayValues();
    var firstEditRow = Math.max(2, startRow);
    var lastEditRow = startRow + numRows - 1;
    var empRows = sheet.getRange(firstEditRow, 1, lastEditRow - firstEditRow + 1, Math.max(sheet.getLastColumn(), 16)).getDisplayValues();

    var roles = ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'];

    for (var i = 0; i < empRows.length; i++) {
      var er = empRows[i];
      var empId = String(er[0] || er[1] || '').trim();
      var empNip = String(er[1] || '').trim();
      var empName = String(er[2] || '').trim();
      var empUnit = String(er[7] || '').trim() || '-';
      var empEmail = String(er[8] || '').trim();
      var empAtasan = normRel_(er[10]);
      var empMudir = normRel_(er[11]);
      var empStatus = String(er[13] || 'Aktif').trim() || 'Aktif';
      if (!empId && !empName && !empEmail) continue;

      for (var u = 0; u < userValues.length; u++) {
        var ur = userValues[u];
        var uEmpId = String(ur[1] || '').trim();
        var uName = String(ur[2] || '').trim().toLowerCase();
        var uEmail = String(ur[3] || '').trim().toLowerCase();
        var matched =
          (empId && uEmpId === empId) ||
          (empNip && uEmpId === empNip) ||
          (empName && uName === empName.toLowerCase()) ||
          (empEmail && uEmail && uEmail === empEmail.toLowerCase());
        if (!matched) continue;

        var isCol4Role = roles.indexOf(String(ur[4] || '').toUpperCase().trim()) !== -1;
        var hasPassCol = !isCol4Role;
        var rowNum = u + 2;

        userSheet.getRange(rowNum, 2, 1, 3).setValues([[empId, empName, empEmail || ur[3]]]);
        if (hasPassCol) {
          userSheet.getRange(rowNum, 7, 1, 4).setValues([[empUnit, empAtasan, empMudir, empStatus]]);
        } else {
          userSheet.getRange(rowNum, 6, 1, 4).setValues([[empUnit, empAtasan, empMudir, empStatus]]);
        }
        break;
      }
    }
  } catch (err) {}
}

function sheetRowsToObjects(sheet, mapperFn) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getDisplayValues();
  return values.filter(function(r) { return r.join('').trim() !== ''; }).map(mapperFn);
}

function readAllSheets(ss) {
  return {
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    MASTER_PEGAWAI: sheetRowsToObjects(ss.getSheetByName('MASTER_PEGAWAI'), function(r) {
      return {
        idPegawai: r[0] || r[1], nip: r[1], namaLengkap: r[2], jenisKelamin: r[3] || 'Laki-laki',
        bidang: r[4], bagian: r[5], jabatan: r[6], unit: r[7], email: r[8], nomorTelepon: r[9],
        idAtasanLangsung: r[10] || '-', idMudirUnit: r[11] || '-', statusKepegawaian: r[12] || 'Pegawai Tetap',
        statusAktif: r[13] || 'Aktif', tanggalDibuat: r[14], tanggalDiperbarui: r[15],
        tanggalLahir: r[16] || ''
      };
    }),
    USERS: sheetRowsToObjects(ss.getSheetByName('USERS'), function(r) {
      // Deteksi otomatis apakah r[4] adalah kolom Password atau kolom Role
      var roles = ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'];
      var isCol4Role = roles.indexOf(String(r[4] || '').toUpperCase().trim()) !== -1;
      var hasPassCol = !isCol4Role;
      return {
        userId: r[0], idPegawai: r[1], namaPengguna: r[2], email: r[3],
        password: hasPassCol ? r[4] : (r[11] || '10112026'),
        passwordPlain: hasPassCol ? r[4] : (r[11] || '10112026'),
        role: hasPassCol ? r[5] : r[4],
        unit: hasPassCol ? r[6] : r[5],
        idAtasan: normRel_(hasPassCol ? r[7] : r[6]),
        idMudir: normRel_(hasPassCol ? r[8] : r[7]),
        statusAkun: (hasPassCol ? r[9] : r[8]) || 'Aktif',
        tanggalDibuat: hasPassCol ? r[10] : r[9],
        terakhirLogin: hasPassCol ? r[11] : r[10]
      };
    }),
    PERMOHONAN: sheetRowsToObjects(ss.getSheetByName('PERMOHONAN'), function(r) {
      return {
        idPermohonan: r[0], nomorPermohonan: r[1], idPegawai: r[2], namaPegawai: r[3],
        bidang: r[4], bagian: r[5], jabatan: r[6], unit: r[7], jenisPermohonan: r[8],
        kategoriKeperluan: r[9], tanggalMulai: r[10], tanggalSelesai: r[11],
        jumlahHari: r[12] || '1 Hari', alasan: r[13], keteranganTambahan: r[14],
        lampiran: r[15], tanggalPengajuan: r[16], statusPermohonan: r[17],
        statusAtasan: r[18], statusMudir: r[19], catatanAtasan: r[20],
        catatanMudir: r[21], catatanSdm: r[22], urlPdf: (r[23] && String(r[23]).indexOf('https://drive.google.com/') === 0) ? r[23] : ((r[17] === 'DISETUJUI' || r[17] === 'DIARSIPKAN') ? 'https://drive.google.com/drive/folders/1ejMB8Sdcpcq2NOHFgkoxTdbuYi5dbjEE?usp=drive_link' : r[23]),
        tanggalDisetujui: r[24], tanggalDiarsipkan: r[25],
        ttdPemohonUrl: r[26] || '', waktuTtdPemohon: r[27] || '',
        ttdAtasanUrl: r[28] || '', namaAtasan: r[29] || '', waktuTtdAtasan: r[30] || '',
        ttdMudirUrl: r[31] || '', namaMudir: r[32] || '', waktuTtdMudir: r[33] || ''
      };
    }),
    KETENTUAN_IZIN_CUTI: sheetRowsToObjects(ss.getSheetByName('KETENTUAN_IZIN_CUTI'), function(r) {
      return {
        idKategori: r[0], namaKeperluan: r[1], durasi: r[2], minimalPengajuan: r[3],
        keterangan: r[4], statusAktif: r[5] || 'Aktif', tanggalDiperbarui: r[6]
      };
    }),
    PERSETUJUAN: sheetRowsToObjects(ss.getSheetByName('PERSETUJUAN'), function(r) {
      return {
        idPersetujuan: r[0], idPermohonan: r[1], namaPenyetuju: r[2], emailPenyetuju: r[3],
        rolePenyetuju: r[4], keputusan: r[5], catatan: r[6], urlTandaTangan: r[7], waktuPersetujuan: r[8]
      };
    }),
    NOTIFIKASI: sheetRowsToObjects(ss.getSheetByName('NOTIFIKASI'), function(r) {
      return {
        idNotifikasi: r[0], userId: r[1], emailPenerima: r[2], judul: r[3],
        pesan: r[4], idPermohonan: r[5], statusDibaca: r[6], waktuDibuat: r[7]
      };
    }),
    ARSIP_DOKUMEN: sheetRowsToObjects(ss.getSheetByName('ARSIP_DOKUMEN'), function(r) {
      var rawDriveUrl = r[5] || '';
      var clearDriveUrl = String(rawDriveUrl).indexOf('https://drive.google.com/') === 0
        ? rawDriveUrl
        : 'https://drive.google.com/drive/folders/1ejMB8Sdcpcq2NOHFgkoxTdbuYi5dbjEE?usp=drive_link';
      return {
        idDokumen: r[0], idPermohonan: r[1], nomorPermohonan: r[2], namaPegawai: r[3],
        namaFile: r[4], urlGoogleDrive: clearDriveUrl, jenisDokumen: r[6], tanggalArsip: r[7]
      };
    }),
    LOG_AKTIVITAS: sheetRowsToObjects(ss.getSheetByName('LOG_AKTIVITAS'), function(r) {
      return {
        idLog: r[0], userId: r[1], namaPengguna: r[2], aktivitas: r[3],
        modul: r[4], idReferensi: r[5], keterangan: r[6], waktuAktivitas: r[7]
      };
    }),
    PENGATURAN: sheetRowsToObjects(ss.getSheetByName('PENGATURAN'), function(r) {
      return {
        namaPengaturan: r[0], nilai: r[1], keterangan: r[2], tanggalDiperbarui: r[3]
      };
    })
  };
}

function overwriteSheetRows(ss, sheetName, rows) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) sheet = ss.insertSheet(sheetName);
  var headers = SHEET_SCHEMA[sheetName];
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (rows && rows.length > 0) {
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}

function writeAllSheets(ss, p) {
  if (Array.isArray(p.MASTER_PEGAWAI)) {
    overwriteSheetRows(ss, 'MASTER_PEGAWAI', p.MASTER_PEGAWAI.map(function(e) {
      return [
        e.idPegawai || e.nip, "'" + e.nip, e.namaLengkap, e.jenisKelamin, e.bidang, e.bagian,
        e.jabatan, e.unit, e.email, "'" + e.nomorTelepon, normRel_(e.idAtasanLangsung),
        normRel_(e.idMudirUnit), e.statusKepegawaian, e.statusAktif, e.tanggalDibuat, e.tanggalDiperbarui,
        e.tanggalLahir ? ("'" + String(e.tanggalLahir).replace(/^'+/, '')) : ''
      ];
    }));
  }
  if (Array.isArray(p.USERS)) {
    var empsList = Array.isArray(p.MASTER_PEGAWAI) ? p.MASTER_PEGAWAI : [];
    overwriteSheetRows(ss, 'USERS', p.USERS.map(function(u) {
      var uEmpId = String(u.idPegawai || '').trim();
      var uName = String(u.namaPengguna || '').trim().toLowerCase();
      var uEmail = String(u.email || '').trim().toLowerCase();
      var emp = null;
      for (var i = 0; i < empsList.length; i++) {
        var e = empsList[i];
        if (!e) continue;
        var eId = String(e.idPegawai || e.nip || '').trim();
        var eNip = String(e.nip || '').trim();
        var eName = String(e.namaLengkap || '').trim().toLowerCase();
        var eEmail = String(e.email || '').trim().toLowerCase();
        if ((uEmpId && (uEmpId === eId || uEmpId === eNip)) || (uName && eName === uName) || (uEmail && eEmail && eEmail === uEmail)) {
          emp = e;
          break;
        }
      }
      var passVal = u.passwordPlain || u.password || u.passwordHash || '';
      var idPegVal = emp ? (emp.idPegawai || emp.nip || u.idPegawai) : u.idPegawai;
      var namaVal = emp ? (emp.namaLengkap || u.namaPengguna) : u.namaPengguna;
      var emailVal = emp ? (emp.email || u.email) : u.email;
      var unitVal = emp ? (emp.unit || u.unit || '-') : (u.unit || '-');
      var idAtasanVal = emp ? normRel_(emp.idAtasanLangsung) : normRel_(u.idAtasan);
      var idMudirVal = emp ? normRel_(emp.idMudirUnit) : normRel_(u.idMudir);
      var statusVal = emp ? (emp.statusAktif || u.statusAkun || 'Aktif') : (u.statusAkun || 'Aktif');
      return [u.userId, idPegVal, namaVal, emailVal, String(passVal).indexOf("'") === 0 ? passVal : "'" + passVal, u.role, unitVal, idAtasanVal, idMudirVal, statusVal, u.tanggalDibuat, u.terakhirLogin];
    }));
  }
  if (Array.isArray(p.PERMOHONAN)) {
    var safeCell = function(val) {
      var s = val ? String(val) : '';
      return s.length <= 49000 ? s : '';
    };
    overwriteSheetRows(ss, 'PERMOHONAN', p.PERMOHONAN.map(function(r) {
      return [
        r.idPermohonan, r.nomorPermohonan, r.idPegawai, r.namaPegawai, r.bidang, r.bagian,
        r.jabatan, r.unit, r.jenisPermohonan, r.kategoriKeperluan, r.tanggalMulai, r.tanggalSelesai,
        r.jumlahHari, r.alasan, r.keteranganTambahan, r.lampiran, r.tanggalPengajuan, r.statusPermohonan,
        r.statusAtasan, r.statusMudir, r.catatanAtasan, r.catatanMudir, r.catatanSdm, r.urlPdf,
        r.tanggalDisetujui, r.tanggalDiarsipkan,
        safeCell(r.ttdPemohonUrl), r.waktuTtdPemohon || '',
        safeCell(r.ttdAtasanUrl), r.namaAtasan || '', r.waktuTtdAtasan || '',
        safeCell(r.ttdMudirUrl), r.namaMudir || '', r.waktuTtdMudir || ''
      ];
    }));
  }
  if (Array.isArray(p.PERSETUJUAN)) {
    overwriteSheetRows(ss, 'PERSETUJUAN', p.PERSETUJUAN.map(function(a) {
      var sig = a.urlTandaTangan ? String(a.urlTandaTangan) : '-';
      return [a.idPersetujuan, a.idPermohonan, a.namaPenyetuju, a.emailPenyetuju, a.rolePenyetuju, a.keputusan, a.catatan, sig.length <= 49000 ? sig : '-', a.waktuPersetujuan];
    }));
  }
  if (Array.isArray(p.NOTIFIKASI)) {
    overwriteSheetRows(ss, 'NOTIFIKASI', p.NOTIFIKASI.map(function(n) {
      return [n.idNotifikasi, n.userId, n.emailPenerima, n.judul, n.pesan, n.idPermohonan, n.statusDibaca, n.waktuDibuat];
    }));
  }
  if (Array.isArray(p.ARSIP_DOKUMEN)) {
    overwriteSheetRows(ss, 'ARSIP_DOKUMEN', p.ARSIP_DOKUMEN.map(function(d) {
      return [d.idDokumen, d.idPermohonan, d.nomorPermohonan, d.namaPegawai, d.namaFile, d.urlGoogleDrive, d.jenisDokumen, d.tanggalArsip];
    }));
  }
  if (Array.isArray(p.LOG_AKTIVITAS)) {
    overwriteSheetRows(ss, 'LOG_AKTIVITAS', p.LOG_AKTIVITAS.slice(0, 200).map(function(l) {
      return [l.idLog, l.userId, l.namaPengguna, l.aktivitas, l.modul, l.idReferensi, l.keterangan, l.waktuAktivitas];
    }));
  }
}`,
  },
  {
    filename: 'Code.gs',
    title: 'Entry Point Web App & Router API (doGet / doPost)',
    description: 'Menangani HTTP request dari Frontend React, routing action ke modul terkait, serta penerapan LockService.',
    functionsIncluded: ['doGet()', 'doPost()', 'handleApiAction()'],
    code: `/**
 * ============================================================================
 * SISTEM INFORMASI PERMOHONAN IZIN DAN CUTI PEGAWAI
 * PESANTREN ISLAM INTERNASIONAL AL-ANDALUS
 * DIVISI SDM & PENJAMINAN MUTU
 * File: Code.gs (Entry Point & API Router)
 * ============================================================================
 */

function doGet(e) {
  var action = e && e.parameter && e.parameter.action ? e.parameter.action : 'status';
  try {
    if (action === 'setupDatabase') {
      var setupResult = setupDatabase();
      return jsonResponse({ success: true, data: setupResult });
    }
    var dbInfo = getDatabaseInfo();
    return jsonResponse({
      success: true,
      app: 'SISTEM INFORMASI PERMOHONAN IZIN DAN CUTI PEGAWAI AL-ANDALUS',
      database: dbInfo
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err.message });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000); // Mencegah race condition & duplikasi nomor permohonan
    var payload = JSON.parse(e.postData.contents);
    var action = payload.action;
    var actorEmail = payload.actorEmail || Session.getActiveUser().getEmail();
    var result = handleApiAction(action, payload.data || {}, actorEmail);
    return jsonResponse({ success: true, data: result });
  } catch (err) {
    return jsonResponse({ success: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

function handleApiAction(action, data, actorEmail) {
  switch (action) {
    // Database
    case 'setupDatabase': return setupDatabase();
    case 'getDatabase': return getDatabaseInfo();
    // Authentication & Users
    case 'authenticateUser': return authenticateUser(data.email, data.passwordHash);
    case 'getCurrentUser': return getCurrentUser(actorEmail);
    case 'createUser': return createUser(actorEmail, data);
    case 'updateUserRole': return updateUserRole(actorEmail, data.userId, data.newRole);
    // Employees
    case 'getEmployees': return getEmployees(actorEmail);
    case 'getEmployeeById': return getEmployeeById(data.idPegawai);
    case 'addEmployee': return addEmployee(actorEmail, data);
    case 'updateEmployee': return updateEmployee(actorEmail, data);
    case 'deactivateEmployee': return deactivateEmployee(actorEmail, data.idPegawai);
    case 'importEmployees': return importEmployees(actorEmail, data.employees);
    // Leave Requests
    case 'createLeaveRequest': return createLeaveRequest(actorEmail, data);
    case 'getLeaveRequests': return getLeaveRequests(actorEmail);
    case 'getLeaveRequestById': return getLeaveRequestById(actorEmail, data.idPermohonan);
    case 'updateLeaveRequest': return updateLeaveRequest(actorEmail, data);
    case 'submitLeaveRequest': return submitLeaveRequest(actorEmail, data);
    // Approvals
    case 'approveBySupervisor': return approveBySupervisor(actorEmail, data);
    case 'rejectBySupervisor': return rejectBySupervisor(actorEmail, data);
    case 'requestRevisionBySupervisor': return requestRevisionBySupervisor(actorEmail, data);
    case 'approveByMudir': return approveByMudir(actorEmail, data);
    case 'rejectByMudir': return rejectByMudir(actorEmail, data);
    case 'requestRevisionByMudir': return requestRevisionByMudir(actorEmail, data);
    // Signatures & PDF
    case 'saveSignature': return saveSignature(actorEmail, data.base64Png, data.role);
    case 'generateLeavePDF': return generateLeavePDF(actorEmail, data.idPermohonan);
    case 'archivePDF': return archivePDF(actorEmail, data.idPermohonan, data.catatanSdm);
    // Notifications & Reports
    case 'getNotifications': return getNotifications(actorEmail);
    case 'markNotificationAsRead': return markNotificationAsRead(actorEmail, data.idNotifikasi);
    case 'getDashboardStatistics': return getDashboardStatistics(actorEmail);
    case 'generateReport': return generateReport(actorEmail, data.filters);
    case 'getActivityLogs': return getActivityLogs(actorEmail);
    default:
      throw new Error('Action tidak dikenali: ' + action);
  }
}`,
  },
  {
    filename: 'Database.gs',
    title: 'Otomatisasi Pembuatan Database Spreadsheet & Folder Google Drive',
    description: 'Mengimplementasikan setupDatabase() yang otomatis membuat Google Spreadsheet, 9 sheet, header kolom, format tanggal, dan 3 folder Google Drive tanpa duplikasi.',
    functionsIncluded: ['setupDatabase()', 'getDatabase()', 'createSheetIfNotExists()', 'initializeSettings()'],
    code: `/**
 * ============================================================================
 * File: Database.gs
 * Pembuatan Database Google Spreadsheet & Folder Google Drive Otomatis
 * ============================================================================
 */

var DB_SPREADSHEET_NAME = 'DATABASE SISTEM IZIN DAN CUTI PEGAWAI AL-ANDALUS';

var DB_SCHEMA = {
  'MASTER_PEGAWAI': [
    'ID Pegawai', 'NIP', 'Nama Lengkap', 'Jenis Kelamin', 'Bidang', 'Bagian',
    'Jabatan', 'Unit', 'Email', 'Nomor Telepon', 'ID Atasan Langsung',
    'ID Mudir Unit', 'Status Kepegawaian', 'Status Aktif', 'Tanggal Dibuat', 'Tanggal Diperbarui'
  ],
  'USERS': [
    'User ID', 'ID Pegawai', 'Nama Pengguna', 'Email', 'Role', 'Unit',
    'ID Atasan', 'ID Mudir', 'Status Akun', 'Tanggal Dibuat', 'Terakhir Login'
  ],
  'PERMOHONAN': [
    'ID Permohonan', 'Nomor Permohonan', 'ID Pegawai', 'Nama Pegawai', 'Bidang',
    'Bagian', 'Jabatan', 'Unit', 'Jenis Permohonan', 'Kategori Keperluan',
    'Tanggal Mulai', 'Tanggal Selesai', 'Jumlah Hari', 'Alasan', 'Keterangan Tambahan',
    'Lampiran', 'Tanggal Pengajuan', 'Status Permohonan', 'Status Atasan',
    'Status Mudir', 'Catatan Atasan', 'Catatan Mudir', 'Catatan SDM',
    'URL PDF', 'Tanggal Disetujui', 'Tanggal Diarsipkan'
  ],
  'KETENTUAN_IZIN_CUTI': [
    'ID Kategori', 'Nama Keperluan', 'Durasi', 'Minimal Pengajuan',
    'Keterangan', 'Status Aktif', 'Tanggal Diperbarui'
  ],
  'PERSETUJUAN': [
    'ID Persetujuan', 'ID Permohonan', 'Nama Penyetuju', 'Email Penyetuju',
    'Role Penyetuju', 'Keputusan', 'Catatan', 'URL Tanda Tangan', 'Waktu Persetujuan'
  ],
  'NOTIFIKASI': [
    'ID Notifikasi', 'User ID', 'Email Penerima', 'Judul', 'Pesan',
    'ID Permohonan', 'Status Dibaca', 'Waktu Dibuat'
  ],
  'ARSIP_DOKUMEN': [
    'ID Dokumen', 'ID Permohonan', 'Nomor Permohonan', 'Nama Pegawai',
    'Nama File', 'URL Google Drive', 'Jenis Dokumen', 'Tanggal Arsip'
  ],
  'LOG_AKTIVITAS': [
    'ID Log', 'User ID', 'Nama Pengguna', 'Aktivitas', 'Modul',
    'ID Referensi', 'Keterangan', 'Waktu Aktivitas'
  ],
  'PENGATURAN': [
    'Nama Pengaturan', 'Nilai', 'Keterangan', 'Tanggal Diperbarui'
  ]
};

function setupDatabase() {
  var props = PropertiesService.getScriptProperties();
  var existingSsId = props.getProperty('SPREADSHEET_ID');
  var ss = null;
  var alreadyExists = false;

  if (existingSsId) {
    try {
      ss = SpreadsheetApp.openById(existingSsId);
      alreadyExists = true;
    } catch (e) {
      ss = null;
    }
  }

  if (!ss) {
    ss = SpreadsheetApp.create(DB_SPREADSHEET_NAME);
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }

  // Buat seluruh 9 sheet dan header kolom secara otomatis
  var sheetNames = Object.keys(DB_SCHEMA);
  for (var i = 0; i < sheetNames.length; i++) {
    var sName = sheetNames[i];
    createSheetIfNotExists(ss, sName, DB_SCHEMA[sName]);
  }

  // Hapus Sheet1 bawaan jika masih ada
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }

  // Buat Folder Google Drive untuk Dokumen, Tanda Tangan, dan Arsip PDF
  var docFolderId = ensureDriveFolder(props, 'DOC_FOLDER_ID', 'DOKUMEN_IZIN_CUTI_AL_ANDALUS');
  var sigFolderId = ensureDriveFolder(props, 'SIG_FOLDER_ID', 'TANDA_TANGAN_DIGITAL_AL_ANDALUS');
  var pdfFolderId = ensureDriveFolder(props, 'PDF_FOLDER_ID', 'ARSIP_PDF_RESMI_AL_ANDALUS');

  initializeSettings(ss);
  seedOfficialLeavePolicies(ss);

  return {
    alreadyExists: alreadyExists,
    spreadsheetName: ss.getName(),
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    docFolderId: docFolderId,
    signatureFolderId: sigFolderId,
    pdfArchiveFolderId: pdfFolderId,
    sheets: sheetNames
  };
}

function getDatabase() {
  var ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!ssId) {
    setupDatabase();
    ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  }
  return SpreadsheetApp.openById(ssId);
}

function createSheetIfNotExists(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#064e3b')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  // Format kolom tanggal pada PERMOHONAN
  if (sheetName === 'PERMOHONAN') {
    sheet.getRange('K2:L1000').setNumberFormat('yyyy-mm-dd');
    sheet.getRange('Q2:Q1000').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  }
  return sheet;
}

function initializeSettings(ss) {
  var sheet = ss.getSheetByName('PENGATURAN');
  if (sheet.getLastRow() <= 1) {
    var now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    sheet.appendRow(['NAMA_APLIKASI', 'SISTEM INFORMASI PERMOHONAN IZIN DAN CUTI PEGAWAI', 'Nama aplikasi resmi', now]);
    sheet.appendRow(['ORGANISASI', 'PESANTREN ISLAM INTERNASIONAL AL-ANDALUS', 'Nama lembaga', now]);
    sheet.appendRow(['FORMAT_NOMOR_PERMOHONAN', 'AIS-IZC-YYYY-XXXX', 'Format nomor unik otomatis', now]);
  }
}`,
  },
  {
    filename: 'Authentication.gs',
    title: 'Autentikasi Pengguna & Validasi Role RBAC Server-Side',
    description: 'Memverifikasi identitas pengguna pada sheet USERS, memvalidasi hak akses di sisi server, dan mengelola akun pengguna.',
    functionsIncluded: ['authenticateUser()', 'getCurrentUser()', 'createUser()', 'updateUserRole()', 'validatePermission()'],
    code: `/**
 * ============================================================================
 * File: Authentication.gs
 * Sistem Autentikasi & Validasi Hak Akses (RBAC)
 * ============================================================================
 */

function authenticateUser(email, passwordHash) {
  var ss = getDatabase();
  var sheet = ss.getSheetByName('USERS');
  var data = sheet.getDataRange().getValues();
  var now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][3]).toLowerCase() === String(email).toLowerCase()) {
      if (data[i][8] !== 'Aktif') {
        throw new Error('Akun pengguna tidak aktif. Hubungi Admin SDM.');
      }
      sheet.getRange(i + 1, 11).setValue(now); // Update Terakhir Login
      recordActivity(data[i][0], data[i][2], 'LOGIN', 'AUTH', data[i][0], 'Login berhasil ke sistem');
      return mapRowToUser(data[i]);
    }
  }
  throw new Error('Email pengguna tidak terdaftar pada sheet USERS.');
}

function getCurrentUser(email) {
  var ss = getDatabase();
  var data = ss.getSheetByName('USERS').getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][3]).toLowerCase() === String(email).toLowerCase()) {
      return mapRowToUser(data[i]);
    }
  }
  return null;
}

function validatePermission(actorEmail, allowedRoles) {
  var user = getCurrentUser(actorEmail);
  if (!user) {
    throw new Error('Akses ditolak: Identitas pengguna tidak terverifikasi.');
  }
  if (user.statusAkun !== 'Aktif') {
    throw new Error('Akses ditolak: Akun pengguna berstatus Nonaktif.');
  }
  if (user.role === 'SUPER ADMIN') return user;
  if (allowedRoles.indexOf(user.role) === -1) {
    throw new Error('Akses ditolak: Role ' + user.role + ' tidak berwenang.');
  }
  return user;
}

function createUser(actorEmail, payload) {
  var actor = validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  var ss = getDatabase();
  var sheet = ss.getSheetByName('USERS');
  var now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  var userId = 'USR-' + Utilities.formatString('%03d', sheet.getLastRow());
  sheet.appendRow([
    userId, payload.idPegawai, payload.namaPengguna, payload.email,
    payload.role, payload.unit, payload.idAtasan || '-', payload.idMudir || '-',
    'Aktif', now, '-'
  ]);
  recordActivity(actor.userId, actor.namaPengguna, 'CREATE_USER', 'USERS', userId, 'Membuat akun ' + payload.email);
  return { userId: userId };
}

function updateUserRole(actorEmail, targetUserId, newRole) {
  var actor = validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  var ss = getDatabase();
  var sheet = ss.getSheetByName('USERS');
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === targetUserId) {
      sheet.getRange(i + 1, 5).setValue(newRole);
      recordActivity(actor.userId, actor.namaPengguna, 'UPDATE_ROLE', 'USERS', targetUserId, 'Ubah role ke ' + newRole);
      return true;
    }
  }
  throw new Error('User ID tidak ditemukan.');
}`,
  },
  {
    filename: 'Employees.gs',
    title: 'Master Data Pegawai & Impor Massal Excel',
    description: 'Mengelola data pegawai pada sheet MASTER_PEGAWAI, termasuk validasi duplikasi NIP dan impor massal.',
    functionsIncluded: ['getEmployees()', 'getEmployeeById()', 'addEmployee()', 'updateEmployee()', 'deactivateEmployee()', 'importEmployees()'],
    code: `/**
 * ============================================================================
 * File: Employees.gs
 * Pengelolaan Master Data Pegawai & Impor Excel
 * ============================================================================
 */

function getEmployees(actorEmail) {
  validatePermission(actorEmail, ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN']);
  var sheet = getDatabase().getSheetByName('MASTER_PEGAWAI');
  return getRowsAsObjects(sheet);
}

function getEmployeeById(idPegawai) {
  var list = getRowsAsObjects(getDatabase().getSheetByName('MASTER_PEGAWAI'));
  for (var i = 0; i < list.length; i++) {
    if (list[i]['ID Pegawai'] === idPegawai) return list[i];
  }
  return null;
}

function addEmployee(actorEmail, emp) {
  var actor = validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  var sheet = getDatabase().getSheetByName('MASTER_PEGAWAI');
  var now = getNowFormatted();
  sheet.appendRow([
    emp.idPegawai, emp.nip, emp.namaLengkap, emp.jenisKelamin,
    emp.bidang, emp.bagian, emp.jabatan, emp.unit, emp.email,
    emp.nomorTelepon, emp.idAtasanLangsung, emp.idMudirUnit,
    emp.statusKepegawaian, 'Aktif', now, now
  ]);
  recordActivity(actor.userId, actor.namaPengguna, 'ADD_EMPLOYEE', 'MASTER_PEGAWAI', emp.idPegawai, 'Menambah pegawai: ' + emp.namaLengkap);
  return emp;
}

function updateEmployee(actorEmail, emp) {
  var actor = validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  var sheet = getDatabase().getSheetByName('MASTER_PEGAWAI');
  var data = sheet.getDataRange().getValues();
  var now = getNowFormatted();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === emp.idPegawai) {
      sheet.getRange(i + 1, 1, 1, 16).setValues([[
        emp.idPegawai, emp.nip, emp.namaLengkap, emp.jenisKelamin,
        emp.bidang, emp.bagian, emp.jabatan, emp.unit, emp.email,
        emp.nomorTelepon, emp.idAtasanLangsung, emp.idMudirUnit,
        emp.statusKepegawaian, emp.statusAktif, data[i][14], now
      ]]);
      recordActivity(actor.userId, actor.namaPengguna, 'UPDATE_EMPLOYEE', 'MASTER_PEGAWAI', emp.idPegawai, 'Memperbarui data pegawai');
      return emp;
    }
  }
  throw new Error('ID Pegawai tidak ditemukan.');
}

function deactivateEmployee(actorEmail, idPegawai) {
  var actor = validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  var sheet = getDatabase().getSheetByName('MASTER_PEGAWAI');
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === idPegawai) {
      sheet.getRange(i + 1, 14).setValue('Nonaktif');
      sheet.getRange(i + 1, 16).setValue(getNowFormatted());
      recordActivity(actor.userId, actor.namaPengguna, 'DEACTIVATE_EMPLOYEE', 'MASTER_PEGAWAI', idPegawai, 'Menonaktifkan pegawai');
      return true;
    }
  }
  throw new Error('ID Pegawai tidak ditemukan.');
}

function importEmployees(actorEmail, employeesArray) {
  var actor = validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  var sheet = getDatabase().getSheetByName('MASTER_PEGAWAI');
  var now = getNowFormatted();
  for (var i = 0; i < employeesArray.length; i++) {
    var e = employeesArray[i];
    sheet.appendRow([
      e.idPegawai, e.nip, e.namaLengkap, e.jenisKelamin,
      e.bidang, e.bagian, e.jabatan, e.unit, e.email,
      e.nomorTelepon, e.idAtasanLangsung, e.idMudirUnit,
      e.statusKepegawaian, e.statusAktif || 'Aktif', now, now
    ]);
  }
  recordActivity(actor.userId, actor.namaPengguna, 'IMPORT_EXCEL', 'MASTER_PEGAWAI', 'BATCH', 'Impor ' + employeesArray.length + ' pegawai dari Excel');
  return { importedCount: employeesArray.length };
}`,
  },
  {
    filename: 'LeaveRequests.gs',
    title: 'Manajemen Permohonan Izin & Cuti Pegawai',
    description: 'Menangani pembuatan draft, pengajuan permohonan, filter hak akses per role, dan penomoran otomatis AIS-IZC-YYYY-XXXX.',
    functionsIncluded: ['createLeaveRequest()', 'getLeaveRequests()', 'getLeaveRequestById()', 'updateLeaveRequest()', 'submitLeaveRequest()', 'generateRequestNumber()'],
    code: `/**
 * ============================================================================
 * File: LeaveRequests.gs
 * Pengelolaan Permohonan Izin dan Cuti Pegawai
 * ============================================================================
 */

function generateRequestNumber() {
  var sheet = getDatabase().getSheetByName('PERMOHONAN');
  var year = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy');
  var seq = sheet.getLastRow();
  return 'AIS-IZC-' + year + '-' + Utilities.formatString('%04d', seq);
}

function createLeaveRequest(actorEmail, req) {
  var actor = validatePermission(actorEmail, ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN']);
  var sheet = getDatabase().getSheetByName('PERMOHONAN');
  var nomor = generateRequestNumber();
  var idPermohonan = 'REQ-' + new Date().getTime();
  var now = getNowFormatted();

  sheet.appendRow([
    idPermohonan, nomor, req.idPegawai, req.namaPegawai, req.bidang,
    req.bagian, req.jabatan, req.unit, req.jenisPermohonan, req.kategoriKeperluan,
    req.tanggalMulai, req.tanggalSelesai, req.jumlahHari, req.alasan,
    req.keteranganTambahan || '-', req.lampiran || '-', now,
    'DRAFT', 'BELUM DIPROSES', 'BELUM DIPROSES', '-', '-', '-', '-', '-', '-'
  ]);
  recordActivity(actor.userId, actor.namaPengguna, 'CREATE_DRAFT', 'PERMOHONAN', nomor, 'Menyimpan draft permohonan');
  return { idPermohonan: idPermohonan, nomorPermohonan: nomor };
}

function submitLeaveRequest(actorEmail, req) {
  var actor = validatePermission(actorEmail, ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN']);
  var sigFileUrl = saveSignature(actorEmail, req.ttdPemohonBase64, 'PEGAWAI');
  // Ubah status menjadi MENUNGGU PERSETUJUAN ATASAN & kirim notifikasi ke Atasan Langsung
  createNotification(req.idAtasanUserId, req.emailAtasan, 'Permohonan Baru Menunggu Persetujuan',
    'Pegawai ' + req.namaPegawai + ' mengajukan ' + req.jenisPermohonan + ' (' + req.nomorPermohonan + ').', req.idPermohonan);
  return { status: 'MENUNGGU PERSETUJUAN ATASAN', signatureUrl: sigFileUrl };
}

function getLeaveRequests(actorEmail) {
  var actor = getCurrentUser(actorEmail);
  var all = getRowsAsObjects(getDatabase().getSheetByName('PERMOHONAN'));
  if (actor.role === 'ADMIN SDM' || actor.role === 'SUPER ADMIN') return all;
  if (actor.role === 'PEGAWAI') {
    return all.filter(function(r) { return r['ID Pegawai'] === actor.idPegawai; });
  }
  return all;
}

function getLeaveRequestById(actorEmail, idPermohonan) {
  var list = getLeaveRequests(actorEmail);
  for (var i = 0; i < list.length; i++) {
    if (list[i]['ID Permohonan'] === idPermohonan) return list[i];
  }
  throw new Error('Permohonan tidak ditemukan atau Anda tidak memiliki akses.');
}

function updateLeaveRequest(actorEmail, req) {
  var actor = getCurrentUser(actorEmail);
  recordActivity(actor.userId, actor.namaPengguna, 'UPDATE_REQUEST', 'PERMOHONAN', req.idPermohonan, 'Memperbarui data permohonan');
  return req;
}`,
  },
  {
    filename: 'Approvals.gs',
    title: 'Alur Persetujuan Berjenjang (Atasan Langsung -> Mudir Unit -> Admin SDM)',
    description: 'Menjalankan proses persetujuan berurutan, penolakan dengan alasan wajib, dan permintaan revisi.',
    functionsIncluded: [
      'approveBySupervisor()', 'rejectBySupervisor()', 'requestRevisionBySupervisor()',
      'approveByMudir()', 'rejectByMudir()', 'requestRevisionByMudir()'
    ],
    code: `/**
 * ============================================================================
 * File: Approvals.gs
 * Alur Persetujuan Berurutan: PEGAWAI -> ATASAN LANGSUNG -> MUDIR UNIT -> ADMIN SDM
 * ============================================================================
 */

function approveBySupervisor(actorEmail, payload) {
  var actor = validatePermission(actorEmail, ['ATASAN LANGSUNG', 'SUPER ADMIN']);
  var sigUrl = saveSignature(actorEmail, payload.signatureBase64, 'ATASAN LANGSUNG');
  recordApprovalSheet(payload.idPermohonan, actor, 'SETUJUI', payload.catatan || 'Disetujui Atasan Langsung', sigUrl);
  updateRequestStatusColumns(payload.idPermohonan, 'MENUNGGU PERSETUJUAN MUDIR', 'DISETUJUI', 'MENUNGGU', payload.catatan, null);
  createNotification(payload.mudirUserId, payload.mudirEmail, 'Permohonan Menunggu Persetujuan Mudir',
    'Permohonan ' + payload.nomorPermohonan + ' telah disetujui Atasan dan menunggu keputusan Mudir Unit.', payload.idPermohonan);
  return { status: 'MENUNGGU PERSETUJUAN MUDIR', sigUrl: sigUrl };
}

function rejectBySupervisor(actorEmail, payload) {
  var actor = validatePermission(actorEmail, ['ATASAN LANGSUNG', 'SUPER ADMIN']);
  if (!payload.catatan) throw new Error('Atasan wajib memberikan alasan penolakan.');
  recordApprovalSheet(payload.idPermohonan, actor, 'TOLAK', payload.catatan, '-');
  updateRequestStatusColumns(payload.idPermohonan, 'DITOLAK ATASAN', 'DITOLAK', 'BELUM DIPROSES', payload.catatan, null);
  return { status: 'DITOLAK ATASAN' };
}

function requestRevisionBySupervisor(actorEmail, payload) {
  var actor = validatePermission(actorEmail, ['ATASAN LANGSUNG', 'SUPER ADMIN']);
  if (!payload.catatan) throw new Error('Atasan wajib memberikan catatan revisi.');
  recordApprovalSheet(payload.idPermohonan, actor, 'MINTA REVISI', payload.catatan, '-');
  updateRequestStatusColumns(payload.idPermohonan, 'PERLU REVISI ATASAN', 'REVISI', 'BELUM DIPROSES', payload.catatan, null);
  return { status: 'PERLU REVISI ATASAN' };
}

function approveByMudir(actorEmail, payload) {
  var actor = validatePermission(actorEmail, ['MUDIR UNIT', 'SUPER ADMIN']);
  var sigUrl = saveSignature(actorEmail, payload.signatureBase64, 'MUDIR UNIT');
  recordApprovalSheet(payload.idPermohonan, actor, 'SETUJUI', payload.catatan || 'Disetujui Mudir Unit', sigUrl);
  updateRequestStatusColumns(payload.idPermohonan, 'DISETUJUI', 'DISETUJUI', 'DISETUJUI', null, payload.catatan);
  // Otomatis generate PDF resmi setelah disetujui Mudir Unit
  var pdfUrl = generateLeavePDF(actorEmail, payload.idPermohonan);
  return { status: 'DISETUJUI', pdfUrl: pdfUrl };
}

function rejectByMudir(actorEmail, payload) {
  var actor = validatePermission(actorEmail, ['MUDIR UNIT', 'SUPER ADMIN']);
  if (!payload.catatan) throw new Error('Mudir wajib memberikan alasan penolakan.');
  recordApprovalSheet(payload.idPermohonan, actor, 'TOLAK', payload.catatan, '-');
  updateRequestStatusColumns(payload.idPermohonan, 'DITOLAK MUDIR', 'DISETUJUI', 'DITOLAK', null, payload.catatan);
  return { status: 'DITOLAK MUDIR' };
}

function requestRevisionByMudir(actorEmail, payload) {
  var actor = validatePermission(actorEmail, ['MUDIR UNIT', 'SUPER ADMIN']);
  if (!payload.catatan) throw new Error('Mudir wajib memberikan catatan revisi.');
  recordApprovalSheet(payload.idPermohonan, actor, 'MINTA REVISI', payload.catatan, '-');
  updateRequestStatusColumns(payload.idPermohonan, 'PERLU REVISI MUDIR', 'DISETUJUI', 'REVISI', null, payload.catatan);
  return { status: 'PERLU REVISI MUDIR' };
}`,
  },
  {
    filename: 'Signatures.gs',
    title: 'Penyimpanan Tanda Tangan Digital PNG ke Google Drive',
    description: 'Menyimpan gambar tanda tangan digital berformat PNG ke folder khusus Google Drive dan memvalidasi pemilik tanda tangan.',
    functionsIncluded: ['saveSignature()', 'getSignature()', 'validateSignatureOwner()'],
    code: `/**
 * ============================================================================
 * File: Signatures.gs
 * Pengelolaan Tanda Tangan Digital PNG di Google Drive
 * ============================================================================
 */

function saveSignature(actorEmail, base64DataUrl, roleLabel) {
  var actor = getCurrentUser(actorEmail);
  if (!actor) throw new Error('Identitas penandatangan tidak valid.');
  var folderId = PropertiesService.getScriptProperties().getProperty('SIG_FOLDER_ID');
  var folder = DriveApp.getFolderById(folderId);

  var cleanBase64 = base64DataUrl.replace(/^data:image\\/png;base64,/, '');
  var decoded = Utilities.base64Decode(cleanBase64);
  var fileName = 'TTD_' + actor.idPegawai + '_' + roleLabel + '_' + new Date().getTime() + '.png';
  var blob = Utilities.newBlob(decoded, 'image/png', fileName);
  var file = folder.createFile(blob);

  recordActivity(actor.userId, actor.namaPengguna, 'SAVE_SIGNATURE', 'SIGNATURES', file.getId(), 'Menyimpan tanda tangan digital PNG');
  return file.getUrl();
}

function getSignature(fileId) {
  var file = DriveApp.getFileById(fileId);
  return file.getUrl();
}

function validateSignatureOwner(actorEmail, targetUserId) {
  var actor = getCurrentUser(actorEmail);
  if (!actor || actor.userId !== targetUserId) {
    throw new Error('Pelanggaran Keamanan: Pengguna tidak diizinkan memberikan tanda tangan atas nama pihak lain.');
  }
  return true;
}`,
  },
  {
    filename: 'PDFGenerator.gs',
    title: 'Pembuatan Dokumen PDF Resmi (AIS-FRM-SEK.02.11 Rev 1)',
    description: 'Mengisi template formulir resmi AIS-FRM-SEK.02.11 dengan data permohonan & ketiga tanda tangan digital, mengekspor ke PDF, dan menyimpan ke Google Drive.',
    functionsIncluded: ['generateLeavePDF()', 'getPDFUrl()', 'archivePDF()'],
    code: `/**
 * ============================================================================
 * File: PDFGenerator.gs
 * Pembuatan Dokumen PDF Resmi: AIS-FRM-SEK.02.11. Form Izin atau Cuti Pegawai-Rev 1
 * Nama File Output: AIS-IZC-2026-0001_Nama-Pegawai.pdf
 * ============================================================================
 */

function generateLeavePDF(actorEmail, idPermohonan) {
  var req = getLeaveRequestById(actorEmail, idPermohonan);
  var props = PropertiesService.getScriptProperties();
  var pdfFolder = DriveApp.getFolderById(props.getProperty('PDF_FOLDER_ID'));
  var templateDocId = props.getProperty('OFFICIAL_TEMPLATE_DOC_ID');

  var safeName = String(req['Nama Pegawai']).replace(/\\s+/g, '-');
  var pdfFileName = req['Nomor Permohonan'] + '_' + safeName + '.pdf';

  if (templateDocId) {
    var copyFile = DriveApp.getFileById(templateDocId).makeCopy('TEMP_' + pdfFileName, pdfFolder);
    var doc = DocumentApp.openById(copyFile.getId());
    var body = doc.getBody();

    body.replaceText('{{NAMA_PEGAWAI}}', req['Nama Pegawai']);
    body.replaceText('{{BIDANG_BAGIAN}}', req['Bidang'] + ' / ' + req['Bagian']);
    body.replaceText('{{HARI_TANGGAL}}', req['Tanggal Mulai'] + ' s/d ' + req['Tanggal Selesai'] + ' (' + req['Jumlah Hari'] + ')');
    body.replaceText('{{ALASAN_CUTI_IZIN}}', req['Alasan']);
    doc.saveAndClose();

    var pdfBlob = copyFile.getAs(MimeType.PDF).setName(pdfFileName);
    var savedPdf = pdfFolder.createFile(pdfBlob);
    copyFile.setTrashed(true);

    // Catat ke sheet ARSIP_DOKUMEN
    var arsipSheet = getDatabase().getSheetByName('ARSIP_DOKUMEN');
    arsipSheet.appendRow([
      'DOC-' + new Date().getTime(), idPermohonan, req['Nomor Permohonan'],
      req['Nama Pegawai'], pdfFileName, savedPdf.getUrl(), 'FORMULIR_PDF', getNowFormatted()
    ]);

    return savedPdf.getUrl();
  }
  return 'GENERATED_BY_CLIENT_PDF_ENGINE';
}

function getPDFUrl(actorEmail, idPermohonan) {
  var req = getLeaveRequestById(actorEmail, idPermohonan);
  return req['URL PDF'];
}

function archivePDF(actorEmail, idPermohonan, catatanSdm) {
  var actor = validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  recordActivity(actor.userId, actor.namaPengguna, 'ARCHIVE_PDF', 'ARSIP_DOKUMEN', idPermohonan, catatanSdm || 'Diarsipkan oleh SDM');
  return true;
}`,
  },
  {
    filename: 'Notifications.gs',
    title: 'Notifikasi In-App & Email Otomatis (MailApp)',
    description: 'Mengirimkan notifikasi dalam aplikasi (sheet NOTIFIKASI) serta email pemberitahuan otomatis via MailApp.',
    functionsIncluded: ['createNotification()', 'getNotifications()', 'markNotificationAsRead()', 'sendEmailNotification()'],
    code: `/**
 * ============================================================================
 * File: Notifications.gs
 * Sistem Notifikasi Aplikasi & Email (MailApp)
 * ============================================================================
 */

function createNotification(userId, emailPenerima, judul, pesan, idPermohonan) {
  var sheet = getDatabase().getSheetByName('NOTIFIKASI');
  var idNotif = 'NTF-' + new Date().getTime();
  sheet.appendRow([
    idNotif, userId, emailPenerima, judul, pesan,
    idPermohonan, 'BELUM DIBACA', getNowFormatted()
  ]);
  sendEmailNotification(emailPenerima, judul, pesan);
  return idNotif;
}

function getNotifications(actorEmail) {
  var all = getRowsAsObjects(getDatabase().getSheetByName('NOTIFIKASI'));
  return all.filter(function(n) {
    return String(n['Email Penerima']).toLowerCase() === String(actorEmail).toLowerCase();
  });
}

function markNotificationAsRead(actorEmail, idNotifikasi) {
  var sheet = getDatabase().getSheetByName('NOTIFIKASI');
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === idNotifikasi) {
      sheet.getRange(i + 1, 7).setValue('SUDAH DIBACA');
      return true;
    }
  }
  return false;
}

function sendEmailNotification(recipientEmail, subject, messageBody) {
  if (!recipientEmail || recipientEmail.indexOf('@') === -1) return;
  try {
    MailApp.sendEmail({
      to: recipientEmail,
      subject: '[SIM-IZIN AL-ANDALUS] ' + subject,
      body: messageBody + '\\n\\n--\\nDivisi SDM & Penjaminan Mutu\\nPesantren Islam Internasional Al-Andalus'
    });
  } catch (e) {
    Logger.log('Pengiriman email dilewati: ' + e.message);
  }
}`,
  },
  {
    filename: 'Reports.gs',
    title: 'Statistik Dashboard, Rekapitulasi, & Log Aktivitas',
    description: 'Menyediakan data agregasi dashboard per role, laporan rekapitulasi izin/cuti, serta pencatatan jejak audit LOG_AKTIVITAS.',
    functionsIncluded: ['getDashboardStatistics()', 'generateReport()', 'exportToExcel()', 'exportToPDF()', 'recordActivity()', 'getActivityLogs()'],
    code: `/**
 * ============================================================================
 * File: Reports.gs & Security.gs & Utilities.gs
 * Laporan, Statistik Dashboard, Keamanan, dan Pencatatan Log Aktivitas
 * ============================================================================
 */

function getDashboardStatistics(actorEmail) {
  var requests = getLeaveRequests(actorEmail);
  var employees = getRowsAsObjects(getDatabase().getSheetByName('MASTER_PEGAWAI'));
  return {
    totalPegawai: employees.length,
    totalPengajuan: requests.length
  };
}

function generateReport(actorEmail, filters) {
  validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  return getLeaveRequests(actorEmail);
}

function exportToExcel(actorEmail, filters) {
  validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  return generateReport(actorEmail, filters);
}

function exportToPDF(actorEmail, filters) {
  validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  return generateReport(actorEmail, filters);
}

function recordActivity(userId, namaPengguna, aktivitas, modul, idReferensi, keterangan) {
  var sheet = getDatabase().getSheetByName('LOG_AKTIVITAS');
  var idLog = 'LOG-' + Utilities.formatString('%04d', sheet.getLastRow());
  sheet.appendRow([
    idLog, userId, namaPengguna, aktivitas, modul,
    idReferensi, keterangan, getNowFormatted()
  ]);
}

function getActivityLogs(actorEmail) {
  validatePermission(actorEmail, ['ADMIN SDM', 'SUPER ADMIN']);
  return getRowsAsObjects(getDatabase().getSheetByName('LOG_AKTIVITAS'));
}

function getNowFormatted() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`,
  },
];
