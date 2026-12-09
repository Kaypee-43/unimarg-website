// Captures a gated-download lead, forwards it to the existing pipeline
// (Supabase BD CRM + Formspree email alert), then sets the signed gate cookie.
// Only on a successful CRM write do we grant the cookie, so no file is released
// without a captured lead.
const { issueCookie, DOCS } = require('./_gate.js');

const FUNCTION_ENDPOINT = 'https://zpbfztddhneymyvdnyav.supabase.co/functions/v1/bd-capture-lead';
const FORM_ENDPOINT     = 'https://formspree.io/f/xgoglqyd';

const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const phoneOk = (v) => String(v).replace(/[^\d]/g, '').length >= 7;

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try { return JSON.parse(raw || '{}'); } catch (e) { return {}; }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Method not allowed' }); return; }

  const secret = process.env.GATE_SECRET;
  if (!secret) { res.status(500).json({ ok: false, error: 'Server not configured' }); return; }

  const d = await readBody(req);
  if (d._gotcha) { res.status(200).json({ ok: true }); return; } // honeypot: silently accept

  const name  = String(d.name || '').trim();
  const org   = String(d.org || '').trim();
  const phone = String(d.phone || '').trim();
  const email = String(d.email || '').trim();
  const slug  = String(d.slug || '').trim();
  const topic = DOCS[slug] ? ('Knowledge Centre download: ' + slug) : 'Knowledge Centre download';

  if (!name)            { res.status(400).json({ ok: false, error: 'Please enter your name.' }); return; }
  if (!org)             { res.status(400).json({ ok: false, error: 'Please enter your organisation or institution.' }); return; }
  if (!phoneOk(phone))  { res.status(400).json({ ok: false, error: 'Please enter a valid phone number.' }); return; }
  if (!emailOk(email))  { res.status(400).json({ ok: false, error: 'Please enter a valid email address.' }); return; }
  if (d.consent !== true) { res.status(400).json({ ok: false, error: 'Please agree to be contacted.' }); return; }

  const a = d.attribution || {};

  // Email alert (best-effort): keeps the inbox notification even if the CRM call fails.
  fetch(FORM_ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, organisation: org, email, phone, topic, _subject: 'Guide download: ' + slug })
  }).catch(() => {});

  // Primary: write the lead into the BD CRM. Grant the cookie only if this succeeds.
  try {
    const r = await fetch(FUNCTION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name, org, phone, email, interest: topic, message: '', consent: true,
        utm_source: a.utm_source || '', utm_medium: a.utm_medium || '',
        utm_campaign: a.utm_campaign || '', utm_term: a.utm_term || '',
        utm_content: a.utm_content || '', gclid: a.gclid || '',
        landing_page: a.landing_page || '', referrer: a.referrer || ''
      })
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.ok) throw new Error('capture failed');
  } catch (e) {
    res.status(502).json({ ok: false, error: 'Something went wrong. Please email info@unimarg.in or call 079 3582 1805.' });
    return;
  }

  res.setHeader('Set-Cookie', issueCookie(secret));
  res.status(200).json({ ok: true });
};
