/**
 * 页面截图：npx tsx scripts/shots.ts --out=dir [--base=http://127.0.0.1:4180] [--sizes=1440x900] [--full]
 * 每页一张，文件名 <page>-<W>x<H>.png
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
const PAGES: [string, string][] = [
  ["overview", "org=HQ&sub=1&asof=2026-11-13"],
  ["investment", "org=HQ&sub=1&asof=2026-11-13"],
  ["funds", "org=HQ&sub=1&asof=2026-11-13"],
  ["property-rights", "org=HQ&sub=1&asof=2026-11-13"],
  ["international-business", "org=HQ&sub=1&asof=2026-11-13"],
  ["engineering-projects", "org=HQ&sub=1&asof=2026-11-13"],
];

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  for (const [w, h] of SIZES) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    for (const [p, q] of PAGES) {
      if (ONLY && !ONLY.split(",").includes(p)) continue;
      await page.goto(`${BASE}/${p}/?${q}`, { waitUntil: "networkidle0" });
      await new Promise((r) => setTimeout(r, 1200));
      const sw = await page.evaluate(function () {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      });
      await page.screenshot({ path: `${OUT}/${p}-${w}x${h}.png`, fullPage: FULL });
      console.log(`${p} ${w}x${h}${sw > 0 ? ` 横向溢出 ${sw}px` : ""}`);
    }
    await page.close();
  }
  await browser.close();
}

void main();
