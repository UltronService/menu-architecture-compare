(function () {
  "use strict";

  /** @typedef {{
   *   title?: string;
   *   generatedAt?: string;
   *   source?: string;
   *   sourceNote?: string;
   *   brandCount?: number;
   *   brands?: Record<string, unknown>[];
   *   designPrinciples?: string[];
   *   modules?: TemplateModule[];
   *   edgeCases?: EdgeCase[];
   *   pending?: string[];
   * }} TemplatePayload */

  /** @typedef {{
   *   id: string;
   *   number: number;
   *   name: string;
   *   purpose: string;
   *   fields?: FieldDef[];
   *   rules?: RuleDef[];
   *   pricingModels?: Record<string, unknown>[];
   *   cases?: EdgeCase[];
   * }} TemplateModule */

  /** @typedef {{
   *   id: string;
   *   name: string;
   *   level?: string;
   *   required: string;
   *   description: string;
   *   applicableBrandCount?: number;
   *   applicableBrands?: string[];
   *   examples?: { brand: string; evidence: string }[];
   *   pending?: string[];
   *   note?: string;
   * }} FieldDef */

  /** @typedef {{
   *   id: string;
   *   text: string;
   *   required: string;
   *   applicableBrandCount?: number;
   *   applicableBrands?: string[];
   * }} RuleDef */

  /** @typedef {{
   *   id: string;
   *   name: string;
   *   brands?: string[];
   *   evidence?: string[];
   *   whyHard?: string;
   *   templateSolution?: string;
   * }} EdgeCase */

  /** @type {TemplatePayload | null} */
  let templatePayload = null;

  /** @type {{ requiredOnly: boolean; query: string }} */
  let fieldFilter = { requiredOnly: false, query: "" };

  let templateEventsBound = false;

  const els = {
    templateRoot: document.getElementById("template-root"),
    templateMeta: document.getElementById("template-meta"),
    templatePrinciples: document.getElementById("template-principles"),
    templatePriority: document.getElementById("template-priority"),
    templateModules: document.getElementById("template-modules"),
    templateEdge: document.getElementById("template-edge"),
    templatePending: document.getElementById("template-pending"),
    templateFieldSearch: document.getElementById("template-field-search"),
    templateRequiredOnly: document.getElementById("template-required-only"),
  };

  /**
   * @param {unknown} value
   * @returns {value is Record<string, unknown>}
   */
  function isObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  /**
   * @param {string} text
   * @returns {string}
   */
  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * @param {string} text
   * @returns {string}
   */
  function formatWithPendingTags(text) {
    if (!/待確認/.test(text)) {
      return escapeHtml(text);
    }
    return text
      .split(/(待確認)/g)
      .map((part) =>
        part === "待確認"
          ? '<span class="tag-pending">待確認</span>'
          : escapeHtml(part)
      )
      .join("");
  }

  /**
   * @param {string} required
   * @returns {string}
   */
  function requiredBadgeClass(required) {
    if (required.startsWith("必填")) {
      return "tag-required";
    }
    if (required.includes("待確認")) {
      return "tag-pending";
    }
    return "tag-optional";
  }

  /**
   * @param {FieldDef} field
   * @returns {boolean}
   */
  function fieldPassesFilter(field) {
    if (fieldFilter.requiredOnly && !field.required.startsWith("必填")) {
      return false;
    }
    const q = fieldFilter.query.trim().toLowerCase();
    if (!q) {
      return true;
    }
    const hay = [
      field.name,
      field.id,
      field.description,
      field.level ?? "",
      field.required,
      ...(field.applicableBrands ?? []),
      ...(field.examples ?? []).flatMap((ex) => [ex.brand, ex.evidence]),
      ...(field.pending ?? []),
      field.note ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  }

  /**
   * @param {FieldDef} field
   * @returns {string}
   */
  function renderFieldCard(field) {
    const examples =
      field.examples && field.examples.length
        ? `<ul class="field-examples">${field.examples
            .map(
              (ex) =>
                `<li><strong>${escapeHtml(ex.brand)}</strong>：${escapeHtml(ex.evidence)}</li>`
            )
            .join("")}</ul>`
        : "";
    const pending =
      field.pending && field.pending.length
        ? `<ul class="field-pending-list">${field.pending
            .map((p) => `<li><span class="tag-pending">${escapeHtml(p)}</span></li>`)
            .join("")}</ul>`
        : "";
    const note = field.note
      ? `<p class="field-note">${escapeHtml(field.note)}</p>`
      : "";
    const brandsSample = field.applicableBrands?.length
      ? `<details class="field-brands-details">
          <summary>適用品牌（${field.applicableBrandCount ?? field.applicableBrands.length}）</summary>
          <p class="brand-chips">${field.applicableBrands
            .map((b) => `<span class="brand-chip">${formatWithPendingTags(b)}</span>`)
            .join("")}</p>
        </details>`
      : "";

    return `<article class="field-card" data-field-id="${escapeHtml(field.id)}">
      <header class="field-card-head">
        <h4 class="field-name">${escapeHtml(field.name)}</h4>
        <div class="field-badges">
          <span class="${requiredBadgeClass(field.required)}">${escapeHtml(field.required)}</span>
          ${field.level ? `<span class="tag-muted">${escapeHtml(field.level)}</span>` : ""}
        </div>
      </header>
      <p class="field-desc">${escapeHtml(field.description)}</p>
      <p class="field-meta">覆蓋 <strong>${field.applicableBrandCount ?? "—"}</strong> 個品牌</p>
      ${examples}
      ${pending}
      ${note}
      ${brandsSample}
    </article>`;
  }

  /**
   * @param {TemplatePayload} data
   */
  function renderMeta(data) {
    if (!els.templateMeta) {
      return;
    }
    const parts = [
      data.sourceNote ? escapeHtml(data.sourceNote) : "",
      data.generatedAt ? `產生：${escapeHtml(data.generatedAt)}` : "",
      data.source ? `來源：${escapeHtml(data.source)}` : "",
      typeof data.brandCount === "number"
        ? `樣本品牌數：${data.brandCount}`
        : "",
    ].filter(Boolean);
    els.templateMeta.innerHTML = parts.map((p) => `<p>${p}</p>`).join("");
  }

  /**
   * @param {TemplatePayload} data
   */
  function renderPrinciples(data) {
    if (!els.templatePrinciples || !data.designPrinciples?.length) {
      return;
    }
    els.templatePrinciples.innerHTML = `<ul class="principle-list">${data.designPrinciples
      .map((p) => `<li>${escapeHtml(p)}</li>`)
      .join("")}</ul>`;
  }

  function renderPriority() {
    if (!els.templatePriority) {
      return;
    }
    els.templatePriority.innerHTML = `
      <div class="priority-stack">
        <div class="priority-card priority-card--top">
          <span class="priority-rank">最高</span>
          <h3>品項設定</h3>
          <p>單一品項的特殊規格、冷熱、甜度冰量或加料限制，優先於下方所有設定。</p>
        </div>
        <div class="priority-arrow" aria-hidden="true">↓ 覆蓋</div>
        <div class="priority-card priority-card--mid">
          <span class="priority-rank">次之</span>
          <h3>分類設定</h3>
          <p>分類預設規格欄、冷熱或加料限制；沒有品項專屬設定時套用在分類內全部品項。</p>
        </div>
        <div class="priority-arrow" aria-hidden="true">↓ 覆蓋</div>
        <div class="priority-card priority-card--base">
          <span class="priority-rank">預設</span>
          <h3>品牌預設</h3>
          <p>甜度冰量表、規格欄清單、品牌級促銷等；僅在分類與品項都沒覆寫時才生效。</p>
        </div>
      </div>
      <p class="priority-note">因此「奶蓋固定少冰」等特殊品項只要在後台改品項或分類設定即可，不必改程式。</p>`;
  }

  /**
   * @param {TemplatePayload} data
   */
  function renderModules(data) {
    if (!els.templateModules || !data.modules?.length) {
      return;
    }
    els.templateModules.innerHTML = data.modules
      .map((mod) => {
        const fields = mod.fields ?? [];
        const brandCoverage =
          fields.reduce(
            (max, f) => Math.max(max, f.applicableBrandCount ?? 0),
            0
          ) || 14;
        return `<details class="module-card">
          <summary class="module-summary">
            <span class="module-num">M${mod.number}</span>
            <span class="module-title">${escapeHtml(mod.name)}</span>
            <span class="module-stats">${fields.length} 欄位 · ${brandCoverage} 品牌</span>
          </summary>
          <div class="module-body">
            <p class="module-purpose">${escapeHtml(mod.purpose)}</p>
            ${renderModuleFields(fields)}
            ${renderModuleRules(mod.rules)}
            ${renderPricingModels(mod.pricingModels)}
          </div>
        </details>`;
      })
      .join("");
  }

  /**
   * @param {FieldDef[]} fields
   * @returns {string}
   */
  function renderModuleFields(fields) {
    const visible = fields.filter(fieldPassesFilter);
    const hidden = fields.length - visible.length;
    return `${
      hidden > 0
        ? `<p class="filter-hint">已篩選隱藏 ${hidden} 個欄位</p>`
        : ""
    }<div class="field-grid">${
      visible.length
        ? visible.map(renderFieldCard).join("")
        : '<p class="empty-hint">無符合篩選的欄位</p>'
    }</div>`;
  }

  /**
   * @param {RuleDef[] | undefined} rules
   * @returns {string}
   */
  function renderModuleRules(rules) {
    if (!rules?.length) {
      return "";
    }
    return `<div class="module-rules"><h4 class="subsection-label">模組規則</h4><ul class="rule-list">${rules
      .map(
        (r) =>
          `<li><span class="${requiredBadgeClass(r.required)}">${escapeHtml(r.required)}</span> ${escapeHtml(r.text)} <span class="rule-meta">（${r.applicableBrandCount ?? "—"} 品牌）</span></li>`
      )
      .join("")}</ul></div>`;
  }

  /**
   * @param {unknown[] | undefined} pricingModels
   * @returns {string}
   */
  function renderPricingModels(pricingModels) {
    if (!pricingModels?.length) {
      return "";
    }
    return `<div class="pricing-models"><h4 class="subsection-label">計價模型</h4><div class="pricing-grid">${pricingModels
      .map((pm) => {
        if (!isObject(pm)) {
          return "";
        }
        const name = typeof pm.name === "string" ? pm.name : "—";
        const how = typeof pm.how === "string" ? pm.how : "";
        const note = typeof pm.note === "string" && pm.note ? pm.note : "";
        const count =
          typeof pm.applicableBrandCount === "number" ? pm.applicableBrandCount : "—";
        const examples = Array.isArray(pm.examples)
          ? pm.examples
              .map((ex) => {
                if (!isObject(ex)) {
                  return "";
                }
                const brand = typeof ex.brand === "string" ? ex.brand : "";
                const evidence = typeof ex.evidence === "string" ? ex.evidence : "";
                return `<li><strong>${escapeHtml(brand)}</strong>：${escapeHtml(evidence)}</li>`;
              })
              .join("")
          : "";
        return `<article class="pricing-card"><h5>${escapeHtml(name)}</h5><p>${escapeHtml(how)}</p>${
          note ? `<p class="pricing-note">${escapeHtml(note)}</p>` : ""
        }<span class="tag-muted">${count} 品牌</span>${
          examples ? `<ul class="field-examples">${examples}</ul>` : ""
        }</article>`;
      })
      .join("")}</div></div>`;
  }

  /**
   * @param {TemplatePayload} data
   */
  function renderEdgeCases(data) {
    if (!els.templateEdge || !data.edgeCases?.length) {
      return;
    }
    els.templateEdge.innerHTML = data.edgeCases
      .map((c) => {
        const evidence =
          c.evidence?.map((e) => `<li>${escapeHtml(e)}</li>`).join("") ?? "";
        const brands =
          c.brands?.map((b) => `<span class="brand-chip">${formatWithPendingTags(b)}</span>`).join("") ??
          "";
        return `<article class="edge-card" id="edge-${escapeHtml(c.id)}">
          <header class="edge-head"><span class="edge-id">${escapeHtml(c.id)}</span><h3>${escapeHtml(c.name)}</h3></header>
          <p class="edge-label">相關品牌</p><p class="brand-chips">${brands}</p>
          <p class="edge-label">實際現象</p><ul class="edge-evidence">${evidence}</ul>
          <p class="edge-label">為何一般後台難裝</p><p>${escapeHtml(c.whyHard ?? "")}</p>
          <p class="edge-label">模板作法（不用改程式）</p><p class="edge-solution">${escapeHtml(c.templateSolution ?? "")}</p>
        </article>`;
      })
      .join("");
  }

  /**
   * @param {TemplatePayload} data
   */
  function renderPendingList(data) {
    if (!els.templatePending || !data.pending?.length) {
      return;
    }
    els.templatePending.innerHTML = `<ul class="pending-global-list">${data.pending
      .map(
        (item) =>
          `<li><span class="tag-pending">${formatWithPendingTags(item)}</span></li>`
      )
      .join("")}</ul>`;
  }

  function rerenderFieldViews() {
    if (!templatePayload) {
      return;
    }
    renderModules(templatePayload);
  }

  function bindTemplateEvents() {
    if (templateEventsBound) {
      return;
    }
    templateEventsBound = true;
    els.templateFieldSearch?.addEventListener("input", () => {
      fieldFilter.query = els.templateFieldSearch?.value ?? "";
      rerenderFieldViews();
    });
    els.templateRequiredOnly?.addEventListener("change", () => {
      fieldFilter.requiredOnly = Boolean(els.templateRequiredOnly?.checked);
      rerenderFieldViews();
    });
  }

  /**
   * @param {TemplatePayload} data
   */
  function renderTemplateView(data) {
    templatePayload = data;
    renderMeta(data);
    renderPrinciples(data);
    renderPriority();
    renderModules(data);
    renderEdgeCases(data);
    renderPendingList(data);
    bindTemplateEvents();
  }

  /**
   * @returns {Promise<TemplatePayload>}
   */
  async function fetchTemplateSpec() {
    const res = await fetch("data/universal-template-spec.json", {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(
        `無法載入 data/universal-template-spec.json（HTTP ${res.status}）`
      );
    }
    const json = await res.json();
    if (!isObject(json)) {
      throw new Error("universal-template-spec.json 根物件無效");
    }
    if (!Array.isArray(json.modules)) {
      throw new Error("universal-template-spec.json 缺少 modules 陣列");
    }
    return /** @type {TemplatePayload} */ (json);
  }

  window.MenuTemplateView = {
    fetchTemplateSpec,
    renderTemplateView,
  };
})();