// UniMarg Institutional Readiness - scoring engine (Option B pilot).
// Deterministic, server-side only. Rules and weights are never sent to the browser.
// Derived from UniMarg_Option_B.xlsx (Rules, Data map). Version is stamped per rule file.
'use strict';

const BANDS = [
  { min: 85, key: 'strong', label: 'Strong' },
  { min: 70, key: 'good', label: 'Good' },
  { min: 55, key: 'moderate', label: 'Moderate' },
  { min: 40, key: 'improvement', label: 'Improvement required' },
  { min: -Infinity, key: 'significant', label: 'Significant improvement required' },
];
function bandOf(index) {
  if (index == null) return null;
  for (const b of BANDS) if (index >= b.min) return b;
  return BANDS[BANDS.length - 1];
}

// A single item's earned points for a given raw value. Returns null when not answered.
function earnedFor(item, value) {
  if (value === null || value === undefined || value === '') return null; // unknown
  const w = item.weight;
  if (item.inputType === 'stage') {
    const v = Number(value);
    if (![0, 1, 2].includes(v)) return { invalid: true };
    return { earned: (v / 2) * w, answered: true };
  }
  if (item.inputType === 'percent') {
    const v = Number(value);
    if (!isFinite(v) || v < 0) return { invalid: true };
    const share = Math.min(v / item.divisor, 1); // cap at full
    return { earned: share * w, answered: true };
  }
  if (item.inputType === 'ratio') { // SFR: students per faculty
    const v = Number(value);
    if (!isFinite(v) || v <= 0) return { invalid: true }; // zero/neg denominator -> review
    const credit = v > item.cutoff ? 0 : Math.min(1, item.target / v);
    return { earned: credit * w, answered: true };
  }
  return { invalid: true };
}

// Compute a framework result from a rule profile and an answers map {id: value}.
function compute(profile, answers) {
  answers = answers || {};
  const domains = {};
  let earned = 0, answeredWeight = 0, applicableWeight = 0;
  const invalids = [];
  for (const it of profile.items) {
    applicableWeight += it.weight;
    const g = it.group || it.domain;
    if (!domains[g]) domains[g] = { group: g, weight: 0, earned: 0, answeredWeight: 0, order: Object.keys(domains).length };
    domains[g].weight += it.weight;
    const r = earnedFor(it, answers[it.id]);
    if (r == null) continue;              // unanswered
    if (r.invalid) { invalids.push(it.id); continue; }
    earned += r.earned; answeredWeight += r.earned != null ? it.weight : 0;
    domains[g].earned += r.earned; domains[g].answeredWeight += it.weight;
  }
  const round = (x, n = 4) => Math.round(x * 10 ** n) / 10 ** n;
  const coverage = applicableWeight ? (100 * answeredWeight) / applicableWeight : 0;
  const index = answeredWeight ? (100 * earned) / answeredWeight : null;
  const low = applicableWeight ? (100 * earned) / applicableWeight : 0;
  const high = applicableWeight ? (100 * (earned + (applicableWeight - answeredWeight))) / applicableWeight : 0;

  // Release policy by coverage
  let release;
  if (coverage < 60) release = 'insufficient';
  else if (coverage < 80) release = 'observations';
  else if (coverage < 90) release = 'limited';
  else release = 'full';

  // A whole domain with no answered weight suppresses classification
  const missingDomain = Object.values(domains).some(d => d.weight > 0 && d.answeredWeight === 0);
  // Uncertainty straddle: do the bounds sit in different bands?
  const straddle = bandOf(low)?.key !== bandOf(high)?.key;

  let classification = bandOf(index);
  let showNumber = release === 'limited' || release === 'full';
  if (release === 'insufficient' || release === 'observations') { showNumber = false; }
  if (missingDomain) { classification = null; }
  // if bounds straddle a boundary, do not show a firm band (show range instead)
  const firmBand = showNumber && classification && !straddle && !missingDomain;

  // Priorities: answered shortfall by domain, descending, ties by domain order
  const priorities = Object.values(domains)
    .filter(d => d.answeredWeight > 0)
    .map(d => ({ group: d.group, gap: d.answeredWeight - d.earned, order: d.order,
                 readiness: d.answeredWeight ? (100 * d.earned) / d.answeredWeight : 0 }))
    .sort((a, b) => (b.gap - a.gap) || (a.order - b.order));
  const strengths = priorities.slice().sort((a, b) => (b.readiness - a.readiness) || (a.order - b.order));

  return {
    version: profile.version, framework: profile.framework, category: profile.category,
    earned: round(earned), answeredWeight: round(answeredWeight), applicableWeight: round(applicableWeight),
    coverage: round(coverage, 2), index: index == null ? null : round(index, 2),
    low: round(low, 2), high: round(high, 2),
    release, showNumber, firmBand, straddle, missingDomain, invalids,
    classification: classification ? classification.label : null,
    classificationKey: classification ? classification.key : null,
    domains: Object.values(domains).map(d => ({ group: d.group, readiness: round(d.answeredWeight ? 100 * d.earned / d.answeredWeight : 0, 1), answered: d.answeredWeight > 0 })),
    priorities: priorities.slice(0, 3).map(p => p.group),
    strengths: strengths.filter(s => s.readiness >= 70).slice(0, 3).map(s => s.group),
  };
}

module.exports = { compute, earnedFor, bandOf, BANDS };

// Eligibility gate: derive the most restrictive code (0 warning, 1 unresolved, 2 clear).
// Non-critical blanks are treated as not applicable and do not lower the code.
function computeGate(route, answers) {
  answers = answers || {};
  if (!route || !route.questions) return { code: 2, warnings: [], unresolved: [] };
  let code = 2; const warnings = [], unresolved = [];
  for (const q of route.questions) {
    const v = answers[q.id];
    const blank = (v === undefined || v === null || v === '' || v === 'unknown');
    let outcome; // 2 clear, 1 unresolved, 0 warning, or null = skip
    if (q.kind === 'bool') {
      if (blank) outcome = q.critical ? 1 : null;
      else { const yes = (v === true || v === 'yes' || v === 1 || v === '1');
             outcome = yes ? 2 : (q.critical ? 0 : 1); }
    } else { // min / max numeric
      if (blank || !isFinite(Number(v))) outcome = q.critical ? 1 : null;
      else { const n = Number(v);
             const okMin = q.kind === 'min' && n >= q.threshold;
             const okMax = q.kind === 'max' && n <= q.threshold;
             outcome = (okMin || okMax) ? 2 : (q.critical ? 0 : 1); }
    }
    if (outcome === null) continue;
    if (outcome === 0) warnings.push(q.label);
    else if (outcome === 1) unresolved.push(q.label);
    if (outcome < code) code = outcome;
  }
  return { code, warnings, unresolved, advisoryEligibility: !!route.advisoryEligibility };
}

module.exports.computeGate = computeGate;
