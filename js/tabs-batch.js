/* tabs-batch.js -- limited public batch prediction */
window.CNTBET = window.CNTBET || {};

async function batchPayloadBase() {
  const file = CNTBET.qs("#batchFile").files?.[0];
  const text = CNTBET.qs("#batchText").value;
  if (file && text.trim()) throw new Error("已同时提供文件和粘贴内容。请清除其中一种后再继续。");
  if (file) {
    if (!file.size) throw new Error("所选文件为空。");
    if (file.size > 1024 * 1024) throw new Error("文件不能超过 1 MB。");
    const suffix = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    if (![".csv", ".xlsx", ".xlsm"].includes(suffix)) throw new Error("仅支持 CSV、XLSX 或 XLSM 文件。");
    return { filename: file.name, content_base64: await CNTBET.fileToBase64(file) };
  }
  if (!text.trim()) throw new Error("请上传文件或粘贴 Excel / CSV 表格。");
  const normalized = CNTBET.normalizePastedTable(text);
  return { filename: "pasted.csv", text: normalized.csv };
}

CNTBET.readBatchClipboard = async function () {
  try {
    if (!navigator.clipboard?.readText) throw new Error("当前浏览器不允许直接读取剪贴板，请在文本框中按 Ctrl+V。");
    const text = await navigator.clipboard.readText();
    if (!text.trim()) throw new Error("剪贴板中没有文本数据。");
    const preview = CNTBET.normalizePastedTable(text);
    CNTBET.qs("#batchText").value = text;
    CNTBET.clearResult();
    CNTBET.setStatus("等待预览");
    CNTBET.setMessage("success", `已读取 ${preview.delimiterLabel}：${preview.columnCount} 列、${preview.rowCount} 行。请点击预览确认。`);
  } catch (error) {
    CNTBET.setStatus("读取剪贴板失败");
    CNTBET.setMessage("error", error.name === "NotAllowedError" ? "浏览器未授权读取剪贴板，请在文本框中按 Ctrl+V。" : error.message);
  }
};

CNTBET.runImportPreview = async function () {
  CNTBET.setStatus("正在预览");
  CNTBET.setMessage("", "");
  try {
    const data = await CNTBET.api("/api/import-preview", await batchPayloadBase());
    CNTBET.setStatus("预览完成", data.row_count + " 行");
    CNTBET.setMetrics({ row_count: data.row_count, column_count: data.columns.length });
    CNTBET.setResult(data, "已识别 " + data.columns.length + " 列", data.rows);
  } catch (err) {
    CNTBET.setStatus("预览失败");
    CNTBET.setMessage("error", err.message);
  }
};

CNTBET.runBatchPredict = async function () {
  CNTBET.setStatus("正在批量预测");
  CNTBET.setMessage("", "");
  try {
    const payload = await batchPayloadBase();
    payload.task = CNTBET.qs("#batchTask").value;
    payload.family = CNTBET.qs("#batchFamily").value;
    const data = await CNTBET.api("/api/batch-predict", payload);
    CNTBET.setStatus("批量预测完成", data.summary.prediction_rows + " 成功 / " + data.summary.error_rows + " 失败");
    CNTBET.setMetrics(data.summary);
    if (data.download?.content_base64) {
      CNTBET.downloadBase64(data.download);
      CNTBET.setResult(data, "报告已生成并开始下载", data.rows);
    } else {
      CNTBET.qs("#statusText").textContent = "缺少报告，请检查明细";
      CNTBET.setResult(data, "服务未返回可下载的报告，请核对明细。", data.rows);
      CNTBET.setMessage("error", "本次未获得报告文件。");
    }
    if (data.errors?.length) CNTBET.setMessage("error", "有 " + data.errors.length + " 行需要检查。");
  } catch (err) {
    CNTBET.setStatus("批量预测失败");
    CNTBET.setMessage("error", err.message);
  }
};
