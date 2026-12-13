/* FinanceSankey — baked-in 2026 figures for a salaried resident of Montréal, Québec.
 * Every number here is an estimate default. The user can change the input fields in the app;
 * rule constants (brackets, limits) are listed with citations in the "Sources (2026)" tab.
 * V2 workflow: update this file with new-year figures and bump DATA.year.
 */
window.FS = window.FS || {};

FS.DATA = {
  year: 2026,
  dataVersion: '2026.1',

  // ---------- Federal income tax ----------
  federal: {
    brackets: [ // [upper limit, rate]
      [58523, 0.14], [117045, 0.205], [181440, 0.26], [258482, 0.29], [Infinity, 0.33]
    ],
    creditRate: 0.14,
    bpaMax: 16452, bpaMin: 14829,          // basic personal amount (phases down between bracket 3 & 4 thresholds)
    employmentAmount: 1501,               // Canada employment amount
    quebecAbatement: 0.165,               // refundable Quebec abatement
    firstHomeAmount: 10000                // First-Time Home Buyers' Amount (credit = amount × creditRate)
  },

  // ---------- Québec income tax ----------
  quebec: {
    brackets: [[54345, 0.14], [108680, 0.19], [132245, 0.24], [Infinity, 0.2575]],
    creditRate: 0.14,
    bpa: 18952,
    workerDeductionRate: 0.06, workerDeductionMax: 1450,
    firstHomeAmount: 10000,               // Québec non-refundable tax credit for home buyers (line 396)
    // Refundable tax credit for access to homeownership (homes bought 2026+): 100% of first $5,000 of welcome tax + 25% of next $3,500
    accessCredit: { full: 5000, partRate: 0.25, partMax: 3500 }
  },

  // ---------- Payroll (employee share) ----------
  payroll: {
    qppExemption: 3500, ympe: 74600, yampe: 85000,
    qppRate: 0.063,                       // base 5.3% + first additional 1.0%
    qppBaseShare: 5.3 / 6.3,              // portion that earns a non-refundable credit (federal)
    qpp2Rate: 0.04,                       // second additional (YMPE → YAMPE), deductible
    eiRate: 0.0130, eiMax: 68900,         // Québec reduced EI rate
    qpipRate: 0.00430, qpipMax: 103000
  },

  // ---------- Registered accounts ----------
  accounts: {
    tfsaAnnual: 7000, tfsaCumulative2026: 109000,
    fhsaAnnual: 8000, fhsaLifetime: 40000, fhsaCarryMax: 8000,
    rrspRate: 0.18, rrspLimit: 33810,
    hbpMax: 60000, hbpYears: 15,
    // first withdrawals 2026–2028: repayments begin the 5th year after; otherwise the 2nd year after
    hbpStartDelay: (y) => (y >= 2022 && y <= 2028 ? 5 : 2),
    // limits already announced for later years (others are indexed)
    tfsaKnown: { 2026: 7000, 2027: 7500 },
    rrspKnown: { 2026: 33810, 2027: 35390, 2028: 36390 }
  },

  // ---------- Welcome tax (droits de mutation) — City of Montréal 2026 ----------
  welcomeTaxMontreal: [ // [upper limit, rate]
    [62900, 0.005], [315000, 0.010], [552300, 0.015], [1104700, 0.020],
    [2136500, 0.025], [3113000, 0.035], [Infinity, 0.040]
  ],

  // ---------- Mortgage rules ----------
  mortgage: {
    stressFloor: 5.25, stressBuffer: 2.0, gdsMax: 0.39, tdsMax: 0.44,
    insuredCap: 1500000,
    cmhc: [ // [min down %, premium % of loan]
      [0.05, 0.040], [0.10, 0.031], [0.15, 0.028]
    ],
    cmhc30yrSurcharge: 0.002,
    qstOnPremium: 0.09,
    refiMaxLTV: 0.80, helocMaxLTV: 0.65,
    heatingMonthly: 100                   // lender's standard heating assumption for GDS
  },

  // ---------- Indexation assumptions for future years ----------
  indexation: 0.02,                       // brackets, credits, limits grow ~2%/yr after 2026

  // ---------- RBC rates (posted / special) ----------
  rbc: {
    posted5yrFixed: 6.19,
    special5yrFixed: 5.14,
    special5yrVariable: 4.65,
    prime: 4.95,
    gic1yr: 3.00
  },

  // ---------- Default field values (first launch) ----------
  defaults: {
    income: [
      { id: 'sal1', label: 'Salary', person: 1, amount: 75000 }
    ],
    income2: { id: 'sal2', label: 'Salary', person: 2, amount: 65000 },
    expenses: [ // monthly
      { id: 'rent', label: 'Rent', amount: 1590, fixed: 'rent' },
      { id: 'mortgage', label: 'Mortgage (existing)', amount: 0, fixed: 'mortgage' },
      { id: 'hydro', label: 'Hydro-Québec', amount: 80 },
      { id: 'wifi', label: 'Home wifi', amount: 70 },
      { id: 'cell', label: 'Cell phone', amount: 55 },
      { id: 'groceries', label: 'Groceries', amount: 550 },
      { id: 'eatout', label: 'Eating out', amount: 250 }
    ],
    accounts: [ // annual contributions
      { id: 'fhsa1', kind: 'FHSA', person: 1, label: 'FHSA', balance: 0, amount: 8000, rate: 5 },
      { id: 'tfsa1', kind: 'TFSA', person: 1, label: 'TFSA', balance: 0, amount: 6000, rate: 5 },
      { id: 'rrsp1', kind: 'RRSP', person: 1, label: 'RRSP', balance: 0, amount: 3000, rate: 5 }
    ],
    accounts2: [
      { id: 'fhsa2', kind: 'FHSA', person: 2, label: 'FHSA', balance: 0, amount: 8000, rate: 5 },
      { id: 'tfsa2', kind: 'TFSA', person: 2, label: 'TFSA', balance: 0, amount: 3000, rate: 5 },
      { id: 'rrsp2', kind: 'RRSP', person: 2, label: 'RRSP', balance: 0, amount: 2000, rate: 5 }
    ],
    // Per-person starting room (start of 2026)
    room: {
      tfsa: 109000, rrsp: 13500, fhsaCarry: 0, fhsaToDate: 0
    },
    cashStart: 10000, cashRate: 2.5,
    salaryGrowth: 2.5, inflation: 2.5,
    housing: {
      purchaseThisYear: false, purchaseMonth: 7,
      price: 550000, downPayment: 55000,
      useFHSA: true, useHBP: true, useTFSA: true,
      rateBasis: 'posted', rate: 6.19, amortization: 25,
      notary: 2000, inspection: 700, otherClosing: 1500,
      welcomeTaxOverride: '',
      assessedValue: 520000, assessedGrowth: 3, marketGrowth: 3,
      municipalRate: 0.55, schoolRate: 0.079, insurance: 900,
      condoFees: 300, maintenancePct: 1.0,
      refiBasis: 'market', repairBudget: 50000,
      otherDebt: 0
    }
  },

  // ---------- Citation guide (Sources tab) ----------
  sources: [
    { group: 'Federal income tax', item: 'Brackets 14% / 20.5% / 26% / 29% / 33% at $58,523 / $117,045 / $181,440 / $258,482', value: '2026', src: 'CRA — Canadian income tax rates for individuals', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/canadian-income-tax-rates-individuals-current-previous-years.html' },
    { group: 'Federal income tax', item: 'Basic personal amount', value: '$16,452 (reduced to $14,829 at high incomes)', src: 'CRA — indexation of 2026 amounts', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html' },
    { group: 'Federal income tax', item: 'Canada employment amount', value: '$1,501', src: 'CRA — indexation of 2026 amounts', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html' },
    { group: 'Federal income tax', item: 'Refundable Québec abatement', value: '16.5% of basic federal tax', src: 'CRA — Québec abatement', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/about-your-tax-return/tax-return/completing-a-tax-return/deductions-credits-expenses/line-44000-refundable-quebec-abatement.html' },
    { group: 'Québec income tax', item: 'Brackets 14% / 19% / 24% / 25.75% at $54,345 / $108,680 / $132,245', value: '2026', src: 'Finances Québec — 2026 personal income tax parameters', url: 'https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/parametres/AUTEN_IncomeTax2026.pdf' },
    { group: 'Québec income tax', item: 'Basic personal amount', value: '$18,952', src: 'Finances Québec — 2026 personal income tax parameters', url: 'https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/parametres/AUTEN_IncomeTax2026.pdf' },
    { group: 'Québec income tax', item: 'Deduction for workers', value: '6%, max ~$1,450', src: 'Finances Québec — 2026 personal income tax parameters', url: 'https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/parametres/AUTEN_IncomeTax2026.pdf' },
    { group: 'Payroll', item: 'QPP: exemption $3,500, YMPE $74,600, YAMPE $85,000, 6.30% (5.30% base + 1% first additional) + 4% second additional', value: '2026', src: 'Revenu Québec — QPP contribution rate', url: 'https://www.revenuquebec.ca/en/businesses/source-deductions-and-employer-contributions/calculating-source-deductions-and-contributions/qpp-contributions/maximum-pensionable-earnings-and-contribution-rate/' },
    { group: 'Payroll', item: 'EI (Québec rate) 1.30% to $68,900', value: '2026', src: 'ESDC — 2026 EI premium rate', url: 'https://www.canada.ca/en/employment-social-development/news/2025/09/canada-employment-insurance-commission-sets-the-2026-employment-insurance-premium-rate.html' },
    { group: 'Payroll', item: 'QPIP employee 0.430% to $103,000', value: '2026', src: 'Revenu Québec — QPIP premium rate', url: 'https://www.revenuquebec.ca/en/businesses/source-deductions-and-employer-contributions/calculating-source-deductions-and-contributions/qpip-premiums/maximum-insurable-earnings-and-premium-rate/' },
    { group: 'Registered accounts', item: 'TFSA annual $7,000 (2027: $7,500); cumulative room since 2009 = $109,000', value: '2026', src: 'CRA — TFSA contribution room', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/contributions.html' },
    { group: 'Registered accounts', item: 'FHSA $8,000/yr, $40,000 lifetime, carry-forward max $8,000; tax-free qualifying withdrawal', value: '2026', src: 'CRA — First Home Savings Account', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/first-home-savings-account.html' },
    { group: 'Registered accounts', item: 'RRSP limit 18% of prior-year earned income, max $33,810 (2027: $35,390; 2028: $36,390)', value: '2026', src: 'CRA — MP, DB, RRSP, DPSP, ALDA, TFSA limits', url: 'https://www.canada.ca/en/revenue-agency/services/tax/registered-plans-administrators/pspa/mp-rrsp-dpsp-tfsa-limits-ympe.html' },
    { group: 'Registered accounts', item: 'Home Buyers\' Plan: up to $60,000 per person; repay 1/15 per year. First withdrawals 2026–2028 start repaying the 5th year after (2026 → 2031)', value: '2026', src: 'CRA — Home Buyers\' Plan', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/rrsps-related-plans/what-home-buyers-plan/repay-funds-withdrawn-rrsp-s-under-home-buyers-plan.html' },
    { group: 'Home buying', item: 'Federal First-Time Home Buyers\' tax credit: $10,000 × 14%', value: '$1,400', src: 'CRA — line 31270', url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/about-your-tax-return/tax-return/completing-a-tax-return/deductions-credits-expenses/line-31270-home-buyers-amount.html' },
    { group: 'Home buying', item: 'Québec first-home tax credit (line 396, non-refundable): $10,000 × 14%', value: '$1,400', src: 'Revenu Québec — tax credit for home buyers', url: 'https://www.revenuquebec.ca/en/citizens/tax-credits/tax-credit-for-home-buyers/' },
    { group: 'Home buying', item: 'NEW Québec refundable credit for access to homeownership (homes bought 2026+): 100% of first $5,000 of welcome tax + 25% of next $3,500. Modelled as part of the next year\'s refund. A price cap may apply — verify.', value: 'max $5,875', src: 'Revenu Québec — tax credit for access to homeownership', url: 'https://www.revenuquebec.ca/en/citizens/tax-credits/tax-credit-for-access-to-homeownership/amount-of-the-tax-credit-for-access-to-homeownership/' },
    { group: 'Home buying', item: 'Montréal welcome tax: 0.5% / 1% / 1.5% / 2% / 2.5% / 3.5% / 4% at $62,900 / $315,000 / $552,300 / $1,104,700 / $2,136,500 / $3,113,000', value: '2026', src: 'Ville de Montréal — droits de mutation immobilière', url: 'https://montreal.ca/en/articles/how-property-transfer-duties-are-calculated-9279' },
    { group: 'Home buying', item: 'CMHC premium 4.00% / 3.10% / 2.80% for 5% / 10% / 15% down; +0.20% for 30-yr; $1.5M insured cap', value: '2026', src: 'CMHC — mortgage loan insurance premiums', url: 'https://www.cmhc-schl.gc.ca/en/professionals/project-funding-and-mortgage-financing/mortgage-loan-insurance/mortgage-loan-insurance-homeownership-programs/premium-information-for-homeowner-and-small-rental-loans' },
    { group: 'Home buying', item: 'QST 9% on CMHC premium, payable in cash at closing', value: '9%', src: 'Revenu Québec — tax on insurance premiums', url: 'https://www.revenuquebec.ca/en/businesses/consumption-taxes/tax-on-insurance-premiums/' },
    { group: 'Home buying', item: 'Minimum down payment: 5% of first $500k, 10% of portion to $1.5M, 20% at $1.5M+', value: '2026', src: 'Government of Canada — buying a home', url: 'https://www.canada.ca/en/financial-consumer-agency/services/mortgages/down-payment.html' },
    { group: 'Home buying', item: 'Stress test: greater of contract rate + 2% or 5.25%; GDS 39% / TDS 44%', value: '2026', src: 'OSFI B-20 / FCAC', url: 'https://www.osfi-bsif.gc.ca/en/supervision/financial-institutions/banks/minimum-qualifying-rate-uninsured-mortgages' },
    { group: 'Home buying', item: 'Refinance up to 80% loan-to-value; HELOC revolving up to 65%', value: '80% / 65%', src: 'OSFI Guideline B-20', url: 'https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/residential-mortgage-underwriting-practices-procedures-guideline-b-20' },
    { group: 'Rates', item: 'RBC posted 5-year fixed (closed) — checked 13 Dec 2026', value: '6.19%', src: 'RBC Royal Bank — mortgage rates', url: 'https://www.rbcroyalbank.com/mortgages/mortgage-rates.html' },
    { group: 'Rates', item: 'RBC special-offer 5-year fixed (5-yr variable special 4.65%)', value: '5.14%', src: 'RBC Royal Bank — mortgage rates', url: 'https://www.rbcroyalbank.com/mortgages/mortgage-rates.html' },
    { group: 'Rates', item: 'RBC prime rate (from 10 Dec 2026)', value: '4.95%', src: 'RBC Royal Bank — mortgage rates', url: 'https://www.rbcroyalbank.com/mortgages/mortgage-rates.html' },
    { group: 'Rates', item: 'RBC 1-year non-redeemable GIC', value: '3.00%', src: 'RBC — GIC rates', url: 'https://www.rbcroyalbank.com/investments/gic-rates.html' },
    { group: 'Rates', item: 'Investment return default (TFSA/FHSA/RRSP)', value: '5% / yr', src: 'Assumption — long-run balanced portfolio (FP Canada projection guidelines are a good reference)', url: 'https://www.fpcanada.ca/planners/standards-and-guidelines/projection-assumption-guidelines' },
    { group: 'Rates', item: 'Cash savings (high-interest savings) rate', value: '2.5%', src: 'Assumption', url: '' },
    { group: 'Montréal costs', item: 'Residential property tax ≈ 0.55% of assessed value (city 0.4725% + borough tax; e.g. Plateau 0.548%, Rosemont 0.556%) — verify for your borough', value: '0.55%', src: 'Ville de Montréal — 2026 tax rates', url: 'https://montreal.ca/en/articles/2026-tax-rates-106147' },
    { group: 'Montréal costs', item: 'School tax 2026–27: $0.07899 per $100 of assessment, first $25,000 exempt', value: '0.079%', src: 'Québec — taxe scolaire', url: 'https://www.quebec.ca/education/prescolaire-primaire-et-secondaire/administration-encadrements/financement/taxe-scolaire' },
    { group: 'Montréal costs', item: 'Rent $1,590/mo (CMHC 2026: Montréal 2-bedroom, new tenants; all-tenant average $1,391)', value: 'Default', src: 'CMHC — Rental Market Report 2026', url: 'https://www.cmhc-schl.gc.ca/professionals/housing-markets-data-and-research/market-reports/rental-market-reports-major-centres' },
    { group: 'Montréal costs', item: 'Hydro-Québec $80/mo (Rate D, Apr 2026: 46.154¢/day + 7.065¢/kWh first 40 kWh/day, 11.142¢ after; ~600–1,000 kWh/mo apartment)', value: 'Default', src: 'Hydro-Québec — 2026 Electricity Rates', url: 'https://www.hydroquebec.com/data/documents-donnees/pdf/electricity-rates.pdf' },
    { group: 'Montréal costs', item: 'Wifi $70, cell $55, groceries $550, eating out $250 (per month)', value: 'Defaults', src: 'Assumption', url: '' },
    { group: 'Montréal costs', item: 'Home insurance $900/yr, condo fees $300/mo, maintenance 1%/yr, notary $2,000, inspection $700', value: 'Defaults', src: 'Assumption — typical Montréal ranges', url: '' },
    { group: 'Assumptions', item: 'Brackets, credits and limits indexed 2%/yr after 2026 unless already announced (TFSA 2027 $7,500; RRSP 2027 $35,390, 2028 $36,390)', value: '2%', src: 'Assumption', url: '' },
    { group: 'Assumptions', item: 'Tax is estimated for salary income only, no other credits (e.g., solidarity credit, medical, donations)', value: '—', src: 'Scope of tool', url: '' }
  ]
};
