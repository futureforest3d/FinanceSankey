/* FinanceSankey — UI controller: input panel, year tabs, views, CSV. */
window.FS = window.FS || {};

(function () {
  const St = FS.state;
  const money = (v) => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v || 0)).toLocaleString('en-CA');
  const pct = (v, d = 1) => (v * 100).toFixed(d) + '%';
  const num = (x) => { const n = parseFloat(x); return isFinite(n) ? n : 0; };
  const $ = (sel, root) => (root || document).querySelector(sel);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    kids.flat().forEach((c) => { if (c != null && c !== false) e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return e;
  };

  const App = { state: null, results: [], editYear: 0, view: 0 };
  FS.app = { personName: (p) => (App.state && App.state.global.names[p]) || 'Person ' + p, App };

  // ---------------- lifecycle ----------------
  function init() {
    App.state = St.load() || St.createDefault();
    St.ensureYears(App.state);
    $('#btnSave').addEventListener('click', () => { const name = FS.csv.download(App.state, App.results); toast('Saved ' + name); });
    $('#fileLoad').addEventListener('change', onLoadFile);
    $('#btnReset').addEventListener('click', () => {
      if (!confirm('Reset every field to the 2026 defaults? Save a CSV first if you want to keep your current numbers.')) return;
      App.state = St.createDefault(); App.editYear = 0; App.view = 0; St.clearSaved(); renderAll();
    });
    window.addEventListener('resize', debounce(renderView, 150));
    try { renderAll(); }
    catch (e) {
      // saved data this version can't read: start again from the 2026 defaults
      console.error('FinanceSankey: saved settings could not be used, restoring defaults.', e);
      St.clearSaved(); App.state = St.createDefault(); renderAll();
      toast('Saved settings could not be read — restored the 2026 defaults.');
    }
  }

  function recompute() {
    App.results = FS.engine.simulate(App.state);
    St.save(App.state);
  }
  function renderAll() { recompute(); renderPanel(); renderTabs(); renderView(); }
  function changed() { recompute(); refreshOutputs(); renderTabs(); renderView(); }
  function structural() { recompute(); renderPanel(); renderTabs(); renderView(); }

  function onLoadFile(ev) {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        App.state = FS.csv.fromCSV(String(reader.result));
        App.editYear = 0; App.view = 0;
        renderAll();
        toast('Loaded ' + file.name);
      } catch (e) { alert('Could not load this file: ' + e.message); }
      ev.target.value = '';
    };
    reader.readAsText(file);
  }

  function toast(msg) {
    let t = $('#toast');
    if (!t) { t = h('div', { id: 'toast', style: 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#191919;color:#fff;padding:8px 14px;border-radius:6px;font-size:13px;z-index:20' }); document.body.appendChild(t); }
    t.textContent = msg; t.style.display = 'block';
    clearTimeout(t._h); t._h = setTimeout(() => { t.style.display = 'none'; }, 2500);
  }
  function debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }

  // ---------------- field helpers ----------------
  const K = () => App.editYear;
  const val = (key) => St.valueOf(App.state, key, K());
  const isOver = (key) => St.isOverridden(App.state, key, K());
  const inheritable = (key) => K() > 0 && !(St.KEYS[key] || {}).noInherit;

  function markRow(row, key) {
    const over = isOver(key);
    row.classList.toggle('overridden', over);
    const input = row.querySelector('input,select');
    if (input && input.type !== 'checkbox') input.classList.toggle('inherited', inheritable(key) && !over);
    let r = row.querySelector('.reset');
    if (over && inheritable(key) && !r) {
      r = h('button', { class: 'reset', title: 'Undo: use the value carried over from the year before', onclick: () => { St.resetValue(App.state, K(), key); structural(); } }, '↺');
      row.appendChild(r);
    } else if (!over && r) r.remove();
    if (!row.querySelector('.reset')) row.appendChild(h('span'));
  }

  function numField(key, label, opts = {}) {
    const v = val(key);
    const input = h('input', { type: 'number', step: opts.step || 'any', min: opts.min, value: v === '' || v == null ? '' : v, placeholder: opts.placeholder || '', 'aria-label': label });
    const row = h('div', { class: 'row', title: opts.title || '' }, h('label', null, label), input);
    input.addEventListener('input', () => {
      const raw = input.value;
      St.setValue(App.state, K(), key, raw === '' ? (opts.allowBlank ? '' : 0) : num(raw));
      markRow(row, key);
      if (opts.onchange) opts.onchange();
      changed();
    });
    markRow(row, key);
    return row;
  }

  function selectField(key, label, options, opts = {}) {
    const v = val(key);
    const sel = h('select', { 'aria-label': label }, options.map(([value, text]) => h('option', { value, selected: String(value) === String(v) }, text)));
    const row = h('div', { class: 'row' }, h('label', null, label), sel);
    sel.addEventListener('change', () => {
      const raw = sel.value;
      St.setValue(App.state, K(), key, isFinite(Number(raw)) && raw !== '' ? Number(raw) : raw);
      if (opts.onchange) opts.onchange(raw);
      if (opts.structural) structural(); else { markRow(row, key); changed(); }
    });
    markRow(row, key);
    return row;
  }

  function checkField(key, label, opts = {}) {
    const v = !!val(key);
    const cb = h('input', { type: 'checkbox', checked: v, disabled: opts.disabled, 'aria-label': label });
    const row = h('div', { class: 'row check', title: opts.title || '' }, h('label', null, label), cb);
    cb.addEventListener('change', () => {
      St.setValue(App.state, K(), key, cb.checked);
      if (opts.structural) structural(); else { markRow(row, key); changed(); }
    });
    markRow(row, key);
    return row;
  }

  function globalNum(get, set, label, opts = {}) {
    const input = h('input', { type: 'number', step: 'any', value: get(), 'aria-label': label, disabled: opts.disabled });
    input.addEventListener('input', () => { set(num(input.value)); changed(); });
    return h('div', { class: 'row', title: opts.title || '' }, h('label', null, label), input, h('span'));
  }

  // list editor: columns [{f, type:'text'|'number'|'person'|'kind', w, ph, year1Only}]
  function listEditor(key, columns, opts = {}) {
    const wrap = h('div');
    const persons = App.state.global.twoPeople;
    const cols = columns.filter((c) => (c.type !== 'person' || persons) && (!c.year1Only || K() === 0));
    const tmpl = cols.map((c) => c.w).join(' ') + ' 18px';
    const over = isOver(key);
    const head = h('div', { class: 'listhead' + (over ? ' overridden' : ''), style: `grid-template-columns:${tmpl}` }, cols.map((c) => h('span', null, c.head || '')), h('span'));
    wrap.appendChild(head);
    const cur = St.clone(val(key));
    const commit = () => {
      St.setValue(App.state, K(), key, St.clone(cur));
      head.classList.toggle('overridden', isOver(key));
      wrap.querySelectorAll('input.inherited').forEach((i) => i.classList.remove('inherited'));
      ensureReset();
      changed();
    };
    const ensureReset = () => {
      if (!inheritable(key) || !isOver(key) || wrap.querySelector('.listreset')) return;
      wrap.appendChild(h('button', { class: 'btn small listreset', onclick: () => { St.resetValue(App.state, K(), key); structural(); } }, '↺ Use last year\'s list'));
    };
    const visible = cur.filter((it) => persons || (+it.person || 1) === 1);
    visible.forEach((it) => {
      const row = h('div', { class: 'listrow', style: `grid-template-columns:${tmpl}` });
      cols.forEach((c) => {
        let el;
        if (c.type === 'person') {
          el = h('select', { 'aria-label': 'Person' }, [1, 2].map((p) => h('option', { value: p, selected: (+it.person || 1) === p }, FS.app.personName(p).slice(0, 10))));
          el.addEventListener('change', () => { it.person = +el.value; commit(); });
        } else if (c.type === 'kind') {
          el = h('select', { 'aria-label': 'Account type' }, ['FHSA', 'TFSA', 'RRSP', 'Non-reg'].map((k) => h('option', { value: k, selected: it.kind === k }, k)));
          el.addEventListener('change', () => { it.kind = el.value; if (!it.label || ['FHSA', 'TFSA', 'RRSP', 'Non-reg'].includes(it.label)) it.label = el.value; commit(); structural(); });
        } else {
          el = h('input', { type: c.type === 'number' ? 'number' : 'text', step: 'any', value: it[c.f] == null ? '' : it[c.f], placeholder: c.ph || '', 'aria-label': c.head || c.f,
            class: inheritable(key) && !over ? 'inherited' : '', readonly: c.f === 'label' && it.fixed ? true : null });
          el.addEventListener('input', () => { it[c.f] = c.type === 'number' ? num(el.value) : el.value; commit(); });
        }
        row.appendChild(el);
      });
      if (it.fixed) row.appendChild(h('span'));
      else row.appendChild(h('button', { class: 'x', title: 'Remove', onclick: () => { cur.splice(cur.indexOf(it), 1); St.setValue(App.state, K(), key, St.clone(cur)); structural(); } }, '×'));
      wrap.appendChild(row);
    });
    wrap.appendChild(h('button', { class: 'plus', title: 'Add a line', onclick: () => {
      const it = Object.assign({ id: St.uid(key.slice(0, 3)) }, St.clone(opts.newItem || { label: '', amount: 0 }));
      if (persons && opts.personDefault) it.person = 1;
      cur.push(it); St.setValue(App.state, K(), key, St.clone(cur)); structural();
    } }, '+ add'));
    ensureReset();
    return wrap;
  }

  // ---------------- panel ----------------
  function renderPanel() {
    const S = App.state, k = K(), Y = S.global.startYear + k;
    const pIdx = St.purchaseYearIndex(S);
    $('#panelTitle').innerHTML = `Settings for ${Y} <span class="sub">Year ${k + 1} of ${S.global.numYears}${k > 0 ? ' · starts from ' + (Y - 1) + '\'s settings' : ''}</span>`;
    const body = $('#panelBody'); body.innerHTML = '';

    // Income
    body.appendChild(h('div', { class: 'card' },
      h('h3', null, 'Annual income (gross salary)'),
      listEditor('income', [
        { f: 'label', type: 'text', w: '1fr', head: 'Source' },
        { f: 'person', type: 'person', w: '70px', head: 'Who' },
        { f: 'amount', type: 'number', w: '95px', head: '$ / year' }
      ], { newItem: { label: 'Other salary', amount: 0, person: 1 }, personDefault: true }),
      k === 0 ? null : h('div', { class: 'mini' }, 'Carried-over amounts grow by the salary growth % below.'),
      numField('salaryGrowth', 'Salary growth % / yr (next years)', { step: 0.1 })
    ));

    // Monthly costs
    const owned = pIdx >= 0 && pIdx < k;
    body.appendChild(h('div', { class: 'card' },
      h('h3', null, 'Monthly costs'),
      listEditor('expenses', [
        { f: 'label', type: 'text', w: '1fr', head: 'Item' },
        { f: 'amount', type: 'number', w: '95px', head: '$ / month' }
      ], { newItem: { label: 'New cost', amount: 0 } }),
      h('div', { class: 'mini' }, owned ? 'You own a home from ' + (S.global.startYear + pIdx) + ', so rent is ignored and the new mortgage is calculated in Housing.'
        : 'A rent or mortgage of 0 is left out. "Mortgage (existing)" is for a mortgage you already have — a new purchase is calculated in Housing.'),
      numField('inflation', 'Inflation % / yr (next years)', { step: 0.1 })
    ));

    // Investments
    const inv = h('div', { class: 'card', id: 'invCard' },
      h('h3', null, 'Investments (yearly deposits)'),
      listEditor('accounts', [
        { f: 'kind', type: 'kind', w: '70px', head: 'Account' },
        { f: 'person', type: 'person', w: '64px', head: 'Who' },
        { f: 'amount', type: 'number', w: '1fr', head: '$ / year' },
        { f: 'rate', type: 'number', w: '52px', head: 'Return %' },
        { f: 'balance', type: 'number', w: '1fr', head: 'Balance now', year1Only: true }
      ], { newItem: { kind: 'TFSA', label: 'TFSA', amount: 0, rate: 5, balance: 0, person: 1 }, personDefault: true }),
      h('div', { id: 'roomOut' })
    );
    body.appendChild(inv);

    // Housing zone
    const purchaseHere = pIdx === k;
    const purchaseElsewhere = pIdx >= 0 && pIdx !== k;
    const housing = h('div', { class: 'card wide' },
      h('h3', null, 'Housing', purchaseElsewhere ? h('span', { class: 'pill info' }, 'Purchase in ' + (S.global.startYear + pIdx)) : null),
      h('div', { class: 'grid2' },
        h('div', null,
          checkField('h.purchaseThisYear', 'Purchase this year', { structural: true, disabled: purchaseElsewhere, title: purchaseElsewhere ? 'The home is bought in ' + (S.global.startYear + pIdx) + '. Untick it there first.' : '' }),
          selectField('h.purchaseMonth', 'Purchase month', ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => [i + 1, m])),
          numField('h.price', 'Purchase price $'),
          numField('h.downPayment', 'Down payment target $', { title: 'Drawn in this order: FHSA → RRSP (Home Buyers\' Plan) → TFSA → cash savings' }),
          checkField('h.useFHSA', 'Use FHSA for down payment'),
          checkField('h.useHBP', 'Use RRSP (Home Buyers\' Plan, max $60k each)'),
          checkField('h.useTFSA', 'Use TFSA for down payment'),
          selectField('h.rateBasis', 'Mortgage rate basis', [
            ['posted', `RBC posted 5-yr fixed (${FS.DATA.rbc.posted5yrFixed}%)`],
            ['special', `RBC special 5-yr fixed (${FS.DATA.rbc.special5yrFixed}%)`],
            ['variable', `RBC 5-yr variable (${FS.DATA.rbc.special5yrVariable}%)`],
            ['custom', 'Custom rate']
          ], { structural: true, onchange: (b) => {
            const m = { posted: FS.DATA.rbc.posted5yrFixed, special: FS.DATA.rbc.special5yrFixed, variable: FS.DATA.rbc.special5yrVariable };
            if (m[b] != null) St.setValue(App.state, K(), 'h.rate', m[b]);
          } }),
          numField('h.rate', 'Mortgage rate %', { step: 0.01, onchange: () => { if (val('h.rateBasis') !== 'custom') St.setValue(App.state, K(), 'h.rateBasis', 'custom'); } }),
          selectField('h.amortization', 'Amortization', [[25, '25 years'], [30, '30 years (first-time buyer)']]),
          numField('h.notary', 'Notary & legal $'),
          numField('h.inspection', 'Inspection $'),
          numField('h.otherClosing', 'Other closing / moving $'),
          numField('h.welcomeTaxOverride', 'Welcome tax $ (blank = auto)', { allowBlank: true, placeholder: 'auto' })
        ),
        h('div', null,
          numField('h.assessedValue', 'Municipal assessed value at purchase $'),
          k > pIdx && pIdx >= 0 ? numField('h.assessedOverride', `Assessed value ${Y} $ (blank = auto)`, { allowBlank: true, placeholder: 'auto' }) : null,
          k > pIdx && pIdx >= 0 ? numField('h.marketOverride', `Market value ${Y} $ (blank = auto)`, { allowBlank: true, placeholder: 'auto' }) : null,
          numField('h.assessedGrowth', 'Assessed value growth % / yr', { step: 0.1 }),
          numField('h.marketGrowth', 'Market value growth % / yr', { step: 0.1 }),
          numField('h.municipalRate', 'Municipal tax % of assessment', { step: 0.01 }),
          numField('h.schoolRate', 'School tax % of assessment', { step: 0.001 }),
          numField('h.insurance', 'Home insurance $ / yr'),
          numField('h.condoFees', 'Condo fees $ / month (0 = house)'),
          numField('h.maintenancePct', 'Maintenance reserve % of value / yr', { step: 0.1 }),
          selectField('h.refiBasis', 'Refinance on', [['market', 'Estimated market value'], ['assessed', 'Municipal assessed value']]),
          numField('h.repairBudget', 'Repair / renovation budget $'),
          numField('h.otherDebt', 'Other debt payments $ / month (car, loans)')
        )
      ),
      h('div', { id: 'housingOut', class: 'out' })
    );
    body.appendChild(housing);

    // Starting point (global, Year 1)
    const G = S.global;
    const sp = h('div', { class: 'card' }, h('h3', null, 'Starting point (Jan ' + G.startYear + ')'));
    sp.appendChild(globalNum(() => G.cashStart, (v) => { G.cashStart = v; }, 'Cash savings $', { disabled: k > 0 }));
    sp.appendChild(globalNum(() => G.cashRate, (v) => { G.cashRate = v; }, 'Cash savings interest %', { disabled: k > 0 }));
    (G.twoPeople ? [1, 2] : [1]).forEach((p) => {
      const r = G.room[p];
      sp.appendChild(h('h4', null, 'Unused room — ' + FS.app.personName(p)));
      sp.appendChild(globalNum(() => r.tfsa, (v) => { r.tfsa = v; }, 'TFSA room $', { disabled: k > 0, title: 'Full room since 2009 for an adult resident = $109,000 in 2026' }));
      sp.appendChild(globalNum(() => r.rrsp, (v) => { r.rrsp = v; }, 'RRSP room $ (see Notice of Assessment)', { disabled: k > 0 }));
      sp.appendChild(globalNum(() => r.fhsaCarry, (v) => { r.fhsaCarry = v; }, 'FHSA carry-forward $ (max 8,000)', { disabled: k > 0 }));
      sp.appendChild(globalNum(() => r.fhsaToDate, (v) => { r.fhsaToDate = v; }, 'FHSA contributed to date $', { disabled: k > 0 }));
    });
    if (k > 0) sp.appendChild(h('div', { class: 'mini' }, 'Starting values are edited in ' + G.startYear + '.'));
    body.appendChild(sp);

    renderFoot();
    refreshOutputs();
  }

  function renderFoot() {
    const G = App.state.global;
    const foot = $('#panelFoot'); foot.innerHTML = '';
    const yrs = h('input', { type: 'number', min: 1, max: 30, value: G.numYears, 'aria-label': 'Number of years' });
    const setYears = (n) => {
      n = Math.max(1, Math.min(30, n | 0));
      G.numYears = n; St.ensureYears(App.state);
      if (App.editYear >= n) App.editYear = n - 1;
      if (typeof App.view === 'number' && App.view >= n) App.view = n - 1;
      structural();
    };
    yrs.addEventListener('change', () => setYears(num(yrs.value)));
    foot.appendChild(h('label', null, h('b', null, 'Years'),
      h('span', { class: 'stepper' }, h('button', { onclick: () => setYears(G.numYears - 1), 'aria-label': 'Fewer years' }, '−'), yrs, h('button', { onclick: () => setYears(G.numYears + 1), 'aria-label': 'More years' }, '+'))));
    const two = h('input', { type: 'checkbox', checked: G.twoPeople });
    two.addEventListener('change', () => { St.setTwoPeople(App.state, two.checked); structural(); });
    foot.appendChild(h('label', { title: 'Adds a second person with their own salary, accounts, room and taxes' }, two, 'Two people'));
    if (G.twoPeople) {
      [1, 2].forEach((p) => {
        const inp = h('input', { type: 'text', value: G.names[p], style: 'width:100px;padding:3px 6px;border:1px solid var(--line);border-radius:4px', 'aria-label': 'Name of person ' + p });
        inp.addEventListener('change', () => { G.names[p] = inp.value || 'Person ' + p; structural(); });
        foot.appendChild(inp);
      });
    }
    const cr = h('input', { type: 'checkbox', checked: G.claimRefunds });
    cr.addEventListener('change', () => { G.claimRefunds = cr.checked; changed(); });
    foot.appendChild(h('label', { title: 'Tax refunds from RRSP/FHSA deductions and home-buyer credits arrive the following spring as money in' }, cr, 'Claim tax refunds (arrive next year)'));
  }

  function refreshOutputs() {
    const r = App.results[K()];
    if (!r) return;
    // room
    const ro = $('#roomOut');
    if (ro) {
      ro.innerHTML = '';
      r.persons.forEach((p) => {
        const rl = r.roomLeft[p], rn = rl.roomNow;
        const tag = r.persons.length > 1 ? FS.app.personName(p) + ': ' : '';
        ro.appendChild(h('div', { class: 'mini', html:
          `${tag}room left after deposits — TFSA <b>${money(rl.tfsa)}</b> of ${money(rn.tfsa)} · RRSP <b>${money(rl.rrsp)}</b> of ${money(rn.rrsp)} · FHSA <b>${rl.fhsaClosed ? 'closed' : money(rl.fhsa)}</b>${rl.fhsaClosed ? '' : ' of ' + money(rn.fhsa)}` }));
      });
    }
    // housing
    const ho = $('#housingOut');
    if (!ho) return;
    const H = r.settings.housing;
    const rows = [];
    const tr = (a, b) => rows.push(`<tr><td>${a}</td><td>${b}</td></tr>`);
    if (r.purchasing && r.mortgage) {
      const m = r.mortgage, c = r.closing, q = m.qualifying;
      tr('Down payment drawn (FHSA / HBP / TFSA / cash)', `${money(r.downPayment)} = ${money(r.withdrawals.FHSA)} / ${money(r.withdrawals.HBP)} / ${money(r.withdrawals.TFSA)} / ${money(r.withdrawals.cash)}`);
      tr('Down payment % · legal minimum', `${pct(m.dpRatio)} · ${money(m.minDp)}`);
      tr('Mortgage loan' + (m.premium ? ' (incl. CMHC premium ' + pct(m.premRate, 2) + ')' : ''), money(m.loan));
      tr('Monthly payment', money(r.monthlyPayment));
      tr('Welcome tax (Montréal)', money(c.welcome));
      if (c.cmhcQst) tr('QST on CMHC premium (cash at closing)', money(c.cmhcQst));
      tr('Closing costs total', money(c.total));
      tr('Québec access-to-homeownership credit (refundable, comes back next year)', money(r.taxes.qcAccessCredit));
      tr('Stress test (qualifying ' + q.qRate.toFixed(2) + '%)', `<span class="pill ${q.pass ? 'ok' : 'bad'}">${q.pass ? 'Pass' : 'Fail'}</span> GDS ${pct(q.gds, 0)} / TDS ${pct(q.tds, 0)} (max 39% / 44%)`);
    } else if (r.home) {
      const hs = r.home;
      const firstReady = App.results.find((x) => x.home && x.home.repairReady);
      tr('Market value · assessed value', `${money(hs.market)} · ${money(hs.assessed)}`);
      tr('Mortgage balance (end of year)', money(hs.balance));
      tr('Equity', `${money(hs.equity)} (${pct(hs.equityPct, 0)})`);
      tr('Refinance available (80% of value − balance)', money(hs.refi));
      tr('HELOC room (max 65% of value)', money(hs.heloc));
      tr('Repair budget ' + money(hs.repairBudget), firstReady ? `<span class="pill ok">Available from ${firstReady.year}</span>` : '<span class="pill bad">Not within the timeline</span>');
      if (hs.inTerm) tr('Breaking a fixed term early costs at least', money(hs.penalty3mo) + ' (3 months interest; IRD can be higher)');
    } else {
      // preview
      const price = num(H.price), dp = Math.min(num(H.downPayment), price);
      const f = Math.pow(1 + FS.DATA.indexation, K());
      const wt = H.welcomeTaxOverride !== '' && H.welcomeTaxOverride != null ? num(H.welcomeTaxOverride) : FS.engine.welcomeTax(price, f);
      const pr = FS.engine.cmhcRate(price ? dp / price : 1, num(H.amortization));
      const loan = (price - dp) * (1 + pr);
      rows.push('<tr><td colspan="2"><b>Preview if you bought this year</b> (tick "Purchase this year" to model it)</td></tr>');
      tr('Legal minimum down payment', money(FS.engine.minDownPayment(price)));
      tr('Welcome tax (Montréal)', money(wt));
      tr('Mortgage' + (pr ? ` incl. CMHC ${pct(pr, 2)}` : ''), money(loan));
      tr('Monthly payment at ' + num(H.rate).toFixed(2) + '%', money(FS.engine.payment(loan, num(H.rate), num(H.amortization) * 12)));
    }
    ho.innerHTML = `<table>${rows.join('')}</table>`;
  }

  // ---------------- tabs ----------------
  function renderTabs() {
    const S = App.state, nav = $('#tabs'); nav.innerHTML = '';
    const pIdx = St.purchaseYearIndex(S);
    for (let k = 0; k < S.global.numYears; k++) {
      const r = App.results[k];
      const warn = r && r.warnings.length;
      nav.appendChild(h('button', { class: 'tab', role: 'tab', 'aria-selected': App.view === k ? 'true' : 'false', onclick: () => { App.view = k; App.editYear = k; renderPanel(); renderTabs(); renderView(); } },
        String(S.global.startYear + k), pIdx === k ? h('span', { class: 'tag' }, '🏠') : null, warn ? h('span', { class: 'tag', title: 'Has warnings' }, '⚠') : null));
    }
    nav.appendChild(h('button', { class: 'tab', role: 'tab', 'aria-selected': App.view === 'timeline' ? 'true' : 'false', onclick: () => { App.view = 'timeline'; renderTabs(); renderView(); } }, 'Timeline summary'));
    nav.appendChild(h('button', { class: 'tab', role: 'tab', 'aria-selected': App.view === 'sources' ? 'true' : 'false', onclick: () => { App.view = 'sources'; renderTabs(); renderView(); } }, 'Sources (' + FS.DATA.year + ')'));
  }

  // ---------------- views ----------------
  function renderView() {
    const v = $('#view'); v.innerHTML = '';
    if (App.view === 'sources') return renderSources(v);
    if (App.view === 'timeline') return renderTimeline(v);
    renderYear(v, App.results[App.view] || App.results[0]);
  }

  function kpi(label, value, sub) { return h('div', { class: 'kpi' }, h('div', { class: 'l' }, label), h('div', { class: 'v' }, value), sub ? h('div', { class: 's' }, sub) : null); }

  function taxTotal(r) { const t = r.taxes; return t.fed + t.qc + t.qpp + t.ei + t.qpip; }
  function housingTotal(r) { return r.rent + r.existingMortgage + r.interestPaid + r.principalPaid + r.totals.ownTotal; }

  function renderYear(v, r) {
    if (!r) return;
    const tt = taxTotal(r);
    const saved = r.totals.contribTotal + r.hbpRepayTotal + Math.max(0, r.leftover) + r.principalPaid;
    v.appendChild(h('div', { class: 'kpis' },
      kpi('Gross income', money(r.grossIncome), r.refundIn ? '+ ' + money(r.refundIn) + ' refund from ' + (r.year - 1) : null),
      kpi('Taxes & payroll', money(tt), pct(r.grossIncome ? tt / r.grossIncome : 0) + ' of income, as withheld'),
      kpi('Housing + living', money(housingTotal(r) + r.totals.livingTotal), money((housingTotal(r) + r.totals.livingTotal) / 12) + ' / month'),
      kpi('Saved & invested', money(saved), 'deposits, HBP repayments, principal, leftover cash'),
      kpi('Unallocated cash', money(r.leftover), r.leftover < 0 ? 'deficit — drawn from savings' : 'goes to cash savings'),
      kpi('Tax refund earned', money(r.refundThis), App.state.global.claimRefunds ? 'arrives in ' + (r.year + 1) : 'not claimed (toggle in settings)')
    ));
    const al = h('div', { class: 'alerts' });
    r.warnings.forEach((w) => al.appendChild(h('div', { class: 'alert' }, w)));
    r.notes.forEach((w) => al.appendChild(h('div', { class: 'alert note' }, w)));
    v.appendChild(al);

    v.appendChild(h('h2', null, `Where the money goes — ${r.year}`));
    const sw = h('div', { class: 'sankeywrap' });
    v.appendChild(sw);
    FS.sankey.render(sw, FS.sankey.buildYearLinks(r), { title: 'Money flow ' + r.year, height: 480 });
    v.appendChild(h('p', { class: 'note' }, 'Hover a band or bar for the exact amount and share of money in. Taxes are shown as withheld from pay; the refund from RRSP/FHSA deductions and home-buyer credits comes back the next year.'));

    const tables = h('div', { class: 'tables' });
    tables.appendChild(accountsTable(r));
    tables.appendChild(taxTable(r));
    v.appendChild(tables);
    v.appendChild(homeTable());
  }

  function accountsTable(r) {
    const rows = r.accounts.map((a) => {
      const p = +a.person || 1;
      return h('tr', null, h('td', null, `${a.label || a.kind}${r.persons.length > 1 ? ' · ' + FS.app.personName(p) : ''}`),
        h('td', null, money(r.contrib[a.id])), h('td', null, money(r.growth[a.id])), h('td', null, money(r.withdrawById[a.id] || 0)), h('td', null, money(r.balances[a.id])));
    });
    rows.push(h('tr', null, h('td', null, 'Cash savings'), h('td', null, money(Math.max(0, r.leftover))), h('td', null, money(r.cashInterest)), h('td', null, money(r.withdrawals.cash + r.cashDraw)), h('td', null, money(r.cashEnd))));
    const roomRows = [];
    r.persons.forEach((p) => {
      const rl = r.roomLeft[p], rn = rl.roomNow;
      const nm = r.persons.length > 1 ? ' · ' + FS.app.personName(p) : '';
      roomRows.push(h('tr', null, h('td', null, 'TFSA room' + nm), h('td', null, money(rn.tfsa)), h('td', null, money(rl.tfsa))));
      roomRows.push(h('tr', null, h('td', null, 'RRSP room' + nm), h('td', null, money(rn.rrsp)), h('td', null, money(rl.rrsp))));
      roomRows.push(h('tr', null, h('td', null, 'FHSA room' + nm), h('td', null, money(rn.fhsa)), h('td', null, rl.fhsaClosed && !r.purchasing ? 'closed' : money(rl.fhsa))));
    });
    return h('div', null,
      h('h2', null, 'Accounts'),
      h('table', { class: 'data' }, h('thead', null, h('tr', null, h('th', null, 'Account'), h('th', null, 'Deposited'), h('th', null, 'Growth'), h('th', null, 'Withdrawn'), h('th', null, 'Balance Dec 31'))), h('tbody', null, rows)),
      h('h2', null, 'Room to invest'),
      h('table', { class: 'data' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Available ' + r.year), h('th', null, 'Left after deposits'))), h('tbody', null, roomRows)),
      r.hbpOutstanding > 0 ? h('p', { class: 'note' }, `Home Buyers' Plan still to repay: ${money(r.hbpOutstanding)} (1/15 per year).`) : null
    );
  }

  function taxTable(r) {
    const rows = [];
    r.persons.forEach((p) => {
      const t = r.taxes.perPerson[p];
      const nm = r.persons.length > 1 ? FS.app.personName(p) + ' — ' : '';
      const pr = t.withheld.payroll;
      rows.push(h('tr', { class: 'hl' }, h('td', null, nm + 'Salary'), h('td', null, money(t.salary)), h('td', null, '')));
      rows.push(h('tr', null, h('td', null, 'Federal tax (after Québec abatement)'), h('td', null, money(t.withheld.federalTax)), h('td', null, money(t.actual.federalTax))));
      rows.push(h('tr', null, h('td', null, 'Québec tax'), h('td', null, money(t.withheld.quebecTax)), h('td', null, money(t.actual.quebecTax))));
      rows.push(h('tr', null, h('td', null, 'QPP + EI + QPIP'), h('td', null, money(pr.qpp + pr.ei + pr.qpip)), h('td', null, money(pr.qpp + pr.ei + pr.qpip))));
      rows.push(h('tr', null, h('td', null, 'RRSP + FHSA deductions'), h('td', null, ''), h('td', null, money(t.rrDed + t.fhDed))));
      rows.push(h('tr', null, h('td', null, 'Marginal tax rate'), h('td', null, pct(t.marginal)), h('td', null, '')));
      rows.push(h('tr', null, h('td', null, 'Refund'), h('td', null, ''), h('td', null, money(t.refund))));
    });
    if (r.taxes.qcAccessCredit) rows.push(h('tr', null, h('td', null, 'Québec access-to-homeownership credit (refundable)'), h('td', null, ''), h('td', null, money(r.taxes.qcAccessCredit))));
    return h('div', null,
      h('h2', null, 'Income tax estimate'),
      h('table', { class: 'data' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Withheld from pay'), h('th', null, 'Actual after return'))), h('tbody', null, rows)),
      h('p', { class: 'note' }, 'Salary only, Québec resident, basic personal amounts and payroll credits. Each $1 put in an RRSP or FHSA saves roughly your marginal rate in tax.')
    );
  }

  function homeTable() {
    const R = App.results.filter((x) => x.home);
    if (!R.length) return h('div', null, h('h2', null, 'Home equity & refinancing'), h('p', { class: 'note' }, 'Tick "Purchase this year" in Housing (in any year) to see equity build up and when refinancing becomes possible.'));
    const repair = R[0].home.repairBudget;
    return h('div', null,
      h('h2', null, 'Home equity & refinancing (all years)'),
      h('table', { class: 'data' },
        h('thead', null, h('tr', null, ['Year', 'Market value', 'Assessed value', 'Mortgage balance', 'Equity', 'Equity %', 'Refinance available', 'HELOC room', 'Repair budget ' + money(repair)].map((x) => h('th', null, x)))),
        h('tbody', null, R.map((x) => h('tr', { class: x.k === App.view ? 'hl' : '' },
          h('td', null, String(x.year)), h('td', null, money(x.home.market)), h('td', null, money(x.home.assessed)), h('td', null, money(x.home.balance)),
          h('td', null, money(x.home.equity)), h('td', null, pct(x.home.equityPct, 0)), h('td', null, money(x.home.refi)), h('td', null, money(x.home.heloc)),
          h('td', null, x.home.repairReady ? '✓ available' : 'not yet'))))),
      h('p', { class: 'note' }, 'Refinancing lets you borrow up to 80% of the home\'s value minus what you still owe; lenders use an appraisal (closer to market value) rather than the municipal assessment. Breaking a fixed term early has a penalty; a HELOC or waiting for renewal often costs less.')
    );
  }

  function renderTimeline(v) {
    const R = App.results;
    const first = R[0], last = R[R.length - 1];
    const totIncome = R.reduce((t, r) => t + r.grossIncome, 0);
    const totTax = R.reduce((t, r) => t + taxTotal(r), 0);
    const totRefund = R.reduce((t, r) => t + r.refundIn, 0);
    const regBal = (r, kind) => r.accounts.filter((a) => a.kind === kind).reduce((t, a) => t + (r.balances[a.id] || 0), 0);
    v.appendChild(h('div', { class: 'kpis' },
      kpi(`Income ${first.year}–${last.year}`, money(totIncome)),
      kpi('Taxes & payroll', money(totTax), money(totRefund) + ' refunded within the timeline'),
      kpi('Registered savings at end', money(['FHSA', 'TFSA', 'RRSP'].reduce((t, k) => t + regBal(last, k), 0))),
      kpi('Cash savings at end', money(last.cashEnd)),
      kpi('Home equity at end', last.home ? money(last.home.equity) : '—', last.home ? 'refinance available ' + money(last.home.refi) : 'no purchase'),
      kpi('Refund still to come', money(App.state.global.claimRefunds ? last.refundThis : 0), 'arrives ' + (last.year + 1))
    ));
    v.appendChild(h('h2', null, `All years as one flow — ${first.year} to ${last.year}`));
    const sw = h('div', { class: 'sankeywrap' }); v.appendChild(sw);
    FS.sankey.render(sw, FS.sankey.mergeGraphs(R.map(FS.sankey.buildYearLinks)), { title: 'Money flow, whole timeline', height: 520 });

    if (R.length > 1) {
      v.appendChild(h('h2', null, 'Balances at the end of each year'));
      const cw = h('div'); v.appendChild(cw);
      const series = [
        { name: 'FHSA', color: '#257de0', values: R.map((r) => regBal(r, 'FHSA')) },
        { name: 'TFSA', color: '#00b894', values: R.map((r) => regBal(r, 'TFSA')) },
        { name: 'RRSP', color: '#f47230', values: R.map((r) => regBal(r, 'RRSP')) },
        { name: 'Cash savings', color: '#8a8a8a', values: R.map((r) => r.cashEnd) }
      ];
      if (R.some((r) => r.home)) {
        series.push({ name: 'Home equity', color: '#6a4ce2', values: R.map((r) => (r.home ? r.home.equity : 0)) });
        series.push({ name: 'Refinance available', color: '#ee7fac', dash: true, values: R.map((r) => (r.home ? r.home.refi : 0)) });
      }
      FS.chart.lineChart(cw, R.map((r) => String(r.year)), series);
    } else {
      v.appendChild(h('p', { class: 'note' }, 'Raise "Years" at the bottom of the settings box to see balances build over time.'));
    }

    v.appendChild(h('h2', null, 'Year by year'));
    const cols = [
      ['Gross income', (r) => r.grossIncome], ['Refund received', (r) => r.refundIn], ['Taxes & payroll', taxTotal], ['Housing', housingTotal],
      ['Living', (r) => r.totals.livingTotal], ['Closing costs', (r) => r.totals.closingTotal], ['Down payment', (r) => r.downPayment],
      ['Deposits', (r) => r.totals.contribTotal + r.hbpRepayTotal], ['Unallocated', (r) => r.leftover], ['Cash end', (r) => r.cashEnd],
      ['FHSA', (r) => regBal(r, 'FHSA')], ['TFSA', (r) => regBal(r, 'TFSA')], ['RRSP', (r) => regBal(r, 'RRSP')],
      ['Equity', (r) => (r.home ? r.home.equity : 0)], ['Refi available', (r) => (r.home ? r.home.refi : 0)]
    ];
    const tw = h('div', { style: 'overflow-x:auto' }, h('table', { class: 'data' },
      h('thead', null, h('tr', null, h('th', null, 'Year'), cols.map((c) => h('th', null, c[0])))),
      h('tbody', null, R.map((r) => h('tr', null, h('td', null, String(r.year) + (r.purchasing ? ' 🏠' : '')), cols.map((c) => h('td', null, money(c[1](r)))))))));
    v.appendChild(tw);
    v.appendChild(homeTable());
  }

  function renderSources(v) {
    v.appendChild(h('h2', null, `Where the ${FS.DATA.year} figures come from`));
    v.appendChild(h('p', { class: 'note' }, `Data version ${FS.DATA.dataVersion}. Figures were checked against official pages in December ${FS.DATA.year}; rates change often, so check the links before deciding. Everything marked "Assumption" is a typical value you should replace with your own.`));
    const rows = [];
    let g = null;
    FS.DATA.sources.forEach((s) => {
      if (s.group !== g) { g = s.group; rows.push(h('tr', { class: 'grp' }, h('td', { colspan: 3 }, g))); }
      rows.push(h('tr', null, h('td', null, s.item), h('td', null, s.value), h('td', null, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.src) : s.src)));
    });
    v.appendChild(h('table', { class: 'data sources' }, h('thead', null, h('tr', null, h('th', null, 'Figure'), h('th', null, 'Value'), h('th', null, 'Source'))), h('tbody', null, rows)));
    v.appendChild(h('h2', null, 'How the model works'));
    v.appendChild(h('ul', { class: 'note' },
      h('li', null, 'Each year starts from the previous year\'s settings. Carried-over salaries grow by the salary growth %; costs, condo fees and insurance by inflation. Change any field in a year to override it from that year on.'),
      h('li', null, 'Taxes are withheld from pay as if there were no RRSP/FHSA deductions. The difference, plus home-buyer credits, is the refund, which arrives the next year when "Claim tax refunds" is on.'),
      h('li', null, 'Down payment is drawn in this order: FHSA (tax-free) → RRSP through the Home Buyers\' Plan (repaid 1/15 a year) → TFSA (room comes back the next January) → cash savings. Any FHSA left after the purchase moves to the RRSP tax-free.'),
      h('li', null, 'Mortgage payments use Canadian semi-annual compounding. The rate in a later year applies as if renewed at that rate. Less than 20% down adds a CMHC premium to the loan and 9% QST in cash at closing.'),
      h('li', null, 'Account growth uses the return % on the opening balance plus half a year on new deposits. Growth inside non-registered accounts and cash interest is not taxed in this model.'),
      h('li', null, 'Refinance available = 80% of the home\'s value − mortgage balance. HELOC room is capped at 65% of value.')
    ));
  }

  document.addEventListener('DOMContentLoaded', init);
})();
