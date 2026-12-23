/*
 * Pos keuangan Roadmap: menu "Pos" di web utama (app.js memanggil window.RoadmapPos.mount(el)).
 * Setiap pos = amplop dengan saldo & riwayat sendiri: bulanan, tahunan, tujuan, hutang, dana darurat, investasi.
 * Pemasukan tiap bulan dialokasikan (fleksibel) ke pos-pos; saldo dan progres tiap pos bisa dipantau.
 * Data: localStorage "roadmap.pos.v1", disinkronkan ke /api/sync (entitas rm_pos & rm_pos_txn).
 * Login memakai token web utama (localStorage "roadmap.v1"). Atribut memakai data-pa/data-pform
 * supaya tidak bentrok dengan data-act milik app.js.
 */
(() => {
    'use strict';

    const CFG = window.ROADMAP || {};
    let $app = null; // elemen #pos-root, dipasang ulang setiap app.js merender
    const MAIN_KEY = 'roadmap.v1';
    const KEY = 'roadmap.pos.v1';
    const E_POS = 'rm_pos', E_TXN = 'rm_pos_txn';
    const PULL = [E_POS, E_TXN, 'rm_config'];
    const PLAN_YEARS = 10;

    // ---------- waktu: bulan = angka (tahun*12 + bulan-1), tanggal = "YYYY-MM-DD" ----------

    const pad = n => String(n).padStart(2, '0');
    const ym = (y, m) => y * 12 + m - 1;
    const yOf = v => Math.floor(v / 12);
    const mOf = v => (v % 12) + 1;
    const ymParse = s => { const r = /^(\d{4})-(\d{2})/.exec(String(s ?? '')); return r ? ym(+r[1], +r[2]) : null; };
    const ymStr = v => `${yOf(v)}-${pad(mOf(v))}`;
    const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const nowYm = () => ymParse(today());
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const ymLabel = v => (v == null ? '-' : `${MONTHS[mOf(v) - 1]} ${yOf(v)}`);
    const ymShort = v => (v == null ? '-' : `${MON[mOf(v) - 1]} ${yOf(v)}`);
    const dateLabel = s => { const r = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return r ? `${+r[3]} ${MON[+r[2] - 1]} ${r[1]}` : '-'; };
    const lastDay = v => `${ymStr(v)}-${pad(new Date(yOf(v), mOf(v), 0).getDate())}`;
    const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

    // ---------- angka ----------

    const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
    const rp = v => (v < -0.5 ? '-' : '') + 'Rp' + nf.format(Math.round(Math.abs(v || 0)));
    const short = v => {
        const a = Math.abs(v || 0), s = v < 0 ? '-' : '';
        const f = x => x.toLocaleString('id-ID', { maximumFractionDigits: 1 });
        return a >= 1e9 ? `${s}${f(a / 1e9)} M` : a >= 1e6 ? `${s}${f(a / 1e6)} jt` : a >= 1e3 ? `${s}${f(a / 1e3)} rb` : `${s}${Math.round(a)}`;
    };
    const pct = r => `${Math.round((Number.isFinite(r) ? r : 0) * 100)}%`;
    const num = (v, d = 0) => (v == null || v === '' || isNaN(Number(v)) ? d : Number(v));
    const sum = a => a.reduce((s, x) => s + x, 0);
    const clamp01 = x => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);
    const parseMoney = s => { const t = String(s ?? ''); const d = t.replace(/[^\d]/g, ''); return d ? (/^\s*-/.test(t) ? -1 : 1) * Number(d) : 0; };
    const moneyVal = v => (v ? nf.format(Math.round(v)) : '');
    const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (ch === 'x' ? r : (r & 3) | 8).toString(16); }));

    // ---------- jenis pos ----------

    const TYPES = {
        bulanan: { label: 'Pos bulanan', color: '#1C4FA0', desc: 'Kebutuhan rutin tiap bulan: belanja, cicilan, sekolah, listrik. Dialokasikan tiap bulan lalu dipakai.' },
        tahunan: { label: 'Pos tahunan', color: '#7A5BC4', desc: 'Biaya setahun sekali: pajak kendaraan, asuransi, daftar ulang sekolah, mudik. Ditabung sedikit-sedikit tiap bulan.' },
        tujuan: { label: 'Tabungan tujuan', color: '#E0951A', desc: 'Target dengan tenggat: DPP sekolah, renovasi, umroh, ganti mobil.' },
        hutang: { label: 'Saldo hutang', color: '#B3261E', desc: 'Sisa hutang yang dicicil: kartu kredit, KPR, pinjaman. Progres = berapa yang sudah lunas.' },
        darurat: { label: 'Dana darurat', color: '#2F9E8F', desc: 'Cadangan beberapa bulan pengeluaran, tidak untuk dipakai rutin.' },
        investasi: { label: 'Investasi / FIRE', color: '#2E7D32', desc: 'Dana yang dikembangkan untuk mencapai FIRE.' },
    };
    const TYPE_ORDER = Object.keys(TYPES);
    const isDebt = p => p.type === 'hutang';
    const kindLabel = (p, k) => (k === 'masuk' ? 'Pemasukan' : k === 'koreksi' ? 'Koreksi saldo'
        : isDebt(p || {}) ? (k === 'setor' ? 'Bayar' : 'Tambah hutang') : (k === 'setor' ? 'Setor' : 'Pakai'));

    // ---------- penyimpanan ----------

    const blank = () => ({ owner: null, cursor: 0, recs: {} });
    let db = (() => { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return blank(); } })();
    let cache = null;
    const mainSession = () => { try { return JSON.parse(localStorage.getItem(MAIN_KEY)) || {}; } catch { return {}; } };
    const token = () => mainSession().token || '';

    function saveDb() {
        cache = null;
        try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* penuh / mode privat */ }
    }

    function put(entity, id, data, del = false) {
        const k = entity + '|' + id;
        const t = Math.max(Date.now(), (db.recs[k]?.u ?? 0) + 1);
        db.recs[k] = { e: entity, id, data, u: t, d: del ? t : null, dirty: 1 };
    }

    const commit = () => { saveDb(); render(); scheduleSync(); };

    function normPos(id, o) {
        return {
            id, name: String(o.name || 'Tanpa nama'), type: TYPES[o.type] ? o.type : 'bulanan', group: String(o.group || ''),
            amount: num(o.amount), target: num(o.target), opening: num(o.opening), rate: num(o.rate), infl: num(o.infl),
            start: ymParse(o.start), end: ymParse(o.end), due: ymParse(o.due), dueMonth: Math.min(12, Math.max(1, Math.round(num(o.due_month, 12)))),
            order: num(o.order), archived: !!o.archived, note: String(o.note || ''), raw: o,
        };
    }

    function normTxn(id, o) {
        return {
            id, pos: String(o.pos || ''), date: validDate(o.date) ? o.date : today(), kind: ['setor', 'pakai', 'koreksi', 'masuk'].includes(o.kind) ? o.kind : 'setor',
            amount: num(o.amount), note: String(o.note || ''), batch: String(o.batch || ''), created: num(o.created),
        };
    }

    function snap() {
        if (cache) return cache;
        const pos = [], txns = [];
        let config = null;
        for (const r of Object.values(db.recs)) {
            if (r.d != null) continue;
            try {
                if (r.e === E_POS) pos.push(normPos(r.id, r.data || {}));
                else if (r.e === E_TXN) txns.push(normTxn(r.id, r.data || {}));
                else if (r.e === 'rm_config' && r.id === 'main') config = r.data;
            } catch { /* satu baris rusak tidak boleh menggagalkan halaman */ }
        }
        pos.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.order - b.order || a.name.localeCompare(b.name));
        txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created));
        const byPos = new Map();
        for (const t of txns) { if (!byPos.has(t.pos)) byPos.set(t.pos, []); byPos.get(t.pos).push(t); }
        const posMap = new Map(pos.map(p => [p.id, p]));
        return (cache = { pos, txns, config, byPos, posMap, active: pos.filter(p => !p.archived) });
    }

    // ---------- perhitungan ----------

    /** Pengaruh satu transaksi ke saldo pos (untuk hutang: ke sisa hutang). */
    function effect(p, t) {
        if (t.kind === 'koreksi') return t.amount;
        const s = isDebt(p) ? -1 : 1;
        return t.kind === 'setor' ? s * t.amount : t.kind === 'pakai' ? -s * t.amount : 0;
    }

    /** Pengeluaran yang belum masuk pos (Lain-lain) pada bulan m. */
    const otherSpend = (s, m) => sum(s.txns.filter(t => t.kind === 'pakai' && !s.posMap.has(t.pos) && ymParse(t.date) === m).map(t => t.amount));
    const txOf = (s, p) => s.byPos.get(p.id) || [];
    const balanceAt = (s, p, upTo = null) => p.opening + sum(txOf(s, p).filter(t => !upTo || t.date <= upTo).map(t => effect(p, t)));
    const monthTx = (s, p, m, kind) => sum(txOf(s, p).filter(t => t.kind === kind && ymParse(t.date) === m).map(t => t.amount));
    const inPeriod = (p, m) => !(p.start != null && m < p.start) && !(p.end != null && m > p.end) && !(p.type === 'tujuan' && p.due != null && m > p.due);

    /** Tanggal jatuh tempo pos tahunan berikutnya (>= bulan m). */
    const nextDue = (p, m) => { let d = ym(yOf(m), p.dueMonth); if (d < m) d += 12; return d; };

    /** Rencana alokasi bulanan "statis" (dipakai tabel rencana 10 tahun). */
    function plannedFor(p, m, base0 = null) {
        if (p.archived || !inPeriod(p, m)) return 0;
        let base = p.amount;
        if (!base) {
            if (p.type === 'tahunan') base = p.target / 12;
            else if (p.type === 'tujuan' && p.due != null) { const from = p.start ?? base0 ?? nowYm(); base = Math.max(0, p.target - p.opening) / Math.max(1, p.due - from + 1); }
        }
        if (base && p.infl) base *= (1 + p.infl) ** Math.floor(Math.max(0, m - (p.start ?? base0 ?? m)) / 12);
        return base;
    }

    /** Saran alokasi bulan m berdasarkan saldo sekarang (dipakai layar Alokasi). */
    function suggestFor(s, p, m) {
        if (p.archived || !inPeriod(p, m)) return 0;
        const bal = balanceAt(s, p);
        if (isDebt(p)) return bal <= 0 ? 0 : Math.min(p.amount || 0, bal * (1 + p.rate));
        if (p.amount) return plannedFor(p, m);
        if (p.type === 'tujuan' && p.due != null) return Math.max(0, p.target - bal) / Math.max(1, p.due - m + 1);
        if (p.type === 'tahunan') { const d = nextDue(p, m); return Math.max(0, p.target - bal) / Math.max(1, d - m + 1); }
        return 0;
    }

    /** Simulasi cicilan hutang: bulan sampai lunas dari saldo sekarang. */
    function payoff(bal, pay, rate) {
        if (bal <= 0) return 0;
        if (pay <= bal * rate) return null;
        let n = 0;
        while (bal > 0.5 && n < 600) { bal = bal * (1 + rate) - pay; n++; }
        return n < 600 ? n : null;
    }

    /** Ringkasan progres satu pos. */
    function info(s, p) {
        const m = nowYm(), bal = balanceAt(s, p), list = txOf(s, p);
        const r = { bal, ratio: 0, bar: '', line: '', sub: '' };
        if (p.type === 'bulanan') {
            const plan = plannedFor(p, m), alloc = monthTx(s, p, m, 'setor'), used = monthTx(s, p, m, 'pakai');
            r.ratio = plan ? alloc / plan : alloc ? 1 : 0;
            r.line = plan ? `Bulan ini dialokasi ${short(alloc)} dari ${short(plan)}` : inPeriod(p, m) ? 'Belum ada rencana bulan ini' : 'Di luar periode';
            r.sub = `Terpakai bulan ini ${short(used)}${p.end != null ? ` · sampai ${ymShort(p.end)}` : ''}`;
            r.bar = r.ratio >= 1 ? 'teal' : '';
        } else if (p.type === 'tahunan' || p.type === 'tujuan') {
            const due = p.type === 'tahunan' ? nextDue(p, m) : p.due;
            const left = due == null ? null : Math.max(1, due - m + 1);
            r.ratio = p.target ? bal / p.target : 0;
            r.line = `${short(bal)} dari target ${short(p.target)}`;
            r.sub = due == null ? 'Tanpa tenggat' : due < m ? `Tenggat ${ymShort(due)} sudah lewat`
                : `Tenggat ${ymShort(due)} · perlu ${short(Math.max(0, p.target - bal) / left)}/bln`;
            r.bar = r.ratio >= 1 ? 'teal' : 'amber';
        } else if (isDebt(p)) {
            const total = p.opening + sum(list.filter(t => t.kind === 'pakai').map(t => t.amount));
            const paid = Math.max(0, total - bal), n = payoff(bal, p.amount, p.rate);
            r.ratio = total > 0 ? paid / total : 1;
            r.line = bal <= 0.5 ? 'Lunas' : `Sudah lunas ${short(paid)} dari ${short(total)}`;
            r.sub = bal <= 0.5 ? '' : p.amount ? (n == null ? 'Cicilan belum menutup bunga' : `Perkiraan lunas ${ymShort(m + n)}`) : 'Isi cicilan per bulan untuk perkiraan lunas';
            r.bar = 'red';
        } else {
            r.ratio = p.target ? bal / p.target : 0;
            r.line = p.target ? `${short(bal)} dari target ${short(p.target)}` : 'Tanpa target';
            r.sub = p.amount ? `Rencana ${short(plannedFor(p, m))}/bln` : '';
            r.bar = 'teal';
        }
        return r;
    }

    const planStart = s => { const st = s.active.map(p => p.start).filter(v => v != null); return ym(yOf(st.length ? Math.min(...st) : nowYm()), 1); };

    /** Rencana per bulan untuk tabel 10 tahun. Hutang disimulasikan sampai lunas. */
    function planRow(p, months, base0) {
        if (!isDebt(p)) return months.map(m => plannedFor(p, m, base0));
        let bal = p.opening;
        return months.map(m => {
            if (p.archived || !inPeriod(p, m) || bal <= 0.5) return 0;
            const pay = Math.min(bal * (1 + p.rate), p.amount || 0);
            bal = bal * (1 + p.rate) - pay;
            return pay;
        });
    }

    // ---------- server ----------

    class ApiError extends Error { constructor(msg, code = 0) { super(msg); this.code = code; } }

    async function api(path, body) {
        let res;
        try {
            res = await fetch(CFG.api + path, {
                method: 'POST',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
                body: JSON.stringify(body),
            });
        } catch {
            throw new ApiError('Tidak dapat terhubung ke server.');
        }
        let json = {};
        try { json = await res.json(); } catch { /* bukan JSON */ }
        if (!res.ok) {
            const first = json.errors && Object.values(json.errors)[0]?.[0];
            throw new ApiError(res.status === 401 ? 'Sesi berakhir, silakan masuk lagi.' : first || json.message || `Permintaan gagal (${res.status}).`, res.status);
        }
        return json;
    }

    const S = {
        syncing: false, syncError: null, again: false, ready: false, modal: null, toast: null, toastTimer: 0,
        hist: { pos: '', month: '', kind: '' }, planMode: 'tahun', planYear: null, allocMonth: nowYm(), allocDraft: {}, showArchived: false,
    };

    let syncTimer = 0;
    const scheduleSync = () => { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 500); };

    async function sync() {
        if (!token()) return;
        if (S.syncing) { S.again = true; return; }
        S.syncing = true; status();
        try {
            for (;;) {
                const pending = Object.values(db.recs).filter(r => r.dirty && r.e !== 'rm_config').sort((a, b) => a.u - b.u).slice(0, 300);
                const changes = pending.map(r => ({ entity: r.e, id: r.id, updated_at: r.u, deleted_at: r.d, data: r.data }));
                const res = await api('/sync', { cursor: db.cursor || 0, changes, entities: PULL });
                if (res.user && db.owner && db.owner !== res.user.id) { db = blank(); db.owner = res.user.id; saveDb(); continue; } // akun lain
                if (res.user) db.owner = res.user.id;
                for (const c of changes) { const r = db.recs[c.entity + '|' + c.id]; if (r && r.u === c.updated_at) r.dirty = 0; }
                for (const ch of res.changes || []) {
                    if (!PULL.includes(ch.entity)) continue;
                    const k = ch.entity + '|' + ch.id, local = db.recs[k];
                    if (local && local.dirty && local.u > ch.updated_at) continue;
                    db.recs[k] = { e: ch.entity, id: ch.id, data: ch.data, u: ch.updated_at, d: ch.deleted_at, dirty: 0 };
                }
                db.cursor = res.cursor ?? db.cursor;
                saveDb();
                if (!res.has_more && pending.length < 300) break;
            }
            S.syncError = null;
        } catch (e) {
            S.syncError = e.message;
        } finally {
            S.syncing = false;
            S.ready = true;
            if (busyTyping()) status(); else render();
            if (S.again) { S.again = false; sync(); }
        }
    }

    // ---------- komponen kecil ----------

    const tag = p => `<span class="tag ${p.archived ? 'off' : p.type}">${p.archived ? 'Diarsipkan' : TYPES[p.type].label}</span>`;
    const bar = (ratio, cls = '', big = false) => `<div class="bar ${cls} ${big ? 'big' : ''}"><i style="width:${(clamp01(ratio) * 100).toFixed(1)}%"></i></div>`;
    const moneyInput = (name, value, attrs = '') => `<input class="i money" name="${name}" inputmode="numeric" autocomplete="off" value="${esc(moneyVal(value))}" ${attrs}>`;
    const monthInput = (name, v, attrs = '') => `<input class="i" type="month" name="${name}" value="${v == null ? '' : ymStr(v)}" ${attrs}>`;
    const field = (label, inner, hint = '') => `<label class="f">${label}${inner}${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
    const signed = (p, t) => { const v = effect(p, t); return `<span class="${v < 0 ? 'red' : 'teal'}">${v > 0 ? '+' : ''}${rp(v)}</span>`; };

    function status() {
        const el = document.getElementById('pos-sync-status');
        if (el) el.innerHTML = statusHtml();
    }

    function statusHtml() {
        if (S.syncing) return 'Menyinkronkan...';
        if (S.syncError) return `<span class="red">${esc(S.syncError)}</span>`;
        if (Object.values(db.recs).some(r => r.dirty)) return 'Belum terkirim';
        return '✓ Tersimpan online';
    }

    function toast(msg, undo = null) {
        S.toast = msg; S.undo = undo; render();
        clearTimeout(S.toastTimer);
        S.toastTimer = setTimeout(() => { S.toast = null; S.undo = null; render(); }, undo ? 7000 : 3500);
    }

    // ---------- halaman ----------

    const NAV = [['', 'Dashboard'], ['pemasukan', 'Pemasukan'], ['alokasi', 'Alokasi'], ['pengeluaran', 'Pengeluaran'], ['daftar', 'Daftar pos'], ['riwayat', 'Riwayat'], ['rencana', 'Rencana 10 tahun']];
    /** Rute di web utama: #/pos, #/pos/alokasi, #/pos/daftar, #/pos/riwayat, #/pos/rencana, #/pos/p/<id>. */
    const route = () => { const h = location.hash.replace(/^#\/?/, '').split('/'); return { page: h[1] || '', id: decodeURIComponent(h[2] || '') }; };
    let lastRoute = '';

    function render() {
        if (!$app || !$app.isConnected) return;
        const s = snap(), r = route();
        let body;
        if (!S.ready && !s.pos.length) body = '<p class="muted">Mengambil data dari server...</p>';
        else if (r.page === 'p') body = s.posMap.has(r.id) ? posDetail(s, s.posMap.get(r.id)) : '<p>Pos tidak ditemukan.</p>';
        else body = ({ pemasukan: incomePage, alokasi: allocPage, pengeluaran: expensePage, daftar: posListPage, riwayat: historyPage, rencana: planPage }[r.page] || dashboard)(s);
        const active = r.page === 'p' ? 'daftar' : r.page;
        $app.innerHTML = `<div class="subnav">${NAV.map(([p, l]) => `<a class="${active === p ? 'on' : ''}" href="#/pos${p ? '/' + p : ''}">${l}</a>`).join('')}
            <span class="grow"></span><span id="pos-sync-status" class="status muted">${statusHtml()}</span></div>
            <div class="main">${body}</div>${S.modal ? modalHtml(s) : ''}${S.toast ? `<div class="toast">${esc(S.toast)}${S.undo ? ' <button class="pb sm link undo" data-pa="undo">Batalkan</button>' : ''}</div>` : ''}`;
        if (S.modal && !S.modal.focused) { S.modal.focused = true; $app.querySelector('[data-autofocus]')?.focus(); }
        allocTotals();
    }

    /** Jangan render ulang saat pengguna sedang mengisi formulir (data dari sinkron tetap tersimpan). */
    const busyTyping = () => !!S.modal || ($app && $app.contains(document.activeElement) && document.activeElement.matches('input, select, textarea'));

    function head(title, sub, actions = '') {
        return `<div class="head"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="row">${actions}</div></div>`;
    }

    function emptyPos() {
        return `<div class="card empty"><h2>Belum ada pos</h2>
            <p>Buat pos untuk setiap kebutuhan: bulanan, tahunan, tabungan tujuan, saldo hutang, dana darurat, dan investasi FIRE.</p>
            <div class="row" style="justify-content:center"><button class="pb primary" data-pa="seed">Buat pos dari rencana yang ada</button>
            <button class="pb" data-pa="pos-new">+ Tambah pos manual</button></div></div>`;
    }

    // Dashboard
    function dashboard(s) {
        const m = nowYm();
        if (!s.active.length) return head('Dashboard', ymLabel(m)) + emptyPos();
        const infos = new Map(s.active.map(p => [p.id, info(s, p)]));
        const saving = sum(s.active.filter(p => !isDebt(p)).map(p => infos.get(p.id).bal));
        const debt = sum(s.active.filter(isDebt).map(p => Math.max(0, infos.get(p.id).bal)));
        const income = sum(s.txns.filter(t => t.kind === 'masuk' && ymParse(t.date) === m).map(t => t.amount));
        const alloc = sum(s.txns.filter(t => t.kind === 'setor' && ymParse(t.date) === m && s.posMap.has(t.pos)).map(t => t.amount));
        const plan = sum(s.active.map(p => suggestFor(s, p, m) + monthTx(s, p, m, 'setor')));
        const inv = s.active.filter(p => p.type === 'investasi');
        const invBal = sum(inv.map(p => infos.get(p.id).bal)), invTarget = sum(inv.map(p => p.target));
        let html = head('Dashboard', `Posisi ${ymLabel(m)}`, '<a class="pb primary" href="#/pos/alokasi">Alokasikan pemasukan</a>');
        html += `<div class="grid kpis">
            <div class="card kpi"><div class="label">Total saldo pos</div><div class="value">${rp(saving)}</div><div class="note">Semua pos selain hutang</div></div>
            <div class="card kpi"><div class="label">Sisa hutang</div><div class="value ${debt > 0 ? 'red' : ''}">${rp(debt)}</div><div class="note">${s.active.filter(isDebt).length} pos hutang</div></div>
            <div class="card kpi"><div class="label">Pemasukan ${MON[mOf(m) - 1]}</div><div class="value">${rp(income)}</div><div class="note">${income ? `Belum dialokasi ${rp(income - alloc - otherSpend(s, m))}` : 'Belum dicatat'}</div></div>
            <div class="card kpi"><div class="label">Alokasi ${MON[mOf(m) - 1]}</div><div class="value">${rp(alloc)}</div><div class="note">dari rencana ${rp(plan)}</div>${bar(plan ? alloc / plan : 0, alloc >= plan ? 'teal' : '')}</div>
            ${invTarget ? `<div class="card kpi"><div class="label">Progres FIRE</div><div class="value">${pct(invBal / invTarget)}</div><div class="note">${short(invBal)} dari ${short(invTarget)}</div>${bar(invBal / invTarget, 'teal')}</div>` : ''}
        </div>`;
        for (const type of TYPE_ORDER) {
            const list = s.active.filter(p => p.type === type);
            if (!list.length) continue;
            const total = sum(list.map(p => infos.get(p.id).bal));
            html += `<div class="section"><h2>${TYPES[type].label}</h2><span class="muted small">${list.length} pos · ${isDebt(list[0]) ? 'sisa' : 'saldo'} ${rp(total)}</span></div>
                <div class="grid poscards">${list.map(p => posCard(p, infos.get(p.id))).join('')}</div>`;
        }
        return html;
    }

    function posCard(p, i) {
        return `<div class="card poscard" data-pa="open" data-id="${esc(p.id)}" tabindex="0" role="link">
            <div class="top"><div class="name">${esc(p.name)}</div>${tag(p)}</div>
            <div class="row"><span class="bal ${isDebt(p) && i.bal > 0.5 ? 'red' : ''}">${rp(i.bal)}</span><span class="grow"></span><span class="strong small">${pct(i.ratio)}</span></div>
            ${bar(i.ratio, i.bar)}
            <div class="small">${esc(i.line)}</div>${i.sub ? `<div class="small muted">${esc(i.sub)}</div>` : ''}
        </div>`;
    }

    // Daftar pos
    function posListPage(s) {
        const list = s.pos.filter(p => S.showArchived || !p.archived);
        let html = head('Daftar pos', 'Atur pos, rencana alokasi, target, dan periode',
            `<label class="row small"><input type="checkbox" data-pa="toggle-archived" ${S.showArchived ? 'checked' : ''}> Tampilkan arsip</label>
             <button class="pb" data-pa="seed">Buat dari rencana</button><button class="pb primary" data-pa="pos-new">+ Tambah pos</button>`);
        if (!s.pos.length) return html + emptyPos();
        html += `<div class="tablewrap"><table><thead><tr><th>Pos</th><th>Jenis</th><th class="num">Rencana/bln</th><th class="num">Target</th><th>Periode</th><th class="num">Saldo</th><th style="width:140px">Progres</th><th></th></tr></thead><tbody>`;
        for (const type of TYPE_ORDER) {
            const group = list.filter(p => p.type === type);
            if (!group.length) continue;
            html += `<tr class="grouprow"><td colspan="8">${TYPES[type].label}</td></tr>`;
            group.forEach((p, idx) => {
                const i = info(s, p), m = nowYm();
                const target = isDebt(p) ? p.opening : p.target;
                const period = p.type === 'tahunan' ? `Tiap ${MONTHS[p.dueMonth - 1]}` : p.type === 'tujuan' ? `s.d. ${ymShort(p.due)}`
                    : p.start != null || p.end != null ? `${ymShort(p.start)} – ${p.end != null ? ymShort(p.end) : 'seterusnya'}` : 'Seterusnya';
                html += `<tr><td><a href="#/pos/p/${encodeURIComponent(p.id)}" class="strong">${esc(p.name)}</a>${p.group ? `<div class="small muted">${esc(p.group)}</div>` : ''}</td>
                    <td>${tag(p)}</td><td class="num">${rp(isDebt(p) || p.amount ? p.amount : plannedFor(p, Math.max(m, p.start ?? m)))}</td>
                    <td class="num">${target ? rp(target) : '<span class="muted">-</span>'}</td><td class="nowrap small">${period}</td>
                    <td class="num strong ${isDebt(p) && i.bal > 0.5 ? 'red' : ''}">${rp(i.bal)}</td><td>${bar(i.ratio, i.bar)}<div class="small muted">${pct(i.ratio)}</div></td>
                    <td class="nowrap right"><button class="pb sm" data-pa="move" data-id="${esc(p.id)}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} title="Naik">↑</button>
                    <button class="pb sm" data-pa="move" data-id="${esc(p.id)}" data-dir="1" ${idx === group.length - 1 ? 'disabled' : ''} title="Turun">↓</button>
                    <button class="pb sm" data-pa="pos-edit" data-id="${esc(p.id)}">Ubah</button></td></tr>`;
            });
        }
        return html + '</tbody></table></div>';
    }

    // Detail pos
    function posDetail(s, p) {
        const i = info(s, p), list = txOf(s, p), m = nowYm();
        let run = p.opening;
        const rows = list.map(t => { run += effect(p, t); return { t, bal: run }; }).reverse();
        const stats = [];
        stats.push([isDebt(p) ? 'Sisa hutang' : 'Saldo', rp(i.bal)]);
        if (isDebt(p)) {
            stats.push(['Hutang awal', rp(p.opening)], ['Cicilan per bulan', p.amount ? rp(p.amount) : '-'], ['Bunga per bulan', p.rate ? `${(p.rate * 100).toLocaleString('id-ID')}%` : '-']);
        } else {
            if (p.target) stats.push([p.type === 'tahunan' ? 'Target per tahun' : 'Target', rp(p.target)]);
            if (p.type === 'tahunan') stats.push(['Jatuh tempo', `Tiap ${MONTHS[p.dueMonth - 1]} (berikutnya ${ymShort(nextDue(p, m))})`]);
            if (p.type === 'tujuan') stats.push(['Tenggat', ymLabel(p.due)]);
            stats.push(['Rencana bulan ini', rp(plannedFor(p, m))], ['Saran alokasi bulan ini', rp(suggestFor(s, p, m))]);
            if (p.opening) stats.push(['Saldo awal', rp(p.opening)]);
        }
        stats.push(['Dialokasi bulan ini', rp(monthTx(s, p, m, 'setor'))], [isDebt(p) ? 'Tambah hutang bulan ini' : 'Terpakai bulan ini', rp(monthTx(s, p, m, 'pakai'))]);
        if (p.start != null || p.end != null) stats.push(['Periode', `${ymShort(p.start)} – ${p.end != null ? ymShort(p.end) : 'seterusnya'}`]);
        if (p.infl) stats.push(['Kenaikan per tahun', `${(p.infl * 100).toLocaleString('id-ID')}%`]);
        const total = (k) => sum(list.filter(t => t.kind === k).map(t => t.amount));
        return head(esc(p.name), `${tag(p)} ${p.group ? `· ${esc(p.group)}` : ''} ${p.note ? `· ${esc(p.note)}` : ''}`,
            `<button class="pb primary" data-pa="txn" data-id="${esc(p.id)}" data-kind="setor">${kindLabel(p, 'setor')}</button>
             <button class="pb" data-pa="txn" data-id="${esc(p.id)}" data-kind="pakai">${kindLabel(p, 'pakai')}</button>
             <button class="pb" data-pa="txn" data-id="${esc(p.id)}" data-kind="koreksi">Koreksi saldo</button>
             <button class="pb" data-pa="pos-edit" data-id="${esc(p.id)}">Ubah pos</button>`)
            + `<div class="two"><div class="grid">
                <div class="card"><div class="row"><h2 class="grow" style="margin:0">${isDebt(p) ? 'Sisa hutang' : 'Saldo'} per bulan</h2><span class="strong">${pct(i.ratio)}</span></div>
                <div style="margin:10px 0">${bar(i.ratio, i.bar, true)}</div><div class="small">${esc(i.line)}${i.sub ? ` · <span class="muted">${esc(i.sub)}</span>` : ''}</div>
                ${chart(s, p)}</div>
                <div class="card" style="padding:0"><div class="row" style="padding:16px 18px 6px"><h2 class="grow" style="margin:0">Riwayat</h2>
                <span class="small muted">${kindLabel(p, 'setor')} ${rp(total('setor'))} · ${kindLabel(p, 'pakai')} ${rp(total('pakai'))}</span></div>
                ${rows.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Tanggal</th><th>Jenis</th><th class="num">Nominal</th><th>Catatan</th><th class="num">${isDebt(p) ? 'Sisa' : 'Saldo'}</th><th></th></tr></thead><tbody>
                ${rows.map(({ t, bal }) => `<tr><td class="nowrap">${dateLabel(t.date)}</td><td>${kindLabel(p, t.kind)}</td><td class="num">${signed(p, t)}</td>
                    <td>${esc(t.note)}</td><td class="num strong">${rp(bal)}</td><td class="right"><button class="pb sm link" data-pa="txn-edit" data-id="${esc(t.id)}">Ubah</button><button class="pb sm link danger" data-pa="txn-del" data-id="${esc(t.id)}" title="Hapus transaksi">Hapus</button></td></tr>`).join('')}
                ${p.opening ? `<tr><td class="muted">Awal</td><td class="muted">${isDebt(p) ? 'Hutang awal' : 'Saldo awal'}</td><td></td><td></td><td class="num strong">${rp(p.opening)}</td><td></td></tr>` : ''}
                </tbody></table></div>` : '<p class="empty">Belum ada riwayat. Mulai dengan setor atau alokasi bulanan.</p>'}</div>
            </div><div class="card">${stats.map(([a, b]) => `<div class="stat"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>`;
    }

    /** Grafik garis saldo akhir bulan, dari bulan pertama sampai bulan ini (atau tenggat). */
    function chart(s, p) {
        const list = txOf(s, p), m = nowYm();
        const first = Math.min(...[p.start ?? m, ...list.map(t => ymParse(t.date))].filter(v => v != null), m) - 1;
        const last = Math.max(m, ...list.map(t => ymParse(t.date)));
        if (last - first > 240) return '';
        const pts = [];
        for (let x = first; x <= last; x++) pts.push([x, balanceAt(s, p, lastDay(x))]);
        const target = isDebt(p) ? 0 : p.target;
        const W = 900, H = 240, P = 44;
        const maxV = Math.max(1, target, ...pts.map(q => q[1])), minV = Math.min(0, ...pts.map(q => q[1]));
        const X = i => P + (i / Math.max(1, pts.length - 1)) * (W - P - 8);
        const Y = v => 10 + (1 - (v - minV) / (maxV - minV || 1)) * (H - 34);
        const line = pts.map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(q[1]).toFixed(1)}`).join('');
        const color = TYPES[p.type].color;
        const step = Math.max(1, Math.ceil(pts.length / 8));
        const labels = pts.map((q, i) => (i % step === 0 || i === pts.length - 1 ? `<text x="${X(i)}" y="${H - 6}" font-size="10" fill="#52647C" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${MON[mOf(q[0]) - 1]} ${String(yOf(q[0])).slice(2)}</text>` : '')).join('');
        return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik saldo">
            <text x="2" y="${Y(maxV) + 4}" font-size="10" fill="#52647C">${short(maxV)}</text><text x="2" y="${Y(minV) + 4}" font-size="10" fill="#52647C">${short(minV)}</text>
            <line x1="${P}" x2="${W - 8}" y1="${Y(minV)}" y2="${Y(minV)}" stroke="#DDE4ED"/>
            ${target ? `<line x1="${P}" x2="${W - 8}" y1="${Y(target)}" y2="${Y(target)}" stroke="#2F9E8F" stroke-dasharray="5 4"/><text x="${W - 10}" y="${Y(target) - 4}" font-size="10" fill="#2F9E8F" text-anchor="end">Target ${short(target)}</text>` : ''}
            <path d="${line}L${X(pts.length - 1)},${Y(minV)}L${X(0)},${Y(minV)}Z" fill="${color}" opacity=".08"/>
            <path d="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>${labels}</svg>`;
    }

    // Alokasi bulanan
    const monthNav = m => `<button class="pb" data-pa="alloc-month" data-dir="-1">‹</button><span class="strong" style="min-width:130px;text-align:center">${ymLabel(m)}</span>
             <button class="pb" data-pa="alloc-month" data-dir="1">›</button>`;

    // Pemasukan bulanan
    function incomePage(s) {
        const m = S.allocMonth, y = yOf(m);
        const incomes = s.txns.filter(t => t.kind === 'masuk' && ymParse(t.date) === m).slice().reverse();
        const total = sum(incomes.map(t => t.amount));
        const done = sum(s.active.map(p => monthTx(s, p, m, 'setor')));
        let html = head('Pemasukan bulanan', 'Catat semua uang masuk: gaji, konsultan, bonus, usaha.', monthNav(m));
        html += `<div class="two"><div class="grid">
            <div class="card" style="padding:0"><div class="row" style="padding:16px 18px 6px"><h2 class="grow" style="margin:0">Pemasukan ${ymLabel(m)}</h2><span class="strong">${rp(total)}</span></div>
            ${incomes.length ? `<table><thead><tr><th>Tanggal</th><th>Sumber</th><th class="num">Nominal</th><th></th></tr></thead><tbody>
                ${incomes.map(t => `<tr><td class="nowrap">${dateLabel(t.date)}</td><td>${esc(t.note || 'Pemasukan')}</td><td class="num teal strong">${rp(t.amount)}</td>
                <td class="right nowrap"><button class="pb sm link" data-pa="txn-edit" data-id="${esc(t.id)}">Ubah</button><button class="pb sm link danger" data-pa="txn-del" data-id="${esc(t.id)}">Hapus</button></td></tr>`).join('')}
                <tr class="total"><td colspan="2">Total</td><td class="num">${rp(total)}</td><td></td></tr></tbody></table>` : '<p class="empty">Belum ada pemasukan di bulan ini.</p>'}</div>
            <div class="card" style="padding:0"><div class="row" style="padding:16px 18px 6px"><h2 class="grow" style="margin:0">Ringkasan ${y}</h2></div>
            <table><thead><tr><th>Bulan</th><th class="num">Pemasukan</th><th class="num">Alokasi + lain-lain</th><th class="num">Sisa</th></tr></thead><tbody>
            ${Array.from({ length: 12 }, (_, k) => {
                const mm = ym(y, k + 1);
                const inc = sum(s.txns.filter(t => t.kind === 'masuk' && ymParse(t.date) === mm).map(t => t.amount));
                const al = sum(s.active.map(p => monthTx(s, p, mm, 'setor'))) + otherSpend(s, mm);
                return `<tr class="${mm === m ? 'sel' : ''}"><td><button class="pb sm link" data-pa="set-month" data-m="${mm}">${MONTHS[k]}</button></td><td class="num ${inc ? '' : 'zero'}">${inc ? rp(inc) : '–'}</td>
                    <td class="num ${al ? '' : 'zero'}">${al ? rp(al) : '–'}</td><td class="num ${inc - al < 0 ? 'red' : inc - al ? 'strong' : 'zero'}">${inc || al ? rp(inc - al) : '–'}</td></tr>`;
            }).join('')}</tbody></table></div></div>
            <div class="grid"><div class="card"><h2>Catat pemasukan</h2>
            <form data-pform="income" class="grid" style="gap:10px">
                ${field('Sumber', '<input class="i" name="note" placeholder="Gaji, konsultan, bonus..." required>')}
                ${field('Nominal', moneyInput('amount', 0, 'required'))}
                ${field('Tanggal', `<input class="i" type="date" name="date" value="${m === nowYm() ? today() : `${ymStr(m)}-01`}" required>`)}
                <button class="pb primary">+ Catat pemasukan</button></form></div>
            <div class="card"><div class="stat"><span>Total pemasukan</span><span>${rp(total)}</span></div>
            <div class="stat"><span>Sudah dialokasi</span><span>${rp(done)}</span></div>
            ${otherSpend(s, m) ? `<div class="stat"><span>Pengeluaran lain-lain</span><span>${rp(otherSpend(s, m))}</span></div>` : ''}<div class="stat"><span>Sisa belum dialokasi</span><span class="${total - done - otherSpend(s, m) < 0 ? 'red' : ''}">${rp(total - done - otherSpend(s, m))}</span></div>
            <a class="pb primary" style="margin-top:12px;width:100%" href="#/pos/alokasi">Alokasikan ke pos →</a></div></div></div>`;
        return html;
    }

    /** Pilihan pos untuk pengeluaran; kosong = Lain-lain (belum masuk pos). */
    function posSelect(s, sel, attrs = 'name="pos"') {
        return `<select class="i" ${attrs}><option value="">Lain-lain (belum masuk pos)</option>${TYPE_ORDER.map(type => {
            const g = s.active.filter(p => p.type === type);
            return g.length ? `<optgroup label="${TYPES[type].label}">${g.map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}${isDebt(p) ? ' (tambah hutang)' : ''}</option>`).join('')}</optgroup>` : '';
        }).join('')}</select>`;
    }

    // Pengeluaran bulanan: dari pos (saldo pos berkurang) atau Lain-lain (nanti dipindah / dibuatkan pos)
    function expensePage(s) {
        const m = S.allocMonth;
        const list = s.txns.filter(t => t.kind === 'pakai' && ymParse(t.date) === m).slice().reverse();
        const other = list.filter(t => !s.posMap.has(t.pos));
        const total = sum(list.map(t => t.amount)), otherTotal = sum(other.map(t => t.amount));
        const income = sum(s.txns.filter(t => t.kind === 'masuk' && ymParse(t.date) === m).map(t => t.amount));
        const used = s.active.map(p => ({ p, alloc: monthTx(s, p, m, 'setor'), spent: monthTx(s, p, m, 'pakai') })).filter(x => x.alloc || x.spent);
        let html = head('Pengeluaran bulanan', 'Catat uang keluar. Pilih pos-nya, atau masukkan ke Lain-lain lalu pindahkan / buatkan pos baru.', monthNav(m));
        html += `<div class="grid kpis">
            <div class="card kpi"><div class="label">Total pengeluaran</div><div class="value">${rp(total)}</div><div class="note">${list.length} catatan di ${ymShort(m)}</div></div>
            <div class="card kpi"><div class="label">Dari pos</div><div class="value">${rp(total - otherTotal)}</div><div class="note">mengurangi saldo pos</div></div>
            <div class="card kpi"><div class="label">Lain-lain (belum masuk pos)</div><div class="value ${otherTotal ? 'red' : ''}">${rp(otherTotal)}</div><div class="note">${other.length ? `${other.length} perlu dipindah ke pos` : 'semua sudah masuk pos'}</div></div>
            <div class="card kpi"><div class="label">Pemasukan ${ymShort(m)}</div><div class="value">${rp(income)}</div><div class="note"><a href="#/pos/pemasukan">kelola pemasukan</a></div></div></div>
            <div class="two"><div class="grid">
            <div class="card" style="padding:0"><div class="row" style="padding:16px 18px 6px"><h2 class="grow" style="margin:0">Pengeluaran ${ymLabel(m)}</h2></div>
            ${list.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Tanggal</th><th>Keterangan</th><th style="min-width:220px">Pos</th><th class="num">Nominal</th><th></th></tr></thead><tbody>
                ${list.map(t => `<tr class="${s.posMap.has(t.pos) ? '' : 'unassigned'}"><td class="nowrap">${dateLabel(t.date)}</td><td>${esc(t.note || '-')}</td>
                <td>${posSelect(s, s.posMap.has(t.pos) ? t.pos : '', `data-pchange="exp-pos" data-id="${esc(t.id)}"`)}</td><td class="num red strong">${rp(t.amount)}</td>
                <td class="right nowrap">${s.posMap.has(t.pos) ? '' : `<button class="pb sm" data-pa="exp-newpos" data-id="${esc(t.id)}" title="Buat pos baru untuk pengeluaran ini">+ Pos baru</button>`}
                <button class="pb sm link" data-pa="txn-edit" data-id="${esc(t.id)}">Ubah</button><button class="pb sm link danger" data-pa="txn-del" data-id="${esc(t.id)}">Hapus</button></td></tr>`).join('')}
                <tr class="total"><td colspan="3">Total</td><td class="num">${rp(total)}</td><td></td></tr></tbody></table></div>` : '<p class="empty">Belum ada pengeluaran di bulan ini.</p>'}</div>
            <div class="card" style="padding:0"><div class="row" style="padding:16px 18px 6px"><h2 class="grow" style="margin:0">Alokasi vs terpakai per pos</h2></div>
            ${used.length ? `<table><thead><tr><th>Pos</th><th class="num">Dialokasi</th><th class="num">Terpakai</th><th style="width:160px">Pemakaian</th><th class="num">Saldo pos</th></tr></thead><tbody>
                ${used.map(({ p, alloc, spent }) => `<tr><td><a href="#/pos/p/${encodeURIComponent(p.id)}">${esc(p.name)}</a></td><td class="num">${rp(alloc)}</td><td class="num">${rp(spent)}</td>
                <td>${bar(alloc ? spent / alloc : spent ? 1 : 0, spent > alloc ? 'red' : 'teal')}<div class="small muted">${alloc ? pct(spent / alloc) : spent ? 'tanpa alokasi' : ''}</div></td>
                <td class="num strong ${isDebt(p) ? 'red' : ''}">${rp(balanceAt(s, p))}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Belum ada alokasi atau pengeluaran pos di bulan ini.</p>'}</div></div>
            <div class="card"><h2>Catat pengeluaran</h2>
            <form data-pform="expense" class="grid" style="gap:10px">
                ${field('Keterangan', '<input class="i" name="note" placeholder="Belanja bulanan, bensin, servis..." required>')}
                ${field('Nominal', moneyInput('amount', 0, 'required'))}
                ${field('Pos', posSelect(s, S.lastExpensePos || ''), 'Pilih Lain-lain kalau belum ada pos-nya')}
                ${field('Tanggal', `<input class="i" type="date" name="date" value="${m === nowYm() ? today() : `${ymStr(m)}-01`}" required>`)}
                <button class="pb primary">+ Catat pengeluaran</button></form></div></div>`;
        return html;
    }

    function allocPage(s) {
        const m = S.allocMonth;
        const incomes = s.txns.filter(t => t.kind === 'masuk' && ymParse(t.date) === m);
        const income = sum(incomes.map(t => t.amount));
        const list = s.active; // semua pos aktif, termasuk yang belum mulai / sudah selesai periodenya
        const done = sum(list.map(p => monthTx(s, p, m, 'setor')));
        let html = head('Alokasi bulanan', 'Arahkan pemasukan bulan ini ke pos-pos (menabung ke amplop). Pengeluaran dicatat di tab Pengeluaran.', monthNav(m));
        if (!s.active.length) return html + emptyPos();
        html += `<div class="steps"><span><b>1</b> Catat pemasukan di tab <a href="#/pos/pemasukan">Pemasukan</a></span><span><b>2</b> Isi nominal per pos, atau pakai <i>Isi sesuai saran</i> / <i>Isi sisa</i></span><span><b>3</b> Klik <i>Simpan alokasi</i>: saldo tiap pos bertambah</span></div>
            <div class="grid kpis">
            <div class="card kpi"><div class="label">Pemasukan ${ymShort(m)}</div><div class="value">${rp(income)}</div><div class="note">${incomes.length} catatan · <a href="#/pos/pemasukan">kelola</a></div></div>
            <div class="card kpi"><div class="label">Sudah dialokasi</div><div class="value">${rp(done)}</div><div class="note">tersimpan di bulan ini</div></div>
            <div class="card kpi"><div class="label">Sisa belum dialokasi</div><div class="value" id="alloc-free-top">${rp(income - done - otherSpend(s, m))}</div><div class="note">${otherSpend(s, m) ? `sudah dikurangi pengeluaran lain-lain ${rp(otherSpend(s, m))}` : 'termasuk isian di bawah'}</div></div></div>
            `;
        html += `<div class="card" style="padding:0"><form data-pform="alloc">
            <div class="row" style="padding:16px 18px 8px"><h2 class="grow" style="margin:0">Arahkan ke pos</h2>
                <button type="button" class="pb sm" data-pa="alloc-fill">Isi sesuai saran</button><button type="button" class="pb sm" data-pa="alloc-clear">Kosongkan</button></div>
            <div style="overflow-x:auto"><table><thead><tr><th>Pos</th><th class="num">Saldo sekarang</th><th class="num">Saran</th><th class="num">Sudah bulan ini</th><th class="num" style="width:170px">Alokasi baru</th><th></th></tr></thead><tbody>`;
        if (!list.length) html += `<tr><td colspan="6" class="muted" style="text-align:center;padding:24px">Belum ada pos yang aktif di ${ymLabel(m)}. Cek periode mulai pos, atau pindah bulan.</td></tr>`;
        for (const type of TYPE_ORDER) {
            const group = list.filter(p => p.type === type);
            if (!group.length) continue;
            html += `<tr class="grouprow"><td colspan="6">${TYPES[type].label}</td></tr>`;
            for (const p of group) {
                const period = inPeriod(p, m) ? '' : p.start != null && m < p.start ? `Mulai ${ymShort(p.start)}` : 'Periode sudah selesai';
                const sug = suggestFor(s, p, m), already = monthTx(s, p, m, 'setor');
                html += `<tr><td><a href="#/pos/p/${encodeURIComponent(p.id)}" class="strong">${esc(p.name)}</a>${period ? `<div class="small muted">${period}</div>` : ''}</td><td class="num ${isDebt(p) ? 'red' : ''}">${rp(balanceAt(s, p))}</td>
                    <td class="num">${sug ? rp(sug) : '<span class="muted">-</span>'}</td><td class="num ${already ? 'teal strong' : 'muted'}">${rp(already)}</td>
                    <td class="num">${moneyInput('a_' + p.id, S.allocDraft[p.id] || 0, `data-alloc="${esc(p.id)}" data-sug="${Math.max(0, Math.round(sug - already))}" placeholder="0"`)}</td><td><button type="button" class="pb sm" data-pa="alloc-rest" data-id="${esc(p.id)}" title="Masukkan seluruh sisa pemasukan ke pos ini">Isi sisa</button></td></tr>`;
            }
        }
        html += `</tbody></table></div><div class="alloc-sum">
            <div><div class="small muted">Pemasukan belum dialokasi</div><div class="v" id="alloc-free"></div></div>
            <div><div class="small muted">Alokasi baru</div><div class="v" id="alloc-new"></div></div>
            <span class="grow"></span>${field('Tanggal', `<input class="i" type="date" name="date" value="${m === nowYm() ? today() : `${ymStr(m)}-01`}" required>`)}
            <button class="pb primary">Simpan alokasi</button></div></form></div>`;
        return html;
    }

    /** Pemasukan bulan ini yang belum dialokasi, termasuk isian yang belum disimpan. */
    function allocFree() {
        const s = snap(), m = S.allocMonth;
        const income = sum(s.txns.filter(t => t.kind === 'masuk' && ymParse(t.date) === m).map(t => t.amount));
        const done = sum(s.active.map(p => monthTx(s, p, m, 'setor')));
        return income - done - otherSpend(s, m) - sum(Object.values(S.allocDraft).map(Number));
    }

    function allocTotals() {
        const form = $app.querySelector('form[data-pform="alloc"]');
        if (!form) return;
        const s = snap(), m = S.allocMonth;
        const income = sum(s.txns.filter(t => t.kind === 'masuk' && ymParse(t.date) === m).map(t => t.amount));
        const done = sum(s.active.map(p => monthTx(s, p, m, 'setor')));
        const draft = sum(Object.values(S.allocDraft).map(Number));
        const free = income - done - draft;
        document.getElementById('alloc-new').textContent = rp(draft);
        const el = document.getElementById('alloc-free');
        el.textContent = rp(free);
        el.className = 'v ' + (free < 0 ? 'red' : '');
        const top = document.getElementById('alloc-free-top');
        if (top) { top.textContent = rp(free); top.className = 'value ' + (free < 0 ? 'red' : ''); }
    }

    // Riwayat semua pos
    function historyPage(s) {
        const f = S.hist;
        const list = s.txns.filter(t => (!f.pos || t.pos === f.pos) && (!f.kind || t.kind === f.kind) && (!f.month || t.date.startsWith(f.month))).slice().reverse();
        const tot = k => sum(list.filter(t => t.kind === k).map(t => t.amount));
        let html = head('Riwayat', 'Semua setoran, pemakaian, koreksi, dan pemasukan');
        html += `<div class="card" style="margin-bottom:14px"><div class="row">
            <select class="i" data-pfilter="pos"><option value="">Semua pos</option>${s.pos.map(p => `<option value="${esc(p.id)}" ${f.pos === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="" disabled>──────</option></select>
            <select class="i" data-pfilter="kind"><option value="">Semua jenis</option>${[['setor', 'Setor / bayar'], ['pakai', 'Pakai / tambah hutang'], ['koreksi', 'Koreksi'], ['masuk', 'Pemasukan']].map(([k, l]) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <input class="i" type="month" data-pfilter="month" value="${esc(f.month)}">
            ${f.pos || f.kind || f.month ? '<button class="pb sm" data-pa="hist-reset">Hapus filter</button>' : ''}
            <span class="grow"></span><span class="small muted">${list.length} transaksi · setor ${rp(tot('setor'))} · pakai ${rp(tot('pakai'))} · pemasukan ${rp(tot('masuk'))}</span></div></div>`;
        if (!list.length) return html + '<div class="card empty">Belum ada transaksi.</div>';
        html += `<div class="tablewrap"><table><thead><tr><th>Tanggal</th><th>Pos</th><th>Jenis</th><th class="num">Nominal</th><th>Catatan</th><th></th></tr></thead><tbody>
            ${list.slice(0, 1000).map(t => {
                const p = s.posMap.get(t.pos);
                return `<tr><td class="nowrap">${dateLabel(t.date)}</td><td>${t.kind === 'masuk' ? '<span class="muted">Pemasukan</span>' : p ? `<a href="#/pos/p/${encodeURIComponent(p.id)}">${esc(p.name)}</a>` : t.pos ? '<span class="muted">(pos dihapus)</span>' : '<span class="tag off">Lain-lain</span>'}</td>
                    <td>${kindLabel(p, t.kind)}</td><td class="num">${t.kind === 'masuk' ? `<span class="teal">${rp(t.amount)}</span>` : p ? signed(p, t) : rp(t.amount)}</td>
                    <td>${esc(t.note)}</td><td class="right"><button class="pb sm link" data-pa="txn-edit" data-id="${esc(t.id)}">Ubah</button><button class="pb sm link danger" data-pa="txn-del" data-id="${esc(t.id)}" title="Hapus transaksi">Hapus</button></td></tr>`;
            }).join('')}</tbody></table></div>`;
        return html;
    }

    // Rencana 10 tahun
    function planPage(s) {
        let html = head('Rencana 10 tahun', 'Rencana alokasi per pos dari pengaturan pos (alokasi/bln, target, tenggat, kenaikan per tahun)',
            `<div class="pill-filter"><button class="${S.planMode === 'tahun' ? 'on' : ''}" data-pa="plan-mode" data-mode="tahun">Per tahun</button>
             <button class="${S.planMode === 'bulan' ? 'on' : ''}" data-pa="plan-mode" data-mode="bulan">Per bulan</button></div>`);
        if (!s.active.length) return html + emptyPos();
        const base = planStart(s);
        const months = Array.from({ length: PLAN_YEARS * 12 }, (_, i) => base + i);
        const rows = new Map(s.active.map(p => [p.id, planRow(p, months, base)]));
        let cols;
        if (S.planMode === 'tahun') {
            cols = Array.from({ length: PLAN_YEARS }, (_, y) => ({ label: String(yOf(base) + y), idx: months.map((_, i) => i).slice(y * 12, y * 12 + 12) }));
        } else {
            const year = S.planYear ?? yOf(Math.max(base, nowYm()));
            const yi = Math.min(PLAN_YEARS - 1, Math.max(0, year - yOf(base)));
            html += `<div class="row" style="margin-bottom:12px"><span class="muted small">Tahun</span>${Array.from({ length: PLAN_YEARS }, (_, y) => yOf(base) + y)
                .map(y => `<button class="pb sm ${y === yOf(base) + yi ? 'primary' : ''}" data-pa="plan-year" data-year="${y}">${y}</button>`).join('')}</div>`;
            cols = Array.from({ length: 12 }, (_, k) => ({ label: MON[k], idx: [yi * 12 + k] }));
        }
        const cell = v => `<td class="num ${v < 0.5 ? 'zero' : ''}">${v < 0.5 ? '–' : short(v)}</td>`;
        html += `<div class="tablewrap"><table class="plan"><thead><tr><th>Pos</th>${cols.map(c => `<th class="num">${c.label}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>`;
        const colTotals = cols.map(() => 0);
        for (const type of TYPE_ORDER) {
            const group = s.active.filter(p => p.type === type);
            if (!group.length) continue;
            html += `<tr class="grouprow"><td colspan="${cols.length + 2}">${TYPES[type].label}</td></tr>`;
            for (const p of group) {
                const r = rows.get(p.id), vals = cols.map(c => sum(c.idx.map(i => r[i])));
                vals.forEach((v, i) => (colTotals[i] += v));
                html += `<tr><td><a href="#/pos/p/${encodeURIComponent(p.id)}">${esc(p.name)}</a></td>${vals.map(cell).join('')}<td class="num strong">${short(sum(vals))}</td></tr>`;
            }
        }
        html += `<tr class="total"><td>Total alokasi</td>${colTotals.map(v => `<td class="num">${short(v)}</td>`).join('')}<td class="num">${short(sum(colTotals))}</td></tr>`;
        html += `<tr><td class="muted">Rata-rata per bulan</td>${colTotals.map((v, i) => `<td class="num muted">${short(v / cols[i].idx.length)}</td>`).join('')}<td></td></tr></tbody></table></div>
            <p class="small muted">Hutang dihitung dengan cicilan per bulan dan bunga sampai lunas. Tabungan tujuan tanpa alokasi tetap dibagi rata sampai tenggat; pos tahunan tanpa alokasi = target/12.</p>`;
        return html;
    }

    // ---------- modal ----------

    function modalHtml(s) {
        const md = S.modal;
        let inner = '';
        if (md.type === 'pos') inner = posForm(s, md);
        else if (md.type === 'txn') inner = txnForm(s, md);
        else if (md.type === 'seed') inner = seedForm(s, md);
        return `<div class="modal-bg" data-pa="modal-bg"><div class="modal" role="dialog" aria-modal="true">${inner}</div></div>`;
    }

    function posForm(s, md) {
        const d = md.draft;
        const t = d.type;
        const pctVal = v => (v ? +(v * 100).toFixed(4) : '');
        const common = {
            amount: field(t === 'hutang' ? 'Cicilan per bulan' : t === 'bulanan' ? 'Alokasi per bulan' : 'Alokasi per bulan (opsional)', moneyInput('amount', d.amount),
                t === 'tahunan' ? 'Kosong = target ÷ 12' : t === 'tujuan' ? 'Kosong = dibagi rata sampai tenggat' : ''),
            target: field(t === 'tahunan' ? 'Target per tahun' : 'Target', moneyInput('target', d.target)),
            opening: field(t === 'hutang' ? 'Sisa hutang awal' : 'Saldo awal', moneyInput('opening', d.opening), t === 'hutang' ? '' : 'Saldo yang sudah ada sebelum mulai dicatat'),
            start: field('Mulai', monthInput('start', d.start)),
            end: field('Selesai (opsional)', monthInput('end', d.end), 'Kosong = seterusnya'),
            infl: field('Kenaikan per tahun (%)', `<input class="i" name="infl" type="number" step="0.1" value="${pctVal(d.infl)}">`, 'Misal inflasi 4'),
            rate: field('Bunga per bulan (%)', `<input class="i" name="rate" type="number" step="0.01" value="${pctVal(d.rate)}">`),
            due: field('Tenggat', monthInput('due', d.due, 'required')),
            dueMonth: field('Bulan jatuh tempo', `<select class="i" name="due_month">${MONTHS.map((n, i) => `<option value="${i + 1}" ${d.dueMonth === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select>`),
        };
        const fields = {
            bulanan: ['amount', 'start', 'end', 'infl', 'opening'],
            tahunan: ['target', 'dueMonth', 'amount', 'start', 'infl', 'opening'],
            tujuan: ['target', 'due', 'amount', 'start', 'opening'],
            hutang: ['opening', 'amount', 'rate', 'start', 'end'],
            darurat: ['target', 'amount', 'start', 'opening'],
            investasi: ['target', 'amount', 'start', 'infl', 'opening'],
        }[t];
        return `<form data-pform="pos"><h2>${md.id ? 'Ubah pos' : 'Tambah pos'}</h2>
            <div class="fgrid">${field('Nama pos', `<input class="i" name="name" value="${esc(d.name)}" required data-autofocus>`)}
            ${field('Jenis', `<select class="i" name="type" data-pchange="pos-type">${TYPE_ORDER.map(k => `<option value="${k}" ${k === t ? 'selected' : ''}>${TYPES[k].label}</option>`).join('')}</select>`)}</div>
            <p class="hint">${TYPES[t].desc}</p>
            <div class="fgrid">${fields.map(k => common[k]).join('')}${field('Grup (opsional)', `<input class="i" name="group" value="${esc(d.group)}" placeholder="Misal: Anak, Rumah">`)}</div>
            <div style="margin-top:12px">${field('Catatan', `<input class="i" name="note" value="${esc(d.note)}">`)}</div>
            ${md.error ? `<p class="err">${esc(md.error)}</p>` : ''}
            <div class="actions">${md.id ? `<button type="button" class="pb" data-pa="pos-archive">${d.archived ? 'Aktifkan lagi' : 'Arsipkan'}</button>
            <button type="button" class="pb danger" data-pa="pos-delete">${md.confirmDelete ? 'Yakin hapus pos & riwayatnya?' : 'Hapus'}</button><span class="grow"></span>` : ''}
            <button type="button" class="pb" data-pa="modal-close">Batal</button><button class="pb primary">Simpan</button></div></form>`;
    }

    function txnForm(s, md) {
        const t = md.draft, p = s.posMap.get(t.pos);
        const isIncome = t.kind === 'masuk';
        const bal = p ? balanceAt(s, p) - (md.id && t.kind === 'koreksi' ? t.amount : 0) : 0;
        const posSel = t.kind === 'pakai' && (md.expense || !p) ? field('Pos', posSelect(s, t.pos)) : '';
        const kinds = isIncome || posSel ? '' : field('Jenis', `<select class="i" name="kind" data-pchange="txn-kind">${['setor', 'pakai', 'koreksi'].map(k => `<option value="${k}" ${k === t.kind ? 'selected' : ''}>${kindLabel(p, k)}</option>`).join('')}</select>`);
        const amount = t.kind === 'koreksi'
            ? field(isDebt(p) ? 'Sisa hutang seharusnya' : 'Saldo seharusnya', moneyInput('target', bal + (md.id ? t.amount : 0), 'required data-autofocus'), `Saat ini tercatat ${rp(bal + (md.id ? t.amount : 0))}. Selisihnya disimpan sebagai koreksi.`)
            : field('Nominal', moneyInput('amount', t.amount, 'required data-autofocus'));
        return `<form data-pform="txn"><h2>${md.id ? 'Ubah transaksi' : kindLabel(p, t.kind)}${p ? ` · ${esc(p.name)}` : ''}</h2>
            <div class="fgrid">${posSel}${kinds}${amount}${field('Tanggal', `<input class="i" type="date" name="date" value="${esc(t.date)}" required>`)}</div>
            <div style="margin-top:12px">${field(isIncome ? 'Sumber' : 'Catatan', `<input class="i" name="note" value="${esc(t.note)}">`)}</div>
            ${md.error ? `<p class="err">${esc(md.error)}</p>` : ''}
            <div class="actions">${md.id ? `<button type="button" class="pb danger" data-pa="txn-delete">${md.confirmDelete ? 'Yakin hapus?' : 'Hapus'}</button><span class="grow"></span>` : ''}
            <button type="button" class="pb" data-pa="modal-close">Batal</button><button class="pb primary">Simpan</button></div></form>`;
    }

    function seedForm(s, md) {
        if (!md.items) return '<h2>Membaca rencana...</h2>';
        const existing = new Set(s.pos.map(p => p.name.toLowerCase()));
        return `<form data-pform="seed"><h2>Buat pos dari rencana</h2>
            <p class="hint">Diambil dari pengaturan rencana di aplikasi utama${md.fromFile ? ' (rencana awal)' : ''}. Centang yang mau dibuat; semuanya bisa diubah lagi.</p>
            <div class="tablewrap" style="max-height:50vh;overflow:auto"><table><thead><tr><th></th><th>Pos</th><th>Jenis</th><th class="num">Nilai</th><th>Periode</th></tr></thead><tbody>
            ${md.items.map((it, i) => {
                const dup = existing.has(it.name.toLowerCase());
                const v = it.type === 'hutang' ? it.opening : it.type === 'bulanan' ? it.amount : it.target;
                return `<tr><td><input type="checkbox" name="pick" value="${i}" ${dup ? '' : 'checked'}></td><td>${esc(it.name)}${dup ? '<div class="small muted">Sudah ada</div>' : ''}</td>
                    <td><span class="tag ${it.type}">${TYPES[it.type].label}</span></td><td class="num">${rp(v)}${it.type === 'bulanan' ? '/bln' : ''}</td>
                    <td class="small nowrap">${it.due ? `s.d. ${ymShort(ymParse(it.due))}` : `${it.start ? ymShort(ymParse(it.start)) : ''}${it.end ? ` – ${ymShort(ymParse(it.end))}` : ''}`}</td></tr>`;
            }).join('')}</tbody></table></div>
            <div class="actions"><button type="button" class="pb" data-pa="modal-close">Batal</button><button class="pb primary">Buat pos terpilih</button></div></form>`;
    }

    /** Pos usulan dari rm_config (rencana aplikasi utama) atau rencana-awal.json. */
    function seedItems(o) {
        const n = v => num(v), start = o.start;
        const prev = s => { const v = ymParse(s); return v == null ? null : ymStr(v - 1); };
        const items = [];
        if (n(o.living)) items.push({ name: 'Belanja bulanan', type: 'bulanan', amount: n(o.living), infl: n(o.living_infl), start });
        if (n(o.school)) items.push({ name: 'Sekolah bulanan', type: 'bulanan', amount: n(o.school), infl: n(o.school_infl), start: o.school_from || start });
        if (n(o.house1)) items.push({ name: 'Cicilan rumah (fix)', type: 'bulanan', amount: n(o.house1), start, end: n(o.house2) ? prev(o.house_float) : o.house_end });
        if (n(o.house2)) items.push({ name: 'Cicilan rumah (floating)', type: 'bulanan', amount: n(o.house2), start: o.house_float, end: o.house_end });
        if (n(o.car)) items.push({ name: 'Cicilan mobil', type: 'bulanan', amount: n(o.car), start, end: o.car_end });
        if (n(o.card)) items.push({ name: 'Kartu kredit', type: 'hutang', opening: n(o.card), amount: n(o.card_light), rate: n(o.card_rate), start });
        for (const x of Array.isArray(o.others) ? o.others : []) items.push({ name: String(x.name), type: 'bulanan', amount: n(x.amount), start: x.from || start, end: x.end });
        const s0 = ymParse(start);
        for (const x of Array.isArray(o.schools) ? o.schools : []) {
            const years = s0 == null || ymParse(x.pay) == null ? 0 : yOf(ymParse(x.pay)) - yOf(s0);
            items.push({ name: String(x.name), type: 'tujuan', target: Math.round(n(x.amount) * (1 + n(o.school_infl)) ** years), start: x.from, due: x.pay });
        }
        const em = n(o.emergency_months) * (n(o.house2) + n(o.living) + n(o.school));
        if (em) items.push({ name: 'Dana darurat', type: 'darurat', target: Math.round(em), start, note: `${n(o.emergency_months)} bulan pengeluaran pokok` });
        if (n(o.fire_min)) items.push({ name: 'Investasi FIRE', type: 'investasi', target: n(o.fire_min), start, note: n(o.fire_full) ? `FIRE penuh ${rp(n(o.fire_full))}` : '' });
        return items;
    }

    function posDraft(p) {
        if (p) return { ...p };
        return { name: '', type: 'bulanan', amount: 0, target: 0, opening: 0, rate: 0, infl: 0, start: nowYm(), end: null, due: null, dueMonth: mOf(nowYm()), group: '', note: '', archived: false };
    }

    /** Baca isian formulir pos ke draft (dipakai saat ganti jenis tanpa kehilangan isian). */
    function readPosForm(form, d) {
        const g = k => form.elements[k];
        const money = k => (g(k) ? parseMoney(g(k).value) : d[k]);
        const month = k => (g(k) ? ymParse(g(k).value) : d[k]);
        const pctIn = k => (g(k) ? num(g(k).value) / 100 : d[k]);
        return {
            ...d, name: g('name').value.trim(), type: g('type').value, group: g('group').value.trim(), note: g('note').value.trim(),
            amount: money('amount'), target: money('target'), opening: money('opening'), rate: pctIn('rate'), infl: pctIn('infl'),
            start: month('start'), end: month('end'), due: month('due'), dueMonth: g('due_month') ? +g('due_month').value : d.dueMonth,
        };
    }

    const posData = d => ({
        name: d.name, type: d.type, group: d.group, note: d.note, amount: d.amount, target: d.target, opening: d.opening, rate: d.rate, infl: d.infl,
        start: d.start == null ? null : ymStr(d.start), end: d.end == null ? null : ymStr(d.end), due: d.due == null ? null : ymStr(d.due),
        due_month: d.dueMonth, order: d.order ?? Date.now(), archived: !!d.archived,
    });

    const txnData = t => ({ pos: t.pos, date: t.date, kind: t.kind, amount: t.amount, note: t.note, batch: t.batch || '', created: t.created || Date.now() });

    // ---------- aksi ----------

    function openPosModal(id) {
        const p = id ? snap().posMap.get(id) : null;
        S.modal = { type: 'pos', id: p ? p.id : null, draft: posDraft(p) };
        render();
    }

    function openTxnModal(posId, kind) {
        S.modal = { type: 'txn', id: null, draft: { pos: posId, kind, amount: 0, date: today(), note: '' } };
        render();
    }

    async function openSeed() {
        S.modal = { type: 'seed' }; render();
        let o = snap().config, fromFile = false;
        if (!o) {
            try { o = await (await fetch(CFG.assets + '/rencana-awal.json')).json(); fromFile = true; } catch { o = {}; }
        }
        if (S.modal?.type !== 'seed') return;
        S.modal.items = seedItems(o || {}); S.modal.fromFile = fromFile;
        render();
    }

    const ACT = {
        open: el => { location.hash = '#/pos/p/' + encodeURIComponent(el.dataset.id); },
        'pos-new': () => openPosModal(null),
        'pos-edit': el => openPosModal(el.dataset.id),
        seed: openSeed,
        txn: el => openTxnModal(el.dataset.id, el.dataset.kind),
        'txn-edit': el => {
            const t = snap().txns.find(x => x.id === el.dataset.id);
            if (t) { S.modal = { type: 'txn', id: t.id, draft: { ...t } }; render(); }
        },
        'modal-close': () => { S.modal = null; render(); },
        'modal-bg': (el, ev) => { if (ev.target === el) { S.modal = null; render(); } },
        'pos-archive': () => {
            const md = S.modal, p = snap().posMap.get(md.id);
            put(E_POS, p.id, { ...p.raw, archived: !p.archived });
            S.modal = null; commit(); toast(p.archived ? 'Pos diaktifkan lagi' : 'Pos diarsipkan');
        },
        'pos-delete': () => {
            const md = S.modal;
            if (!md.confirmDelete) { md.draft = readPosForm($app.querySelector('form[data-pform="pos"]'), md.draft); md.confirmDelete = true; render(); return; }
            const s = snap(), p = s.posMap.get(md.id);
            put(E_POS, p.id, p.raw, true);
            txOf(s, p).forEach(t => put(E_TXN, t.id, txnData(t), true));
            S.modal = null; location.hash = '#/pos/daftar'; commit(); toast('Pos dihapus');
        },
        'txn-del': el => {
            const t = snap().txns.find(x => x.id === el.dataset.id);
            if (!t) return;
            put(E_TXN, t.id, txnData(t), true);
            commit();
            toast(`Transaksi ${rp(t.amount)} dihapus`, t);
        },
        undo: () => {
            const t = S.undo;
            if (!t) return;
            put(E_TXN, t.id, txnData(t));
            S.undo = null; commit(); toast('Transaksi dikembalikan');
        },
        'txn-delete': () => {
            const md = S.modal;
            if (!md.confirmDelete) { md.confirmDelete = true; render(); return; }
            put(E_TXN, md.id, txnData(md.draft), true);
            S.modal = null; commit(); toast('Transaksi dihapus');
        },
        move: el => {
            const s = snap(), p = s.posMap.get(el.dataset.id);
            const group = s.pos.filter(x => x.type === p.type && (S.showArchived || !x.archived));
            const i = group.indexOf(p), j = i + Number(el.dataset.dir);
            if (j < 0 || j >= group.length) return;
            [group[i], group[j]] = [group[j], group[i]];
            group.forEach((x, k) => { if (x.order !== k) put(E_POS, x.id, { ...x.raw, order: k }); });
            commit();
        },
        'toggle-archived': el => { S.showArchived = el.checked; render(); },
        'alloc-month': el => { S.allocMonth += Number(el.dataset.dir); S.allocDraft = {}; render(); },
        'alloc-fill': () => {
            $app.querySelectorAll('[data-alloc]').forEach(inp => { const v = Number(inp.dataset.sug) || 0; inp.value = moneyVal(v); S.allocDraft[inp.dataset.alloc] = v; });
            allocTotals();
        },
        'exp-newpos': el => {
            const t = snap().txns.find(x => x.id === el.dataset.id);
            if (!t) return;
            S.modal = { type: 'pos', id: null, draft: { ...posDraft(null), name: t.note, amount: t.amount }, assignTxn: t.id };
            render();
        },
        'set-month': el => { S.allocMonth = Number(el.dataset.m); S.allocDraft = {}; render(); },
        'alloc-rest': el => {
            const free = allocFree();
            if (free <= 0) { toast('Tidak ada sisa pemasukan. Catat pemasukan dulu.'); return; }
            const id = el.dataset.id, v = (Number(S.allocDraft[id]) || 0) + free;
            S.allocDraft[id] = v;
            const inp = $app.querySelector(`[data-alloc="${CSS.escape(id)}"]`);
            if (inp) inp.value = moneyVal(v);
            allocTotals();
        },
        'alloc-clear': () => { $app.querySelectorAll('[data-alloc]').forEach(inp => { inp.value = ''; }); S.allocDraft = {}; allocTotals(); },
        'hist-reset': () => { S.hist = { pos: '', month: '', kind: '' }; render(); },
        'plan-mode': el => { S.planMode = el.dataset.mode; render(); },
        'plan-year': el => { S.planYear = Number(el.dataset.year); render(); },
    };

    const SUBMIT = {
        pos(form) {
            const md = S.modal, d = readPosForm(form, md.draft);
            md.draft = d;
            if (!d.name) { md.error = 'Nama pos wajib diisi.'; render(); return; }
            if (d.type === 'tujuan' && d.due == null) { md.error = 'Tabungan tujuan perlu tenggat.'; render(); return; }
            if (d.type === 'hutang' && !d.opening) { md.error = 'Isi sisa hutang awal.'; render(); return; }
            if (d.end != null && d.start != null && d.end < d.start) { md.error = 'Bulan selesai sebelum bulan mulai.'; render(); return; }
            const id = md.id || uuid();
            const old = md.id ? snap().posMap.get(md.id).raw : {};
            put(E_POS, id, { ...old, ...posData({ ...d, order: md.id ? old.order : Date.now() }) });
            const tx = md.assignTxn && snap().txns.find(x => x.id === md.assignTxn);
            if (tx) put(E_TXN, tx.id, txnData({ ...tx, pos: id }));
            S.modal = null; commit(); toast(md.id ? 'Pos disimpan' : 'Pos ditambahkan');
        },
        txn(form) {
            const md = S.modal, t = { ...md.draft }, s = snap(), p = s.posMap.get(t.pos);
            t.date = form.elements.date.value;
            t.note = form.elements.note.value.trim();
            if (form.elements.kind) t.kind = form.elements.kind.value;
            if (form.elements.pos) t.pos = form.elements.pos.value;
            if (t.kind === 'koreksi') {
                const cur = balanceAt(s, p) - (md.id && md.draft.kind === 'koreksi' ? md.draft.amount : 0);
                t.amount = parseMoney(form.elements.target.value) - cur;
                if (!t.note) t.note = 'Koreksi saldo';
            } else t.amount = Math.abs(parseMoney(form.elements.amount.value));
            if (!validDate(t.date)) { md.error = 'Tanggal belum diisi.'; render(); return; }
            if (t.kind !== 'koreksi' && !t.amount) { md.error = 'Nominal belum diisi.'; render(); return; }
            put(E_TXN, md.id || uuid(), txnData(t));
            S.modal = null; commit(); toast('Tersimpan');
        },
        expense(form) {
            const amount = Math.abs(parseMoney(form.elements.amount.value)), date = form.elements.date.value;
            if (!amount || !validDate(date)) { toast('Isi nominal dan tanggal'); return; }
            const pos = form.elements.pos.value;
            S.lastExpensePos = pos;
            put(E_TXN, uuid(), txnData({ pos, kind: 'pakai', amount, date, note: form.elements.note.value.trim() }));
            S.allocMonth = ymParse(date); commit(); toast(pos ? 'Pengeluaran dicatat, saldo pos berkurang' : 'Pengeluaran dicatat di Lain-lain');
        },
        income(form) {
            const amount = parseMoney(form.elements.amount.value), date = form.elements.date.value;
            if (!amount || !validDate(date)) return;
            put(E_TXN, uuid(), txnData({ pos: '', kind: 'masuk', amount, date, note: form.elements.note.value.trim() }));
            S.allocMonth = ymParse(date); commit(); toast('Pemasukan dicatat');
        },
        alloc(form) {
            const date = form.elements.date.value, batch = uuid();
            const entries = Object.entries(S.allocDraft).filter(([, v]) => Number(v) > 0);
            if (!entries.length) { toast('Isi nominal alokasi dulu'); return; }
            if (!validDate(date)) { toast('Tanggal belum diisi'); return; }
            const label = `Alokasi ${ymShort(ymParse(date))}`;
            entries.forEach(([pos, v], k) => put(E_TXN, uuid(), txnData({ pos, kind: 'setor', amount: Number(v), date, note: label, batch, created: Date.now() + k })));
            S.allocDraft = {}; S.allocMonth = ymParse(date); commit(); toast(`${entries.length} pos dialokasikan`);
        },
        seed(form) {
            const picks = [...form.querySelectorAll('input[name="pick"]:checked')].map(x => S.modal.items[+x.value]);
            const base = Date.now();
            picks.forEach((it, k) => put(E_POS, uuid(), { ...posData({ ...posDraft(null), ...it, start: ymParse(it.start), end: ymParse(it.end), due: ymParse(it.due), order: base + k }) }));
            S.modal = null; commit(); toast(`${picks.length} pos dibuat`);
        },
    };

    // ---------- event (hanya di dalam #pos-root) ----------

    const on = (type, fn) => document.addEventListener(type, ev => { if ($app && $app.contains(ev.target)) fn(ev); });

    on('click', ev => {
        const el = ev.target.closest('[data-pa]');
        if (!el) return;
        // Latar modal hanya menutup bila latarnya sendiri yang diklik (bukan tombol/isian di dalam modal).
        if (el.dataset.pa === 'modal-bg' && ev.target !== el) return;
        const fn = ACT[el.dataset.pa];
        if (!fn) return;
        if (el.dataset.pa !== 'toggle-archived') ev.preventDefault();
        fn(el, ev);
    });

    on('keydown', ev => {
        if (ev.key === 'Enter' && ev.target.matches('.poscard')) ACT.open(ev.target);
        if (ev.key === 'Escape' && S.modal) { S.modal = null; render(); }
    });

    on('submit', ev => {
        const form = ev.target.closest('form[data-pform]');
        if (!form) return;
        ev.preventDefault();
        SUBMIT[form.dataset.pform]?.(form);
    });

    on('change', ev => {
        const el = ev.target;
        if (el.dataset.pfilter) { S.hist[el.dataset.pfilter] = el.value; render(); return; }
        if (el.dataset.pchange === 'exp-pos') {
            const t = snap().txns.find(x => x.id === el.dataset.id);
            if (t) { put(E_TXN, t.id, txnData({ ...t, pos: el.value })); el.blur(); commit(); toast(el.value ? 'Dipindah ke pos' : 'Dipindah ke Lain-lain'); }
            return;
        }
        if (el.dataset.pchange === 'pos-type') { S.modal.draft = readPosForm(el.form, S.modal.draft); S.modal.error = null; render(); return; }
        if (el.dataset.pchange === 'txn-kind') {
            const md = S.modal;
            md.draft = { ...md.draft, kind: el.value, date: el.form.elements.date.value, note: el.form.elements.note.value };
            render();
        }
    });

    on('input', ev => {
        const el = ev.target;
        if (el.dataset.alloc) { S.allocDraft[el.dataset.alloc] = Math.max(0, parseMoney(el.value)); allocTotals(); }
    });

    // Rapikan angka dengan pemisah ribuan saat keluar dari kolom.
    on('focusout', ev => {
        const el = ev.target;
        if (el.classList?.contains('money')) { const v = parseMoney(el.value); el.value = v ? (v < 0 ? '-' : '') + nf.format(Math.abs(v)) : ''; }
    });

    window.addEventListener('focus', () => { if ($app?.isConnected) sync(); });
    setInterval(() => { if ($app?.isConnected) sync(); }, 60000);

    let synced = false;
    window.RoadmapPos = {
        /** Dipanggil app.js setiap kali layar Pos dirender. */
        mount(el) {
            $app = el;
            const u = mainSession().user; // akun lain di web utama: mulai dari kosong
            if (u && db.owner && u.id !== db.owner) { db = blank(); saveDb(); }
            const r = location.hash;
            if (r !== lastRoute) { if (lastRoute) S.modal = null; lastRoute = r; }
            render();
            if (!synced) { synced = true; sync(); }
        },
    };
})();
