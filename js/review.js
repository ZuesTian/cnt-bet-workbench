/* Quantitative checks for the three workflows. Keep user-entered strings as text. */
(function (app) {
  const $ = id => document.getElementById(id);
  const fmt = x => Number.isFinite(x) ? x.toLocaleString("zh-CN",{maximumFractionDigits:3}) : "—";
  const pct = x => Number.isFinite(x) ? fmt(x*100)+"%" : "—";
  let report;
  function clear() {
    report = null;
    $("reviewPanel").hidden = true;
    $("reviewBody").replaceChildren();
    $("accessControl").hidden = true;
    $("innerAccess").oninput = null;
  }
  function start(title, fields) {
    report = {version:1, title, unit:"m²/g", ...fields};
    $("reviewTitle").textContent = title;
    $("reviewPanel").hidden = false;
  }
  function line(text, warning=false) {
    const p = document.createElement("p");
    p.textContent = text;
    if (warning) p.className = "review-warning";
    $("reviewBody").append(p);
  }
  function table(header, rows) {
    const box = document.createElement("div");
    box.className = "audit-table";
    box.tabIndex = 0;
    const t = document.createElement("table");
    for (const [i,row] of [header,...rows].entries()) {
      const tr = t.insertRow();
      for (const [j,text] of row.entries()) {
        const cell = document.createElement(i && j ? "td" : "th");
        cell.textContent = text;
        tr.append(cell);
      }
    }
    box.append(t);
    $("reviewBody").append(box);
  }
  function geometry(model, baseline) {
    const note = "同心圆筒模型按数量 × 长度 × 各壁直径之和加权，层间距 0.34 nm，单面 1315 m²/g，已计纯度。内腔仅计最内壁，忽略束化、堵孔、杂质表面及端面，不能据此推断开口率。";
    start("结构贡献与内腔可达性", {model, baseline, note});
    const slider = $("innerAccess");
    $("accessControl").hidden = false;
    slider.value = "0";
    slider.oninput = () => {
      $("reviewBody").replaceChildren();
      const access = Number(slider.value)/100;
      $("accessValue").textContent = slider.value + "%";
      report.access = access;
      report.scenario = model.closed + access*model.inside;
      line("仅外壁 " + fmt(model.closed) + " → 当前假设 " + fmt(report.scenario) + " m²/g。内腔全部可达时为 " + fmt(model.closed+model.inside) + " m²/g。");
      if (Math.abs(model.closed-baseline) > 0.005*Math.max(1,baseline)) line("本地简化几何值与服务估算相差超过 0.5%，请核对结构参数和模型约定。",true);
      table(["组","数量 %","质量 %","外壁贡献","内壁增量"], model.groups.map(g=>[g.index,fmt(g.c),fmt(g.mass_pct),fmt(g.outer),fmt(g.innerMax*access)]));
      line(note + " 仅改变此处情景值，主结果保持原值。");
    };
    slider.oninput();
  }
  function prediction(family,data,base) {
    const assess = d => app.evaluation.domain(family,d.rows[0]);
    const current = assess(data);
    const previous = base ? assess(base) : null;
    const m = app.state.config?.model_status?.[family+"_bet"] || {};
    const validation = {source:m.metric_source, mae:m.mae, rmse:m.rmse, new_geometry_mae:m.new_geometry_mae, coverage:m.interval_holdout_coverage};
    const delta = previous ? current.bet-previous.bet : null;
    start("模型适用域与区间", {family,current,previous,delta,validation,model_version:app.state.config?.version});
    const scenarios = previous ? [previous,current] : [current];
    table(["样本","适用域","预测","P05–P95","相对跨度"], scenarios.map((r,i)=>[
      i ? "改动后":"当前", r.name,fmt(r.bet),r.low == null ? "待核实" : fmt(r.low)+"–"+fmt(r.high),pct(r.relative_span)]));
    if (previous) line("预测变化 " + fmt(delta) + " m²/g。参数对比仅反映模型响应，不能用于因果归因。");
    if (scenarios.some(s=>s.review)) line("需复核适用域或预测区间，建议补测同类样本。",true);
    if (current.nearest) line("邻近训练结构 " + String(current.nearest));
    if (Number.isFinite(current.feature_coverage)) line("工艺特征覆盖 " + pct(current.feature_coverage) + "，日期来源 " + (current.date_source || "未提供"));
    if (current.warnings?.length) line(Array.isArray(current.warnings) ? current.warnings.join(" · ") : String(current.warnings),true);
    if (Number.isFinite(m.mae)) {
      const source = m.metric_source === "deployed_hybrid_holdout" ? "留出验证" : m.metric_source === "group_validation" ? "分组验证" : "模型验证";
      line(source+" MAE "+fmt(m.mae)+"，RMSE "+fmt(m.rmse)+" m²/g。" +
        (Number.isFinite(m.new_geometry_mae) ? "新结构 MAE "+fmt(m.new_geometry_mae)+" m²/g。" : "") +
        (Number.isFinite(m.interval_holdout_coverage) ? "留出集区间覆盖 "+pct(m.interval_holdout_coverage)+"。" : ""));
    }
    line("相对跨度为区间宽度除以预测值。历史覆盖率不能保证单个样本的准确度。" +
      (data.linked_resistivity?.ok ? "联动电阻率范围仅反映 BET 变化，未经独立区间校准。" : ""));
  }
  const example = "实测,预测,下限,上限,分组\n180,175,155,195,结构 A\n200,205,185,225,结构 A\n190,185,165,205,结构 A\n160,195,175,215,结构 B\n170,190,170,210,结构 B";
  $("evaluateExample").onclick = () => {
    const field = $("evaluateText");
    field.value = example;
    field.dispatchEvent(new Event("input",{bubbles:true}));
  };
  function evaluate() {
    try {
      const text = $("evaluateText").value;
      const demo = text.trim() === example;
      const results = app.evaluation.evaluate(app.parsePastedRows(text).rows);
      const {overall:o,macro_mae,groups,rows} = results;
      app.setStatus("本机评估完成",demo ? "演示数据":"自备数据");
      $("primaryLabel").textContent = "平均绝对误差 MAE";
      $("primaryValue").classList.remove("empty-result");
      $("primaryValue").textContent = fmt(o.mae);
      $("primaryUnit").textContent = "m²/g";
      $("primaryMeta").textContent = o.n+" 条 · RMSE "+fmt(o.rmse)+" · R² "+fmt(o.r2);
      const note = "偏差为预测减实测，区间覆盖包含端点。单条或实测恒定时 R² 无定义。组间等权 MAE 为各组 MAE 的算术平均。";
      start(demo ? "演示数据 · 仅用于核对计算" : "自备样本 · 独立性需自行确认",{demo,results,note});
      if (groups.length) line("组间等权 MAE "+fmt(macro_mae)+" m²/g，按组内 MAE 降序排列。");
      table(["分组","n","MAE","RMSE","偏差","R²","覆盖","均宽"],[{group:"全部",...o},...groups].map(g=>[
        g.group,g.n,fmt(g.mae),fmt(g.rmse),fmt(g.bias),fmt(g.r2),pct(g.coverage),fmt(g.mean_width)]));
      line(note);
      if (o.n<10 || groups.some(g=>g.n<5)) line("总数不足 10 或有组少于 5 条，小样本误差容易波动。",true);
      line("绝对误差最大的记录（含表头，从第 2 行起）");
      table(["行","实测","预测","偏差","落在区间"], [...rows].sort((a,b)=>Math.abs(b.error)-Math.abs(a.error)).slice(0,5)
        .map(r=>[r.line,fmt(r.actual),fmt(r.predicted),fmt(r.error),r.low == null ? "—": r.actual>=r.low && r.actual<=r.high ? "是":"否"]));
    } catch (e) {
      clear();
      app.setStatus("评估失败");
      app.setMessage("error",e.message);
    }
  }
  $("reviewSave").onclick = () => {
    if (!report) return;
    const a = document.createElement("a");
    a.download = "CNT-BET-review.json";
    a.href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  };
  app.review = {clear,geometry,prediction,evaluate};
})(window.CNTBET);
