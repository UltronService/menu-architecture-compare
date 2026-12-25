import { chromium, devices } from "playwright";
import { mkdir } from "node:fs/promises";

const base = "http://127.0.0.1:8080/";
const outDir = "/opt/cursor/artifacts";

const consoleErrors = [];

async function runViewport(browser, name, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(`[${name}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(`[${name}] pageerror: ${err.message}`);
  });
  const res = await page.goto(base, { waitUntil: "networkidle" });
  if (!res || !res.ok()) {
    throw new Error(`${name}: HTTP ${res?.status()}`);
  }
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
  await page.screenshot({ path: `${outDir}/verify-${name}.png`, fullPage: true });
  await context.close();
}

const browser = await chromium.launch();
try {
  await mkdir(outDir, { recursive: true });
  await runViewport(browser, "desktop", { viewport: { width: 1280, height: 900 } });
  await runViewport(browser, "mobile", devices["iPhone 13"]);
  if (consoleErrors.length) {
    console.error("CONSOLE_ERRORS", consoleErrors.join("\n"));
    process.exit(1);
  }
  console.log("VERIFY_OK");
} finally {
  await browser.close();
}