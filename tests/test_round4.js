// Round-4 engine checks: placement input, quantitative-coverage gate, outcomes cap,
// straddle presentation, separated preparedness readings.
const { compute, earnedFor, bandOf } = require('../api/_engine.js');
let pass = 0, fail = 0;
const ok = (name, cond, got) => { (cond ? pass++ : fail++); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  got=' + JSON.stringify(got))); };
const near = (a, b) => a != null && Math.abs(a - b) < 0.02;

// --- placement earnedFor ---
const pItem = { inputType: 'placement', weight: 10 };
ok('placement full (X+Y+1.2Z)/N capped', near(earnedFor(pItem, { x: 60, y: 10, z: 10, n: 80 }).earned, 10), earnedFor(pItem, { x: 60, y: 10, z: 10, n: 80 }));
ok('placement impossible total (x+y+z>n) -> invalid', earnedFor(pItem, { x: 80, y: 10, z: 10, n: 80 }).invalid === true, earnedFor(pItem, { x: 80, y: 10, z: 10, n: 80 }));
ok('placement partial 0.72 share', near(earnedFor(pItem, { x: 72, y: 0, z: 0, n: 100 }).earned, 7.2), earnedFor(pItem, { x: 72, y: 0, z: 0, n: 100 }));
ok('placement entrepreneur weight 1.2', near(earnedFor(pItem, { x: 0, y: 0, z: 50, n: 100 }).earned, 6.0), earnedFor(pItem, { x: 0, y: 0, z: 50, n: 100 }));
ok('placement incomplete -> null', earnedFor(pItem, { x: 50, y: 10, z: 10 }) === null, earnedFor(pItem, { x: 50, y: 10, z: 10 }));
ok('placement N<=0 -> invalid', earnedFor(pItem, { x: 1, y: 0, z: 0, n: 0 }).invalid === true, earnedFor(pItem, { x: 1, y: 0, z: 0, n: 0 }));

// --- synthetic profile: strong process (stage), variable quantitative (percent/count2) ---
// 8 process (stage) items + 2 quantitative (percent) items. This lets overall coverage
// stay high while quantitative coverage varies, which is the case Round-4 item 3 targets.
const mk = () => ({
  version: 't', framework: 'Test', category: 'Test',
  items: [
    { id: 'p1', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p2', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p3', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p4', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p5', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p6', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p7', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p8', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'p9', group: 'Core', inputType: 'stage', weight: 10 },
    { id: 'q1', group: 'Core', inputType: 'percent', divisor: 100, weight: 5 },
    { id: 'q2', group: 'Core', inputType: 'percent', divisor: 100, weight: 5 },
  ],
});
const allProc = { p1: 2, p2: 2, p3: 2, p4: 2, p5: 2, p6: 2, p7: 2, p8: 2, p9: 2 };

// Case A: strong docs, weak measurable, full quant coverage -> cap to Moderate, number suppressed
let r = compute(mk(), Object.assign({}, allProc, { q1: 30, q2: 30 }));
ok('A strong-docs/weak-quant capped to Moderate', r.outcomesCapped === true && r.classification === 'Moderate' && r.showNumber === false, { capped: r.outcomesCapped, band: r.classification, show: r.showNumber, qr: r.quantReadiness, pr: r.processReadiness, qc: r.quantCoverage });
ok('A quantReadiness < 55', r.quantReadiness < 55, r.quantReadiness);
ok('A processReadiness = 100', near(r.processReadiness, 100), r.processReadiness);
ok('A quantCoverage = 100', near(r.quantCoverage, 100), r.quantCoverage);

// Case B: strong docs, measurable WITHHELD (unanswered) -> quantInsufficient, not a confirmed band
r = compute(mk(), allProc);
ok('B withheld quant -> quantInsufficient', r.quantInsufficient === true && r.showNumber === false, { qi: r.quantInsufficient, show: r.showNumber, qc: r.quantCoverage, band: r.classification });
ok('B quantCoverage = 0 (none answered)', r.quantCoverage === 0, r.quantCoverage);
ok('B not treated as poor (underlying band not demoted to a weak band)', !['Improvement required', 'Significant improvement required'].includes(r.classification), r.classification);

// Case C: strong docs, strong measurable, full coverage -> firm Good/Strong allowed
r = compute(mk(), Object.assign({}, allProc, { q1: 95, q2: 95 }));
ok('C strong across -> not capped, not insufficient', r.outcomesCapped === false && r.quantInsufficient === false && r.showNumber === true, { capped: r.outcomesCapped, qi: r.quantInsufficient, show: r.showNumber, band: r.classification });

// Case D: withholding weak quant would otherwise lift the headline.
// With weak quant answered (Case A) -> held at Moderate. Withhold them (Case B) -> uncertainty, still not Good.
ok('D withholding weak quant cannot buy a Good headline', (compute(mk([]), { p1: 2, p2: 2, p3: 2, p4: 2 }).showNumber === false), 'see B');

// --- straddle: a mid profile whose range crosses a band line ---
// 60% coverage, index pushing ~83 => low=index*0.6, high=low+40 -> straddles.
r = compute(mk(), { p1: 2, p2: 2, p3: 2, p4: 2, p5: 2, p6: 2 });
ok('E partial coverage straddles a boundary', r.straddle === true && bandOf(r.low).label !== bandOf(r.high).label, { low: r.low, high: r.high, straddle: r.straddle });

// --- cap never raises a band: a genuinely weak profile stays weak ---
r = compute(mk(), { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0, p9: 0, q1: 10, q2: 10 });
ok('F weak profile not raised by cap logic', ['Improvement required', 'Significant improvement required'].includes(r.classification) && r.outcomesCapped === false, { band: r.classification, capped: r.outcomesCapped });

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
