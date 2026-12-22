const fs=require('fs');
const {compute}=require('../api/_engine.js');
const R=__dirname+'/../api/_rules/';
const load=s=>JSON.parse(fs.readFileSync(R+s+'.json'));
let pass=0,fail=0;
function ok(name,cond,extra){ cond?pass++:fail++; console.log((cond?'PASS ':'FAIL ')+name+(extra?'  '+extra:'')); }

// Item 4: NIRF University FSR 2000 students / 100 eligible faculty => ratio 20:1
// id 3 is the SFR ratio item. Standard target 15 -> credit 15/20=0.75; SPU target 20 -> credit 1.0
const u=load('nirf-university');
const ansU={3:20}; // 2000/100 = 20:1
const std=compute(u,ansU,'standard');
const spu=compute(u,ansU,'state-public');
// earned for item 3 alone: weight * credit. Compare the FSR domain readiness.
const fsrStd=std.domains.find(d=>/Teaching/.test(d.group));
const fsrSpu=spu.domains.find(d=>/Teaching/.test(d.group));
ok('NIRF SPU variant applies 1:20', spu.variant==='state-public' && std.variant==='standard');
ok('FSR credit higher for SPU at 20:1', fsrSpu.readiness > fsrStd.readiness, 'std '+fsrStd.readiness+' spu '+fsrSpu.readiness);
// Exact: with only item 3 answered, domain readiness = 100*credit. std=75, spu=100.
ok('standard 20:1 -> 75% FSR readiness', Math.abs(fsrStd.readiness-75)<0.5, String(fsrStd.readiness));
ok('state-public 20:1 -> 100% FSR readiness', Math.abs(fsrSpu.readiness-100)<0.5, String(fsrSpu.readiness));

// Item 3: MBA Criterion 4 autonomy distribution. Answer only crit-4 items (7 curriculum,8+9 learning) fully=2.
const m=load('nba-mba');
const ansM={7:2,8:2,9:2};
const au=compute(m,ansM,'autonomous');
const af=compute(m,ansM,'affiliated');
// With all three fully implemented, index should be 100 in both (full credit), but domain WEIGHT differs.
// Validate the weighting difference via half-credit on curriculum only.
const ansC={7:0,8:2,9:2}; // curriculum design not implemented, learning fully
const au2=compute(m,ansC,'autonomous');
const af2=compute(m,ansC,'affiliated');
// Affiliated puts LESS weight on curriculum(item7) -> missing it hurts less -> higher index than autonomous
ok('MBA autonomy variant tags', au.variant==='autonomous'&&af.variant==='affiliated');
ok('affiliated less penalised for weak curriculum design', af2.index > au2.index, 'auto '+au2.index+' aff '+af2.index);
console.log('\n'+pass+' passed, '+fail+' failed');
process.exit(fail?1:0);
