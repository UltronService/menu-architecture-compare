(function () {
  "use strict";

  const EXPECTED_BRAND_COUNT = 14;
  const PENDING_RE = /待確認/;
  const COMPARE_MIN = 2;
  const COMPARE_MAX = 4;

  /** @typedef {{
   *   generatedAt?: string;
   *   sourceImageCount?: number;
   *   brandCount?: number;
   *   note?: string;
   *   brands: Record<string, unknown>[];
   * }} BrandsPayload */

  /** @typedef {{
   *   id: string;
   *   raw: Record<string, unknown>;
   *   name: string;
   *   itemCount: number | null;
   *   category: string;
   *   sizeSystem: string;
   *   customization: string;
   *   priceBand: string;
   *   priceMin: number | null;
   *   priceMax: number | null;
   *   pendingCount: number;
   *   searchText: string;
   * }} BrandRow */

  /** @type {BrandsPayload | null} */
  let payload = null;
  /** @type {BrandRow[]} */
  let rows = [];
  /** @type {Set<string>} */
  let compareIds = new Set();
  let sortKey = "name";
  let sortDir = "asc";

  const els = {
    appError: document.getElementById("app-error"),
    metaNote: document.getElementById("meta-note"),
    metaGenerated: document.getElementById("meta-generated"),
    kpiGrid: document.getElementById("kpi-grid"),
    chartItems: document.getElementById("chart-items"),
    chartPrice: document.getElementById("chart-price"),
    chartSizeCustom: document.getElementById("chart-size-custom"),
    comparePanel: document.getElementById("compare-panel"),
    filterSearch: document.getElementById("filter-search"),
    filterPriceBand: document.getElementById("filter-price-band"),
    filterSizeSystem: document.getElementById("filter-size-system"),
    filterPendingOnly: document.getElementById("filter-pending-only"),
    brandsTbody: document.getElementById("brands-tbody"),
    brandsTable: document.getElementById("brands-table"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
    brandDrawer: document.getElementById("brand-drawer"),
    drawerTitle: document.getElementById("drawer-title"),
    drawerBody: document.getElementById("drawer-body"),
    drawerClose: document.getElementById("drawer-close"),
  };

  function showFatal(message) {
    if (!els.appError) {
      return;
    }
    els.appError.hidden = false;
    els.appError.textContent = message;
  }

  /**
   * @param {unknown} value
   * @returns {value is Record<string, unknown>}
   */
  function isObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  /**
   * @param {unknown} value
   * @returns {string}
   */
  function asDisplayString(value) {
    if (value === null || value === undefined) {
      return "—";
    }
    if (typeof value === "string") {
      return value.trim() === "" ? "—" : value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    try {
      return JSON.stringify(value);
    } catch {
      return "—";
    }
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
    const parts = text.split(/(待確認)/g);
    return parts
      .map((part) => {
        if (part === "待確認") {
          return '<span class="tag-pending">待確認</span>';
        }
        return escapeHtml(part);
      })
      .join("");
  }

  /**
   * @param {unknown} node
   * @returns {number}
   */
  function countPendingDeep(node) {
    if (node === null || node === undefined) {
      return 0;
    }
    if (typeof node === "string") {
      return PENDING_RE.test(node) ? 1 : 0;
    }
    if (Array.isArray(node)) {
      return node.reduce((sum, item) => sum + countPendingDeep(item), 0);
    }
    if (isObject(node)) {
      return Object.values(node).reduce((sum, item) => sum + countPendingDeep(item), 0);
    }
    return 0;
  }

  /**
   * @param {Record<string, unknown>} brand
   * @param {string[]} keys
   * @returns {unknown}
   */
  function pickFirst(brand, keys) {
    for (const key of keys) {
      if (key in brand && brand[key] !== undefined && brand[key] !== null) {
        return brand[key];
      }
    }
    return undefined;
  }

  /**
   * @param {unknown} value
   * @returns {number | null}
   */
  function parseNumber(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string") {
      const n = Number.parseFloat(value.replace(/[^\d.-]/g, ""));
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  /**
   * @param {Record<string, unknown>} brand
   * @returns {{ min: number | null; max: number | null }}
   */
  function resolvePriceRange(brand) {
    const direct = pickFirst(brand, ["priceRange", "price_range", "prices"]);
    if (isObject(direct)) {
      const min =
        parseNumber(direct.min ?? direct.low ?? direct.minimum) ??
        parseNumber(direct["最低"]);
      const max =
        parseNumber(direct.max ?? direct.high ?? direct.maximum) ??
        parseNumber(direct["最高"]);
      if (min !== null || max !== null) {
        return { min, max };
      }
    }

    const minOnly = parseNumber(pickFirst(brand, ["priceMin", "price_min", "minPrice"]));
    const maxOnly = parseNumber(pickFirst(brand, ["priceMax", "price_max", "maxPrice"]));
    if (minOnly !== null || maxOnly !== null) {
      return { min: minOnly, max: maxOnly };
    }

    const items = pickFirst(brand, ["items", "menuItems", "menu_items", "products"]);
    if (!Array.isArray(items)) {
      return { min: null, max: null };
    }

    let min = Infinity;
    let max = -Infinity;
    for (const item of items) {
      if (!isObject(item)) {
        continue;
      }
      const candidates = [
        item.price,
        item.prices,
        item.priceRange,
        item.minPrice,
        item.maxPrice,
      ];
      for (const c of candidates) {
        if (typeof c === "number" && Number.isFinite(c)) {
          min = Math.min(min, c);
          max = Math.max(max, c);
        } else if (isObject(c)) {
          const lo = parseNumber(c.min ?? c.low);
          const hi = parseNumber(c.max ?? c.high);
          if (lo !== null) {
            min = Math.min(min, lo);
          }
          if (hi !== null) {
            max = Math.max(max, hi);
          }
        } else if (typeof c === "string" && !PENDING_RE.test(c)) {
          const m = c.match(/(\d+)\s*[-~–—]\s*(\d+)/);
          if (m) {
            min = Math.min(min, Number(m[1]));
            max = Math.max(max, Number(m[2]));
          } else {
            const single = parseNumber(c);
            if (single !== null) {
              min = Math.min(min, single);
              max = Math.max(max, single);
            }
          }
        }
      }
    }
    if (min === Infinity) {
      return { min: null, max: null };
    }
    return { min, max };
  }

  /**
   * @param {Record<string, unknown>} brand
   * @returns {number | null}
   */
  function resolveItemCount(brand) {
    const explicit = pickFirst(brand, ["itemCount", "item_count", "totalItems", "total_items"]);
    const n = parseNumber(explicit);
    if (n !== null) {
      return Math.round(n);
    }
    const items = pickFirst(brand, ["items", "menuItems", "menu_items", "products"]);
    if (Array.isArray(items)) {
      return items.length;
    }
    return null;
  }

  /**
   * @param {unknown} value
   * @returns {string}
   */
  function flattenField(value) {
    if (value === null || value === undefined) {
      return "—";
    }
    if (typeof value === "string") {
      return value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    if (Array.isArray(value)) {
      return value.map((v) => asDisplayString(v)).join("、");
    }
    if (isObject(value)) {
      const label =
        value.label ?? value.name ?? value.type ?? value.summary ?? value.description;
      if (typeof label === "string") {
        const rest = Object.entries(value)
          .filter(([k]) => !["label", "name", "type", "summary", "description"].includes(k))
          .map(([k, v]) => `${k}: ${asDisplayString(v)}`)
          .join("; ");
        return rest ? `${label}（${rest}）` : label;
      }
      return JSON.stringify(value);
    }
    return "—";
  }

  /**
   * @param {Record<string, unknown>} brand
   * @param {number} index
   * @returns {BrandRow}
   */
  function normalizeBrand(brand, index) {
    const nameRaw = pickFirst(brand, ["brand", "name", "brandName", "品牌", "品牌名稱"]);
    const name = asDisplayString(nameRaw);
    const id =
      typeof brand.id === "string"
        ? brand.id
        : typeof brand.slug === "string"
          ? brand.slug
          : `brand-${index}`;

    const category = flattenField(
      pickFirst(brand, [
        "categoryStructure",
        "category_structure",
        "categories",
        "menuStructure",
        "分類架構",
      ])
    );
    const sizeSystem = flattenField(
      pickFirst(brand, ["sizeSystem", "size_system", "sizes", "cupSizes", "尺寸系統", "杯型"])
    );
    const customization = flattenField(
      pickFirst(brand, [
        "customization",
        "customizations",
        "customOptions",
        "客製化",
        "甜度冰塊",
      ])
    );
    const priceBand = flattenField(
      pickFirst(brand, ["priceBand", "price_band", "priceTier", "價格帶"])
    );
    const itemCount = resolveItemCount(brand);
    const { min: priceMin, max: priceMax } = resolvePriceRange(brand);
    const pendingCount = countPendingDeep(brand);

    const searchText = [name, category, sizeSystem, customization, priceBand]
      .join(" ")
      .toLowerCase();

    return {
      id,
      raw: brand,
      name,
      itemCount,
      category,
      sizeSystem,
      customization,
      priceBand,
      priceMin,
      priceMax,
      pendingCount,
      searchText,
    };
  }

  /**
   * @param {BrandsPayload} data
   */
  function validatePayload(data) {
    if (!isObject(data)) {
      throw new Error("資料格式錯誤：根物件無效。");
    }
    if (!Array.isArray(data.brands)) {
      throw new Error("資料格式錯誤：缺少 brands 陣列。");
    }
    if (data.brandCount !== EXPECTED_BRAND_COUNT) {
      throw new Error(
        `資料驗證失敗：brandCount 必須為 ${EXPECTED_BRAND_COUNT}（目前為 ${data.brandCount}）。`
      );
    }
    if (data.brands.length !== EXPECTED_BRAND_COUNT) {
      throw new Error(
        `資料驗證失敗：brands 長度必須為 ${EXPECTED_BRAND_COUNT}（目前為 ${data.brands.length}）。`
      );
    }
    data.brands.forEach((b, i) => {
      if (!isObject(b)) {
        throw new Error(`資料驗證失敗：brands[${i}] 不是物件。`);
      }
    });
  }

  /**
   * @param {BrandRow[]} list
   */
  function renderKpis(list) {
    if (!els.kpiGrid || !payload) {
      return;
    }

    const totalItems = list.reduce((sum, r) => sum + (r.itemCount ?? 0), 0);
    const itemsKnown = list.filter((r) => r.itemCount !== null).length;
    const pendingTotal = list.reduce((sum, r) => sum + r.pendingCount, 0);
    const pendingBrands = list.filter((r) => r.pendingCount > 0).length;

    const sizeDist = new Map();
    for (const r of list) {
      const key = r.sizeSystem === "—" ? "（未標示）" : r.sizeSystem;
      sizeDist.set(key, (sizeDist.get(key) ?? 0) + 1);
    }
    const topSize = [...sizeDist.entries()].sort((a, b) => b[1] - a[1])[0];
    const sizeSummary = topSize ? `${topSize[0]}（${topSize[1]} 牌）` : "—";

    const bandDist = new Map();
    for (const r of list) {
      const key = r.priceBand === "—" ? "（未標示）" : r.priceBand;
      bandDist.set(key, (bandDist.get(key) ?? 0) + 1);
    }
    const topBand = [...bandDist.entries()].sort((a, b) => b[1] - a[1])[0];
    const bandSummary = topBand ? `${topBand[0]}（${topBand[1]} 牌）` : "—";

    const cards = [
      {
        label: "品牌數",
        value: String(EXPECTED_BRAND_COUNT),
        sub: `來源圖片 ${payload.sourceImageCount ?? "—"} 張`,
      },
      {
        label: "品項總數",
        value: itemsKnown === list.length ? String(totalItems) : `${totalItems}+`,
        sub: itemsKnown < list.length ? `${list.length - itemsKnown} 牌品項數待確認` : "已加總各品牌品項數",
      },
      {
        label: "尺寸系統分布",
        value: sizeSummary,
        sub: `${sizeDist.size} 種尺寸系統`,
      },
      {
        label: "價格帶分布",
        value: bandSummary,
        sub: `${bandDist.size} 種價格帶標示`,
      },
      {
        label: "待確認標記",
        value: String(pendingTotal),
        sub: `${pendingBrands} 個品牌含待確認欄位`,
      },
    ];

    els.kpiGrid.innerHTML = cards
      .map(
        (c) => `<article class="kpi-card">
        <p class="kpi-label">${escapeHtml(c.label)}</p>
        <p class="kpi-value">${formatWithPendingTags(c.value)}</p>
        <p class="kpi-sub">${escapeHtml(c.sub)}</p>
      </article>`
      )
      .join("");
  }

  /**
   * @param {BrandRow[]} list
   */
  function renderItemBarChart(list) {
    if (!els.chartItems) {
      return;
    }
    const data = list
      .map((r) => ({
        name: r.name,
        count: r.itemCount,
      }))
      .sort((a, b) => (b.count ?? -1) - (a.count ?? -1));

    const rowH = 22;
    const padL = 100;
    const padR = 40;
    const padT = 12;
    const padB = 12;
    const chartW = 560;
    const maxCount = Math.max(1, ...data.map((d) => d.count ?? 0));
    const h = padT + padB + data.length * rowH;
    const innerW = chartW - padL - padR;

    const bars = data
      .map((d, i) => {
        const y = padT + i * rowH + 4;
        const w =
          d.count === null ? 0 : Math.max(2, (d.count / maxCount) * innerW);
        const label = d.count === null ? "待確認" : String(d.count);
        const bar =
          d.count === null
            ? `<text x="${padL}" y="${y + 12}" class="chart-muted" font-size="11">待確認</text>`
            : `<rect x="${padL}" y="${y}" width="${w}" height="14" rx="2" fill="#c45c26" opacity="0.85"/>
               <text x="${padL + w + 6}" y="${y + 11}" font-size="11" fill="#1a1a18">${escapeHtml(label)}</text>`;
        return `<text x="${padL - 8}" y="${y + 11}" text-anchor="end" font-size="11" fill="#5c5a54">${escapeHtml(truncate(d.name, 12))}</text>
        ${bar}`;
      })
      .join("");

    els.chartItems.innerHTML = `<svg viewBox="0 0 ${chartW} ${h}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${bars}</svg>`;
  }

  /**
   * @param {string} s
   * @param {number} n
   */
  function truncate(s, n) {
    if (s.length <= n) {
      return s;
    }
    return `${s.slice(0, n - 1)}…`;
  }

  /**
   * @param {BrandRow[]} list
   */
  function renderPriceDumbbell(list) {
    if (!els.chartPrice) {
      return;
    }
    const withPrices = list.filter((r) => r.priceMin !== null || r.priceMax !== null);
    const globalMin = Math.min(
      ...withPrices.map((r) => r.priceMin ?? r.priceMax ?? 0)
    );
    const globalMax = Math.max(
      ...withPrices.map((r) => r.priceMax ?? r.priceMin ?? 0)
    );
    const span = Math.max(1, globalMax - globalMin);

    const rowH = 22;
    const padL = 100;
    const padR = 50;
    const padT = 12;
    const padB = 12;
    const chartW = 560;
    const innerW = chartW - padL - padR;
    const data = list;
    const h = padT + padB + data.length * rowH;

    const scale = (v) => padL + ((v - globalMin) / span) * innerW;

    const rows = data
      .map((r, i) => {
        const y = padT + i * rowH + 11;
        if (r.priceMin === null && r.priceMax === null) {
          return `<text x="${padL - 8}" y="${y}" text-anchor="end" font-size="11" fill="#5c5a54">${escapeHtml(truncate(r.name, 12))}</text>
          <text x="${padL}" y="${y}" font-size="11" fill="#8b6914">待確認</text>`;
        }
        const lo = r.priceMin ?? r.priceMax ?? globalMin;
        const hi = r.priceMax ?? r.priceMin ?? globalMax;
        const x1 = scale(lo);
        const x2 = scale(hi);
        const label = `${lo}–${hi}`;
        return `<text x="${padL - 8}" y="${y}" text-anchor="end" font-size="11" fill="#5c5a54">${escapeHtml(truncate(r.name, 12))}</text>
        <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#1a1a18" stroke-width="3" stroke-linecap="round"/>
        <circle cx="${x1}" cy="${y}" r="4" fill="#c45c26"/>
        <circle cx="${x2}" cy="${y}" r="4" fill="#c45c26"/>
        <text x="${x2 + 6}" y="${y + 4}" font-size="10" fill="#5c5a54">${escapeHtml(label)}</text>`;
      })
      .join("");

    els.chartPrice.innerHTML = `<svg viewBox="0 0 ${chartW} ${h}" xmlns="http://www.w3.org/2000/svg">${rows}</svg>`;
  }

  /**
   * @param {BrandRow[]} list
   */
  function renderSizeCustomSummary(list) {
    if (!els.chartSizeCustom) {
      return;
    }

    const sizeMap = new Map();
    const customTokens = new Map();

    for (const r of list) {
      const sk = r.sizeSystem === "—" ? "（未標示）" : r.sizeSystem;
      sizeMap.set(sk, (sizeMap.get(sk) ?? 0) + 1);

      const ck = r.customization === "—" ? "（未標示）" : r.customization;
      const parts = ck.split(/[、,，/|]/).map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) {
        customTokens.set("（未標示）", (customTokens.get("（未標示）") ?? 0) + 1);
      } else {
        for (const p of parts) {
          const key = p.length > 24 ? `${p.slice(0, 23)}…` : p;
          customTokens.set(key, (customTokens.get(key) ?? 0) + 1);
        }
      }
    }

    const sizeRows = [...sizeMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(
        ([k, v]) =>
          `<li><span>${formatWithPendingTags(k)}</span><strong>${v} 品牌</strong></li>`
      )
      .join("");

    const customTop = [...customTokens.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(
        ([k, v]) =>
          `<li><span>${formatWithPendingTags(k)}</span><strong>${v}</strong></li>`
      )
      .join("");

    els.chartSizeCustom.innerHTML = `<div class="size-custom-grid" style="display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
      <div>
        <h4 style="margin:0 0 0.5rem;font-size:0.85rem;color:#5c5a54">尺寸系統</h4>
        <ul class="dist-list">${sizeRows}</ul>
      </div>
      <div>
        <h4 style="margin:0 0 0.5rem;font-size:0.85rem;color:#5c5a54">客製化關鍵字（前 8）</h4>
        <ul class="dist-list">${customTop}</ul>
      </div>
    </div>`;
  }

  /**
   * @param {BrandRow[]} list
   */
  function populateFilterOptions(list) {
    if (!els.filterPriceBand || !els.filterSizeSystem) {
      return;
    }
    const bands = new Set();
    const sizes = new Set();
    for (const r of list) {
      bands.add(r.priceBand === "—" ? "" : r.priceBand);
      sizes.add(r.sizeSystem === "—" ? "" : r.sizeSystem);
    }
    fillSelect(els.filterPriceBand, [...bands].filter(Boolean).sort());
    fillSelect(els.filterSizeSystem, [...sizes].filter(Boolean).sort());
  }

  /**
   * @param {HTMLSelectElement} select
   * @param {string[]} options
   */
  function fillSelect(select, options) {
    const current = select.value;
    while (select.options.length > 1) {
      select.remove(1);
    }
    for (const opt of options) {
      const o = document.createElement("option");
      o.value = opt;
      o.textContent = opt;
      select.appendChild(o);
    }
    select.value = current;
  }

  /**
   * @returns {BrandRow[]}
   */
  function getFilteredRows() {
    const q = (els.filterSearch?.value ?? "").trim().toLowerCase();
    const band = els.filterPriceBand?.value ?? "";
    const size = els.filterSizeSystem?.value ?? "";
    const pendingOnly = Boolean(els.filterPendingOnly?.checked);

    return rows.filter((r) => {
      if (q && !r.searchText.includes(q)) {
        return false;
      }
      if (band && r.priceBand !== band) {
        return false;
      }
      if (size && r.sizeSystem !== size) {
        return false;
      }
      if (pendingOnly && r.pendingCount === 0) {
        return false;
      }
      return true;
    });
  }

  /**
   * @param {BrandRow[]} list
   */
  function sortRows(list) {
    const dir = sortDir === "asc" ? 1 : -1;
    const copy = [...list];
    copy.sort((a, b) => {
      /** @type {string | number | null} */
      let va = null;
      /** @type {string | number | null} */
      let vb = null;
      switch (sortKey) {
        case "itemCount":
          va = a.itemCount;
          vb = b.itemCount;
          break;
        case "priceMin":
          va = a.priceMin;
          vb = b.priceMin;
          break;
        case "pending":
          va = a.pendingCount;
          vb = b.pendingCount;
          break;
        case "category":
          va = a.category;
          vb = b.category;
          break;
        case "sizeSystem":
          va = a.sizeSystem;
          vb = b.sizeSystem;
          break;
        case "customization":
          va = a.customization;
          vb = b.customization;
          break;
        case "priceBand":
          va = a.priceBand;
          vb = b.priceBand;
          break;
        default:
          va = a.name;
          vb = b.name;
      }
      if (va === null && vb === null) {
        return 0;
      }
      if (va === null) {
        return 1;
      }
      if (vb === null) {
        return -1;
      }
      if (typeof va === "number" && typeof vb === "number") {
        return (va - vb) * dir;
      }
      return String(va).localeCompare(String(vb), "zh-Hant") * dir;
    });
    return copy;
  }

  function updateSortHeaders() {
    if (!els.brandsTable) {
      return;
    }
    els.brandsTable.querySelectorAll("th.sortable").forEach((th) => {
      th.classList.remove("sort-asc", "sort-desc");
      if (th.getAttribute("data-sort") === sortKey) {
        th.classList.add(sortDir === "asc" ? "sort-asc" : "sort-desc");
      }
    });
  }

  /**
   * @param {BrandRow} r
   */
  function formatPriceCell(r) {
    if (r.priceMin === null && r.priceMax === null) {
      return '<span class="tag-pending">待確認</span>';
    }
    const lo = r.priceMin ?? r.priceMax;
    const hi = r.priceMax ?? r.priceMin;
    return formatWithPendingTags(`${lo} – ${hi}`);
  }

  /**
   * @param {BrandRow[]} list
   */
  function renderTable(list) {
    if (!els.brandsTbody) {
      return;
    }
    const sorted = sortRows(list);
    els.brandsTbody.innerHTML = sorted
      .map((r) => {
        const checked = compareIds.has(r.id) ? "checked" : "";
        const disabled =
          !compareIds.has(r.id) && compareIds.size >= COMPARE_MAX ? "disabled" : "";
        const itemCell =
          r.itemCount === null
            ? '<span class="tag-pending">待確認</span>'
            : escapeHtml(String(r.itemCount));
        return `<tr data-id="${escapeHtml(r.id)}">
          <td class="col-check"><input type="checkbox" class="compare-check" data-id="${escapeHtml(r.id)}" ${checked} ${disabled} aria-label="選取 ${escapeHtml(r.name)} 比較"/></td>
          <td>${formatWithPendingTags(r.name)}</td>
          <td class="num">${itemCell}</td>
          <td><span class="cell-truncate" title="${escapeHtml(r.category)}">${formatWithPendingTags(r.category)}</span></td>
          <td><span class="cell-truncate" title="${escapeHtml(r.sizeSystem)}">${formatWithPendingTags(r.sizeSystem)}</span></td>
          <td><span class="cell-truncate" title="${escapeHtml(r.customization)}">${formatWithPendingTags(r.customization)}</span></td>
          <td>${formatWithPendingTags(r.priceBand)}</td>
          <td class="num">${formatPriceCell(r)}</td>
          <td class="num">${r.pendingCount > 0 ? `<span class="tag-pending">${r.pendingCount}</span>` : "0"}</td>
          <td class="col-action"><button type="button" class="btn-text btn-detail" data-id="${escapeHtml(r.id)}">檢視</button></td>
        </tr>`;
      })
      .join("");
    updateSortHeaders();
  }

  function renderComparePanel() {
    if (!els.comparePanel) {
      return;
    }
    const selected = rows.filter((r) => compareIds.has(r.id));
    if (selected.length < COMPARE_MIN) {
      els.comparePanel.classList.add("compare-panel--empty");
      els.comparePanel.innerHTML =
        '<p class="compare-placeholder">請勾選至少 2 個品牌（最多 4 個）</p>';
      return;
    }
    els.comparePanel.classList.remove("compare-panel--empty");
    els.comparePanel.innerHTML = `<div class="compare-grid">${selected
      .map((r) => {
        const items =
          r.itemCount === null ? "待確認" : String(r.itemCount);
        let price = "—";
        if (r.priceMin === null && r.priceMax === null) {
          price = "待確認";
        } else {
          const lo = r.priceMin ?? r.priceMax;
          const hi = r.priceMax ?? r.priceMin;
          price = `${lo} – ${hi}`;
        }
        return `<article class="compare-card">
          <h3>${formatWithPendingTags(r.name)}</h3>
          <dl>
            <dt>品項數</dt><dd>${formatWithPendingTags(items)}</dd>
            <dt>分類架構</dt><dd>${formatWithPendingTags(r.category)}</dd>
            <dt>尺寸系統</dt><dd>${formatWithPendingTags(r.sizeSystem)}</dd>
            <dt>客製化</dt><dd>${formatWithPendingTags(r.customization)}</dd>
            <dt>價格帶</dt><dd>${formatWithPendingTags(r.priceBand)}</dd>
            <dt>價格區間</dt><dd>${price}</dd>
            <dt>待確認標記數</dt><dd>${r.pendingCount}</dd>
          </dl>
          <button type="button" class="btn-text btn-detail" data-id="${escapeHtml(r.id)}">完整詳情</button>
        </article>`;
      })
      .join("")}</div>`;
  }

  function refreshViews() {
    const filtered = getFilteredRows();
    renderKpis(rows);
    renderItemBarChart(rows);
    renderPriceDumbbell(rows);
    renderSizeCustomSummary(rows);
    renderTable(filtered);
    renderComparePanel();
  }

  /**
   * @param {string} id
   */
  function openDrawer(id) {
    const row = rows.find((r) => r.id === id);
    if (!row || !els.brandDrawer || !els.drawerBackdrop || !els.drawerTitle || !els.drawerBody) {
      return;
    }
    els.drawerTitle.textContent = row.name;
    els.drawerBody.innerHTML = buildDrawerContent(row);
    els.brandDrawer.hidden = false;
    els.drawerBackdrop.hidden = false;
    els.brandDrawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      els.brandDrawer?.classList.add("is-open");
    });
  }

  function closeDrawer() {
    if (!els.brandDrawer || !els.drawerBackdrop) {
      return;
    }
    els.brandDrawer.classList.remove("is-open");
    els.brandDrawer.setAttribute("aria-hidden", "true");
    els.drawerBackdrop.hidden = true;
    window.setTimeout(() => {
      els.brandDrawer.hidden = true;
    }, 250);
  }

  /**
   * @param {BrandRow} row
   */
  function buildDrawerContent(row) {
    const blocks = [];
    const fieldLabels = [
      ["categoryStructure", "分類架構"],
      ["category_structure", "分類架構"],
      ["categories", "分類"],
      ["sizeSystem", "尺寸系統"],
      ["size_system", "尺寸系統"],
      ["customization", "客製化"],
      ["priceBand", "價格帶"],
      ["price_band", "價格帶"],
      ["priceRange", "價格區間"],
      ["notes", "備註"],
      ["note", "備註"],
    ];

    const shown = new Set();
    for (const [key, label] of fieldLabels) {
      if (key in row.raw && !shown.has(label)) {
        shown.add(label);
        blocks.push(renderDetailBlock(label, row.raw[key]));
      }
    }

    const items = pickFirst(row.raw, ["items", "menuItems", "menu_items", "products"]);
    if (Array.isArray(items) && items.length > 0) {
      const lis = items
        .slice(0, 80)
        .map((item) => {
          if (isObject(item)) {
            const nm = asDisplayString(item.name ?? item.item ?? item.title ?? item["品項"]);
            const extra = Object.entries(item)
              .filter(([k]) => !["name", "item", "title", "品項"].includes(k))
              .map(([k, v]) => `${k}: ${asDisplayString(v)}`)
              .join("；");
            return `<li>${formatWithPendingTags(nm)}${extra ? ` — ${formatWithPendingTags(extra)}` : ""}</li>`;
          }
          return `<li>${formatWithPendingTags(asDisplayString(item))}</li>`;
        })
        .join("");
      const more =
        items.length > 80
          ? `<p class="kpi-sub">其餘 ${items.length - 80} 筆請見下方原始 JSON</p>`
          : "";
      blocks.push(
        `<section class="detail-block"><h3>品項列表（${items.length}）</h3><ul class="item-list">${lis}</ul>${more}</section>`
      );
    }

    blocks.push(
      `<section class="detail-block"><h3>原始資料（JSON）</h3><pre class="detail-pre">${escapeHtml(JSON.stringify(row.raw, null, 2))}</pre></section>`
    );

    return blocks.join("");
  }

  /**
   * @param {string} title
   * @param {unknown} value
   */
  function renderDetailBlock(title, value) {
    const text = flattenField(value);
    return `<section class="detail-block"><h3>${escapeHtml(title)}</h3><p>${formatWithPendingTags(text)}</p></section>`;
  }

  function bindEvents() {
    els.filterSearch?.addEventListener("input", refreshViews);
    els.filterPriceBand?.addEventListener("change", refreshViews);
    els.filterSizeSystem?.addEventListener("change", refreshViews);
    els.filterPendingOnly?.addEventListener("change", refreshViews);

    els.brandsTable?.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const th = target.closest("th.sortable");
      if (th instanceof HTMLElement) {
        const key = th.getAttribute("data-sort");
        if (!key) {
          return;
        }
        if (sortKey === key) {
          sortDir = sortDir === "asc" ? "desc" : "asc";
        } else {
          sortKey = key;
          sortDir = "asc";
        }
        refreshViews();
        return;
      }
      const detailBtn = target.closest(".btn-detail");
      if (detailBtn instanceof HTMLElement) {
        const id = detailBtn.getAttribute("data-id");
        if (id) {
          openDrawer(id);
        }
      }
    });

    els.brandsTbody?.addEventListener("change", (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLInputElement) || !target.classList.contains("compare-check")) {
        return;
      }
      const id = target.getAttribute("data-id");
      if (!id) {
        return;
      }
      if (target.checked) {
        if (compareIds.size >= COMPARE_MAX) {
          target.checked = false;
          return;
        }
        compareIds.add(id);
      } else {
        compareIds.delete(id);
      }
      refreshViews();
    });

    els.drawerClose?.addEventListener("click", closeDrawer);
    els.drawerBackdrop?.addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        closeDrawer();
      }
    });

    els.comparePanel?.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const detailBtn = target.closest(".btn-detail");
      if (detailBtn instanceof HTMLElement) {
        const id = detailBtn.getAttribute("data-id");
        if (id) {
          openDrawer(id);
        }
      }
    });
  }

  /**
   * @param {BrandsPayload} data
   */
  function initMeta(data) {
    if (els.metaNote && data.note) {
      els.metaNote.textContent = data.note;
    }
    if (els.metaGenerated && data.generatedAt) {
      els.metaGenerated.textContent = `資料產生時間：${data.generatedAt}`;
    }
  }

  async function load() {
    try {
      const res = await fetch("data/brands.json", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(
          `無法載入 data/brands.json（HTTP ${res.status}）。請確認協調者已寫入完整資料檔。`
        );
      }
      /** @type {unknown} */
      const json = await res.json();
      if (!isObject(json)) {
        throw new Error("JSON 根物件無效。");
      }
      /** @type {BrandsPayload} */
      const data = {
        generatedAt: typeof json.generatedAt === "string" ? json.generatedAt : undefined,
        sourceImageCount:
          typeof json.sourceImageCount === "number" ? json.sourceImageCount : undefined,
        brandCount: typeof json.brandCount === "number" ? json.brandCount : undefined,
        note: typeof json.note === "string" ? json.note : undefined,
        brands: Array.isArray(json.brands) ? /** @type {Record<string, unknown>[]} */ (json.brands) : [],
      };
      validatePayload(data);
      payload = data;
      rows = data.brands.map((b, i) => normalizeBrand(b, i));
      initMeta(data);
      populateFilterOptions(rows);
      bindEvents();
      refreshViews();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "未知載入錯誤";
      showFatal(msg);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", load);
  } else {
    load();
  }
})();