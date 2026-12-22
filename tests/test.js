const fs = require('fs'), path = require('path');
const { compute } = require('../api/_engine.js');
const RULES = __dirname + '/../api/_rules';
const fixtures = JSON.parse(fs.readFileSync(path.join(RULES, '_fixtures.json')));
let pass = 0, fail = 0;
for (const slug of Object.keys(fixtures)) {
  const profile = JSON.parse(fs.readFileSync(path.join(RULES, slug + '.json')));
  const fx = fixtures[slug];
  const answers = {};
  for (const [id, v] of Object.entries(fx.inputs)) answers[id] = v;
  const r = compute(profile, answers);
  const exp = fx.expected || {};
  const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.02;
  const covOk = near(r.coverage, exp.coverage);
  const idxOk = exp.index == null ? true : near(r.index, exp.index);
  const ok = covOk && idxOk;
  (ok ? pass++ : fail++);
  console.log(
    (ok ? 'PASS ' : 'FAIL ') + slug.padEnd(18),
    'cov', String(r.coverage).padEnd(6), '(exp ' + exp.coverage + ')',
    'idx', String(r.index).padEnd(8), '(exp ' + (exp.index == null ? '-' : Math.round(exp.index * 100) / 100) + ')',
    'range', r.low + '-' + r.high, '(exp ' + exp.range + ')',
    'rel', r.release, 'band', r.classification || '-'
  );
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
