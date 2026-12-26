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
   *   categoryCount: number;
   *   sizeBucket: string;
   *   promoBuy5: boolean;
   *   promoBottle: boolean;
   *   toppingKind: string;
   *   isBilingual: boolean;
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
    filterSizeBucket: document.getElementById("filter-size-bucket"),
    filterPromo: document.getElementById("filter-promo"),
    filterTopping: document.getElementById("filter-topping"),
    filterBilingual: document.getElementById("filter-bilingual"),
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
   * @param {string} systemText
   */
  function classifySizeBucket(systemText) {
    const sys = systemText || "";
    if (/瓶/.test(sys)) {
      return "L/瓶";
    }
    if (/單一/.test(sys)) {
      return "單一規格";
    }
    if (/依分類/.test(sys)) {
      return "依分類不同";
    }
    if (/M|中|L\s*\/\s*大/.test(sys)) {
      return "M/L";
    }
    return sys || "待確認";
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function formatMenuCategories(brand) {
    const cats = brand.categories;
    if (Array.isArray(cats)) {
      return cats
        .map((c) => {
          if (!isObject(c)) {
            return asDisplayString(c);
          }
          const nm = asDisplayString(c.name ?? c["名稱"]);
          const cnt = c.itemCount ?? c["品項數"];
          return cnt !== undefined ? `${nm}（${cnt}）` : nm;
        })
        .join("、");
    }
    return flattenField(
      pickFirst(brand, ["categoryStructure", "category_structure", "menuStructure", "分類架構"])
    );
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function formatMenuSize(brand) {
    const sizes = brand.sizes;
    if (isObject(sizes)) {
      const sys = asDisplayString(sizes.system ?? sizes["制度"]);
      const det = asDisplayString(sizes.detail ?? sizes["說明"]);
      if (sys !== "—" && det !== "—") {
        return `${sys}｜${det}`;
      }
      return sys !== "—" ? sys : det;
    }
    return flattenField(pickFirst(brand, ["sizeSystem", "size_system", "cupSizes", "尺寸系統"]));
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function formatMenuCustomization(brand) {
    const chunks = [];
    const sugar = brand.sugarOptions ?? brand["甜度"];
    const ice = brand.iceAndTempOptions ?? brand["冰量"];
    if (sugar !== undefined) {
      chunks.push(`甜度：${asDisplayString(sugar)}`);
    }
    if (ice !== undefined) {
      chunks.push(`冰量／溫度：${asDisplayString(ice)}`);
    }
    const top = brand.toppingsAndCustomizations;
    if (isObject(top)) {
      const list = Array.isArray(top.list) ? top.list.map((x) => asDisplayString(x)).join("、") : "";
      const pricing = asDisplayString(top.pricing);
      chunks.push(`加料：${list || "—"}（${pricing}）`);
    }
    if (chunks.length === 0) {
      return flattenField(
        pickFirst(brand, ["customization", "customizations", "customOptions", "客製化"])
      );
    }
    return chunks.join("；");
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function formatMenuPriceBand(brand) {
    const pr = brand.priceRange;
    if (isObject(pr)) {
      const min = parseNumber(pr.min);
      const max = parseNumber(pr.max);
      const pres = pr.presentation ? asDisplayString(pr.presentation) : "";
      if (min !== null && max !== null) {
        return pres ? `${min}–${max} 元｜${pres}` : `${min}–${max} 元`;
      }
    }
    return flattenField(pickFirst(brand, ["priceBand", "price_band", "priceTier", "價格帶"]));
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function detectPromoBuy5(brand) {
    const promos = brand.combosAndPromos;
    if (!Array.isArray(promos)) {
      return false;
    }
    return promos.some((p) => /買\s*5\s*送\s*1|買五送一/i.test(String(p)));
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function detectPromoBottle(brand) {
    const promos = brand.combosAndPromos;
    if (!Array.isArray(promos)) {
      return false;
    }
    return promos.some((p) => /回購.*瓶|瓶.*折|美日瓶|Pro瓶/i.test(String(p)));
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function classifyToppingKind(brand) {
    const top = brand.toppingsAndCustomizations;
    if (!isObject(top)) {
      return "pending";
    }
    const pricing = String(top.pricing ?? "");
    if (!pricing || PENDING_RE.test(pricing)) {
      return "pending";
    }
    if (/三階|多階|\+10、\+20|10.*15.*20|10、15、20、25/.test(pricing)) {
      return "tiered";
    }
    return "single";
  }

  /**
   * @param {Record<string, unknown>} brand
   */
  function detectBilingual(brand) {
    const blob = JSON.stringify([
      brand.categories,
      brand.iconsAndAnnotations,
      brand.architecturalHighlights,
      brand.combosAndPromos,
    ]);
    return /中英|雙語|English|FLAVORED|CLASSIC MILK|Original TEA|英譯/i.test(blob);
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

    const category = formatMenuCategories(brand);
    const sizeSystem = formatMenuSize(brand);
    const sizeBucket = classifySizeBucket(
      isObject(brand.sizes) ? asDisplayString(brand.sizes.system) : sizeSystem
    );
    const customization = formatMenuCustomization(brand);
    const priceBand = formatMenuPriceBand(brand);
    const itemCount = resolveItemCount(brand);
    const categoryCount = Array.isArray(brand.categories) ? brand.categories.length : 0;
    const { min: priceMin, max: priceMax } = resolvePriceRange(brand);
    const pendingCount = countPendingDeep(brand);
    const promoBuy5 = detectPromoBuy5(brand);
    const promoBottle = detectPromoBottle(brand);
    const toppingKind = classifyToppingKind(brand);
    const isBilingual = detectBilingual(brand);

    const searchText = [
      name,
      category,
      sizeSystem,
      sizeBucket,
      customization,
      priceBand,
      ...(Array.isArray(brand.combosAndPromos) ? brand.combosAndPromos : []),
      ...(Array.isArray(brand.architecturalHighlights) ? brand.architecturalHighlights : []),
    ]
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
      categoryCount,
      sizeBucket,
      promoBuy5,
      promoBottle,
      toppingKind,
      isBilingual,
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
      const key = r.sizeBucket === "—" ? "（未標示）" : r.sizeBucket;
      sizeDist.set(key, (sizeDist.get(key) ?? 0) + 1);
    }
    const sizeSummary = [...sizeDist.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k}×${v}`)
      .join(" · ");

    const priceMins = list.map((r) => r.priceMin).filter((v) => v !== null);
    const priceMaxs = list.map((r) => r.priceMax).filter((v) => v !== null);
    const cupPriceBand =
      priceMins.length && priceMaxs.length
        ? `${Math.min(...priceMins)}–${Math.max(...priceMaxs)} 元`
        : "—";

    const cards = [
      {
        label: "總品牌數",
        value: String(EXPECTED_BRAND_COUNT),
        sub: `來源圖片 ${payload.sourceImageCount ?? "—"} 張`,
      },
      {
        label: "總品項數",
        value: itemsKnown === list.length ? String(totalItems) : `${totalItems}+`,
        sub: itemsKnown < list.length ? `${list.length - itemsKnown} 牌品項數待確認` : "已加總各品牌 totalItems",
      },
      {
        label: "規格制度分布",
        value: sizeSummary || "—",
        sub: `${sizeDist.size} 種正規化規格類型`,
      },
      {
        label: "單杯價格帶",
        value: cupPriceBand,
        sub: "跨品牌最低價～最高價",
      },
      {
        label: "待確認項目",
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
      const sk = r.sizeBucket === "—" ? "（未標示）" : r.sizeBucket;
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
    if (!els.filterPriceBand) {
      return;
    }
    const bands = new Set();
    for (const r of list) {
      bands.add(r.priceBand === "—" ? "" : r.priceBand);
    }
    fillSelect(els.filterPriceBand, [...bands].filter(Boolean).sort());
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
    const sizeBucket = els.filterSizeBucket?.value ?? "";
    const promo = els.filterPromo?.value ?? "";
    const topping = els.filterTopping?.value ?? "";
    const bilingual = els.filterBilingual?.value ?? "";
    const pendingOnly = Boolean(els.filterPendingOnly?.checked);

    return rows.filter((r) => {
      if (q && !r.searchText.includes(q)) {
        return false;
      }
      if (band && r.priceBand !== band) {
        return false;
      }
      if (sizeBucket && r.sizeBucket !== sizeBucket) {
        return false;
      }
      if (promo === "buy5" && !r.promoBuy5) {
        return false;
      }
      if (promo === "bottle" && !r.promoBottle) {
        return false;
      }
      if (promo === "none") {
        const promos = r.raw.combosAndPromos;
        if (Array.isArray(promos) && promos.length > 0) {
          return false;
        }
      }
      if (topping && r.toppingKind !== topping) {
        return false;
      }
      if (bilingual === "yes" && !r.isBilingual) {
        return false;
      }
      if (bilingual === "no" && r.isBilingual) {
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
        case "priceMax":
          va = a.priceMax;
          vb = b.priceMax;
          break;
        case "categoryCount":
          va = a.categoryCount;
          vb = b.categoryCount;
          break;
        case "sizeBucket":
          va = a.sizeBucket;
          vb = b.sizeBucket;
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
        const nameCell =
          r.raw.brandNameConfirmed === false
            ? `${formatWithPendingTags(r.name)} <span class="tag-pending">品牌待確認</span>`
            : formatWithPendingTags(r.name);
        const bilingualTag = r.isBilingual ? ' <span class="tag-muted">雙語</span>' : "";
        const minCell =
          r.priceMin === null
            ? '<span class="tag-pending">待確認</span>'
            : escapeHtml(String(r.priceMin));
        const maxCell =
          r.priceMax === null
            ? '<span class="tag-pending">待確認</span>'
            : escapeHtml(String(r.priceMax));
        return `<tr data-id="${escapeHtml(r.id)}" class="row-brand">
          <td class="col-check"><input type="checkbox" class="compare-check" data-id="${escapeHtml(r.id)}" ${checked} ${disabled} aria-label="選取 ${escapeHtml(r.name)} 比較"/></td>
          <td>${nameCell}${bilingualTag}</td>
          <td class="num">${itemCell}</td>
          <td class="num">${r.categoryCount}</td>
          <td title="${escapeHtml(r.sizeSystem)}">${formatWithPendingTags(r.sizeBucket)}</td>
          <td><span class="cell-truncate" title="${escapeHtml(r.customization)}">${formatWithPendingTags(r.customization)}</span></td>
          <td class="num">${minCell}</td>
          <td class="num">${maxCell}</td>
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
        const b = r.raw;
        const promos = Array.isArray(b.combosAndPromos)
          ? b.combosAndPromos.map((p) => asDisplayString(p)).join("、")
          : "—";
        const icons = Array.isArray(b.iconsAndAnnotations)
          ? b.iconsAndAnnotations.map((p) => asDisplayString(p)).join("、")
          : "—";
        const highlights = Array.isArray(b.architecturalHighlights)
          ? b.architecturalHighlights.map((p) => asDisplayString(p)).join("；")
          : "—";
        const pricePresentation = isObject(b.priceRange)
          ? asDisplayString(b.priceRange.presentation)
          : "—";
        return `<article class="compare-card">
          <h3>${formatWithPendingTags(r.name)}</h3>
          <dl>
            <dt>分類架構</dt><dd>${formatWithPendingTags(r.category)}</dd>
            <dt>品項數</dt><dd>${formatWithPendingTags(items)}（${r.categoryCount} 分類）</dd>
            <dt>規格容量</dt><dd>${formatWithPendingTags(r.sizeSystem)}</dd>
            <dt>價格呈現</dt><dd>${formatWithPendingTags(pricePresentation)}（${price}）</dd>
            <dt>甜度／冰量</dt><dd>${formatWithPendingTags(r.customization)}</dd>
            <dt>促銷規則</dt><dd>${formatWithPendingTags(promos)}</dd>
            <dt>圖示標示</dt><dd>${formatWithPendingTags(icons)}</dd>
            <dt>架構特色</dt><dd>${formatWithPendingTags(highlights)}</dd>
            <dt>待確認</dt><dd>${r.pendingCount}</dd>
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
    const b = row.raw;
    const blocks = [];

    if (b.menuVersionOrStore) {
      blocks.push(renderDetailBlock("門市／版本", b.menuVersionOrStore));
    }
    if (b.visualFeatures) {
      blocks.push(renderDetailBlock("圖面特徵", b.visualFeatures));
    }

    const cats = b.categories;
    if (Array.isArray(cats) && cats.length > 0) {
      const maxCat = Math.max(
        ...cats.map((c) => (isObject(c) ? parseNumber(c.itemCount) ?? 0 : 0)),
        1
      );
      const bars = cats
        .map((c) => {
          if (!isObject(c)) {
            return "";
          }
          const nm = asDisplayString(c.name);
          const cnt = parseNumber(c.itemCount) ?? 0;
          const notes = c.notes ? asDisplayString(c.notes) : "";
          return `<div class="cat-bar">
            <div class="cat-bar-head"><span>${formatWithPendingTags(nm)}</span><span>${cnt}</span></div>
            <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${(cnt / maxCat) * 100}%"></div></div>
            ${notes ? `<p class="kpi-sub">${formatWithPendingTags(notes)}</p>` : ""}
          </div>`;
        })
        .join("");
      blocks.push(
        `<section class="detail-block"><h3>分類與品項數</h3><div class="cat-bars">${bars}</div></section>`
      );
    }

    if (b.sugarOptions !== undefined) {
      blocks.push(renderDetailBlock("甜度", b.sugarOptions));
    }
    if (b.iceAndTempOptions !== undefined) {
      blocks.push(renderDetailBlock("冰量／溫度", b.iceAndTempOptions));
    }
    if (b.toppingsAndCustomizations !== undefined) {
      blocks.push(renderDetailBlock("加料與客製", b.toppingsAndCustomizations));
    }
    if (Array.isArray(b.combosAndPromos)) {
      blocks.push(
        `<section class="detail-block"><h3>促銷規則</h3><ul class="item-list">${b.combosAndPromos
          .map((p) => `<li>${formatWithPendingTags(asDisplayString(p))}</li>`)
          .join("")}</ul></section>`
      );
    }
    if (Array.isArray(b.iconsAndAnnotations)) {
      blocks.push(
        `<section class="detail-block"><h3>圖示系統</h3><ul class="item-list">${b.iconsAndAnnotations
          .map((p) => `<li>${formatWithPendingTags(asDisplayString(p))}</li>`)
          .join("")}</ul></section>`
      );
    }
    if (Array.isArray(b.architecturalHighlights)) {
      blocks.push(
        `<section class="detail-block"><h3>架構特色</h3><ul class="item-list">${b.architecturalHighlights
          .map((p) => `<li>${formatWithPendingTags(asDisplayString(p))}</li>`)
          .join("")}</ul></section>`
      );
    }

    const pendingItems = [];
    if (Array.isArray(b.pending)) {
      pendingItems.push(...b.pending.map((p) => asDisplayString(p)));
    }
    if (b.brandNameConfirmed === false) {
      pendingItems.push("品牌名稱未印在圖上");
    }
    if (pendingItems.length > 0) {
      blocks.push(
        `<section class="detail-block"><h3>待確認清單</h3><ul class="item-list">${pendingItems
          .map((p) => `<li><span class="tag-pending">待確認</span> ${formatWithPendingTags(p)}</li>`)
          .join("")}</ul></section>`
      );
    }

  if (blocks.length === 0) {
      blocks.push(
        `<section class="detail-block"><h3>原始資料</h3><pre class="detail-pre">${escapeHtml(JSON.stringify(b, null, 2))}</pre></section>`
      );
    }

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
    els.filterSizeBucket?.addEventListener("change", refreshViews);
    els.filterPromo?.addEventListener("change", refreshViews);
    els.filterTopping?.addEventListener("change", refreshViews);
    els.filterBilingual?.addEventListener("change", refreshViews);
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

    els.brandsTbody?.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      if (target.closest(".compare-check") || target.closest(".btn-detail")) {
        return;
      }
      const tr = target.closest("tr.row-brand");
      if (tr instanceof HTMLElement) {
        const id = tr.getAttribute("data-id");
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

  /** @type {boolean} */
  let templateLoaded = false;
  /** @type {boolean} */
  let visualLoaded = false;
  /** @type {boolean} */
  let dataStructureLoaded = false;
  /** @type {boolean} */
  let guijiLoaded = false;
  /** @type {boolean} */
  let proposalLoaded = false;
  /** @type {boolean} */
  let wireframesLoaded = false;

  /** @type {Record<string, string>} */
  const VIEW_TITLES = {
    compare: "跨品牌飲料菜單架構比對",
    template: "通用飲料菜單管理模板規格",
    visual: "菜單視覺架構比對",
    datastructure: "菜單內容資料結構比對",
    guiji: "龜記現有後台與通用模板對應比較",
    proposal: "新後台調整建議",
    wireframes: "後台畫面草圖",
  };

  /** @type {Record<string, string>} */
  const VIEW_HASH = {
    compare: "",
    template: "template",
    visual: "visual",
    datastructure: "datastructure",
    guiji: "guiji-compare",
    proposal: "new-cms-proposal",
    wireframes: "cms-wireframes",
  };

  /** @type {Record<string, "compare" | "template" | "visual" | "datastructure" | "guiji" | "proposal" | "wireframes">} */
  const HASH_VIEW = {
    "": "compare",
    compare: "compare",
    template: "template",
    visual: "visual",
    datastructure: "datastructure",
    "guiji-compare": "guiji",
    "new-cms-proposal": "proposal",
    "cms-wireframes": "wireframes",
  };

  /**
   * @returns {"compare" | "template" | "visual" | "datastructure" | "guiji" | "proposal" | "wireframes"}
   */
  function getViewFromHash() {
    const raw = location.hash.replace(/^#/, "").trim();
    const mapped = HASH_VIEW[raw];
    if (mapped) {
      return mapped;
    }
    return "compare";
  }

  /**
   * @param {"compare" | "template" | "visual" | "datastructure" | "guiji" | "proposal" | "wireframes"} view
   * @param {boolean} [updateHash]
   */
  function switchView(view, updateHash = true) {
    const pageTitle = document.getElementById("page-title");
    const viewIds = [
      "compare",
      "template",
      "visual",
      "datastructure",
      "guiji",
      "proposal",
      "wireframes",
    ];

    viewIds.forEach((id) => {
      const panel = document.getElementById(`view-${id}`);
      const tab = document.getElementById(`tab-${id}`);
      const active = id === view;
      if (panel) {
        panel.hidden = !active;
        panel.classList.toggle("view-panel--active", active);
      }
      if (tab) {
        tab.classList.toggle("view-tab--active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
      }
    });

    if (pageTitle && VIEW_TITLES[view]) {
      pageTitle.textContent = VIEW_TITLES[view];
    }
    if (view === "template" && !templateLoaded) {
      void ensureTemplateView();
    }
    if (view === "visual" && !visualLoaded) {
      void ensureVisualView();
    }
    if (view === "datastructure" && !dataStructureLoaded) {
      void ensureDataStructureView();
    }
    if (view === "guiji" && !guijiLoaded) {
      void ensureGuijiView();
    }
    if (view === "proposal" && !proposalLoaded) {
      void ensureProposalView();
    }
    if (view === "wireframes" && !wireframesLoaded) {
      void ensureWireframesView();
    }
    if (updateHash) {
      const hash = VIEW_HASH[view] ?? "";
      const next = hash ? `#${hash}` : `${location.pathname}${location.search}`;
      if (location.hash.replace(/^#/, "") !== hash) {
        history.replaceState(null, "", hash ? `#${hash}` : next);
      }
    }
  }

  function bindViewTabs() {
    document.querySelectorAll(".view-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const view = btn.getAttribute("data-view");
        if (
          view === "compare" ||
          view === "template" ||
          view === "visual" ||
          view === "datastructure" ||
          view === "guiji" ||
          view === "proposal" ||
          view === "wireframes"
        ) {
          switchView(
            /** @type {"compare" | "template" | "visual" | "datastructure" | "guiji" | "proposal" | "wireframes"} */ (
              view
            )
          );
        }
      });
    });
    window.addEventListener("hashchange", () => {
      switchView(getViewFromHash(), false);
    });
  }

  async function ensureTemplateView() {
    const api = window.MenuTemplateView;
    if (!api || templateLoaded) {
      return;
    }
    try {
      const data = await api.fetchTemplateSpec();
      api.renderTemplateView(data);
      templateLoaded = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "模板規格載入失敗";
      showFatal(msg);
    }
  }

  async function ensureVisualView() {
    const api = window.MenuVisualView;
    if (!api || visualLoaded) {
      return;
    }
    try {
      const data = await api.fetchVisualArchitecture();
      api.renderVisualView(data);
      visualLoaded = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "視覺架構資料載入失敗";
      showFatal(msg);
    }
  }

  async function ensureDataStructureView() {
    const api = window.MenuDataStructureView;
    if (!api || dataStructureLoaded) {
      return;
    }
    try {
      const data = await api.fetchDataStructureCompare();
      api.renderDataStructureView(data);
      dataStructureLoaded = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "資料結構比對載入失敗";
      showFatal(msg);
    }
  }

  async function ensureGuijiView() {
    const api = window.MenuGuijiView;
    if (!api || guijiLoaded) {
      return;
    }
    try {
      const data = await api.fetchGuijiComparison();
      api.renderGuijiView(data);
      guijiLoaded = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "龜記後台對應比較載入失敗";
      showFatal(msg);
    }
  }

  async function ensureProposalView() {
    const api = window.MenuNewCmsProposalView;
    if (!api || proposalLoaded) {
      return;
    }
    try {
      const data = await api.fetchNewCmsProposal();
      api.renderProposalView(data);
      proposalLoaded = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "新後台調整建議載入失敗";
      showFatal(msg);
    }
  }

  async function ensureWireframesView() {
    const api = window.MenuCmsWireframesView;
    if (!api || wireframesLoaded) {
      return;
    }
    try {
      const bundle = await api.fetchWireframesBundle();
      api.renderWireframesView(bundle.wireframes, bundle.brands);
      wireframesLoaded = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "後台畫面草圖載入失敗";
      showFatal(msg);
    }
  }

  async function load() {
    try {
      bindViewTabs();
      const initialView = getViewFromHash();
      if (initialView !== "compare") {
        switchView(initialView, false);
      }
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