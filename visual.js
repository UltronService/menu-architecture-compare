(function () {
  "use strict";

  const EXPECTED_BRAND_COUNT = 14;
  const PENDING_RE = /待確認/;

  /** @typedef {{
   *   generatedAt?: string;
   *   topic?: string;
   *   sourceImageCount?: number;
   *   brandCount?: number;
   *   note?: string;
   *   archetypes?: Archetype[];
   *   brands?: VisualBrand[];
   * }} VisualPayload */

  /** @typedef {{
   *   id: string;
   *   name: string;
   *   brands?: string[];
   *   coreFeatures?: string[];
   *   pros?: string[];
   *   cons?: string[];
   *   digitalMenuTakeaways?: string[];
   * }} Archetype */

  /** @typedef {Record<string, unknown>} VisualBrand */

  /** @type {VisualPayload | null} */
  let visualPayload = null;

  /** @type {{ archetypeId: string; orientation: string; imagery: string; query: string }} */
  let visualFilter = {
    archetypeId: "",
    orientation: "",
    imagery: "",
    query: "",
  };

  let visualEventsBound = false;

  const COLOR_MAP = {
    白: "#ffffff",
    白色: "#ffffff",
    米白: "#f5f0e8",
    米白色: "#f5f0e8",
    黑: "#1a1a18",
    黑色: "#1a1a18",
    咖啡: "#6f4e37",
    咖啡色: "#6f4e37",
    橘: "#e67e22",
    橘色: "#e67e22",
    珊瑚橘: "#f0805a",
    藍: "#3d6b9e",
    深藍: "#1e3a5f",
    深藍色: "#1e3a5f",
    紅: "#c0392b",
    紅色: "#c0392b",
    黃: "#f1c40f",
    黃色: "#f1c40f",
    綠: "#27ae60",
    橄欖綠: "#6b7c3a",
    洋紅: "#c2185b",
    莓紅: "#b83280",
    粉紅: "#f48fb1",
    淺藍: "#81d4fa",
    淺灰綠: "#c5d4c8",
    淺灰綠色: "#c5d4c8",
    淺褐: "#c4a77d",
    灰: "#9e9e9e",
  };

  const els = {
    visualMeta: document.getElementById("visual-meta"),
    visualArchetypes: document.getElementById("visual-archetypes"),
    visualPatterns: document.getElementById("visual-patterns"),
    visualBrands: document.getElementById("visual-brands"),
    visualSearch: document.getElementById("visual-search"),
    visualFilterArchetype: document.getElementById("visual-filter-archetype"),
    visualFilterOrientation: document.getElementById("visual-filter-orientation"),
    visualFilterImagery: document.getElementById("visual-filter-imagery"),
    visualResultCount: document.getElementById("visual-result-count"),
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
      .map((part) => (part === "待確認" ? '<span class="tag-pending">待確認</span>' : escapeHtml(part)))
      .join("");
  }

  /**
   * @param {string} label
   * @returns {string}
   */
  function colorToHex(label) {
    const trimmed = label.trim();
    for (const [key, hex] of Object.entries(COLOR_MAP)) {
      if (trimmed.includes(key)) {
        return hex;
      }
    }
    let hash = 0;
    for (let i = 0; i < trimmed.length; i += 1) {
      hash = trimmed.charCodeAt(i) + ((hash << 5) - hash);
    }
    const h = Math.abs(hash) % 360;
    return `hsl(${h}, 42%, 48%)`;
  }

  /**
   * @param {string} colorText
   * @returns {string}
   */
  function renderSwatches(colorText) {
    const parts = colorText.split(/[、,，/]/).map((p) => p.trim()).filter(Boolean);
    const slice = parts.slice(0, 4);
    if (slice.length === 0) {
      return "";
    }
    return `<div class="color-swatches">${slice
      .map(
        (p) =>
          `<span class="color-swatch" title="${escapeHtml(p)}" style="--swatch:${colorToHex(p)}"></span>`
      )
      .join("")}</div>`;
  }

  /**
   * @param {VisualBrand} brand
   * @returns {"直式" | "橫式"}
   */
  function normalizeOrientation(brand) {
    const layout = isObject(brand.layout) ? brand.layout : {};
    const o = String(layout.orientation ?? "");
    if (o.includes("直")) {
      return "直式";
    }
    return "橫式";
  }

  /**
   * @param {VisualBrand} brand
   * @returns {("photo" | "illustration" | "text")[]}
   */
  function getImageryTags(brand) {
    /** @type {("photo" | "illustration" | "text")[]} */
    const tags = [];
    const img = isObject(brand.imagery) ? brand.imagery : {};
    const photos = String(img.productPhotos ?? "");
    if (/實拍/.test(photos) && !/^無實拍/.test(photos)) {
      tags.push("photo");
    }
    const mascot = String(img.mascotOrCollab ?? "");
    const rank = String(img.rankingWall ?? "");
    const textOnly = String(img.textOnly ?? "");
    if (
      (/^有|；有|有線條|聯名插畫/.test(mascot) && !/^無/.test(mascot)) ||
      /插畫/.test(rank) ||
      /插畫|杯型/.test(textOnly)
    ) {
      tags.push("illustration");
    }
    if (textOnly === "是" || /純文字/.test(textOnly)) {
      tags.push("text");
    }
    if (tags.length === 0 && /大致是/.test(textOnly)) {
      if (/插畫/.test(textOnly)) {
        tags.push("illustration");
      } else {
        tags.push("text");
      }
    }
    return tags;
  }

  /**
   * @param {VisualPayload} data
   */
  function validatePayload(data) {
    if (data.brandCount !== EXPECTED_BRAND_COUNT) {
      throw new Error(
        `visual-architecture.json：brandCount 應為 ${EXPECTED_BRAND_COUNT}（目前 ${data.brandCount}）`
      );
    }
    if (!Array.isArray(data.brands) || data.brands.length !== EXPECTED_BRAND_COUNT) {
      throw new Error("visual-architecture.json：brands 須為 14 筆。");
    }
    if (!Array.isArray(data.archetypes) || data.archetypes.length !== 5) {
      throw new Error("visual-architecture.json：archetypes 須為 5 筆。");
    }
  }

  /**
   * @param {VisualPayload} data
   */
  function renderMeta(data) {
    if (!els.visualMeta) {
      return;
    }
    const lines = [
      data.topic ? `主題：${data.topic}` : "",
      data.sourceImageCount !== undefined ? `來源圖片 ${data.sourceImageCount} 張` : "",
      data.generatedAt ? `產生時間：${data.generatedAt}` : "",
      data.note ?? "",
    ].filter(Boolean);
    els.visualMeta.innerHTML = lines
      .map((line) => `<p>${formatWithPendingTags(line)}</p>`)
      .join("");
  }

  /**
   * @param {VisualPayload} data
   */
  function renderArchetypes(data) {
    if (!els.visualArchetypes || !data.archetypes) {
      return;
    }
    els.visualArchetypes.innerHTML = data.archetypes
      .map((arch) => {
        const brandCount = arch.brands?.length ?? 0;
        const active =
          visualFilter.archetypeId === arch.id ? " archetype-card--active" : "";
        const pros = (arch.pros ?? [])
          .slice(0, 2)
          .map((p) => `<li>${formatWithPendingTags(p)}</li>`)
          .join("");
        const cons = (arch.cons ?? [])
          .slice(0, 2)
          .map((p) => `<li>${formatWithPendingTags(p)}</li>`)
          .join("");
        const digital = (arch.digitalMenuTakeaways ?? [])
          .slice(0, 2)
          .map((p) => `<li>${formatWithPendingTags(p)}</li>`)
          .join("");
        const features = (arch.coreFeatures ?? [])
          .slice(0, 3)
          .map((p) => `<li>${formatWithPendingTags(p)}</li>`)
          .join("");
        const repBrands = (arch.brands ?? [])
          .map((b) => `<span class="brand-chip">${formatWithPendingTags(b)}</span>`)
          .join("");
        return `<article class="archetype-card${active}" data-archetype-id="${escapeHtml(arch.id)}" tabindex="0" role="button" aria-pressed="${visualFilter.archetypeId === arch.id ? "true" : "false"}">
          <header class="archetype-card-head">
            <span class="archetype-id">版型 ${escapeHtml(arch.id)}</span>
            <h3>${formatWithPendingTags(arch.name)}</h3>
            <span class="archetype-count">${brandCount} 品牌</span>
          </header>
          <p class="archetype-rep-label">代表品牌</p>
          <div class="brand-chips">${repBrands}</div>
          <div class="archetype-cols">
            <div>
              <p class="archetype-sub">核心特徵</p>
              <ul class="archetype-list">${features}</ul>
            </div>
            <div>
              <p class="archetype-sub">優點</p>
              <ul class="archetype-list archetype-list--pro">${pros}</ul>
              <p class="archetype-sub">缺點</p>
              <ul class="archetype-list archetype-list--con">${cons}</ul>
            </div>
          </div>
          <p class="archetype-sub">電子菜單／看板借鏡</p>
          <ul class="archetype-list archetype-list--digital">${digital}</ul>
        </article>`;
      })
      .join("");
  }

  /**
   * @param {VisualBrand[]} brands
   * @param {(b: VisualBrand) => string} getter
   * @param {string} title
   */
  function renderPatternGroup(brands, getter, title) {
    /** @type {Map<string, string[]>} */
    const groups = new Map();
    for (const b of brands) {
      const key = getter(b).trim() || "（未標示）";
      const name = String(b.brandName ?? "");
      const list = groups.get(key) ?? [];
      list.push(name);
      groups.set(key, list);
    }
    const rows = [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 6)
      .map(
        ([style, names]) =>
          `<tr>
            <td class="pattern-style">${formatWithPendingTags(style)}</td>
            <td><div class="brand-chips">${names.map((n) => `<span class="brand-chip">${formatWithPendingTags(n)}</span>`).join("")}</div></td>
          </tr>`
      )
      .join("");
    return `<div class="pattern-block">
      <h4>${escapeHtml(title)}</h4>
      <div class="pattern-table-wrap">
        <table class="pattern-table">
          <thead><tr><th scope="col">手法摘要</th><th scope="col">品牌分布</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
  }

  /**
   * @param {VisualPayload} data
   */
  function renderPatterns(data) {
    if (!els.visualPatterns || !data.brands) {
      return;
    }
    const brands = data.brands;
    const blocks = [
      renderPatternGroup(
        brands,
        (b) => {
          const c = isObject(b.categoryAndPrice) ? b.categoryAndPrice : {};
          return String(c.categoryTitleStyle ?? "—");
        },
        "分類標題樣式"
      ),
      renderPatternGroup(
        brands,
        (b) => {
          const c = isObject(b.categoryAndPrice) ? b.categoryAndPrice : {};
          return String(c.priceAlignment ?? "—");
        },
        "價格引導對齊"
      ),
      renderPatternGroup(
        brands,
        (b) => {
          const o = isObject(b.optionsAndIcons) ? b.optionsAndIcons : {};
          return String(o.sugarIceDisplay ?? "—");
        },
        "糖冰視覺呈現"
      ),
    ];
    els.visualPatterns.innerHTML = blocks.join("");
  }

  /**
   * @param {VisualBrand} brand
   * @returns {string}
   */
  function buildBrandSearchText(brand) {
    return JSON.stringify(brand).toLowerCase();
  }

  /**
   * @returns {VisualBrand[]}
   */
  function getFilteredBrands() {
    if (!visualPayload?.brands) {
      return [];
    }
    const q = visualFilter.query.trim().toLowerCase();
    return visualPayload.brands.filter((b) => {
      if (visualFilter.archetypeId && String(b.archetypeId) !== visualFilter.archetypeId) {
        return false;
      }
      if (visualFilter.orientation && normalizeOrientation(b) !== visualFilter.orientation) {
        return false;
      }
      if (visualFilter.imagery) {
        const tags = getImageryTags(b);
        if (!tags.includes(/** @type {"photo" | "illustration" | "text"} */ (visualFilter.imagery))) {
          return false;
        }
      }
      if (q && !buildBrandSearchText(b).includes(q)) {
        return false;
      }
      return true;
    });
  }

  function renderBrandCards() {
    if (!els.visualBrands) {
      return;
    }
    const list = getFilteredBrands();
    if (els.visualResultCount) {
      els.visualResultCount.textContent = `顯示 ${list.length}／${EXPECTED_BRAND_COUNT} 品牌`;
    }
    if (list.length === 0) {
      els.visualBrands.innerHTML =
        '<p class="empty-hint">沒有符合條件的品牌，請調整篩選或搜尋。</p>';
      return;
    }
    els.visualBrands.innerHTML = list
      .map((b) => {
        const name = String(b.brandName ?? "—");
        const archId = String(b.archetypeId ?? "");
        const colors = isObject(b.colorAndStyle) ? b.colorAndStyle : {};
        const layout = isObject(b.layout) ? b.layout : {};
        const catPrice = isObject(b.categoryAndPrice) ? b.categoryAndPrice : {};
        const opts = isObject(b.optionsAndIcons) ? b.optionsAndIcons : {};
        const imageryTags = getImageryTags(b);
        const imageryLabels = imageryTags
          .map((t) => {
            if (t === "photo") {
              return "實拍";
            }
            if (t === "illustration") {
              return "插畫";
            }
            return "純文字";
          })
          .join("・");
        const nameHtml =
          b.brandNameConfirmed === false
            ? `${formatWithPendingTags(name)} <span class="tag-pending">品牌待確認</span>`
            : formatWithPendingTags(name);
        const swatchRow = `<div class="color-swatches">
          <span class="color-swatch color-swatch--labeled" style="--swatch:${colorToHex(String(colors.primaryColor ?? ""))}"><em>主色</em></span>
          <span class="color-swatch color-swatch--labeled" style="--swatch:${colorToHex(String(colors.background ?? ""))}"><em>底色</em></span>
          <span class="color-swatch color-swatch--labeled" style="--swatch:${colorToHex(String(colors.accentColor ?? "").split("、")[0] ?? "")}"><em>強調</em></span>
        </div>`;
        return `<article class="visual-brand-card" data-archetype="${escapeHtml(archId)}">
          <header class="visual-brand-head">
            <div>
              <h3>${nameHtml}</h3>
              <span class="tag-arch">版型 ${escapeHtml(archId)}</span>
            </div>
            ${swatchRow}
          </header>
          <div class="visual-tag-row">
            <span class="struct-tag">${escapeHtml(normalizeOrientation(b))}</span>
            <span class="struct-tag">${escapeHtml(String(layout.pages ?? "—"))} 頁</span>
            <span class="struct-tag">${formatWithPendingTags(String(layout.columns ?? "—"))}</span>
            <span class="struct-tag">留白：${formatWithPendingTags(String(colors.density ?? "—"))}</span>
            ${imageryLabels ? `<span class="struct-tag struct-tag--soft">${escapeHtml(imageryLabels)}</span>` : ""}
          </div>
          <p class="visual-distinct"><strong>視覺差異</strong> ${formatWithPendingTags(String(b.distinctiveFeatures ?? "—"))}</p>
          <dl class="visual-dl">
            <dt>分類與價格</dt><dd>${formatWithPendingTags(String(catPrice.categoryTitleStyle ?? "—"))}；${formatWithPendingTags(String(catPrice.priceAlignment ?? "—"))}</dd>
            <dt>糖冰與圖示</dt><dd>${formatWithPendingTags(String(opts.sugarIceDisplay ?? "—"))}；${formatWithPendingTags(String(opts.iconStyle ?? "—"))}</dd>
          </dl>
        </article>`;
      })
      .join("");
  }

  function syncFilterControls() {
    if (els.visualFilterArchetype) {
      els.visualFilterArchetype.value = visualFilter.archetypeId;
    }
    if (els.visualFilterOrientation) {
      els.visualFilterOrientation.value = visualFilter.orientation;
    }
    if (els.visualFilterImagery) {
      els.visualFilterImagery.value = visualFilter.imagery;
    }
    if (els.visualSearch) {
      els.visualSearch.value = visualFilter.query;
    }
  }

  /**
   * @param {string} archetypeId
   */
  function setArchetypeFilter(archetypeId) {
    if (visualFilter.archetypeId === archetypeId) {
      visualFilter.archetypeId = "";
    } else {
      visualFilter.archetypeId = archetypeId;
    }
    syncFilterControls();
    if (visualPayload) {
      renderArchetypes(visualPayload);
    }
    renderBrandCards();
    const brandsSection = document.getElementById("visual-brands-section");
    brandsSection?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function rerenderVisualLists() {
    if (visualPayload) {
      renderArchetypes(visualPayload);
    }
    renderBrandCards();
  }

  function bindVisualEvents() {
    if (visualEventsBound) {
      return;
    }
    visualEventsBound = true;

    els.visualSearch?.addEventListener("input", () => {
      visualFilter.query = els.visualSearch?.value ?? "";
      renderBrandCards();
    });
    els.visualFilterArchetype?.addEventListener("change", () => {
      visualFilter.archetypeId = els.visualFilterArchetype?.value ?? "";
      rerenderVisualLists();
    });
    els.visualFilterOrientation?.addEventListener("change", () => {
      visualFilter.orientation = els.visualFilterOrientation?.value ?? "";
      renderBrandCards();
    });
    els.visualFilterImagery?.addEventListener("change", () => {
      visualFilter.imagery = els.visualFilterImagery?.value ?? "";
      renderBrandCards();
    });

    els.visualArchetypes?.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const card = target.closest(".archetype-card");
      if (!(card instanceof HTMLElement)) {
        return;
      }
      const id = card.getAttribute("data-archetype-id");
      if (id) {
        setArchetypeFilter(id);
      }
    });

    els.visualArchetypes?.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") {
        return;
      }
      const target = ev.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      const card = target.closest(".archetype-card");
      if (!(card instanceof HTMLElement)) {
        return;
      }
      ev.preventDefault();
      const id = card.getAttribute("data-archetype-id");
      if (id) {
        setArchetypeFilter(id);
      }
    });
  }

  /**
   * @param {VisualPayload} data
   */
  function renderVisualView(data) {
    visualPayload = data;
    renderMeta(data);
    renderArchetypes(data);
    renderPatterns(data);
    syncFilterControls();
    renderBrandCards();
    bindVisualEvents();
  }

  /**
   * @returns {Promise<VisualPayload>}
   */
  async function fetchVisualArchitecture() {
    const res = await fetch("data/visual-architecture.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(
        `無法載入 data/visual-architecture.json（HTTP ${res.status}）`
      );
    }
    const json = await res.json();
    if (!isObject(json)) {
      throw new Error("visual-architecture.json 根物件無效");
    }
    /** @type {VisualPayload} */
    const data = json;
    validatePayload(data);
    return data;
  }

  window.MenuVisualView = {
    fetchVisualArchitecture,
    renderVisualView,
  };
})();