/* Closed-wall geometry and held-out evaluation. Inputs never leave this module. */
(function (root) {
  const spacing = 0.34, externalArea = 1315;

  function geometry({purity_pct: purity, rows}) {
    const groups = rows.map(({wall_count:n, diameter_nm:d, length_um:l, count_ratio_pct:c}, index) => {
      const inner = d - 2 * spacing * (n - 1);
      const walls = n * (d + inner) / 2;
      const weight = c * l * walls;
      if (![n,d,l,c,inner,weight].every(Number.isFinite) || n < 1 || inner <= 0 || l <= 0 || c < 0) {
        throw new Error("第 " + (index + 1) + " 行结构参数超出同心圆筒模型范围。");
      }
      return {index:index+1, n, d, l, c, inner, walls, weight};
    });
    const total = groups.reduce((sum, g) => sum+g.weight, 0);
    if (!(total > 0 && Number.isFinite(total) && purity > 0 && purity <= 100)) throw new Error("请检查纯度和质量权重。");
    let closed = 0, inside = 0;
    for (const g of groups) {
      g.mass_pct = 100 * (g.weight / total);
      const k = externalArea * (purity / 100) * (g.weight / total);
      g.outer = k * (g.d / g.walls);
      g.innerMax = k * (g.inner / g.walls);
      closed += g.outer;
      inside += g.innerMax;
    }
    return {purity_pct:purity, spacing_nm:spacing, outer_m2_g:externalArea, closed, inside, groups};
  }

  function metrics(rows) {
    const n = rows.length;
    const mean = fn => rows.reduce((sum,row) => sum + fn(row),0) / n;
    const actual = mean(r=>r.actual);
    const mse = mean(r=>r.error ** 2);
    const variance = mean(r=>(r.actual-actual) ** 2);
    const bounded = rows[0].low != null;
    return {n, mae:mean(r=>Math.abs(r.error)), rmse:Math.sqrt(mse), bias:mean(r=>r.error),
      r2: rows.every(r=>r.actual === rows[0].actual) || !variance ? null : 1 - mse/variance,
      coverage: bounded ? mean(r=>Number(r.low <= r.actual && r.actual <= r.high)) : null,
      mean_width: bounded ? mean(r=>r.high-r.low) : null};
  }

  function evaluate([header,...data]) {
    const labels = new Map([
      ["实测","actual"],["bet_actual","actual"],["预测","predicted"],["bet_predicted","predicted"],
      ["下限","low"],["p05","low"],["bet_predicted_p05","low"],["上限","high"],["p95","high"],["bet_predicted_p95","high"],["分组","group"]
    ]);
    const keys = header.map(k=>labels.get(k.toLowerCase()) || k.toLowerCase());
    if (!data.length || !keys.includes("actual") || !keys.includes("predicted") ||
        keys.some(k=>!["actual","predicted","low","high","group"].includes(k)) || new Set(keys).size !== keys.length ||
        keys.includes("low") !== keys.includes("high")) throw new Error("请使用表头「实测,预测」，可选「下限,上限」及「分组」，不要重复或添加其他列。");
    function parse(row,index) {
      const result = {line:index+2};
      keys.forEach((k,i) => {
        const v = row[i]?.trim() || "";
        if (k === "group" && v && v.length <= 80) result[k] = v;
        else if (k !== "group" && /^(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(v) && Number(v) <= 1e9) result[k] = Number(v);
        else throw new Error("第 " + result.line + " 行的「" + header[i] + "」无效，请检查空值、数值及组名长度。");
      });
      if (result.low > result.high) throw new Error("第 " + result.line + " 行区间上下限颠倒。");
      result.error = result.predicted - result.actual;
      return result;
    }
    const rows = data.map(parse);
    const buckets = new Map();
    if (keys.includes("group")) for (const r of rows) {
      if (!buckets.has(r.group)) buckets.set(r.group, []);
      buckets.get(r.group).push(r);
    }
    const groups = Array.from(buckets, ([group,part])=>({group,...metrics(part)})).sort((a,b)=>b.mae-a.mae);
    const macro_mae = groups.length ? groups.reduce((sum,g)=>sum+g.mae,0)/groups.length : null;
    return {overall:metrics(rows), macro_mae, groups, rows};
  }

  function domain(family, row) {
    const mw = family === "mwcnt";
    const code = (mw ? row.geometry_match : row.domain_status) || "unknown";
    const name = new Map([["known_geometry","已知结构"],["near_known_geometry","相近结构"],["new_geometry","新结构"],
      ["in_domain","训练域内"],["out_of_domain","训练域外"]]).get(code) || "适用域待核实";
    const {BET_predicted:bet, BET_predicted_p05:lo, BET_predicted_p95:hi} = row;
    const interval = [lo,hi].every(Number.isFinite) && lo >= 0 && lo <= bet && bet <= hi;
    return {code,name,bet, review:!["known_geometry","in_domain"].includes(code) || !interval,
      low:interval ? lo:null, high:interval ? hi:null, relative_span:interval && bet>0 ? (hi-lo)/bet:null,
      warnings:mw ? row.geometry_warning : row.domain_warnings, nearest:row.nearest_training_geometry,
      method:row.prediction_interval_method, feature_coverage:row.process_feature_coverage,
      date_source:row.production_date_source};
  }

  const evaluation = {geometry, evaluate, domain};
  if (typeof module !== "undefined" && module.exports) module.exports = evaluation;
  else root.CNTBET.evaluation = evaluation;
})(globalThis);
