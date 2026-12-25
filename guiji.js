(function () {
  "use strict";

  /** @typedef {{
   *   title?: string;
   *   generatedAt?: string;
   *   mode?: string;
   *   overview?: { guijiCms?: string; qmsMenu?: string; coverage?: string };
   *   statusLegend?: Record<string, string>;
   *   rows?: CompareRow[];
   *   priorities?: PriorityItem[];
   *   caveats?: string[];
   * }} GuijiPayload */

  /** @typedef {{
   *   id: string;
   *   item: string;
   *   guiji: string;
   *   template: string;
   *   status: string;
   *   gap: string;
   * }} CompareRow */

  /** @typedef {{
   *   rank: number;
   *   title: string;
   *   detail: string;
   *   brands: string;
   * }} PriorityItem */

  /** @type {GuijiPayload | null} */
  let payload = null;

  /** @type {{ status: string; query: string }} */
  let filter = { status: "", query: "" };

  let eventsBound = false;

  const STATUS_ALL = "";
  const STATUS_OK = "✅ 已支援";
  const STATUS_PARTIAL = "🟡 部分支援";
  const STATUS_MISSING = "❌ 尚未支援";

  const els = {
    meta: document.getElementById("guiji-meta"),
    overview: document.getElementById("guiji-overview"),
    filters: document.getElementById("guiji-filters"),
    resultCount: document.getElementById("guiji-result-count"),
    tableWrap: document.getElementById("guiji-table-wrap"),
    tableBody: document.getElementById("guiji-tbody"),
    cards: document.getElementById("guiji-cards"),
    priorities: document.getElementById("guiji-priorities"),
    caveats: document.getElementById("guiji-caveats"),
    search: document.getElementById("guiji-search"),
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
   * @param {string} status
   * @returns {"ok" | "partial" | "missing"}
   */
  function statusKind(status) {
    if (status === STATUS_OK) {
      return "ok";
    }
    if (status === STATUS_MISSING) {
      return "missing";
    }
    return "partial";
  }

  /**
   * @param {string} status
   * @returns {string}
   */
  function statusBadgeHtml(status) {
    const kind = statusKind(status);
    return `<span class="guiji-badge guiji-badge--${kind}">${escapeHtml(status)}</span>`;
  }

  /**
   * @param {CompareRow[]} rows
   * @param {string} idPrefix
   */
  function countByStatus(rows, idPrefix) {
    const subset = rows.filter((r) => r.id.startsWith(idPrefix));
    let ok = 0;
    let partial = 0;
    let missing = 0;
    for (const row of subset) {
      if (row.status === STATUS_OK) {
        ok += 1;
      } else if (row.status === STATUS_MISSING) {
        missing += 1;
      } else {
        partial += 1;
      }
    }
    return { total: subset.length, ok, partial, missing };
  }

  /**
   * @param {GuijiPayload} data
   */
  function validatePayload(data) {
    if (!Array.isArray(data.rows) || data.rows.length < 1) {
      throw new Error("guiji-cms-comparison.json 缺少 rows");
    }
    if (!Array.isArray(data.priorities) || data.priorities.length !== 5) {
      throw new Error("guiji-cms-comparison.json 應含 5 項升級優先順序");
    }
  }

  /**
   * @param {GuijiPayload} data
   */
  function renderMeta(data) {
    if (!els.meta) {
      return;
    }
    const parts = [];
    if (data.mode) {
      parts.push(`<p>${escapeHtml(data.mode)}</p>`);
    }
    if (data.generatedAt) {
      parts.push(`<p>資料產生時間：${escapeHtml(data.generatedAt)}</p>`);
    }
    els.meta.innerHTML = parts.join("");
  }

  /**
   * @param {GuijiPayload} data
   */
  function renderOverview(data) {
    if (!els.overview || !data.overview) {
      return;
    }
    const rows = data.rows ?? [];
    const modules = countByStatus(rows, "M");
    const dimensions = countByStatus(rows, "D");
    const repoKey = Object.keys(
      isObject(data.sources) && isObject(data.sources.repos)
        ? /** @type {Record<string, unknown>} */ (data.sources.repos)
        : {}
    ).find((k) => k.includes("guiji-menu-cms"));
    const commitLine = repoKey
      ? escapeHtml(repoKey)
      : "UltronService/guiji-menu-cms（main）";

    els.overview.innerHTML = `
      <div class="guiji-overview-grid">
        <article class="guiji-summary-card guiji-summary-card--wide">
          <h3 class="guiji-card-title">guiji-menu-cms 定位</h3>
          <p class="guiji-summary-text">${escapeHtml(data.overview.guijiCms ?? "")}</p>
          <p class="guiji-commit-note"><strong>比對基準：</strong>${commitLine}</p>
        </article>
        <article class="guiji-summary-card">
          <p class="kpi-label">8 大模組覆蓋</p>
          <p class="kpi-value">${modules.total}</p>
          <p class="kpi-sub">✅ 完整 ${modules.ok} · 🟡 部分 ${modules.partial} · ❌ 尚未 ${modules.missing}</p>
        </article>
        <article class="guiji-summary-card">
          <p class="kpi-label">5 項關鍵維度</p>
          <p class="kpi-value">${dimensions.total}</p>
          <p class="kpi-sub">✅ 已支援 ${dimensions.ok} · 🟡 部分 ${dimensions.partial}</p>
        </article>
        <article class="guiji-summary-card guiji-summary-card--wide guiji-summary-card--muted">
          <p class="guiji-summary-text">${escapeHtml(data.overview.coverage ?? "")}</p>
        </article>
      </div>`;
  }

  /**
   * @param {GuijiPayload} data
   */
  function renderCaveats(data) {
    if (!els.caveats || !data.caveats) {
      return;
    }
    const qmsNote = data.overview?.qmsMenu
      ? `<article class="guiji-caveat-card">
          <h3 class="guiji-card-title">guiji-qms-menu 定位</h3>
          <p>${escapeHtml(data.overview.qmsMenu)}</p>
        </article>`
      : "";
    const items = data.caveats
      .map(
        (c) =>
          `<li>${escapeHtml(c)}</li>`
      )
      .join("");
    els.caveats.innerHTML = `
      <div class="guiji-caveats-grid">
        <article class="guiji-caveat-card">
          <h3 class="guiji-card-title">檢查時發現的細節</h3>
          <ul class="guiji-caveat-list">${items}</ul>
        </article>
        ${qmsNote}
      </div>`;
  }

  /**
   * @param {GuijiPayload} data
   */
  function renderPriorities(data) {
    if (!els.priorities || !data.priorities) {
      return;
    }
    const cards = data.priorities
      .map((p) => {
        const brandParts = p.brands.split(/[、；]/).map((s) => s.trim()).filter(Boolean);
        const chips =
          brandParts.length > 6
            ? `<span class="brand-chip">${escapeHtml(p.brands)}</span>`
            : brandParts
                .map((b) => `<span class="brand-chip">${escapeHtml(b)}</span>`)
                .join("");
        return `<article class="guiji-step-card">
          <span class="guiji-step-rank">步驟 ${p.rank}</span>
          <h3 class="guiji-step-title">${escapeHtml(p.title)}</h3>
          <p class="guiji-step-detail">${escapeHtml(p.detail)}</p>
          <div class="brand-chips">${chips}</div>
        </article>`;
      })
      .join("");
    els.priorities.innerHTML = `<div class="guiji-steps">${cards}</div>`;
  }

  /**
   * @param {CompareRow[]} rows
   * @returns {CompareRow[]}
   */
  function applyFilter(rows) {
    const q = filter.query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter.status && row.status !== filter.status) {
        return false;
      }
      if (!q) {
        return true;
      }
      const hay = `${row.id} ${row.item} ${row.guiji} ${row.template} ${row.gap} ${row.status}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderComparison() {
    if (!payload?.rows) {
      return;
    }
    const filtered = applyFilter(payload.rows);
    if (els.resultCount) {
      els.resultCount.textContent =
        filter.status || filter.query.trim()
          ? `顯示 ${filtered.length} / ${payload.rows.length} 項比較`
          : `共 ${payload.rows.length} 項比較`;
    }
  }

  function renderTableRows() {
    if (!payload?.rows || !els.tableBody || !els.cards) {
      return;
    }
    const filtered = applyFilter(payload.rows);
    if (!filtered.length) {
      const empty = `<tr><td colspan="5" class="guiji-empty">沒有符合篩選條件的項目</td></tr>`;
      els.tableBody.innerHTML = empty;
      els.cards.innerHTML = `<p class="guiji-empty">沒有符合篩選條件的項目</p>`;
      return;
    }
    els.tableBody.innerHTML = filtered
      .map(
        (row) => `<tr class="guiji-row guiji-row--${statusKind(row.status)}">
        <th scope="row" class="guiji-col-item">
          <span class="guiji-row-id">${escapeHtml(row.id)}</span>
          ${escapeHtml(row.item)}
        </th>
        <td>${escapeHtml(row.guiji)}</td>
        <td>${escapeHtml(row.template)}</td>
        <td class="guiji-col-status">${statusBadgeHtml(row.status)}</td>
        <td class="guiji-col-gap">${escapeHtml(row.gap)}</td>
      </tr>`
      )
      .join("");

    els.cards.innerHTML = filtered
      .map(
        (row) => `<article class="guiji-mobile-card guiji-mobile-card--${statusKind(row.status)}">
        <header class="guiji-mobile-card-head">
          <span class="guiji-row-id">${escapeHtml(row.id)}</span>
          ${statusBadgeHtml(row.status)}
        </header>
        <h4 class="guiji-mobile-title">${escapeHtml(row.item)}</h4>
        <dl class="guiji-mobile-dl">
          <dt>龜記現有後台</dt>
          <dd>${escapeHtml(row.guiji)}</dd>
          <dt>14 品牌通用模板</dt>
          <dd>${escapeHtml(row.template)}</dd>
          <dt>差異說明</dt>
          <dd>${escapeHtml(row.gap)}</dd>
        </dl>
      </article>`
      )
      .join("");
  }

  function refreshFilteredViews() {
    renderComparison();
    renderTableRows();
  }

  function syncStatusButtons() {
    if (!els.filters) {
      return;
    }
    els.filters.querySelectorAll("[data-guiji-status]").forEach((btn) => {
      if (!(btn instanceof HTMLButtonElement)) {
        return;
      }
      const val = btn.getAttribute("data-guiji-status") ?? STATUS_ALL;
      const active = val === filter.status;
      btn.classList.toggle("guiji-filter-btn--active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function bindEvents() {
    if (eventsBound || !els.filters) {
      return;
    }
    eventsBound = true;
    els.filters.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!(target instanceof Element)) {
        return;
      }
      const btn = target.closest("[data-guiji-status]");
      if (!(btn instanceof HTMLButtonElement)) {
        return;
      }
      filter.status = btn.getAttribute("data-guiji-status") ?? STATUS_ALL;
      syncStatusButtons();
      refreshFilteredViews();
    });
    if (els.search) {
      els.search.addEventListener("input", () => {
        filter.query = els.search.value;
        refreshFilteredViews();
      });
    }
  }

  /**
   * @param {GuijiPayload} data
   */
  function renderGuijiView(data) {
    payload = data;
    filter = { status: "", query: "" };
    if (els.search) {
      els.search.value = "";
    }
    renderMeta(data);
    renderOverview(data);
    renderPriorities(data);
    renderCaveats(data);
    syncStatusButtons();
    refreshFilteredViews();
    bindEvents();
  }

  /**
   * @returns {Promise<GuijiPayload>}
   */
  async function fetchGuijiComparison() {
    const res = await fetch("data/guiji-cms-comparison.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`無法載入 data/guiji-cms-comparison.json（HTTP ${res.status}）`);
    }
    const json = await res.json();
    if (!isObject(json)) {
      throw new Error("guiji-cms-comparison.json 根物件無效");
    }
    /** @type {GuijiPayload} */
    const data = json;
    validatePayload(data);
    return data;
  }

  window.MenuGuijiView = {
    fetchGuijiComparison,
    renderGuijiView,
  };
})();