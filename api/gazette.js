// Serves the original gazette behind each Regulatory Update at /gazettes/<slug>.pdf.
// GET serves our stored copy, or redirects to the official one if none is stored.
// POST stores a copy, and accepts only the exact file whose sha256 is listed below,
// so it needs no key. The e-Gazette site refuses cloud servers, so the file is sent
// here from a browser, cut at the last %%EOF: e-Gazette appends a changing HTML page
// after the PDF, which would change the checksum. Files over 4.5 MB exceed Vercel's limit.
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { get, put } = require('@vercel/blob');

const GAZETTES = {
  'gujarat-uniform-model-first-statutes-2026': {
    url: 'https://egazette.gujarat.gov.in/ViewPdf2.aspx?docid=20260925111443685.pdf&cdbid=3867f42c1837cb2e37f5270c5d73509b&contentType=application/pdf',
    sha256: '6b91cabb25f2bedb98008077d2bcd322a0097773493baf4f2bb301c4ef3367db'
  }
};

module.exports = async function handler(req, res) {
  const q = new URL(req.url, 'https://unimarg.in').searchParams;
  const slug = (q.get('slug') || '').trim();
  const doc = Object.hasOwn(GAZETTES, slug) ? GAZETTES[slug] : null;
  if (!doc) { res.status(404).send('Not found'); return; }

  const key = 'gazettes/' + slug + '.pdf';

  if (req.method === 'POST') {
    const parts = [];
    for await (const c of req) parts.push(c);
    const pdf = Buffer.concat(parts);
    if (crypto.createHash('sha256').update(pdf).digest('hex') !== doc.sha256) { res.status(400).send('Not the listed file'); return; }
    await put(key, pdf, { access: 'private', contentType: 'application/pdf', allowOverwrite: true });
    res.status(200).send('Stored');
    return;
  }

  try {
    const hit = await get(key, { access: 'private' });
    if (hit && hit.statusCode === 200) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${q.has('download') ? 'attachment' : 'inline'}; filename="${slug}.pdf"`);
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
      Readable.fromWeb(hit.stream).pipe(res);
      return;
    }
  } catch (e) { console.error('gazette store read', slug, e.message); }

  // Never a dead link: fall back to the official copy.
  res.setHeader('Cache-Control', 'no-store');
  res.writeHead(302, { Location: doc.url });
  res.end();
};
