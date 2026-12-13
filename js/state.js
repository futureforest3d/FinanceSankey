/* FinanceSankey — state model.
 * Year 1 holds a full set of settings. Every later year stores only the fields you changed there
 * ("overrides"); everything else is inherited from the closest earlier year that set it.
 * Inherited money amounts grow by the salary-growth / inflation % for each year they are carried.
 */
window.FS = window.FS || {};

(function () {
  const D = () => FS.DATA;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const STORAGE_KEY = 'FinanceSankey.v1';

  // Per-year keys. housing.* fields are addressed as 'h.<name>'.
  // inflate: which growth % applies when the value is carried into later years.
  // noInherit: the value applies only to the year it was set in.
  const KEYS = {
    income: { list: true, inflate: 'salaryGrowth' },
    expenses: { list: true, inflate: 'inflation' },
    accounts: { list: true },
    salaryGrowth: {}, inflation: {},
    'h.purchaseThisYear': { noInherit: true, def: false },
    'h.purchaseMonth': {}, 'h.price': {}, 'h.downPayment': {},
    'h.useFHSA': {}, 'h.useHBP': {}, 'h.useTFSA': {},
    'h.rateBasis': {}, 'h.rate': {}, 'h.amortization': {},
    'h.notary': {}, 'h.inspection': {}, 'h.otherClosing': {}, 'h.welcomeTaxOverride': {},
    'h.assessedValue': {}, 'h.assessedGrowth': {}, 'h.marketGrowth': {},
    'h.assessedOverride': { noInherit: true, def: '' }, 'h.marketOverride': { noInherit: true, def: '' },
    'h.municipalRate': {}, 'h.schoolRate': {}, 'h.insurance': { inflate: 'inflation' },
    'h.condoFees': { inflate: 'inflation' }, 'h.maintenancePct': {},
    'h.refiBasis': {}, 'h.repairBudget': {}, 'h.otherDebt': {}
  };

  function defaultYear1() {
    const d = D().defaults;
    const o = {
      income: clone(d.income), expenses: clone(d.expenses), accounts: clone(d.accounts),
      salaryGrowth: d.salaryGrowth, inflation: d.inflation
    };
    Object.keys(d.housing).forEach((k) => { o['h.' + k] = d.housing[k]; });
    o['h.assessedOverride'] = ''; o['h.marketOverride'] = '';
    return o;
  }

  function createDefault() {
    const d = D().defaults;
    return {
      app: 'FinanceSankey', version: 1, dataVersion: D().dataVersion,
      global: {
        numYears: 1, startYear: D().year, twoPeople: false, claimRefunds: true,
        names: { 1: 'Person 1', 2: 'Person 2' },
        room: { 1: clone(d.room), 2: clone(d.room) },
        cashStart: d.cashStart, cashRate: d.cashRate
      },
      years: [{ overrides: defaultYear1() }]
    };
  }

  function ensureYears(state) {
    while (state.years.length < state.global.numYears) state.years.push({ overrides: {} });
  }

  function originOf(state, key, k) {
    for (let j = k; j >= 0; j--) if (state.years[j] && key in state.years[j].overrides) return j;
    return -1;
  }

  function growthFactor(state, rateKey, from, to) {
    let f = 1;
    for (let y = from + 1; y <= to; y++) f *= 1 + (parseFloat(rawValue(state, rateKey, y)) || 0) / 100;
    return f;
  }

  function rawValue(state, key, k) {
    const j = originOf(state, key, k);
    return j < 0 ? undefined : state.years[j].overrides[key];
  }

  function valueOf(state, key, k) {
    const meta = KEYS[key] || {};
    if (meta.noInherit) {
      const ov = state.years[k] && state.years[k].overrides;
      return ov && key in ov ? ov[key] : meta.def;
    }
    const j = originOf(state, key, k);
    if (j < 0) {
      // key missing (older CSV) → fall back to default
      const d = defaultYear1();
      return clone(d[key]);
    }
    let v = clone(state.years[j].overrides[key]);
    if (meta.inflate && j < k) {
      const g = growthFactor(state, meta.inflate, j, k);
      if (meta.list) v.forEach((it) => { if (!it.fixed || it.fixed === 'rent') it.amount = Math.round((parseFloat(it.amount) || 0) * g); });
      else if (v !== '' && v != null) v = Math.round((parseFloat(v) || 0) * g);
    }
    return v;
  }

  function resolve(state, k) {
    const s = { housing: {} };
    Object.keys(KEYS).forEach((key) => {
      const v = valueOf(state, key, k);
      if (key.startsWith('h.')) s.housing[key.slice(2)] = v; else s[key] = v;
    });
    return s;
  }

  function isOverridden(state, key, k) {
    return k > 0 && state.years[k] && key in state.years[k].overrides;
  }

  function setValue(state, k, key, value) {
    ensureYears(state);
    state.years[k].overrides[key] = value;
    if (key === 'h.purchaseThisYear' && value) {
      state.years.forEach((y, j) => { if (j !== k) delete y.overrides['h.purchaseThisYear']; });
    }
    if (key === 'h.purchaseThisYear' && !value && k > 0) delete state.years[k].overrides[key];
  }

  function resetValue(state, k, key) {
    if (k > 0 && state.years[k]) delete state.years[k].overrides[key];
  }

  function purchaseYearIndex(state) {
    for (let j = 0; j < state.global.numYears; j++) if (state.years[j] && state.years[j].overrides['h.purchaseThisYear']) return j;
    return -1;
  }

  // Add/remove Person 2 default rows
  function setTwoPeople(state, on) {
    state.global.twoPeople = on;
    if (!on) return;
    const y1 = state.years[0].overrides;
    if (!y1.income.some((i) => +i.person === 2)) y1.income.push(clone(D().defaults.income2));
    if (!y1.accounts.some((a) => +a.person === 2)) D().defaults.accounts2.forEach((a) => y1.accounts.push(clone(a)));
    if (!state.global.room[2]) state.global.room[2] = clone(D().defaults.room);
  }

  function uid(prefix) { return (prefix || 'x') + Math.random().toString(36).slice(2, 8); }

  function save(state) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } }
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (s && s.app === 'FinanceSankey' && s.years && s.years.length && s.global && s.years[0].overrides) {
        // repair a partial save: any missing Year-1 field falls back to the 2026 default
        const d = defaultYear1(), y1 = s.years[0].overrides;
        Object.keys(d).forEach((k) => {
          const bad = !(k in y1) || ((KEYS[k] || {}).list && !Array.isArray(y1[k]));
          if (bad) y1[k] = d[k];
        });
        const dg = createDefault().global;
        Object.keys(dg).forEach((k) => { if (s.global[k] === undefined) s.global[k] = dg[k]; });
        ensureYears(s);
        return s;
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function clearSaved() { try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ } }

  FS.state = {
    KEYS, createDefault, ensureYears, resolve, valueOf, isOverridden, setValue, resetValue, originOf,
    purchaseYearIndex, setTwoPeople, uid, save, load, clearSaved, clone
  };
})();
