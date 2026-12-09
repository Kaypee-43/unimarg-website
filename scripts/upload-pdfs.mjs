// One-time migration: copy the 10 guide PDFs into the private Blob store.
//
// Run this ONCE, BEFORE merging the gate PR, while the files are still live at
// https://unimarg.in/docs/*.pdf. It fetches each from the live site and stores
// it privately at docs/<name>.pdf, the pathname the download function reads.
//
//   npm install
//   export BLOB_READ_WRITE_TOKEN="vercel_blob_rw_..."   # from the Vercel Blob store
//   node scripts/upload-pdfs.mjs
//
// After it finishes, merge the PR. (To copy from a different origin, set
// SOURCE_BASE, e.g. SOURCE_BASE=https://unimarg.in)
import { put } from '@vercel/blob';

const SOURCE_BASE = process.env.SOURCE_BASE || 'https://unimarg.in';

const FILES = [
  'rajasthan-private-university-guidelines-2007',
  'rajasthan-private-universities-repeal-act-2007',
  'chhattisgarh-private-universities-act-2005',
  'chhattisgarh-private-universities-amendment-bill-2026',
  'mp-private-university-act-2007',
  'mp-private-university-amendment-act-2026',
  'mp-private-university-rules-amendment-2026',
  'gujarat-private-universities-act-2009',
  'gujarat-private-universities-rules-2020',
  'gujarat-private-universities-amendment-rules-2026'
];

const token = process.env.BLOB_READ_WRITE_TOKEN;
if (!token) {
  console.error('Set BLOB_READ_WRITE_TOKEN (from the Vercel Blob store) before running.');
  process.exit(1);
}

let done = 0;
for (const name of FILES) {
  const src = `${SOURCE_BASE}/docs/${name}.pdf`;
  const res = await fetch(src);
  if (!res.ok) {
    console.error(`FAILED to fetch ${src} (HTTP ${res.status}). Run this before merging, while the files are still live.`);
    process.exit(1);
  }
  const data = Buffer.from(await res.arrayBuffer());
  const { url } = await put(`docs/${name}.pdf`, data, {
    access: 'private',
    token,
    contentType: 'application/pdf',
    allowOverwrite: true
  });
  done++;
  console.log(`[${done}/${FILES.length}] uploaded docs/${name}.pdf  (${(data.length / 1024 / 1024).toFixed(1)} MB)`);
}

console.log(`\nDone. ${done} files are now private in Blob. You can merge the gate PR.`);
