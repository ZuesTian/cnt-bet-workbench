const test = require("node:test");
const assert = require("node:assert/strict");
const {geometry,evaluate,domain} = require("../js/evaluation.js");
const {parsePastedRows} = require("../js/tabular-paste.js");
const calc = text => evaluate(parsePastedRows(text).rows);
const row = (wall_count, diameter_nm, count_ratio_pct=100,length_um=3) => ({wall_count,diameter_nm,length_um,count_ratio_pct});
test("single wall has equal inner and outer surfaces, purity scales the sample",()=>{
  const sw=geometry({purity_pct:80,rows:[row(1,2)]});
  assert.equal(sw.closed,1052);
  assert.equal(sw.closed,sw.inside);
  assert.throws(()=>geometry({purity_pct:100,rows:[row(9,2)]}),/同心圆筒/);
});
test("mass weighting reproduces the three-group closed reference and accounts for length",()=>{
  const mix=geometry({purity_pct:96,rows:[row(4,6,30),row(8,10,50),row(16,16,20)]});
  assert.ok(Math.abs(mix.closed-176.96534708982844)<1e-8);
  assert.ok(Math.abs(mix.groups.reduce((s,g)=>s+g.mass_pct,0)-100)<1e-8);
  const unequal=geometry({purity_pct:100,rows:[row(2,4,50,1),row(2,4,50,3)]});
  assert.equal(unequal.groups[1].mass_pct,75);
});
test("grouped evaluation, quoted group names, endpoint coverage and signed bias",()=>{
  const r=calc('实测,预测,上限,下限,分组\n10,9,10,8,"a,b"\n12,12,13,11,"a,b"\n16,20,21,19,x');
  assert.equal(r.overall.coverage,2/3);
  assert.equal(r.overall.mae,5/3);
  assert.equal(r.overall.bias,1);
  assert.equal(r.overall.rmse,Math.sqrt(17/3));
  assert.equal(r.macro_mae,2.25);
  assert.equal(r.groups[0].r2,null);
  assert.equal(r.groups[1].group,"a,b");
  assert.equal(r.groups[1].r2,.5);
});
test("no interval or variance is distinct from zero",()=>{
  const r=calc("bet_actual\tBET_predicted\n0.1\t0.1\n0.1\t0.1\n0.1\t0.1");
  assert.equal(r.overall.r2,null);
  assert.equal(r.overall.coverage,null);
  assert.equal(r.overall.rmse,0);
});
test("refuse silently incomplete, duplicate, inverted and nonnumeric validation pairs",()=>{
  for (const t of ["实测,预测\n,0","实测,预测,分组\n0,2,","实测,预测,下限\n0,2,1","实测,预测,下限,上限\n2,1,3,2","实测,预测,actual\n1,2,3","实测,预测\n2,0x22","实测,预测\n2,Infinity"]) assert.throws(()=>calc(t));
});
test("flag extrapolation, inconsistent intervals, missing applicability",()=>{
  const r={BET_predicted:100,BET_predicted_p05:90,BET_predicted_p95:120,geometry_match:"known_geometry"};
  assert.equal(domain("mwcnt",r).relative_span,.3);
  assert.equal(domain("mwcnt",r).review,false);
  assert.equal(domain("mwcnt",{...r,geometry_match:"new_geometry"}).review,true);
  assert.equal(domain("swcnt",{...r,domain_status:"out_of_domain"}).review,true);
  assert.equal(domain("swcnt",r).review,true);
  assert.equal(domain("mwcnt",{...r,BET_predicted_p95:99}).low,null);
});
