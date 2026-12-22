// Scheduled retention cleanup for the isolated preview/test lead store.
// Runs daily via the Vercel cron declared in vercel.json. This is the technically
// enforced counterpart to the opportunistic purge in assess.js: even with no new
// preview submissions, test records are removed once they pass the 7-day window.
// It only ever touches the isolated test-leads/ Blob prefix, never production data.
const RETENTION_DAYS = 7;

module.exports = async function handler(req, res) {
  // Only the platform scheduler (or an operator holding CRON_SECRET) may run this.
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== 'Bearer ' + secret) {
    res.status(401).json({ ok: false, error: 'Unauthorised' });
    return;
  }
  try {
    const { list, del } = require('@vercel/blob');
    const cutoff = Date.now() - RETENTION_DAYS * 24 * 3600 * 1000;
    let purged = 0, scanned = 0, cursor;
    do {
      const { blobs, cursor: next } = await list({ prefix: 'test-leads/', cursor });
      scanned += (blobs || []).length;
      const stale = (blobs || []).filter(b => new Date(b.uploadedAt).getTime() < cutoff).map(b => b.url);
      if (stale.length) { await del(stale); purged += stale.length; }
      cursor = next;
    } while (cursor);
    res.status(200).json({ ok: true, scanned, purged, retentionDays: RETENTION_DAYS });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'cleanup skipped', detail: String(e && e.message || e) });
  }
};
