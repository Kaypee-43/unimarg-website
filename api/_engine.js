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
  if (item.inputType === 'count2') { // numerator/denominator counts -> capped share
    const rawN = value && value.n, rawD = value && value.d;
    if (rawN === null || rawN === undefined || rawN === '' ||
        rawD === null || rawD === undefined || rawD === '') return null; // incomplete -> unanswered
    const n = Number(rawN), d = Number(rawD);
    if (!isFinite(n) || !isFinite(d) || n < 0) return { invalid: true };
    if (d <= 0) return { invalid: true }; // zero/neg base -> review
    const share = Math.min(n / d, 1);
    return { earned: share * w, answered: true };
  }
  if (item.inputType === 'placement') { // NBA SAR 5.4.1: per-year (X+Y+1.2Z)/N for CAYm1..m3, averaged
    // Three-year form { y1:{x,y,z,n}, y2, y3 } or [ {..},{..},{..} ]; legacy single-year {x,y,z,n} still accepted.
    let years = null;
    if (Array.isArray(value)) years = value;
    else if (value && (value.y1 || value.y2 || value.y3)) years = [value.y1, value.y2, value.y3];
    else if (value && (value.x != null || value.y != null || value.z != null || value.n != null)) years = [value]; // legacy
    if (!years) return null;
    const complete = (yr) => yr && ['x', 'y', 'z', 'n'].every(k => yr[k] !== null && yr[k] !== undefined && yr[k] !== '');
    const threeYear = years.length >= 3;
    const use = threeYear ? years.slice(0, 3) : years;
    // Official three-year calculation requires all three years; do not substitute fewer.
    if (threeYear && !use.every(complete)) return null; // any year unavailable -> unanswered
    if (!threeYear && !use.some(complete)) return null;
    const idx = [];
    for (const yr of use) {
      if (!complete(yr)) continue;
      const x = Number(yr.x), y = Number(yr.y), z = Number(yr.z), n = Number(yr.n);
      if (![x, y, z, n].every(isFinite) || x < 0 || y < 0 || z < 0) return { invalid: true };
      if (n <= 0) return { invalid: true }; // zero/neg base -> review
      if (x + y + z > n) return { invalid: true }; // impossible total (more outcomes than admitted)
      idx.push(Math.min((x + y + 1.2 * z) / n, 1)); // entrepreneurs weighted 1.2 per SAR; annual index capped at 1
    }
    if (!idx.length) return null;
    const avg = idx.reduce((a, b) => a + b, 0) / idx.length; // SAR: average placement = (P1+P2+P3)/3
    return { earned: avg * w, answered: true };
  }
  if (item.inputType === 'ratio') { // SFR: students per faculty
    const v = Number(value);
    if (!isFinite(v) || v <= 0) return { invalid: true }; // zero/neg denominator -> review
    const credit = v > item.cutoff ? 0 : Math.min(1, item.target / v);
    return { earned: credit * w, answered: true };
  }
  return { invalid: true };
}

// Return a profile with institution-type variant overrides applied to item fields.
// Overrides may set any numeric field (weight, target, cutoff, divisor). Unknown/invalid
// variant value falls back to the profile's declared default, then to the base profile.
function applyVariant(profile, value) {
  const v = profile.variant;
  if (!v || !v.overrides) return profile;
  const key = (value && v.overrides[value]) ? value : (v.overrides[v.default] ? v.default : null);
  if (!key) return profile;
  const ov = v.overrides[key];
  const items = profile.items.map(it => {
    const o = ov[it.id] || ov[String(it.id)];
    return o ? Object.assign({}, it, o) : it;
  });
  return Object.assign({}, profile, { items, activeVariant: key });
}

// Compute a framework result from a rule profile and an answers map {id: value}.
// Pass variantValue to select an institution-type variant when the profile declares one.
function compute(profile, answers, variantValue) {
  profile = applyVariant(profile, variantValue);
  answers = answers || {};
  const domains = {};
  let earned = 0, answeredWeight = 0, applicableWeight = 0;
  // Two preparedness tracks: quantitative/measurable (non-stage items) and
  // process/evidence (stage items). Kept separate so a strong documentation
  // score cannot stand in for weak or thin measurable data.
  let quantEarned = 0, quantAnswered = 0, quantApplicable = 0;
  let procEarned = 0, procAnswered = 0;
  const invalids = [];
  for (const it of profile.items) {
    applicableWeight += it.weight;
    const isQuant = it.inputType !== 'stage';
    if (isQuant) quantApplicable += it.weight;
    const g = it.group || it.domain;
    if (!domains[g]) domains[g] = { group: g, weight: 0, earned: 0, answeredWeight: 0, order: Object.keys(domains).length };
    domains[g].weight += it.weight;
    const r = earnedFor(it, answers[it.id]);
    if (r == null) continue;              // unanswered
    if (r.invalid) { invalids.push(it.id); continue; }
    earned += r.earned; answeredWeight += r.earned != null ? it.weight : 0;
    domains[g].earned += r.earned; domains[g].answeredWeight += it.weight;
    if (isQuant) { quantEarned += r.earned; quantAnswered += it.weight; }
    else { procEarned += r.earned; procAnswered += it.weight; }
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

  // Separate preparedness readings (0..100), reported independently.
  const quantReadiness = quantAnswered ? round(100 * quantEarned / quantAnswered, 1) : null; // answered-only point estimate
  const processReadiness = procAnswered ? round(100 * procEarned / procAnswered, 1) : null;  // documentation/process
  // Quantitative coverage: answered applicable quantitative weight over TOTAL applicable
  // quantitative weight (not over overall answered weight). A thin measurable base must
  // not be read as confirmed performance either way.
  // Raw (unrounded) ratios drive the threshold decisions, so a value like 79.99% is not
  // rounded up to 80% and across a boundary. Rounded copies are returned for display only.
  const quantCoverageRaw = quantApplicable ? (100 * quantAnswered / quantApplicable) : null;
  const quantLowRaw = quantApplicable ? (100 * quantEarned / quantApplicable) : null;
  const quantCoverage = quantCoverageRaw == null ? null : round(quantCoverageRaw, 1);
  // Conservative quantitative-preparedness bounds over the FULL applicable quantitative
  // weight, independent of overall readiness. Lower bound counts every unanswered
  // quantitative item as zero; upper bound counts it as full. These close the selective-
  // withholding loophole: dropping the weakest measurable items raises the answered-only
  // point estimate but cannot raise the conservative lower bound, which still charges the
  // withheld weight as zero.
  const quantLow = quantLowRaw == null ? null : round(quantLowRaw, 1);
  const quantHighRaw = quantApplicable ? (100 * (quantEarned + (quantApplicable - quantAnswered)) / quantApplicable) : null;
  const quantHigh = quantHighRaw == null ? null : round(quantHighRaw, 1);
  const OUTCOMES_WEAK = 55;      // provisional UniMarg pilot threshold (documented)
  const QUANT_COV_MIN = 80;      // measurable coverage required to confirm a Good/Strong headline
  const MOD = BANDS.find(b => b.key === 'moderate'); // 55..<70

  // Guardrails apply only to a would-be Good/Strong headline (min >= 70): they can only
  // hold or suppress it, never raise a lower band. Missing measurable data is treated as
  // uncertainty, never as confirmed poor performance. Both the conservative lower bound
  // (unanswered measurable items charged as zero) and the upper bound (charged as full)
  // are tested against the 55% threshold.
  let outcomesCapped = false, quantInsufficient = false, quantPending = false;
  if (classification && classification.min >= 70 && quantApplicable > 0) {
    if (quantCoverageRaw != null && quantCoverageRaw < QUANT_COV_MIN) {
      quantInsufficient = true; showNumber = false; // not enough measurable data to confirm
    } else if (quantHighRaw != null && quantHighRaw < OUTCOMES_WEAK) {
      // Even crediting every unanswered measurable item in full, preparedness stays below
      // the weak threshold: the range lies entirely under 55%. Hold at Moderate.
      classification = MOD; outcomesCapped = true; showNumber = false;
    } else if (quantLowRaw != null && quantLowRaw >= OUTCOMES_WEAK) {
      // Even charging every unanswered measurable item as zero, preparedness is at or above
      // the threshold: the higher classification is supported. Permit it (other safeguards still apply).
    } else {
      // The range crosses 55% (quantLow < 55 <= quantHigh). The information provided neither
      // confirms nor rules out the higher classification; withholding weak items cannot buy one.
      quantPending = true; showNumber = false;
    }
  }
  const outcomesReadiness = quantReadiness; // back-compat alias

  // if bounds straddle a boundary, do not show a firm band (show range instead)
  const firmBand = showNumber && classification && !straddle && !missingDomain;

  // Domain classification. Each domain lands in exactly one of: strength, improvement
  // area, or "needs further information". A domain is judged on performance only when it
  // is answered to at least DOMAIN_INFO_MIN coverage; below that, its low or high reading
  // is not trustworthy and it is reported as missing information, never as a weakness.
  // A domain at or above DOMAIN_STRONG readiness is a strength and can never be a weakness.
  const DOMAIN_INFO_MIN = 60;  // answered coverage needed before a domain's performance is judged
  const DOMAIN_STRONG = 70;    // Good or better = a genuine strength (not an improvement area)
  const dom = Object.values(domains).filter(d => d.weight > 0).map(d => {
    const dc = d.weight ? (100 * d.answeredWeight) / d.weight : 0;
    const readiness = d.answeredWeight ? (100 * d.earned) / d.answeredWeight : null;
    return { group: d.group, order: d.order, answeredWeight: d.answeredWeight, weight: d.weight,
      coverage: round(dc, 1), readiness: readiness == null ? null : round(readiness, 1),
      gap: d.answeredWeight - d.earned };
  });
  const judgeable = dom.filter(d => d.answeredWeight > 0 && d.coverage >= DOMAIN_INFO_MIN && d.readiness != null);
  const needsInfoDoms = dom.filter(d => d.answeredWeight === 0 || d.coverage < DOMAIN_INFO_MIN);
  const strengthDoms = judgeable.filter(d => d.readiness >= DOMAIN_STRONG)
    .sort((a, b) => (b.readiness - a.readiness) || (a.order - b.order));
  const improvementDoms = judgeable.filter(d => d.readiness < DOMAIN_STRONG)
    .sort((a, b) => (b.gap - a.gap) || (a.order - b.order)); // biggest demonstrated shortfall first
  const priorities = improvementDoms;
  const strengths = strengthDoms;

  return {
    version: profile.version, framework: profile.framework, category: profile.category,
    variant: profile.activeVariant || null,
    earned: round(earned), answeredWeight: round(answeredWeight), applicableWeight: round(applicableWeight),
    coverage: round(coverage, 2), index: index == null ? null : round(index, 2),
    low: round(low, 2), high: round(high, 2),
    release, showNumber, firmBand, straddle, missingDomain, invalids,
    outcomesReadiness, outcomesCapped, quantInsufficient, quantPending,
    quantReadiness, processReadiness, quantCoverage, quantLow, quantHigh,
    classification: classification ? classification.label : null,
    classificationKey: classification ? classification.key : null,
    domains: dom.map(d => ({ group: d.group, readiness: d.readiness == null ? 0 : d.readiness,
      answered: d.answeredWeight > 0, coverage: d.coverage,
      judged: d.answeredWeight > 0 && d.coverage >= DOMAIN_INFO_MIN })),
    priorities: priorities.slice(0, 3).map(p => p.group),
    strengths: strengths.slice(0, 3).map(s => s.group),
    needsInfo: needsInfoDoms.slice(0, 4).map(d => d.group),
    noImprovement: improvementDoms.length === 0,
  };
}

// Visitor-facing domain names. Strips the leading sort number, then maps terse
// internal labels to clear descriptions for the dashboard and PDF. Does not disclose
// any criterion-level detail; these are broad area names only.
const DOMAIN_NAMES = {
  'Mission': 'Vision and Mission', 'Governance': 'Governance and Management',
  'Outcomes': 'Programme Outcomes', 'Curriculum': 'Curriculum and Delivery',
  'Teaching': 'Teaching and Learning', 'Assessment': 'Assessment and Evaluation',
  'Students': 'Student Progression', 'Faculty': 'Faculty Strength and Quality',
  'Contributions': 'Faculty Research and Contributions', 'Connections': 'Industry and International Linkages',
  'Engagement': 'Industry and Community Engagement', 'Facilities': 'Facilities and Resources',
  'Infrastructure': 'Infrastructure and Resources', 'Finance': 'Financial Management',
  'Sustainability': 'Financial Sustainability', 'Alumni': 'Alumni Engagement',
  'Improvement': 'Continuous Improvement', 'Research': 'Research and Professional Practice',
};
function prettyDomain(name) {
  const bare = String(name).replace(/^\d+\s*/, '').replace(/&/g, 'and').trim();
  return DOMAIN_NAMES[bare] || bare;
}

module.exports = { compute, applyVariant, earnedFor, bandOf, BANDS, prettyDomain };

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
  // A route may carry a pre-qualifier source-version caveat. While the applicable edition
  // or effective date is not confirmed against the official authority, definitive
  // eligibility is not asserted: the caveat is surfaced as "manual verification required".
  return { code, warnings, unresolved, advisoryEligibility: !!route.advisoryEligibility,
    versionNote: route.versionNote || null };
}

module.exports.computeGate = computeGate;
