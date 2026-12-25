(function () {
  "use strict";

  const EXPECTED_BRAND_COUNT = 14;
  const PENDING_RE = /待確認/;

  /** @typedef {{
   *   generatedAt?: string;
   *   topic?: string;
   *   source?: string;
   *   sourceImageCount?: number;
   *   brandCount?: number;
   *   note?: string;
   *   analysisDimensions?: { id: number; name: string; question: string }[];
   *   structureTypes?: StructureType[];
   *   comparisonMatrix?: MatrixRow[];
   *   brands?: DataBrand[];
   *   mergedRowFinding?: Record<string, unknown>;
   *   pending?: string[];
   * }} DataStructurePayload */

  /** @typedef {{
   *   id: string;
   *   name: string;
   *   brands?: string[];
   *   coreDifference?: string;
   *   backendFocus?: string[];
   * }} StructureType */

  /** @typedef {{
   *   brandName: string;
   *   typeId: string;
   *   itemFields: string;
   *   mergedRows: string;
   *   pricing: string;
   *   sugarIceRules: string;
   *   toppings: string;
   *   extraTables: string;
   * }} MatrixRow */

  /** @typedef {Record<string, unknown>} DataBrand */

  /** @type {DataStructurePayload | null} */
  let dsPayload = null;

  /** @type {{
   *   typeId: string;
   *   pricing: string;
   *   extraTables: string;
   *   query: string;
   * }} */
  let dsFilter = {
    typeId: "",
    pricing: "",
    extraTables: "",
    query: "",
  };

  let dsEventsBound = false;

  const els = {
    dsMeta: document.getElementById("ds-meta"),
    dsTypes: document.getElementById("ds-types"),
    dsMatrixTbody: document.getElementById("ds-matrix-tbody"),
    dsResultCount: document.getElementById("ds-result-count"),
    dsBrands: document.getElementById("ds-brands"),
    dsSearch: document.getElementById("ds-search"),
    dsFilterType: document.getElementById("ds-filter-type"),
    dsFilterPricing: document.getElementById("ds-filter-pricing"),
    dsFilterExtra: document.getElementById("ds-filter-extra"),
    dsPending: document.getElementById("ds-pending"),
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
    if (!PENDING_RE.test(text)) {
      return escapeHtml(text);
    }
    return text
      .split(/(待確認)/g)
      .map((part) =>
        part === "待確認" ? '<span class="tag-pending">待確認</span>' : escapeHtml(part)
      )
      .join("");
  }

  /**
   * @param {string} text
   * @returns {("single" | "ml" | "lbottle" | "ratio" | "qty")[]}
   */
  function getPricingBuckets(text) {
    /** @type {Set<"single" | "ml" | "lbottle" | "ratio" | "qty">} */
    const set = new Set();
    if (/單一|只有一個價|單一規格|單一價格/.test(text)) {
      set.add("single");
    }
    if (/M[／\/]L|M、L|中[／\/]大|中／大/.test(text)) {
      set.add("ml");
    }
    if (/L[／\/]瓶|瓶裝|「瓶」/.test(text)) {
      set.add("lbottle");
    }
    if (/茶乳|乳茶|做法比例/.test(text)) {
      set.add("ratio");
    }
    if (/入數|2入|4入|6入|數量型|點心/.test(text)) {
      set.add("qty");
    }
    return [...set];
  }

  /**
   * @param {string} text
   * @returns {boolean}
   */
  function hasSignificantExtraTables(text) {
    if (/未見點心、周邊或促銷/.test(text)) {
      return false;
    }
    if (/只需要門市|沒有點心/.test(text) && !/需要/.test(text)) {
      return false;
    }
    return (
      /需要|點心|周邊|促銷|人氣|編號主檔|除外品項|家庭號|升級選項|季節月份|空瓶|袋類/.test(
        text
      ) || text.trim().length > 28
    );
  }

  /**
   * @param {DataStructurePayload} data
   */
  function validatePayload(data) {
    if (data.brandCount !== EXPECTED_BRAND_COUNT) {
      throw new Error(
        `data-structure-compare.json：brandCount 應為 ${EXPECTED_BRAND_COUNT}（目前 ${data.brandCount}）`
      );
    }
    if (!Array.isArray(data.brands) || data.brands.length !== EXPECTED_BRAND_COUNT) {
      throw new Error("data-structure-compare.json：brands 須為 14 筆。");
    }
    if (!Array.isArray(data.structureTypes) || data.structureTypes.length !== 4) {
      throw new Error("data-structure-compare.json：structureTypes 須為 4 筆。");
    }
    if (!Array.isArray(data.comparisonMatrix) || data.comparisonMatrix.length !== 14) {
      throw new Error("data-structure-compare.json：comparisonMatrix 須為 14 筆。");
    }
  }

  /**
   * @param {DataStructurePayload} data
   */
  function renderMeta(data) {
    if (!els.dsMeta) {
      return;
    }
    const lines = [
      data.topic ? `主題：${data.topic}` : "",
      data.source ? `來源：${data.source}` : "",
      data.sourceImageCount !== undefined ? `來源圖片 ${data.sourceImageCount} 張` : "",
      data.generatedAt ? `產生時間：${data.generatedAt}` : "",
      data.note ?? "",
    ].filter(Boolean);
    els.dsMeta.innerHTML = lines
      .map((line) => `<p>${formatWithPendingTags(line)}</p>`)
      .join("");
  }

  /**
   * @param {DataStructurePayload} data
   */
  function renderTypeCards(data) {
    if (!els.dsTypes || !data.structureTypes) {
      return;
    }
    els.dsTypes.innerHTML = data.structureTypes
      .map((st) => {
        const brandCount = st.brands?.length ?? 0;
        const active = dsFilter.typeId === st.id ? " archetype-card--active" : "";
        const repBrands = (st.brands ?? [])
          .map((b) => `<span class="brand-chip">${formatWithPendingTags(b)}</span>`)
          .join("");
        const focus = (st.backendFocus ?? [])
          .map((p) => `<li>${formatWithPendingTags(p)}</li>`)
          .join("");
        return `<article class="archetype-card ds-type-card${active}" data-type-id="${escapeHtml(st.id)}" tabindex="0" role="button" aria-pressed="${dsFilter.typeId === st.id ? "true" : "false"}">
          <header class="archetype-card-head">
            <span class="archetype-id">類型 ${escapeHtml(st.id)}</span>
            <h3>${formatWithPendingTags(st.name)}</h3>
            <span class="archetype-count">${brandCount} 品牌</span>
          </header>
          <p class="archetype-rep-label">代表品牌</p>
          <div class="brand-chips">${repBrands}</div>
          <p class="archetype-sub">後台資料結構核心差異</p>
          <p class="ds-core-diff">${formatWithPendingTags(st.coreDifference ?? "")}</p>
          <ul class="archetype-list">${focus}</ul>
        </article>`;
      })
      .join("");
  }

  /**
   * @param {MatrixRow} row
   * @returns {string}
   */
  function buildMatrixSearchText(row) {
    return [
      row.brandName,
      row.typeId,
      row.itemFields,
      row.mergedRows,
      row.pricing,
      row.sugarIceRules,
      row.toppings,
      row.extraTables,
    ]
      .join(" ")
      .toLowerCase();
  }

  /**
   * @param {MatrixRow} row
   * @returns {boolean}
   */
  function matrixRowMatches(row) {
    if (dsFilter.typeId && row.typeId !== dsFilter.typeId) {
      return false;
    }
    if (dsFilter.pricing) {
      const buckets = getPricingBuckets(row.pricing);
      if (!buckets.includes(/** @type {"single" | "ml" | "lbottle" | "ratio" | "qty"} */ (dsFilter.pricing))) {
        return false;
      }
    }
    if (dsFilter.extraTables === "yes" && !hasSignificantExtraTables(row.extraTables)) {
      return false;
    }
    if (dsFilter.extraTables === "no" && hasSignificantExtraTables(row.extraTables)) {
      return false;
    }
    const q = dsFilter.query.trim().toLowerCase();
    if (q && !buildMatrixSearchText(row).includes(q)) {
      return false;
    }
    return true;
  }

  /**
   * @param {DataBrand} brand
   * @returns {boolean}
   */
  function brandCardMatches(brand) {
    const name = String(brand.brandName ?? "");
    const matrix = dsPayload?.comparisonMatrix?.find((r) => r.brandName === name);
    if (!matrix) {
      return false;
    }
    return matrixRowMatches(matrix);
  }

  /**
   * @param {string} brandName
   * @returns {string}
   */
  function keyDifferenceFor(brandName) {
    const b = dsPayload?.brands?.find((x) => String(x.brandName) === brandName);
    if (!b) {
      return "—";
    }
    return String(b.keyDifference ?? "—");
  }

  function renderMatrix() {
    if (!els.dsMatrixTbody || !dsPayload?.comparisonMatrix) {
      return;
    }
    const list = dsPayload.comparisonMatrix.filter(matrixRowMatches);
    if (els.dsResultCount) {
      els.dsResultCount.textContent = `矩陣與品牌卡：顯示 ${list.length}／${EXPECTED_BRAND_COUNT} 品牌`;
    }
    if (list.length === 0) {
      els.dsMatrixTbody.innerHTML =
        '<tr><td colspan="8" class="empty-cell">沒有符合條件的資料，請調整篩選或搜尋。</td></tr>';
      return;
    }
    els.dsMatrixTbody.innerHTML = list
      .map((row) => {
        const mergedCls = /未見/.test(row.mergedRows) && !/有一筆/.test(row.mergedRows)
          ? "ds-cell-ok"
          : "ds-cell-note";
        return `<tr data-type="${escapeHtml(row.typeId)}">
          <th scope="row" class="ds-brand-cell">${formatWithPendingTags(row.brandName)} <span class="tag-arch">類型 ${escapeHtml(row.typeId)}</span></th>
          <td>${formatWithPendingTags(row.itemFields)}</td>
          <td class="${mergedCls}">${formatWithPendingTags(row.mergedRows)}</td>
          <td>${formatWithPendingTags(row.pricing)}</td>
          <td>${formatWithPendingTags(row.sugarIceRules)}</td>
          <td>${formatWithPendingTags(row.toppings)}</td>
          <td>${formatWithPendingTags(row.extraTables)}</td>
          <td class="ds-key-diff">${formatWithPendingTags(keyDifferenceFor(row.brandName))}</td>
        </tr>`;
      })
      .join("");
  }

  function renderBrandCards() {
    if (!els.dsBrands || !dsPayload?.brands) {
      return;
    }
    const list = dsPayload.brands.filter(brandCardMatches);
    if (list.length === 0) {
      els.dsBrands.innerHTML =
        '<p class="empty-hint">沒有符合條件的品牌，請調整篩選或搜尋。</p>';
      return;
    }
    els.dsBrands.innerHTML = list
      .map((b) => {
        const name = String(b.brandName ?? "—");
        const typeId = String(b.typeId ?? "");
        const total = b.totalItems;
        const nameHtml =
          b.brandNameConfirmed === false
            ? `${formatWithPendingTags(name)} <span class="tag-pending">品牌待確認</span>`
            : formatWithPendingTags(name);
        const item = isObject(b.itemFields) ? b.itemFields : {};
        const merged = isObject(b.mergedRows) ? b.mergedRows : {};
        const pricing = isObject(b.pricing) ? b.pricing : {};
        const sugar = isObject(b.sugarIceRules) ? b.sugarIceRules : {};
        const toppings = isObject(b.toppings) ? b.toppings : {};
        const extra = isObject(b.extraTables) ? b.extraTables : {};
        const pending = Array.isArray(b.pending)
          ? b.pending.map((p) => `<li>${formatWithPendingTags(String(p))}</li>`).join("")
          : "";
        return `<article class="visual-brand-card ds-brand-card" data-type-id="${escapeHtml(typeId)}">
          <header class="visual-brand-head">
            <div>
              <h3>${nameHtml}</h3>
              <span class="tag-arch">類型 ${escapeHtml(typeId)}</span>
              ${typeof total === "number" ? `<span class="struct-tag struct-tag--soft">${total} 品項</span>` : ""}
            </div>
          </header>
          <p class="visual-distinct"><strong>最關鍵差異</strong> ${formatWithPendingTags(String(b.keyDifference ?? "—"))}</p>
          <dl class="visual-dl ds-dl">
            <dt>品項欄位豐富度</dt><dd>${formatWithPendingTags(String(item.summary ?? "—"))}</dd>
            <dt>單行合併寫法</dt><dd>${formatWithPendingTags(String(merged.summary ?? "—"))}</dd>
            <dt>規格與計價維度</dt><dd>${formatWithPendingTags(String(pricing.summary ?? "—"))}</dd>
            <dt>糖冰與冷熱掛載層級</dt><dd>${formatWithPendingTags(String(sugar.summary ?? "—"))}</dd>
            <dt>加料與客製資料結構</dt><dd>${formatWithPendingTags(String(toppings.summary ?? "—"))}</dd>
            <dt>非飲品與額外資料表</dt><dd>${formatWithPendingTags(String(extra.summary ?? "—"))}</dd>
          </dl>
          ${pending ? `<ul class="ds-pending-list">${pending}</ul>` : ""}
        </article>`;
      })
      .join("");
  }

  /**
   * @param {DataStructurePayload} data
   */
  function renderPending(data) {
    if (!els.dsPending || !Array.isArray(data.pending)) {
      return;
    }
    els.dsPending.innerHTML = data.pending
      .map((p) => `<p class="pending-line">${formatWithPendingTags(p)}</p>`)
      .join("");
  }

  function syncFilterControls() {
    if (els.dsFilterType) {
      els.dsFilterType.value = dsFilter.typeId;
    }
    if (els.dsFilterPricing) {
      els.dsFilterPricing.value = dsFilter.pricing;
    }
    if (els.dsFilterExtra) {
      els.dsFilterExtra.value = dsFilter.extraTables;
    }
    if (els.dsSearch) {
      els.dsSearch.value = dsFilter.query;
    }
  }

  /**
   * @param {string} typeId
   */
  function setTypeFilter(typeId) {
    if (dsFilter.typeId === typeId) {
      dsFilter.typeId = "";
    } else {
      dsFilter.typeId = typeId;
    }
    syncFilterControls();
    if (dsPayload) {
      renderTypeCards(dsPayload);
    }
    renderMatrix();
    renderBrandCards();
    document.getElementById("ds-matrix-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function rerenderAll() {
    if (dsPayload) {
      renderTypeCards(dsPayload);
    }
    renderMatrix();
    renderBrandCards();
  }

  function bindDsEvents() {
    if (dsEventsBound) {
      return;
    }
    dsEventsBound = true;

    els.dsSearch?.addEventListener("input", () => {
      dsFilter.query = els.dsSearch?.value ?? "";
      rerenderAll();
    });
    els.dsFilterType?.addEventListener("change", () => {
      dsFilter.typeId = els.dsFilterType?.value ?? "";
      rerenderAll();
    });
    els.dsFilterPricing?.addEventListener("change", () => {
      dsFilter.pricing = els.dsFilterPricing?.value ?? "";
      rerenderAll();
    });
    els.dsFilterExtra?.addEventListener("change", () => {
      dsFilter.extraTables = els.dsFilterExtra?.value ?? "";
      rerenderAll();
    });

    const onTypeCard = (card) => {
      const id = card.getAttribute("data-type-id");
      if (id) {
        setTypeFilter(id);
      }
    };

    els.dsTypes?.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const card = target.closest(".ds-type-card");
      if (card instanceof HTMLElement) {
        onTypeCard(card);
      }
    });

    els.dsTypes?.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") {
        return;
      }
      const target = ev.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const card = target.closest(".ds-type-card");
      if (!(card instanceof HTMLElement)) {
        return;
      }
      ev.preventDefault();
      onTypeCard(card);
    });
  }

  /**
   * @param {DataStructurePayload} data
   */
  function renderDataStructureView(data) {
    dsPayload = data;
    renderMeta(data);
    renderTypeCards(data);
    renderPending(data);
    syncFilterControls();
    renderMatrix();
    renderBrandCards();
    bindDsEvents();
  }

  /**
   * @returns {Promise<DataStructurePayload>}
   */
  async function fetchDataStructureCompare() {
    const res = await fetch("data/data-structure-compare.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`無法載入 data/data-structure-compare.json（HTTP ${res.status}）`);
    }
    const json = await res.json();
    if (!isObject(json)) {
      throw new Error("data-structure-compare.json 根物件無效");
    }
    /** @type {DataStructurePayload} */
    const data = json;
    validatePayload(data);
    return data;
  }

  window.MenuDataStructureView = {
    fetchDataStructureCompare,
    renderDataStructureView,
  };
})();