'use strict';
// Mutation check of the Phase-2 test suite: inject plausible bugs into a COPY of the engine and confirm test_mechanics.js notices.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = __dirname, tmp = path.join(root, '..', 'scratch', 'mut');
const src = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const muts = [
  ['touch uses < for buy', 'let buyTouch = qBuy > 0 && b.low <= buyLimit * (1 - mB);', 'let buyTouch = qBuy > 0 && b.low < buyLimit * (1 - mB);'],
  ['touch uses > for sell', 'let sellTouch = qSell > 0 && b.high >= sellLimit * (1 + mB);', 'let sellTouch = qSell > 0 && b.high > sellLimit * (1 + mB);'],
  ['tie goes to sell', '(b.open - buyLimit) <= (sellLimit - b.open)', '(b.open - buyLimit) < (sellLimit - b.open)'],
  ['income cliff <=', 'Hf < c.incomeMinHealth ? 0', 'Hf <= c.incomeMinHealth ? 0'],
  ['no eps in floor', 'Math.floor(x / scale + eps) * scale', 'Math.floor(x / scale) * scale'],
  ['sell not capped at N', 'qSell = roundQty(Math.min(T / sL, N), whole, sc, c.eps);', 'qSell = roundQty(T / sL, whole, sc, c.eps);'],
  ['income Hf after proceeds', 'const Hf = Math.min(1, OCR / B);\n            const share', 'const Hf = Math.min(1, (OCR + proceeds) / B);\n            const share'],
  ['nearHigh > not >=', 'Qprev >= (1 - c.incomeHighTol) * peakQ', 'Qprev > (1 - c.incomeHighTol) * peakQ'],
  ['scaled baseline peeks at close[i]', "const B = c.baselineMode === 'scaled' ? baselineShare * Vprev : c.baseline;", "const B = c.baselineMode === 'scaled' ? baselineShare * (N * bars[i].close + OCR) : c.baseline;"],
  ['ATR window off by one', 'for (let k = j - w + 1; k <= j; k++) s += tr[k]; atr[j] = s / w;', 'for (let k = j - w; k <= j; k++) s += tr[k]; atr[j] = s / w;'],
  ['no gap-through improvement', 'const base = (gapPrice && open <= limit) ? open : limit;', 'const base = limit;'],
  ['hybrid threshold >', 'N / sc >= c.wholeThreshold)', 'N / sc > c.wholeThreshold)'],
  ['bar0 buys at close', 'const p = bars[0].open * (1 + slip);', 'const p = bars[0].close * (1 + slip);'],
  ['wilder uses simple recursion w', '(atr[j - 1] * (w - 1) + tr[j]) / w', '(atr[j - 1] * w + tr[j]) / (w + 1)'],
  ['slippage not applied to sells', 'const price = base * (1 - slip);', 'const price = base;'],
  ['buy factor ignores health', "let bf = c.buyFactorMode === 'ratio' ? Math.min(1, H / c.healthFloor)", "let bf = c.buyFactorMode === 'ratio' ? 1"],
  ['uses ATR of current bar', 'const jA = i - 1 - lag;', 'const jA = i - lag;'],
  ['E uses OCR not baseline', 'const E0 = B / N;', 'const E0 = (B + 0.01) / N;'],
  ['cash cap ignores slippage', 'q = Math.min(q, OCR / (bL * (1 + slip)));', 'q = Math.min(q, OCR / bL);'],
  ['banked decreases (reinvest bug)', 'banked += income; OCR += proceeds - income;', 'banked += income; OCR += proceeds;'],
];
let caught = 0; const survivors = [];
for (const [name, from, to] of muts) {
  if (!src.includes(from)) { console.log('MUTATION TARGET NOT FOUND:', name); survivors.push(name + ' (target missing)'); continue; }
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(path.join(tmp, 'lib'), { recursive: true });
  for (const f of fs.readdirSync(path.join(root, 'lib'))) fs.copyFileSync(path.join(root, 'lib', f), path.join(tmp, 'lib', f));
  fs.copyFileSync(path.join(root, 'test_mechanics.js'), path.join(tmp, 'test_mechanics.js')); fs.copyFileSync(path.join(root, 'test_mechanics2.js'), path.join(tmp, 'test_mechanics2.js'));
  fs.writeFileSync(path.join(tmp, 'lib', 'engine.js'), src.replace(from, to));
  const r = cp.spawnSync(process.execPath, [path.join(tmp, 'test_mechanics.js')], { encoding: 'utf8' });
  const r2 = cp.spawnSync(process.execPath, [path.join(tmp, 'test_mechanics2.js')], { encoding: 'utf8' });
  const killed = r.status !== 0 || r2.status !== 0;
  console.log((killed ? 'CAUGHT  ' : 'SURVIVED') + ' ' + name);
  if (killed) caught++; else survivors.push(name);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nMUTATION CHECK: ${caught}/${muts.length} injected bugs caught. Survivors: ${JSON.stringify(survivors)}`);
