// One-page A4 "UniMarg Institutional Readiness Snapshot" PDF (Option B pilot).
// Rendered server-side from the signed result token (um_result). No external API.
'use strict';
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { read, readCookie } = require('./_gate.js');

const BLUE = rgb(0.094, 0.624, 0.855);   // #189FDA
const BLUED = rgb(0.059, 0.494, 0.698);  // #0F7EB2
const GOLD = rgb(0.949, 0.757, 0.055);   // #F2C10E
const INK = rgb(0.11, 0.13, 0.16);
const MUT = rgb(0.42, 0.46, 0.52);
const LINE = rgb(0.85, 0.88, 0.91);

function wrap(text, font, size, maxW) {
  const words = String(text).split(/\s+/); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (font.widthOfTextAtSize(t, size) > maxW && cur) { lines.push(cur); cur = w; }
    else cur = t;
  }
  if (cur) lines.push(cur); return lines;
}

async function renderPdf(p) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const H = 841.89, Wd = 595.28, M = 42;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = H - M;
  const text = (s, x, yy, sz, f = font, col = INK) => page.drawText(String(s), { x, y: yy, size: sz, font: f, color: col });

  // Header
  try {
    const logo = await doc.embedPng(fs.readFileSync(path.join(__dirname, '..', 'logo.png')));
    const lw = 130, lh = (logo.height / logo.width) * lw;
    page.drawImage(logo, { x: M, y: y - lh + 4, width: lw, height: lh });
  } catch (e) { text('UNIMARG', M, y - 14, 20, bold, BLUED); }
  const title = 'Institutional Readiness Snapshot';
  text(title, Wd - M - bold.widthOfTextAtSize(title, 13), y - 10, 13, bold, INK);
  text('Independent advisory indication', Wd - M - font.widthOfTextAtSize('Independent advisory indication', 8.5), y - 24, 8.5, font, MUT);
  y -= 46;
  page.drawRectangle({ x: M, y, width: Wd - 2 * M, height: 2.2, color: BLUE }); y -= 20;

  // Institution block
  text(p.institution || 'Institution', M, y, 17, bold, INK); y -= 17;
  const meta = [p.city, p.state].filter(Boolean).join(', ');
  if (meta) { text(meta, M, y, 9.5, font, MUT); }
  const metaR = 'Ref ' + p.rid + '  |  ' + p.date + '  |  Methodology ' + (p.ver || 'Option B 0.1');
  text(metaR, Wd - M - font.widthOfTextAtSize(metaR, 8.5), y, 8.5, font, MUT); y -= 22;

  const bandColor = (b) => b === 'Strong' ? rgb(0.13,0.55,0.33) : b === 'Good' ? BLUED
    : b === 'Moderate' ? GOLD : rgb(0.80,0.33,0.16);

  for (const f of (p.frameworks || [])) {
    const cardH = 96; 
    page.drawRectangle({ x: M, y: y - cardH, width: Wd - 2*M, height: cardH, borderColor: LINE, borderWidth: 1, color: rgb(0.985,0.99,0.995) });
    let cy = y - 16; const cx = M + 14;
    text((f.fw + ' . ' + f.cat), cx, cy, 11.5, bold, BLUED);
    // status chip on right
    let chip, chipCol;
    if (f.status === 'scored') { chip = f.band + (f.index != null ? '  ' + f.index + '/100' : ''); chipCol = bandColor(f.band); }
    else if (f.status === 'warning') { chip = 'Critical eligibility warning'; chipCol = rgb(0.80,0.20,0.20); }
    else if (f.status === 'review') { chip = 'Eligibility review pending'; chipCol = GOLD; }
    else if (f.status === 'insufficient') { chip = 'Insufficient information'; chipCol = MUT; }
    else { chip = 'Observations only'; chipCol = BLUED; }
    const cw = bold.widthOfTextAtSize(chip, 11);
    text(chip, Wd - M - 14 - cw, cy, 11, bold, chipCol);
    cy -= 17;
    text('Coverage ' + (f.coverage != null ? f.coverage + '%' : 'n/a') + '   |   ' + (f.potential || ''), cx, cy, 9, font, INK);
    if (f.advisory) { const t='Eligibility unverified (advisory)'; text(t, Wd - M - 14 - font.widthOfTextAtSize(t,8), cy, 8, font, MUT); }
    cy -= 15;
    const areas = (f.priorities && f.priorities.length) ? f.priorities.join('  .  ') : 'Not enough data to prioritise';
    const al = wrap('Priority areas: ' + areas, font, 8.8, Wd - 2*M - 28);
    for (const l of al.slice(0,2)) { text(l, cx, cy, 8.8, font, INK); cy -= 12; }
    if (f.warnings && f.warnings.length) {
      const wl = wrap('Note: ' + f.warnings.slice(0,2).join('; '), font, 8, Wd - 2*M - 28);
      for (const l of wl.slice(0,2)) { text(l, cx, cy, 8, font, rgb(0.72,0.28,0.16)); cy -= 11; }
    }
    y -= cardH + 12;
  }

  // Disclaimer
  y = Math.max(y, 150);
  const disc = 'This preliminary assessment is an independent advisory tool developed by UniMarg using selected indicators and self-declared institutional information. It does not constitute an official accreditation decision, regulatory certification, ranking prediction or guarantee of accreditation. Final decisions remain with the respective authorised bodies (NAAC, NBA, NIRF).';
  for (const l of wrap(disc, font, 8, Wd - 2*M)) { text(l, M, y, 8, font, MUT); y -= 11; }
  y -= 8;
  page.drawRectangle({ x: M, y, width: Wd - 2*M, height: 1, color: LINE }); y -= 16;

  // CTA + contact
  text('Ready for the full picture?', M, y, 11, bold, INK); y -= 14;
  for (const l of wrap('A UniMarg As-Is Study gives criterion-wise analysis, documentary verification, benchmarking and a customised improvement roadmap.', font, 8.8, Wd - 2*M)) { text(l, M, y, 8.8, font, INK); y -= 11; }
  y -= 4;
  text('Request a detailed As-Is Study: https://unimarg.in/contact.html?topic=accreditation-regulatory-approvals', M, y, 8.6, bold, BLUED); y -= 13;
  text('UniMarg, 812 Ganesh Glory, Jagatpur Road, off S.G. Highway, Ahmedabad 382470  |  info@unimarg.in  |  079 3582 1805', M, y, 7.6, font, MUT);

  return doc.save();
}

module.exports = async function handler(req, res) {
  const secret = process.env.GATE_SECRET;
  if (!secret) { res.status(500).send('Server not configured'); return; }
  const token = readCookie2(req);
  const p = token ? read(token, secret) : null;
  if (!p) { res.status(403).send('No readiness result found. Please complete an assessment first.'); return; }
  const bytes = await renderPdf(p);
  const fname = 'UniMarg_Readiness_' + String(p.institution || 'Institution').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40) + '_' + p.date + '.pdf';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="' + fname + '"');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.status(200).send(Buffer.from(bytes));
};
function readCookie2(req) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map(s => s.trim()).find(s => s.startsWith('um_result='));
  return hit ? hit.slice('um_result='.length) : '';
}
module.exports.renderPdf = renderPdf;
