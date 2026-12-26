import { chromium, devices } from "playwright";
import { mkdir } from "node:fs/promises";
import { readFile } from "node:fs/promises";

const base = "http://127.0.0.1:8080/";
const outDir = "/opt/cursor/artifacts";
const repoRoot = new URL("../", import.meta.url).pathname;

const consoleErrors = [];

async function assertJsonFiles() {
  const files = [
    "data/brands.json",
    "data/universal-template-spec.json",
    "data/visual-architecture.json",
    "data/data-structure-compare.json",
    "data/guiji-cms-comparison.json",
    "data/new-cms-proposal.json",
    "data/cms-wireframes.json",
  ];
  for (const rel of files) {
    const raw = await readFile(`${repoRoot}${rel}`, "utf8");
    JSON.parse(raw);
  }
}

/**
 * @param {import('playwright').Browser} browser
 * @param {string} name
 * @param {import('playwright').BrowserContextOptions} options
 * @param {'compare' | 'template' | 'visual' | 'datastructure' | 'guiji' | 'proposal' | 'wireframes'} mode
 */
async function runViewport(browser, name, options, mode) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(`[${name}/${mode}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(`[${name}/${mode}] pageerror: ${err.message}`);
  });
  const hashByMode = {
    compare: "",
    template: "template",
    visual: "visual",
    datastructure: "datastructure",
    guiji: "guiji-compare",
    proposal: "new-cms-proposal",
    wireframes: "cms-wireframes",
  };
  const hash = hashByMode[mode] ? `#${hashByMode[mode]}` : "";
  const res = await page.goto(`${base}${hash}`, { waitUntil: "networkidle" });
  if (!res || !res.ok()) {
    throw new Error(`${name}/${mode}: HTTP ${res?.status()}`);
  }

  if (mode === "compare") {
    await page.waitForSelector("#kpi-grid .kpi-card", { timeout: 15000 });
    await page.waitForSelector("#brands-tbody tr", { timeout: 15000 });
    const brandCount = await page.locator("#brands-tbody tr").count();
    if (brandCount !== 14) {
      throw new Error(`${name}: expected 14 rows, got ${brandCount}`);
    }
    await page.fill("#filter-search", "麻古");
    await page.selectOption("#filter-promo", "buy5");
    await page.waitForTimeout(300);
    await page.fill("#filter-search", "");
    await page.selectOption("#filter-promo", "");
    await page.waitForTimeout(200);
    await page.locator(".compare-check").first().check();
    await page.locator(".compare-check").nth(3).check();
    await page.waitForSelector(".compare-card", { timeout: 8000 });
    await page.locator("#brands-tbody tr.row-brand").first().click();
    await page.waitForSelector("#brand-drawer.is-open", { timeout: 8000 });
    await page.screenshot({
      path: `${outDir}/verify-${name}.png`,
      fullPage: true,
    });
  } else if (mode === "template") {
    await page.click("#tab-template");
    await page.waitForSelector("#view-template:not([hidden])", {
      timeout: 10000,
    });
    await page.waitForSelector("#template-modules .module-card", {
      timeout: 15000,
    });
    const moduleCount = await page.locator("#template-modules .module-card").count();
    if (moduleCount !== 8) {
      throw new Error(`${name}: expected 8 modules, got ${moduleCount}`);
    }
    await page.locator("#template-required-only").check();
    await page.waitForTimeout(200);
    await page.fill("#template-field-search", "品牌名稱");
    await page.waitForTimeout(300);
    await page.locator("#template-edge .edge-card").first().waitFor({
      timeout: 8000,
    });
    const edgeCount = await page.locator("#template-edge .edge-card").count();
    if (edgeCount !== 8) {
      throw new Error(`${name}: expected 8 edge cases, got ${edgeCount}`);
    }
    const shotName =
      name === "desktop" ? "verify-template-desktop" : "verify-template-mobile";
    await page.screenshot({
      path: `${outDir}/${shotName}.png`,
      fullPage: true,
    });
  } else if (mode === "visual") {
    await page.click("#tab-visual");
    await page.waitForSelector("#view-visual:not([hidden])", { timeout: 10000 });
    await page.waitForSelector("#visual-archetypes .archetype-card", {
      timeout: 15000,
    });
    const archCount = await page.locator("#visual-archetypes .archetype-card").count();
    if (archCount !== 5) {
      throw new Error(`${name}: expected 5 archetypes, got ${archCount}`);
    }
    await page.locator('.archetype-card[data-archetype-id="D"]').click();
    await page.waitForTimeout(300);
    const filtered = await page.locator("#visual-brands .visual-brand-card").count();
    if (filtered !== 4) {
      throw new Error(`${name}: expected 4 D archetype brands, got ${filtered}`);
    }
    await page.fill("#visual-search", "漸層");
    await page.waitForTimeout(250);
    await page.selectOption("#visual-filter-orientation", "橫式");
    await page.waitForTimeout(200);
    await page.locator("#visual-patterns .pattern-table").first().waitFor({
      timeout: 8000,
    });
    await page.click("#tab-compare");
    await page.waitForSelector("#view-compare:not([hidden])", { timeout: 8000 });
    await page.click("#tab-visual");
    await page.waitForSelector("#visual-brands .visual-brand-card", { timeout: 10000 });
    const shotName =
      name === "desktop" ? "verify-visual-desktop" : "verify-visual-mobile";
    await page.screenshot({
      path: `${outDir}/${shotName}.png`,
      fullPage: true,
    });
  } else if (mode === "proposal") {
    await page.waitForSelector("#view-proposal:not([hidden])", { timeout: 10000 });
    await page.waitForSelector("#ncp-banner .ncp-banner-text", { timeout: 15000 });
    await page.waitForSelector(".ncp-adjust-card", { timeout: 15000 });
    const adjustCount = await page.locator(".ncp-adjust-card").count();
    if (adjustCount !== 6) {
      throw new Error(`${name}: expected 6 adjustment cards, got ${adjustCount}`);
    }
    await page.waitForSelector(".ncp-road-card", { timeout: 8000 });
    const roadCount = await page.locator(".ncp-road-card").count();
    if (roadCount !== 3) {
      throw new Error(`${name}: expected 3 roadmap phases, got ${roadCount}`);
    }
    const vp =
      name === "desktop"
        ? { width: 1440, height: 900 }
        : { width: 390, height: 844 };
    await page.setViewportSize(vp);
    await page.waitForTimeout(300);
    const shotName =
      name === "desktop" ? "verify-new-cms-desktop" : "verify-new-cms-mobile";
    await page.screenshot({
      path: `${outDir}/${shotName}.png`,
      fullPage: true,
    });
  } else if (mode === "wireframes") {
    await page.waitForSelector("#view-wireframes:not([hidden])", { timeout: 10000 });
    await page.waitForSelector(".cwf-decision-list li", { timeout: 15000 });
    await page.waitForSelector(".cwf-wire-card", { timeout: 15000 });
    const cardCount = await page.locator(".cwf-wire-card").count();
    if (cardCount !== 8) {
      throw new Error(`${name}: expected 8 wireframe cards, got ${cardCount}`);
    }
    await page.locator(".cwf-brand-btn[data-cwf-brand='w50']").first().click();
    await page.waitForTimeout(200);
    const vp =
      name === "desktop"
        ? { width: 1440, height: 900 }
        : { width: 390, height: 844 };
    await page.setViewportSize(vp);
    await page.waitForTimeout(300);
    const shotName =
      name === "desktop" ? "verify-wireframes-desktop" : "verify-wireframes-mobile";
    await page.screenshot({
      path: `${outDir}/${shotName}.png`,
      fullPage: true,
    });
  } else if (mode === "guiji") {
    await page.waitForSelector("#view-guiji:not([hidden])", { timeout: 10000 });
    await page.waitForSelector("#guiji-overview .guiji-summary-card", {
      timeout: 15000,
    });
    await page.waitForSelector("#guiji-tbody tr.guiji-row", {
      state: "attached",
      timeout: 15000,
    });
    const rowCount = await page.locator("#guiji-tbody tr.guiji-row").count();
    if (rowCount !== 14) {
      throw new Error(`${name}: expected 14 comparison rows, got ${rowCount}`);
    }
    await page.locator('[data-guiji-status="❌ 尚未支援"]').click();
    await page.waitForTimeout(250);
    const missingRows = await page.locator("#guiji-tbody tr.guiji-row").count();
    if (missingRows !== 1) {
      throw new Error(`${name}: expected 1 missing row, got ${missingRows}`);
    }
    await page.locator('[data-guiji-status=""]').click();
    await page.waitForTimeout(200);
    await page.fill("#guiji-search", "發布");
    await page.waitForTimeout(250);
    await page.locator("#guiji-priorities .guiji-step-card").first().waitFor({
      timeout: 8000,
    });
    const stepCount = await page.locator("#guiji-priorities .guiji-step-card").count();
    if (stepCount !== 5) {
      throw new Error(`${name}: expected 5 priority steps, got ${stepCount}`);
    }
    await page.click("#tab-compare");
    await page.waitForSelector("#view-compare:not([hidden])", { timeout: 8000 });
    await page.goto(`${base}#guiji-compare`, { waitUntil: "networkidle" });
    if (name === "mobile") {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForSelector(".guiji-mobile-card", { timeout: 15000 });
    } else {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForSelector("#guiji-tbody tr.guiji-row", {
        state: "visible",
        timeout: 15000,
      });
    }
    const shotName =
      name === "desktop" ? "verify-guiji-desktop" : "verify-guiji-mobile";
    await page.screenshot({
      path: `${outDir}/${shotName}.png`,
      fullPage: true,
    });
  } else {
    await page.click("#tab-datastructure");
    await page.waitForSelector("#view-datastructure:not([hidden])", {
      timeout: 10000,
    });
    await page.waitForSelector("#ds-types .ds-type-card", { timeout: 15000 });
    const typeCount = await page.locator("#ds-types .ds-type-card").count();
    if (typeCount !== 4) {
      throw new Error(`${name}: expected 4 structure types, got ${typeCount}`);
    }
    await page.locator('.ds-type-card[data-type-id="B"]').click();
    await page.waitForTimeout(300);
    const matrixRows = await page.locator("#ds-matrix-tbody tr").count();
    if (matrixRows !== 4) {
      throw new Error(`${name}: expected 4 type-B matrix rows, got ${matrixRows}`);
    }
    await page.fill("#ds-search", "加料");
    await page.waitForTimeout(250);
    await page.selectOption("#ds-filter-pricing", "ml");
    await page.waitForTimeout(200);
    await page.locator("#ds-brands .ds-brand-card").first().waitFor({
      timeout: 8000,
    });
    await page.click("#tab-compare");
    await page.waitForSelector("#view-compare:not([hidden])", { timeout: 8000 });
    await page.click("#tab-datastructure");
    await page.waitForSelector("#ds-matrix-tbody tr", { timeout: 10000 });
    const shotName =
      name === "desktop"
        ? "verify-datastructure-desktop"
        : "verify-datastructure-mobile";
    await page.screenshot({
      path: `${outDir}/${shotName}.png`,
      fullPage: true,
    });
  }

  await context.close();
}

await assertJsonFiles();

const browser = await chromium.launch();
try {
  await mkdir(outDir, { recursive: true });
  await runViewport(
    browser,
    "desktop",
    { viewport: { width: 1280, height: 900 } },
    "compare"
  );
  await runViewport(browser, "mobile", devices["iPhone 13"], "compare");
  await runViewport(
    browser,
    "desktop",
    { viewport: { width: 1280, height: 900 } },
    "template"
  );
  await runViewport(browser, "mobile", devices["iPhone 13"], "template");
  await runViewport(
    browser,
    "desktop",
    { viewport: { width: 1280, height: 900 } },
    "visual"
  );
  await runViewport(browser, "mobile", devices["iPhone 13"], "visual");
  await runViewport(
    browser,
    "desktop",
    { viewport: { width: 1280, height: 900 } },
    "datastructure"
  );
  await runViewport(browser, "mobile", devices["iPhone 13"], "datastructure");
  await runViewport(
    browser,
    "desktop",
    { viewport: { width: 1440, height: 900 } },
    "guiji"
  );
  await runViewport(browser, "mobile", devices["iPhone 13"], "guiji");
  await runViewport(
    browser,
    "desktop",
    { viewport: { width: 1440, height: 900 } },
    "proposal"
  );
  await runViewport(
    browser,
    "mobile",
    { viewport: { width: 390, height: 844 } },
    "proposal"
  );
  await runViewport(
    browser,
    "desktop",
    { viewport: { width: 1440, height: 900 } },
    "wireframes"
  );
  await runViewport(
    browser,
    "mobile",
    { viewport: { width: 390, height: 844 } },
    "wireframes"
  );
  if (consoleErrors.length) {
    console.error("CONSOLE_ERRORS", consoleErrors.join("\n"));
    process.exit(1);
  }
  console.log("VERIFY_OK");
} finally {
  await browser.close();
}