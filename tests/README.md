# Readiness engine tests

Server-side scoring is deterministic, so it is covered by plain Node scripts (no framework, no install).

- `test.js` engine fixtures, one per framework and profile (coverage, index, range).
- `test_gates.js` eligibility gate scenarios (pass, warning, manual review).
- `test_variants.js` MBA autonomy and NIRF State Public University weight variants.
- `test_round4.js` placement formula, 80% quantitative-coverage gate, outcomes cap, straddle range, separated preparedness readings.
- `gen_samples.js` regenerates the sample PDFs in `/mnt/project-files/readiness-tool/round4/samples/` through the real engine, present, reportPayload and renderPdf path. Needs `GATE_SECRET` set.

Run all tests:

```
npm test
```

Regenerate the sample PDFs:

```
GATE_SECRET=test npm run samples
```
