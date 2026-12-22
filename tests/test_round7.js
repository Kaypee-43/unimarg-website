// Round-7 wording checks: the proprietary 55% threshold must not appear in any
// public-facing observation, and uncertain quantitative performance must use the
// exact approved sentence. The internal thresholds are unchanged (asserted elsewhere).
const { compute } = require('../api/_engine.js');
const { present } = require('../api/assess.js');
let pass = 0, fail = 0;
function ok(name, cond, got) { if (cond) { pass++; } else { fail++; console.log('FAIL ' + name + '  got=' + JSON.stringify(got)); } }

const P = (items) => ({ version: 't', framework: 'T', category: 'T', items });
const stage = (id, w, g = 'Process') => ({ id, group: g, inputType: 'stage', weight: w });
const pct = (id, w, g = 'Measured') => ({ id, group: g, inputType: 'percent', divisor: 100, weight: w });
const qProfile = P([ stage('p', 80), pct('q1', 4), pct('q2', 4), pct('q3', 4), pct('q4', 4), pct('q5', 4) ]);
const gate = { code: 2, warnings: [], unresolved: [] };
const obsOf = (ans) => present('naac', compute(qProfile, ans), gate).observation;

const UNCERTAIN = 'Process and documentation readiness appear strong. However, the available quantitative information is insufficient to confirm a higher readiness classification.';

const capped = obsOf({ p: 2, q1: 40, q2: 40, q3: 40, q4: 40, q5: 40 });   // upper bound below threshold
const pending = obsOf({ p: 2, q1: 60, q2: 60, q3: 60, q4: 60 });           // range crosses threshold
const insuf = obsOf({ p: 2, q1: 60 });                                      // coverage below requirement

ok('7a uncertain pending uses the exact approved sentence', pending === UNCERTAIN, pending);
ok('7b insufficient coverage uses the exact approved sentence', insuf === UNCERTAIN, insuf);
ok('7c capped observation holds at Moderate Readiness', /Held at Moderate Readiness/.test(capped), capped);
ok('7d no public observation mentions 55', ![capped, pending, insuf].some(s => /55/.test(s)), { capped, pending, insuf });

// The internal threshold is retained: the capped case is still held (showNumber false, Moderate).
const capRes = compute(qProfile, { p: 2, q1: 40, q2: 40, q3: 40, q4: 40, q5: 40 });
ok('7e internal cap logic unchanged (held at Moderate, number withheld)', capRes.outcomesCapped === true && capRes.classification === 'Moderate' && capRes.showNumber === false, { cap: capRes.outcomesCapped, c: capRes.classification, show: capRes.showNumber });

console.log('round7: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
