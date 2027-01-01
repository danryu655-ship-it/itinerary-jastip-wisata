// Liburan Seru — Jastip (Google Apps Script)
// Tempel kode ini di Extensions > Apps Script pada spreadsheet
// "Liburan Seru - Jastip", lalu Deploy > New deployment > Web app:
//   Execute as: Me
//   Who has access: Anyone
// Salin URL /exec hasil deploy dan kirim ke Rias.

var SHEET_NAME = 'Pesanan';
var MAX_ACTIVE_PER_PHONE = 3;
var MAX_ITEMS = 10;

var ADMIN_KEY = 'GANTI_KUNCI_RAHASIA'; // kunci sinkron APK, jangan commit nilai aslinya

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'list') {
    if (!ADMIN_KEY || p.key !== ADMIN_KEY) return json_({ ok: false, error: 'key' });
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    var values = sheet.getDataRange().getValues();
    var orders = [];
    for (var r = 1; r < values.length; r++) {
      if (!values[r][0]) continue;
      if (String(values[r][8] || '') === 'Batal') continue;
      orders.push({
        kode: String(values[r][0]), nama: String(values[r][2] || ''),
        telepon: String(values[r][3] || ''), barang: String(values[r][4] || ''),
        budget: Number(values[r][5]) || 0, total: Number(values[r][6]) || 0,
        dp: Number(values[r][7]) || 0, status: String(values[r][8] || ''),
        statusBayar: String(values[r][9] || '')
      });
    }
    return json_({ ok: true, orders: orders });
  }
  if (p.action === 'cancel') {
    if (!ADMIN_KEY || p.key !== ADMIN_KEY) return json_({ ok: false, error: 'key' });
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    var vals = sh.getDataRange().getValues();
    var changed = 0;
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][0]) === String(p.code || '') &&
          (!p.item || String(vals[i][4] || '') === String(p.item))) {
        sh.getRange(i + 1, 9).setValue('Batal');
        changed++;
      }
    }
    return json_({ ok: true, changed: changed });
  }
  return json_({ ok: true, service: 'liburan-seru-jastip' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (data.hp) return json_({ ok: false, error: 'spam' }); // honeypot

    var name = String(data.name || '').trim().slice(0, 80);
    var phone = String(data.phone || '').replace(/[^\d+]/g, '').slice(0, 20);
    var items = (data.items || []).slice(0, MAX_ITEMS).map(function (it) {
      return {
        n: String((it && it.n) || '').trim().slice(0, 160),
        b: Math.max(0, Math.round(Number((it && it.b) || 0)))
      };
    }).filter(function (it) { return it.n; });

    if (!name || phone.replace(/\D/g, '').length < 9 || !items.length) {
      return json_({ ok: false, error: 'invalid' });
    }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    var values = sheet.getDataRange().getValues();
    var activeCodes = {};
    var usedCodes = {};
    for (var r = 1; r < values.length; r++) {
      var kode = String(values[r][0] || '');
      if (kode) usedCodes[kode] = true;
      var rowPhone = String(values[r][3] || '').replace(/[^\d+]/g, '');
      var status = String(values[r][8] || '');
      if (rowPhone === phone && kode && status !== 'Selesai' && status !== 'Batal') {
        activeCodes[kode] = true;
      }
    }
    if (Object.keys(activeCodes).length >= MAX_ACTIVE_PER_PHONE) {
      return json_({ ok: false, error: 'limit', max: MAX_ACTIVE_PER_PHONE });
    }

    var code = makeCode_(usedCodes);
    var total = items.reduce(function (a, it) { return a + it.b; }, 0);
    var dp = Math.round(total / 2);
    var now = new Date();
    var rows = items.map(function (it) {
      return [code, now, name, phone, it.n, it.b, total, dp,
              'Baru', 'Belum Bayar', '', 'website'];
    });
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 12).setValues(rows);

    return json_({ ok: true, code: code, total: total, dp: dp });
  } catch (err) {
    return json_({ ok: false, error: 'server' });
  } finally {
    lock.releaseLock();
  }
}

function makeCode_(used) {
  var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var d = new Date();
  var pad = function (x) { return String(x).padStart(2, '0'); };
  var prefix = 'JS-' + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + '-';
  for (var tries = 0; tries < 50; tries++) {
    var c = '';
    for (var i = 0; i < 4; i++) c += chars[Math.floor(Math.random() * chars.length)];
    if (!used[prefix + c]) return prefix + c;
  }
  return prefix + Date.now().toString(36).toUpperCase().slice(-4);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
