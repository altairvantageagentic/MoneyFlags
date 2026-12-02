// Where Do I Stand? - calculation engine (no DOM code, testable in Node).
// All money inputs are in dollars. Monthly figures are monthly averages.
//
// Inputs:
//   cash            cash in bank + savings (today)
//   receivables     invoices customers owe you (unpaid, not overdue-written-off)
//   currentLiab     everything you owe that is due within 12 months (bills, credit cards, loan payments due this year)
//   bills30         bills due in the next 30 days
//   revenue         average monthly revenue (last 3 months)
//   opCosts         average monthly operating costs, NOT including your own pay
//   ownerPay        what you pay yourself per month
//   debt            long-term debt (loans due after 12 months)
//
// Outputs use standard formulas (see FORMULAS below). Thresholds are rules of
// thumb for a small service business, not industry benchmarks.

(function (root) {
  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function validate(raw) {
    const errors = [];
    for (const k of ['cash', 'receivables', 'currentLiab', 'bills30', 'revenue', 'opCosts', 'ownerPay', 'debt', 'loanPay']) {
      const v = raw[k];
      if (v !== '' && v !== null && v !== undefined && (!Number.isFinite(Number(v)) || Number(v) < 0)) {
        errors.push(k);
      }
    }
    return errors;
  }

  function status(value, greenIf, yellowIf, higherIsBetter) {
    if (value === null) return 'na';
    if (higherIsBetter) {
      if (value >= greenIf) return 'green';
      if (value >= yellowIf) return 'yellow';
      return 'red';
    }
    if (value <= greenIf) return 'green';
    if (value <= yellowIf) return 'yellow';
    return 'red';
  }

  function calculate(raw) {
    const i = {
      cash: num(raw.cash),
      receivables: num(raw.receivables),
      currentLiab: num(raw.currentLiab),
      bills30: num(raw.bills30),
      revenue: num(raw.revenue),
      opCosts: num(raw.opCosts),
      ownerPay: num(raw.ownerPay),
      debt: num(raw.debt),
      loanPay: num(raw.loanPay),
    };

    const hasRevenue = i.revenue > 0;

    // Liquidity
    const currentAssets = i.cash + i.receivables;
    const currentRatio = i.currentLiab > 0 ? currentAssets / i.currentLiab : null;
    const workingCapital = currentAssets - i.currentLiab;
    const coverage30 = i.bills30 > 0 ? i.cash / i.bills30 : null;

    // Profitability (monthly)
    const operatingProfit = i.revenue - i.opCosts;
    const operatingMargin = hasRevenue ? operatingProfit / i.revenue : null;
    const netAfterOwner = operatingProfit - i.ownerPay;
    const netMargin = hasRevenue ? netAfterOwner / i.revenue : null;

    // Cash burn and runway
    const monthlyOutflow = i.opCosts + i.ownerPay;
    const netBurn = Math.max(0, monthlyOutflow - i.revenue);
    const runway = netBurn > 0 ? i.cash / netBurn : null; // null = not burning cash

    // Collections
    const dso = hasRevenue ? i.receivables / (i.revenue / 30) : null; // days

    // Leverage (debt vs. yearly operating profit, a rough EBITDA-style test)
    const annualOpProfit = operatingProfit * 12;
    let debtToProfit = null;
    if (i.debt > 0) {
      debtToProfit = annualOpProfit > 0 ? i.debt / annualOpProfit : Infinity;
    }

    // Lender check: monthly operating profit (before owner pay) / monthly loan payments
    let loanCoverage = null;
    if (i.loanPay > 0) {
      loanCoverage = operatingProfit > 0 ? operatingProfit / i.loanPay : Infinity;
    }

    const metrics = [
      {
        key: 'currentRatio',
        label: 'Current ratio',
        value: currentRatio,
        display: currentRatio === null ? 'No short-term bills' : currentRatio.toFixed(2) + 'x',
        status: currentRatio === null ? 'green' : status(currentRatio, 1.5, 1.0, true),
        meaning: 'Can you pay what is due in the next year with cash and money owed to you? Above 1.5 is comfortable.',
      },
      {
        key: 'coverage30',
        label: 'Cash vs. bills due in 30 days',
        value: coverage30,
        display: coverage30 === null ? 'No bills due' : coverage30.toFixed(2) + 'x',
        status: coverage30 === null ? 'green' : status(coverage30, 1.0, 0.5, true),
        meaning: 'Is the cash in the bank enough to pay next month\'s bills? Below 1 means you need incoming payments to cover them.',
      },
      {
        key: 'runway',
        label: 'Cash runway',
        value: runway,
        display: runway === null ? 'Not burning cash' : runway.toFixed(1) + ' months',
        status: runway === null ? 'green' : status(runway, 3, 1, true),
        meaning: 'If revenue stopped tomorrow, how many months would the cash last? Under 1 month is an emergency. Assumes customers keep paying on time.',
      },
      {
        key: 'operatingMargin',
        label: 'Operating margin',
        value: operatingMargin,
        display: operatingMargin === null ? 'No revenue entered' : (operatingMargin * 100).toFixed(1) + '%',
        status: operatingMargin === null ? 'red' : status(operatingMargin, 0.15, 0.05, true),
        meaning: 'Of every dollar you bring in, how many are left after the business costs (before your own pay). Above 15% is healthy for services.',
      },
      {
        key: 'netMargin',
        label: 'Profit after your pay',
        value: netMargin,
        display: netMargin === null ? 'No revenue entered' : (netMargin * 100).toFixed(1) + '%',
        status: netMargin === null ? 'red' : status(netMargin, 0.05, 0, true),
        meaning: 'What the business really keeps after paying you. Negative means you are paying yourself with money that is not there.',
      },
      {
        key: 'dso',
        label: 'Days to get paid (DSO)',
        value: dso,
        display: dso === null ? 'No revenue entered' : Math.round(dso) + ' days',
        status: dso === null ? 'red' : status(dso, 30, 45, false),
        meaning: 'On average, how many days it takes customers to pay you. Under 30 is good. Longer means cash is stuck in unpaid invoices.',
      },
      {
        key: 'debtToProfit',
        label: 'Debt vs. yearly profit',
        value: debtToProfit,
        display: i.debt === 0 ? 'No long-term debt' : (debtToProfit === Infinity ? 'Profit is negative' : debtToProfit.toFixed(1) + 'x'),
        status: i.debt === 0 ? 'green' : (debtToProfit === Infinity ? 'red' : status(debtToProfit, 2, 4, false)),
        meaning: 'How many years of operating profit it would take to repay your long-term debt. Under 2 years is comfortable.',
      },
      {
        key: 'loanCoverage',
        label: 'Profit vs. loan payments',
        value: loanCoverage,
        display: loanCoverage === null ? 'No loan payments' : (loanCoverage === Infinity ? 'Profit is negative' : loanCoverage.toFixed(2) + 'x'),
        status: loanCoverage === null ? 'green' : (loanCoverage === Infinity ? 'red' : status(loanCoverage, 1.25, 1.0, true)),
        meaning: 'Does your monthly profit (before your own pay) cover your monthly loan payments? Lenders want 1.25x or higher.',
      },
    ];

    const reds = metrics.filter(m => m.status === 'red').length;
    const yellows = metrics.filter(m => m.status === 'yellow').length;
    let overall;
    if (!hasRevenue) overall = { level: 'red', title: 'Enter your monthly revenue to see your score.' };
    else if (reds >= 2 || (reds === 1 && netAfterOwner < 0)) overall = { level: 'red', title: 'Needs attention now.' };
    else if (reds === 1 || yellows >= 2) overall = { level: 'yellow', title: 'Okay, but there is room to tighten up.' };
    else overall = { level: 'green', title: 'Looking healthy.' };

    return {
      inputs: i,
      headline: {
        cashPosition: i.cash,
        workingCapital,
        monthlyOperatingProfit: operatingProfit,
        monthlyAfterOwner: netAfterOwner,
        annualRevenue: i.revenue * 12,
      },
      metrics,
      overall,
    };
  }

  const api = { calculate, validate, num };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WhereDoIStand = api;
})(typeof window !== 'undefined' ? window : globalThis);
