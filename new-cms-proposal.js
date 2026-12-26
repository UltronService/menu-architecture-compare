(function () {
  "use strict";

  /** @typedef {{
   *   title?: string;
   *   generatedAt?: string;
   *   mode?: string;
   *   corePrinciple?: string;
   *   footerNote?: string;
   *   adjustments?: AdjustmentItem[];
   *   roadmap?: RoadmapPhase[];
   * }} ProposalPayload */

  /** @typedef {{
   *   rank: number;
   *   title: string;
   *   current: string;
   *   after: string;
   *   brandsLabel: string;
   *   highlight?: string;
   * }} AdjustmentItem */

  /** @typedef {{
   *   phase: number;
   *   title: string;
   *   items: string[];
   *   outcome: string | null;
   * }} RoadmapPhase */

  /** @type {ProposalPayload | null} */
  let payload = null;

  const els = {
    meta: document.getElementById("ncp-meta"),
    banner: document.getElementById("ncp-banner"),
    layerFlow: document.getElementById("ncp-layer-flow"),
    rulesFlow: document.getElementById("ncp-rules-flow"),
    adjustments: document.getElementById("ncp-adjustments"),
    roadmap: document.getElementById("ncp-roadmap"),
    footer: document.getElementById("ncp-footer-note"),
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
   * @param {ProposalPayload} data
   */
  function validatePayload(data) {
    if (!data.corePrinciple) {
      throw new Error("new-cms-proposal.json 缺少 corePrinciple");
    }
    if (!Array.isArray(data.adjustments) || data.adjustments.length !== 6) {
      throw new Error("new-cms-proposal.json 應含 6 項調整");
    }
    if (!Array.isArray(data.roadmap) || data.roadmap.length !== 3) {
      throw new Error("new-cms-proposal.json 應含 3 階段路線圖");
    }
  }

  /**
   * @param {ProposalPayload} data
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
   * @param {ProposalPayload} data
   */
  function renderBanner(data) {
    if (!els.banner || !data.corePrinciple) {
      return;
    }
    els.banner.innerHTML = `<p class="ncp-banner-text">${escapeHtml(data.corePrinciple)}</p>`;
  }

  function renderLayerFlowchart() {
    if (!els.layerFlow) {
      return;
    }
    els.layerFlow.innerHTML = `
      <div class="ncp-flow-scroll" tabindex="0" role="img" aria-label="新資料層級：品牌、菜單期、門市版本、分類、品項、規格與價格，以及品牌自訂選項庫">
        <svg class="ncp-layer-svg" viewBox="0 0 920 280" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <defs>
            <marker id="ncp-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#8a8578"/>
            </marker>
            <marker id="ncp-arrow-dash" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#c45c26"/>
            </marker>
          </defs>
          <rect class="ncp-svg-box" x="20" y="100" width="110" height="64" rx="8"/>
          <text class="ncp-svg-title" x="75" y="128" text-anchor="middle">品牌</text>
          <text class="ncp-svg-sub" x="75" y="148" text-anchor="middle">每個品牌一個獨立後台</text>

          <line class="ncp-svg-line" x1="130" y1="132" x2="168" y2="132" marker-end="url(#ncp-arrow)"/>

          <rect class="ncp-svg-box" x="168" y="88" width="130" height="88" rx="8"/>
          <text class="ncp-svg-title" x="233" y="118" text-anchor="middle">菜單期</text>
          <text class="ncp-svg-sub" x="233" y="138" text-anchor="middle">草稿、已排程</text>
          <text class="ncp-svg-sub" x="233" y="154" text-anchor="middle">已發布、已結束</text>
          <text class="ncp-svg-tag" x="233" y="168" text-anchor="middle">沿用龜記</text>

          <line class="ncp-svg-line" x1="298" y1="132" x2="336" y2="132" marker-end="url(#ncp-arrow)"/>

          <rect class="ncp-svg-box ncp-svg-box--branch" x="336" y="44" width="120" height="56" rx="8"/>
          <text class="ncp-svg-title" x="396" y="72" text-anchor="middle">門市版本</text>
          <text class="ncp-svg-sub" x="396" y="88" text-anchor="middle">門市／地區價格</text>

          <rect class="ncp-svg-box ncp-svg-box--branch" x="336" y="164" width="120" height="56" rx="8"/>
          <text class="ncp-svg-title" x="396" y="192" text-anchor="middle">分類</text>

          <line class="ncp-svg-line" x1="318" y1="132" x2="330" y2="72" />
          <line class="ncp-svg-line" x1="330" y1="72" x2="336" y2="72" marker-end="url(#ncp-arrow)"/>
          <line class="ncp-svg-line" x1="318" y1="132" x2="330" y2="192" />
          <line class="ncp-svg-line" x1="330" y1="192" x2="336" y2="192" marker-end="url(#ncp-arrow)"/>

          <line class="ncp-svg-line" x1="456" y1="192" x2="494" y2="192" marker-end="url(#ncp-arrow)"/>

          <rect class="ncp-svg-box" x="494" y="164" width="100" height="56" rx="8"/>
          <text class="ncp-svg-title" x="544" y="198" text-anchor="middle">品項</text>

          <line class="ncp-svg-line" x1="594" y1="192" x2="632" y2="192" marker-end="url(#ncp-arrow)"/>

          <rect class="ncp-svg-box ncp-svg-box--accent" x="632" y="152" width="150" height="96" rx="8"/>
          <text class="ncp-svg-title" x="707" y="182" text-anchor="middle">規格與價格</text>
          <text class="ncp-svg-sub" x="707" y="202" text-anchor="middle">M、L、瓶裝、入數…</text>
          <text class="ncp-svg-sub" x="707" y="218" text-anchor="middle">由品牌自訂</text>

          <line class="ncp-svg-line-dash" x1="75" y1="164" x2="75" y2="228" />
          <line class="ncp-svg-line-dash" x1="75" y1="228" x2="707" y2="228" />
          <line class="ncp-svg-line-dash" x1="707" y1="228" x2="707" y2="248" marker-end="url(#ncp-arrow-dash)"/>

          <rect class="ncp-svg-box ncp-svg-box--dashed" x="520" y="232" width="374" height="44" rx="8"/>
          <text class="ncp-svg-title" x="707" y="260" text-anchor="middle">品牌自訂選項庫：甜度、冰量、加料、標籤、版型</text>
        </svg>
        <ol class="ncp-flow-steps ncp-flow-steps--mobile" aria-label="新資料層級（手機版）">
          <li><strong>品牌</strong>（每個品牌一個獨立後台）</li>
          <li><strong>菜單期</strong>（草稿、已排程、已發布、已結束，沿用龜記）</li>
          <li><strong>門市版本</strong>（不同門市或地區的價格與販售）· <strong>分類</strong></li>
          <li><strong>品項</strong></li>
          <li><strong>規格與價格</strong>（M、L、瓶裝、入數…由品牌自訂）</li>
          <li class="ncp-flow-steps--dash"><strong>品牌自訂選項庫</strong>：甜度、冰量、加料、標籤、版型</li>
        </ol>
      </div>`;
  }

  function renderRulesFlowchart() {
    if (!els.rulesFlow) {
      return;
    }
    els.rulesFlow.innerHTML = `
      <p class="ncp-rules-lead">三層規則優先順序：<strong>品項設定</strong> &gt; <strong>分類設定</strong> &gt; <strong>品牌設定</strong>（甜度、冰量、冷熱、加料限制）</p>
      <div class="ncp-rules-layout">
        <div class="priority-stack ncp-priority-stack">
          <div class="priority-card priority-card--top">
            <span class="priority-rank">① 先查</span>
            <h3>品項設定</h3>
            <p>有設定就採用品項的甜度、冰量、冷熱、加料限制。</p>
          </div>
          <div class="priority-arrow" aria-hidden="true">↓ 未設定則往下</div>
          <div class="priority-card priority-card--mid">
            <span class="priority-rank">② 次之</span>
            <h3>分類設定</h3>
            <p>品項沒寫時，套用分類的規則。</p>
          </div>
          <div class="priority-arrow" aria-hidden="true">↓ 仍未設定則</div>
          <div class="priority-card priority-card--base">
            <span class="priority-rank">③ 預設</span>
            <h3>品牌設定</h3>
            <p>最後才用品牌預設的甜度、冰量、冷熱、加料限制。</p>
          </div>
        </div>
        <div class="ncp-decision-flow" aria-label="系統套用規則流程">
          <div class="ncp-decision-box ncp-decision-box--start">系統檢查規則</div>
          <div class="ncp-decision-arrow" aria-hidden="true">↓</div>
          <div class="ncp-decision-box">品項有設定？</div>
          <div class="ncp-decision-split">
            <div class="ncp-decision-branch">
              <span class="ncp-decision-yes">是 → 用品項</span>
            </div>
            <span class="ncp-decision-no">否 ↓</span>
          </div>
          <div class="ncp-decision-box">分類有設定？</div>
          <div class="ncp-decision-split">
            <span class="ncp-decision-yes">是 → 用分類</span>
            <span class="ncp-decision-no">否 ↓</span>
          </div>
          <div class="ncp-decision-box ncp-decision-box--end">套用品牌設定</div>
        </div>
      </div>`;
  }

  /**
   * @param {ProposalPayload} data
   */
  function renderAdjustments(data) {
    if (!els.adjustments || !data.adjustments?.length) {
      return;
    }
    const cards = data.adjustments
      .map((item) => {
        const badge = item.highlight
          ? `<span class="ncp-adjust-badge">${escapeHtml(item.highlight)}</span>`
          : "";
        return `<article class="ncp-adjust-card${item.highlight ? " ncp-adjust-card--highlight" : ""}">
          <header class="ncp-adjust-head">
            <span class="ncp-adjust-rank">${item.rank}</span>
            <h3 class="ncp-adjust-title">${escapeHtml(item.title)}</h3>
            ${badge}
          </header>
          <div class="ncp-adjust-compare">
            <div class="ncp-adjust-col">
              <span class="ncp-adjust-label">現況</span>
              <p>${escapeHtml(item.current)}</p>
            </div>
            <div class="ncp-adjust-col ncp-adjust-col--after">
              <span class="ncp-adjust-label">調整後</span>
              <p>${escapeHtml(item.after)}</p>
            </div>
          </div>
          <p class="ncp-adjust-brands">${escapeHtml(item.brandsLabel)}</p>
        </article>`;
      })
      .join("");
    els.adjustments.innerHTML = `<div class="ncp-adjust-grid">${cards}</div>`;
  }

  /**
   * @param {ProposalPayload} data
   */
  function renderRoadmap(data) {
    if (!els.roadmap || !data.roadmap?.length) {
      return;
    }
    const roadmap = data.roadmap;
    const phases = roadmap
      .map((phase, index) => {
        const items = phase.items.map((t) => `<li>${escapeHtml(t)}</li>`).join("");
        const outcome = phase.outcome
          ? `<p class="ncp-road-outcome">${escapeHtml(phase.outcome)}</p>`
          : "";
        const arrow =
          index < roadmap.length - 1
            ? `<div class="ncp-road-arrow" aria-hidden="true">→</div>`
            : "";
        return `<div class="ncp-road-phase">
          <article class="ncp-road-card">
            <span class="ncp-road-label">${escapeHtml(phase.title)}</span>
            <ul class="ncp-road-list">${items}</ul>
            ${outcome}
          </article>
          ${arrow}
        </div>`;
      })
      .join("");
    els.roadmap.innerHTML = `<div class="ncp-road-timeline" role="list">${phases}</div>`;
  }

  /**
   * @param {ProposalPayload} data
   */
  function renderFooter(data) {
    if (!els.footer || !data.footerNote) {
      return;
    }
    els.footer.innerHTML = `<p class="ncp-footer-text">${escapeHtml(data.footerNote)}</p>`;
  }

  /**
   * @param {ProposalPayload} data
   */
  function renderProposalView(data) {
    payload = data;
    validatePayload(data);
    renderMeta(data);
    renderBanner(data);
    renderLayerFlowchart();
    renderRulesFlowchart();
    renderAdjustments(data);
    renderRoadmap(data);
    renderFooter(data);
  }

  /**
   * @returns {Promise<ProposalPayload>}
   */
  async function fetchNewCmsProposal() {
    const res = await fetch("data/new-cms-proposal.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`無法載入 data/new-cms-proposal.json（HTTP ${res.status}）`);
    }
    const json = await res.json();
    if (!isObject(json)) {
      throw new Error("new-cms-proposal.json 根物件無效");
    }
    /** @type {ProposalPayload} */
    const data = json;
    validatePayload(data);
    return data;
  }

  window.MenuNewCmsProposalView = {
    fetchNewCmsProposal,
    renderProposalView,
  };
})();