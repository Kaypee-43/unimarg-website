// Serves the original gazette behind each Regulatory Update at /gazettes/<slug>.pdf.
// First request: fetch from the official site, check it, keep a copy in Blob.
// Later requests: served from our copy. Runs in Mumbai (see vercel.json) because
// the Gujarat e-Gazette site resets connections from outside India.
// New update: add one line here. No manual download or upload.
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { get, put } = require('@vercel/blob');

const GAZETTES = {
  'gujarat-uniform-model-first-statutes-2026': {
    url: 'https://egazette.gujarat.gov.in/ViewPdf2.aspx?docid=20260925111443685.pdf&cdbid=3867f42c1837cb2e37f5270c5d73509b&contentType=application/pdf',
    sha256: 'bce66587dd79dfaf9c341b55d6d2d978114f25a3ba14118819296b5396ff92ec'
  }
};

module.exports = async function handler(req, res) {
  const q = new URL(req.url, 'https://unimarg.in').searchParams;
  const slug = (q.get('slug') || '').trim();
  const doc = Object.hasOwn(GAZETTES, slug) ? GAZETTES[slug] : null;
  if (!doc) { res.status(404).send('Not found'); return; }

  const key = 'gazettes/' + slug + '.pdf';
  const send = (body, from) => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${q.has('download') ? 'attachment' : 'inline'}; filename="${slug}.pdf"`);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000');
    res.setHeader('X-Gazette-Source', from);
    body.pipe(res);
  };

  try {
    const hit = await get(key, { access: 'private' });
    if (hit && hit.statusCode === 200) { send(Readable.fromWeb(hit.stream), 'stored'); return; }
  } catch (e) { console.error('gazette store read', slug, e.message); }

  try {
    const r = await fetch(doc.url, { signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const pdf = Buffer.from(await r.arrayBuffer());
    const sha = crypto.createHash('sha256').update(pdf).digest('hex');
    if (sha !== doc.sha256) throw new Error('checksum mismatch ' + sha);
    await put(key, pdf, { access: 'private', contentType: 'application/pdf', allowOverwrite: true })
      .catch((e) => console.error('gazette store write', slug, e.message));
    send(Readable.from([pdf]), 'official');
  } catch (e) {
    // Never a dead link: fall back to the official copy.
    console.error('gazette fetch', slug, e.message, e.cause && e.cause.code);
    res.setHeader('Cache-Control', 'no-store');
    res.writeHead(302, { Location: doc.url });
    res.end();
  }
};
