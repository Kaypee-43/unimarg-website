// Institutional Readiness Check - server-side assessment endpoint (Option B pilot).
// Computes all selected frameworks server-side, enforces the mandatory lead-capture
// gate, writes the lead to the existing BD CRM, then signs a result token so the
// dashboard and one-page PDF can be shown. Raw answers and weights never leave the server.
'use strict';
const fs = require('fs');
const path = require('path');
const { compute, computeGate, prettyDomain, bandOf } = require('./_engine.js');
const { sign } = require('./_gate.js');

const FUNCTION_ENDPOINT = 'https://zpbfztddhneymyvdnyav.supabase.co/functions/v1/bd-capture-lead';
const FORM_ENDPOINT = 'https://formspree.io/f/xgoglqyd';
const RULES_DIR = path.join(__dirname, '_rules');
const RESULT_TTL = 60 * 60 * 24 * 7; // 7 days

let GATES = null;
function gates() { if (!GATES) GATES = JSON.parse(fs.readFileSync(path.join(RULES_DIR, '_gates.json'))); return GATES; }
const RULE_CACHE = {};
function loadRule(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) return null; // allow-list by shape, prevents traversal
  if (RULE_CACHE[slug]) return RULE_CACHE[slug];
  const p = path.join(RULES_DIR, slug + '.json');
  if (!fs.existsSync(p)) return null;
  return (RULE_CACHE[slug] = JSON.parse(fs.readFileSync(p)));
}

const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const phoneOk = (v) => String(v).replace(/[^\d]/g, '').length >= 7;
const esc = (s) => String(s == null ? '' : s).slice(0, 300);

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = ''; for await (const c of req) raw += c;
  try { return JSON.parse(raw || '{}'); } catch (e) { return {}; }
}

// Decide what each framework is allowed to reveal, from the computed score + gate.
function present(slug, res, gate) {
  const potentialOf = (idx, release) => {
    if (release === 'insufficient') return 'Requires expert evaluation';
    if (idx == null) return 'Requires expert evaluation';
    if (idx < 55) return 'High improvement potential';
    if (idx < 75) return 'Moderate improvement potential';
    if (idx < 85) return 'Well positioned; focused refinement in a few areas';
    return 'Strong self-declared readiness; independent verification recommended';
  };
  const pretty = prettyDomain;
  const prettyDomains = res.domains.map(d => ({ group: pretty(d.group), readiness: d.readiness, answered: d.answered, coverage: d.coverage, judged: d.judged }));
  const topStrength = (res.strengths[0] ? pretty(res.strengths[0]) : null);
  const topPriority = (res.priorities[0] ? pretty(res.priorities[0]) : null);
  const out = {
    framework: res.framework, category: res.category, slug,
    coverage: res.coverage, release: res.release,
    domains: prettyDomains, priorities: res.priorities.map(pretty), strengths: res.strengths.map(pretty),
    needsInfo: (res.needsInfo || []).map(pretty), noImprovement: !!res.noImprovement,
    gateCode: gate.code, gateWarnings: gate.warnings, gateUnresolved: gate.unresolved,
    advisoryEligibility: !!gate.advisoryEligibility, versionNote: gate.versionNote || null,
    quantReadiness: res.quantReadiness, processReadiness: res.processReadiness, quantCoverage: res.quantCoverage,
    quantLow: res.quantLow, quantHigh: res.quantHigh,
    low: res.low, high: res.high,
    outcomesCapped: !!res.outcomesCapped, quantInsufficient: !!res.quantInsufficient, quantPending: !!res.quantPending, outcomesReadiness: res.outcomesReadiness,
    showNumber: false, band: null, index: null, status: '', potential: '', observation: '',
  };
  const obs = (s) => { out.observation = s; };
  const R = (v) => v == null ? null : Math.round(v); // display rounding, consistent with the bars
  if (gate.code === 0) { out.status = 'warning'; out.potential = 'Requires expert evaluation'; obs('Eligibility pre-conditions appear unmet; confirm these before a readiness view is meaningful.'); return out; }
  if (gate.code === 1) { out.status = 'review'; out.potential = potentialOf(res.index, res.release); obs('Eligibility could not be confirmed from the information given; a specialist review is the next step.'); return out; }
  // gate clear
  if (res.release === 'insufficient') { out.status = 'insufficient'; out.potential = 'Requires expert evaluation'; obs('Coverage is too low for a reliable indication; completing more fields will produce a fuller view.'); return out; }
  if (res.release === 'observations' || res.missingDomain) {
    out.status = 'observations'; out.potential = potentialOf(res.index, res.release);
    obs('This is a preliminary view; completing more fields will produce a scored result.'); return out;
  }
  // Not enough measurable information to determine a classification (uncertainty, not poor performance).
  if (res.quantInsufficient) {
    out.status = 'uncertain'; out.showNumber = false; out.band = null; out.index = null;
    out.potential = 'Classification Pending Further Information';
    obs('Process and documentation readiness are strong. Quantitative preparedness could not be determined because the measurable information provided covers only ' + (res.quantCoverage != null ? res.quantCoverage + '%' : 'a small part') + ' of the applicable quantitative indicators. Additional figures on admissions, faculty and outcomes are required to determine a classification.');
    return out;
  }
  // Documented processes ahead of weak measurable performance: classification held at Moderate.
  if (res.outcomesCapped) {
    out.status = 'scored'; out.showNumber = false; out.band = res.classification;
    out.index = null; out.limitedCoverage = res.release === 'limited';
    out.potential = 'Moderate Readiness';
    if (res.quantLow != null && res.quantReadiness != null && res.quantLow < res.quantReadiness - 0.5) {
      // Selective withholding: answered-only quant looks higher, but the conservative lower
      // bound (unanswered measurable items charged as zero) is what holds the classification.
      obs('Held at Moderate Readiness. Quantitative information provided reads ' + R(res.quantReadiness) + '%, but with the measurable indicators not provided counted as zero, conservative preparedness is as low as ' + R(res.quantLow) + '%, below the 55% threshold.');
    } else {
      obs('Held at Moderate Readiness: quantitative preparedness ' + (res.quantReadiness != null ? R(res.quantReadiness) + '%' : 'is low') + ' trails process and evidence preparedness ' + (res.processReadiness != null ? R(res.processReadiness) + '%' : 'markedly') + ', pending independent verification.');
    }
    return out;
  }
  // Measurable preparedness range crosses the 55% threshold: neither confirmed nor ruled out.
  if (res.quantPending) {
    out.status = 'uncertain'; out.showNumber = false; out.band = null; out.index = null;
    out.potential = 'Classification Pending Further Information';
    obs('Process and evidence readiness are strong; quantitative preparedness spans ' + (res.quantLow != null ? R(res.quantLow) + '%' : 'a lower bound') + ' to ' + (res.quantHigh != null ? R(res.quantHigh) + '%' : 'an upper bound') + ', crossing the 55% threshold, so a higher classification is not yet confirmed.');
    return out;
  }
  // The indicative range crosses a classification boundary.
  if (res.straddle) {
    out.status = 'range'; out.showNumber = false; out.band = null; out.index = null;
    out.rangeBands = [...new Set([bandOf(res.low).label, bandOf(res.high).label])];
    out.potential = 'Indicative Readiness Range';
    obs('On the information provided, the indicative readiness range spans ' + out.rangeBands.join(' to ') + '. A single classification is not stated while the range crosses a boundary; completing more fields will narrow it.');
    return out;
  }
  // limited or full coverage, firm band allowed
  out.status = 'scored'; out.showNumber = true; out.band = res.classification;
  out.index = res.index; out.limitedCoverage = res.release === 'limited';
  out.potential = potentialOf(res.index, res.release);
  // Tie-aware wording. Readiness is rounded to one decimal, consistent with the bars.
  const judgedStrengths = prettyDomains.filter(d => d.judged && d.readiness != null && d.readiness >= 70);
  const r1 = (v) => Math.round(v * 10) / 10;
  const maxR = judgedStrengths.length ? Math.max(...judgedStrengths.map(d => r1(d.readiness))) : null;
  const topTied = judgedStrengths.filter(d => r1(d.readiness) === maxR).map(d => d.group);
  const allPerfect = res.noImprovement && judgedStrengths.length > 0 && judgedStrengths.every(d => r1(d.readiness) >= 100);
  if (allPerfect) {
    obs('Your institution demonstrates consistently strong self-declared preparedness across all assessed parameters. Independent verification is recommended.');
  } else {
    const strengthClause = topTied.length >= 2 ? ('Your strongest areas, closely matched, are ' + topTied.slice(0, 3).join(', '))
      : (topStrength ? topStrength + ' is your strongest area' : 'Your reported areas are broadly even');
    const priClause = topPriority ? ', and ' + topPriority + ' is the clearest area to strengthen.'
      : (out.needsInfo.length ? ', and no area shows a demonstrated shortfall on the information provided.'
        : '; no clear improvement area stands out from the information provided.');
    obs(strengthClause + priClause);
  }
  return out;
}

function refNumber() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return 'UM-' + ymd + '-' + rand;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Method not allowed' }); return; }
  const secret = process.env.GATE_SECRET;
  if (!secret) { res.status(500).json({ ok: false, error: 'Server not configured' }); return; }

  const d = await readBody(req);
  if (d._gotcha) { res.status(200).json({ ok: true }); return; } // honeypot

  const selected = Array.isArray(d.profiles) ? d.profiles.slice(0, 6) : [];
  if (!selected.length) { res.status(400).json({ ok: false, error: 'No assessment selected.' }); return; }

  const c = d.contact || {};
  const name = esc(c.name).trim(), designation = esc(c.designation).trim();
  const institution = esc(c.institution).trim(), email = esc(c.email).trim();
  const mobile = esc(c.mobile).trim(), city = esc(c.city).trim(), state = esc(c.state).trim();
  if (!name) { res.status(400).json({ ok: false, error: 'Please enter your full name.' }); return; }
  if (!designation) { res.status(400).json({ ok: false, error: 'Please select your designation.' }); return; }
  if (!institution) { res.status(400).json({ ok: false, error: 'Please enter your institution name.' }); return; }
  if (!emailOk(email)) { res.status(400).json({ ok: false, error: 'Please enter a valid official email address.' }); return; }
  if (!phoneOk(mobile)) { res.status(400).json({ ok: false, error: 'Please enter a valid mobile number.' }); return; }
  if (c.contactConsent !== true) { res.status(400).json({ ok: false, error: 'Please agree to be contacted to view your results.' }); return; }

  // Compute every selected framework server-side.
  const answers = d.answers || {}, gateAnswers = d.gates || {}, variants = d.variants || {};
  const results = [];
  for (const slug of selected) {
    const rule = loadRule(slug);
    if (!rule) { res.status(400).json({ ok: false, error: 'Unknown assessment: ' + esc(slug) }); return; }
    const score = compute(rule, answers[slug] || {}, variants[slug]);
    const gate = computeGate(gates().routes[slug], gateAnswers[slug] || {});
    results.push(present(slug, score, gate));
  }

  const rid = refNumber();
  const dateStr = new Date().toISOString().slice(0, 10);
  const summary = results.map(r => r.framework + ' ' + r.category + ': ' +
    (r.status === 'scored' ? (r.band + (r.showNumber ? ' (' + r.index + '/100, coverage ' + r.coverage + '%)' : ''))
      : r.status === 'warning' ? 'Critical eligibility warning'
      : r.status === 'review' ? 'Eligibility review pending'
      : r.status === 'insufficient' ? 'Insufficient information'
      : 'Observations only (coverage ' + r.coverage + '%)')).join(' | ');

  // Lead payload (allowed, aggregate only; no raw answers, no exact deficits).
  const interest = 'Readiness Check: ' + results.map(r => r.framework + '/' + r.category).join(', ');
  const message = [
    'Ref ' + rid, 'Designation: ' + designation, 'City/State: ' + city + '/' + state,
    'Summary: ' + summary,
    'Priority areas: ' + results.flatMap(r => r.priorities).slice(0, 5).join('; '),
    'Target year: ' + esc(c.targetYear), 'Prep stage: ' + esc(c.prepStage),
    'Interested service: ' + esc(c.interestedService), 'Preferred time: ' + esc(c.preferredTime),
    'As-Is Study interest: ' + (c.asIsInterest ? 'Yes' : 'No'),
    'Marketing consent: ' + (c.marketingConsent ? 'Yes' : 'No'),
    'Consultation consent: ' + (c.consultConsent ? 'Yes' : 'No'),
  ].join(' | ');
  const a = d.attribution || {};

  // Test-mode isolation: only the production deployment writes to the live CRM
  // and sends email alerts. Preview and development deployments write an isolated
  // test record to Blob storage instead. This keys off the server-set VERCEL_ENV,
  // so a public user on production cannot activate it.
  const isProd = process.env.VERCEL_ENV === 'production';
  if (isProd) {
    fetch(FORM_ENDPOINT, { method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, organisation: institution, email, phone: mobile,
        topic: interest, message, _subject: 'Readiness Check lead: ' + institution }) }).catch(() => {});
    try {
      const r = await fetch(FUNCTION_ENDPOINT, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, org: institution, phone: mobile, email, interest, message,
          consent: true, utm_source: a.utm_source || '', utm_medium: a.utm_medium || '',
          utm_campaign: a.utm_campaign || '', utm_term: a.utm_term || '', utm_content: a.utm_content || '',
          gclid: a.gclid || '', landing_page: a.landing_page || '', referrer: a.referrer || '' }) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok || !out.ok) throw new Error('capture failed');
    } catch (e) {
      res.status(502).json({ ok: false, error: 'Something went wrong saving your details. Please email info@unimarg.in or call 079 3582 1805.' });
      return;
    }
  } else {
    try {
      const { put, list, del } = require('@vercel/blob');
      await put('test-leads/' + rid + '.json',
        JSON.stringify({ env: process.env.VERCEL_ENV || 'local', rid, when: new Date().toISOString(),
          name, designation, institution, email, mobile, city, state, interest, message }, null, 2),
        { access: 'private', contentType: 'application/json', addRandomSuffix: false });
      // Retention: preview test records expire after 7 days. Opportunistically purge
      // older ones on each write so the isolated store self-limits (technically enforced).
      const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
      const { blobs } = await list({ prefix: 'test-leads/' });
      const stale = (blobs || []).filter(b => new Date(b.uploadedAt).getTime() < cutoff).map(b => b.url);
      if (stale.length) await del(stale);
    } catch (e) { /* isolated store best-effort; never touch production */ }
  }

  const now = Math.floor(Date.now() / 1000);
  const payload = Object.assign(reportPayload({ rid, date: dateStr, institution, city, state }, results),
    { iat: now, exp: now + RESULT_TTL });
  const token = sign(payload, secret);
  res.setHeader('Set-Cookie', `um_result=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${RESULT_TTL}`);
  res.status(200).json({ ok: true, rid, date: dateStr, institution, results, token, test: !isProd });
};

// Build the signed-cookie / PDF payload from engine results. Shared by the handler
// and by the offline sample generator so both use one code path.
function reportPayload(meta, results) {
  return {
    rid: meta.rid, date: meta.date, institution: meta.institution, city: meta.city, state: meta.state,
    ver: 'Option B 0.1',
    frameworks: results.map(r => ({ fw: r.framework, cat: r.category, status: r.status,
      band: r.band, index: r.showNumber ? r.index : null, coverage: r.coverage,
      potential: r.potential, priorities: r.priorities, strengths: r.strengths,
      warnings: r.gateWarnings, limited: !!r.limitedCoverage, advisory: r.advisoryEligibility,
      versionNote: r.versionNote || null,
      capped: !!r.outcomesCapped, quantInsufficient: !!r.quantInsufficient, quantPending: !!r.quantPending,
      low: r.low, high: r.high, rangeBands: r.rangeBands || null,
      quantReadiness: r.quantReadiness, processReadiness: r.processReadiness, quantCoverage: r.quantCoverage,
      quantLow: r.quantLow, quantHigh: r.quantHigh,
      observation: r.observation || '',
      needsInfo: r.needsInfo || [], noImprovement: !!r.noImprovement,
      domains: (r.domains || []).filter(d => d.answered).slice(0, 6).map(d => ({ group: d.group, readiness: d.readiness, answered: d.answered, coverage: d.coverage, judged: d.judged })) })),
  };
}
module.exports.present = present;
module.exports.reportPayload = reportPayload;
