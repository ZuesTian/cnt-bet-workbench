/* tabs-quick.js -- TEM quick estimate tab */
window.CNTBET = window.CNTBET || {};

function quickSummary(data) {
  const lines = [data.summary || ""];
  const quick = data.quick_resistivity || null;
  if (quick?.ok) {
    const row = quick.rows?.[0] || {};
    const unit = quick.unit || row.resistivity_unit || "mΩ·cm";
    const details = [];
    if (!(data.summary || "").includes("快速粉末电阻率")) {
      details.unshift("快速粉末电阻率：" + CNTBET.formatValue(row.rho_recommended_mohm_cm ?? row.rho_recommended) + " " + unit);
    }
    details.push("可信度：" + CNTBET.displayValue(row.resistivity_prediction_confidence || "low", "resistivity_prediction_confidence"));
    lines.push("", ...details);
  }
  return lines.join("\n");
}

CNTBET.runQuick = async function () {
  CNTBET.setStatus("计算中..."); CNTBET.setMessage("", "");
  try {
    const rawActual = CNTBET.qs("#quickActual").value.trim();
    const payload = {
      purity_pct: Number(CNTBET.qs("#quickPurity").value),
      bet_actual: rawActual === "" ? null : Number(rawActual),
      compact_density_g_cm3: Number(CNTBET.qs("#quickCompactDensity").value),
      rows: CNTBET.collectTemRows(),
    };
    if (!(payload.purity_pct > 0 && payload.purity_pct <= 100)) throw new Error("纯度必须大于 0 且不超过 100%。");
    if (payload.compact_density_g_cm3 <= 0 || !Number.isFinite(payload.compact_density_g_cm3)) throw new Error("压实密度必须大于 0。");
    if (CNTBET.qs("#quickActual").validity?.badInput ||
        (rawActual && (!Number.isFinite(payload.bet_actual) || payload.bet_actual < 0))) throw new Error("实测 BET 应为非负数或留空。");
    if (!payload.rows.length) throw new Error("请至少填写一行 TEM 结构数据。");
    let total = 0;
    for (const [i, row] of payload.rows.entries()) {
      if (![row.wall_count, row.diameter_nm, row.length_um].every(n => Number.isFinite(n) && n > 0) ||
          !(row.count_ratio_pct >= 0 && row.count_ratio_pct <= 100)) {
        throw new Error("第 " + (i + 1) + " 行的层数、外径和长度应大于 0，占比应为 0–100%。");
      }
      total += row.count_ratio_pct;
      if (row.wall_count < 1 || row.diameter_nm <= 0.68 * (row.wall_count - 1)) {
        throw new Error("第 " + (i + 1) + " 行几何不合理，请检查层数及外径（按层间距 0.34 nm 计算）。");
      }
    }
    if (Math.abs(total - 100) > 0.1 + 1e-9) throw new Error("各行占比之和应为 100%（允许 0.1 个百分点的舍入误差）。");
    const geometry = CNTBET.evaluation?.geometry(payload);
    const data = await CNTBET.api("/api/quick-estimate", payload);
    if (!Number.isFinite(data.metrics?.bet_physics)) throw new Error("服务未返回有效理论 BET，请重新计算。");
    CNTBET.setStatus("快速估算完成");
    CNTBET.setMetrics(data.metrics);
    CNTBET.setResult(data, quickSummary(data), data.detail);
    CNTBET.review?.geometry(geometry, data.metrics.bet_physics);
  } catch (err) {
    CNTBET.setStatus("快速估算失败"); CNTBET.setMessage("error", err.message);
  }
};
