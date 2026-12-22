// Round-5 checks: selective withholding of weak quantitative data, conservative
// quantitative-preparedness bounds, coverage/performance boundary values, the
// Unknown-cannot-improve-classification rule, and the strengths/priorities fix.
const { compute, bandOf } = require('../api/_engine.js');
let pass = 0, fail = 0;
const ok = (name, cond, got) => { (cond ? pass++ : fail++); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  got=' + JSON.stringify(got))); };
const near = (a, b) => a != null && Math.abs(a - b) < 0.05;
const RANK = { 'Significant improvement required': 0, 'Improvement required': 1, 'Moderate': 2, 'Good': 3, 'Strong': 4 };
const confirmedRank = (r) => r.showNumber && r.classification ? RANK[r.classification] : -1; // -1 = no confirmed band

const stage = (id, w, g = 'Process') => ({ id, group: g, inputType: 'stage', weight: w });
const pct = (id, w, g = 'Measured') => ({ id, group: g, inputType: 'percent', divisor: 100, weight: w });
const P = (items) => ({ version: 't', framework: 'T', category: 'T', items });

// ---------------------------------------------------------------------------
// 1. Selective withholding of the weakest quantitative indicators.
//    Process 100%. With all quant: quant preparedness 48%. The weakest 20% of
//    quant weight earns zero; dropping it raises answered quant to 60% and
//    quant coverage to exactly 80%, overall coverage ~96%.
const selProfile = P([
  stage('p', 80),
  pct('q0', 4),            // weakest: value 0
  pct('q1', 4), pct('q2', 4), pct('q3', 4), pct('q4', 4), // 16 weight at 60%
]);
const allInfo = compute(selProfile, { p: 2, q0: 0, q1: 60, q2: 60, q3: 60, q4: 60 });
const withheld = compute(selProfile, { p: 2, q1: 60, q2: 60, q3: 60, q4: 60 });

ok('1a all-info: quant point estimate 48%', near(allInfo.quantReadiness, 48), allInfo.quantReadiness);
ok('1b all-info: capped to Moderate, number suppressed', allInfo.outcomesCapped && allInfo.classification === 'Moderate' && allInfo.showNumber === false, { c: allInfo.classification, cap: allInfo.outcomesCapped, show: allInfo.showNumber });
ok('1c withheld: quant coverage exactly 80%', near(withheld.quantCoverage, 80), withheld.quantCoverage);
ok('1d withheld: answered quant point estimate 60%', near(withheld.quantReadiness, 60), withheld.quantReadiness);
ok('1e withheld: overall coverage ~96%', near(withheld.coverage, 96), withheld.coverage);
ok('1f withheld: range crosses 55 -> pending, no confirmed band (withholding did NOT raise the band)', withheld.quantPending === true && withheld.outcomesCapped === false && withheld.showNumber === false && confirmedRank(withheld) === -1, { c: withheld.classification, pend: withheld.quantPending, cap: withheld.outcomesCapped, show: withheld.showNumber });
ok('1g withholding cannot improve the confirmed classification', confirmedRank(withheld) <= confirmedRank(allInfo), { withheld: confirmedRank(withheld), allInfo: confirmedRank(allInfo) });

// 2. Conservative bounds are computed independently of overall readiness.
ok('2a all-info quantLow == quantHigh == 48 (full coverage)', near(allInfo.quantLow, 48) && near(allInfo.quantHigh, 48), { low: allInfo.quantLow, high: allInfo.quantHigh });
ok('2b withheld quantLow 48 (withheld weight charged as zero)', near(withheld.quantLow, 48), withheld.quantLow);
ok('2c withheld quantHigh 68 (withheld weight charged as full)', near(withheld.quantHigh, 68), withheld.quantHigh);
ok('2d lower bound below 55 in both; all-info (upper also <55) caps, withheld (upper >=55) pends', allInfo.quantLow < 55 && withheld.quantLow < 55 && allInfo.outcomesCapped === true && withheld.quantPending === true, { aLow: allInfo.quantLow, aHigh: allInfo.quantHigh, wLow: withheld.quantLow, wHigh: withheld.quantHigh });

// 3. Coverage boundary values: 79.99 insufficient; 80, 80.01, 90, 100 proceed.
//    Quant performance is high (90%) so, once past the gate, no cap applies.
const covProfile = (cov) => P([ stage('p', 100), pct('qa', cov), pct('qb', 100 - cov) ]);
const covRun = (cov) => compute(covProfile(cov), { p: 2, qa: 90 }); // qb left unanswered
for (const cov of [79.99, 80, 80.01, 90, 100]) {
  const r = covRun(cov);
  if (cov < 80) ok('3 coverage ' + cov + ' -> quant-insufficient (uncertainty)', r.quantInsufficient === true && r.showNumber === false, { qi: r.quantInsufficient, cov: r.quantCoverage });
  else ok('3 coverage ' + cov + ' -> proceeds, confirmed band shown, not capped', r.quantInsufficient === false && r.outcomesCapped === false && r.showNumber === true, { qi: r.quantInsufficient, cap: r.outcomesCapped, show: r.showNumber, cov: r.quantCoverage });
}

// 4. Performance boundary values at full coverage: 54.99 caps; 55 and 55.01 do not.
const perfProfile = P([ stage('p', 100), pct('q', 100) ]);
const perfRun = (perf) => compute(perfProfile, { p: 2, q: perf });
for (const perf of [54.99, 55, 55.01]) {
  const r = perfRun(perf);
  if (perf < 55) ok('4 performance ' + perf + ' -> capped to Moderate', r.outcomesCapped === true && r.classification === 'Moderate', { cap: r.outcomesCapped, c: r.classification, qLow: r.quantLow });
  else ok('4 performance ' + perf + ' -> not capped, confirmed band', r.outcomesCapped === false && r.showNumber === true, { cap: r.outcomesCapped, show: r.showNumber, qLow: r.quantLow });
}

// 5. Replacing a known weak response with Unknown cannot raise the confirmed band.
const mixProfile = P([ stage('p', 100), pct('qs', 50), pct('qw', 50) ]);
const withWeak = compute(mixProfile, { p: 2, qs: 90, qw: 40 });   // weak answer present
const weakToUnknown = compute(mixProfile, { p: 2, qs: 90 });      // weak answer -> Unknown
ok('5a with weak answer: confirmed Good', withWeak.showNumber && withWeak.classification === 'Good', { c: withWeak.classification, show: withWeak.showNumber });
ok('5b weak->Unknown cannot raise confirmed band', confirmedRank(weakToUnknown) <= confirmedRank(withWeak), { unknown: confirmedRank(weakToUnknown), weak: confirmedRank(withWeak) });
ok('5c weak->Unknown drops quant coverage below 80 -> uncertainty, not a higher band', weakToUnknown.quantInsufficient === true, { qi: weakToUnknown.quantInsufficient, cov: weakToUnknown.quantCoverage });

// 6. Strengths vs priorities (point 1): no domain in both; a 100% domain is never a
//    weakness; partially answered domains go to "further information"; fewer than three
//    is allowed; none is reported honestly.
const d4 = P([
  stage('a1', 10, 'Alpha'), stage('a2', 10, 'Alpha'),      // Alpha 100%
  stage('b1', 10, 'Beta'), stage('b2', 10, 'Beta'),        // Beta 100%
  stage('c1', 10, 'Gamma'), stage('c2', 10, 'Gamma'),      // Gamma weak
  stage('d1', 10, 'Delta'), pct('d2', 10, 'Delta'),        // Delta partially answered (d2 unknown)
]);
const r6 = compute(d4, { a1: 2, a2: 2, b1: 2, b2: 2, c1: 0, c2: 0, d1: 2 /* d2 withheld */ });
const inBoth = r6.strengths.filter(s => r6.priorities.includes(s));
ok('6a no domain in both lists', inBoth.length === 0, inBoth);
ok('6b full-performance domains are strengths, not weaknesses', r6.strengths.includes('Alpha') && r6.strengths.includes('Beta') && !r6.priorities.includes('Alpha') && !r6.priorities.includes('Beta'), { s: r6.strengths, p: r6.priorities });
ok('6c genuine weak domain is a priority', r6.priorities.includes('Gamma') && !r6.strengths.includes('Gamma'), { s: r6.strengths, p: r6.priorities });
ok('6d partially answered domain -> needs info (not weakness)', r6.needsInfo.includes('Delta') && !r6.priorities.includes('Delta'), { ni: r6.needsInfo, p: r6.priorities });

// All strong -> no genuine improvement area.
const allStrong = compute(P([ stage('a', 50, 'Alpha'), stage('b', 50, 'Beta') ]), { a: 2, b: 2 });
ok('6e all-strong -> noImprovement true, empty priorities', allStrong.noImprovement === true && allStrong.priorities.length === 0, { ni: allStrong.noImprovement, p: allStrong.priorities });

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
