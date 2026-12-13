/* FinanceSankey — CSV save/load.
 * Format (one table, Excel-friendly):
 *   Type,Scope,Key,ItemId,Label,Person,Kind,Amount,Rate,Balance,Fixed
 *   setting  global|year1..N  key  ...                 value in Amount
 *   item     year1..N         list-name  id label person kind amount rate balance fixed
 *   result   year (YYYY)      metric                    value in Amount   (read-only, ignored on load)
 * Year 1 holds every setting; later years only hold what you changed in that year.
 */
window.FS = window.FS || {};

(function () {
  const COLS = ['Type', 'Scope', 'Key', 'ItemId', 'Label', 'Person', 'Kind', 'Amount', 'Rate', 'Balance', 'Fixed'];

  const esc = (v) => {
    if (v === undefined || v === null) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const row = (o) => COLS.map((c) => esc(o[c])).join(',');

  function toCSV(state, results) {
    const lines = [];
    const now = new Date();
    lines.push(row({ Type: 'meta', Scope: 'FinanceSankey', Key: 'saved', Label: now.toISOString(), Amount: state.version, Kind: state.dataVersion }));
    lines.push(COLS.join(','));
    const G = state.global;
    const gset = (Key, Amount) => lines.push(row({ Type: 'setting', Scope: 'global', Key, Amount }));
    gset('numYears', G.numYears); gset('startYear', G.startYear); gset('twoPeople', G.twoPeople);
    gset('claimRefunds', G.claimRefunds); gset('cashStart', G.cashStart); gset('cashRate', G.cashRate);
    gset('name1', G.names[1]); gset('name2', G.names[2]);
    [1, 2].forEach((p) => Object.entries(G.room[p] || {}).forEach(([k, v]) => gset(`room${p}.${k}`, v)));

    state.years.slice(0, G.numYears).forEach((y, k) => {
      const scope = 'year' + (k + 1);
      Object.entries(y.overrides).forEach(([key, val]) => {
        if (Array.isArray(val)) {
          if (!val.length) lines.push(row({ Type: 'item', Scope: scope, Key: key, ItemId: '__empty__' }));
          val.forEach((it) => lines.push(row({
            Type: 'item', Scope: scope, Key: key, ItemId: it.id, Label: it.label, Person: it.person, Kind: it.kind,
            Amount: it.amount, Rate: it.rate, Balance: it.balance, Fixed: it.fixed
          })));
        } else {
          lines.push(row({ Type: 'setting', Scope: scope, Key: key, Amount: val }));
        }
      });
    });

    // results (for reading in a spreadsheet)
    (results || []).forEach((r) => {
      const res = (Key, Amount, Label) => lines.push(row({ Type: 'result', Scope: r.year, Key, Label, Amount: Math.round(Amount) }));
      res('grossIncome', r.grossIncome, 'Gross income');
      res('taxesPayroll', r.taxes.fed + r.taxes.qc + r.taxes.qpp + r.taxes.ei + r.taxes.qpip, 'Taxes & payroll withheld');
      res('refundEarned', r.refundThis, 'Tax refund earned (paid next year)');
      res('refundReceived', r.refundIn, 'Tax refund received');
      res('housing', r.rent + r.existingMortgage + r.interestPaid + r.principalPaid + r.totals.ownTotal, 'Housing');
      res('living', r.totals.livingTotal, 'Living costs');
      res('closingCosts', r.totals.closingTotal, 'Home purchase closing costs');
      res('downPayment', r.downPayment, 'Down payment');
      res('contributions', r.totals.contribTotal, 'Account contributions');
      res('leftover', r.leftover, 'Unallocated cash (negative = deficit)');
      res('cashEnd', r.cashEnd, 'Cash savings, end of year');
      r.accounts.forEach((a) => res('balance.' + a.id, r.balances[a.id] || 0, `${a.label} P${a.person || 1} balance, end of year`));
      r.persons.forEach((p) => {
        const rl = r.roomLeft[p];
        res(`roomLeft${p}.tfsa`, rl.tfsa, `TFSA room left P${p}`);
        res(`roomLeft${p}.rrsp`, rl.rrsp, `RRSP room left P${p}`);
        res(`roomLeft${p}.fhsa`, rl.fhsa, `FHSA room left P${p}`);
      });
      if (r.home) {
        res('homeValue', r.home.basisValue, 'Home value (refinance basis)');
        res('mortgageBalance', r.home.balance, 'Mortgage balance');
        res('equity', r.home.equity, 'Home equity');
        res('refiAvailable', r.home.refi, 'Refinance available (80% LTV)');
      }
    });
    return lines.join('\r\n');
  }

  function parseCSV(text) {
    const rows = []; let cur = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') { cur.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        cur.push(field); rows.push(cur); cur = []; field = '';
      } else field += c;
    }
    if (field !== '' || cur.length) { cur.push(field); rows.push(cur); }
    return rows;
  }

  function typed(v) {
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (v === '') return '';
    const n = Number(v);
    return isFinite(n) && /^-?[\d.]+(e[+-]?\d+)?$/i.test(v.trim()) ? n : v;
  }

  function fromCSV(text) {
    const rows = parseCSV(text.replace(/^﻿/, ''));
    const hi = rows.findIndex((r) => r[0] === 'Type' && r[1] === 'Scope');
    if (hi < 0 || !rows.some((r) => r[0] === 'meta' && r[1] === 'FinanceSankey')) throw new Error('This file is not a FinanceSankey CSV.');
    const idx = {}; rows[hi].forEach((c, i) => { idx[c] = i; });
    const get = (r, c) => (r[idx[c]] !== undefined ? r[idx[c]] : '');
    const state = FS.state.createDefault();
    state.years = [];
    const yearOf = (scope) => parseInt(scope.replace('year', ''), 10) - 1;
    const touchedLists = {};
    rows.slice(hi + 1).forEach((r) => {
      const type = get(r, 'Type'), scope = get(r, 'Scope'), key = get(r, 'Key');
      if (type === 'setting' && scope === 'global') {
        const v = typed(get(r, 'Amount'));
        const m = key.match(/^room([12])\.(\w+)$/);
        if (m) { state.global.room[m[1]] = state.global.room[m[1]] || {}; state.global.room[m[1]][m[2]] = v; }
        else if (key === 'name1') state.global.names[1] = String(v);
        else if (key === 'name2') state.global.names[2] = String(v);
        else state.global[key] = v;
      } else if ((type === 'setting' || type === 'item') && /^year\d+$/.test(scope)) {
        const k = yearOf(scope);
        while (state.years.length <= k) state.years.push({ overrides: {} });
        const ov = state.years[k].overrides;
        if (type === 'setting') ov[key] = typed(get(r, 'Amount'));
        else {
          const tk = k + ':' + key;
          if (!touchedLists[tk]) { ov[key] = []; touchedLists[tk] = true; }
          if (get(r, 'ItemId') === '__empty__') return;
          const it = { id: get(r, 'ItemId'), label: get(r, 'Label'), amount: typed(get(r, 'Amount')) || 0 };
          if (get(r, 'Person') !== '') it.person = typed(get(r, 'Person'));
          if (get(r, 'Kind') !== '') it.kind = get(r, 'Kind');
          if (get(r, 'Rate') !== '') it.rate = typed(get(r, 'Rate'));
          if (get(r, 'Balance') !== '') it.balance = typed(get(r, 'Balance'));
          if (get(r, 'Fixed') !== '') it.fixed = get(r, 'Fixed');
          ov[key].push(it);
        }
      }
    });
    if (!state.years.length) throw new Error('No settings found in this CSV.');
    // fill any year-1 keys missing from an older file with defaults
    const defaults = FS.state.createDefault().years[0].overrides;
    Object.keys(defaults).forEach((k) => { if (!(k in state.years[0].overrides)) state.years[0].overrides[k] = defaults[k]; });
    state.global.numYears = Math.max(1, parseInt(state.global.numYears, 10) || state.years.length);
    FS.state.ensureYears(state);
    return state;
  }

  function filename(d) {
    d = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    // slashes and colons are not allowed in file names, so day-month-year_hour-minute (24h)
    return `FinanceSankey_${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}_${p(d.getHours())}-${p(d.getMinutes())}.csv`;
  }

  function download(state, results) {
    const blob = new Blob(['﻿' + toCSV(state, results)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename();
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    return a.download;
  }

  FS.csv = { toCSV, fromCSV, parseCSV, filename, download };
})();
