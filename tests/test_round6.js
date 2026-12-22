// Round-6 engine checks: quantitative upper-bound classification logic (cap / permit /
// pending across the 55% line) and the NBA SAR three-year placement calculation.
const { compute, earnedFor } = require('../api/_engine.js');
let pass = 0, fail = 0;
const near = (a, b, t = 0.6) => Math.abs(a - b) <= t;
function ok(name, cond, got) { if (cond) { pass++; } else { fail++; console.log('FAIL ' + name + '  got=' + JSON.stringify(got)); } }

const stage = (id, w, g = 'Process') => ({ id, group: g, inputType: 'stage', weight: w });
const pct = (id, w, g = 'Measured') => ({ id, group: g, inputType: 'percent', divisor: 100, weight: w });
const P = (items) => ({ version: 't', framework: 'T', category: 'T', items });

// ---------------------------------------------------------------------------
// 1. Quantitative upper-bound logic on a would-be Good/Strong headline.
// Process at 100% (weight 80) plus five measurable items (weight 20). Answered
// quantitative value v controls both bounds: quantLow = 80v, quantHigh = 80v + 20
// when coverage is 80% (one of five measurable items withheld).
const qProfile = P([ stage('p', 80), pct('q1', 4), pct('q2', 4), pct('q3', 4), pct('q4', 4), pct('q5', 4) ]);
// full coverage, value controls quantLow == quantHigh
const full = (v) => compute(qProfile, { p: 2, q1: v, q2: v, q3: v, q4: v, q5: v });
// 80% coverage (q5 withheld)
const cov80 = (v) => compute(qProfile, { p: 2, q1: v, q2: v, q3: v, q4: v });

const capCase = full(40);   // quantLow = quantHigh = 40 (< 55)
ok('1a upper bound below 55 -> capped to Moderate', capCase.outcomesCapped === true && capCase.classification === 'Moderate' && capCase.showNumber === false && capCase.quantPending === false, { cap: capCase.outcomesCapped, c: capCase.classification, qh: capCase.quantHigh });

const permitCase = full(80); // quantLow = quantHigh = 80 (>= 55)
ok('1b lower bound at or above 55 -> confirmed band permitted', permitCase.outcomesCapped === false && permitCase.quantPending === false && permitCase.quantInsufficient === false && permitCase.showNumber === true, { cap: permitCase.outcomesCapped, show: permitCase.showNumber, ql: permitCase.quantLow });

const pendCase = cov80(60); // quantLow 48, quantHigh 68 -> crosses 55
ok('1c range crosses 55 -> Classification Pending, no confirmed band', pendCase.quantPending === true && pendCase.outcomesCapped === false && pendCase.showNumber === false, { pend: pendCase.quantPending, ql: pendCase.quantLow, qh: pendCase.quantHigh });

const edgeLow = full(55); // exactly 55 -> lower bound at threshold -> permitted
ok('1d lower bound exactly 55 -> permitted', edgeLow.outcomesCapped === false && edgeLow.quantPending === false && edgeLow.showNumber === true, { cap: edgeLow.outcomesCapped, ql: edgeLow.quantLow });

// Upper-bound logic never improves a lower band: a would-be Moderate stays Moderate.
const lowProcess = compute(P([ stage('p', 80), pct('q1', 20) ]), { p: 1, q1: 90 }); // process 50%, index mid
ok('1e safeguards never raise a sub-Good band', (lowProcess.classification !== 'Good' && lowProcess.classification !== 'Strong') ? (lowProcess.outcomesCapped === false && lowProcess.quantPending === false) : true, { c: lowProcess.classification, cap: lowProcess.outcomesCapped, pend: lowProcess.quantPending });

// Missing information never establishes weak measurable performance (pending, not capped-as-poor).
ok('1f pending is uncertainty, not confirmed poor performance', pendCase.quantPending === true && pendCase.classification !== 'Moderate', { pend: pendCase.quantPending, c: pendCase.classification });

// ---------------------------------------------------------------------------
// 2. NBA SAR three-year placement: per-year (X+Y+1.2Z)/N for CAYm1..m3, averaged.
const pItem = { inputType: 'placement', weight: 30 };
const yr = (x, y, z, n) => ({ x, y, z, n });

// three complete years, each index 0.72 -> average 0.72 -> earned 21.6
const threeYr = earnedFor(pItem, { y1: yr(50, 10, 10, 100), y2: yr(50, 10, 10, 100), y3: yr(50, 10, 10, 100) });
ok('2a three-year average index 0.72 -> earned 21.6', near(threeYr.earned, 21.6, 0.2) && threeYr.answered === true, threeYr);

// differing years are averaged: indices 0.72, 0.60, 0.84 -> avg 0.72
const mixed = earnedFor(pItem, { y1: yr(50, 10, 10, 100), y2: yr(60, 0, 0, 100), y3: yr(60, 10, 10, 100) });
ok('2b three distinct annual indices are averaged', near(mixed.earned, 30 * ((0.72 + 0.60 + 0.84) / 3), 0.3), mixed);

// per-year index exceeding 1 (via 1.2 Z) is capped at 1 before averaging
const capped = earnedFor(pItem, { y1: yr(60, 10, 10, 80), y2: yr(60, 10, 10, 80), y3: yr(60, 10, 10, 80) });
ok('2c annual index over 1 capped at 1 -> earned 30', near(capped.earned, 30, 0.1), capped);

// a missing year makes the whole indicator unanswered (no single-year substitution)
const oneMissing = earnedFor(pItem, { y1: yr(50, 10, 10, 100), y2: yr(50, 10, 10, 100), y3: { x: 50, y: 10, z: 10 } });
ok('2d any year incomplete -> unanswered (null), not computed from fewer years', oneMissing === null, oneMissing);

// impossible total in any year -> invalid
const impossible = earnedFor(pItem, { y1: yr(90, 10, 10, 80), y2: yr(50, 10, 10, 100), y3: yr(50, 10, 10, 100) });
ok('2e impossible total (x+y+z>n) in a year -> invalid', impossible.invalid === true, impossible);

// zero denominator in any year -> invalid
const zeroN = earnedFor(pItem, { y1: yr(0, 0, 0, 0), y2: yr(50, 10, 10, 100), y3: yr(50, 10, 10, 100) });
ok('2f zero denominator in a year -> invalid', zeroN.invalid === true, zeroN);

// legacy single-year form still computes (back-compat)
const legacy = earnedFor(pItem, { x: 72, y: 0, z: 0, n: 100 });
ok('2g legacy single-year form still works -> 0.72 share', near(legacy.earned, 21.6, 0.2), legacy);

// array form of three years also accepted
const arr = earnedFor(pItem, [yr(50, 10, 10, 100), yr(50, 10, 10, 100), yr(50, 10, 10, 100)]);
ok('2h array form of three years accepted', near(arr.earned, 21.6, 0.2), arr);

console.log('test_round6: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
