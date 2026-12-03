/**
 * 已定稿页面回归对照：资金管理、综合总览在当前构建与定稿版本（默认 cf6a94b）的预览中逐像素、逐文字比较。
 * 前提：当前预览 4180、定稿版本预览 BASELINE_URL（默认 4181）均在运行。
 * 用法：npx tsx scripts/frozen-parity.ts [--out=文件]
 */
import fs from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";
import sharp from "sharp";

const BASELINE = process.env.BASELINE_URL ?? "http://127.0.0.1:4181/cooec-dashboard/v23";
const CURRENT = process.env.PREVIEW_URL ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6);

const BASE_Q = ["org=HQ&sub=1&asof=2026-11-13", "org=ORG-A&sub=1&asof=2026-11-13", "org=HQ&sub=0&asof=2026-06-30", "org=ORG-B1&sub=0&asof=2026-10-15"];
const FUNDS = ["", "fdim=ccy", "fdim=region", "fdim=institution&fkey=财务公司", "ftab=flow", "ftab=flow&fflow=org:ORG-A", "ftab=due", "ftab=due&fpay=民营", "felim=1", "felim=1&ffocus=ORG-A", "fmetric=roe"];
const SIZES = [
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const;

async function grab(browser: Browser, url: string, w: number, h: number) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  await page.goto(url, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 500));
  const text = await page.evaluate(() =>
    [document.querySelector("header + div"), document.querySelector("main"), document.querySelector("footer"), ...document.querySelectorAll('[role="dialog"]')]
      .map((n) => (n as HTMLElement | null)?.innerText ?? "")
      .join("\n----\n"),
  );
  const png = Buffer.from(await page.screenshot({ fullPage: true }));
  await page.close();
  return { text, png };
}

async function pixelDiff(a: Buffer, b: Buffer) {
  const [ra, rb] = await Promise.all([a, b].map((x) => sharp(x).raw().toBuffer({ resolveWithObject: true })));
  if (ra.info.width !== rb.info.width || ra.info.height !== rb.info.height) return -1;
  let diff = 0;
  for (let i = 0; i < ra.data.length; i += ra.info.channels)
    if (ra.data[i] !== rb.data[i] || ra.data[i + 1] !== rb.data[i + 1] || ra.data[i + 2] !== rb.data[i + 2]) diff += 1;
  return diff;
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const paths: string[] = [];
  for (const q of BASE_Q) {
    paths.push(`/overview/?${q}`);
    for (const s of FUNDS) paths.push(`/funds/?${q}${s ? `&${s}` : ""}`);
  }
  const lines: string[] = [];
  let failed = 0;
  let total = 0;
  for (const [w, h] of SIZES)
    for (const p of w === 1440 ? paths : paths.filter((x) => x.includes("org=HQ&sub=1") && (x.startsWith("/overview") || !x.includes("&f")))) {
      const [a, b] = [await grab(browser, BASELINE + p, w, h), await grab(browser, CURRENT + p, w, h)];
      const px = await pixelDiff(a.png, b.png);
      const ok = a.text === b.text && px === 0;
      total += 1;
      if (!ok) failed += 1;
      lines.push(`${ok ? "✓" : "✗"} ${w}×${h} ${p}：文字${a.text === b.text ? "一致" : "不一致"}，整页像素${px === 0 ? "一致" : px < 0 ? "尺寸不同" : `差 ${px}`}`);
    }
  await browser.close();
  const summary = `资金管理、综合总览与定稿版本对照 ${total} 项：一致 ${total - failed}，不一致 ${failed}`;
  const body = `${lines.join("\n")}\n\n${summary}\n`;
  if (out) fs.writeFileSync(out, body);
  console.log(body);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
