(function () {
  "use strict";

  const PENDING_RE = /待確認/;

  /** @typedef {{
   *   title?: string;
   *   generatedAt?: string;
   *   mode?: string;
   *   footerNote?: string;
   *   decisions?: { label: string; text: string }[];
   *   menuPeriodStatuses?: string[];
   *   screenFlow?: { id: string; label: string; roles: string }[];
   *   pilotBrandNames?: string[];
   *   wireframeScreens?: { id: string; title: string; dualBrand: boolean; adminOnly: boolean }[];
   * }} WireframesPayload */

  /** @typedef {Record<string, unknown>} BrandRecord */

  const els = {
    meta: document.getElementById("cwf-meta"),
    decisions: document.getElementById("cwf-decisions"),
    flow: document.getElementById("cwf-screen-flow"),
    wireframes: document.getElementById("cwf-wireframes"),
    footer: document.getElementById("cwf-footer-note"),
  };

  /** @type {BrandRecord | null} */
  let brandGuiji = null;
  /** @type {BrandRecord | null} */
  let brandW50 = null;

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
  function formatWithPending(text) {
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
   * @param {WireframesPayload} data
   */
  function validatePayload(data) {
    if (!Array.isArray(data.decisions) || data.decisions.length < 1) {
      throw new Error("cms-wireframes.json 缺少 decisions");
    }
    if (!Array.isArray(data.screenFlow) || data.screenFlow.length < 8) {
      throw new Error("cms-wireframes.json 缺少 screenFlow");
    }
    if (!Array.isArray(data.wireframeScreens) || data.wireframeScreens.length !== 8) {
      throw new Error("cms-wireframes.json 應含 8 張線框畫面");
    }
  }

  /**
   * @param {BrandRecord[]} brands
   * @param {string} name
   * @returns {BrandRecord | undefined}
   */
  function findBrand(brands, name) {
    return brands.find((b) => b.brandName === name);
  }

  /**
   * @param {BrandRecord} brand
   * @returns {string[]}
   */
  function categoryNames(brand) {
    const cats = brand.categories;
    if (!Array.isArray(cats)) {
      return [];
    }
    return cats
      .map((c) => (isObject(c) && typeof c.name === "string" ? c.name : ""))
      .filter(Boolean);
  }

  /**
   * @param {BrandRecord} brand
   * @returns {{ list: string[]; pricing: string }}
   */
  function toppingInfo(brand) {
    const top = brand.toppingsAndCustomizations;
    if (!isObject(top)) {
      return { list: [], pricing: "待確認" };
    }
    const list = Array.isArray(top.list)
      ? top.list.map((x) => (typeof x === "string" ? x : "待確認"))
      : [];
    const pricing = typeof top.pricing === "string" ? top.pricing : "待確認";
    return { list, pricing };
  }

  /**
   * @param {string} pricing
   * @param {number} index
   * @returns {string}
   */
  function toppingPriceAt(pricing, index) {
    if (!pricing || PENDING_RE.test(pricing)) {
      return "待確認";
    }
    const nums = pricing.match(/\+?\d+/g);
    if (nums && nums[index] !== undefined) {
      return `+${nums[index].replace(/^\+/, "")}`;
    }
    return pricing;
  }

  /**
   * @param {BrandRecord} brand
   * @returns {string}
   */
  function sizeLabel(brand) {
    const sizes = brand.sizes;
    if (isObject(sizes) && typeof sizes.system === "string") {
      return sizes.system;
    }
    return "待確認";
  }

  /**
   * @param {BrandRecord} brand
   * @returns {string}
   */
  function priceRangeLabel(brand) {
    const pr = brand.priceRange;
    if (isObject(pr)) {
      const min = pr.min;
      const max = pr.max;
      if (typeof min === "number" && typeof max === "number") {
        return `${min}–${max} 元（圖面品項價）`;
      }
    }
    return "待確認";
  }

  /**
   * @param {WireframesPayload} data
   */
  function renderMeta(data) {
    if (!els.meta) {
      return;
    }
    const parts = [
      data.mode ? escapeHtml(data.mode) : "",
      data.generatedAt ? `資料產生時間：${escapeHtml(data.generatedAt)}` : "",
    ].filter(Boolean);
    els.meta.innerHTML = parts.map((p) => `<p>${p}</p>`).join("");
  }

  /**
   * @param {WireframesPayload} data
   */
  function renderDecisions(data) {
    if (!els.decisions || !data.decisions) {
      return;
    }
    els.decisions.innerHTML = `<ul class="cwf-decision-list">${data.decisions
      .map(
        (d) =>
          `<li><strong>${escapeHtml(d.label)}</strong> ${formatWithPending(d.text)}</li>`
      )
      .join("")}</ul>`;
  }

  /**
   * @param {string} roles
   * @returns {string}
   */
  function roleBadges(roles) {
    const badges = [];
    if (roles.includes("marketing")) {
      badges.push('<span class="cwf-role cwf-role--marketing">品牌行銷</span>');
    }
    if (roles.includes("admin")) {
      badges.push('<span class="cwf-role cwf-role--admin">奧創管理員</span>');
    }
    return badges.join("");
  }

  /**
   * @param {WireframesPayload} data
   */
  function renderScreenFlow(data) {
    if (!els.flow || !data.screenFlow) {
      return;
    }
    const steps = data.screenFlow;
    const mainFlow = steps.filter((s) => s.id !== "accounts");

    const svgW = 980;
    const stepW = 92;
    const gap = 14;
    const y = 72;
    const startX = 24;

    const nodes = mainFlow
      .map((step, i) => {
        const x = startX + i * (stepW + gap);
        const isPublish = step.id === "publish";
        const boxClass = isPublish ? "cwf-flow-box cwf-flow-box--accent" : "cwf-flow-box";
        const arrow =
          i < mainFlow.length - 1
            ? `<line class="cwf-flow-line" x1="${x + stepW}" y1="${y + 22}" x2="${
                x + stepW + gap
              }" y2="${y + 22}" marker-end="url(#cwf-arrow)"/>`
            : "";
        const short =
          step.label.length > 5 ? `${step.label.slice(0, 4)}…` : step.label;
        return `${arrow}
          <g transform="translate(${x}, ${y})">
            <rect class="${boxClass}" width="${stepW}" height="44" rx="6"/>
            <text class="cwf-flow-label" x="${stepW / 2}" y="26" text-anchor="middle">${escapeHtml(short)}</text>
            <title>${escapeHtml(step.label)}</title>
          </g>`;
      })
      .join("");

    const ax = startX + 2 * (stepW + gap);
    const ay = 8;
    const accountsSvg = `
      <rect class="cwf-flow-box cwf-flow-box--admin" x="${ax}" y="${ay}" width="${stepW + 20}" height="44" rx="6"/>
      <text class="cwf-flow-label" x="${ax + (stepW + 20) / 2}" y="${ay + 26}" text-anchor="middle">帳號管理</text>
      <text class="cwf-flow-sub" x="${ax + (stepW + 20) / 2}" y="${y + 58}" text-anchor="middle">僅奧創管理員</text>
      <line class="cwf-flow-line-dash" x1="${ax + (stepW + 20) / 2}" y1="${ay + 44}" x2="${ax + (stepW + 20) / 2}" y2="${
      y - 4
    }" marker-end="url(#cwf-arrow-dash)"/>`;

    const legend = `<div class="cwf-flow-legend">
      <span>${roleBadges("marketing,admin")} 主流程：登入 → 品牌設定 → 規格與選項 → 分類 → 品項 → 菜單期 → 預覽 → 發布</span>
      <span>${roleBadges("admin")} 另可進入帳號管理</span>
    </div>`;

    const mobileList = steps
      .map((s) => {
        const adminNote = s.roles === "admin" ? " <em>（僅奧創管理員）</em>" : "";
        return `<li><span>${escapeHtml(s.label)}</span> ${roleBadges(s.roles)}${adminNote}</li>`;
      })
      .join("");

    els.flow.innerHTML = `
      ${legend}
      <div class="cwf-flow-scroll" tabindex="0" role="img" aria-label="後台畫面流程">
        <svg class="cwf-flow-svg" viewBox="0 0 ${svgW} 130" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <defs>
            <marker id="cwf-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#8a8578"/>
            </marker>
            <marker id="cwf-arrow-dash" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#5c5a54"/>
            </marker>
          </defs>
          ${accountsSvg}
          ${nodes}
        </svg>
      </div>
      <ol class="cwf-flow-steps cwf-flow-steps--mobile" aria-label="畫面流程（手機版）">${mobileList}</ol>`;
  }

  /**
   * @param {string} activeNav
   * @param {string} bodyHtml
   * @returns {string}
   */
  function adminShell(activeNav, bodyHtml) {
    const navItems = [
      ["品牌設定", "brand"],
      ["規格與選項", "specs"],
      ["分類", "categories"],
      ["品項", "items"],
      ["菜單期", "period"],
      ["預覽", "preview"],
      ["帳號管理", "accounts"],
    ];
    const nav = navItems
      .map(([label, key]) => {
        const active = key === activeNav ? " cwf-wf-nav--active" : "";
        const adminOnly = key === "accounts" ? ' data-admin-only="true"' : "";
        return `<span class="cwf-wf-nav${active}"${adminOnly}>${escapeHtml(label)}</span>`;
      })
      .join("");
    return `<div class="cwf-wf-admin">
      <header class="cwf-wf-topbar">
        <span class="cwf-wf-logo">菜單後台</span>
        <span class="cwf-wf-user">已登入</span>
      </header>
      <div class="cwf-wf-body">
        <aside class="cwf-wf-sidebar">${nav}</aside>
        <div class="cwf-wf-main">${bodyHtml}</div>
      </div>
    </div>`;
  }

  function wireframeLogin() {
    return `<div class="cwf-wf-login">
      <div class="cwf-wf-login-card">
        <h4 class="cwf-wf-h">品牌菜單後台</h4>
        <p class="cwf-wf-hint">龜記／50嵐各自獨立登入網址</p>
        <div class="cwf-wf-field"><label>Email</label><div class="cwf-wf-input">name@brand.com</div></div>
        <div class="cwf-wf-field"><label>密碼</label><div class="cwf-wf-input">••••••••</div></div>
        <div class="cwf-wf-actions"><span class="cwf-wf-btn cwf-wf-btn--primary">登入</span></div>
      </div>
    </div>`;
  }

  /**
   * @param {BrandRecord} brand
   * @param {"guiji" | "w50"} key
   */
  function wireframeBrandSettings(brand, key) {
    const bilingual = key === "w50" ? "開啟（中英雙語）" : "關閉";
    const orient =
      key === "guiji"
        ? "直式看板（圖面為直式長條）"
        : "橫式看板（圖面為橫式）";
    const name = typeof brand.brandName === "string" ? brand.brandName : "待確認";
    const body = `<div class="cwf-wf-panel">
      <h4 class="cwf-wf-h">品牌設定</h4>
      <div class="cwf-wf-grid2">
        <div class="cwf-wf-field"><label>品牌名稱</label><div class="cwf-wf-input">${escapeHtml(name)}</div></div>
        <div class="cwf-wf-field"><label>Logo</label><div class="cwf-wf-upload">上傳圖片</div></div>
        <div class="cwf-wf-field"><label>雙語開關</label><div class="cwf-wf-input">${escapeHtml(bilingual)}</div></div>
        <div class="cwf-wf-field"><label>看板方向</label><div class="cwf-wf-input">${escapeHtml(orient)}</div></div>
      </div>
      <p class="cwf-wf-hint">Firebase 專案與此品牌綁定，不與其他品牌共用資料庫。</p>
    </div>`;
    return adminShell("brand", body);
  }

  /**
   * @param {BrandRecord} brand
   * @param {"guiji" | "w50"} key
   */
  function wireframeSpecOptions(brand, key) {
    const size = sizeLabel(brand);
    const sugar = typeof brand.sugarOptions === "string" ? brand.sugarOptions : "待確認";
    const ice =
      typeof brand.iceAndTempOptions === "string" ? brand.iceAndTempOptions : "待確認";
    const top = toppingInfo(brand);
    const topRows = top.list
      .map((name, i) => {
        const price = formatWithPending(toppingPriceAt(top.pricing, i));
        return `<tr><td>${escapeHtml(name)}</td><td class="num">${price}</td></tr>`;
      })
      .join("");
    const specCols =
      key === "guiji"
        ? "<tr><th>規格欄</th><td>單一價格（每品項一欄）</td></tr>"
        : "<tr><th>規格欄</th><td>M、L 兩欄</td></tr>";
    const body = `<div class="cwf-wf-panel">
      <h4 class="cwf-wf-h">規格欄與選項設定</h4>
      <table class="cwf-wf-table">${specCols}
        <tr><th>甜度段數</th><td>${formatWithPending(sugar)}</td></tr>
        <tr><th>冰量段數</th><td>${formatWithPending(ice)}</td></tr>
      </table>
      <h5 class="cwf-wf-subh">加料清單</h5>
      <table class="cwf-wf-table cwf-wf-table--compact">
        <thead><tr><th>名稱</th><th>加價</th></tr></thead>
        <tbody>${topRows || "<tr><td colspan=\"2\">待確認</td></tr>"}</tbody>
      </table>
      <h5 class="cwf-wf-subh">標籤（節錄圖面圖示）</h5>
      <div class="cwf-wf-chips">${(Array.isArray(brand.iconsAndAnnotations)
        ? brand.iconsAndAnnotations.slice(0, 5)
        : []
      )
        .map((t) => `<span class="cwf-wf-chip">${formatWithPending(String(t))}</span>`)
        .join("")}</div>
    </div>`;
    return adminShell("specs", body);
  }

  /**
   * @param {BrandRecord} brand
   */
  function wireframeCategories(brand) {
    const cats = brand.categories;
    const rows = Array.isArray(cats)
      ? cats
          .map((c, i) => {
            if (!isObject(c)) {
              return "";
            }
            const nm = typeof c.name === "string" ? c.name : "待確認";
            const specDefault =
              typeof c.notes === "string" && c.notes.includes("M")
                ? "M／L"
                : "單一價格";
            return `<tr>
              <td class="cwf-wf-drag">⋮⋮</td>
              <td>${escapeHtml(nm)}</td>
              <td>${formatWithPending(specDefault)}</td>
              <td class="num">${typeof c.itemCount === "number" ? c.itemCount : "—"}</td>
              <td>${i + 1}</td>
            </tr>`;
          })
          .join("")
      : "";
    const body = `<div class="cwf-wf-panel">
      <h4 class="cwf-wf-h">分類管理</h4>
      <p class="cwf-wf-hint">拖曳排序；「預設規格欄」可套用至此分類底下品項。</p>
      <table class="cwf-wf-table">
        <thead><tr><th></th><th>分類</th><th>預設規格欄</th><th>品項數</th><th>排序</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <span class="cwf-wf-btn">＋ 新增分類</span>
    </div>`;
    return adminShell("categories", body);
  }

  /**
   * @param {BrandRecord} brand
   * @param {"guiji" | "w50"} key
   */
  function wireframeItemEdit(brand, key) {
    const cats = categoryNames(brand);
    const cat = cats[0] ?? "待確認";
    const catObj = Array.isArray(brand.categories) ? brand.categories[0] : null;
    const catNote =
      isObject(catObj) && typeof catObj.notes === "string" ? catObj.notes : "";
    const range = priceRangeLabel(brand);
    const priceCells =
      key === "guiji"
        ? `<div class="cwf-wf-field"><label>價格</label><div class="cwf-wf-input tag-pending-wrap">待確認</div></div>`
        : `<div class="cwf-wf-price-row"><label>M</label><div class="cwf-wf-input sm">待確認</div><label>L</label><div class="cwf-wf-input sm">待確認</div></div>`;
    const body = `<div class="cwf-wf-panel">
      <h4 class="cwf-wf-h">品項編輯</h4>
      <p class="cwf-wf-hint">圖面價格帶：${formatWithPending(range)}。各品項實際金額請對照門市菜單圖。</p>
      <div class="cwf-wf-field"><label>名稱</label><div class="cwf-wf-input">待確認（圖面品項名）</div></div>
      <div class="cwf-wf-field"><label>分類</label><div class="cwf-wf-input">${escapeHtml(cat)}${catNote ? ` · ${formatWithPending(catNote)}` : ""}</div></div>
      ${priceCells}
      <div class="cwf-wf-rules">
        <span class="cwf-wf-rule cwf-wf-rule--item">品項覆寫</span>
        <span class="cwf-wf-rule cwf-wf-rule--cat">分類：${formatWithPending(catNote || "—")}</span>
        <span class="cwf-wf-rule cwf-wf-rule--brand">品牌預設</span>
      </div>
      <div class="cwf-wf-chips">${(Array.isArray(brand.iconsAndAnnotations)
        ? brand.iconsAndAnnotations.slice(0, 3)
        : []
      )
        .map((t) => `<span class="cwf-wf-chip">${formatWithPending(String(t))}</span>`)
        .join("")}</div>
      <div class="cwf-wf-actions"><span class="cwf-wf-btn cwf-wf-btn--primary">儲存</span></div>
    </div>`;
    return adminShell("items", body);
  }

  /**
   * @param {BrandRecord} brand
   * @param {string[]} statuses
   */
  function wireframeMenuPeriod(brand, statuses) {
    const statusChips = statuses
      .map((s, i) => {
        const active = i === 0 ? " cwf-wf-status--active" : "";
        return `<span class="cwf-wf-status${active}">${escapeHtml(s)}</span>`;
      })
      .join('<span class="cwf-wf-status-arrow">→</span>');
    const store =
      typeof brand.menuVersionOrStore === "string"
        ? brand.menuVersionOrStore
        : "待確認";
    const body = `<div class="cwf-wf-panel">
      <h4 class="cwf-wf-h">菜單期與發布</h4>
      <div class="cwf-wf-status-row">${statusChips}</div>
      <div class="cwf-wf-grid2">
        <div class="cwf-wf-field"><label>排程時間</label><div class="cwf-wf-input">2026-03-09 06:00</div></div>
        <div class="cwf-wf-field"><label>門市版本</label><div class="cwf-wf-input cwf-wf-truncate" title="${escapeHtml(store)}">${formatWithPending(store.length > 28 ? `${store.slice(0, 26)}…` : store)}</div></div>
      </div>
      <div class="cwf-wf-actions">
        <span class="cwf-wf-btn">儲存草稿</span>
        <span class="cwf-wf-btn">排程發布</span>
        <span class="cwf-wf-btn cwf-wf-btn--primary">立即發布</span>
      </div>
    </div>`;
    return adminShell("period", body);
  }

  /**
   * @param {"guiji" | "w50"} key
   */
  function wireframePreview(key) {
    const vertical = key === "guiji";
    const cols = vertical ? 2 : 4;
    const boardClass = vertical ? "cwf-wf-board cwf-wf-board--portrait" : "cwf-wf-board cwf-wf-board--landscape";
    const sampleCats =
      key === "guiji" && brandGuiji
        ? categoryNames(brandGuiji).slice(0, 2).join(" · ")
        : brandW50
          ? categoryNames(brandW50).slice(0, 1).join("")
          : "";
    const body = `<div class="cwf-wf-panel">
      <h4 class="cwf-wf-h">看板預覽</h4>
      <h5 class="cwf-wf-subh">直式</h5>
      <p class="cwf-wf-hint">${sampleCats ? formatWithPending(sampleCats) : ""}</p>
      <div class="${boardClass}">
        ${Array.from({ length: cols })
          .map(
            () =>
              `<div class="cwf-wf-board-col"><span class="cwf-wf-sk-line w80"></span><span class="cwf-wf-sk-line"></span><span class="cwf-wf-sk-line w60"></span></div>`
          )
          .join("")}
      </div>
      <h5 class="cwf-wf-subh">橫式</h5>
      <div class="cwf-wf-board cwf-wf-board--landscape cwf-wf-board--thumb">
        ${Array.from({ length: 4 })
          .map(() => `<span class="cwf-wf-sk-line"></span>`)
          .join("")}
      </div>
    </div>`;
    return adminShell("preview", body);
  }

  function wireframeAccounts() {
    const body = `<div class="cwf-wf-panel">
      <h4 class="cwf-wf-h">帳號管理</h4>
      <p class="cwf-wf-hint"><span class="cwf-role cwf-role--admin">奧創管理員</span>專用。品牌行銷帳號看不到此頁。</p>
      <table class="cwf-wf-table">
        <thead><tr><th>Email</th><th>角色</th><th>狀態</th></tr></thead>
        <tbody>
          <tr><td>marketing@brand.demo</td><td>品牌行銷</td><td>啟用</td></tr>
          <tr><td>admin@ultron.demo</td><td>奧創管理員</td><td>啟用</td></tr>
        </tbody>
      </table>
      <span class="cwf-wf-btn">＋ 邀請帳號</span>
    </div>`;
    return adminShell("accounts", body);
  }

  /**
   * @param {string} screenId
   * @param {WireframesPayload} data
   */
  function renderWireframeContent(screenId, data) {
    const statuses = data.menuPeriodStatuses ?? [
      "草稿",
      "已排程",
      "已發布",
      "已結束",
    ];
    if (screenId === "login") {
      return { guiji: wireframeLogin(), w50: wireframeLogin() };
    }
    if (screenId === "brand-settings" && brandGuiji && brandW50) {
      return {
        guiji: wireframeBrandSettings(brandGuiji, "guiji"),
        w50: wireframeBrandSettings(brandW50, "w50"),
      };
    }
    if (screenId === "spec-options" && brandGuiji && brandW50) {
      return {
        guiji: wireframeSpecOptions(brandGuiji, "guiji"),
        w50: wireframeSpecOptions(brandW50, "w50"),
      };
    }
    if (screenId === "categories" && brandGuiji && brandW50) {
      return {
        guiji: wireframeCategories(brandGuiji),
        w50: wireframeCategories(brandW50),
      };
    }
    if (screenId === "item-edit" && brandGuiji && brandW50) {
      return {
        guiji: wireframeItemEdit(brandGuiji, "guiji"),
        w50: wireframeItemEdit(brandW50, "w50"),
      };
    }
    if (screenId === "menu-period" && brandGuiji && brandW50) {
      return {
        guiji: wireframeMenuPeriod(brandGuiji, statuses),
        w50: wireframeMenuPeriod(brandW50, statuses),
      };
    }
    if (screenId === "preview") {
      return { guiji: wireframePreview("guiji"), w50: wireframePreview("w50") };
    }
    if (screenId === "accounts") {
      return { guiji: wireframeAccounts(), w50: wireframeAccounts() };
    }
    return { guiji: "", w50: "" };
  }

  /**
   * @param {WireframesPayload} data
   */
  function renderWireframes(data) {
    if (!els.wireframes || !data.wireframeScreens) {
      return;
    }
    const cards = data.wireframeScreens
      .map((screen) => {
        const content = renderWireframeContent(screen.id, data);
        const adminBadge = screen.adminOnly
          ? '<p class="cwf-admin-only-note"><span class="cwf-role cwf-role--admin">奧創管理員</span> 專用畫面</p>'
          : "";
        const toggle = screen.dualBrand
          ? `<div class="cwf-brand-toggle" role="group" aria-label="範例品牌">
              <button type="button" class="cwf-brand-btn cwf-brand-btn--active" data-cwf-brand="guiji">龜記</button>
              <button type="button" class="cwf-brand-btn" data-cwf-brand="w50">50嵐</button>
            </div>`
          : "";
        const dual = screen.dualBrand
          ? `<div class="cwf-wf-dual" data-active="guiji">
              <div data-cwf-pane="guiji">${content.guiji}</div>
              <div data-cwf-pane="w50" hidden aria-hidden="true">${content.w50}</div>
            </div>`
          : `<div>${content.guiji}</div>`;
        return `<article class="cwf-wire-card${screen.adminOnly ? " cwf-wire-card--admin" : ""}" id="cwf-screen-${escapeHtml(screen.id)}">
          <header class="cwf-wire-head">
            <h3>${escapeHtml(screen.title)}</h3>
            ${toggle}
          </header>
          ${adminBadge}
          <div class="cwf-wire-frame">${dual}</div>
        </article>`;
      })
      .join("");

    els.wireframes.innerHTML = `<div class="cwf-wire-grid">${cards}</div>`;
    bindBrandToggles();
  }

  function bindBrandToggles() {
    document.querySelectorAll(".cwf-brand-toggle").forEach((group) => {
      group.querySelectorAll(".cwf-brand-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!(btn instanceof HTMLButtonElement)) {
            return;
          }
          const brand = btn.getAttribute("data-cwf-brand");
          const card = btn.closest(".cwf-wire-card");
          if (!brand || !card) {
            return;
          }
          group.querySelectorAll(".cwf-brand-btn").forEach((b) => {
            b.classList.toggle("cwf-brand-btn--active", b === btn);
          });
          const dual = card.querySelector(".cwf-wf-dual");
          if (dual) {
            dual.setAttribute("data-active", brand);
          }
          card.querySelectorAll("[data-cwf-pane]").forEach((pane) => {
            const show = pane.getAttribute("data-cwf-pane") === brand;
            if (show) {
              pane.removeAttribute("hidden");
              pane.setAttribute("aria-hidden", "false");
            } else {
              pane.setAttribute("hidden", "");
              pane.setAttribute("aria-hidden", "true");
            }
          });
        });
      });
    });
  }

  /**
   * @param {WireframesPayload} data
   */
  function renderFooter(data) {
    if (!els.footer || !data.footerNote) {
      return;
    }
    els.footer.innerHTML = `<p class="cwf-footer-text">${formatWithPending(data.footerNote)}</p>`;
  }

  /**
   * @param {BrandRecord[]} brands
   */
  function attachBrandData(brands) {
    brandGuiji = findBrand(brands, "龜記") ?? null;
    brandW50 = findBrand(brands, "50嵐") ?? null;
    if (!brandGuiji || !brandW50) {
      throw new Error("無法從 brands.json 讀取龜記或 50嵐資料");
    }
  }

  /**
   * @param {WireframesPayload} data
   * @param {BrandRecord[]} brands
   */
  function renderWireframesView(data, brands) {
    validatePayload(data);
    attachBrandData(brands);
    renderMeta(data);
    renderDecisions(data);
    renderScreenFlow(data);
    renderWireframes(data);
    renderFooter(data);
  }

  /**
   * @returns {Promise<{ wireframes: WireframesPayload; brands: BrandRecord[] }>}
   */
  async function fetchWireframesBundle() {
    const [wRes, bRes] = await Promise.all([
      fetch("data/cms-wireframes.json", { cache: "no-store" }),
      fetch("data/brands.json", { cache: "no-store" }),
    ]);
    if (!wRes.ok) {
      throw new Error(`無法載入 data/cms-wireframes.json（HTTP ${wRes.status}）`);
    }
    if (!bRes.ok) {
      throw new Error(`無法載入 data/brands.json（HTTP ${bRes.status}）`);
    }
    const wireframes = await wRes.json();
    const brandsJson = await bRes.json();
    if (!isObject(wireframes) || !isObject(brandsJson)) {
      throw new Error("線框稿或品牌資料格式錯誤");
    }
    const brands = Array.isArray(brandsJson.brands)
      ? /** @type {BrandRecord[]} */ (brandsJson.brands)
      : [];
    /** @type {WireframesPayload} */
    const payload = wireframes;
    validatePayload(payload);
    return { wireframes: payload, brands };
  }

  window.MenuCmsWireframesView = {
    fetchWireframesBundle,
    renderWireframesView,
  };
})();