/* init.js -- Bootstrap and wire all event listeners */
window.CNTBET = window.CNTBET || {};

CNTBET.wireTabs = function () {
  CNTBET.qsa(".mode-tabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (busy || btn.classList.contains("active")) return;
      CNTBET.qsa(".mode-tabs button").forEach((item) => {
        item.classList.toggle("active", item === btn);
        if (item === btn) item.setAttribute("aria-current", "page");
        else item.removeAttribute("aria-current");
      });
      CNTBET.qsa(".mode-panel").forEach((panel) => panel.classList.toggle("active", panel.id === "panel-" + btn.dataset.mode));
      CNTBET.qs("#workspaceTitle").textContent = CNTBET.MODE_TITLES[btn.dataset.mode] || "CNT-BET";
      CNTBET.clearResult();
      window.scrollTo({top: 0});
    });
  });
};

CNTBET.syncResistivityFamilyAvailability = function () {
  const select = CNTBET.qs("#resistivityFamily");
  const status = CNTBET.state.config?.model_status || {};
  let firstReady = "";
  Array.from(select.options).forEach((option) => {
    const item = status[option.value + "_resistivity"] || {};
    const ready = item.status === "ready";
    option.disabled = !ready;
    option.title = ready ? "" : "该模型暂不可用于定量预测";
    if (!ready && !option.dataset.baseLabel) option.dataset.baseLabel = option.textContent;
    if (ready && option.dataset.baseLabel) option.textContent = option.dataset.baseLabel;
    if (!ready) option.textContent = (option.dataset.baseLabel || option.textContent).replace(/（不可用）$/, "") + "（不可用）";
    if (ready && !firstReady) firstReady = option.value;
  });
  if (select.selectedOptions[0]?.disabled && firstReady) {
    select.value = firstReady;
  }
};

let busy = false;

function bindAction(selector, action) {
  const button = CNTBET.qs(selector);
  button.addEventListener("click", async () => {
    if (busy || button.disabled) return;
    busy = true;
    const mode = CNTBET.qs(".mode-tabs .active").dataset.mode;
    // Preserve controls that were already disabled before the request.
    const controls = CNTBET.qsa(".mode-tabs button:enabled, .input-card :is(input,select,textarea,button):enabled");
    controls.forEach(item => { item.disabled = true; });
    const results = CNTBET.qs("#results");
    try {
      CNTBET.clearResult(true);
      await action();
      const top = results.getBoundingClientRect().top;
      if (CNTBET.qs(".mode-tabs .active").dataset.mode === mode && (top < 0 || top > window.innerHeight * .7)) {
        results.scrollIntoView({ block: "start" });
      }
    } finally {
      controls.forEach(item => { item.disabled = false; });
      busy = false;
    }
  });
}

(async function init() {
  const batchFile = CNTBET.qs("#batchFile");
  const clearFile = CNTBET.qs("#clearBatchFile");
  batchFile.addEventListener("change", () => { clearFile.hidden = !batchFile.files.length; });
  clearFile.addEventListener("click", () => {
    batchFile.value = "";
    clearFile.hidden = true;
    CNTBET.clearResult();
    batchFile.focus();
  });
  CNTBET.qs(".input-card").addEventListener("input", () => CNTBET.clearResult());
  CNTBET.wireTabs();
  CNTBET.renderFields("#predictFields", "mwcnt");
  CNTBET.renderFields("#resistivityFields", "resistivity");
  CNTBET.renderTemRows([]);
  const edited = new Set();
  for (const selector of ["#predictFields", "#resistivityFields", "#temTable"]) {
    CNTBET.qs(selector).addEventListener("input", () => edited.add(selector), {once: true});
  }
  CNTBET.qs("#temTable").addEventListener("input", CNTBET.updateRatios);
  CNTBET.qs("#addTemRow").addEventListener("click", () => {
    edited.add("#temTable");
    CNTBET.clearResult();
    const tr = CNTBET.appendTemRow();
    CNTBET.updateRatios();
    tr.querySelector("input").select();
  });
  bindAction("#quickRun", CNTBET.runQuick);
  bindAction("#predictRun", CNTBET.runPredict);
  bindAction("#explainRun", CNTBET.runExplain);
  bindAction("#whatIfRun", CNTBET.runWhatIf);
  bindAction("#resistivityRun", CNTBET.runResistivity);
  bindAction("#batchClipboard", CNTBET.readBatchClipboard);
  bindAction("#batchPreviewRun", CNTBET.runImportPreview);
  bindAction("#batchPredictRun", CNTBET.runBatchPredict);
  bindAction("#evaluateRun", CNTBET.review.evaluate);
  bindAction("#inverseRun", CNTBET.runInverse);
  CNTBET.qs("#predictFamily").addEventListener("change", (event) => CNTBET.renderFields("#predictFields", event.target.value));
  CNTBET.qs("#inverseFamily").addEventListener("change", (event) => {
    CNTBET.qs("#targetBet").value = event.target.value === "swcnt" ? 800 : 220;
  });
  const actions = CNTBET.qsa(".actions button:enabled");
  actions.forEach(button => { button.disabled = true; });
  try {
    CNTBET.state.config = await CNTBET.api("/api/config");
    CNTBET.qs(".service-state")?.classList.add("online");
    CNTBET.qs("#serviceText").textContent = "API 在线";
    CNTBET.qs("#version").textContent = "v" + CNTBET.state.config.version;
    CNTBET.renderModelStatus();
    CNTBET.syncResistivityFamilyAvailability();
    if (!edited.has("#temTable")) CNTBET.renderTemRows(CNTBET.state.config.default_quick_rows);
    if (!edited.has("#predictFields")) CNTBET.renderFields("#predictFields", CNTBET.qs("#predictFamily").value);
    if (!edited.has("#resistivityFields")) CNTBET.renderFields("#resistivityFields", "resistivity");
  } catch (err) {
    CNTBET.qs("#modelStatus").textContent = "暂时无法读取模型配置";
    CNTBET.setStatus("服务不可用");
    CNTBET.setMessage("error", err.message + " 请确认分析服务已启动，再刷新页面。");
    CNTBET.qs(".service-state")?.classList.add("offline");
    CNTBET.qs("#serviceText").textContent = "API 离线";
  } finally {
    actions.forEach(button => { button.disabled = false; });
  }
})();
