/*
 * Roadmap web. Port dari aplikasi Android (repo roadmapandroid):
 * domain/Plan.kt, domain/Fire.kt, data/Store.kt, RoadmapVM.kt dan layar di ui/.
 * Data disimpan di localStorage lalu disinkronkan ke /api/sync (format sama dengan Android).
 */
(() => {
    'use strict';

    const CFG = window.ROADMAP || {};
    const $app = document.getElementById('app');
    const ENTITIES = ['rm_config', 'rm_entry', 'rm_balance'];
    const PLAN_MONTHS = 120;

    // ---------- waktu: bulan = angka (tahun*12 + bulan-1), tanggal = hari sejak 1970 (seperti LocalDate.toEpochDay) ----------

    const ym = (y, m) => y * 12 + m - 1;
    const yOf = v => Math.floor(v / 12);
    const mOf = v => (v % 12) + 1;
    const pad = n => String(n).padStart(2, '0');
    const ymParse = s => { const r = /^(\d{4})-(\d{2})/.exec(String(s ?? '')); return r ? ym(+r[1], +r[2]) : null; };
    const ymStr = v => `${yOf(v)}-${pad(mOf(v))}`;
    const epochDay = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 864e5);
    const todayEpoch = () => { const d = new Date(); return epochDay(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
    const nowYm = () => { const d = new Date(); return ym(d.getFullYear(), d.getMonth() + 1); };
    const dayParts = e => { const d = new Date(e * 864e5); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
    const dayYm = e => { const [y, m] = dayParts(e); return ym(y, m); };
    const dayIso = e => { const [y, m, d] = dayParts(e); return `${y}-${pad(m)}-${pad(d)}`; };
    const totalMonths = (a, b) => Math.max(0, b - a + 1);
    const clamp = (x, a, b) => (Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : a);
    const sum = a => a.reduce((s, x) => s + x, 0);

    // ---------- format angka & tanggal (ui/Theme.kt Fmt) ----------

    const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const nf0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
    const nf1 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
    const F = {
        num: v => nf0.format(Math.trunc(v) || 0),
        rp: v => 'Rp' + F.num(v),
        short(v) {
            const a = Math.abs(v);
            if (a >= 999.5e6) return nf1.format(v / 1e9) + ' miliar';
            if (a >= 5e4) return nf1.format(v / 1e6) + ' juta';
            return F.num(v);
        },
        jt: v => nf1.format(v / 1e6) + ' jt',
        monthName: v => MONTHS[mOf(v) - 1],
        month: v => `${MONTHS[mOf(v) - 1]} ${yOf(v)}`,
        monthShort: v => `${MONTHS[mOf(v) - 1].slice(0, 3)} ${yOf(v)}`,
        dayLong: e => { const [, m, d] = dayParts(e); return `${d} ${MONTHS[m - 1]}`; },
        dayFull: e => { const [y, m, d] = dayParts(e); return `${d} ${MONTHS[m - 1]} ${y}`; },
    };
    const pct = v => String(Math.round(v * 10000) / 100).replace('.', ',');
    const percent = v => String(Math.round(v * 1000) / 10).replace('.', ',') + '%';
    const duration = m => [Math.floor(m / 12) > 0 ? `${Math.floor(m / 12)} tahun` : '', m % 12 > 0 ? `${m % 12} bulan` : ''].filter(Boolean).join(' ') || '0 bulan';

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ---------- rencana (domain/Plan.kt) ----------

    const defaultCalc = () => ({ spend: 7.5e6, monthly: 2e6, initial: null, returnRate: 0.10, tax: 0, withdraw: 0.05 });
    const defaultConfig = () => ({
        start: ym(2027, 1), house1: 0, house2: 0, houseFloat: ym(2027, 7), houseEnd: ym(2032, 6), car: 0, carEnd: ym(2027, 11),
        living: 0, livingInfl: 0.04, school: 0, schoolFrom: ym(2027, 7), schoolInfl: 0.07, card: 0, cardRate: 0.007, cardLight: 0,
        cardMonths: 24, emergencyMonths: 6, fireMin: 1e9, fireFull: 1.5e9, returnRate: 0.063, savingRate: 0.03, calc: defaultCalc(),
        schools: [], others: [], income: Array(10).fill(0), incomeMonths: {},
    });

    function configFrom(o) {
        const d = defaultConfig();
        const n = (v, def) => (v == null || v === '' || isNaN(Number(v)) ? def : Number(v));
        const m = (k, def) => ymParse(o[k]) ?? def;
        const f = o.fire_calc && typeof o.fire_calc === 'object' ? o.fire_calc : null;
        const im = o.income_months && typeof o.income_months === 'object' && !Array.isArray(o.income_months) ? o.income_months : {};
        return {
            start: m('start', d.start), house1: n(o.house1, 0), house2: n(o.house2, 0), houseFloat: m('house_float', d.houseFloat),
            houseEnd: m('house_end', d.houseEnd), car: n(o.car, 0), carEnd: m('car_end', d.carEnd), living: n(o.living, 0),
            livingInfl: n(o.living_infl, d.livingInfl), school: n(o.school, 0), schoolFrom: m('school_from', d.schoolFrom),
            schoolInfl: n(o.school_infl, d.schoolInfl), card: n(o.card, 0), cardRate: n(o.card_rate, d.cardRate), cardLight: n(o.card_light, 0),
            cardMonths: Math.round(n(o.card_months, d.cardMonths)), emergencyMonths: Math.round(n(o.emergency_months, d.emergencyMonths)),
            fireMin: n(o.fire_min, d.fireMin), fireFull: n(o.fire_full, d.fireFull), returnRate: n(o.return_rate, d.returnRate),
            savingRate: n(o.saving_rate, d.savingRate),
            calc: f ? {
                spend: n(f.spend, d.calc.spend), monthly: n(f.monthly, d.calc.monthly), initial: f.initial == null ? null : Number(f.initial),
                returnRate: n(f.return, d.calc.returnRate), tax: n(f.tax, d.calc.tax), withdraw: n(f.withdraw, d.calc.withdraw),
            } : d.calc,
            schools: (Array.isArray(o.schools) ? o.schools : []).map(s => ({ name: String(s.name), amount: n(s.amount, 0), from: ymParse(s.from), pay: ymParse(s.pay) }))
                .filter(s => s.from != null && s.pay != null),
            others: (Array.isArray(o.others) ? o.others : []).map(x => ({ name: String(x.name), amount: n(x.amount, 0), end: ymParse(x.end), from: ymParse(x.from) }))
                .filter(x => x.end != null),
            income: Array.isArray(o.income) ? o.income.map(x => n(x, 0)) : d.income,
            incomeMonths: Object.fromEntries(Object.entries(im).filter(([k]) => ymParse(k) != null).map(([k, v]) => [ymStr(ymParse(k)), n(v, 0)])),
        };
    }

    function configJson(c) {
        return {
            start: ymStr(c.start), house1: c.house1, house2: c.house2, house_float: ymStr(c.houseFloat), house_end: ymStr(c.houseEnd),
            car: c.car, car_end: ymStr(c.carEnd), living: c.living, living_infl: c.livingInfl, school: c.school,
            school_from: ymStr(c.schoolFrom), school_infl: c.schoolInfl, card: c.card, card_rate: c.cardRate, card_light: c.cardLight,
            card_months: c.cardMonths, emergency_months: c.emergencyMonths, fire_min: c.fireMin, fire_full: c.fireFull,
            return_rate: c.returnRate, saving_rate: c.savingRate,
            fire_calc: { spend: c.calc.spend, monthly: c.calc.monthly, initial: c.calc.initial, return: c.calc.returnRate, tax: c.calc.tax, withdraw: c.calc.withdraw },
            schools: c.schools.map(s => ({ name: s.name, amount: s.amount, from: ymStr(s.from), pay: ymStr(s.pay) })),
            others: c.others.map(d => ({ name: d.name, amount: d.amount, end: ymStr(d.end), from: d.from == null ? null : ymStr(d.from) })),
            income: c.income,
            income_months: { ...c.incomeMonths },
        };
    }

    const yearIncome = (c, m) => { const i = Math.floor(Math.max(0, m - c.start) / 12); return c.income[i] ?? c.income[c.income.length - 1] ?? 0; };
    const incomeFor = (c, m) => c.incomeMonths[ymStr(m)] ?? yearIncome(c, m);
    const emergencyTarget = (c, p) => c.emergencyMonths * (p.house + p.living + p.school);
    const schoolCost = (c, s) => s.amount * (1 + c.schoolInfl) ** (yOf(s.pay) - yOf(c.start));
    const debtMonths = (c, d) => totalMonths(d.from ?? c.start, d.end);
    const installment = (b, r, n) => (n <= 1 ? b * (1 + r) : r === 0 ? b / n : (b * r) / (1 - (1 + r) ** -n));

    function fixed(c, m) {
        const y = yOf(m) - yOf(c.start);
        const h = m > c.houseEnd ? 0 : m < c.houseFloat ? c.house1 : c.house2;
        const car = m <= c.carEnd ? c.car : 0;
        const l = c.living * (1 + c.livingInfl) ** y;
        const s = m < c.schoolFrom ? 0 : c.school * (1 + c.schoolInfl) ** y;
        const save = sum(c.schools.filter(x => m >= x.from && m <= x.pay).map(x => schoolCost(c, x) / (x.pay - x.from + 1)));
        return [h, car, l, s, save];
    }

    function cardPayment(c, m, i, balance) {
        if (balance < 1) return 0;
        const plan = m <= c.carEnd ? c.cardLight : installment(balance, c.cardRate, Math.max(1, c.cardMonths - i));
        return Math.min(balance * (1 + c.cardRate), plan);
    }

    /** Pembagian uang satu bulan berdasarkan saldo sebelumnya. Dipakai rencana dan layar Bagi uang. */
    function split(c, m, money, cardBefore, emBefore, invBefore) {
        const [h, car, l, s, save] = fixed(c, m);
        const others = new Map();
        c.others.filter(d => m >= (d.from ?? c.start) && m <= d.end && d.amount > 0).forEach(d => others.set(d.name, (others.get(d.name) || 0) + d.amount));
        const other = sum([...others.values()]);
        const must = h + car + l + s + save + other;
        const pay = cardPayment(c, m, m - c.start, cardBefore);
        const cardLeft = cardBefore < 1 ? 0 : Math.max(0, cardBefore * (1 + c.cardRate) - pay);
        const free = money - must - pay;
        // Selama kartu belum lunas semua sisa ke dana darurat; sesudahnya separuh sampai penuh.
        const share = cardLeft > 1 ? 1 : 0.5;
        const em = Math.max(0, Math.min(c.emergencyMonths * (h + l + s) - emBefore, free * share));
        const inv = Math.max(0, free - em);
        return {
            month: m, income: money, house: h, car, living: l, school: s, schoolSaving: save, cardPay: pay, toEmergency: em, toInvest: inv,
            short: Math.max(0, -free), cardLeft, emergency: emBefore * (1 + c.savingRate / 12) + em, invest: invBefore * (1 + c.returnRate / 12) + inv,
            others, other, must,
        };
    }

    function simulate(c) {
        let card = c.card, em = 0, inv = 0;
        const out = [];
        for (let i = 0; i < PLAN_MONTHS; i++) {
            const m = c.start + i;
            const p = split(c, m, incomeFor(c, m), card, em, inv);
            card = p.cardLeft; em = p.emergency; inv = p.invest;
            out.push(p);
        }
        return out;
    }

    const GOAL = { CAR: 'Mobil', CARD: 'Kartu kredit', HOUSE: 'Rumah', FIRE1: 'FIRE minimum', FIRE2: 'FIRE penuh' };

    function milestones(c, plan) {
        const list = [];
        if (c.car > 0) list.push(['CAR', c.carEnd]);
        if (c.card > 0) list.push(['CARD', plan.find(p => p.cardLeft < 1)?.month ?? null]);
        if (c.house2 > 0) list.push(['HOUSE', c.houseEnd]);
        list.push(['FIRE1', plan.find(p => p.invest >= c.fireMin)?.month ?? null]);
        list.push(['FIRE2', plan.find(p => p.invest >= c.fireFull)?.month ?? null]);
        return list.sort((a, b) => (a[1] ?? 1e9) - (b[1] ?? 1e9));
    }

    const CAT = { CAR: 'Cicilan mobil', HOUSE: 'Cicilan rumah', CARD: 'Kartu kredit', EMERGENCY: 'Dana darurat', INVEST: 'Investasi', LIVING: 'Belanja', SCHOOL: 'Sekolah', OTHER: 'Lainnya' };
    const INCOME_CATS = ['Gaji', 'Konsultan', 'Audit laba', 'Program toko', 'Usaha plastik', CAT.OTHER];
    const EXPENSE_CATS = [CAT.LIVING, CAT.CAR, CAT.HOUSE, CAT.CARD, CAT.SCHOOL, CAT.EMERGENCY, CAT.INVEST, CAT.OTHER];

    /** Posisi sampai akhir bulan upTo: saldo terakhir yang diisi, ditambah catatan sesudahnya. */
    function position(c, entries, balances, upTo) {
        const base = balances.filter(b => b.month <= upTo).reduce((a, b) => (!a || b.month > a.month ? b : a), null);
        const later = entries.filter(e => e.kind === 'OUT' && dayYm(e.date) <= upTo && (!base || dayYm(e.date) > base.month));
        const s = cat => sum(later.filter(e => e.category === cat).map(e => e.amount));
        return {
            card: Math.max(0, (base ? base.card : c.card) - s(CAT.CARD)),
            emergency: (base ? base.emergency : 0) + s(CAT.EMERGENCY),
            invest: (base ? base.invest : 0) + s(CAT.INVEST),
        };
    }

    const paidMonths = (entries, cat, from, to) =>
        new Set(entries.filter(e => e.kind === 'OUT' && e.category === cat).map(e => dayYm(e.date)).filter(m => m >= from && m <= to)).size;

    // ---------- kalkulator FIRE (domain/Fire.kt) ----------

    function fireResult(c, start) {
        const target = c.withdraw > 0 ? (c.spend * 12) / c.withdraw : Infinity;
        const r = (c.returnRate * (1 - c.tax)) / 12;
        let saldo = start, n = 0;
        const curve = [start];
        while (saldo < target && n < 960) {
            saldo = (saldo + c.monthly) * (1 + r);
            n++;
            if (n % 12 === 0) curve.push(saldo);
        }
        if (n % 12 !== 0) curve.push(saldo);
        const paid = start + c.monthly * n;
        return { target, months: saldo >= target ? n : null, span: n, deposits: paid, growth: Math.max(0, saldo - paid), curve };
    }

    // ---------- penyimpanan lokal (data/Store.kt) ----------

    const KEY = 'roadmap.v1';
    const blank = () => ({ token: '', user: null, owner: null, cursor: 0, recs: {} });
    let db = (() => { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return blank(); } })();
    let snapCache = null;

    function changed() {
        snapCache = null;
        try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* penuh atau mode privat */ }
    }

    function snapshot() {
        if (snapCache) return snapCache;
        let config = null;
        const entries = [], balances = [];
        for (const r of Object.values(db.recs)) {
            if (r.d != null) continue;
            try {
                const o = r.data || {};
                if (r.e === 'rm_config') config = configFrom(o);
                else if (r.e === 'rm_entry' && (o.kind === 'IN' || o.kind === 'OUT')) {
                    entries.push({ id: r.id, kind: o.kind, amount: Number(o.amount) || 0, category: String(o.category), date: Number(o.date), note: o.note || '' });
                } else if (r.e === 'rm_balance' && ymParse(r.id) != null) {
                    balances.push({ month: ymParse(r.id), card: Number(o.card) || 0, emergency: Number(o.emergency) || 0, invest: Number(o.invest) || 0 });
                }
            } catch { /* satu baris rusak tidak boleh membuat aplikasi gagal dibuka */ }
        }
        entries.sort((a, b) => b.date - a.date);
        balances.sort((a, b) => a.month - b.month);
        return (snapCache = { config, entries, balances });
    }

    function put(entity, id, data, deleted = null) {
        const k = entity + '|' + id;
        const t = Math.max(Date.now(), (db.recs[k]?.u ?? 0) + 1);
        db.recs[k] = { e: entity, id, data, u: t, d: deleted == null ? null : t, dirty: 1 };
        changed();
    }

    const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = (crypto.getRandomValues(new Uint8Array(1))[0] & 15); return (ch === 'x' ? r : (r & 3) | 8).toString(16); }));

    const write = fn => { fn(); render(); sync(); };
    const entryData = e => ({ kind: e.kind, amount: e.amount, category: e.category, date: e.date, note: e.note || '' });
    const addEntry = (kind, amount, category, date) => write(() => put('rm_entry', uuid(), { kind, amount, category, date, note: '' }));
    const restoreEntry = e => write(() => put('rm_entry', e.id, entryData(e)));
    const deleteEntries = list => write(() => list.forEach(e => { const r = db.recs['rm_entry|' + e.id]; if (r) put('rm_entry', e.id, r.data, true); }));
    const saveBalance = b => write(() => put('rm_balance', ymStr(b.month), { card: b.card, emergency: b.emergency, invest: b.invest }));
    const saveConfig = c => write(() => put('rm_config', 'main', configJson(c)));

    // ---------- server ----------

    class ApiError extends Error { constructor(msg, code = 0) { super(msg); this.code = code; } }

    async function api(path, body) {
        let res;
        try {
            res = await fetch(CFG.api + path, {
                method: 'POST',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(db.token ? { Authorization: 'Bearer ' + db.token } : {}) },
                body: JSON.stringify(body),
            });
        } catch {
            throw new ApiError('Tidak dapat terhubung ke server. Periksa koneksi internet.');
        }
        let json = {};
        try { json = await res.json(); } catch { /* bukan JSON */ }
        if (!res.ok) {
            const c = res.status;
            const first = json.errors && Object.values(json.errors)[0]?.[0];
            throw new ApiError(
                c === 401 ? 'Sesi berakhir, silakan masuk lagi.'
                    : c === 429 ? 'Terlalu banyak percobaan. Coba lagi sebentar lagi.'
                        : c >= 500 ? `Server sedang bermasalah (${c}).`
                            : first || json.message || `Permintaan gagal (${c}).`, c);
        }
        return json;
    }

    let syncChain = Promise.resolve(null);
    const sync = () => (syncChain = syncChain.then(doSync, doSync));

    /** Kirim perubahan lokal lalu ambil perubahan server. Mengembalikan pesan galat atau null. */
    async function doSync() {
        if (!db.token) return null;
        S.syncing = true; softRender();
        try {
            let cursor = db.cursor || 0;
            for (;;) {
                const pending = Object.values(db.recs).filter(r => r.dirty).sort((a, b) => a.u - b.u).slice(0, 300);
                const changes = pending.map(r => ({ entity: r.e, id: r.id, updated_at: r.u, deleted_at: r.d, data: r.data }));
                const res = await api('/sync', { cursor, changes, entities: ENTITIES });
                for (const c of changes) { const r = db.recs[c.entity + '|' + c.id]; if (r && r.u === c.updated_at) r.dirty = 0; }
                for (const ch of res.changes || []) {
                    if (!ENTITIES.includes(ch.entity)) continue;
                    const k = ch.entity + '|' + ch.id, local = db.recs[k];
                    if (local && local.dirty && local.u > ch.updated_at) continue; // perubahan lokal lebih baru dan belum terkirim
                    db.recs[k] = { e: ch.entity, id: ch.id, data: ch.data, u: ch.updated_at, d: ch.deleted_at, dirty: 0 };
                }
                cursor = res.cursor ?? cursor;
                db.cursor = cursor;
                if (res.user) db.user = res.user;
                changed();
                if (!res.has_more && pending.length < 300) break;
            }
            S.syncError = null;
            return null;
        } catch (e) {
            if (e.code === 401) { db.token = ''; changed(); }
            S.syncError = e.message;
            return e.message;
        } finally {
            S.syncing = false; softRender();
        }
    }

    async function firstSync() {
        const err = await sync();
        // Rencana awal hanya dipakai bila server memastikan akun ini belum punya rencana.
        if (!err && !snapshot().config) {
            try {
                const o = await (await fetch(CFG.assets + '/rencana-awal.json')).json();
                put('rm_config', 'main', configJson(configFrom(o)));
                await sync();
            } catch { /* isi sendiri lewat layar rencana */ }
        }
        S.ready = true; render();
    }

    async function enter(request) {
        try {
            const res = await request;
            const id = String(res.user.id);
            if (db.owner && db.owner !== id) { db.recs = {}; db.cursor = 0; } // browser dipakai akun lain
            Object.assign(db, { token: res.token, user: res.user, owner: id });
            changed();
            S.ready = false; S.login = {}; go('');
            render();
            firstSync();
            return null;
        } catch (e) {
            return e.message || 'Gagal masuk';
        }
    }

    // ---------- keadaan layar ----------

    const S = {
        tab: 'home', page: null, syncing: false, syncError: null, ready: false, back: 0,
        login: {}, mode: 'login', progressTab: 0, add: null, splitSel: null, splitKey: null, millions: 0,
        snack: null, sheet: null, cfg: null, cfgStart: null, bad: {}, txt: {}, open: {}, calc: null, focus: null,
    };

    const ROUTES = {
        '': ['tab', 'home'], catat: ['tab', 'add'], bagi: ['tab', 'split'], progres: ['tab', 'progress'], akun: ['tab', 'app'],
        riwayat: ['page', 'history'], rencana: ['page', 'settings'], fire: ['page', 'fire'], bulanan: ['page', 'monthly'],
    };
    const go = r => { const h = '#/' + r; if (location.hash !== h) location.hash = h; else applyHash(); };
    const back = () => (S.back > 0 ? history.back() : go(''));

    function applyHash() {
        const prev = S.page;
        const key = location.hash.replace(/^#\/?/, '');
        // Menu Pos (pos.js) punya sub-halaman sendiri: #/pos, #/pos/alokasi, #/pos/p/<id>, ...
        const [kind, name] = key === 'pos' || key.startsWith('pos/') ? ['tab', 'pos'] : ROUTES[key] || ROUTES[''];
        if (kind === 'tab') { S.tab = name; S.page = null; } else S.page = name;
        if (prev === 'fire' && S.page !== 'fire') saveCalc();
        if (S.page === 'settings' && prev !== 'settings') S.cfg = null;
        if (S.page === 'fire' && prev !== 'fire') S.calc = null;
        S.sheet = null;
    }

    function snack(s, ms = 5000) {
        const id = Math.random();
        S.snack = { ...s, id };
        setTimeout(() => { if (S.snack?.id === id) { S.snack = null; render(); } }, ms);
    }

    // ---------- tampilan bersama ----------

    const ICONS = {
        home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
        add: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
        pie: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
        chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-6"/>',
        user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
        check: '<path d="M20 6 9 17l-5-5"/>',
        car: '<path d="M5 17H3v-5l2.5-5h13L21 12v5h-2"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5M3 12h18"/>',
        card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
        shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
        trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
        school: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5M22 10v6"/>',
        receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
        work: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20"/>',
        basket: '<path d="m5 11 4-7M19 11l-4-7M2 11h20"/><path d="m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.6-7.4M9 15v2M15 15v2"/>',
        money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
        trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
        back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
        left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
        up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
        minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>',
        edit: '<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
        undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
        warn: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3z"/><path d="M12 9v4M12 17h.01"/>',
        eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
        del: '<path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><path d="m18 9-6 6M12 9l6 6"/>',
        download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
        logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
        refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    };
    const ic = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

    const attr = (k, v) => (v == null || v === false ? '' : v === true ? ` ${k}` : ` ${k}="${esc(v)}"`);
    const btn = (text, act, { kind = '', arg, disabled } = {}) => `<button class="btn ${kind}" data-act="${act}"${attr('data-arg', arg)}${attr('disabled', !!disabled)}>${esc(text)}</button>`;
    const panel = (inner, cls = '') => `<div class="panel ${cls}">${inner}</div>`;
    const title = t => `<h1 class="t-title" style="margin-top:8px">${esc(t)}</h1>`;
    const backTitle = t => `<div class="row gap12" style="margin-top:8px"><button class="back" data-act="back" aria-label="Kembali">${ic('back')}</button><h1 class="t-title">${esc(t)}</h1></div>`;
    const segments = (labels, sel, act) => `<div class="segments" role="tablist">${labels.map((l, i) => `<button role="tab" class="${i === sel ? 'on' : ''}" data-act="${act}" data-arg="${i}">${esc(l)}</button>`).join('')}</div>`;
    const chip = (label, on, act, arg) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}"${attr('data-arg', arg)} role="radio" aria-checked="${on}">${esc(label)}</button>`;
    const tile = (icon, bg, fg) => `<div class="tile" style="background:${bg};color:${fg}">${ic(icon)}</div>`;
    const bar = (part, color) => `<div class="bar"><span style="width:${clamp(part, 0, 1) * 100}%;background:${color}"></span></div>`;
    const note = (icon, text, bg, fg) => `<div class="note" style="background:${bg};color:${fg}">${ic(icon, 'sm')}<span>${esc(text)}</span></div>`;
    const V = n => `var(--${n})`;

    const splash = (text = 'Jalan sepuluh tahun ke bebas finansial') =>
        `<div class="splash"><img src="${CFG.assets}/logo.svg" alt="" width="120" height="120"><h1>Roadmap</h1><p>${esc(text)}</p></div>`;

    function catStyle(kind, cat) {
        if (kind === 'IN') return ['work', V('teal-soft'), V('teal-dark')];
        return {
            [CAT.CARD]: ['card', V('amber-soft'), V('amber-ink')], [CAT.CAR]: ['car', V('blue-soft'), V('blue-dark')],
            [CAT.HOUSE]: ['home', V('blue-soft'), V('blue-dark')], [CAT.LIVING]: ['basket', V('blue-soft'), V('blue-dark')],
            [CAT.SCHOOL]: ['school', V('purple-soft'), V('purple')], [CAT.EMERGENCY]: ['shield', V('teal-soft'), V('teal-dark')],
            [CAT.INVEST]: ['trend', V('purple-soft'), V('purple')],
        }[cat] || ['receipt', V('track'), V('muted')];
    }

    function entryRow(e, extra = '') {
        const [icon, bg, fg] = catStyle(e.kind, e.category);
        const inc = e.kind === 'IN';
        return `<div class="row gap12" style="min-height:56px">${tile(icon, bg, fg)}<div class="grow col"><span class="t-strong" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(e.category)}</span><span class="t-small muted">${F.dayLong(e.date)}</span></div><span class="t-strong ${inc ? 'teal' : ''}">${inc ? '+' : '−'}${F.num(e.amount)}</span>${extra}</div>`;
    }

    function snackHtml() {
        const s = S.snack;
        if (!s) return '';
        return `<div class="snack" role="status">${s.ok ? `<div class="ok">${ic('check', 'sm')}</div>` : ''}<div class="grow col"><span class="t-strong">${esc(s.text)}</span>${s.sub ? `<span class="t-small on-ink">${esc(s.sub)}</span>` : ''}</div>${s.act ? `<button class="act ${s.fill ? 'fill' : ''}" data-act="${s.act}"${attr('data-arg', s.arg)}>${esc(s.label)}</button>` : ''}</div>`;
    }

    const sheetWrap = inner => `<div class="sheet-wrap" data-act="backdrop"><div class="sheet" role="dialog" aria-modal="true"><div class="handle"></div>${inner}</div></div>`;

    function moneyInput(id, label, value, opts = '') {
        return `<div class="field"><label for="${id}">${esc(label)}</label><input id="${id}" class="input gray" inputmode="numeric" autocomplete="off" data-fmt data-in="rupiah" value="${esc(F.rp(Number(value) || 0))}" ${opts}></div>`;
    }

    // ---------- data siap tampil (RoadmapVM.View) ----------

    function makeView(s, today = nowYm()) {
        const c = s.config;
        if (!c) return null;
        const last = c.start + PLAN_MONTHS - 1;
        const month = today < c.start ? c.start : today > last ? last : today;
        const plan = simulate(c);
        const monthEntries = s.entries.filter(e => dayYm(e.date) === month);
        return {
            snap: s, config: c, plan, milestones: milestones(c, plan), month, index: totalMonths(c.start, month) - 1, started: today >= c.start,
            now: position(c, s.entries, s.balances, month), before: position(c, s.entries, s.balances, month - 1),
            get planNow() { return this.plan[this.index]; },
            monthEntries, moneyIn: sum(monthEntries.filter(e => e.kind === 'IN').map(e => e.amount)),
        };
    }

    // ---------- 02 Masuk / Daftar ----------

    function loginScreen() {
        const L = S.login;
        const reg = S.mode === 'register';
        const google = !!CFG.googleClientId;
        const f = (id, label, type, ph, auto) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" class="input" type="${type}" placeholder="${ph}" autocomplete="${auto}" data-in="login" data-arg="${id}" value="${esc(L[id] || '')}"></div>`;
        const pw = (id, label, auto) => `<div class="field"><label for="${id}">${label}</label><div class="pw"><input id="${id}" class="input" type="${S.showPw ? 'text' : 'password'}" autocomplete="${auto}" data-in="login" data-arg="${id}" value="${esc(L[id] || '')}"><button type="button" data-act="togglePw" aria-label="${S.showPw ? 'Sembunyikan' : 'Lihat'} password">${ic('eye', 'sm')}</button></div></div>`;
        return `<form class="login" data-sub="${reg ? 'register' : 'login'}" novalidate>
            <img src="${CFG.assets}/logo.svg" alt="" width="72" height="72">
            <div class="col gap6"><span class="t-big">Roadmap</span><span class="muted">Jalan sepuluh tahun ke bebas finansial. Data tersimpan online dan sama dengan aplikasi Android.</span></div>
            ${segments(['Masuk', 'Daftar'], reg ? 1 : 0, 'mode')}
            ${google ? `<div id="gbtn"></div><div class="or">atau pakai password</div>` : ''}
            <div class="col gap16">
            ${reg ? f('name', 'Nama', 'text', 'Nama Anda', 'name') + f('username', 'Username', 'text', 'huruf kecil, angka, titik', 'username') + f('email', 'Email', 'email', 'nama@email.com', 'email')
                : f('login_id', 'Username atau email', 'text', 'nama@email.com', 'username')}
            ${pw('password', 'Password', reg ? 'new-password' : 'current-password')}
            ${reg ? pw('password_confirmation', 'Ulangi password', 'new-password') : ''}
            </div>
            ${S.loginError ? `<div class="red">${esc(S.loginError)}</div>` : ''}
            ${S.loginInfo ? `<div class="blue">${esc(S.loginInfo)}</div>` : ''}
            <button class="btn" type="submit"${attr('disabled', !!S.busy)}>${S.busy ? 'Memeriksa...' : reg ? 'Daftar' : 'Masuk'}</button>
            ${reg ? '' : `<button type="button" class="btn-text center" data-act="forgot"${attr('disabled', !!S.busy)}>Lupa atau belum punya password?</button>`}
            ${CFG.apk ? `<a class="btn outline" href="${esc(CFG.unduh)}" style="text-decoration:none">${ic('download', 'sm')}Unduh aplikasi Android ${esc(CFG.apk.version)}</a>` : ''}
        </form>`;
    }

    let gisReady = false;
    function mountGoogle(tries = 0) {
        const el = document.getElementById('gbtn');
        if (!el || el.childElementCount) return;
        const g = window.google?.accounts?.id;
        if (!g) { if (tries < 40) setTimeout(() => mountGoogle(tries + 1), 250); return; }
        if (!gisReady) {
            g.initialize({
                client_id: CFG.googleClientId,
                callback: async r => {
                    S.busy = true; S.loginError = null; render();
                    S.loginError = await enter(api('/login/google', { id_token: r.credential, device_name: 'Web' }));
                    S.busy = false; render();
                },
            });
            gisReady = true;
        }
        g.renderButton(el, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(392, el.clientWidth || 320), locale: 'id' });
    }

    // ---------- kerangka utama ----------

    const TABS = [['home', 'Beranda', 'home', ''], ['pos', 'Pos', 'money', 'pos'], ['add', 'Catat', 'add', 'catat'], ['split', 'Bagi uang', 'pie', 'bagi'], ['progress', 'Progres', 'chart', 'progres'], ['app', 'Akun', 'user', 'akun']];

    function shell(v) {
        const body = { home: homeScreen, pos: () => '<div id="pos-root" class="pos-root"></div>', add: addScreen, split: splitScreen, progress: progressScreen, app: accountScreen }[S.tab](v);
        return `<div class="shell"><nav class="nav" aria-label="Menu"><div class="brand"><img src="${CFG.assets}/logo.svg" alt="" width="32" height="32">Roadmap</div>${TABS.map(([t, label, icon, route]) =>
            `<button class="${S.tab === t ? 'on' : ''}" data-act="go" data-arg="${route}"${S.tab === t ? ' aria-current="page"' : ''}><span class="pill">${ic(icon)}</span>${label}</button>`).join('')}${deployInfo()}</nav>
            <main class="content ${S.tab === 'home' ? 'gap16' : ''}${S.tab === 'pos' ? ' wide' : ''}">${body}</main></div>${snackHtml()}${sheetHtml(v)}`;
    }

    function deployInfo() {
        const d = CFG.deploy;
        if (!d) return '';
        const t = new Date(d.time).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        return `<div class="deploy t-small muted" title="Kode terakhir di-deploy ke server">Deploy terakhir<br>${esc(t)}${d.commit ? ` · ${esc(d.commit)}` : ''}</div>`;
    }

    function syncStatus() {
        if (S.syncing) return '<span class="t-small muted">Menyinkronkan...</span>';
        if (S.syncError) return `<span class="t-small red">${esc(S.syncError)}</span>`;
        if (Object.values(db.recs).some(r => r.dirty)) return '<span class="t-small muted">Belum terkirim</span>';
        return `<span class="t-small teal row gap4">${ic('check', 'xs')}Tersimpan online</span>`;
    }

    // ---------- 03 Beranda ----------

    const goalLabel = (g, c) => (g === 'FIRE1' ? F.short(c.fireMin) : g === 'FIRE2' ? F.short(c.fireFull) : GOAL[g]);

    function goalRow(icon, bg, fg, name, noteText, part) {
        const p = clamp(part, 0, 1);
        return `<div class="row gap12">${tile(icon, bg, fg)}<div class="grow col gap6"><div class="row"><span class="t-strong grow">${esc(name)}</span><span class="t-smallb">${Math.round(p * 100)}%</span></div>${bar(p, fg)}<span class="t-small muted">${esc(noteText)}</span></div></div>`;
    }

    function homeScreen(v) {
        const c = v.config, e = v.snap.entries;
        const goals = [];
        if (c.car > 0) {
            const n = totalMonths(c.start, c.carEnd), paid = paidMonths(e, CAT.CAR, c.start, c.carEnd);
            if (paid < n) goals.push(goalRow('car', V('blue-soft'), V('blue'), 'Mobil lunas', `${n - paid} cicilan lagi`, paid / n));
        }
        if (c.card > 0) goals.push(goalRow('card', V('amber-soft'), V('amber'), 'Kartu kredit lunas', v.now.card < 1 ? 'Lunas' : `Sisa ${F.short(v.now.card)}`, 1 - v.now.card / c.card));
        const target = emergencyTarget(c, v.planNow);
        if (target > 0) goals.push(goalRow('shield', V('teal-soft'), V('teal'), `Dana darurat ${c.emergencyMonths} bulan`, `${F.short(v.now.emergency).replace(/ juta$/, '')} dari ${F.short(target)}`, v.now.emergency / target));
        if (c.house2 > 0) {
            const n = totalMonths(c.start, c.houseEnd), paid = paidMonths(e, CAT.HOUSE, c.start, c.houseEnd);
            goals.push(goalRow('home', V('blue-soft'), V('mid'), 'Rumah lunas', `${n - paid} cicilan lagi`, paid / n));
        }
        // Cicilan lain: berapa bulan yang sudah dicatat dibanding jumlah cicilannya.
        c.others.filter(d => d.amount > 0).forEach(d => {
            const n = debtMonths(c, d), paid = paidMonths(e, d.name, d.from ?? c.start, d.end);
            if (n > 0 && paid < n) goals.push(goalRow('money', V('blue-soft'), V('blue-dark'), `${d.name} lunas`, `${paid} dari ${n} cicilan`, paid / n));
        });
        // Tabungan sekolah yang sedang berjalan: uang terkumpul dibanding biaya saat dibayar.
        c.schools.filter(s => s.amount > 0 && v.month >= s.from && v.month <= s.pay).forEach(s => {
            const cost = schoolCost(c, s);
            const saved = sum(e.filter(x => x.kind === 'OUT' && x.category === s.name && dayYm(x.date) >= s.from && dayYm(x.date) <= s.pay).map(x => x.amount));
            goals.push(goalRow('school', V('purple-soft'), V('purple'), s.name, `Terkumpul ${F.short(saved)} dari ${F.short(cost)}, bayar ${F.monthShort(s.pay)}`, saved / cost));
        });
        goals.push(goalRow('trend', V('purple-soft'), V('purple'), 'FIRE minimum', `${F.short(v.now.invest)} dari ${F.short(c.fireMin)}`, v.now.invest / c.fireMin));

        return `<div class="row" style="margin-top:8px"><div class="grow col gap4"><h1 class="t-title">${F.month(v.month)}</h1>${syncStatus()}</div>
                <button class="icon-btn" data-act="go" data-arg="rencana" aria-label="Pengaturan rencana" title="Pengaturan rencana">${ic('settings')}</button></div>
            <div class="dark-card"><div class="row top"><div class="grow col"><span class="t-head white">Jalan ke bebas finansial</span>
                <span class="t-small on-ink">${v.started ? `Bulan ${v.index + 1} dari ${PLAN_MONTHS}` : `Mulai ${F.monthShort(c.start)}`}</span></div>${statusBadge(v)}</div>${road(v)}</div>
            <h2 class="t-head">Tujuan terdekat</h2>
            ${panel(goals.join(''))}
            <div class="row"><h2 class="t-head grow">Catatan terakhir</h2>${e.length ? '<button class="link" data-act="go" data-arg="riwayat">Lihat semua</button>' : ''}</div>
            ${panel(e.length ? e.slice(0, 4).map(x => entryRow(x)).join('') : `<span class="muted">Belum ada catatan.</span>${btn('Catat uang masuk', 'go', { arg: 'catat' })}`)}`;
    }

    /** Badge di kartu gelap: kuning bila sesuai rencana, merah bila tertinggal. */
    function statusBadge(v) {
        const b = [...v.snap.balances].reverse().find(x => x.month >= v.config.start);
        let gap = 0;
        if (b) {
            const p = v.plan[totalMonths(v.config.start, b.month) - 1];
            if (p) gap = (b.emergency + b.invest - b.card) - (p.emergency + p.invest - p.cardLeft);
        }
        const ok = gap >= -500000;
        return `<span class="badge" style="background:${ok ? V('amber') : V('red')};color:${ok ? V('ink') : '#fff'}">${ok ? 'Sesuai rencana' : `Tertinggal ${F.short(-gap)}`}</span>`;
    }

    // Peta jalan berkelok (Home.kt Road): garis lurus dan setengah lingkaran, panjang total ±934 satuan.
    const SLOTS = [112, 208, 460, 742, 880];
    const ROAD = [
        { len: 262, at: s => [14 + s, 152] },
        { len: Math.PI * 28, at: s => { const t = Math.PI / 2 - s / 28; return [276 + 28 * Math.cos(t), 124 + 28 * Math.sin(t)]; } },
        { len: 234, at: s => [276 - s, 96] },
        { len: Math.PI * 28, at: s => { const t = Math.PI / 2 + s / 28; return [42 + 28 * Math.cos(t), 68 + 28 * Math.sin(t)]; } },
        { len: 262, at: s => [42 + s, 40] },
    ];
    const ROAD_LEN = sum(ROAD.map(r => r.len));
    function roadAt(d) {
        let rest = clamp(d * (ROAD_LEN / 934), 0, ROAD_LEN);
        for (const seg of ROAD) { if (rest <= seg.len) return seg.at(rest); rest -= seg.len; }
        return [304, 40];
    }

    function road(v) {
        const goals = v.milestones.slice(0, SLOTS.length);
        const here = roadDistance(v, goals.map(g => g[1]));
        const d = 'M14 152 L276 152 A28 28 0 0 0 276 96 L42 96 A28 28 0 0 1 42 40 L304 40';
        const textX = (x, t, size) => clamp(x, t.length * size * 0.3, 318 - t.length * size * 0.3);
        const desc = goals.map(([g, m]) => `${goalLabel(g, v.config)}: ${m != null ? F.month(m) : 'belum tercapai dalam 10 tahun'}`).join(', ');
        let out = `<svg class="road" viewBox="0 0 318 200" role="img" aria-label="Peta jalan. ${esc(desc)}">
            <path d="${d}" fill="none" stroke="${V('road')}" stroke-width="16" stroke-linecap="round"/>
            <path d="${d}" fill="none" stroke="${V('road-dash')}" stroke-width="1.5" stroke-dasharray="7 8"/>
            <path d="${d}" fill="none" stroke="${V('amber')}" stroke-width="16" stroke-linecap="round" stroke-dasharray="${here * (ROAD_LEN / 934)} 2000"/>`;
        goals.forEach(([g, m], i) => {
            const [x, y] = roadAt(SLOTS[i]);
            const name = goalLabel(g, v.config), date = m != null ? F.monthShort(m) : 'di luar rencana';
            out += `<circle cx="${x}" cy="${y}" r="7" fill="${SLOTS[i] <= here ? V('amber') : V('ink')}" stroke="#fff" stroke-width="3"/>
                <text x="${textX(x, name, 12)}" y="${y + 22}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${esc(name)}</text>
                <text x="${textX(x, date, 11)}" y="${y + 36}" text-anchor="middle" font-size="11" fill="${V('on-ink')}">${esc(date)}</text>`;
        });
        const [mx, my] = roadAt(here);
        out += `<circle cx="${mx}" cy="${my}" r="11" fill="${V('amber')}" stroke="#fff" stroke-width="3"/>
            <text x="${clamp(mx, 16, 302)}" y="${my - 17}" text-anchor="middle" font-size="12" font-weight="700" fill="${V('amber')}">Anda</text></svg>`;
        return out;
    }

    /** Posisi hari ini di jalan: di antara dua tujuan, sebanding dengan waktu yang sudah berjalan. */
    function roadDistance(v, dates) {
        let fromD = 24, from = v.config.start;
        for (let i = 0; i < dates.length; i++) {
            const d = dates[i];
            if (d == null) return fromD;
            if (v.month <= d) {
                const all = Math.max(1, totalMonths(from, d) - 1);
                const gone = clamp(totalMonths(from, v.month) - 1, 0, all);
                return fromD + ((SLOTS[i] - fromD) * gone) / all;
            }
            fromD = SLOTS[i]; from = d;
        }
        return fromD;
    }

    // ---------- 13 / 14 Semua catatan ----------

    function historyScreen(v) {
        const groups = new Map();
        v.snap.entries.forEach(e => { const m = dayYm(e.date); if (!groups.has(m)) groups.set(m, []); groups.get(m).push(e); });
        let html = backTitle('Semua catatan') + '<div style="height:4px"></div>';
        groups.forEach((list, m) => {
            html += `<h2 class="t-head">${F.month(m)}</h2>` + panel(list.map(e => entryRow(e,
                `<button class="icon-btn sq" data-act="delEntry" data-arg="${esc(e.id)}" aria-label="Hapus ${esc(e.category)}" title="Hapus">${ic('trash', 'sm')}</button>`)).join(''), '');
        });
        if (!groups.size) html += '<span class="muted">Belum ada catatan.</span>';
        return `<div class="page" style="padding-bottom:96px">${html}</div>${snackHtml()}`;
    }

    // ---------- 04 / 05 / 06 Catat uang ----------

    const expenseCats = c => [...EXPENSE_CATS.slice(0, -1), ...[...c.others.map(o => o.name), ...c.schools.map(s => s.name)].filter((n, i, a) => !EXPENSE_CATS.includes(n) && a.indexOf(n) === i), CAT.OTHER];

    function addScreen(v) {
        const A = S.add || (S.add = { kind: 'IN', digits: '', cat: INCOME_CATS[0], date: todayEpoch() });
        const cats = A.kind === 'IN' ? INCOME_CATS : expenseCats(v.config);
        if (!cats.includes(A.cat)) A.cat = cats[0];
        const amount = Number(A.digits) || 0;
        const today = todayEpoch(), other = A.date !== today && A.date !== today - 1;
        const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'del'];
        return `${title('Catat uang')}
            ${segments(['Uang masuk', 'Uang keluar'], A.kind === 'IN' ? 0 : 1, 'kind')}
            <div class="col center" style="padding:4px 0"><span class="t-small muted">Jumlah</span><span class="amount ${A.digits.length > 9 ? 'long' : ''}">${F.rp(amount)}</span></div>
            <div class="chips" role="radiogroup" aria-label="Kategori">${cats.map(c => chip(c, c === A.cat, 'cat', c)).join('')}</div>
            <div class="keypad">${keys.map(k => `<button data-act="key" data-arg="${k}"${k === 'del' ? ' aria-label="Hapus angka"' : ''}>${k === 'del' ? ic('del') : k}</button>`).join('')}</div>
            <div class="chips">${chip('Hari ini', A.date === today, 'date', String(today))}${chip('Kemarin', A.date === today - 1, 'date', String(today - 1))}
                <label class="chip ${other ? 'on' : ''}" data-act="pickDate" tabindex="0" role="button">${esc(other ? F.dayLong(A.date) : 'Tanggal lain')}<input type="date" tabindex="-1" aria-hidden="true" data-ch="pickDate" value="${dayIso(A.date)}"></label></div>
            ${btn(`Simpan, ${F.dayFull(A.date)}`, 'saveEntry', { disabled: amount <= 0 })}
            <span class="t-small muted center">Bisa juga mengetik angka dengan keyboard, lalu Enter untuk simpan.</span>`;
    }

    // ---------- 07 / 08 Bagi uang ----------

    const OTHER_COLORS = ['#3E6DB5', '#6B8FC9', '#9FB6DD'];
    const SCHOOL_COLORS = ['#B9C9E6', '#CBB8EC', '#A9D6CE'];

    function splitData(base) {
        const v = S.splitSel != null && S.splitSel !== base.month ? makeView(base.snap, S.splitSel) || base : base;
        const key = v.month + '|' + v.moneyIn;
        if (S.splitKey !== key) { S.splitKey = key; S.millions = v.moneyIn > 0 ? v.moneyIn / 1e6 : v.planNow.income / 1e6; }
        const c = v.config;
        const m = split(c, v.month, S.millions * 1e6, v.before.card, v.before.emergency, v.before.invest);
        const cardEnd = (v.milestones.find(g => g[0] === 'CARD') || [])[1];
        const parts = [
            { name: 'Cicilan mobil', note: `Lunas ${F.monthShort(c.carEnd)}`, want: m.car, color: V('blue-dark'), cat: CAT.CAR },
            { name: 'Belanja dan hidup', note: 'Makan, listrik, transport', want: m.living, color: V('blue'), cat: CAT.LIVING },
            { name: 'Cicilan rumah', note: v.month < c.houseFloat ? `Naik ${F.short(c.house2)} mulai ${F.monthName(c.houseFloat)}` : `Sampai ${F.monthShort(c.houseEnd)}`, want: m.house, color: V('mid'), cat: CAT.HOUSE },
            ...[...m.others.entries()].map(([n, a], i) => { const d = c.others.find(o => o.name === n); return { name: n, note: d ? `Lunas ${F.monthShort(d.end)}` : '', want: a, color: OTHER_COLORS[i % 3], cat: n }; }),
            { name: 'Sekolah', note: 'SPP dan kebutuhan bulanan', want: m.school, color: V('pale'), cat: CAT.SCHOOL },
            ...c.schools.filter(s => v.month >= s.from && v.month <= s.pay).map((s, i) => ({ name: s.name, note: `Tabungan, dibayar ${F.monthShort(s.pay)}`, want: schoolCost(c, s) / totalMonths(s.from, s.pay), color: SCHOOL_COLORS[i % 3], cat: s.name })),
            { name: 'Cicilan kartu kredit', note: cardEnd != null ? `Lunas ${F.monthShort(cardEnd)}` : '', want: m.cardPay, color: V('purple'), cat: CAT.CARD },
        ].filter(p => p.want > 0);
        let left = S.millions * 1e6;
        const rows = parts.map(p => { const got = clamp(left, 0, p.want); left -= got; return { p, got, short: p.want - got }; });
        rows.push({ p: { name: 'Dana darurat', note: m.toEmergency > 0 ? 'Sisa bulan ini' : 'Belum terisi', want: m.toEmergency, color: V('amber'), cat: CAT.EMERGENCY }, got: m.toEmergency, short: 0 });
        if (m.toInvest > 0) rows.push({ p: { name: 'Investasi', note: 'Untuk FIRE', want: m.toInvest, color: V('teal'), cat: CAT.INVEST }, got: m.toInvest, short: 0 });
        const paidEntries = {};
        v.monthEntries.filter(e => e.kind === 'OUT').forEach(e => (paidEntries[e.category] ||= []).push(e));
        return { v, m, rows, paidEntries };
    }

    function splitScreen(base) {
        const { v, m, rows, paidEntries } = splitData(base);
        const now = nowYm(), first = v.config.start, last = first + PLAN_MONTHS - 1;
        const total = sum(rows.map(r => r.got));
        const list = rows.map(({ p, got, short }, i) => {
            const done = sum((paidEntries[p.cat] || []).map(e => e.amount));
            const amount = Math.round((got > 0 ? got : p.want) / 1000) * 1000;
            const status = done > 0 && done < amount * 0.95 ? `<span class="t-smallb amber-ink">Dibayar ${F.rp(done)} dari ${F.rp(amount)}</span>`
                : done > 0 ? `<span class="t-smallb teal">Dibayar ${F.rp(done)}</span>`
                    : short > 1 ? `<span class="t-smallb red">Kurang ${F.short(short)}</span>`
                        : p.note ? `<span class="t-small muted">${esc(p.note)}</span>` : '';
            const full = done > 0 && done >= amount * 0.95, part = done > 0 && !full;
            return `<div class="row"><span class="dot" style="background:${p.color}"></span><div class="grow col"><span class="t-strong">${esc(p.name)}</span>${status}</div>
                <span class="t-strong">${F.jt(got)}</span>
                <button class="paid ${full ? 'full' : part ? 'part' : ''}" data-act="pay" data-arg="${i}"${attr('disabled', !(done > 0 || amount > 0))} aria-label="Catat pembayaran ${esc(p.name)}" title="Catat pembayaran">${full ? ic('check', 'sm') : part ? '½' : ''}</button></div>`;
        }).join('');
        const ok = m.short < 1, extra = m.toEmergency + m.toInvest;
        return `<div class="row" style="margin-top:8px"><div class="grow col"><h1 class="t-title">Bagi uang</h1>
                ${v.month !== now ? `<button class="muted" style="text-align:left" data-act="splitNow">${F.month(v.month)}</button>` : `<span class="muted">${F.month(v.month)} · bulan ini</span>`}</div>
                <button class="icon-btn" data-act="splitMonth" data-arg="-1"${attr('disabled', v.month <= first)} aria-label="Bulan sebelumnya">${ic('left')}</button>
                <button class="icon-btn" data-act="splitMonth" data-arg="1"${attr('disabled', v.month >= last)} aria-label="Bulan berikutnya">${ic('right')}</button></div>
            ${v.month !== now ? '<span class="t-small muted">Ketuk nama bulan untuk kembali ke bulan ini.</span>' : ''}
            <div class="panel" style="flex-direction:row;align-items:center;padding:12px"><button class="step" data-act="millions" data-arg="-1" aria-label="Kurangi satu juta">${ic('minus')}</button>
                <div class="grow col center"><span class="t-small muted">${v.moneyIn > 0 ? 'Uang bulan ini' : 'Target bulan ini'}</span><span class="t-big">${F.short(S.millions * 1e6)}</span></div>
                <button class="step" data-act="millions" data-arg="1" aria-label="Tambah satu juta">${ic('plus')}</button></div>
            <div class="panel split"><div class="stack">${total >= 1 ? rows.filter(r => r.got > 0).map(r => `<span style="flex:${r.got / total};background:${r.p.color}"></span>`).join('') : ''}</div>
                <div class="grow col gap12">${list}</div></div>
            <span class="t-small muted">Ketuk lingkaran untuk mencatat pembayaran. Boleh sebagian; lingkaran kuning berarti belum penuh.</span>
            ${note(ok ? 'check' : 'warn',
                !ok ? `Masih kurang ${F.short(m.short)}. Cari tambahan, jangan ditutup kartu kredit.`
                    : extra > 0 ? `Semua kebutuhan tertutup. Sisa ${F.short(extra)} masuk ${m.toInvest > 0 ? 'dana darurat dan investasi' : 'dana darurat'}.`
                        : 'Pas untuk semua kebutuhan bulan ini.',
                ok ? V('teal-soft') : V('amber-soft'), ok ? V('teal-dark') : V('amber-ink'))}`;
    }

    function paySheet(p) {
        const val = Number(p.amount) || 0;
        const partial = val >= 1 && val < p.plan - p.done;
        return sheetWrap(`<h2 class="t-title">${esc(p.name)}</h2>
            <span class="muted">Rencana bulan ini ${F.rp(p.plan)}${p.done > 0 ? `. Sudah dibayar ${F.rp(p.done)}.` : '.'}</span>
            ${moneyInput('pay-amount', p.done > 0 ? 'Tambah pembayaran' : 'Jumlah dibayar', p.amount, 'data-arg="pay" autofocus')}
            ${partial ? `<span class="t-small amber-ink">Sebagian: ${Math.floor(((p.done + val) * 100) / Math.max(1, p.plan))}% dari rencana.</span>` : ''}
            ${btn('Simpan', 'paySave', { disabled: val <= 0 })}
            ${p.done > 0 ? btn('Batalkan pembayaran bulan ini', 'payUndo', { kind: 'soft' }) : btn('Batal', 'closeSheet', { kind: 'soft' })}`);
    }

    // ---------- 09 / 10 / 11 Progres ----------

    function monthStats(v) {
        const by = new Map();
        v.snap.entries.forEach(e => { const m = dayYm(e.date); if (!by.has(m)) by.set(m, []); by.get(m).push(e); });
        const out = [];
        for (let i = 0; i <= v.index; i++) {
            const p = v.plan[i], list = by.get(p.month) || [];
            const planSave = p.toEmergency + p.toInvest;
            const saved = sum(list.filter(e => e.kind === 'OUT' && (e.category === CAT.EMERGENCY || e.category === CAT.INVEST)).map(e => e.amount));
            out.push({
                month: p.month, target: incomeFor(v.config, p.month), moneyIn: sum(list.filter(e => e.kind === 'IN').map(e => e.amount)), planSave, saved,
                status: saved <= 0 ? 0 : planSave < 1 || saved >= planSave * 0.95 ? 2 : 1,
                percent: planSave < 1 ? 100 : Math.floor((saved * 100) / planSave),
            });
        }
        return out.reverse();
    }

    function monthRow(s) {
        const current = s.month === nowYm();
        const [text, bg, fg] = s.status === 2 ? ['Nabung penuh', V('teal-soft'), V('teal-dark')]
            : s.status === 1 ? [`Sebagian ${s.percent}%`, V('amber-soft'), V('amber-ink')]
                : [current ? 'Belum nabung' : 'Tidak nabung', current ? V('track') : V('red-soft'), current ? V('muted') : V('red')];
        const part = s.planSave < 1 ? (s.saved > 0 ? 1 : 0) : s.saved / s.planSave;
        return `<div class="col gap6"><div class="row"><span class="t-strong grow">${F.month(s.month)}${current ? ' (berjalan)' : ''}</span><span class="badge" style="background:${bg};color:${fg};padding:3px 10px">${text}</span></div>
            <span class="t-small muted">Masuk ${F.short(s.moneyIn)} dari target ${F.short(s.target)}</span>
            <span class="t-small muted">Nabung ${F.short(s.saved)} dari rencana ${F.short(s.planSave)}</span>${bar(part, s.status === 2 ? V('teal') : V('amber'))}</div>`;
    }

    function chart(points, target, desc) {
        const top = Math.max(Math.max(...points.map(p => p.value)), target * 1.15, 1);
        const frac = target / top;
        return `<div class="col gap6" role="img" aria-label="${esc(desc)}"><span class="t-small muted" style="align-self:flex-end">${F.short(top)}</span>
            <div class="chart">${points.map(p => `<span style="height:${clamp(p.value / top, 0.012, 1) * 100}%;background:${p.real ? V('blue') : V('plan')}"></span>`).join('')}
            ${target > 0 ? `<div class="target" style="bottom:${frac * 100}%"><b>Target ${F.short(target)}</b></div>` : ''}</div><hr class="div"></div>`;
    }

    function progressScreen(v) {
        const tab = S.progressTab, c = v.config;
        const real = new Map(v.snap.balances.map(b => [b.month, b]));
        const months = Math.min(Math.max(12, c.cardMonths), PLAN_MONTHS);
        const monthly = (plan, actual) => v.plan.slice(0, months).map(p => (real.has(p.month) ? { value: actual(real.get(p.month)), real: true } : { value: plan(p), real: false }));
        let points;
        if (tab === 0) points = monthly(p => p.cardLeft, b => b.card);
        else if (tab === 1) points = monthly(p => p.emergency, b => b.emergency);
        else {
            // FIRE dilihat per akhir tahun; tahun berjalan memakai saldo terakhir yang diisi.
            points = [];
            for (let i = 0; i < v.plan.length; i += 12) {
                const y = v.plan.slice(i, i + 12);
                const got = y.map(p => real.get(p.month)).filter(Boolean).pop();
                points.push(got ? { value: got.invest, real: true } : { value: y[y.length - 1].invest, real: false });
            }
        }
        const goals = Object.fromEntries(v.milestones);
        const target = tab === 1 ? emergencyTarget(c, v.planNow) : tab === 2 ? c.fireFull : 0;
        let head, value, change;
        if (tab === 0) {
            head = 'Sisa utang kartu kredit'; value = v.now.card;
            const down = c.card - v.now.card;
            change = down > 1 ? `Turun ${F.short(down)} sejak mulai` : goals.CARD != null ? `Lunas menurut rencana: ${F.monthShort(goals.CARD)}` : '';
        } else if (tab === 1) {
            head = 'Dana darurat terkumpul'; value = v.now.emergency;
            const up = v.now.emergency - v.before.emergency;
            change = up > 1 ? `Naik ${F.short(up)} dari bulan lalu` : `Target ${F.short(target)}`;
        } else {
            head = 'Dana FIRE terkumpul'; value = v.now.invest;
            const firstYear = v.plan.find(p => p.invest > 0)?.month;
            const done = goals.FIRE2 != null ? `target tercapai ${F.monthShort(goals.FIRE2)}` : 'target belum tercapai dalam 10 tahun';
            change = (firstYear != null && v.now.invest < 1 ? `Mulai diisi ${yOf(firstYear)}, ` : '') + done;
        }
        const endMonth = v.plan[points.length - 1].month;
        const endLabel = tab === 2 ? String(yOf(v.plan[v.plan.length - 1].month)) : F.monthShort(endMonth) + (tab === 0 && goals.CARD === endMonth ? ', lunas' : '');
        const next = [
            ...v.milestones.filter(g => g[1] != null).map(([g, m]) => ({ month: m, goal: g })),
            ...c.schools.map(s => ({ month: s.pay, name: s.name, amount: s.amount })),
            ...c.others.filter(d => d.amount > 0).map(d => ({ month: d.end, name: d.name, amount: d.amount, debt: true })),
        ].filter(n => n.month >= v.month).sort((a, b) => a.month - b.month).slice(0, 4);

        return `${title('Progres')}
            ${segments(['Kartu kredit', 'Dana darurat', 'FIRE'], tab, 'ptab')}
            ${panel(`<div class="col"><span class="t-small muted">${head}</span><span class="t-big">${value < 1 && tab === 2 ? 'Rp0' : F.short(value)}</span>
                ${change ? `<span class="t-small teal">${esc(change.charAt(0).toUpperCase() + change.slice(1))}</span>` : ''}</div>
                ${chart(points, target, `${head}. Rencana dari ${F.short(points[0].value)} ke ${F.short(points[points.length - 1].value)}`)}
                <div class="row"><span class="t-small muted grow">${tab === 2 ? yOf(c.start) : F.monthShort(c.start)}</span><span class="t-small muted">${endLabel}</span></div>
                <div class="row gap16"><span class="legend t-small muted"><i style="background:${V('blue')}"></i>Sudah terjadi</span><span class="legend t-small muted"><i style="background:${V('plan')}"></i>Rencana</span></div>`)}
            ${tab === 2 ? fireTeaser(v) : ''}
            ${btn('Isi saldo akhir bulan', 'balance')}
            <div class="row" style="margin-top:4px"><h2 class="t-head grow">Tiap bulan</h2><button class="link" data-act="go" data-arg="bulanan">Lihat semua</button></div>
            ${panel(monthStats(v).slice(0, 3).map(monthRow).join('<hr class="div">') || '<span class="muted">Rencana belum dimulai.</span>')}
            <h2 class="t-head" style="margin-top:4px">Berikutnya</h2>
            ${panel(next.length ? next.map(nextRow).join('') : '<span class="muted">Semua tujuan sudah tercapai.</span>')}`;
    }

    function nextRow(n) {
        const [icon, bg, fg] = { CAR: ['car', V('blue-soft'), V('blue-dark')], CARD: ['card', V('amber-soft'), V('amber-ink')], HOUSE: ['home', V('blue-soft'), V('blue-dark')], FIRE1: ['trend', V('purple-soft'), V('purple')], FIRE2: ['trend', V('purple-soft'), V('purple')] }[n.goal]
            || (n.debt ? ['money', V('blue-soft'), V('blue-dark')] : ['school', V('blue-soft'), V('blue-dark')]);
        const [name, sub] = {
            CAR: ['Cicilan mobil terakhir', 'Setelah ini uangnya untuk kartu kredit'], CARD: ['Kartu kredit lunas', 'Bebas bunga kartu kredit'],
            HOUSE: ['Rumah lunas', 'Cicilan rumah selesai'], FIRE1: [`${GOAL.FIRE1} tercapai`, 'Dana investasi cukup'], FIRE2: [`${GOAL.FIRE2} tercapai`, 'Dana investasi cukup'],
        }[n.goal] || [`${n.name} lunas`, n.debt ? `Cicilan terakhir ${F.short(n.amount)}` : `Bayar ${F.short(n.amount)}`];
        return `<div class="row gap12">${tile(icon, bg, fg)}<div class="grow col"><span class="t-strong">${esc(name)}</span><span class="t-small muted">${esc(sub)}</span></div><span class="t-smallb">${F.monthShort(n.month)}</span></div>`;
    }

    function balanceSheet(v, b) {
        const months = [v.month - 1, v.month].filter(m => m >= v.config.start);
        const labels = { card: 'Sisa utang kartu kredit', emergency: 'Dana darurat', invest: 'Total investasi' };
        const keys = ['card', 'emergency', 'invest'];
        const first = keys[clamp(S.progressTab, 0, 2)];
        const order = [first, ...keys.filter(k => k !== first)];
        return sheetWrap(`<div class="col gap4"><h2 class="t-title">Saldo akhir ${F.month(b.month)}</h2><span class="muted">Isi angka yang tertera di rekening dan tagihan.</span></div>
            ${months.length > 1 ? segments(months.map(F.monthShort), months.indexOf(b.month), 'balMonth') : ''}
            ${order.map((k, i) => (i === 1 ? '<span class="t-small muted" style="margin-top:4px">Saldo lain</span>' : '') + moneyInput('bal-' + k, labels[k], b[k], `data-arg="bal:${k}"${i === 0 ? ' autofocus' : ''}`)).join('')}
            <div style="height:4px"></div>${btn('Simpan saldo', 'balSave')}${btn('Batal', 'closeSheet', { kind: 'soft' })}`);
    }

    function openBalance(v, month) {
        const months = [v.month - 1, v.month].filter(m => m >= v.config.start);
        const m = month ?? (new Date().getDate() <= 15 ? months[0] : months[months.length - 1]);
        const p = position(v.config, v.snap.entries, v.snap.balances, m);
        S.sheet = { type: 'balance', month: m, card: Math.trunc(p.card), emergency: Math.trunc(p.emergency), invest: Math.trunc(p.invest) };
    }

    function monthlyScreen(v) {
        const stats = monthStats(v);
        const past = stats.slice(stats[0]?.month === nowYm() ? 1 : 0);
        return `<div class="page">${backTitle('Tiap bulan')}
            ${panel(`<span class="t-small on-ink">Ringkasan</span><span class="t-title white">Nabung ${past.filter(s => s.saved > 0).length} dari ${past.length} bulan</span>
                <span class="t-small on-ink">${past.filter(s => s.status === 2).length} penuh · ${past.filter(s => s.status === 1).length} sebagian · ${past.filter(s => s.status === 0).length} tidak nabung</span>
                <span class="t-small on-ink">Total ditabung ${F.short(sum(stats.map(s => s.saved)))} dari rencana ${F.short(sum(stats.map(s => s.planSave)))}</span>`, 'dark')}
            <span class="t-small muted">Tabungan dihitung dari catatan Dana darurat dan Investasi.</span>
            ${panel(stats.map(monthRow).join('<hr class="div">') || '<span class="muted">Rencana belum dimulai.</span>')}</div>`;
    }

    // ---------- Kalkulator FIRE ----------

    const EXTRA = 1e6;

    function fireTeaser(v) {
        const c = v.config.calc;
        const r = fireResult(c, c.initial ?? v.now.invest);
        return `<button class="panel dark" style="flex-direction:row;align-items:center;text-align:left;padding:18px" data-act="go" data-arg="fire">
            <div class="grow col gap4"><span class="on-ink">Kalkulator FIRE</span><span class="amber" style="font-size:20px;line-height:28px;font-weight:700">${r.months != null ? duration(r.months) : 'Belum tercapai'}</span>
            <span class="t-small on-ink">Investasi ${F.short(c.monthly)} per bulan</span></div>
            <span class="t-strong" style="background:${V('amber')};color:${V('ink')};border-radius:14px;padding:12px 18px">Hitung</span></button>`;
    }

    const SLIDES = [
        ['spend', 'Pengeluaran per bulan saat pensiun', 1, 30, 0.5, true],
        ['monthly', 'Investasi per bulan', 0, 20, 0.25, true],
        ['initial', 'Dana awal', 0, 500, 1, true],
        ['returnRate', 'Hasil investasi per tahun', 0, 15, 0.5, false],
        ['tax', 'Pajak hasil investasi', 0, 20, 1, false],
        ['withdraw', 'Penarikan per tahun saat pensiun', 2, 10, 0.5, false],
    ];
    const fireStart = v => S.calc.initial ?? v.now.invest;
    const slideValue = (k, v) => (k === 'initial' ? fireStart(v) : S.calc[k]);
    const slideShown = (k, v) => (['spend', 'monthly', 'initial'].includes(k) ? F.short(slideValue(k, v)) : percent(S.calc[k]));

    function fireScreen(v) {
        S.calc ||= { ...v.config.calc };
        return `<div class="page">${backTitle('Kalkulator FIRE')}<div id="fire-out" class="col gap12">${fireOut(v)}</div>
            ${panel(`<h2 class="t-head">Geser untuk mencoba</h2>${SLIDES.map(([k, label, min, max, step, money]) => {
                const val = slideValue(k, v) / (money ? 1e6 : 0.01);
                return `<div class="col"><div class="row"><label class="muted grow" for="s-${k}">${label}</label>
                    <button class="val-pill" id="pill-${k}"${money ? ` data-act="fireEdit" data-arg="${k}" title="Ketik angka"` : ' tabindex="-1"'}>${esc(slideShown(k, v))}</button></div>
                    <input type="range" id="s-${k}" min="${min}" max="${max}" step="${step}" value="${clamp(val, min, max)}" data-in="slide" data-arg="${k}"></div>`;
            }).join('')}
            <div id="fire-follow">${fireFollow(v)}</div>`)}
            <span class="t-small muted">Target = pengeluaran setahun dibagi persen penarikan. Ini perkiraan, bukan jaminan, dan belum menghitung kenaikan harga.</span>
            <button class="btn-text" data-act="fireReset">Kembalikan ke angka awal</button></div>${sheetHtml(v)}`;
    }

    const fireFollow = v => (S.calc.initial != null ? `<button class="btn-text" data-act="fireFollow">Ikuti saldo investasi, ${F.short(v.now.invest)}</button>` : '');

    function fireOut(v) {
        const start = fireStart(v);
        const r = fireResult(S.calc, start);
        const more = fireResult({ ...S.calc, monthly: S.calc.monthly + EXTRA }, start);
        const total = Math.max(1, r.deposits + r.growth);
        const saved = r.months != null && more.months != null ? r.months - more.months : 0;
        const when = r.months != null ? (r.months === 0 ? 'Dana sekarang sudah cukup' : `Sekitar ${F.month(nowYm() + r.months)}`) : 'Naikkan investasi atau turunkan pengeluaran';
        return `${panel(`<div class="col"><span class="on-ink">Bebas finansial dalam</span><span class="t-big amber">${r.months != null ? duration(r.months) : 'Belum tercapai'}</span><span class="t-strong white">${when}</span></div>
                ${curve(r, `Dana tumbuh dari ${F.short(start)} menuju target ${F.short(r.target)}`)}
                <div class="row"><span class="t-small on-ink grow">Sekarang</span><span class="t-small amber">Target ${F.short(r.target)}</span></div>`, 'dark')}
            ${panel(`<h2 class="t-head">Dari mana dananya</h2>
                <div class="row" style="height:20px;border-radius:8px;overflow:hidden;gap:2px"><span style="height:100%;flex:${Math.max(0.01, r.deposits / total)};background:${V('blue')}"></span><span style="height:100%;flex:${Math.max(0.01, r.growth / total)};background:${V('teal')}"></span></div>
                <div class="row top">${[['blue', 'Uang yang disetor', r.deposits], ['teal', 'Hasil investasi', r.growth]].map(([col, l, x]) =>
                    `<div class="row top grow"><span style="width:12px;height:12px;border-radius:4px;margin-top:3px;background:${V(col)}"></span><div class="col"><span class="t-small muted">${l}</span><span class="t-head">${F.short(x)}</span></div></div>`).join('')}</div>`)}
            ${saved > 0 ? `<div class="t-strong amber-ink" style="background:${V('amber-soft')};border-radius:16px;padding:16px">Tambah ${F.short(EXTRA)} per bulan, tercapai ${duration(saved)} lebih cepat.</div>` : ''}`;
    }

    function curve(r, desc) {
        const W = 320, H = 140, pad = 8, w = W - 2 * pad, h = H - 2 * pad, base = pad + h;
        const top = Math.max(Math.max(...r.curve), Number.isFinite(r.target) ? r.target : 0, 1);
        const y = val => base - (val / top) * h;
        const ty = y(Math.min(r.target, top));
        let inner = `<line x1="${pad}" y1="${ty}" x2="${pad + w}" y2="${ty}" stroke="${V('amber')}" stroke-opacity=".7" stroke-width="1.5" stroke-dasharray="6 6"/>`;
        if (r.curve.length < 2) inner += `<circle cx="${pad + w}" cy="${y(r.curve[r.curve.length - 1])}" r="7" fill="${V('amber')}"/>`;
        else {
            const pts = r.curve.map((val, i) => [pad + (w * Math.min(i * 12, r.span)) / r.span, y(val)]);
            const line = pts.map(p => p.join(',')).join(' ');
            const [lx, ly] = pts[pts.length - 1];
            inner += `<polygon points="${line} ${lx},${base} ${pad},${base}" fill="${V('pale')}" fill-opacity=".22"/>
                <polyline points="${line}" fill="none" stroke="${V('pale')}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
                <circle cx="${lx}" cy="${ly}" r="7" fill="${V('amber')}"/><circle cx="${lx}" cy="${ly}" r="3" fill="#fff"/>`;
        }
        return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:140px" preserveAspectRatio="none" role="img" aria-label="${esc(desc)}">${inner}</svg>`;
    }

    let calcTimer = 0;
    function saveCalc() {
        clearTimeout(calcTimer);
        const c = snapshot().config;
        if (!S.calc || !c) return;
        if (JSON.stringify(c.calc) !== JSON.stringify(S.calc)) saveConfig({ ...c, calc: { ...S.calc } });
    }
    const saveCalcSoon = () => { clearTimeout(calcTimer); calcTimer = setTimeout(saveCalc, 800); };

    function fireUpdate(v) {
        document.getElementById('fire-out').innerHTML = fireOut(v);
        document.getElementById('fire-follow').innerHTML = fireFollow(v);
        SLIDES.forEach(([k]) => { document.getElementById('pill-' + k).textContent = slideShown(k, v); });
        saveCalcSoon();
    }

    // ---------- 15 Pengaturan rencana ----------

    const getP = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
    const setP = (o, path, val) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = val; };
    const fid = path => 'f-' + path.replace(/[^a-zA-Z0-9]/g, '_');
    const stepOf = v => (v < 5e6 ? 1e5 : v < 50e6 ? 5e5 : v < 500e6 ? 5e6 : 5e7);
    const fresh = (base, used) => { for (let i = 1; ; i++) { const n = i === 1 ? base : `${base} ${i}`; if (!used.includes(n)) return n; } };
    const MONTH_OK = (() => { const i = document.createElement('input'); i.setAttribute('type', 'month'); return i.type === 'month'; })();

    const setRow = (label, field) => `<div class="set-row"><span class="lbl">${label}</span>${field}</div>`;
    const stepper = (label, path, kind, field) => `<div class="stepper"><button data-act="step" data-arg="${kind}|${path}|-1" aria-label="Kurangi ${esc(label)}">${ic('minus', 'sm')}</button>${field}<button data-act="step" data-arg="${kind}|${path}|1" aria-label="Tambah ${esc(label)}">${ic('plus', 'sm')}</button></div>`;

    function moneyRow(label, path, shown) {
        const v = shown ?? getP(S.cfg, path) ?? 0;
        const id = fid(path);
        const text = S.focus === id ? (v ? String(Math.trunc(v)) : '') : F.short(v);
        return setRow(esc(label), stepper(label, path, 'money', `<input id="${id}" class="pill-in" inputmode="numeric" autocomplete="off" aria-label="${esc(label)}" data-in="money" data-arg="${path}" data-short="${esc(F.short(v))}" value="${esc(text)}">`));
    }
    function monthRowSet(label, path) {
        const v = getP(S.cfg, path);
        return setRow(esc(label), stepper(label, path, 'month', `<span style="position:relative;display:inline-flex"><button class="pill-in" style="text-align:right" data-act="pickMonth" aria-label="Pilih bulan ${esc(label)}">${F.monthShort(v)}</button>${MONTH_OK ? `<input type="month" tabindex="-1" aria-hidden="true" style="position:absolute;inset:0;opacity:0;pointer-events:none" data-ch="month" data-arg="${path}" value="${ymStr(v)}">` : ''}</span>`));
    }
    function numRow(label, path, kind) {
        const id = fid(path), v = getP(S.cfg, path);
        const text = S.txt[path] ?? (kind === 'pct' ? pct(v) : String(v));
        return setRow(esc(label), stepper(label, path, kind, `<input id="${id}" class="pill-in ${S.bad[path] ? 'bad' : ''}" inputmode="decimal" autocomplete="off" aria-label="${esc(label)}${kind === 'pct' ? ' (%)' : ''}" data-in="${kind}" data-arg="${path}" value="${esc(text)}">`));
    }
    const group = (icon, name, inner) => panel(`<div class="group-title">${ic(icon)}<h2 class="t-head">${name}</h2></div>${inner}`);
    function item(path, name, error, delAct, inner, editable = true) {
        return `<div class="item"><div class="row">${editable
            ? `<input id="${fid(path + '.name')}" class="name ${error ? 'bad' : ''}" placeholder="Tulis nama" aria-label="Nama pos" maxlength="40" data-in="name" data-arg="${path}.name" value="${esc(name)}">${ic('edit', 'xs')}`
            : `<span class="t-strong grow" style="padding:8px 0">${esc(name)}</span>`}
            ${delAct ? `<button class="icon-btn sq" style="width:36px;height:36px" data-act="${delAct}" aria-label="Hapus ${esc(name)}" title="Hapus">${ic('trash', 'sm')}</button>` : ''}</div>
            ${error && name ? '<span class="t-small red">Nama sudah dipakai, ganti dengan nama lain.</span>' : ''}<div class="col gap12" style="padding-right:6px">${inner}</div></div>`;
    }

    function settingsScreen(first) {
        const base = snapshot().config;
        if (!S.cfg) {
            S.cfg = JSON.parse(JSON.stringify(base || defaultConfig()));
            S.cfg.others.forEach(d => { d.from ??= S.cfg.start; });
            S.cfgStart = JSON.stringify(S.cfg); S.bad = {}; S.txt = {}; S.open = {};
        }
        const c = S.cfg;
        const names = c.others.map(o => o.name);
        const ok = !Object.values(S.bad).some(Boolean) && c.fireMin > 0 && c.fireFull > 0 && names.every(n => n.trim()) && new Set(names).size === names.length
            && c.others.every(d => d.end >= (d.from ?? c.start)) && c.schools.every(s => s.name.trim() && s.pay >= s.from);
        const err = t => `<span class="t-small red">${t}</span>`;

        const others = c.others.map((d, i) => item(`others.${i}`, d.name, !d.name.trim() || names.filter(n => n === d.name).length > 1, `delOther|${i}`,
            moneyRow('Cicilan per bulan', `others.${i}.amount`) + monthRowSet('Cicilan pertama', `others.${i}.from`) + monthRowSet('Cicilan terakhir', `others.${i}.end`)
            + (d.end < (d.from ?? c.start) ? err('Cicilan terakhir harus sesudah cicilan pertama.') : ''))).join('');
        const schools = c.schools.map((s, i) => item(`schools.${i}`, s.name, !s.name.trim(), `delSchool|${i}`,
            moneyRow(`Biaya (harga ${yOf(c.start)})`, `schools.${i}.amount`) + monthRowSet('Mulai menabung', `schools.${i}.from`) + monthRowSet('Dibayar', `schools.${i}.pay`)
            + (s.pay < s.from ? err('Bulan dibayar harus sesudah mulai menabung.') : ''))).join('');
        const income = c.income.map((val, i) => {
            const from = c.start + 12 * i;
            const range = `${F.monthShort(from)} – ${F.monthShort(from + 11)}`;
            const ms = Array.from({ length: 12 }, (_, k) => from + k);
            const changedN = ms.filter(m => ymStr(m) in c.incomeMonths).length;
            const open = S.open[i] ?? changedN > 0;
            return item(`income.${i}`, range, false, i === c.income.length - 1 && c.income.length > 1 ? 'delYear' : null,
                moneyRow('Target tiap bulan', `income.${i}`)
                + `<button class="row gap6 blue t-strong" style="padding:6px 0" data-act="toggleYear" data-arg="${i}">${ic(open ? 'up' : 'down', 'sm')}Atur per bulan${changedN ? ` (${changedN} diubah)` : ''}</button>`
                + (open ? ms.map(m => { const custom = ymStr(m) in c.incomeMonths; return `<div class="row"><div class="grow">${moneyRow(F.monthShort(m) + (custom ? ' •' : ''), `incomeMonths.${ymStr(m)}`, incomeFor(c, m))}</div>${custom ? `<button class="icon-btn sq" style="width:36px;height:36px" data-act="undoMonth" data-arg="${ymStr(m)}" aria-label="Kembalikan ${F.monthShort(m)} ke target tahunan" title="Kembalikan ke target tahunan">${ic('undo', 'sm')}</button>` : '<span style="width:36px;flex:none"></span>'}</div>`; }).join('') : ''),
                false);
        }).join('');

        return `<div class="page">${first ? title('Isi rencana Anda') : backTitle('Pengaturan rencana')}<div style="height:2px"></div>
            ${group('home', 'Rumah', moneyRow('Cicilan sekarang', 'house1') + moneyRow(`Cicilan mulai ${F.monthShort(c.houseFloat)}`, 'house2') + monthRowSet('Cicilan naik mulai', 'houseFloat') + monthRowSet('Target lunas', 'houseEnd'))}
            ${group('car', 'Mobil', moneyRow('Cicilan per bulan', 'car') + monthRowSet('Cicilan terakhir', 'carEnd'))}
            ${group('card', 'Kartu kredit', moneyRow('Utang awal', 'card') + numRow('Bunga per bulan', 'cardRate', 'pct') + moneyRow('Cicilan selama mobil berjalan', 'cardLight') + numRow('Lunas dalam (bulan)', 'cardMonths', 'count'))}
            ${group('money', 'Cicilan lain', (c.others.length ? '' : '<span class="t-small muted">Belum ada. Tambahkan cicilan seperti motor atau pinjaman.</span>') + others + `<button class="add-btn" data-act="addOther">${ic('plus', 'sm')}Tambah cicilan</button>`)}
            ${group('basket', 'Hidup dan sekolah', moneyRow('Belanja per bulan', 'living') + numRow('Kenaikan belanja per tahun', 'livingInfl', 'pct') + moneyRow('SPP per bulan', 'school') + monthRowSet('Mulai bayar SPP', 'schoolFrom') + numRow('Kenaikan sekolah per tahun', 'schoolInfl', 'pct'))}
            ${group('school', 'Tabungan sekolah', (c.schools.length ? '' : '<span class="t-small muted">Belum ada. Tambahkan biaya sekali bayar seperti DPP atau uang pangkal.</span>') + schools + `<button class="add-btn" data-act="addSchool">${ic('plus', 'sm')}Tambah tabungan sekolah</button>`)}
            ${group('shield', 'Dana darurat dan FIRE', numRow('Dana darurat (bulan biaya)', 'emergencyMonths', 'count') + moneyRow('Target FIRE minimum', 'fireMin') + moneyRow('Target FIRE', 'fireFull') + numRow('Hasil investasi per tahun', 'returnRate', 'pct') + '<span class="t-small muted">Hasil investasi hanya perkiraan, bukan jaminan.</span>')}
            ${group('trend', 'Target pendapatan per bulan', monthRowSet('Rencana mulai', 'start') + '<span class="t-small muted">Isi target per tahun rencana. Bulan yang berbeda bisa diatur sendiri lewat "Atur per bulan".</span>' + income
                + (c.income.length < 10 ? `<span class="t-small muted">Sesudah ${F.monthShort(c.start + 12 * c.income.length - 1)} memakai target tahun terakhir.</span><button class="add-btn" data-act="addYear">${ic('plus', 'sm')}Tambah tahun</button>` : ''))}
            ${ok ? '' : '<span class="red">Ada isian yang belum benar (lihat tanda merah).</span>'}
            <div class="savebar">${btn(JSON.stringify(c) === S.cfgStart ? 'Simpan rencana' : 'Simpan perubahan', 'saveCfg', { disabled: !ok })}</div></div>`;
    }

    // ---------- Akun ----------

    function accountScreen() {
        const u = db.user || {};
        const pending = Object.values(db.recs).filter(r => r.dirty).length;
        return `${title('Akun')}
            ${panel(`<div class="row gap12">${tile('user', V('blue-soft'), V('blue'))}<div class="grow col"><span class="t-strong">${esc(u.name || 'Akun Roadmap')}</span><span class="t-small muted">${esc(u.email || '')}${u.username ? ' · @' + esc(u.username) : ''}</span></div></div>`)}
            ${panel(`<h2 class="t-head">Sinkron</h2>${syncStatus()}<span class="t-small muted">${pending ? `${pending} perubahan menunggu dikirim.` : 'Semua catatan sudah tersimpan di server.'} Data ini sama dengan yang ada di aplikasi Android.</span>
                <button class="btn soft" data-act="syncNow"${attr('disabled', S.syncing)}>${ic('refresh', 'sm')}Sinkronkan sekarang</button>`)}
            ${CFG.apk ? panel(`<h2 class="t-head">Aplikasi Android</h2><span class="t-small muted">Versi ${esc(CFG.apk.version)}. Pasang di HP Android, lalu masuk dengan akun yang sama.</span><a class="btn soft" style="text-decoration:none" href="${esc(CFG.apk.url)}" download>${ic('download', 'sm')}Unduh APK</a><span class="t-small muted">Untuk HP lain, buka ${esc(CFG.unduh.replace(/^https?:\/\//, ''))} di browser HP.</span>`) : ''}
            ${u.admin ? apkUpload() : ''}
            ${panel(`<button class="row gap12 red t-strong" style="padding:6px 0" data-act="logout">${ic('logout', 'sm')}Keluar dari akun</button>`)}`;
    }

    /** Khusus admin (ADMIN_EMAILS di .env server): unggah APK baru; versi dibaca server dari file. */
    function apkUpload() {
        const m = S.apkMsg;
        return panel(`<h2 class="t-head">Upload APK baru</h2>
            <span class="t-small muted">Pilih file APK hasil build (folder roadmapandroid\\rilis). Versi dibaca otomatis dari file. Setelah diunggah, halaman unduh langsung memakai versi ini dan HP yang sudah terpasang Roadmap ditawari update.</span>
            <form data-sub="apk" class="col gap12" novalidate>
                <input type="file" id="apk-file" class="input" style="font-size:14px;font-weight:500" accept=".apk,application/vnd.android.package-archive">
                <div class="field"><label for="apk-notes">Catatan rilis (opsional)</label><input id="apk-notes" class="input" maxlength="1000" placeholder="Mis. perbaikan tampilan Bagi uang" data-in="apkNotes" value="${esc(S.apkNotes || '')}"></div>
                <label class="row gap6 t-small"><input type="checkbox" id="apk-mandatory"> Wajib update (aplikasi lama diminta memperbarui)</label>
                ${m ? `<span class="${m.err ? 'red' : 'teal t-strong'}">${esc(m.text)}</span>` : ''}
                <button class="btn" id="apk-btn" type="submit">${ic('download', 'sm')}Upload APK</button>
            </form>`);
    }

    // ---------- lembar & dialog ----------

    function sheetHtml(v) {
        const s = S.sheet;
        if (!s) return '';
        if (s.type === 'pay') return paySheet(s);
        if (s.type === 'balance') return balanceSheet(v, s);
        if (s.type === 'fire') {
            const label = { spend: 'Pengeluaran per bulan', monthly: 'Investasi per bulan', initial: 'Dana awal' }[s.key];
            return sheetWrap(`<h2 class="t-title">${label}</h2>${moneyInput('fire-amount', 'Jumlah', s.amount, 'data-arg="fire" autofocus')}
                ${btn('Pakai', 'fireApply', { disabled: s.key === 'spend' && !(Number(s.amount) > 0) })}${btn('Batal', 'closeSheet', { kind: 'soft' })}`);
        }
        return '';
    }

    // ---------- gambar ulang ----------

    function screen() {
        const s = snapshot();
        if (!db.token) return loginScreen();
        if (!s.config && !S.ready) return splash('Mengambil data dari server...');
        // Gagal mengambil data bukan berarti belum ada rencana: jangan tawarkan isian kosong.
        if (!s.config && S.syncError) return `<div class="fail"><h2 class="t-head">Data belum bisa diambil</h2><span class="muted">${esc(S.syncError)}</span><button class="btn" style="max-width:240px" data-act="retry">Coba lagi</button></div>`;
        if (!s.config) return settingsScreen(true);
        const v = makeView(s);
        if (S.page === 'settings') return settingsScreen(false);
        if (S.page === 'history') return historyScreen(v);
        if (S.page === 'fire') return fireScreen(v);
        if (S.page === 'monthly') return monthlyScreen(v);
        return shell(v);
    }

    let lastScreen = '';
    function render() {
        const a = document.activeElement;
        const focusId = a && a.id && a !== document.body ? a.id : null;
        let sel = null;
        try { if (focusId && a.selectionStart != null && !a.hasAttribute('data-fmt')) sel = [a.selectionStart, a.selectionEnd]; } catch { /* jenis input tanpa seleksi */ }
        S.focus = focusId;
        const sheetOpen = !!document.querySelector('.sheet');
        const y = window.scrollY;
        const key = db.token ? (S.page || S.tab) : 'login';
        $app.innerHTML = screen();
        const posRoot = document.getElementById('pos-root');
        if (posRoot && window.RoadmapPos) window.RoadmapPos.mount(posRoot);
        const el = focusId && document.getElementById(focusId);
        if (el) {
            el.focus({ preventScroll: true });
            try { if (sel) el.setSelectionRange(...sel); else if (el.hasAttribute('data-fmt')) el.setSelectionRange(el.value.length, el.value.length); } catch { /* abaikan */ }
        } else if (!sheetOpen) {
            const auto = document.querySelector('.sheet [autofocus]');
            if (auto) { auto.focus(); try { auto.setSelectionRange(auto.value.length, auto.value.length); } catch { /* abaikan */ } }
        }
        window.scrollTo(0, key === lastScreen ? y : 0);
        lastScreen = key;
        if (!db.token && CFG.googleClientId) mountGoogle();
    }

    // Saat sinkron berjalan, jangan ganggu isian yang sedang diketik di layar rencana atau lembar.
    function softRender() {
        if (S.page === 'settings' || S.page === 'fire' || (S.tab === 'pos' && !S.page) || S.sheet || document.getElementById('apk-file')?.files.length) return;
        render();
    }

    // ---------- aksi ----------

    const view = () => makeView(snapshot());
    const digitsOf = s => String(s).replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);

    const ACT = {
        go: r => go(r || ''),
        back,
        backdrop: (_, el, e) => { if (e.target === el) { S.sheet = null; render(); } },
        closeSheet: () => { S.sheet = null; render(); },
        retry: () => { S.ready = false; render(); firstSync(); },
        mode: i => { S.mode = i === '1' ? 'register' : 'login'; S.loginError = S.loginInfo = null; render(); },
        togglePw: () => { S.showPw = !S.showPw; render(); },
        async forgot() {
            const email = (S.login.login_id || '').trim();
            S.loginError = S.loginInfo = null;
            if (!email.includes('@')) { S.loginError = 'Isi email akun dulu, lalu ketuk lagi.'; render(); return; }
            S.busy = true; render();
            try { S.loginInfo = (await api('/forgot-password', { email })).message || 'Tautan reset dikirim.'; } catch (e) { S.loginError = e.message; }
            S.busy = false; render();
        },

        // Catat
        kind: i => { S.add.kind = i === '0' ? 'IN' : 'OUT'; S.add.cat = null; render(); },
        cat: c => { S.add.cat = c; render(); },
        key: k => { const A = S.add; A.digits = k === 'del' ? A.digits.slice(0, -1) : (A.digits + k).replace(/^0+/, '').slice(0, 11); render(); },
        date: d => { S.add.date = Number(d); render(); },
        pickDate: (_, el) => { const i = el.querySelector('input'); try { i.showPicker(); } catch { i.click(); } },
        saveEntry() {
            const A = S.add, amount = Number(A.digits) || 0;
            if (amount <= 0) return;
            addEntry(A.kind, amount, A.cat, A.date);
            snack({ ok: true, text: `${A.cat} tercatat`, sub: F.rp(amount), ...(A.kind === 'IN' ? { act: 'go', arg: 'bagi', label: 'Bagi uang', fill: true } : {}) }, 6000);
            A.digits = '';
            render();
        },
        delEntry(id) {
            const e = snapshot().entries.find(x => x.id === id);
            if (!e) return;
            deleteEntries([e]);
            S.undo = [e];
            snack({ text: 'Catatan dihapus', act: 'undo', label: 'Urungkan' });
            render();
        },
        undo() { (S.undo || []).forEach(restoreEntry); S.undo = null; S.snack = null; render(); },

        // Bagi uang
        splitMonth: d => { const v = view(); S.splitSel = (S.splitSel ?? v.month) + Number(d); render(); },
        splitNow: () => { S.splitSel = null; render(); },
        millions: d => { S.millions = Math.max(0, S.millions + Number(d)); render(); },
        pay(i) {
            const { rows, paidEntries } = splitData(view());
            const r = rows[Number(i)];
            if (!r) return;
            const done = sum((paidEntries[r.p.cat] || []).map(e => e.amount));
            const plan = Math.round((r.got > 0 ? r.got : r.p.want) / 1000) * 1000;
            S.sheet = { type: 'pay', name: r.p.name, cat: r.p.cat, plan, done, amount: String(done > 0 ? Math.max(0, plan - done) : plan) };
            render();
        },
        paySave() {
            const p = S.sheet, a = Number(p.amount) || 0;
            if (a <= 0) return;
            const { v } = splitData(view());
            const date = nowYm() === v.month ? todayEpoch() : epochDay(yOf(v.month), mOf(v.month), 1);
            S.sheet = null;
            addEntry('OUT', a, p.cat, date);
        },
        payUndo() {
            const p = S.sheet;
            const { paidEntries } = splitData(view());
            const list = paidEntries[p.cat] || [];
            S.sheet = null;
            deleteEntries(list);
            S.undo = list;
            snack({ text: `${p.name} dibatalkan`, act: 'undo', label: 'Urungkan' });
            render();
        },

        // Progres
        ptab: i => { S.progressTab = Number(i); render(); },
        balance: () => { openBalance(view()); render(); },
        balMonth: i => { const v = view(); const months = [v.month - 1, v.month].filter(m => m >= v.config.start); openBalance(v, months[Number(i)]); render(); },
        balSave() { const b = S.sheet; S.sheet = null; saveBalance({ month: b.month, card: Number(b.card) || 0, emergency: Number(b.emergency) || 0, invest: Number(b.invest) || 0 }); },

        // FIRE
        fireEdit: k => { const v = view(); S.sheet = { type: 'fire', key: k, amount: String(Math.trunc(slideValue(k, v))) }; render(); },
        fireApply() { const s = S.sheet; S.calc[s.key] = Number(s.amount) || 0; S.sheet = null; render(); saveCalcSoon(); },
        fireFollow: () => { S.calc.initial = null; render(); saveCalcSoon(); },
        fireReset: () => { S.calc = defaultCalc(); render(); saveCalcSoon(); },

        // Rencana
        step(arg) {
            const [kind, path, d] = arg.split('|'), dir = Number(d), c = S.cfg;
            if (kind === 'money') {
                const v = path.startsWith('incomeMonths.') ? incomeFor(c, ymParse(path.slice(13))) : (getP(c, path) || 0);
                setP(c, path, dir > 0 ? v + stepOf(v) : Math.max(0, v - stepOf(v - 1)));
            } else if (kind === 'month') setP(c, path, getP(c, path) + dir);
            else if (kind === 'pct') {
                const n = Math.round((getP(c, path) * 100 + dir * 0.1) * 10) / 10;
                if (n >= 0 && n <= 100) { setP(c, path, n / 100); delete S.txt[path]; S.bad[path] = false; }
            } else if (kind === 'count') { setP(c, path, clamp(getP(c, path) + dir, 1, 120)); delete S.txt[path]; S.bad[path] = false; }
            render();
        },
        pickMonth: (_, el) => { const i = el.parentElement.querySelector('input[type=month]'); if (i) try { i.showPicker(); } catch { i.click(); } },
        addOther() { const c = S.cfg, now = Math.max(nowYm(), c.start); c.others.push({ name: fresh('Cicilan baru', c.others.map(o => o.name)), amount: 0, end: now + 11, from: now }); render(); },
        addSchool() { const c = S.cfg, now = Math.max(nowYm(), c.start); c.schools.push({ name: fresh('Tabungan sekolah', c.schools.map(s => s.name)), amount: 0, from: now, pay: now + 11 }); render(); },
        delOther: i => { S.cfg.others.splice(Number(i), 1); render(); },
        delSchool: i => { S.cfg.schools.splice(Number(i), 1); render(); },
        addYear() { const c = S.cfg; c.income.push(c.income[c.income.length - 1] ?? 0); render(); },
        delYear() { S.cfg.income.pop(); render(); },
        toggleYear: i => { const c = S.cfg, from = c.start + 12 * Number(i); const changedN = Array.from({ length: 12 }, (_, k) => ymStr(from + k)).filter(k => k in c.incomeMonths).length; S.open[i] = !(S.open[i] ?? changedN > 0); render(); },
        undoMonth: k => { delete S.cfg.incomeMonths[k]; render(); },
        saveCfg() {
            const c = S.cfg;
            c.others.forEach(d => { d.name = d.name.trim(); });
            c.schools.forEach(s => { s.name = s.name.trim(); });
            saveConfig(c);
            S.cfg = null;
            if (S.page === 'settings') back(); else render();
        },

        // Akun
        syncNow: () => sync(),
        async logout() {
            const err = await sync();
            if (err) { snack({ text: `Belum bisa keluar: ${err}` }, 6000); render(); return; }
            try { await api('/logout', {}); } catch { /* token sudah tidak berlaku */ }
            db = blank(); changed();
            S.ready = false; S.add = null; S.splitSel = null; S.splitKey = null; S.cfg = null; S.calc = null;
            go('');
            render();
        },
    };

    // Isian: dipanggil tiap ketikan.
    const IN = {
        login: (val, el) => { S.login[el.dataset.arg] = val; },
        apkNotes: val => { S.apkNotes = val; },
        rupiah(val, el) {
            const d = digitsOf(val);
            const [where, key] = el.dataset.arg.split(':');
            if (where === 'bal') S.sheet[key] = d; else S.sheet.amount = d;
            render();
        },
        money(val, el) {
            const path = el.dataset.arg;
            setP(S.cfg, path, Number(digitsOf(val)) || 0);
            render();
        },
        pct(val, el) {
            const path = el.dataset.arg;
            S.txt[path] = val;
            const p = Number(val.replace(',', '.'));
            const okv = val.trim() !== '' && Number.isFinite(p) && p >= 0 && p <= 100;
            S.bad[path] = !okv;
            if (okv) setP(S.cfg, path, p / 100);
            render();
        },
        count(val, el) {
            const path = el.dataset.arg;
            const t = val.replace(/\D/g, '');
            S.txt[path] = t;
            const n = Number(t);
            const okv = t !== '' && n >= 1 && n <= 120;
            S.bad[path] = !okv;
            if (okv) setP(S.cfg, path, n);
            render();
        },
        name(val, el) { setP(S.cfg, el.dataset.arg, val.slice(0, 40)); render(); },
        slide(val, el) {
            const k = el.dataset.arg, x = Number(val);
            S.calc[k] = ['spend', 'monthly', 'initial'].includes(k) ? x * 1e6 : x / 100;
            fireUpdate(view());
        },
    };

    const CH = {
        pickDate: val => { const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val); if (r) { S.add.date = epochDay(+r[1], +r[2], +r[3]); render(); } },
        month: (val, el) => { const m = ymParse(val); if (m != null) { setP(S.cfg, el.dataset.arg, m); render(); } },
    };

    const SUB = {
        apk() {
            const file = document.getElementById('apk-file').files[0];
            if (!file) { S.apkMsg = { err: true, text: 'Pilih file APK dulu.' }; render(); return; }
            const fd = new FormData();
            fd.append('apk', file);
            fd.append('notes', S.apkNotes || '');
            fd.append('mandatory', document.getElementById('apk-mandatory').checked ? '1' : '0');
            const b = document.getElementById('apk-btn');
            b.disabled = true; b.textContent = 'Mengunggah 0%';
            const xhr = new XMLHttpRequest();
            xhr.open('POST', CFG.api + '/apk');
            xhr.setRequestHeader('Accept', 'application/json');
            xhr.setRequestHeader('Authorization', 'Bearer ' + db.token);
            xhr.upload.onprogress = e => { if (e.lengthComputable) b.textContent = `Mengunggah ${Math.round((e.loaded * 100) / e.total)}%`; };
            xhr.onload = () => {
                let j = {};
                try { j = JSON.parse(xhr.responseText); } catch { /* bukan JSON */ }
                if (xhr.status === 201 && j.apk) {
                    CFG.apk = j.apk; S.apkNotes = '';
                    S.apkMsg = { text: `Versi ${j.apk.version} sudah online. Unduh di ${CFG.unduh.replace(/^https?:\/\//, '')}` };
                } else {
                    S.apkMsg = { err: true, text: (j.errors && Object.values(j.errors)[0]?.[0]) || j.message || (xhr.status === 413 ? 'File terlalu besar untuk server.' : `Upload gagal (${xhr.status}).`) };
                }
                render();
            };
            xhr.onerror = () => { S.apkMsg = { err: true, text: 'Upload gagal. Periksa koneksi internet.' }; render(); };
            xhr.send(fd);
        },
        async login() {
            const L = S.login;
            if (!(L.login_id || '').trim() || !L.password) { S.loginError = 'Isi username/email dan password.'; render(); return; }
            S.busy = true; S.loginError = S.loginInfo = null; render();
            S.loginError = await enter(api('/login', { login: L.login_id.trim(), password: L.password, device_name: 'Web' }));
            S.busy = false; render();
        },
        async register() {
            const L = S.login;
            S.busy = true; S.loginError = S.loginInfo = null; render();
            S.loginError = await enter(api('/register', {
                name: (L.name || '').trim(), username: (L.username || '').trim(), email: (L.email || '').trim(),
                password: L.password || '', password_confirmation: L.password_confirmation || '', device_name: 'Web',
            }));
            S.busy = false; render();
        },
    };

    document.addEventListener('click', e => {
        const el = e.target.closest('[data-act]');
        if (!el || el.disabled) return;
        const fn = ACT[el.dataset.act];
        if (!fn) return;
        e.preventDefault();
        fn(el.dataset.arg, el, e);
    });
    document.addEventListener('input', e => { const fn = IN[e.target.dataset?.in]; if (fn) fn(e.target.value, e.target, e); });
    document.addEventListener('change', e => { const fn = CH[e.target.dataset?.ch]; if (fn) fn(e.target.value, e.target, e); });
    document.addEventListener('submit', e => { const fn = SUB[e.target.dataset?.sub]; if (fn) { e.preventDefault(); fn(); } });
    document.addEventListener('focusin', e => {
        const el = e.target;
        if (el.dataset?.in === 'money') { const v = el.value; const raw = String(Math.trunc(Number(el.dataset.arg.startsWith('incomeMonths.') ? incomeFor(S.cfg, ymParse(el.dataset.arg.slice(13))) : getP(S.cfg, el.dataset.arg)) || 0) || ''); if (v !== raw) el.value = raw; el.select(); }
    });
    // Saat isian ditinggalkan, tampilkan kembali bentuk ringkas tanpa menggambar ulang (supaya klik berikutnya tidak hilang).
    document.addEventListener('focusout', e => {
        const el = e.target, k = el.dataset?.in;
        if (k === 'money') {
            const path = el.dataset.arg;
            const v = path.startsWith('incomeMonths.') ? incomeFor(S.cfg, ymParse(path.slice(13))) : getP(S.cfg, path) || 0;
            el.value = F.short(v);
        } else if ((k === 'pct' || k === 'count') && !S.bad[el.dataset.arg]) {
            delete S.txt[el.dataset.arg];
            const v = getP(S.cfg, el.dataset.arg);
            el.value = k === 'pct' ? pct(v) : String(v);
        }
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && S.sheet) { S.sheet = null; render(); return; }
        if (e.key === 'Enter' && S.sheet && e.target.matches('.sheet input')) {
            e.preventDefault();
            const b = document.querySelector('.sheet .btn:not(.soft)');
            if (b && !b.disabled) b.click();
            return;
        }
        // Papan angka Catat uang bisa dipakai dengan keyboard.
        if (!db.token || S.page || S.tab !== 'add' || S.sheet || e.target.matches('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
        if (/^\d$/.test(e.key)) { e.preventDefault(); ACT.key(e.key); }
        else if (e.key === 'Backspace') { e.preventDefault(); ACT.key('del'); }
        else if (e.key === 'Enter' && !e.target.matches('button')) { e.preventDefault(); ACT.saveEntry(); }
    });
    window.addEventListener('hashchange', () => { S.back++; applyHash(); render(); });
    window.addEventListener('beforeunload', saveCalc);
    window.addEventListener('focus', () => { if (db.token && S.ready) sync(); });
    // Data diubah di tab lain.
    window.addEventListener('storage', e => { if (e.key === KEY) { try { db = { ...blank(), ...JSON.parse(e.newValue) }; } catch { db = blank(); } snapCache = null; render(); } });

    applyHash();
    S.back = 0;
    if (db.token) {
        if (snapshot().config) S.ready = true;
        firstSync();
    }
    render();
})();
