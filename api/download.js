// Streams a gated PDF from the private Blob store, but only when the visitor
// holds a valid gate cookie. Without it, redirects back to the guide with
// ?unlock=<slug> so the page can reopen the form.
const { get } = require('@vercel/blob');
const { DOCS, verify, readCookie } = require('./_gate.js');

module.exports = async function handler(req, res) {
  const url = new URL(req.url, 'https://unimarg.in');
  const slug = (url.searchParams.get('slug') || '').trim();
  const doc = DOCS[slug];

  if (!doc) { res.status(404).send('Not found'); return; }

  const secret = process.env.GATE_SECRET;
  const ok = secret && verify(readCookie(req), secret);
  if (!ok) {
    res.writeHead(302, { Location: doc.guide + '?unlock=' + encodeURIComponent(slug) });
    res.end();
    return;
  }

  try {
    // Accept the file whether it was stored under docs/ or at the store root.
    let result = await get('docs/' + slug + '.pdf', { access: 'private' }).catch(() => null);
    if (!result || result.statusCode !== 200) {
      result = await get(slug + '.pdf', { access: 'private' }).catch(() => null);
    }
    if (!result || result.statusCode !== 200) { res.status(404).send('Not found'); return; }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store');
    const { Readable } = require('node:stream');
    Readable.fromWeb(result.stream).pipe(res);
  } catch (e) {
    res.status(404).send('Not found');
  }
};
