// One-page A4 "UniMarg Institutional Readiness Snapshot" PDF (Option B pilot).
// Rendered server-side from the signed result token (um_result). No external API.
'use strict';
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, PDFString, PDFName, rgb } = require('pdf-lib');
const QRCode = require('qrcode');
const { read, readCookie } = require('./_gate.js');

const BLUE = rgb(0.094, 0.624, 0.855);   // #189FDA
const BLUED = rgb(0.059, 0.494, 0.698);  // #0F7EB2
const GOLD = rgb(0.949, 0.757, 0.055);   // #F2C10E
const INK = rgb(0.086, 0.188, 0.243);    // #16303E
const BODY = rgb(0.27, 0.32, 0.36);
const MUT = rgb(0.43, 0.44, 0.46);
const LINE = rgb(0.89, 0.918, 0.933);
const TINT = rgb(0.941, 0.973, 0.988);   // #F0F8FC
const GREEN = rgb(0.13, 0.55, 0.33);
const REDC = rgb(0.80, 0.33, 0.16);

const CTA_URL = 'https://unimarg.in/contact.html?topic=accreditation-regulatory-approvals';

function wrap(text, font, size, maxW) {
  const words = String(text).split(/\s+/); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (font.widthOfTextAtSize(t, size) > maxW && cur) { lines.push(cur); cur = w; }
    else cur = t;
  }
  if (cur) lines.push(cur); return lines;
}
function edition(fw) {
  if (/^NAAC/i.test(fw)) return 'NAAC revised framework';
  if (/^NBA/i.test(fw)) return 'NBA 2026 Edition';
  if (/^NIRF/i.test(fw)) return 'NIRF 2025';
  return '';
}
const bandColor = (b) => b === 'Strong' ? GREEN : b === 'Good' ? BLUED
  : b === 'Moderate' ? GOLD : REDC;

async function renderPdf(p, opts) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const H = 841.89, Wd = 595.28, M = 42, CW = Wd - 2 * M;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Layout tracking: during the content phase, record the lowest y any content reaches,
  // so overlap with the fixed CTA band can be measured and asserted.
  let trackMin = Infinity, tracking = false;
  const markBottom = (yb) => { if (tracking) trackMin = Math.min(trackMin, yb); };
  const text = (s, x, yy, sz, f = font, col = INK) => { if (tracking) trackMin = Math.min(trackMin, yy - sz * 0.25); return page.drawText(String(s), { x, y: yy, size: sz, font: f, color: col }); };
  const rightText = (s, xr, yy, sz, f = font, col = INK) => text(s, xr - f.widthOfTextAtSize(String(s), sz), yy, sz, f, col);
  // clickable link annotation over a rectangle
  const link = (x, yy, w, h, url) => {
    const a = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, yy, x + w, yy + h],
      Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) } });
    const ref = doc.context.register(a);
    let ann = page.node.Annots();
    if (!ann) { ann = doc.context.obj([]); page.node.set(PDFName.of('Annots'), ann); }
    ann.push(ref);
  };
  // progress-arc donut gauge
  const gauge = (cx, cy, r, pct, col, label, sub) => {
    const seg = 60, th = 7;
    const pt = (deg) => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
    for (let i = 0; i < seg; i++) {
      const a0 = 90 - (360 * i / seg), a1 = 90 - (360 * (i + 1) / seg);
      const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
      page.drawLine({ start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness: th, color: LINE });
    }
    const filled = Math.round(seg * Math.max(0, Math.min(1, pct / 100)));
    for (let i = 0; i < filled; i++) {
      const a0 = 90 - (360 * i / seg), a1 = 90 - (360 * (i + 1) / seg);
      const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
      page.drawLine({ start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness: th, color: col });
    }
    const lf = label.length > 4 ? bold : bold, ls = label.length > 4 ? 13 : 20;
    text(label, cx - lf.widthOfTextAtSize(label, ls) / 2, cy - ls / 2 + 2, ls, lf, INK);
    if (sub) text(sub, cx - font.widthOfTextAtSize(sub, 7) / 2, cy - ls / 2 - 9, 7, font, MUT);
  };

  let y = H - M;
  // ---- Header ----
  try {
    const logo = await doc.embedPng(fs.readFileSync(path.join(__dirname, '..', 'logo.png')));
    const lw = 128, lh = (logo.height / logo.width) * lw;
    page.drawImage(logo, { x: M, y: y - lh + 6, width: lw, height: lh });
  } catch (e) { text('UNIMARG', M, y - 14, 20, bold, BLUED); }
  rightText('Institutional Readiness Snapshot', Wd - M, y - 9, 13, bold, INK);
  rightText('Independent advisory indication', Wd - M, y - 23, 8.5, font, MUT);
  y -= 44;
  page.drawRectangle({ x: M, y, width: CW, height: 2.4, color: BLUE }); y -= 22;

  // ---- Institution profile ----
  const nameAvail = CW - 200;
  let nm = p.institution || 'Institution', nmSz = 18;
  while (nmSz > 12 && bold.widthOfTextAtSize(nm, nmSz) > nameAvail) nmSz -= 0.5;
  if (bold.widthOfTextAtSize(nm, nmSz) > nameAvail) {
    while (nm.length > 4 && bold.widthOfTextAtSize(nm + '\u2026', nmSz) > nameAvail) nm = nm.slice(0, -1);
    nm += '\u2026';
  }
  text(nm, M, y, nmSz, bold, INK);
  const place = [p.city, p.state].filter(Boolean).join(', ');
  if (place) text(place, M, y - 15, 9.5, font, MUT);
  const ed = [...new Set((p.frameworks || []).map(f => edition(f.fw)).filter(Boolean))].join(' . ');
  rightText('Report ' + p.rid, Wd - M, y, 9, bold, BLUED);
  rightText('Assessment date: ' + p.date, Wd - M, y - 12, 8.3, font, MUT);
  rightText('Methodology: UniMarg ' + (p.ver || 'Option B 0.1'), Wd - M, y - 23, 8.3, font, MUT);
  if (ed) rightText('Reference editions: ' + ed, Wd - M, y - 34, 8.3, font, MUT);
  y -= 40;
  page.drawRectangle({ x: M, y, width: CW, height: 1, color: LINE }); y -= 18;

  const fws = p.frameworks || [];
  const combined = fws.length > 1;
  // Fixed lower regions: the CTA band sits at CTA_FY and the disclaimer below it. Content
  // above must never cross CTA_TOP. FLOOR leaves a small clear gap.
  const CTA_FY = 190, CTA_H = 92, CTA_TOP = CTA_FY - 2 + CTA_H;
  const FLOOR = CTA_TOP + 8;
  tracking = true; // begin measuring content from here

  const rangeStr = (f) => (f.low != null && f.high != null) ? (Math.round(f.low) + ' to ' + Math.round(f.high)) : '';
  const chipOf = (f) => f.status === 'scored' ? { t: f.band + (f.index != null ? '  ' + f.index + '/100' : ''), c: bandColor(f.band) }
    : f.status === 'range' ? { t: 'Indicative range ' + rangeStr(f), c: BLUED }
    : f.status === 'uncertain' ? { t: 'Measurable data needed', c: GOLD }
    : f.status === 'warning' ? { t: 'Critical eligibility warning', c: REDC }
    : f.status === 'review' ? { t: 'Eligibility review pending', c: GOLD }
    : f.status === 'insufficient' ? { t: 'Insufficient information', c: MUT }
    : { t: 'Observations only', c: BLUED };
  const gaugeLabel = (f) => f.status === 'scored'
    ? (f.index != null ? { l: String(f.index), s: 'of 100', pct: f.index } : { l: f.band, s: 'readiness', pct: 50 })
    : f.status === 'range' ? { l: 'Range', s: rangeStr(f), pct: 0 }
    : f.status === 'uncertain' ? { l: 'Pending', s: 'data', pct: 0 }
    : f.status === 'warning' ? { l: 'Check', s: 'eligibility', pct: 0 }
    : f.status === 'review' ? { l: 'Review', s: 'pending', pct: 0 }
    : f.status === 'insufficient' ? { l: 'More', s: 'data', pct: 0 }
    : { l: 'Obs.', s: 'only', pct: 0 };

  if (!combined) {
    const f = fws[0] || {};
    // Hero: gauge + summary
    const gx = M + 52, gy = y - 54;
    gauge(gx, gy, 46, gaugeLabel(f).pct, f.status === 'scored' ? bandColor(f.band) : MUT, gaugeLabel(f).l, gaugeLabel(f).s);
    const tx = M + 118;
    text(f.fw + ' . ' + f.cat, tx, y - 10, 13, bold, BLUED);
    const chip = chipOf(f);
    page.drawRectangle({ x: tx, y: y - 32, width: bold.widthOfTextAtSize(chip.t, 10) + 16, height: 17, color: chip.c });
    text(chip.t, tx + 8, y - 28, 10, bold, rgb(1, 1, 1));
    text('Assessment coverage: ' + (f.coverage != null ? f.coverage + '%' : 'n/a') + (f.limited ? ' (limited)' : ''), tx, y - 48, 9, font, BODY);
    for (const [i, l] of wrap('Indicative outlook: ' + (f.potential || ''), font, 9, CW - 118).slice(0, 2).entries()) text(l, tx, y - 62 - i * 11, 9, font, BODY);
    if (f.advisory) text('Regulatory eligibility: unverified (advisory pilot)', tx, y - 86, 8, font, MUT);
    y = gy - 60;
    if (f.versionNote) {
      for (const l of wrap('Eligibility: manual verification required. ' + f.versionNote, font, 8, CW).slice(0, 2)) { text(l, M, y, 8, font, MUT); y -= 10; }
      y -= 4;
    }

    // Performance indicators. Only domains answered to a trustworthy coverage show a
    // performance bar; partially answered domains are reported under "further information".
    text('Broad performance indicators', M, y, 10.5, bold, INK); y -= 16;
    const doms = (f.domains || []).filter(d => d.answered && d.judged !== false).slice(0, 6);
    if (doms.length) {
      const bw = CW - 185;
      for (const d of doms) {
        text(d.group, M, y - 2, 8.6, font, BODY);
        page.drawRectangle({ x: M + 150, y: y - 3, width: bw, height: 7, color: LINE });
        page.drawRectangle({ x: M + 150, y: y - 3, width: bw * Math.max(0, Math.min(100, d.readiness)) / 100, height: 7, color: BLUE });
        rightText(Math.round(d.readiness) + '%', Wd - M, y - 2, 8.6, bold, BLUED);
        y -= 14;
      }
    } else { text('Not enough fully answered areas to show performance indicators.', M, y, 8.6, font, MUT); y -= 15; }
    y -= 4;
    // Strengths + priorities, two columns. A domain never appears in both; a fully
    // demonstrated area is never a weakness; fewer than three is shown honestly.
    const colW = (CW - 16) / 2, cL = M, cR = M + colW + 16;
    const top = y;
    text('Key strengths', cL, y, 10, bold, GREEN); let yl = y - 14;
    const st = (f.strengths || []).slice(0, 3);
    if (st.length) for (const s of st) { text('. ' + s, cL, yl, 9, font, BODY); yl -= 13; }
    else { for (const l of wrap('No area is yet demonstrated at a strong level on the information provided.', font, 9, colW).slice(0, 3)) { text(l, cL, yl, 9, font, MUT); yl -= 12; } }
    text('Priority improvement areas', cR, top, 10, bold, REDC); let yr = top - 14;
    const pr = (f.priorities || []).slice(0, 3);
    if (pr.length) for (const s of pr) { text('. ' + s, cR, yr, 9, font, BODY); yr -= 13; }
    else { for (const l of wrap('No verified improvement area was identified from the information provided; this is not a guarantee of readiness.', font, 9, colW).slice(0, 4)) { text(l, cR, yr, 9, font, MUT); yr -= 12; } }
    y = Math.min(yl, yr) - 6;
    // Areas requiring further information (partially answered domains).
    if ((f.needsInfo || []).length) {
      const ni = f.needsInfo.slice(0, 6).join(', ');
      for (const l of wrap('Areas requiring further information: ' + ni + '. Answered only in part, so their readiness is not yet assessed.', font, 8, CW).slice(0, 2)) { text(l, M, y, 8, font, MUT); y -= 10; }
      y -= 2;
    }
    // (The capped hold is explained in the executive observation below for scored results,
    // so the standalone note here is only used when there is no observation block.)
    if (f.capped && !['scored', 'range', 'uncertain'].includes(f.status)) { for (const l of wrap('Classification held at Moderate Readiness: documented processes are ahead of measurable performance, pending independent verification.', font, 8, CW).slice(0, 2)) { text(l, M, y, 8, font, MUT); y -= 10; } }
    // Space is partitioned: results with a readiness reading (scored, range, uncertain)
    // get the preparedness split + observation; eligibility/coverage cases get the
    // explanatory panel below. This keeps the one-page layout clear of the CTA band.
    const hasReading = ['scored', 'range', 'uncertain'].includes(f.status);
    // Preparedness split: measurable vs documented, reported separately. When quantitative
    // preparedness cannot be determined, its coverage is still stated explicitly (never
    // omitted and never shown as zero performance).
    const qUndet = f.quantReadiness == null && f.quantCoverage != null;
    if (hasReading && (f.quantReadiness != null || qUndet || f.processReadiness != null)) {
      y -= 2;
      text('Preparedness breakdown', M, y, 9, bold, INK); y -= 13;
      const pbw = CW - 230;
      const prows = [];
      if (f.quantReadiness != null) prows.push(['Quantitative preparedness (coverage ' + (f.quantCoverage != null ? f.quantCoverage + '%' : 'n/a') + ')', f.quantReadiness]);
      else if (qUndet) prows.push(['Quantitative preparedness (coverage ' + f.quantCoverage + '%)', null]);
      if (f.processReadiness != null) prows.push(['Process and evidence preparedness', f.processReadiness]);
      for (const [lab, v] of prows) {
        text(lab, M, y - 2, 8.3, font, BODY);
        if (v == null) {
          rightText('could not be determined', Wd - M, y - 2, 8.3, font, MUT);
        } else {
          page.drawRectangle({ x: M + 195, y: y - 3, width: pbw, height: 6, color: LINE });
          page.drawRectangle({ x: M + 195, y: y - 3, width: pbw * Math.max(0, Math.min(100, v)) / 100, height: 6, color: BLUED });
          rightText(Math.round(v) + '%', Wd - M, y - 2, 8.3, bold, BLUED);
        }
        y -= 13;
      }
      // When unanswered measurable items drive the cap, state the conservative lower bound.
      if (f.capped && f.quantLow != null && f.quantReadiness != null && f.quantLow < f.quantReadiness - 0.5) {
        text('Conservative quantitative lower bound ' + Math.round(f.quantLow) + '% (unanswered measurable items counted as zero).', M, y, 7.6, font, MUT);
        y -= 11;
      }
    }
    // Short personalised executive observation. The box is measured against the remaining
    // space above the CTA band: it takes only as many lines as fit, never overlapping.
    if (hasReading && f.observation) {
      y -= 2;
      // Box height = 12 padding + nLines*11. Keep box bottom at least 4px above the CTA band.
      const roomLines = Math.floor((y - (CTA_TOP + 4) - 12) / 11);
      const nLines = Math.max(1, Math.min(3, roomLines));
      const olines = wrap(f.observation, font, 8.3, CW - 128).slice(0, nLines);
      const boxH = Math.max(24, 12 + olines.length * 11);
      const boxBottom = y - boxH;
      page.drawRectangle({ x: M, y: boxBottom, width: CW, height: boxH, color: TINT });
      text('Executive observation', M + 10, y - 13, 8.3, bold, INK);
      let oy = y - 13; const ox = M + 118;
      for (const l of olines) { text(l, ox, oy, 8.3, font, BODY); oy -= 11; }
      markBottom(boxBottom);
      y = boxBottom - 6;
    }
    // Eligibility/coverage cases (no readiness reading) get the explanatory panel.
    if (!hasReading) {
      const whatMap = {
        warning: 'One or more eligibility pre-conditions appear unmet on the information given. A headline readiness band is not shown until eligibility is confirmed. The points below are the conditions a specialist should verify first.',
        review: 'Eligibility could not be confirmed from the information provided, so no headline band is shown. A specialist review will establish whether the institution qualifies before a readiness view is meaningful.',
        insufficient: 'Not enough information was provided for a reliable indication. Completing the remaining figures, or an assisted session, will produce a fuller readiness view.',
        observations: 'Coverage is below the level needed for a headline band, so this is a preliminary view. Completing more figures will produce a scored result.',
      };
      y -= 6;
      page.drawRectangle({ x: M, y: y - 56, width: CW, height: 56, color: TINT, borderColor: LINE, borderWidth: 1 });
      text('What this means', M + 14, y - 16, 10, bold, INK);
      let wy = y - 30;
      for (const l of wrap(whatMap[f.status] || '', font, 8.6, CW - 28).slice(0, 3)) { text(l, M + 14, wy, 8.6, font, BODY); wy -= 11; }
      y -= 64;
      if (f.warnings && f.warnings.length) {
        text('To verify:', M, y, 9, bold, REDC); let wy2 = y - 13;
        for (const w of f.warnings.slice(0, 3)) { for (const l of wrap('. ' + w, font, 8.6, CW).slice(0, 2)) { text(l, M, wy2, 8.6, font, BODY); wy2 -= 11; } }
        y = wy2 - 4;
      }
    }
  } else {
    // Combined: compact independent cards, each with its own methodology disclosure.
    const disclosureOf = (f) => {
      const fw = f.fw || '';
      if (/NAAC/i.test(fw)) return 'NAAC: advisory UniMarg methodology; not a NAAC decision and eligibility not verified by NAAC.';
      if (/NBA/i.test(fw)) return 'NBA: four common pre-qualifiers only; definitive eligibility requires manual verification of the governing pre-qualifier edition.';
      if (/NIRF/i.test(fw)) return 'NIRF 2025 methodology; the perception parameter is excluded and weights rescaled to 100.';
      return '';
    };
    const withheldReason = (f) => {
      if (f.status === 'uncertain') return 'Numerical score withheld: measurable preparedness not yet confirmed against the 55% threshold.';
      if (f.status === 'range') return 'Numerical score withheld: the indicative range crosses a classification boundary.';
      if (f.status === 'scored' && f.index == null) return 'Numerical score withheld: held at Moderate while documented processes lead measurable performance.';
      if (f.status === 'observations' || f.status === 'insufficient' || f.status === 'review' || f.status === 'warning') return 'Numerical score withheld: eligibility or coverage not yet sufficient for a headline band.';
      return '';
    };
    text('Three independent assessments, no combined score', M, y, 10, bold, INK); y -= 18;
    const list = fws.slice(0, 4);
    const ch = list.length >= 4 ? 82 : 96;
    for (const f of list) {
      page.drawRectangle({ x: M, y: y - ch, width: CW, height: ch, color: TINT, borderColor: LINE, borderWidth: 1 });
      markBottom(y - ch);
      const gx = M + 44, gy = y - ch / 2;
      gauge(gx, gy, 26, gaugeLabel(f).pct, f.status === 'scored' ? bandColor(f.band) : MUT, gaugeLabel(f).l, '');
      const tx = M + 90;
      text(f.fw + ' . ' + f.cat, tx, y - 16, 11, bold, BLUED);
      const chip = chipOf(f);
      rightText(chip.t, Wd - M - 12, y - 16, 10, bold, chip.c);
      text('Coverage ' + (f.coverage != null ? f.coverage + '%' : 'n/a') + (f.limited ? ' (limited)' : '') + '   .   ' + (f.potential || ''), tx, y - 30, 8.3, font, BODY);
      const pr = (f.priorities || []).length ? f.priorities.slice(0, 3).join('   .   ')
        : (f.noImprovement ? 'No verified improvement area identified from the information provided'
          : (f.needsInfo && f.needsInfo.length ? 'Further information required: ' + f.needsInfo.slice(0, 3).join(', ') : 'Not enough information to prioritise'));
      text(wrap('Priority areas: ' + pr, font, 8, CW - 90 - 14)[0], tx, y - 43, 8, font, MUT);
      // Framework disclosure + concise withheld-score reason.
      const notes = [disclosureOf(f), withheldReason(f)].filter(Boolean).join('  ');
      let ny = y - 55;
      for (const l of wrap(notes, font, 7.5, CW - 90 - 14).slice(0, 2)) { text(l, tx, ny, 7.5, font, MUT); ny -= 9.5; }
      y -= ch + 10;
    }
  }

  // ---- CTA band with button + QR ----
  tracking = false; // content phase ends; fixed regions below are not tracked
  const layout = { minContentY: trackMin === Infinity ? H : trackMin, ctaTop: CTA_TOP, overflow: (trackMin !== Infinity && trackMin < CTA_TOP) };
  const fy = CTA_FY;
  page.drawRectangle({ x: M, y: fy - 2, width: CW, height: CTA_H, color: TINT, borderColor: LINE, borderWidth: 1 });
  text('Take the Next Step Towards Institutional Excellence', M + 16, fy + 72, 12, bold, INK);
  for (const [i, l] of wrap('A UniMarg As-Is Study gives criterion-wise analysis, documentary verification and a customised improvement roadmap, built from a full review of your institution.', font, 8.6, CW - 170).entries())
    text(l, M + 16, fy + 56 - i * 11, 8.6, font, BODY);
  // button
  const btnLabel = 'Request a Professional As-Is Study';
  const btnW = 228, btnH = 26, btnX = M + 16, btnY = fy + 12;
  page.drawRectangle({ x: btnX, y: btnY, width: btnW, height: btnH, color: BLUED });
  text(btnLabel, btnX + (btnW - bold.widthOfTextAtSize(btnLabel, 10)) / 2, btnY + 8, 10, bold, rgb(1, 1, 1));
  link(btnX, btnY, btnW, btnH, CTA_URL);
  // QR
  try {
    const qr = await QRCode.toBuffer(CTA_URL, { margin: 1, width: 240, color: { dark: '#16303E', light: '#F0F8FC' } });
    const png = await doc.embedPng(qr);
    const qs = 72, qx = Wd - M - 16 - qs, qy = fy + 8;
    page.drawImage(png, { x: qx, y: qy, width: qs, height: qs });
    text('Scan to book', qx + (qs - font.widthOfTextAtSize('Scan to book', 7)) / 2, qy - 9, 7, font, MUT);
    link(qx, qy, qs, qs, CTA_URL);
  } catch (e) { /* QR optional */ }

  // ---- Disclaimer + contact ----
  let dy = 150;
  const disc = 'This preliminary assessment is an independent advisory tool developed by UniMarg using selected indicators and self-declared institutional information. It is not affiliated with or endorsed by NAAC, NBA, NIRF, UGC, AICTE or the Ministry of Education. It does not constitute an official accreditation decision, regulatory certification, ranking prediction or guarantee of accreditation. Final decisions rest with the respective authorised bodies.';
  for (const l of wrap(disc, font, 7.6, CW)) { text(l, M, dy, 7.6, font, MUT); dy -= 10; }
  dy -= 6; page.drawRectangle({ x: M, y: dy, width: CW, height: 1, color: LINE }); dy -= 14;
  text('UniMarg, 812 Ganesh Glory, Jagatpur Road, off S.G. Highway, Ahmedabad 382470', M, dy, 7.6, font, MUT);
  rightText('info@unimarg.in   .   079 3582 1805   .   unimarg.in', Wd - M, dy, 7.6, font, MUT);

  const bytes = await doc.save({ useObjectStreams: false });
  return (opts && opts.collect) ? { bytes, layout } : bytes;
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
