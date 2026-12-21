// Completeness precheck for the Readiness Check (Option B pilot).
// Returns ONLY weighted coverage and a coverage band per framework, computed
// server-side. It never returns scores, classifications or priority gaps, and
// it writes no lead. The client uses it to gate the contact step by coverage.
'use strict';
const fs = require('fs');
const path = require('path');
const { compute } = require('./_engine.js');

const RULES_DIR = path.join(__dirname, '_rules');
const RULE_CACHE = {};
function loadRule(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  if (RULE_CACHE[slug]) return RULE_CACHE[slug];
  const p = path.join(RULES_DIR, slug + '.json');
  if (!fs.existsSync(p)) return null;
  return (RULE_CACHE[slug] = JSON.parse(fs.readFileSync(p)));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = ''; for await (const c of req) raw += c;
  try { return JSON.parse(raw || '{}'); } catch (e) { return {}; }
}
const pretty = (s) => String(s).replace(/^\d+\s*/, '');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Method not allowed' }); return; }
  const d = await readBody(req);
  const selected = Array.isArray(d.profiles) ? d.profiles.slice(0, 6) : [];
  if (!selected.length) { res.status(400).json({ ok: false, error: 'No assessment selected.' }); return; }
  const answers = d.answers || {};
  const variants = d.variants || {};
  const out = [];
  for (const slug of selected) {
    const rule = loadRule(slug);
    if (!rule) { res.status(400).json({ ok: false, error: 'Unknown assessment.' }); return; }
    const s = compute(rule, answers[slug] || {}, variants[slug]);
    // release: insufficient (<60) | observations (60-<80) | limited (80-<90) | full (>=90)
    out.push({
      slug, framework: s.framework, category: s.category,
      coverage: s.coverage, band: s.release, proceed: s.release !== 'insufficient',
      missingDomains: s.domains.filter(x => !x.answered).map(x => pretty(x.group)),
    });
  }
  res.status(200).json({ ok: true, results: out, proceed: out.every(r => r.proceed) });
};
