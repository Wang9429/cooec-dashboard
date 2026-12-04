/**
 * 页面截图：npx tsx scripts/shots.ts --out=dir [--base=http://127.0.0.1:4180] [--sizes=1440x900] [--full] [--acceptance]
 * 每页一张，文件名 <page>-<W>x<H>.png；--acceptance 另加总览不同单位、资金三个页签等验收状态
 */
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const arg = (k: string, d = "") => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const BASE = arg("base", "http://127.0.0.1:4180") + "/cooec-dashboard/v23";
const OUT = arg("out", "/tmp/shots");
const SIZES = arg("sizes", "1440x900").split(",").map((s) => s.split("x").map(Number) as [number, number]);
const FULL = process.argv.includes("--full");
const ONLY = arg("pages");
const PAGES: [string, string, string?][] = [
  ["overview", "org=HQ&sub=1&asof=2026-11-13"],
  ["investment", "org=HQ&sub=1&asof=2026-11-13"],
  ["funds", "org=HQ&sub=1&asof=2026-11-13"],
  ["property-rights", "org=HQ&sub=1&asof=2026-11-13"],
  ["international-business", "org=HQ&sub=1&asof=2026-11-13"],
];
if (process.argv.includes("--acceptance"))
  PAGES.push(
    ["overview", "org=ORG-A&sub=1&asof=2026-11-13", "overview-orgA"],
    ["overview", "org=ORG-D&sub=1&asof=2026-11-13", "overview-orgD"],
    ["funds", "org=HQ&sub=1&asof=2026-11-13&ftab=flow&fspan=month", "funds-flow"],
    ["funds", "org=HQ&sub=1&asof=2026-11-13&ftab=due", "funds-due"],
    ["overview", "org=HQ&sub=0&asof=2026-11-13", "overview-hq-self"],
    ["overview", "org=ORG-A1&sub=1&asof=2026-11-13", "overview-orgA1"],
    ["overview", "org=ORG-E&sub=1&asof=2026-11-13", "overview-orgE"],
    ["funds", "org=HQ&sub=0&asof=2026-11-13", "funds-hq-self"],
    ["funds", "org=ORG-A&sub=1&asof=2026-11-13", "funds-orgA"],
    ["funds", "org=ORG-D&sub=1&asof=2026-11-13", "funds-orgD"],
    ["funds", "org=ORG-A1&sub=1&asof=2026-11-13", "funds-orgA1"],
    ["property-rights", "org=ORG-A&sub=1&asof=2026-11-13", "property-orgA"],
    ["property-rights", "org=ORG-D&sub=1&asof=2026-11-13", "property-orgD"],
    ["international-business", "org=HQ&sub=0&asof=2026-11-13", "intl-nodata"],
    ["international-business", "org=ORG-D&sub=1&asof=2026-11-13", "intl-orgD"],
  );

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  for (const [w, h] of SIZES) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    for (const [p, q, name = p] of PAGES) {
      if (ONLY && !ONLY.split(",").includes(name)) continue;
      await page.goto(`${BASE}/${p}/?${q}`, { waitUntil: "networkidle0" });
      await new Promise((r) => setTimeout(r, 1200));
      const sw = await page.evaluate(function () {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      });
      await page.screenshot({ path: `${OUT}/${name}-${w}x${h}.png`, fullPage: FULL });
      console.log(`${name} ${w}x${h}${sw > 0 ? ` 横向溢出 ${sw}px` : ""}`);
    }
    await page.close();
  }
  await browser.close();
}

void main();
