/**
 * 下钻、弹窗截图：npx tsx scripts/drill-shots.ts --out=dir [--base=http://127.0.0.1:4180] [--size=1440x900]
 */
import puppeteer, { type Page } from "puppeteer-core";
import { mkdirSync } from "node:fs";

const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const arg = (k: string, d = "") => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const BASE = arg("base", "http://127.0.0.1:4180") + "/cooec-dashboard/v23";
const OUT = arg("out", "/tmp/drill");
const [W, H] = arg("size", "1440x900").split("x").map(Number);
const Q = "org=HQ&sub=1&asof=2026-11-13";

const CASES: [string, string, string[]][] = [
  ["overview-notes", `overview/?${Q}`, ["text=数据说明"]],
  ["investment-kpi-drill", `investment/?${Q}`, ['[data-testid="inv-kpis"] button:nth-child(1)', '[data-testid="inv-metric-tree"] [aria-label="展开"]']],
  ["investment-rate-project", `investment/?${Q}`, ['[data-testid="inv-kpis"] button:nth-child(4)', '[data-testid="inv-subject-body"] tbody tr:nth-child(1)']],
  ["investment-trend-dialog", `investment/?${Q}`, ['[data-testid="inv-mid-trend-open"]', "wait=600"]],
  ["funds-metric-sheet", `funds/?${Q}&fmetric=roe`, ["wait=600"]],
  ["funds-ocf-sheet", `funds/?${Q}&felim=1`, ["wait=600"]],
  ["funds-flow-tab", `funds/?${Q}&ftab=flow`, []],
  ["funds-due-tab", `funds/?${Q}&ftab=due`, []],
  ["property-org-select", `property-rights/?${Q}`, ['[data-testid="prop-org"]']],
  ["property-page2", `property-rights/?${Q}`, ["text=下一页"]],
  ["intl-rev-drill", `international-business/?${Q}`, ['[data-testid="intl-rev-open"]']],
  ["intl-cost-view", `international-business/?${Q}`, ['[data-testid="intl-view-cost"]']],
  ["eng-project-drill", `engineering-projects/?${Q}`, ['[data-testid="eng-project-list"] tbody tr:nth-child(1)', "text=组织团队"]],
  ["eng-budget-adjust", `engineering-projects/?${Q}&etab=budget`, ['[data-testid^="adjust-"]']],
  ["eng-contract-batch", `engineering-projects/?${Q}&etab=contract`, ['[data-testid^="batch-"]']],
];

async function act(page: Page, step: string) {
  if (step.startsWith("wait=")) return new Promise((r) => setTimeout(r, Number(step.slice(5))));
  if (step.startsWith("text=")) {
    const t = step.slice(5);
    const ok = await page.evaluate(function (txt) {
      const els = Array.from(document.querySelectorAll("button, a, [role=tab], summary")) as HTMLElement[];
      const el = els.find(function (e) {
        return e.textContent?.trim() === txt;
      });
      if (el) el.click();
      return !!el;
    }, t);
    if (!ok) throw new Error(`未找到 ${t}`);
    return;
  }
  await page.waitForSelector(step, { timeout: 5000 });
  await page.click(step);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  for (const [name, url, steps] of CASES) {
    await page.goto(`${BASE}/${url}`, { waitUntil: "networkidle0" });
    await new Promise((r) => setTimeout(r, 800));
    try {
      for (const s of steps) {
        await act(page, s);
        await new Promise((r) => setTimeout(r, 500));
      }
      await new Promise((r) => setTimeout(r, 600));
      await page.screenshot({ path: `${OUT}/${name}-${W}x${H}.png` });
      console.log(`✓ ${name}`);
    } catch (e) {
      console.log(`✗ ${name}: ${(e as Error).message}`);
    }
  }
  await browser.close();
}

void main();
