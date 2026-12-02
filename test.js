// Hand-checked test cases for calc.js. Run: node test.js
const assert = require('assert');
const { calculate } = require('./calc.js');

const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `expected ${b}, got ${a}`);
const get = (r, key) => r.metrics.find(m => m.key === key);

// Case A: healthy service business
// CA = 40000 + 15000 = 55000; CL = 10000 -> CR = 5.5
// bills30 = 5000 -> cash coverage = 40000/5000 = 8
// op profit = 30000 - 15000 = 15000 -> op margin = 50%
// after owner = 15000 - 8000 = 7000 -> net margin = 23.33%
// outflow = 15000 + 8000 = 23000 < revenue 30000 -> no burn
// DSO = 15000 / (30000/30) = 15 days
// debt 20000 / (15000*12 = 180000) = 0.11x
{
  const r = calculate({ cash: 40000, receivables: 15000, currentLiab: 10000, bills30: 5000,
    revenue: 30000, opCosts: 15000, ownerPay: 8000, debt: 20000 });
  near(get(r, 'currentRatio').value, 5.5);
  near(get(r, 'coverage30').value, 8);
  near(get(r, 'operatingMargin').value, 0.5);
  near(get(r, 'netMargin').value, 7000 / 30000);
  assert.strictEqual(get(r, 'runway').value, null);
  near(get(r, 'dso').value, 15);
  near(get(r, 'debtToProfit').value, 20000 / 180000, 0.001);
  assert.strictEqual(r.overall.level, 'green');
  near(r.headline.workingCapital, 45000);
  near(r.headline.annualRevenue, 360000);
}

// Case B: struggling business
// CA = 2000 + 6000 = 8000; CL = 12000 -> CR = 0.667 (red)
// bills30 = 4000 -> coverage = 0.5 (yellow, >= 0.5)
// op profit = 10000 - 9000 = 1000 -> margin 10% (yellow)
// after owner = 1000 - 3000 = -2000 -> net margin -20% (red)
// outflow = 9000 + 3000 = 12000; burn = 2000/mo -> runway = 2000/2000 = 1.0 (yellow)
// DSO = 6000 / (10000/30) = 18 days (green)
// debt 30000 / (1000*12 = 12000) = 2.5x (yellow)
// two reds -> overall red
{
  const r = calculate({ cash: 2000, receivables: 6000, currentLiab: 12000, bills30: 4000,
    revenue: 10000, opCosts: 9000, ownerPay: 3000, debt: 30000 });
  near(get(r, 'currentRatio').value, 8000 / 12000, 0.001);
  assert.strictEqual(get(r, 'currentRatio').status, 'red');
  near(get(r, 'coverage30').value, 0.5);
  assert.strictEqual(get(r, 'coverage30').status, 'yellow');
  near(get(r, 'operatingMargin').value, 0.1);
  assert.strictEqual(get(r, 'operatingMargin').status, 'yellow');
  near(get(r, 'netMargin').value, -0.2);
  assert.strictEqual(get(r, 'netMargin').status, 'red');
  near(get(r, 'runway').value, 1);
  assert.strictEqual(get(r, 'runway').status, 'yellow');
  near(get(r, 'dso').value, 18);
  assert.strictEqual(get(r, 'dso').status, 'green');
  near(get(r, 'debtToProfit').value, 2.5);
  assert.strictEqual(get(r, 'debtToProfit').status, 'yellow');
  assert.strictEqual(r.overall.level, 'red');
}

// Case C: no revenue entered -> margins and DSO must not be calculated
{
  const r = calculate({ cash: 1000, receivables: 0, currentLiab: 0, bills30: 0,
    revenue: 0, opCosts: 500, ownerPay: 0, debt: 0 });
  assert.strictEqual(get(r, 'operatingMargin').value, null);
  assert.strictEqual(get(r, 'dso').value, null);
  assert.strictEqual(get(r, 'currentRatio').value, null);
  assert.strictEqual(get(r, 'currentRatio').status, 'green');
  assert.strictEqual(r.overall.level, 'red');
}

// Case D: blank inputs are treated as zero and never produce NaN
{
  const r = calculate({});
  for (const m of r.metrics) assert.ok(!Number.isNaN(m.value), `${m.key} is NaN`);
  assert.strictEqual(get(r, 'debtToProfit').display, 'No long-term debt');
}

// Case E: debt with negative operating profit -> red, not a division by zero
{
  const r = calculate({ cash: 5000, receivables: 0, currentLiab: 1000, bills30: 500,
    revenue: 1000, opCosts: 1500, ownerPay: 0, debt: 10000 });
  assert.strictEqual(get(r, 'debtToProfit').status, 'red');
  assert.strictEqual(get(r, 'debtToProfit').display, 'Profit is negative');
}

// Case F: owner pay turns profit negative -> runway reflects burn
// outflow = 5000 + 4000 = 9000, revenue 6000 -> burn 3000; cash 9000 -> runway 3.0 (green)
{
  const r = calculate({ cash: 9000, receivables: 0, currentLiab: 0, bills30: 0,
    revenue: 6000, opCosts: 5000, ownerPay: 4000, debt: 0 });
  near(get(r, 'runway').value, 3);
  assert.strictEqual(get(r, 'runway').status, 'green');
  assert.strictEqual(get(r, 'netMargin').status, 'red');
}

// Case G: loan payments cover check
// op profit = 1000; loan payments = 2000 -> 0.5x (red)
{
  const r = calculate({ revenue: 10000, opCosts: 9000, loanPay: 2000, cash: 50000 });
  near(get(r, 'loanCoverage').value, 0.5);
  assert.strictEqual(get(r, 'loanCoverage').status, 'red');
}

// Case H: loan payments exactly at the 1.25x line -> green
// op profit = 5000; loan payments = 4000 -> 1.25x
{
  const r = calculate({ revenue: 10000, opCosts: 5000, loanPay: 4000, cash: 50000 });
  near(get(r, 'loanCoverage').value, 1.25);
  assert.strictEqual(get(r, 'loanCoverage').status, 'green');
}

// Case I: no loan payments -> not counted against the business
{
  const r = calculate({ revenue: 10000, opCosts: 5000, loanPay: 0 });
  assert.strictEqual(get(r, 'loanCoverage').display, 'No loan payments');
  assert.strictEqual(get(r, 'loanCoverage').status, 'green');
}

// Case J: loan payments with negative operating profit -> red, no crash
{
  const r = calculate({ revenue: 5000, opCosts: 6000, loanPay: 1000, cash: 1000 });
  assert.strictEqual(get(r, 'loanCoverage').status, 'red');
  assert.strictEqual(get(r, 'loanCoverage').display, 'Profit is negative');
}

console.log('VERDICT: PASS - all calculation tests passed (cases A-J).');
