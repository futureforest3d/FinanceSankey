/* FinanceSankey — tax, mortgage and multi-year simulation engine (pure functions, no DOM). */
window.FS = window.FS || {};

(function () {
  const D = () => FS.DATA;

  // ---------------- helpers ----------------
  function bracketTax(income, brackets, f) {
    let tax = 0, lower = 0;
    for (const [upperRaw, rate] of brackets) {
      const upper = upperRaw === Infinity ? Infinity : upperRaw * f;
      if (income > lower) tax += (Math.min(income, upper) - lower) * rate;
      lower = upper;
      if (income <= upper) break;
    }
    return Math.max(0, tax);
  }
  const clamp0 = (x) => (x > 0 ? x : 0);
  const num = (x) => { const n = parseFloat(x); return isFinite(n) ? n : 0; };

  // ---------------- payroll ----------------
  function payroll(salary, f) {
    const p = D().payroll;
    const ympe = p.ympe * f, yampe = p.yampe * f;
    const qppMain = clamp0(Math.min(salary, ympe) - p.qppExemption) * p.qppRate;
    const qpp2 = clamp0(Math.min(salary, yampe) - ympe) * p.qpp2Rate;
    const ei = Math.min(salary, p.eiMax * f) * p.eiRate;
    const qpip = Math.min(salary, p.qpipMax * f) * p.qpipRate;
    const qppBase = qppMain * p.qppBaseShare;          // credit portion
    const qppEnhancedDed = qppMain - qppBase + qpp2;   // deductible portion
    return { qpp: qppMain + qpp2, qppBase, qppEnhancedDed, ei, qpip };
  }

  // ---------------- income tax (salary only) ----------------
  // opts: { rrspDed, fhsaDed, firstHomeShare (0..1) }
  function incomeTax(salary, f, opts) {
    const fed = D().federal, qc = D().quebec;
    const pr = payroll(salary, f);
    const ded = (opts.rrspDed || 0) + (opts.fhsaDed || 0) + pr.qppEnhancedDed;

    // Federal
    const fTaxable = clamp0(salary - ded);
    const fBasic = bracketTax(fTaxable, fed.brackets, f);
    const t3 = fed.brackets[2][0] * f, t4 = fed.brackets[3][0] * f;
    let bpa = fed.bpaMax * f;
    if (fTaxable > t3) bpa -= (fed.bpaMax - fed.bpaMin) * f * Math.min(1, (fTaxable - t3) / (t4 - t3));
    const fCredits = fed.creditRate * (bpa + Math.min(fed.employmentAmount * f, salary) + pr.qppBase + pr.ei + pr.qpip +
      fed.firstHomeAmount * (opts.firstHomeShare || 0));
    const fAfterCredits = clamp0(fBasic - fCredits);
    const federalTax = fAfterCredits * (1 - fed.quebecAbatement);

    // Québec
    const workerDed = Math.min(salary * qc.workerDeductionRate, qc.workerDeductionMax * f);
    const qTaxable = clamp0(salary - ded - workerDed);
    const qBasic = bracketTax(qTaxable, qc.brackets, f);
    const qCredits = qc.creditRate * (qc.bpa * f + qc.firstHomeAmount * (opts.firstHomeShare || 0));
    const quebecTax = clamp0(qBasic - qCredits);

    return { federalTax, quebecTax, payroll: pr, fTaxable, qTaxable };
  }

  function marginalRate(salary, f) {
    const a = incomeTax(salary, f, {}), b = incomeTax(salary + 1000, f, {});
    return ((b.federalTax + b.quebecTax) - (a.federalTax + a.quebecTax)) / 1000;
  }

  // ---------------- housing helpers ----------------
  function welcomeTax(price, f) {
    return bracketTax(price, D().welcomeTaxMontreal, f);
  }
  function minDownPayment(price) {
    if (price >= D().mortgage.insuredCap) return price * 0.20;
    if (price <= 500000) return price * 0.05;
    return 25000 + (price - 500000) * 0.10;
  }
  function cmhcRate(dpRatio, amort) {
    if (dpRatio >= 0.20) return 0;
    let rate = D().mortgage.cmhc[0][1];
    for (const [minDp, r] of D().mortgage.cmhc) if (dpRatio >= minDp - 1e-9) rate = r;
    if (amort > 25) rate += D().mortgage.cmhc30yrSurcharge;
    return rate;
  }
  function monthlyRate(annualPct) { return Math.pow(1 + annualPct / 200, 1 / 6) - 1; } // Canadian semi-annual compounding
  function payment(principal, annualPct, months) {
    if (principal <= 0 || months <= 0) return 0;
    const i = monthlyRate(annualPct);
    if (i === 0) return principal / months;
    return principal * i / (1 - Math.pow(1 + i, -months));
  }

  // announced limits, else indexed from the latest known year (TFSA rounds to $500)
  function knownOrIndexed(table, Y, round) {
    if (table[Y] != null) return table[Y];
    const yrs = Object.keys(table).map(Number).sort((a, b) => a - b);
    const last = yrs.filter((y) => y < Y).pop() || yrs[0];
    const v = table[last] * Math.pow(1 + D().indexation, Y - last);
    return round ? Math.round(v / round) * round : Math.round(v / 10) * 10;
  }
  const tfsaLimit = (Y) => knownOrIndexed(D().accounts.tfsaKnown, Y, 500);
  const rrspLimit = (Y) => knownOrIndexed(D().accounts.rrspKnown, Y, 0);
  function accessCredit(welcome) {
    const c = D().quebec.accessCredit;
    return Math.min(welcome, c.full) + c.partRate * Math.min(Math.max(0, welcome - c.full), c.partMax);
  }

  // ---------------- simulation ----------------
  function simulate(state) {
    const G = state.global;
    const persons = G.twoPeople ? [1, 2] : [1];
    const A = D().accounts;
    const results = [];

    // carried state
    const bal = {};                // account id -> balance
    let cash = num(G.cashStart);
    const room = {};
    const hbp = {};                // person -> {outstanding, annual, startYear}
    const fhsaClosed = {};
    const tfsaWithdrawn = {};
    const prevSalary = {};
    let refundPending = 0, refundPendingYear = null;
    const home = { owned: false };

    for (const p of [1, 2]) {
      const r = (G.room && G.room[p]) || D().defaults.room;
      room[p] = { tfsaUnused: num(r.tfsa), rrspUnused: num(r.rrsp), fhsaCarry: num(r.fhsaCarry), fhsaToDate: num(r.fhsaToDate) };
      tfsaWithdrawn[p] = 0;
    }

    const n = Math.max(1, G.numYears | 0);
    for (let k = 0; k < n; k++) {
      const s = FS.state.resolve(state, k);
      const H = s.housing;
      const Y = G.startYear + k;
      const f = Math.pow(1 + D().indexation, k);
      const warnings = [];
      const notes = [];

      const activeItem = (it) => persons.includes(+it.person || 1);
      const income = s.income.filter(activeItem);
      const accounts = s.accounts.filter(activeItem);
      accounts.forEach((a) => { if (bal[a.id] === undefined) bal[a.id] = k === 0 ? num(a.balance) : 0; });

      // ---- salaries
      const salary = {};
      persons.forEach((p) => { salary[p] = income.filter((i) => (+i.person || 1) === p).reduce((t, i) => t + num(i.amount), 0); });
      const grossIncome = persons.reduce((t, p) => t + salary[p], 0);

      // ---- room available this year
      const roomNow = {};
      persons.forEach((p) => {
        const r = room[p];
        let tfsa, rrsp;
        if (k === 0) { tfsa = r.tfsaUnused; rrsp = r.rrspUnused; }
        else {
          tfsa = r.tfsaUnused + tfsaLimit(Y) + tfsaWithdrawn[p];
          rrsp = r.rrspUnused + Math.min(A.rrspRate * (prevSalary[p] || 0), rrspLimit(Y));
        }
        const fhsa = fhsaClosed[p] ? 0 : Math.max(0, Math.min(A.fhsaAnnual + r.fhsaCarry, A.fhsaLifetime - r.fhsaToDate));
        roomNow[p] = { tfsa, rrsp, fhsa };
        tfsaWithdrawn[p] = 0;
      });

      // ---- purchase?
      const purchasing = !home.owned && !!H.purchaseThisYear;
      const pm = Math.min(12, Math.max(1, num(H.purchaseMonth) || 7));
      const t = purchasing ? pm / 12 : 0;
      const rentMonths = home.owned ? 0 : (purchasing ? pm - 1 : 12);
      const ownMonths = home.owned ? 12 : (purchasing ? 13 - pm : 0);
      const payMonths = home.owned ? 12 : (purchasing ? 12 - pm : 0);

      // ---- contributions
      const contrib = {};  // id -> amount actually contributed
      const byPersonKind = {}; // `${p}:${kind}` -> sum
      accounts.forEach((a) => {
        let c = num(a.amount);
        const p = +a.person || 1;
        if (a.kind === 'FHSA' && fhsaClosed[p]) { if (c > 0) notes.push(`FHSA (P${p}) is closed after the home purchase — contribution ignored.`); c = 0; }
        contrib[a.id] = c;
        const key = p + ':' + a.kind;
        byPersonKind[key] = (byPersonKind[key] || 0) + c;
      });
      persons.forEach((p) => {
        const r = roomNow[p];
        const tf = byPersonKind[p + ':TFSA'] || 0, rr = byPersonKind[p + ':RRSP'] || 0, fh = byPersonKind[p + ':FHSA'] || 0;
        if (tf > r.tfsa + 0.5) warnings.push(`TFSA over-contribution (P${p}): $${Math.round(tf - r.tfsa).toLocaleString()} over room — CRA charges 1%/month on the excess.`);
        if (rr > r.rrsp + 2000.5) warnings.push(`RRSP over-contribution (P${p}): more than the $2,000 buffer above room.`);
        else if (rr > r.rrsp + 0.5) notes.push(`RRSP contribution (P${p}) exceeds room; the excess is not deductible this year.`);
        if (fh > r.fhsa + 0.5) warnings.push(`FHSA over-contribution (P${p}): $${Math.round(fh - r.fhsa).toLocaleString()} over room.`);
      });

      // ---- account growth & purchase withdrawals
      const withdrawals = { FHSA: 0, HBP: 0, TFSA: 0, cash: 0 };
      const withdrawById = {};
      let downPayment = 0, closing = null, mortgage = null;
      const growth = {};
      const balAtPurchase = {};
      accounts.forEach((a) => {
        const B = bal[a.id], C = contrib[a.id], r = num(a.rate) / 100;
        if (purchasing) {
          const Cb = a.kind === 'FHSA' ? C : C * t;
          balAtPurchase[a.id] = B * (1 + r * t) + Cb * (1 + r * t / 2);
        }
      });

      let cashAtPurchase = cash;
      if (purchasing) {
        const price = num(H.price);
        let need = Math.min(num(H.downPayment), price);
        const take = (kind, ids, capFn) => {
          for (const id of ids) {
            if (need <= 0) break;
            const avail = capFn ? capFn(id) : balAtPurchase[id];
            const w = Math.max(0, Math.min(need, avail));
            if (w > 0) { withdrawById[id] = (withdrawById[id] || 0) + w; withdrawals[kind] += w; need -= w; }
          }
        };
        const ofKind = (kind) => accounts.filter((a) => a.kind === kind).map((a) => a.id);
        if (H.useFHSA) take('FHSA', ofKind('FHSA'));
        if (H.useHBP) {
          const usedHBP = {};
          take('HBP', ofKind('RRSP'), (id) => {
            const a = accounts.find((x) => x.id === id), p = +a.person || 1;
            const cap = A.hbpMax - (usedHBP[p] || 0);
            const w = Math.min(balAtPurchase[id], cap, need);
            usedHBP[p] = (usedHBP[p] || 0) + Math.max(0, w);
            return w;
          });
          Object.keys(usedHBP).forEach((p) => {
            if (usedHBP[p] > 0) hbp[p] = { outstanding: usedHBP[p], annual: usedHBP[p] / A.hbpYears, startYear: Y + A.hbpStartDelay(Y) };
          });
        }
        if (H.useTFSA) take('TFSA', ofKind('TFSA'));
        if (need > 0) { const w = Math.min(need, clamp0(cashAtPurchase)); withdrawals.cash = w; need -= w; }
        downPayment = withdrawals.FHSA + withdrawals.HBP + withdrawals.TFSA + withdrawals.cash;
        if (need > 0.5) warnings.push(`Down payment target not reached: short $${Math.round(need).toLocaleString()} — accounts and cash savings don't hold enough at purchase.`);

        // TFSA withdrawals give room back next year
        accounts.filter((a) => a.kind === 'TFSA').forEach((a) => { tfsaWithdrawn[+a.person || 1] += withdrawById[a.id] || 0; });

        // Mortgage
        const amort = num(H.amortization) || 25;
        const dpRatio = price > 0 ? downPayment / price : 1;
        const minDp = minDownPayment(price);
        if (downPayment + 0.5 < minDp) warnings.push(`Down payment $${Math.round(downPayment).toLocaleString()} is below the legal minimum of $${Math.round(minDp).toLocaleString()} for this price.`);
        if (price >= D().mortgage.insuredCap && dpRatio < 0.2) warnings.push('Homes at $1.5M+ need 20% down (not insurable).');
        const premRate = cmhcRate(dpRatio, amort);
        const baseLoan = clamp0(price - downPayment);
        const premium = baseLoan * premRate;
        const loan = baseLoan + premium;
        const wt = H.welcomeTaxOverride !== '' && H.welcomeTaxOverride != null ? num(H.welcomeTaxOverride) : welcomeTax(price, f);
        closing = {
          welcome: wt, notary: num(H.notary), inspection: num(H.inspection), other: num(H.otherClosing),
          cmhcQst: premium * D().mortgage.qstOnPremium
        };
        closing.total = closing.welcome + closing.notary + closing.inspection + closing.other + closing.cmhcQst;
        home.owned = true; home.purchaseYear = Y; home.price = price; home.loan = loan;
        home.balance = loan; home.monthsLeft = amort * 12; home.insured = premRate > 0; home.premium = premium; home.premRate = premRate;
        home.market = price; home.assessed = num(H.assessedValue) || price;
        mortgage = { loan, baseLoan, premium, premRate, dpRatio, minDp, amort };

        // Affordability (stress test)
        const qRate = Math.max(num(H.rate) + D().mortgage.stressBuffer, D().mortgage.stressFloor);
        const qPay = payment(loan, qRate, amort * 12);
        const monthlyGross = grossIncome / 12;
        const housingCostM = qPay + home.assessed * num(H.municipalRate) / 100 / 12 + D().mortgage.heatingMonthly + 0.5 * num(H.condoFees);
        const gds = monthlyGross > 0 ? housingCostM / monthlyGross : 9;
        const tds = monthlyGross > 0 ? (housingCostM + num(H.otherDebt)) / monthlyGross : 9;
        mortgage.qualifying = { qRate, qPay, gds, tds, pass: gds <= D().mortgage.gdsMax && tds <= D().mortgage.tdsMax };
        if (!mortgage.qualifying.pass) warnings.push(`Stress test: GDS ${(gds * 100).toFixed(0)}% / TDS ${(tds * 100).toFixed(0)}% exceed 39% / 44% — a lender would likely decline this loan at this income.`);
      } else if (home.owned) {
        // values evolve after the purchase year
        home.market *= 1 + num(H.marketGrowth) / 100;
        home.assessed *= 1 + num(H.assessedGrowth) / 100;
      }
      if (home.owned) {
        if (H.marketOverride !== '' && H.marketOverride != null) home.market = num(H.marketOverride);
        if (H.assessedOverride !== '' && H.assessedOverride != null) home.assessed = num(H.assessedOverride);
      }

      // Final account balances & growth
      accounts.forEach((a) => {
        const B = bal[a.id], C = contrib[a.id], r = num(a.rate) / 100;
        let end;
        if (purchasing) {
          const W = withdrawById[a.id] || 0;
          const Ca = a.kind === 'FHSA' ? 0 : C * (1 - t);
          end = (balAtPurchase[a.id] - W) * (1 + r * (1 - t)) + Ca * (1 + r * (1 - t) / 2);
          growth[a.id] = end - B - C + W;
        } else {
          end = B * (1 + r) + C * (1 + r / 2);
          growth[a.id] = end - B - C;
        }
        bal[a.id] = end;
      });

      // FHSA closes after a qualifying withdrawal; leftover moves tax-free to RRSP
      const fhsaToRrsp = {};
      if (purchasing && withdrawals.FHSA > 0) {
        persons.forEach((p) => {
          const fh = accounts.filter((a) => a.kind === 'FHSA' && (+a.person || 1) === p);
          if (!fh.some((a) => (withdrawById[a.id] || 0) > 0)) return;
          fhsaClosed[p] = true;
          const rr = accounts.find((a) => a.kind === 'RRSP' && (+a.person || 1) === p);
          fh.forEach((a) => {
            if (bal[a.id] > 0.5) {
              if (rr) { bal[rr.id] += bal[a.id]; fhsaToRrsp[p] = (fhsaToRrsp[p] || 0) + bal[a.id]; bal[a.id] = 0; }
            }
          });
          if (fhsaToRrsp[p]) notes.push(`Leftover FHSA (P${p}) of $${Math.round(fhsaToRrsp[p]).toLocaleString()} transferred tax-free to RRSP (no RRSP room used).`);
        });
      }

      // ---- mortgage payments this year
      let interestPaid = 0, principalPaid = 0, monthlyPayment = 0;
      if (home.owned && payMonths > 0 && home.balance > 0) {
        const rate = num(H.rate);
        monthlyPayment = payment(home.balance, rate, home.monthsLeft);
        const i = monthlyRate(rate);
        for (let m = 0; m < payMonths && home.balance > 0.01; m++) {
          const int = home.balance * i;
          const prin = Math.min(home.balance, monthlyPayment - int);
          interestPaid += int; principalPaid += prin; home.balance -= prin; home.monthsLeft--;
        }
      }

      // ---- ownership costs
      const ownFrac = ownMonths / 12;
      const own = { muni: 0, school: 0, ins: 0, condo: 0, maint: 0 };
      if (home.owned) {
        own.muni = home.assessed * num(H.municipalRate) / 100 * ownFrac;
        own.school = clamp0(home.assessed - 25000) * num(H.schoolRate) / 100 * ownFrac;
        own.ins = num(H.insurance) * ownFrac;
        own.condo = num(H.condoFees) * 12 * ownFrac;
        own.maint = home.market * num(H.maintenancePct) / 100 * ownFrac;
      }

      // ---- living expenses (monthly → annual)
      const living = [];
      let rent = 0, existingMortgage = 0;
      s.expenses.forEach((e) => {
        const m = num(e.amount);
        if (e.fixed === 'rent') rent = m * rentMonths;
        else if (e.fixed === 'mortgage') existingMortgage = m * 12;
        else living.push({ id: e.id, label: e.label, amount: m * 12 });
      });
      if (home.owned && !purchasing && rentMonths === 0 && s.expenses.some((e) => e.fixed === 'rent' && num(e.amount) > 0)) notes.push('Rent is not counted: you own your home this year.');

      // ---- HBP repayments
      const hbpRepay = {};
      let hbpRepayTotal = 0;
      persons.forEach((p) => {
        const h = hbp[p];
        if (h && h.outstanding > 0.5 && Y >= h.startYear) {
          const pay = Math.min(h.annual, h.outstanding);
          h.outstanding -= pay; hbpRepay[p] = pay; hbpRepayTotal += pay;
          const rr = accounts.find((a) => a.kind === 'RRSP' && (+a.person || 1) === p);
          if (rr) bal[rr.id] += pay;
        }
      });

      // ---- taxes
      const fhShare = purchasing ? 1 / persons.length : 0;
      const tax = {};
      let fedW = 0, qcW = 0, qpp = 0, ei = 0, qpip = 0, refundThis = 0, fedA = 0, qcA = 0;
      persons.forEach((p) => {
        const r = roomNow[p];
        const rrDed = Math.min(byPersonKind[p + ':RRSP'] || 0, r.rrsp);
        const fhDed = Math.min(byPersonKind[p + ':FHSA'] || 0, r.fhsa);
        const withheld = incomeTax(salary[p], f, {});
        const actual = incomeTax(salary[p], f, { rrspDed: rrDed, fhsaDed: fhDed, firstHomeShare: fhShare });
        const refund = (withheld.federalTax + withheld.quebecTax) - (actual.federalTax + actual.quebecTax);
        tax[p] = { salary: salary[p], withheld, actual, refund, rrDed, fhDed, marginal: marginalRate(salary[p], f) };
        fedW += withheld.federalTax; qcW += withheld.quebecTax; fedA += actual.federalTax; qcA += actual.quebecTax;
        qpp += withheld.payroll.qpp; ei += withheld.payroll.ei; qpip += withheld.payroll.qpip;
        refundThis += refund;
      });
      // Québec refundable credit for access to homeownership (purchase year, claimed on that year's return)
      const qcAccessCredit = purchasing && closing ? accessCredit(closing.welcome) : 0;
      refundThis += qcAccessCredit;

      // ---- cash flow
      const refundIn = G.claimRefunds && refundPendingYear === Y - 1 ? refundPending : 0;
      const contribTotal = accounts.reduce((t2, a) => t2 + contrib[a.id], 0);
      const ownTotal = own.muni + own.school + own.ins + own.condo + own.maint;
      const livingTotal = living.reduce((t2, l) => t2 + l.amount, 0);
      const closingTotal = closing ? closing.total : 0;
      const inflow = grossIncome + refundIn;
      const outflow = fedW + qcW + qpp + ei + qpip + rent + existingMortgage + interestPaid + principalPaid + ownTotal +
        livingTotal + closingTotal + contribTotal + hbpRepayTotal;
      let leftover = inflow - outflow;

      // cash account: down-payment draw, then leftover or deficit
      const cashRate = num(G.cashRate) / 100;
      let cashStartYear = cash;
      cash -= withdrawals.cash;
      let cashDraw = 0, shortfall = 0;
      if (leftover < 0) {
        cashDraw = Math.min(-leftover, clamp0(cash));
        shortfall = -leftover - cashDraw;
        cash -= cashDraw;
        if (shortfall > 0.5) warnings.push(`Spending exceeds income and cash savings by $${Math.round(shortfall).toLocaleString()} this year (would need borrowing).`);
      }
      const cashInterest = clamp0(cash) * cashRate + clamp0(leftover) * cashRate / 2;
      cash += clamp0(leftover) + cashInterest;
      if (shortfall > 0) cash -= shortfall; // goes negative = debt

      // ---- update room for next year
      persons.forEach((p) => {
        const r = room[p], rn = roomNow[p];
        r.tfsaUnused = clamp0(rn.tfsa - (byPersonKind[p + ':TFSA'] || 0));
        r.rrspUnused = clamp0(rn.rrsp - (byPersonKind[p + ':RRSP'] || 0));
        const fhC = byPersonKind[p + ':FHSA'] || 0;
        if (!fhsaClosed[p]) {
          const annualRoom = A.fhsaAnnual + r.fhsaCarry;
          r.fhsaCarry = Math.min(A.fhsaCarryMax, clamp0(annualRoom - fhC));
        }
        r.fhsaToDate += fhC;
        prevSalary[p] = salary[p];
      });

      // refund pending for next year
      refundPending = refundThis; refundPendingYear = Y;

      // ---- home equity / refinance
      let homeStats = null;
      if (home.owned) {
        const V = H.refiBasis === 'assessed' ? home.assessed : home.market;
        const equity = V - home.balance;
        const refi = clamp0(D().mortgage.refiMaxLTV * V - home.balance);
        const heloc = clamp0(Math.min(D().mortgage.helocMaxLTV * V, D().mortgage.refiMaxLTV * V - home.balance));
        const yearsIn = Y - home.purchaseYear;
        homeStats = {
          market: home.market, assessed: home.assessed, basisValue: V, balance: home.balance, equity,
          equityPct: V > 0 ? equity / V : 0, refi, heloc, monthlyPayment, interestPaid, principalPaid,
          penalty3mo: home.balance * num(H.rate) / 100 / 4, inTerm: yearsIn < 5,
          repairReady: refi >= num(H.repairBudget), repairBudget: num(H.repairBudget), insured: home.insured
        };
      }

      const roomLeft = {};
      persons.forEach((p) => {
        roomLeft[p] = {
          tfsa: clamp0(roomNow[p].tfsa - (byPersonKind[p + ':TFSA'] || 0)),
          rrsp: clamp0(roomNow[p].rrsp - (byPersonKind[p + ':RRSP'] || 0)),
          fhsa: fhsaClosed[p] && !(purchasing) ? 0 : clamp0(roomNow[p].fhsa - (byPersonKind[p + ':FHSA'] || 0)),
          fhsaClosed: !!fhsaClosed[p], roomNow: roomNow[p]
        };
      });

      results.push({
        k, year: Y, settings: s, persons, income, accounts, salary, grossIncome, refundIn, refundThis,
        refundOut: G.claimRefunds ? refundThis : 0,
        taxes: { fed: fedW, qc: qcW, qpp, ei, qpip, fedActual: fedA, qcActual: qcA, perPerson: tax, qcAccessCredit },
        rent, existingMortgage, interestPaid, principalPaid, monthlyPayment, own, living, closing, mortgage,
        purchasing, downPayment, withdrawals, withdrawById, contrib, growth, hbpRepay, hbpRepayTotal, fhsaToRrsp,
        leftover, cashDraw, shortfall, cashInterest, cashStart: cashStartYear, cashEnd: cash,
        balances: Object.assign({}, bal), roomLeft, home: homeStats,
        hbpOutstanding: persons.reduce((t2, p) => t2 + (hbp[p] ? hbp[p].outstanding : 0), 0),
        warnings, notes,
        totals: { inflow, outflow, contribTotal, ownTotal, livingTotal, closingTotal }
      });
    }
    return results;
  }

  FS.engine = { tfsaLimit, rrspLimit, accessCredit, simulate, incomeTax, payroll, welcomeTax, minDownPayment, cmhcRate, payment, monthlyRate, bracketTax };
})();
