const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function workbench(...files) {
  const nodes = {};
  const calls = [];
  const api = {
    qs(selector) {
      return nodes[selector] ||= {
        value: "", textContent: "", innerHTML: "", dataset: {mode:"quick"}, classList: {add() {}, remove() {}},
      };
    },
    async api(route, body) {
      calls.push({route, body});
      return {ok:true, rows:[{BET_predicted:233}], metrics:{BET_predicted:233}};
    },
  };
  const context = vm.createContext({CNTBET:api, window:{CNTBET:api, location:{hostname:"localhost"}},
    AbortController, setTimeout, clearTimeout, Blob});
  for (const name of ["ui", "fields", ...files]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/" + name + ".js"), "utf8"), context);
  }
  return {api, calls, context, qs:api.qs};
}

test("previous metrics, summary and rows are invalidated together", () => {
  const {api, qs} = workbench();
  api.setMetrics({BET_predicted:321});
  api.setResult({}, "old result", [{sample_id:"previous"}]);
  assert.match(qs("#primaryValue").textContent, /321/);
  api.clearResult();
  assert.equal(qs("#primaryValue").textContent, "待计算");
  assert.equal(qs("#metricGrid").innerHTML, "");
  assert.equal(qs("#resultTable").innerHTML, "");
  assert.equal(qs("#resultSummary").textContent, "");
  assert.equal(qs("#results").dataset.state, "pending");
});

test("what-if rejects invalid or duplicate changes before submitting either prediction", async () => {
  const {api, qs, calls} = workbench("tabs-predict");
  qs("#predictFamily").value = "mwcnt";
  api.collectSample = () => ({diameter_mean_nm: 8, wall_mean: 5});
  for (const [key, value] of [["typo","1"],["wall_mean","-1"],["wall_mean","5"],["purity_pct","Infinity"]]) {
    qs("#whatIfKey1").value = key;
    qs("#whatIfValue1").value = value;
    await api.runWhatIf();
    assert.equal(qs("#results").dataset.state, "error");
  }
  qs("#whatIfValue1").value = "95";
  qs("#whatIfKey2").value = "purity_pct";
  qs("#whatIfValue2").value = "98";
  await api.runWhatIf();
  assert.equal(calls.length, 0);
  qs("#whatIfKey2").value = "";
  qs("#whatIfValue2").value = "";
  await api.runWhatIf();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.sample.purity_pct, 95);
});

test("inconsistent prediction data is never marked ready", async () => {
  const {api, qs} = workbench("tabs-predict");
  qs("#predictFamily").value = "mwcnt";
  api.collectSample = () => ({diameter_mean_nm: 8, wall_mean: 5});
  api.api = async () => ({rows:[{BET_predicted:222}], metrics:{BET_predicted:333}});
  await api.runPredict();
  assert.equal(qs("#results").dataset.state, "error");
  assert.match(qs("#messages").innerHTML, /不一致/);
});

test("invalid TEM, SWCNT and inverse parameters do not reach the service", async () => {
  const {api, qs, calls} = workbench("tabs-quick", "tabs-inverse");
  assert.ok(api.validateSample("swcnt", {swcnt_ratio:0.8, dwcnt_ratio:0.4}).length);
  qs("#quickPurity").value = "98";
  qs("#quickCompactDensity").value = "0.95";
  const row = {diameter_nm:10, wall_count:8, length_um:3, count_ratio_pct:90};
  api.collectTemRows = () => [row];
  await api.runQuick();
  assert.match(qs("#messages").innerHTML, /占比/);
  qs("#targetBet").value = "220";
  qs("#candidateCount").value = "5";
  qs("#recommendCount").value = "6";
  await api.runInverse();
  assert.equal(calls.length, 0);
  row.count_ratio_pct = 100;
  row.wall_count = 20;
  await api.runQuick();
  assert.equal(calls.length, 0);
  assert.match(qs("#messages").innerHTML, /几何/);
  row.wall_count = 8;
  await api.runQuick();
  assert.equal(calls[0].route, "/api/quick-estimate");
  assert.equal(qs("#results").dataset.state, "error");
  api.api = async () => ({metrics:{bet_physics:200}});
  await api.runQuick();
  assert.equal(qs("#results").dataset.state, "ready");
});

test("batch refuses ambiguous input and never claims a missing file was downloaded", async () => {
  const {api, qs, calls} = workbench("tabular-paste", "tabs-batch");
  qs("#batchFile").files = [{name:"x.csv", size:10}];
  qs("#batchText").value = "A,B\n1,2";
  await api.runBatchPredict();
  assert.match(qs("#messages").innerHTML, /同时/);
  assert.equal(calls.length, 0);
  qs("#batchFile").files = [];
  api.api = async () => ({ok:true, summary:{prediction_rows:0,error_rows:1}, rows:[]});
  await api.runBatchPredict();
  assert.match(qs("#resultSummary").textContent, /未返回/);
  assert.equal(qs("#results").dataset.state, "error");
});

test("HTTP and transport failures produce usable messages", async () => {
  const {api, context} = workbench("api");
  context.fetch = async () => ({status:429, ok:false, text:async () => "busy"});
  await assert.rejects(api.api("/api/config"), /频繁/);
  context.fetch = async () => { throw new TypeError(); };
  await assert.rejects(api.api("/api/config"), /网络/);
});
