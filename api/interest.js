// Captures a post-result conversion intent (As-Is Study / consultation / discuss)
// without re-collecting contact details. The visitor is already a saved lead;
// this references their reference number from the signed um_result cookie and
// alerts the team. No new personal data is collected here.
'use strict';
const { read } = require('./_gate.js');
const FORM_ENDPOINT = 'https://formspree.io/f/xgoglqyd';
const LABELS = { asis: 'Request a detailed As-Is Study', consult: 'Schedule an expert consultation', discuss: 'Discuss my assessment' };

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = ''; for await (const c of req) raw += c;
  try { return JSON.parse(raw || '{}'); } catch (e) { return {}; }
}
function cookieVal(req) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map(s => s.trim()).find(s => s.startsWith('um_result='));
  return hit ? hit.slice('um_result='.length) : '';
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Method not allowed' }); return; }
  const secret = process.env.GATE_SECRET;
  if (!secret) { res.status(500).json({ ok: false, error: 'Server not configured' }); return; }
  const p = read(cookieVal(req), secret);
  if (!p) { res.status(403).json({ ok: false, error: 'Please complete an assessment first.' }); return; }
  const d = await readBody(req);
  const kind = LABELS[d.interest] ? d.interest : 'discuss';
  const subject = 'Readiness Check interest: ' + LABELS[kind] + ' (' + p.rid + ')';
  const message = ['Existing lead follow-up', 'Ref ' + p.rid, 'Institution: ' + p.institution,
    'Interest: ' + LABELS[kind], 'Assessments: ' + (p.frameworks || []).map(f => f.fw + '/' + f.cat).join(', ')].join(' | ');
  if (process.env.VERCEL_ENV === 'production') {
    try {
      await fetch(FORM_ENDPOINT, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: p.institution, email: 'info@unimarg.in', topic: LABELS[kind], message, _subject: subject }) });
    } catch (e) { /* best effort */ }
  }
  res.status(200).json({ ok: true, test: process.env.VERCEL_ENV !== 'production' });
};
