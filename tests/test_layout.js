// Round-6 PDF layout checks. Renders representative payloads through the real engine +
// present() + reportPayload() + renderPdf(), and asserts no content overlaps the fixed
// CTA band (renderPdf reports layout.overflow and the clearance gap).
const fs = require('fs'), path = require('path');
const RD = path.join(__dirname, '..', 'api', '_rules');
const { compute, computeGate } = require('../api/_engine.js');
const { present, reportPayload } = require('../api/assess.js');
const { renderPdf } = require('../api/report.js');
const GATES = JSON.parse(fs.readFileSync(path.join(RD, '_gates.json'))).routes;
const rule = (slug) => JSON.parse(fs.readFileSync(path.join(RD, slug + '.json')));
let pass = 0, fail = 0;
function ok(name, cond, got) { if (cond) pass++; else { fail++; console.log('FAIL ' + name + '  got=' + JSON.stringify(got)); } }

const GATEPASS = {
  'nba-mba': { g_batches: 3, g_sfr: 18, g_phd: 28, g_profs: true },
  'naac-university': { g_batches: true, g_recognition: true },
  'nirf-overall': { g_grad: 5, g_students: 2400 },
};
// Build answers that exercise each inputType at levels, with options.
function answersFor(r, { stage = 1, quant = 0.9, skipQuant = false, placeThreeYr = true } = {}) {
  const a = {};
  r.items.forEach((it) => {
    if (it.inputType === 'stage') a[it.id] = stage >= 0.75 ? 2 : stage >= 0.34 ? 1 : 0;
    else if (skipQuant) return;
    else if (it.inputType === 'percent') a[it.id] = Math.round(quant * it.divisor * 100) / 100;
    else if (it.inputType === 'count2') a[it.id] = { n: Math.round(quant * 100), d: 100 };
    else if (it.inputType === 'placement') { const y = () => ({ x: Math.round(quant * 80), y: 3, z: 2, n: 100 }); a[it.id] = placeThreeYr ? { y1: y(), y2: y(), y3: y() } : y(); }
    else if (it.inputType === 'ratio') a[it.id] = quant >= 0.99 ? it.target : Math.round(it.target / Math.max(0.05, quant) * 10) / 10;
  });
  return a;
}
function one(slug, ans, gateAns) {
  const r = rule(slug);
  return present(slug, compute(r, ans), computeGate(GATES[slug], gateAns || GATEPASS[slug] || {}));
}
const META = (institution) => ({ rid: 'UM-LAYOUT', date: '2026-12-22', institution, city: 'Ahmedabad', state: 'Gujarat' });

async function check(name, meta, results) {
  const { layout } = await renderPdf(reportPayload(meta, results), { collect: true });
  ok(name + ' (no CTA overlap, gap ' + Math.round(layout.minContentY - layout.ctaTop) + 'px)', layout.overflow === false, layout);
}

(async () => {
  // Strong documentation, weak quant -> capped, preparedness + observation (the A/C overlap case).
  await check('A capped strong-docs weak-quant', META('Meridian Management Institute'),
    [one('nba-mba', answersFor(rule('nba-mba'), { stage: 1, quant: 0.18 }))]);
  // Selective withholding (placement item withheld) -> pending/capped with preparedness + observation.
  const cAns = answersFor(rule('nba-mba'), { stage: 1, quant: 0.58 }); delete cAns['12'];
  await check('C selective withholding', META('Keystone Business School'), [one('nba-mba', cAns)]);
  // Quant unavailable -> uncertain panel.
  await check('B quant unavailable', META('Brookdale University'),
    [one('naac-university', answersFor(rule('naac-university'), { stage: 1, skipQuant: true }))]);
  // Perfect -> Strong, observation.
  await check('E perfect', META('Northgate Institute of Technology'),
    [one('nirf-overall', answersFor(rule('nirf-overall'), { stage: 1, quant: 1 }))]);
  // Long institution name + eligibility caveat stress on a single MBA card.
  await check('long name + MBA caveat', META('The International Institute of Management, Technology, Research and Advanced Professional Studies'),
    [one('nba-mba', answersFor(rule('nba-mba'), { stage: 1, quant: 0.9 }))]);
  // Combined three frameworks with disclosures.
  await check('G combined three frameworks', META('Greenfield University'), [
    one('naac-university', answersFor(rule('naac-university'), { stage: 1, quant: 0.9 })),
    one('nba-mba', answersFor(rule('nba-mba'), { stage: 1, quant: 0.18 })),
    one('nirf-overall', answersFor(rule('nirf-overall'), { stage: 0.4, quant: 1 })),
  ]);
  // Combined four frameworks (max cards).
  await check('combined four frameworks', META('Four Framework University'), [
    one('naac-university', answersFor(rule('naac-university'), { stage: 1, quant: 0.9 })),
    one('nba-mba', answersFor(rule('nba-mba'), { stage: 1, quant: 0.18 })),
    one('nirf-overall', answersFor(rule('nirf-overall'), { stage: 0.4, quant: 1 })),
    one('naac-university', answersFor(rule('naac-university'), { stage: 0.5, quant: 0.5 })),
  ]);

  console.log('test_layout: ' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
