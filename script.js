'use strict';
(function (root) {
  /* ========== Konstanta & data awal ========== */
  var KEYS = { menu: 'pw_menu', tx: 'pw_tx', settings: 'pw_settings' };
  var DEFAULT_SETTINGS = {
    minMargin: 40, qrisFee: 0.7, monthlyTarget: 8000000, fixedCosts: 14000000,
    memberDiscount: 10, bundleDiscount: 3000, dailyOrders: 80, cancelRate: 20, daysPerMonth: 30
  };
  var SETTINGS_SPEC = [
    { key: 'minMargin', label: 'Target margin minimum', min: 0, max: 95 },
    { key: 'qrisFee', label: 'Biaya QRIS', min: 0, max: 20 },
    { key: 'monthlyTarget', label: 'Target laba bulanan', min: 0, max: 1e12 },
    { key: 'fixedCosts', label: 'Biaya tetap bulanan', min: 0, max: 1e12 },
    { key: 'memberDiscount', label: 'Diskon member', min: 0, max: 100 },
    { key: 'bundleDiscount', label: 'Diskon paket', min: 0, max: 1e7 },
    { key: 'dailyOrders', label: 'Pesanan per hari', min: 1, max: 100000, int: true },
    { key: 'cancelRate', label: 'Persentase batal', min: 0, max: 95 },
    { key: 'daysPerMonth', label: 'Hari operasional', min: 1, max: 31, int: true }
  ];
  var SEED_MENU = [
    ['Kopi Susu Gula Aren', 'Drink', 18000, 7000, 60], ['Americano', 'Drink', 15000, 4000, 30],
    ['Latte', 'Drink', 22000, 9000, 30], ['Teh Tarik', 'Drink', 14000, 4500, 30],
    ['Matcha Latte', 'Drink', 24000, 12000, 20], ['Coklat Panas atau Dingin', 'Drink', 20000, 8500, 20],
    ['Roti Bakar Coklat Keju', 'Food', 16000, 7500, 25], ['Kentang Goreng', 'Food', 15000, 6000, 25],
    ['Mie Instan Telur', 'Food', 17000, 9500, 25], ['Nasi Ayam Geprek', 'Food', 20000, 13000, 30]
  ];
  var CAT_LABEL = { Drink: 'Minuman', Food: 'Makanan' };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var EPS = 1e-9;

  function seedMenu() {
    return SEED_MENU.map(function (r, i) { return { id: 'p' + (i + 1), name: r[0], category: r[1], price: r[2], hpp: r[3], stock: r[4] }; });
  }

  /* ========== Fungsi hitung (murni) ========== */
  function qrisFeeOf(price, ratePct) { return price * ratePct / 100; }
  function unitProfit(price, hpp, ratePct) { return price - hpp - qrisFeeOf(price, ratePct); }
  function marginPct(price, profit) { return price > 0 ? profit / price * 100 : 0; }
  function meetsTarget(margin, target) { return margin + EPS >= target; }
  function minPrice(hpp, ratePct, targetPct) {
    var d = 1 - ratePct / 100 - targetPct / 100;
    if (d <= EPS) return null;
    if (hpp <= 0) return 0;
    return Math.ceil(hpp / d / 500 - EPS) * 500;
  }
  function calcCart(lines, o) {
    var s = o.settings, subtotal = 0, cogs = 0, drinkSub = 0, hasDrink = false, hasFood = false, units = 0;
    lines.forEach(function (l) {
      var t = l.price * l.qty;
      subtotal += t; cogs += l.hpp * l.qty; units += l.qty;
      if (l.category === 'Drink') { drinkSub += t; hasDrink = true; } else { hasFood = true; }
    });
    var memberDisc = o.member ? Math.round(drinkSub * s.memberDiscount / 100) : 0;
    var bundleDisc = (hasDrink && hasFood) ? s.bundleDiscount : 0;
    var discount = 0, discountType = 'none';
    if (memberDisc > 0 && memberDisc >= bundleDisc) { discount = memberDisc; discountType = 'member'; }
    else if (bundleDisc > 0) { discount = bundleDisc; discountType = 'bundle'; }
    discount = Math.min(discount, subtotal);
    var revenue = subtotal - discount;
    var qrisFee = o.payment === 'qris' ? Math.round(revenue * s.qrisFee / 100) : 0;
    var profit = revenue - cogs - qrisFee;
    var margin = revenue > 0 ? profit / revenue * 100 : 0;
    var requiresApproval = lines.length > 0 && (revenue <= 0 || margin < s.minMargin - EPS);
    return {
      subtotal: subtotal, discount: discount, discountType: discountType, memberDisc: memberDisc, bundleDisc: bundleDisc,
      qrisFee: qrisFee, revenue: revenue, cogs: cogs, profit: profit, margin: margin, units: units, requiresApproval: requiresApproval
    };
  }
  function dailyTarget(s) { return Math.round((s.monthlyTarget + s.fixedCosts) / s.daysPerMonth); }

  /* ========== Format ========== */
  function rp(n) {
    n = Math.round(Number(n) || 0);
    var s = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-' : '') + 'Rp' + s;
  }
  function pct(n, d) { return (isFinite(n) ? n : 0).toFixed(d == null ? 1 : d).replace('.', ',') + '%'; }
  function pad(n) { return String(n).padStart(2, '0'); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmtStamp(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function fmtShort(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function parseNum(v) {
    if (v == null) return NaN;
    var s = String(v).trim().replace(',', '.');
    return s === '' ? NaN : Number(s);
  }
  function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ========== Validasi & sanitasi ========== */
  function validateSettingsInput(raw) {
    var out = {};
    for (var i = 0; i < SETTINGS_SPEC.length; i++) {
      var sp = SETTINGS_SPEC[i], n = parseNum(raw[sp.key]);
      if (!isFinite(n)) return { ok: false, error: sp.label + ' harus berupa angka.' };
      if (n < sp.min || n > sp.max) return { ok: false, error: sp.label + ' harus antara ' + sp.min + ' dan ' + sp.max + '.' };
      if (sp.int && !Number.isInteger(n)) return { ok: false, error: sp.label + ' harus bilangan bulat.' };
      out[sp.key] = n;
    }
    if (out.minMargin + out.qrisFee >= 100) return { ok: false, error: 'Target margin ditambah biaya QRIS harus di bawah 100%.' };
    return { ok: true, values: out };
  }
  function sanitizeSettings(raw) {
    var s = Object.assign({}, DEFAULT_SETTINGS);
    if (raw && typeof raw === 'object') {
      SETTINGS_SPEC.forEach(function (sp) {
        var n = typeof raw[sp.key] === 'number' ? raw[sp.key] : parseNum(raw[sp.key]);
        if (isFinite(n) && n >= sp.min && n <= sp.max && (!sp.int || Number.isInteger(n))) s[sp.key] = n;
      });
      if (s.minMargin + s.qrisFee >= 100) { s.minMargin = DEFAULT_SETTINGS.minMargin; s.qrisFee = DEFAULT_SETTINGS.qrisFee; }
    }
    return s;
  }
  function sanitizeMenu(raw) {
    if (!Array.isArray(raw)) return null;
    var seen = {}, out = [];
    raw.forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      var name = String(p.name == null ? '' : p.name).trim().slice(0, 60);
      var price = Number(p.price), hpp = Number(p.hpp), stock = Number(p.stock);
      if (!name || !isFinite(price) || price < 0 || !isFinite(hpp) || hpp < 0 || !isFinite(stock) || stock < 0) return;
      var id = typeof p.id === 'string' && p.id ? p.id : uid();
      while (seen[id]) id = uid();
      seen[id] = true;
      out.push({ id: id, name: name, category: p.category === 'Food' ? 'Food' : 'Drink', price: Math.round(price), hpp: Math.round(hpp), stock: Math.floor(stock) });
    });
    return out;
  }
  function sanitizeTx(raw) {
    if (!Array.isArray(raw)) return null;
    var out = [], seen = {};
    raw.forEach(function (t) {
      if (!t || typeof t !== 'object' || typeof t.id !== 'string' || seen[t.id]) return;
      var d = new Date(t.date);
      if (isNaN(d.getTime()) || !Array.isArray(t.items) || !t.items.length) return;
      var nums = ['subtotal', 'discount', 'qrisFee', 'revenue', 'cogs', 'profit', 'margin'];
      for (var i = 0; i < nums.length; i++) { if (!isFinite(Number(t[nums[i]]))) return; }
      var items = [];
      t.items.forEach(function (it) {
        if (!it || !it.name || !isFinite(Number(it.qty)) || Number(it.qty) <= 0) return;
        items.push({ id: String(it.id || ''), name: String(it.name), category: it.category === 'Food' ? 'Food' : 'Drink', price: Number(it.price) || 0, hpp: Number(it.hpp) || 0, qty: Math.floor(Number(it.qty)) });
      });
      if (!items.length) return;
      seen[t.id] = true;
      out.push({
        id: t.id, date: d.toISOString(), items: items, subtotal: Number(t.subtotal), discount: Number(t.discount),
        discountType: ['member', 'bundle', 'none'].indexOf(t.discountType) >= 0 ? t.discountType : 'none',
        qrisFee: Number(t.qrisFee), revenue: Number(t.revenue), cogs: Number(t.cogs), profit: Number(t.profit), margin: Number(t.margin),
        payment: t.payment === 'qris' ? 'qris' : 'cash', member: !!t.member, approved: !!t.approved
      });
    });
    return out;
  }
  function validateProduct(f, menu, editingId) {
    var name = String(f.name || '').trim();
    if (!name) return { ok: false, error: 'Nama produk wajib diisi.' };
    if (name.length > 60) return { ok: false, error: 'Nama produk maksimal 60 karakter.' };
    var dup = menu.some(function (p) { return p.id !== editingId && p.name.toLowerCase() === name.toLowerCase(); });
    if (dup) return { ok: false, error: 'Nama produk sudah ada di menu.' };
    var price = parseNum(f.price), hpp = parseNum(f.hpp), stock = parseNum(f.stock);
    if (!isFinite(price) || !Number.isInteger(price) || price < 1) return { ok: false, error: 'Harga jual harus bilangan bulat minimal Rp1.' };
    if (!isFinite(hpp) || !Number.isInteger(hpp) || hpp < 0) return { ok: false, error: 'HPP harus bilangan bulat, minimal 0.' };
    if (!isFinite(stock) || !Number.isInteger(stock) || stock < 0) return { ok: false, error: 'Stok harus bilangan bulat, minimal 0.' };
    return { ok: true, value: { name: name, category: f.category === 'Food' ? 'Food' : 'Drink', price: price, hpp: hpp, stock: stock } };
  }

  /* ========== Transaksi, rentang tanggal, CSV ========== */
  function txIdFor(date, taken) {
    var base = 'TRX-' + date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) + '-', n = 1;
    while (taken[base + String(n).padStart(4, '0')]) n++;
    var id = base + String(n).padStart(4, '0');
    taken[id] = true;
    return id;
  }
  function buildTx(lines, calc, o, date, taken) {
    return {
      id: txIdFor(date, taken), date: date.toISOString(),
      items: lines.map(function (l) { return { id: l.id, name: l.name, category: l.category, price: l.price, hpp: l.hpp, qty: l.qty }; }),
      subtotal: calc.subtotal, discount: calc.discount, discountType: calc.discountType, qrisFee: calc.qrisFee,
      revenue: calc.revenue, cogs: calc.cogs, profit: calc.profit, margin: calc.margin,
      payment: o.payment, member: !!o.member, approved: !!o.approved
    };
  }
  function rangeStart(range, now) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (range === 'today') return d;
    if (range === '7') { d.setDate(d.getDate() - 6); return d; }
    if (range === '30') { d.setDate(d.getDate() - 29); return d; }
    return null;
  }
  function filterTx(txs, range, now) {
    var start = rangeStart(range, now);
    return txs.filter(function (t) { var d = new Date(t.date); return !isNaN(d.getTime()) && (!start || d >= start) && d <= now; });
  }
  function summarize(txs) {
    var revenue = 0, profit = 0;
    txs.forEach(function (t) { revenue += t.revenue; profit += t.profit; });
    return { revenue: revenue, profit: profit, count: txs.length, avg: txs.length ? revenue / txs.length : 0, margin: revenue > 0 ? profit / revenue * 100 : 0 };
  }
  function qtyByProduct(txs) {
    var map = {};
    txs.forEach(function (t) {
      t.items.forEach(function (it) {
        var k = it.category + '|' + it.name;
        if (!map[k]) map[k] = { name: it.name, category: it.category, qty: 0 };
        map[k].qty += it.qty;
      });
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.qty - a.qty || a.name.localeCompare(b.name); });
  }
  function csvCell(v, isText) {
    var s = String(v == null ? '' : v);
    if (isText && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function buildCsv(txs) {
    var head = ['ID Transaksi', 'Tanggal', 'Produk', 'Jumlah', 'Subtotal', 'Diskon', 'Biaya QRIS', 'Pendapatan', 'Laba', 'Margin (%)', 'Metode Pembayaran'];
    var rows = [head.map(function (h) { return csvCell(h, false); }).join(',')];
    txs.slice().sort(function (a, b) { return new Date(a.date) - new Date(b.date); }).forEach(function (t) {
      rows.push([
        csvCell(t.id, true), csvCell(fmtStamp(new Date(t.date)), false),
        csvCell(t.items.map(function (i) { return i.name; }).join('; '), true),
        csvCell(t.items.map(function (i) { return i.qty; }).join('; '), false),
        Math.round(t.subtotal), Math.round(t.discount), Math.round(t.qrisFee), Math.round(t.revenue), Math.round(t.profit),
        t.margin.toFixed(2), t.payment === 'qris' ? 'QRIS' : 'Tunai'
      ].join(','));
    });
    return rows.join('\r\n');
  }
  function mulberry32(a) {
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function generateDemoTx(menu, settings, now, seed) {
    var rnd = mulberry32(seed || 20260101), list = [], taken = {};
    if (!menu.length) return list;
    for (var off = 29; off >= 0; off--) {
      var n = 5 + Math.floor(rnd() * 7);
      for (var k = 0; k < n; k++) {
        var date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - off, 7 + Math.floor(rnd() * 14), Math.floor(rnd() * 60), Math.floor(rnd() * 60));
        if (date > now) continue;
        var pool = menu.slice(), lines = [], cnt = 1 + Math.floor(rnd() * Math.min(3, menu.length));
        for (var j = 0; j < cnt; j++) {
          var p = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
          lines.push({ id: p.id, name: p.name, category: p.category, price: p.price, hpp: p.hpp, qty: 1 + Math.floor(rnd() * 2) });
        }
        var o = { payment: rnd() < 0.5 ? 'qris' : 'cash', member: rnd() < 0.25, settings: settings };
        var calc = calcCart(lines, o);
        o.approved = calc.requiresApproval;
        list.push({ date: date, lines: lines, calc: calc, o: o });
      }
    }
    list.sort(function (a, b) { return a.date - b.date; });
    return list.map(function (e) { return buildTx(e.lines, e.calc, e.o, e.date, taken); });
  }

  var api = {
    qrisFeeOf: qrisFeeOf, unitProfit: unitProfit, marginPct: marginPct, meetsTarget: meetsTarget, minPrice: minPrice, calcCart: calcCart,
    dailyTarget: dailyTarget, rp: rp, pct: pct, validateSettingsInput: validateSettingsInput, sanitizeSettings: sanitizeSettings,
    sanitizeMenu: sanitizeMenu, sanitizeTx: sanitizeTx, validateProduct: validateProduct, filterTx: filterTx, summarize: summarize,
    qtyByProduct: qtyByProduct, buildCsv: buildCsv, generateDemoTx: generateDemoTx, seedMenu: seedMenu, DEFAULT_SETTINGS: DEFAULT_SETTINGS, buildTx: buildTx
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ========== Penyimpanan ========== */
  var storageOk = true, memStore = {};
  try { localStorage.setItem('pw_test', '1'); localStorage.removeItem('pw_test'); } catch (e) { storageOk = false; }
  function sGet(k) { if (!storageOk) return memStore[k] == null ? null : memStore[k]; try { return localStorage.getItem(k); } catch (e) { storageOk = false; return memStore[k] || null; } }
  function sSet(k, v) { if (!storageOk) { memStore[k] = v; return; } try { localStorage.setItem(k, v); } catch (e) { storageOk = false; memStore[k] = v; showStorageBanner(); } }
  function sDel(k) { delete memStore[k]; try { localStorage.removeItem(k); } catch (e) { /* tidak ada tindakan */ } }
  function readJson(k) {
    var raw = sGet(k);
    if (raw == null) return { missing: true };
    try { return { value: JSON.parse(raw) }; } catch (e) { sSet(k + '_backup', raw); return { invalid: true }; }
  }

  /* ========== State ========== */
  var state = { menu: [], tx: [], settings: Object.assign({}, DEFAULT_SETTINGS), cart: {}, payment: 'cash', member: false, approved: false, range: 'today', simId: null, editingId: null };
  var $ = function (id) { return document.getElementById(id); };
  var VIEWS = ['dashboard', 'kasir', 'menu', 'simulator', 'laporan', 'pengaturan'];

  function loadAll() {
    var s = readJson(KEYS.settings);
    state.settings = sanitizeSettings(s.value);
    var m = readJson(KEYS.menu), menu = m.missing || m.invalid ? null : sanitizeMenu(m.value);
    if (menu === null) { state.menu = seedMenu(); saveMenu(); } else { state.menu = menu; }
    var t = readJson(KEYS.tx), tx = t.missing || t.invalid ? null : sanitizeTx(t.value);
    state.tx = tx === null ? [] : tx;
    if (tx === null && t.invalid) saveTx();
  }
  function saveMenu() { sSet(KEYS.menu, JSON.stringify(state.menu)); state.approved = false; }
  function saveTx() { sSet(KEYS.tx, JSON.stringify(state.tx)); }
  function saveSettings() { sSet(KEYS.settings, JSON.stringify(state.settings)); state.approved = false; }
  function showStorageBanner() { var b = $('storage-banner'); if (b) b.hidden = false; }

  /* ========== UI helpers ========== */
  function toast(msg, isErr) {
    var el = document.createElement('div');
    el.className = 'toast' + (isErr ? ' err' : '');
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }
  var confirmResolve = null;
  function closeConfirm(v) {
    var d = $('confirm-dialog');
    if (confirmResolve) { var r = confirmResolve; confirmResolve = null; r(v); }
    if (d.open) d.close();
  }
  function askConfirm(title, msg, yesLabel, danger) {
    return new Promise(function (resolve) {
      closeConfirm(false);
      confirmResolve = resolve;
      $('confirm-title').textContent = title;
      $('confirm-msg').textContent = msg;
      var y = $('confirm-yes');
      y.textContent = yesLabel || 'Ya, lanjutkan';
      y.className = 'btn ' + (danger ? 'danger' : 'primary');
      $('confirm-dialog').showModal();
    });
  }
  function setText(id, v) { $(id).textContent = v; }
  function showError(id, msg) { var el = $(id); el.textContent = msg || ''; el.hidden = !msg; }
  function getProduct(id) { for (var i = 0; i < state.menu.length; i++) if (state.menu[i].id === id) return state.menu[i]; return null; }
  function menuStats(p) {
    var fee = qrisFeeOf(p.price, state.settings.qrisFee), profit = p.price - p.hpp - fee, m = marginPct(p.price, profit);
    return { fee: fee, profit: profit, margin: m, ok: meetsTarget(m, state.settings.minMargin) };
  }

  /* ========== Navigasi ========== */
  function show(view) {
    if (VIEWS.indexOf(view) < 0) view = 'dashboard';
    VIEWS.forEach(function (v) { $('view-' + v).hidden = v !== view; });
    Array.prototype.forEach.call(document.querySelectorAll('.nav-btn'), function (b) {
      if (b.getAttribute('data-view') === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (location.hash !== '#' + view) { try { history.replaceState(null, '', '#' + view); } catch (e) { location.hash = view; } }
    window.scrollTo(0, 0);
    renderAll();
  }
  function renderAll() {
    renderDashboard(); renderPos(); renderMenu(); renderSimSelect(); renderReports();
  }

  /* ========== Dashboard ========== */
  function renderDashboard() {
    var now = new Date(), s = state.settings, today = summarize(filterTx(state.tx, 'today', now));
    setText('d-date', now.getDate() + ' ' + MONTHS[now.getMonth()] + ' ' + now.getFullYear());
    setText('st-revenue', rp(today.revenue));
    setText('st-profit', rp(today.profit));
    $('st-profit').classList.toggle('neg', today.profit < 0);
    setText('st-count', String(today.count));
    setText('st-monthly', rp(s.monthlyTarget));
    var daily = dailyTarget(s), need = s.monthlyTarget + s.fixedCosts;
    setText('st-monthly-sub', 'Laba kotor yang dibutuhkan: ' + rp(need) + ' (termasuk biaya tetap ' + rp(s.fixedCosts) + ')');
    setText('d-daily', rp(daily));
    var prog = daily > 0 ? Math.max(0, Math.min(100, today.profit / daily * 100)) : 0;
    $('d-progress-bar').style.width = prog + '%';
    $('d-progress').setAttribute('aria-valuenow', String(Math.round(prog)));
    setText('d-progress-text', daily > 0
      ? 'Laba hari ini ' + rp(today.profit) + ' dari target ' + rp(daily) + ' (' + pct(daily > 0 ? today.profit / daily * 100 : 0, 0) + ')' + (today.profit >= daily ? '. Target harian tercapai.' : '. Kurang ' + rp(daily - today.profit) + '.')
      : 'Target harian belum diatur.');
    var low = state.menu.filter(function (p) { return !menuStats(p).ok; });
    $('d-lowlist').innerHTML = low.length ? low.map(function (p) {
      var st = menuStats(p), mp = minPrice(p.hpp, s.qrisFee, s.minMargin);
      return '<div class="list-item"><div><strong>' + esc(p.name) + '</strong><small>Harga minimum ' + (mp == null ? '-' : rp(mp)) + '</small></div><span class="tag ' + (st.profit < 0 ? 'bad' : 'warn') + '">' + pct(st.margin) + '</span></div>';
    }).join('') : '<p class="empty">Semua produk memenuhi target margin ' + pct(s.minMargin, 0) + '.</p>';
    var recent = state.tx.slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); }).slice(0, 5);
    $('d-recent').innerHTML = recent.length ? recent.map(function (t) {
      return '<div class="list-item"><div><strong>' + esc(t.id) + '</strong><small>' + esc(fmtShort(new Date(t.date))) + ' · ' + (t.payment === 'qris' ? 'QRIS' : 'Tunai') + '</small></div><div style="text-align:right"><strong>' + rp(t.revenue) + '</strong><small class="' + (t.profit < 0 ? 'neg' : '') + '">Laba ' + rp(t.profit) + '</small></div></div>';
    }).join('') : '<p class="empty">Belum ada transaksi. Buka halaman Kasir untuk mencatat penjualan pertama.</p>';
    $('d-insights').innerHTML = buildInsights(now, today, daily, low).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
  }
  function buildInsights(now, today, daily, low) {
    var s = state.settings, out = [];
    if (!today.count) out.push('Belum ada transaksi hari ini. Target laba harian Anda ' + rp(daily) + '.');
    else if (today.profit >= daily) out.push('Target laba harian sudah tercapai (' + rp(today.profit) + ').');
    else out.push('Laba hari ini baru ' + pct(daily > 0 ? today.profit / daily * 100 : 0, 0) + ' dari target harian; masih kurang ' + rp(daily - today.profit) + '.');
    if (low.length) {
      var neg = low.filter(function (p) { return menuStats(p).profit < 0; });
      out.push(low.length + ' produk di bawah margin ' + pct(s.minMargin, 0) + ': ' + low.map(function (p) { return p.name; }).join(', ') + '. Pertimbangkan menaikkan harga atau menurunkan HPP di Simulator.');
      if (neg.length) out.push('Perhatian: ' + neg.map(function (p) { return p.name; }).join(', ') + ' dijual rugi (laba per item negatif).');
    } else if (state.menu.length) out.push('Semua produk memenuhi target margin.');
    var outStock = state.menu.filter(function (p) { return p.stock <= 5; });
    if (outStock.length) out.push('Stok menipis atau habis: ' + outStock.map(function (p) { return p.name + ' (' + p.stock + ')'; }).join(', ') + '.');
    var effective = Math.round(s.dailyOrders * (1 - s.cancelRate / 100));
    out.push('Dengan ' + s.dailyOrders + ' pesanan per hari dan sekitar ' + pct(s.cancelRate, 0) + ' batal karena antrean, estimasi pesanan jadi ' + effective + '. Dibutuhkan laba rata-rata ' + rp(effective > 0 ? daily / effective : 0) + ' per pesanan untuk mencapai target harian.');
    var m30 = summarize(filterTx(state.tx, '30', now));
    if (m30.count) out.push('Rata-rata laba per transaksi 30 hari terakhir: ' + rp(m30.profit / m30.count) + ' dengan margin ' + pct(m30.margin) + '.');
    var top = qtyByProduct(filterTx(state.tx, '7', now))[0];
    if (top) out.push('Produk terlaris 7 hari terakhir: ' + top.name + ' (' + top.qty + ' terjual).');
    return out;
  }

  /* ========== Kasir ========== */
  function cartLines() {
    var lines = [];
    Object.keys(state.cart).forEach(function (id) {
      var p = getProduct(id);
      if (!p || p.stock <= 0) { delete state.cart[id]; return; }
      var q = Math.min(state.cart[id], p.stock);
      state.cart[id] = q;
      lines.push({ id: p.id, name: p.name, category: p.category, price: p.price, hpp: p.hpp, qty: q, stock: p.stock });
    });
    return lines;
  }
  function renderPos() {
    var q = $('pos-search').value.trim().toLowerCase();
    var list = state.menu.filter(function (p) { return p.name.toLowerCase().indexOf(q) >= 0; });
    $('pos-grid').innerHTML = list.length ? list.map(function (p) {
      var out = p.stock <= 0;
      return '<button type="button" class="tile' + (out ? ' is-out' : '') + '" data-add="' + esc(p.id) + '"' + (out ? ' disabled' : '') + '><span class="t-name">' + esc(p.name) + '</span><span class="t-price">' + rp(p.price) + '</span><span class="t-stock">' + (out ? 'Stok habis' : 'Stok ' + p.stock) + '</span></button>';
    }).join('') : '<p class="empty">' + (state.menu.length ? 'Tidak ada produk yang cocok dengan pencarian.' : 'Menu kosong. Tambahkan produk di halaman Menu.') + '</p>';
    var lines = cartLines();
    $('cart-list').innerHTML = lines.length ? lines.map(function (l) {
      return '<div class="cart-line"><span class="c-name">' + esc(l.name) + '</span><strong style="text-align:right">' + rp(l.price * l.qty) + '</strong><span class="qty"><button type="button" data-dec="' + esc(l.id) + '" aria-label="Kurangi ' + esc(l.name) + '">−</button><span>' + l.qty + '</span><button type="button" data-inc="' + esc(l.id) + '" aria-label="Tambah ' + esc(l.name) + '">+</button></span><button type="button" class="rm" data-rm="' + esc(l.id) + '">Hapus</button></div>';
    }).join('') : '<p class="empty">Keranjang kosong. Pilih produk di sebelah kiri.</p>';
    setText('cart-count', String(lines.reduce(function (a, l) { return a + l.qty; }, 0)));
    $('btn-clear-cart').disabled = !lines.length;
    var calc = calcCart(lines, { payment: state.payment, member: state.member, settings: state.settings });
    setText('sum-subtotal', rp(calc.subtotal));
    setText('sum-discount-label', calc.discountType === 'member' ? 'Diskon member' : calc.discountType === 'bundle' ? 'Diskon paket' : 'Diskon');
    setText('sum-discount', calc.discount > 0 ? '-' + rp(calc.discount) : rp(0));
    setText('sum-fee', rp(calc.qrisFee));
    setText('sum-total', rp(calc.revenue));
    setText('sum-profit', rp(calc.profit));
    $('sum-profit').classList.toggle('neg', calc.profit < 0);
    setText('sum-margin', pct(calc.margin));
    var note = '';
    if (lines.length) {
      if (calc.memberDisc > 0 && calc.bundleDisc > 0) note = 'Diskon tidak digabung: diterapkan yang terbesar (' + (calc.discountType === 'member' ? 'member ' + rp(calc.memberDisc) + ' ≥ paket ' + rp(calc.bundleDisc) : 'paket ' + rp(calc.bundleDisc) + ' > member ' + rp(calc.memberDisc)) + ').';
      else if (state.member && calc.memberDisc === 0) note = 'Diskon member hanya berlaku untuk minuman.';
    }
    setText('discount-note', note);
    if (!calc.requiresApproval) state.approved = false;
    $('approval-box').hidden = !calc.requiresApproval;
    $('chk-approval').checked = state.approved;
    if (calc.requiresApproval) setText('approval-text', 'Peringatan: margin transaksi ' + pct(calc.margin) + ' di bawah target ' + pct(state.settings.minMargin, 0) + '. Transaksi ini memerlukan persetujuan Bu Maya sebelum disimpan.');
    $('btn-checkout').disabled = !lines.length || (calc.requiresApproval && !state.approved);
  }
  function addToCart(id) {
    var p = getProduct(id);
    if (!p) return;
    var cur = state.cart[id] || 0;
    if (p.stock <= 0) { toast(p.name + ' stok habis.', true); return; }
    if (cur + 1 > p.stock) { toast('Stok ' + p.name + ' hanya ' + p.stock + '.', true); return; }
    state.cart[id] = cur + 1; state.approved = false; renderPos();
  }
  function changeQty(id, delta) {
    var p = getProduct(id), cur = state.cart[id] || 0;
    if (!p) return;
    var next = cur + delta;
    if (next > p.stock) { toast('Stok ' + p.name + ' hanya ' + p.stock + '.', true); return; }
    if (next <= 0) delete state.cart[id]; else state.cart[id] = next;
    state.approved = false; renderPos();
  }
  function checkout() {
    var lines = cartLines();
    if (!lines.length) { toast('Keranjang masih kosong.', true); return; }
    for (var i = 0; i < lines.length; i++) {
      var p = getProduct(lines[i].id);
      if (!p || lines[i].qty > p.stock) { toast('Stok ' + lines[i].name + ' tidak cukup.', true); renderPos(); return; }
    }
    var calc = calcCart(lines, { payment: state.payment, member: state.member, settings: state.settings });
    if (calc.requiresApproval && !state.approved) { toast('Centang persetujuan Bu Maya terlebih dahulu.', true); return; }
    var taken = {};
    state.tx.forEach(function (t) { taken[t.id] = true; });
    var tx = buildTx(lines, calc, { payment: state.payment, member: state.member, approved: calc.requiresApproval && state.approved }, new Date(), taken);
    lines.forEach(function (l) { getProduct(l.id).stock -= l.qty; });
    state.tx.push(tx);
    saveMenu(); saveTx();
    state.cart = {}; state.approved = false; state.member = false; $('chk-member').checked = false;
    renderAll();
    toast('Transaksi ' + tx.id + ' tersimpan. Total ' + rp(tx.revenue) + '.');
  }

  /* ========== Menu ========== */
  function renderMenu() {
    var q = $('menu-search').value.trim().toLowerCase();
    var list = state.menu.filter(function (p) { return p.name.toLowerCase().indexOf(q) >= 0; });
    $('menu-body').innerHTML = list.map(function (p) {
      var st = menuStats(p), tagCls = st.ok ? 'ok' : (st.profit < 0 ? 'bad' : 'warn');
      return '<tr><td data-label="Produk"><strong>' + esc(p.name) + '</strong></td><td data-label="Kategori">' + CAT_LABEL[p.category] + '</td><td class="num" data-label="Harga">' + rp(p.price) + '</td><td class="num" data-label="HPP">' + rp(p.hpp) + '</td><td class="num" data-label="Biaya QRIS">' + rp(st.fee) + '</td><td class="num ' + (st.profit < 0 ? 'neg' : '') + '" data-label="Laba/item">' + rp(st.profit) + '</td><td class="num" data-label="Margin">' + pct(st.margin) + '</td><td class="num" data-label="Stok">' + p.stock + '</td><td data-label="Status"><span class="tag ' + tagCls + '">' + (st.ok ? 'Sehat' : 'Perlu perhatian') + '</span></td><td data-label="Aksi"><span class="row-actions"><button type="button" class="btn small" data-edit="' + esc(p.id) + '">Ubah</button><button type="button" class="btn small danger" data-del="' + esc(p.id) + '">Hapus</button></span></td></tr>';
    }).join('');
    $('menu-table').hidden = !list.length;
    var empty = $('menu-empty');
    empty.hidden = list.length > 0;
    empty.textContent = state.menu.length ? 'Tidak ada menu yang cocok dengan pencarian.' : 'Menu masih kosong. Tekan “Tambah produk” untuk memulai.';
  }
  function openProductDialog(id) {
    state.editingId = id || null;
    var p = id ? getProduct(id) : null;
    setText('pf-title', p ? 'Ubah produk' : 'Tambah produk');
    $('pf-name').value = p ? p.name : '';
    $('pf-category').value = p ? p.category : 'Drink';
    $('pf-price').value = p ? p.price : '';
    $('pf-hpp').value = p ? p.hpp : '';
    $('pf-stock').value = p ? p.stock : '';
    showError('pf-error', '');
    updateProductPreview();
    $('product-dialog').showModal();
    $('pf-name').focus();
  }
  function updateProductPreview() {
    var price = parseNum($('pf-price').value), hpp = parseNum($('pf-hpp').value);
    if (!isFinite(price) || !isFinite(hpp) || price <= 0) { setText('pf-preview', 'Isi harga dan HPP untuk melihat margin.'); return; }
    var fee = qrisFeeOf(price, state.settings.qrisFee), profit = price - hpp - fee, m = marginPct(price, profit);
    setText('pf-preview', 'Laba per item ' + rp(profit) + ', margin ' + pct(m) + (meetsTarget(m, state.settings.minMargin) ? ' (sehat).' : ' (di bawah target ' + pct(state.settings.minMargin, 0) + ').'));
  }
  function saveProduct(e) {
    e.preventDefault();
    var r = validateProduct({ name: $('pf-name').value, category: $('pf-category').value, price: $('pf-price').value, hpp: $('pf-hpp').value, stock: $('pf-stock').value }, state.menu, state.editingId);
    if (!r.ok) { showError('pf-error', r.error); return; }
    if (state.editingId) {
      var p = getProduct(state.editingId);
      if (!p) { showError('pf-error', 'Produk tidak ditemukan.'); return; }
      Object.assign(p, r.value);
      toast('Produk diperbarui.');
    } else {
      state.menu.push(Object.assign({ id: uid() }, r.value));
      toast('Produk ditambahkan.');
    }
    saveMenu();
    $('product-dialog').close();
    renderAll();
  }
  function deleteProduct(id) {
    var p = getProduct(id);
    if (!p) return;
    askConfirm('Hapus produk', 'Hapus “' + p.name + '” dari menu? Riwayat transaksi tidak berubah.', 'Hapus', true).then(function (yes) {
      if (!yes) return;
      state.menu = state.menu.filter(function (x) { return x.id !== id; });
      delete state.cart[id];
      saveMenu(); renderAll();
      toast('Produk dihapus.');
    });
  }

  /* ========== Simulator ========== */
  function renderSimSelect() {
    var sel = $('sim-product'), has = state.menu.length > 0;
    $('sim-empty').hidden = has;
    $('sim-body').hidden = !has;
    if (!has) { state.simId = null; sel.innerHTML = ''; return; }
    sel.innerHTML = state.menu.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('');
    if (!state.simId || !getProduct(state.simId)) { loadSim(state.menu[0].id); return; }
    sel.value = state.simId;
    renderSim();
  }
  function loadSim(id) {
    var p = getProduct(id);
    if (!p) return;
    state.simId = id;
    $('sim-product').value = id;
    $('sim-price').value = p.price;
    $('sim-hpp').value = p.hpp;
    $('sim-qris').value = state.settings.qrisFee;
    $('sim-target').value = state.settings.minMargin;
    renderSim();
  }
  function readSim() {
    var price = parseNum($('sim-price').value), hpp = parseNum($('sim-hpp').value), qris = parseNum($('sim-qris').value), target = parseNum($('sim-target').value);
    var err = '';
    if (!isFinite(price) || price <= 0) err = 'Harga jual usulan harus lebih dari 0.';
    else if (!isFinite(hpp) || hpp < 0) err = 'HPP harus berupa angka, minimal 0.';
    else if (!isFinite(qris) || qris < 0 || qris > 100) err = 'Biaya QRIS harus antara 0 dan 100%.';
    else if (!isFinite(target) || target < 0 || target > 99) err = 'Target margin harus antara 0 dan 99%.';
    return { ok: !err, error: err, price: price, hpp: hpp, qris: qris, target: target };
  }
  function renderSim() {
    var p = getProduct(state.simId);
    if (!p) return;
    var cs = menuStats(p);
    setText('sim-current', 'Saat ini di menu: harga ' + rp(p.price) + ', HPP ' + rp(p.hpp) + ', margin ' + pct(cs.margin) + '.');
    var r = readSim();
    showError('sim-error', r.error);
    $('btn-sim-apply').disabled = !r.ok;
    var ids = ['rs-price', 'rs-hpp', 'rs-fee', 'rs-profit', 'rs-margin', 'rs-proj', 'rs-min', 'rs-diff'];
    if (!r.ok) {
      ids.forEach(function (id) { setText(id, '-'); });
      setText('rs-status', 'Lengkapi masukan'); setText('rs-margin-big', '');
      $('sim-banner').className = 'verdict warn';
      setText('sim-insight', 'Perbaiki masukan di atas untuk melihat hasil simulasi.');
      return;
    }
    var fee = qrisFeeOf(r.price, r.qris), profit = r.price - r.hpp - fee, m = marginPct(r.price, profit);
    var ok = meetsTarget(m, r.target), mp = minPrice(r.hpp, r.qris, r.target), diff = r.price - p.price;
    setText('rs-price', rp(r.price)); setText('rs-hpp', rp(r.hpp)); setText('rs-fee', rp(fee));
    setText('rs-profit', rp(profit)); $('rs-profit').classList.toggle('neg', profit < 0);
    setText('rs-margin', pct(m, 2)); setText('rs-proj', rp(profit * 100));
    setText('rs-min', mp == null ? 'Tidak mungkin dicapai' : rp(mp));
    setText('rs-diff', diff === 0 ? 'Tidak ada perubahan' : (diff > 0 ? '+' : '-') + rp(Math.abs(diff)).replace('-', '') + (p.price > 0 ? ' (' + (diff > 0 ? '+' : '-') + pct(Math.abs(diff) / p.price * 100) + ')' : ''));
    $('sim-banner').className = 'verdict ' + (ok ? 'ok' : 'warn');
    setText('rs-status', ok ? 'Target margin tercapai' : 'Target margin belum tercapai');
    setText('rs-margin-big', pct(m));
    var t;
    if (profit < 0) t = 'Harga ini membuat Anda rugi ' + rp(-profit) + ' untuk setiap item. ' + (mp == null ? 'Target margin dan biaya QRIS terlalu besar sehingga tidak ada harga yang memenuhi target; turunkan target margin.' : 'Naikkan harga ke minimal ' + rp(mp) + ' atau turunkan HPP.');
    else if (ok) t = 'Dengan harga ' + rp(r.price) + ', laba per item ' + rp(profit) + ' (margin ' + pct(m) + '), di atas target ' + pct(r.target, 0) + '. Proyeksi laba untuk 100 item adalah ' + rp(profit * 100) + '. Harga ini aman diterapkan.';
    else if (mp == null) t = 'Margin ' + pct(m) + ' di bawah target ' + pct(r.target, 0) + ', dan tidak ada harga yang bisa memenuhi target karena target margin ditambah biaya QRIS mencapai 100% atau lebih. Turunkan target margin.';
    else t = 'Margin ' + pct(m) + ' masih di bawah target ' + pct(r.target, 0) + '. Naikkan harga minimal ke ' + rp(mp) + (mp > r.price ? ' (tambah ' + rp(mp - r.price) + ')' : '') + ' atau turunkan HPP agar target tercapai.';
    if (r.hpp === 0) t += ' Catatan: HPP bernilai 0, pastikan biaya bahan sudah diisi dengan benar.';
    setText('sim-insight', t);
  }
  function applySim() {
    var p = getProduct(state.simId), r = readSim();
    if (!p) return;
    if (!r.ok) { toast(r.error, true); return; }
    if (!Number.isInteger(r.price) || !Number.isInteger(r.hpp)) { toast('Harga dan HPP untuk menu harus bilangan bulat.', true); return; }
    if (r.price === p.price && r.hpp === p.hpp) { toast('Tidak ada perubahan untuk diterapkan.'); return; }
    var m = marginPct(r.price, r.price - r.hpp - qrisFeeOf(r.price, state.settings.qrisFee));
    var msg = 'Ubah “' + p.name + '”: harga ' + rp(p.price) + ' → ' + rp(r.price) + ', HPP ' + rp(p.hpp) + ' → ' + rp(r.hpp) + '. Riwayat transaksi tidak berubah.';
    if (!meetsTarget(m, state.settings.minMargin)) msg += ' Perhatian: margin ' + pct(m) + ' masih di bawah target ' + pct(state.settings.minMargin, 0) + '.';
    askConfirm('Terapkan harga ke menu', msg, 'Terapkan').then(function (yes) {
      if (!yes) return;
      var prod = getProduct(p.id);
      if (!prod) { toast('Produk sudah tidak ada.', true); return; }
      prod.price = r.price; prod.hpp = r.hpp;
      saveMenu(); renderAll();
      toast('Harga dan HPP “' + prod.name + '” diperbarui di menu.');
    });
  }

  /* ========== Laporan ========== */
  function renderReports() {
    var now = new Date(), list = filterTx(state.tx, state.range, now), sm = summarize(list);
    Array.prototype.forEach.call(document.querySelectorAll('.seg-btn'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-range') === state.range)); });
    setText('rp-revenue', rp(sm.revenue)); setText('rp-profit', rp(sm.profit)); $('rp-profit').classList.toggle('neg', sm.profit < 0);
    setText('rp-count', String(sm.count)); setText('rp-avg', rp(sm.avg)); setText('rp-margin', pct(sm.margin));
    var qty = qtyByProduct(list), max = qty.length ? qty[0].qty : 1;
    $('rp-products').innerHTML = qty.length ? qty.map(function (q) {
      return '<div class="bar-row"><span>' + esc(q.name) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + (q.qty / max * 100) + '%"></div></div><strong>' + q.qty + '</strong></div>';
    }).join('') : '<p class="empty">Belum ada penjualan pada periode ini.</p>';
    var sorted = list.slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); }), shown = sorted.slice(0, 100);
    $('rp-history').innerHTML = shown.length ? shown.map(function (t) {
      return '<tr><td data-label="ID">' + esc(t.id) + '</td><td data-label="Waktu">' + esc(fmtShort(new Date(t.date))) + '</td><td data-label="Produk">' + esc(t.items.map(function (i) { return i.name + ' ×' + i.qty; }).join(', ')) + '</td><td data-label="Bayar">' + (t.payment === 'qris' ? 'QRIS' : 'Tunai') + '</td><td class="num" data-label="Diskon">' + rp(t.discount) + '</td><td class="num" data-label="Pendapatan">' + rp(t.revenue) + '</td><td class="num ' + (t.profit < 0 ? 'neg' : '') + '" data-label="Laba">' + rp(t.profit) + '</td><td class="num" data-label="Margin">' + pct(t.margin) + '</td></tr>';
    }).join('') : '<tr><td colspan="8" class="empty">Tidak ada transaksi pada periode ini.</td></tr>';
    setText('rp-note', sorted.length > 100 ? 'Menampilkan 100 transaksi terbaru dari ' + sorted.length + '. File CSV memuat semuanya.' : '');
    $('btn-export').disabled = !list.length;
  }
  function exportCsv() {
    var list = filterTx(state.tx, state.range, new Date());
    if (!list.length) { toast('Tidak ada transaksi untuk diekspor pada periode ini.', true); return; }
    var blob = new Blob(['\uFEFF' + buildCsv(list)], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob), a = document.createElement('a'), d = new Date();
    a.href = url; a.download = 'profitwise-transaksi-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Mengekspor ' + list.length + ' transaksi ke CSV.');
  }

  /* ========== Pengaturan ========== */
  function fillSettings() {
    SETTINGS_SPEC.forEach(function (sp) { $('set-' + sp.key).value = state.settings[sp.key]; });
    showError('set-error', '');
  }
  function saveSettingsForm(e) {
    e.preventDefault();
    var raw = {};
    SETTINGS_SPEC.forEach(function (sp) { raw[sp.key] = $('set-' + sp.key).value; });
    var r = validateSettingsInput(raw);
    if (!r.ok) { showError('set-error', r.error); return; }
    state.settings = r.values;
    saveSettings(); fillSettings();
    state.simId = null;
    renderAll();
    toast('Pengaturan disimpan.');
  }
  function loadDemo() {
    askConfirm('Muat data demo', 'Menu dan seluruh transaksi saat ini akan diganti dengan data contoh 30 hari. Pengaturan tidak berubah. Lanjutkan?', 'Muat data demo', true).then(function (yes) {
      if (!yes) return;
      state.menu = seedMenu();
      state.tx = generateDemoTx(state.menu, state.settings, new Date(), 20260101);
      state.cart = {}; state.simId = null;
      saveMenu(); saveTx(); renderAll();
      toast('Data demo dimuat: ' + state.tx.length + ' transaksi.');
    });
  }
  function resetAll() {
    askConfirm('Reset semua data', 'Semua menu, transaksi, dan pengaturan akan dihapus permanen dari browser ini dan dikembalikan ke kondisi awal. Tindakan ini tidak bisa dibatalkan.', 'Reset semua', true).then(function (yes) {
      if (!yes) return;
      [KEYS.menu, KEYS.tx, KEYS.settings, KEYS.menu + '_backup', KEYS.tx + '_backup', KEYS.settings + '_backup'].forEach(sDel);
      state.settings = Object.assign({}, DEFAULT_SETTINGS); state.menu = seedMenu(); state.tx = [];
      state.cart = {}; state.simId = null; state.member = false; state.payment = 'cash'; state.approved = false;
      $('chk-member').checked = false; document.querySelector('input[name="pay"][value="cash"]').checked = true;
      saveSettings(); saveMenu(); saveTx(); fillSettings(); renderAll();
      toast('Semua data direset.');
    });
  }

  /* ========== Event listener ========== */
  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll('.nav-btn'), function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-view')); }); });
    window.addEventListener('hashchange', function () { show(location.hash.replace('#', '')); });
    $('pos-search').addEventListener('input', renderPos);
    $('pos-grid').addEventListener('click', function (e) { var b = e.target.closest('[data-add]'); if (b) addToCart(b.getAttribute('data-add')); });
    $('cart-list').addEventListener('click', function (e) {
      var inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]'), rm = e.target.closest('[data-rm]');
      if (inc) changeQty(inc.getAttribute('data-inc'), 1);
      else if (dec) changeQty(dec.getAttribute('data-dec'), -1);
      else if (rm) { delete state.cart[rm.getAttribute('data-rm')]; state.approved = false; renderPos(); }
    });
    $('btn-clear-cart').addEventListener('click', function () {
      if (!Object.keys(state.cart).length) return;
      askConfirm('Kosongkan keranjang', 'Hapus semua item dari keranjang?', 'Kosongkan', true).then(function (yes) { if (yes) { state.cart = {}; state.approved = false; renderPos(); } });
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="pay"]'), function (r) { r.addEventListener('change', function () { state.payment = r.value; state.approved = false; renderPos(); }); });
    $('chk-member').addEventListener('change', function (e) { state.member = e.target.checked; state.approved = false; renderPos(); });
    $('chk-approval').addEventListener('change', function (e) { state.approved = e.target.checked; renderPos(); });
    $('btn-checkout').addEventListener('click', checkout);

    $('menu-search').addEventListener('input', renderMenu);
    $('btn-add-product').addEventListener('click', function () { openProductDialog(null); });
    $('menu-body').addEventListener('click', function (e) {
      var ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
      if (ed) openProductDialog(ed.getAttribute('data-edit'));
      else if (del) deleteProduct(del.getAttribute('data-del'));
    });
    $('product-form').addEventListener('submit', saveProduct);
    $('pf-cancel').addEventListener('click', function () { $('product-dialog').close(); });
    ['pf-price', 'pf-hpp'].forEach(function (id) { $(id).addEventListener('input', updateProductPreview); });

    $('sim-product').addEventListener('change', function (e) { loadSim(e.target.value); });
    ['sim-price', 'sim-hpp', 'sim-qris', 'sim-target'].forEach(function (id) { $(id).addEventListener('input', renderSim); });
    $('btn-sim-reset').addEventListener('click', function () { if (state.simId) { loadSim(state.simId); toast('Simulasi dikembalikan ke nilai menu saat ini.'); } });
    $('btn-sim-apply').addEventListener('click', applySim);

    Array.prototype.forEach.call(document.querySelectorAll('.seg-btn'), function (b) { b.addEventListener('click', function () { state.range = b.getAttribute('data-range'); renderReports(); }); });
    $('btn-export').addEventListener('click', exportCsv);

    $('settings-form').addEventListener('submit', saveSettingsForm);
    $('btn-demo').addEventListener('click', loadDemo);
    $('btn-reset').addEventListener('click', resetAll);

    $('confirm-yes').addEventListener('click', function () { closeConfirm(true); });
    $('confirm-no').addEventListener('click', function () { closeConfirm(false); });
    $('confirm-dialog').addEventListener('close', function () { closeConfirm(false); });
  }

  function init() {
    loadAll();
    if (!storageOk) showStorageBanner();
    bind();
    fillSettings();
    show(location.hash.replace('#', '') || 'dashboard');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
