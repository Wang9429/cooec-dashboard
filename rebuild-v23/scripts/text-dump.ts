/**
 * 页面文字清单：逐个状态读取页面（含下钻、弹窗、抽屉、页签）可见文字，输出去重后的文本行。
 * 用法：npx tsx scripts/text-dump.ts [--base=http://127.0.0.1:4180] [--out=文件]
 */
import fs from "node:fs";
import puppeteer, { type Page } from "puppeteer-core";

const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const arg = (k: string, d = "") => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const BASE = arg("base", "http://127.0.0.1:4180") + "/cooec-dashboard/v23";
const OUT = arg("out", "/tmp/text-dump.txt");
const QS = ["org=HQ&sub=1&asof=2026-11-13", "org=ORG-A&sub=1&asof=2026-11-13", "org=HQ&sub=0&asof=2026-06-30", "org=ORG-B1&sub=0&asof=2026-10-15", "org=HQ&sub=1&asof=2026-03-31", "org=HQ&sub=1&asof=2026-01-15"];

const CASES: [string, string[]][] = [];
for (const q of QS) {
  CASES.push([`overview/?${q}`, []]);
  CASES.push([`investment/?${q}`, []]);
  for (const t of ["", "&ftab=flow", "&ftab=flow&fspan=month", "&ftab=due", "&fmetric=roe", "&fmetric=balance", "&felim=1", "&fdim=ccy"]) CASES.push([`funds/?${q}${t}`, []]);
  CASES.push([`property-rights/?${q}`, []]);
  CASES.push([`international-business/?${q}`, []]);
  CASES.push([`international-business/?${q}&itab=cost`, []]);
}
const Q = QS[0];
CASES.push(
  [`investment/?${Q}`, ['[data-testid="inv-kpis"] button:nth-child(1)']],
  [`investment/?${Q}`, ['[data-testid="inv-kpis"] button:nth-child(2)']],
  [`investment/?${Q}`, ['[data-testid="inv-kpis"] button:nth-child(3)']],
  [`investment/?${Q}`, ['[data-testid="inv-kpis"] button:nth-child(4)']],
  [`investment/?${Q}`, ['[data-testid="inv-kpis"] button:nth-child(4)', '[data-testid="inv-subject-body"] tbody tr:nth-child(1)']],
  [`investment/?${Q}`, ['[data-testid="inv-mid-trend-open"]']],
  [`investment/?${Q}`, ["text=投前"]],
  [`investment/?${Q}`, ["text=投后"]],
  [`investment/?${Q}`, ["text=项目进度"]],
  [`investment/?org=HQ&sub=1&asof=2026-03-31`, ['[data-testid="inv-kpis"] button:nth-child(3)']],
  [`international-business/?${Q}`, ['[data-testid="intl-rev-open"]']],
  [`international-business/?${Q}`, ['[data-testid="intl-award-open"]']],
  [`funds/?${Q}&ftab=flow`, ['[data-testid="fund-flow-units"] tbody tr:nth-child(1) button']],
  [`funds/?${Q}&ftab=flow`, ['[data-testid="fund-flow-units"] tbody tr:nth-child(1) button', "wait=300", "table tbody tr:nth-child(1) button"]],
  [`funds/?${Q}&felim=1`, ["text=查看下级"]],
  [`funds/?org=HQ&sub=1&asof=2026-10-15&ftab=due`, []],
  [`overview/?${Q}`, ["text=数据说明"]],
);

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
  await page.waitForSelector(step, { timeout: 4000 });
  await page.click(step);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const seen = new Map<string, string>();
  for (const [url, steps] of CASES) {
    await page.goto(`${BASE}/${url}`, { waitUntil: "networkidle0" });
    await new Promise((r) => setTimeout(r, 500));
    try {
      for (const s of steps) {
        await act(page, s);
        await new Promise((r) => setTimeout(r, 400));
      }
    } catch (e) {
      console.log(`✗ ${url} ${steps.join(" → ")}: ${(e as Error).message}`);
    }
    const text = await page.evaluate(function () {
      const parts = [document.querySelector("header"), document.querySelector("header + div"), document.querySelector("main"), document.querySelector("footer")];
      document.querySelectorAll('[role="dialog"]').forEach(function (d) {
        parts.push(d);
      });
      const titles: string[] = [];
      document.querySelectorAll("[title]").forEach(function (e) {
        titles.push(`[title] ${e.getAttribute("title")}`);
      });
      return parts
        .map(function (n) {
          return n ? (n as HTMLElement).innerText : "";
        })
        .join("\n")
        .concat("\n", titles.join("\n"));
    });
    for (const l of text.split("\n").map((x) => x.trim()).filter(Boolean)) if (!seen.has(l)) seen.set(l, url);
  }
  await browser.close();
  fs.writeFileSync(OUT, [...seen].map(([l, u]) => `${l}\t«${u}»`).join("\n") + "\n");
  console.log(`共 ${seen.size} 行 → ${OUT}`);
}

void main();
