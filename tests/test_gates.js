const fs=require('fs');
const {computeGate}=require('../api/_engine.js');
const G=JSON.parse(fs.readFileSync(__dirname+'/../api/_rules/_gates.json')).routes;
let pass=0,fail=0;
function t(name, route, ans, expCode){ const r=computeGate(G[route],ans);
  const ok=r.code===expCode; (ok?pass++:fail++);
  console.log((ok?'PASS ':'FAIL ')+name.padEnd(40),'code',r.code,'(exp '+expCode+')', r.warnings.length?('warn:'+r.warnings.length):''); }
// MBA with only 2 graduated batches -> critical warning -> code 0 (suppress)
t('MBA 2 batches -> warning', 'nba-mba', {g_batches:2, g_approval:true, g_sfr:20, g_phd:25, g_profs:true}, 0);
// MBA fully clear
t('MBA all clear', 'nba-mba', {g_batches:3, g_sfr:20, g_phd:25, g_profs:true}, 2);
// Engineering 15% PhD: Tier I misses (needs 20), Tier II passes (needs 10)
t('Tier I 15% PhD -> warning', 'nba-eng-tier1', {g_batches:2,g_approval:true,g_hod:true,g_sfr:20,g_phd:15,g_profs:true}, 0);
t('Tier II 15% PhD -> clear', 'nba-eng-tier2', {g_batches:2,g_approval:true,g_hod:true,g_sfr:20,g_phd:15,g_profs:true}, 2);
// SFR worse than 25:1 -> warning
t('Tier I SFR 30 -> warning', 'nba-eng-tier1', {g_batches:2,g_approval:true,g_hod:true,g_sfr:30,g_phd:25,g_profs:true}, 0);
// Unknown critical -> unresolved (code 1)
t('Tier I unknown approval -> unresolved', 'nba-eng-tier1', {g_batches:2,g_hod:true,g_sfr:20,g_phd:25,g_profs:true}, 1);
// NAAC no graduated batch -> warning
t('NAAC no batch -> warning', 'naac-university', {g_batches:false, g_recognition:true}, 0);
// NIRF factual eligibility (round-3 item 5)
t('NIRF 4 batches 1200 stu -> clear', 'nirf-engineering', {g_grad:4, g_students:1200}, 2);
t('NIRF 2 batches -> warning', 'nirf-engineering', {g_grad:2, g_students:1200}, 0);
t('NIRF grad unknown -> manual review', 'nirf-engineering', {g_students:1200}, 1);
t('NIRF overall <1000 -> warning', 'nirf-overall', {g_grad:4, g_students:500}, 0);
t('NIRF discipline route, no 1000 gate', 'nirf-management', {g_grad:4}, 2);
console.log('\n'+pass+' passed, '+fail+' failed'); process.exit(fail?1:0);
