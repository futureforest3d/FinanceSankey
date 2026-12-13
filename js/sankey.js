/* FinanceSankey — builds flow graphs from simulation results and draws them as an SVG Sankey.
 * Self-contained layout (no libraries) so the app works offline and from file://.
 */
window.FS = window.FS || {};

(function () {
  const COLORS = {
    income: '#257de0', hub: '#2370cd', taxes: '#f47230', housing: '#6a4ce2', living: '#00b894',
    purchase: '#ee7fac', savings: '#008a17', returns: '#0aac23', withdraw: '#9887ef', cash: '#8a8a8a', warn: '#ec4647'
  };
  const money = (v) => '$' + Math.round(v).toLocaleString('en-CA');

  // ---------- graph construction ----------
  function personTag(r, p) { return r.persons.length > 1 ? ` (${FS.app.personName(p)})` : ''; }

  function buildYearLinks(r) {
    const L = []; // {s, t, v, sl, tl, sc, tc, scol, tcol}
    const nodes = {};
    const node = (id, label, color, col, order) => { if (!nodes[id]) nodes[id] = { id, label, color, col, order }; return id; };
    const link = (s, t, v) => { if (v > 0.5) L.push({ s, t, v }); };
    let o = 0;

    // Column 0: sources
    r.income.forEach((i) => {
      const p = +i.person || 1;
      const amt = parseFloat(i.amount) || 0;
      if (amt > 0) link(node('inc:' + i.id, (i.label || 'Income') + personTag(r, p), COLORS.income, 0, o++), 'hub', amt);
    });
    if (r.refundIn > 0) link(node('refund', 'Tax refund (last year)', COLORS.income, 0, o++), 'hub', r.refundIn);
    if (r.cashDraw > 0) link(node('cashdraw', 'From cash savings', COLORS.cash, 0, o++), 'hub', r.cashDraw);
    if (r.shortfall > 0) link(node('shortfall', 'Shortfall (borrowed)', COLORS.warn, 0, o++), 'hub', r.shortfall);
    const wdLabels = { FHSA: 'FHSA withdrawal', HBP: 'RRSP withdrawal (Home Buyers\' Plan)', TFSA: 'TFSA withdrawal', cash: 'Cash savings → down payment' };
    Object.keys(wdLabels).forEach((k) => {
      if (r.withdrawals[k] > 0) link(node('wd:' + k, wdLabels[k], COLORS.withdraw, 0, o++), 'purchase', r.withdrawals[k]);
    });
    const totalGrowth = Object.values(r.growth).reduce((a, b) => a + Math.max(0, b), 0) + Math.max(0, r.cashInterest);
    if (totalGrowth > 0.5) link(node('returns', 'Investment growth', COLORS.returns, 0, o++), 'savings', totalGrowth);

    // Column 1: hub
    node('hub', 'Money in', COLORS.hub, 1, 0);

    // Column 2: categories
    node('taxes', 'Taxes & payroll', COLORS.taxes, 2, 0);
    node('housing', 'Housing', COLORS.housing, 2, 1);
    node('living', 'Living costs', COLORS.living, 2, 2);
    node('purchase', 'Home purchase', COLORS.purchase, 2, 3);
    node('savings', 'Savings & investments', COLORS.savings, 2, 4);

    // taxes
    const T = r.taxes;
    const taxItems = [['tax:fed', 'Federal income tax', T.fed], ['tax:qc', 'Québec income tax', T.qc], ['tax:qpp', 'QPP (pension)', T.qpp], ['tax:ei', 'Employment Insurance', T.ei], ['tax:qpip', 'QPIP (parental insurance)', T.qpip]];
    let taxTotal = 0;
    taxItems.forEach(([id, label, v], i) => { if (v > 0.5) { link('taxes', node(id, label, COLORS.taxes, 3, 100 + i), v); taxTotal += v; } });
    link('hub', 'taxes', taxTotal);

    // housing
    const hItems = [
      ['h:rent', 'Rent', r.rent], ['h:existing', 'Mortgage (existing)', r.existingMortgage],
      ['h:interest', 'Mortgage interest', r.interestPaid], ['h:principal', 'Mortgage principal → equity', r.principalPaid],
      ['h:muni', 'Municipal tax', r.own.muni], ['h:school', 'School tax', r.own.school], ['h:ins', 'Home insurance', r.own.ins],
      ['h:condo', 'Condo fees', r.own.condo], ['h:maint', 'Maintenance reserve', r.own.maint]
    ];
    let hTotal = 0;
    hItems.forEach(([id, label, v], i) => { if (v > 0.5) { link('housing', node(id, label, id === 'h:principal' ? COLORS.savings : COLORS.housing, 3, 200 + i), v); hTotal += v; } });
    link('hub', 'housing', hTotal);

    // living
    let lTotal = 0;
    r.living.forEach((l, i) => { if (l.amount > 0.5) { link('living', node('l:' + l.id, l.label || 'Expense', COLORS.living, 3, 300 + i), l.amount); lTotal += l.amount; } });
    link('hub', 'living', lTotal);

    // purchase
    if (r.closing) {
      const c = r.closing;
      link('purchase', node('p:down', 'Down payment → equity', COLORS.savings, 3, 400), r.downPayment);
      [['p:welcome', 'Welcome tax', c.welcome], ['p:cmhc', 'QST on CMHC premium', c.cmhcQst], ['p:notary', 'Notary & legal', c.notary],
        ['p:inspection', 'Inspection', c.inspection], ['p:other', 'Other closing / moving', c.other]]
        .forEach(([id, label, v], i) => { if (v > 0.5) link('purchase', node(id, label, COLORS.purchase, 3, 401 + i), v); });
      link('hub', 'purchase', c.total);
    }

    // savings
    let sFromHub = 0;
    r.accounts.forEach((a, i) => {
      const c = r.contrib[a.id] || 0, g = Math.max(0, r.growth[a.id] || 0);
      const p = +a.person || 1;
      if (c + g > 0.5) link('savings', node('a:' + a.id, `${a.label || a.kind}${personTag(r, p)}`, COLORS.savings, 3, 500 + i), c + g);
      sFromHub += c;
    });
    if (r.hbpRepayTotal > 0.5) { link('savings', node('a:hbp', 'HBP repayment → RRSP', COLORS.savings, 3, 590), r.hbpRepayTotal); sFromHub += r.hbpRepayTotal; }
    const leftover = Math.max(0, r.leftover);
    const cashIn = leftover + Math.max(0, r.cashInterest);
    if (cashIn > 0.5) link('savings', node('a:cash', 'Cash savings (unallocated)', COLORS.cash, 3, 599), cashIn);
    sFromHub += leftover;
    link('hub', 'savings', sFromHub);

    return { nodes, links: L };
  }

  function mergeGraphs(graphs) {
    const nodes = {}, linkMap = {};
    graphs.forEach((g) => {
      Object.values(g.nodes).forEach((n) => { if (!nodes[n.id]) nodes[n.id] = Object.assign({}, n); });
      g.links.forEach((l) => { const key = l.s + '→' + l.t; linkMap[key] = (linkMap[key] || 0) + l.v; });
    });
    nodes.refund && (nodes.refund.label = 'Tax refunds');
    const links = Object.entries(linkMap).map(([k, v]) => { const [s, t] = k.split('→'); return { s, t, v }; });
    return { nodes, links };
  }

  // ---------- layout + render ----------
  function render(container, graph, opts) {
    opts = opts || {};
    container.innerHTML = '';
    const used = new Set();
    graph.links.forEach((l) => { used.add(l.s); used.add(l.t); });
    const nodes = Object.values(graph.nodes).filter((n) => used.has(n.id));
    if (!nodes.length) { container.innerHTML = '<p class="empty">Enter an income to see the flow.</p>'; return; }
    const byId = {}; nodes.forEach((n) => { byId[n.id] = n; n.in = 0; n.out = 0; n.inLinks = []; n.outLinks = []; });
    graph.links.forEach((l) => {
      const s = byId[l.s], t = byId[l.t];
      if (!s || !t) return;
      s.out += l.v; t.in += l.v; s.outLinks.push(l); t.inLinks.push(l); l.source = s; l.target = t;
    });
    nodes.forEach((n) => { n.value = Math.max(n.in, n.out); });

    const W = Math.max(640, container.clientWidth || 900);
    const cols = [0, 1, 2, 3];
    const labelW = Math.min(230, W * 0.24);
    const nodeW = 14;
    const padTop = 8;
    const colX = [8, W * 0.22, W * 0.44, W - labelW - nodeW - 8];
    const pad = 10, minSlot = 16;
    const H0 = opts.height || 520;
    const columns = cols.map((c) => nodes.filter((n) => n.col === c).sort((a, b) => a.order - b.order));
    let ky = Infinity;
    columns.forEach((colN) => {
      const tot = colN.reduce((t, n) => t + n.value, 0);
      if (tot > 0) ky = Math.min(ky, (H0 - pad * (colN.length - 1)) / tot);
    });
    if (!isFinite(ky)) ky = 1;
    // node heights and the space each column needs (small nodes keep a minimum slot for their label)
    const slot = (n, c) => Math.max(n.h, c === 3 || c === 0 ? minSlot : n.h);
    let H = 0;
    columns.forEach((colN, c) => {
      colN.forEach((n) => { n.h = Math.max(1.5, n.value * ky); n.x = colX[c]; });
      const need = colN.reduce((t, n) => t + slot(n, c), 0) + pad * Math.max(0, colN.length - 1);
      H = Math.max(H, need);
    });
    // spread every column over the same height so bands stay short and children sit beside parents
    columns.forEach((colN, c) => {
      const used = colN.reduce((t, n) => t + slot(n, c), 0);
      const gap = colN.length > 1 ? Math.max(pad, (H - used) / (colN.length - 1)) : 0;
      let y = padTop + (colN.length === 1 ? (H - used) / 2 : 0);
      colN.forEach((n) => { n.y = y; y += slot(n, c) + gap; });
    });
    // sources (column 0): stack each beside the node it feeds, without overlapping
    {
      const run = {};
      let bottom = padTop - pad;
      columns[0].forEach((n) => {
        const t = n.outLinks[0] && byId[n.outLinks[0].t];
        const want = t ? t.y + (run[t.id] || 0) : n.y;
        n.y = Math.max(want, bottom + pad);
        if (t) run[t.id] = (run[t.id] || 0) + slot(n, 0) + pad;
        bottom = n.y + slot(n, 0);
      });
      H = Math.max(H, bottom);
    }
    H += padTop;
    // vertically center column 1 against column 0/2 span
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H + 4}`);
    svg.setAttribute('width', '100%');
    svg.setAttribute('class', 'sankey');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', opts.title || 'Money flow');

    // link offsets
    nodes.forEach((n) => {
      n.outLinks.sort((a, b) => a.target.y - b.target.y || a.target.order - b.target.order);
      n.inLinks.sort((a, b) => a.source.y - b.source.y || a.source.order - b.source.order);
      let sy = n.y; n.outLinks.forEach((l) => { l.w = l.v * ky; l.sy = sy + l.w / 2; sy += l.w; });
      let ty = n.y; n.inLinks.forEach((l) => { l.ty = ty + l.v * ky / 2; ty += l.v * ky; });
    });

    const total = opts.total || nodes.filter((n) => n.col === 1).reduce((t, n) => t + n.value, 0);
    const gLinks = document.createElementNS(svgNS, 'g');
    graph.links.forEach((l) => {
      if (!l.source || !l.target) return;
      const x0 = l.source.x + nodeW, x1 = l.target.x, xm = (x0 + x1) / 2;
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', `M${x0},${l.sy} C${xm},${l.sy} ${xm},${l.ty} ${x1},${l.ty}`);
      path.setAttribute('stroke', l.target.col === 1 ? l.source.color : l.target.color);
      path.setAttribute('stroke-width', Math.max(1, l.w));
      path.setAttribute('class', 'link');
      const title = document.createElementNS(svgNS, 'title');
      title.textContent = `${l.source.label} → ${l.target.label}: ${money(l.v)}${total ? ` (${(l.v / total * 100).toFixed(1)}% of money in)` : ''}`;
      path.appendChild(title);
      gLinks.appendChild(path);
    });
    svg.appendChild(gLinks);

    const gNodes = document.createElementNS(svgNS, 'g');
    nodes.forEach((n) => {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', n.x); rect.setAttribute('y', n.y); rect.setAttribute('width', nodeW); rect.setAttribute('height', n.h);
      rect.setAttribute('fill', n.color); rect.setAttribute('rx', 2);
      const title = document.createElementNS(svgNS, 'title');
      title.textContent = `${n.label}: ${money(n.value)}${total ? ` (${(n.value / total * 100).toFixed(1)}%)` : ''}`;
      rect.appendChild(title);
      gNodes.appendChild(rect);
      const text = document.createElementNS(svgNS, 'text');
      const last = n.col === 3;
      text.setAttribute('x', n.x + nodeW + 6);
      text.setAttribute('y', n.y + n.h / 2);
      text.setAttribute('dy', '0.35em');
      text.setAttribute('class', 'nlabel' + (n.col === 1 || n.col === 2 ? ' strong' : ''));
      text.textContent = `${n.label}: ${money(n.value)}`;
      if (n.col === 1 || n.col === 2) {
        // keep inner labels readable over the links
        text.setAttribute('paint-order', 'stroke');
      }
      if (last) text.setAttribute('x', n.x + nodeW + 6);
      gNodes.appendChild(text);
    });
    svg.appendChild(gNodes);
    container.appendChild(svg);
  }

  FS.sankey = { buildYearLinks, mergeGraphs, render, COLORS, money };
})();
