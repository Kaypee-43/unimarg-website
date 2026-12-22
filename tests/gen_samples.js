// Round-4 sample generator. Every sample is produced through the REAL engine +
// present() + reportPayload() + renderPdf() - the same code path as production.
// No hand-constructed payloads. Fictional inputs only.
const fs = require('fs'), path = require('path');
const RD = __dirname + '/../api/_rules';
const { compute, computeGate } = require('../api/_engine.js');
const { present, reportPayload } = require('../api/assess.js');
const { renderPdf } = require('../api/report.js');
const GATES = JSON.parse(fs.readFileSync(path.join(RD, '_gates.json'))).routes;
const OUT = '/mnt/project-files/readiness-tool/round6/samples/';
fs.mkdirSync(OUT, { recursive: true });
const rule = (slug) => JSON.parse(fs.readFileSync(path.join(RD, slug + '.json')));

// Build fictional answers for a rule from per-inputType levels (0..1), with options.
// opts.skipQuant: leave quantitative items unanswered. opts.answerFrac: answer only the
// first fraction of items (for incomplete / boundary coverage).
function answersFor(r, { stage, quant, skipQuant = false, answerFrac = 1, stageMix = null, skipEvery = 0 } = {}) {
  const a = {}; const n = r.items.length; const limit = Math.ceil(n * answerFrac);
  let si = 0, sTotal = r.items.filter(x => x.inputType === 'stage').length;
  r.items.forEach((it, i) => {
    if (i >= limit) return;
    if (skipEvery && i > 0 && i % skipEvery === 0) return; // spread unanswered weight, no empty domain
    const isQuant = it.inputType !== 'stage';
    if (isQuant && skipQuant) return;
    if (it.inputType === 'stage') {
      if (stageMix != null) { a[it.id] = (si / sTotal) < stageMix ? 2 : 1; si++; }
      else a[it.id] = stage >= 0.75 ? 2 : stage >= 0.34 ? 1 : 0;
    }
    else if (it.inputType === 'percent') { a[it.id] = Math.round(quant * it.divisor * 100) / 100; }
    else if (it.inputType === 'count2') { a[it.id] = { n: Math.round(quant * 100), d: 100 }; }
    else if (it.inputType === 'placement') { const yr = () => ({ x: Math.round(quant * 90), y: 3, z: 2, n: 100 }); a[it.id] = { y1: yr(), y2: yr(), y3: yr() }; }
    else if (it.inputType === 'ratio') { a[it.id] = quant >= 0.99 ? it.target : Math.round(it.target / Math.max(0.05, quant) * 10) / 10; }
  });
  return a;
}

// Passing gate answers per route (fictional, satisfy the pre-conditions).
const GATEPASS = {
  'nba-mba': { g_batches: 3, g_sfr: 18, g_phd: 28, g_profs: true },
  'nba-eng-tier1': { g_batches: 4, g_approval: true, g_hod: true, g_sfr: 16, g_phd: 32, g_profs: true },
  'naac-university': { g_batches: true, g_recognition: true },
  'nirf-overall': { g_grad: 5, g_students: 2400 },
};

function one(slug, ans, gateAns, variant) {
  const r = rule(slug);
  const score = compute(r, ans, variant);
  const gate = computeGate(GATES[slug], gateAns || GATEPASS[slug] || {});
  return present(slug, score, gate);
}

const META = (institution, city, state) => ({ rid: 'UM-SAMPLE-' + Math.random().toString(36).slice(2, 7).toUpperCase(), date: '2026-12-22', institution, city, state });

async function build(file, meta, results) {
  const payload = reportPayload(meta, results);
  const bytes = await renderPdf(payload);
  fs.writeFileSync(path.join(OUT, file), Buffer.from(bytes));
  const r = results[0];
  console.log(file.padEnd(42), 'status=' + r.status, 'band=' + (r.band || '-'), 'idx=' + (r.showNumber ? r.index : '-'),
    'cov=' + r.coverage, 'range=' + Math.round(r.low) + '-' + Math.round(r.high),
    'qR=' + r.quantReadiness, 'pR=' + r.processReadiness, 'qCov=' + r.quantCoverage,
    (r.outcomesCapped ? '[CAPPED]' : ''), (r.quantInsufficient ? '[QUANT-INSUF]' : ''));
}

(async () => {
  // Round-5 acceptance set (A to G), all engine-produced.

  // A. Strong documentation and weak quantitative performance -> held at Moderate Readiness.
  await build('A_strong_docs_weak_quant.pdf', META('Meridian Management Institute', 'Vadodara', 'Gujarat'),
    [one('nba-mba', answersFor(rule('nba-mba'), { stage: 1, quant: 0.18 }))]);

  // B. Quantitative information completely unavailable -> Additional Information Required.
  await build('B_quant_unavailable.pdf', META('Brookdale University', 'Ahmedabad', 'Gujarat'),
    [one('naac-university', answersFor(rule('naac-university'), { stage: 1, quant: 1, skipQuant: true }))]);

  // C. Selective withholding of the weakest quantitative item. Answered-only quant looks
  //    acceptable (~58%), but the conservative lower bound (~50%) holds it at Moderate.
  const cAns = answersFor(rule('nba-mba'), { stage: 1, quant: 0.58 });
  delete cAns['12']; // withhold the placement indicator (the "weakest"), coverage ~87%
  await build('C_selective_withholding.pdf', META('Keystone Business School', 'Pune', 'Maharashtra'),
    [one('nba-mba', cAns)]);

  // D. Classification boundary uncertainty (range crosses a band line).
  await build('D_boundary_uncertainty.pdf', META('Fairfield University', 'Bhopal', 'Madhya Pradesh'),
    [one('naac-university', answersFor(rule('naac-university'), { stage: 1, quant: 1, stageMix: 0.62, skipEvery: 6 }))]);

  // E. Perfect performance with no genuine improvement areas.
  await build('E_perfect_no_improvement.pdf', META('Northgate Institute of Technology', 'Pune', 'Maharashtra'),
    [one('nirf-overall', answersFor(rule('nirf-overall'), { stage: 1, quant: 1 }))]);

  // F. Mixed strengths, weaknesses and missing information. Firm Good with three strengths,
  //    two genuine priorities (fewer than three, shown honestly) and one partially answered
  //    domain (Faculty: items 5 and 6 withheld) reported under further information.
  const fAns = { 1: 90, 2: 2, 3: 2, 4: 90, 7: 1, 8: 1, 9: 0, 10: 0, 11: 90, 12: 2, 13: 2, 14: 2, 15: 2, 16: 2, 17: 70, 18: 70, 19: 2, 20: 2, 21: 2, 22: 2, 23: 2, 24: 2, 25: 2 };
  await build('F_mixed.pdf', META('Riverside University', 'Nagpur', 'Maharashtra'),
    [one('naac-university', fAns)]);

  // G. Combined NAAC, NBA and NIRF (three independent assessments, no combined score).
  await build('G_combined.pdf', META('Greenfield University', 'Ahmedabad', 'Gujarat'), [
    one('naac-university', answersFor(rule('naac-university'), { stage: 1, quant: 0.9 })),
    one('nba-mba', answersFor(rule('nba-mba'), { stage: 1, quant: 0.18 })),
    one('nirf-overall', answersFor(rule('nirf-overall'), { stage: 0.4, quant: 1 })),
  ]);
})();
