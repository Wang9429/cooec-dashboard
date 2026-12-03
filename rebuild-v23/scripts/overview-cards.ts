/**
 * 综合总览中未改动的三张卡片（投资管理、国际化业务、工程项目管理）与原版对照：
 * 文字、像素、“查看”链接与点击后的落地页。
 * 前提：原站 4173、预览 4180 均在运行。用法：npm run overview:cards -- [--shots=目录]
 */
import fs from "node:fs";
import path from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";
import sharp from "sharp";

const ORIGINAL = process.env.ORIGINAL_URL ?? "http://127.0.0.1:4173/cooec-dashboard/v23";
const REBUILT = process.env.PREVIEW_URL ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const shotsArg = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);

const SCENES = [
  ["总部 含下级 2026-11-13", "org=HQ&sub=1&asof=2026-11-13"],
  ["所属单位A 含下级 2026-11-13", "org=ORG-A&sub=1&asof=2026-11-13"],
  ["历史日期 总部 含下级 2026-03-31", "org=HQ&sub=1&asof=2026-03-31"],
] as const;
const CARDS = [
  ["投资管理", "ov-invest"],
  ["国际化业务", "ov-intl"],
  ["工程项目管理", "ov-eng"],
] as const;
const SIZES = [
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const;

async function grab(browser: Browser, base: string, q: string, w: number, h: number) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  await page.goto(`${base}/overview/?${q}`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 500));
  const cards: Record<string, { text: string; href: string; box: string; png: Buffer }> = {};
  for (const [, id] of CARDS) {
    const el = (await page.$(`[data-testid="${id}"]`))!;
    const info = await el.evaluate((n) => {
      const a = n.querySelector("a");
      const r = n.getBoundingClientRect();
      return {
        text: (n as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
        href: a?.getAttribute("href") ?? "",
        box: `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}x${Math.round(r.height)}`,
      };
    });
    cards[id] = { ...info, png: Buffer.from(await el.screenshot()) };
  }
  const landing: Record<string, string> = {};
  for (const [, id] of CARDS) {
    await page.goto(`${base}/overview/?${q}`, { waitUntil: "networkidle0" });
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click(`[data-testid="${id}"] a`)]);
    const u = new URL(page.url());
    landing[id] = `${u.pathname.replace(/^.*\/v23/, "")}${u.search}`;
  }
  await page.close();
  return { cards, landing };
}

async function pixelDiff(a: Buffer, b: Buffer) {
  const [ra, rb] = await Promise.all([a, b].map((x) => sharp(x).raw().toBuffer({ resolveWithObject: true })));
  if (ra.info.width !== rb.info.width || ra.info.height !== rb.info.height) return { same: false, diff: -1 };
  let diff = 0;
  for (let i = 0; i < ra.data.length; i += ra.info.channels) {
    if (ra.data[i] !== rb.data[i] || ra.data[i + 1] !== rb.data[i + 1] || ra.data[i + 2] !== rb.data[i + 2]) diff += 1;
  }
  return { same: diff === 0, diff };
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
  const rows: string[] = [];
  let failed = 0;
  for (const [w, h] of SIZES)
    for (const [scene, q] of SCENES) {
      const [o, n] = [await grab(browser, ORIGINAL, q, w, h), await grab(browser, REBUILT, q, w, h)];
      for (const [name, id] of CARDS) {
        const a = o.cards[id];
        const b = n.cards[id];
        const px = await pixelDiff(a.png, b.png);
        const ok = a.text === b.text && a.href === b.href && a.box === b.box && px.same && o.landing[id] === n.landing[id];
        if (!ok) failed += 1;
        rows.push(
          `${ok ? "✓" : "✗"} ${w}×${h} · ${scene} · ${name}：文字${a.text === b.text ? "一致" : "不一致"}；位置尺寸 ${b.box}${a.box === b.box ? "" : `（原 ${a.box}）`}；像素${px.same ? "一致" : `差 ${px.diff}`}；查看 → ${n.landing[id]}${o.landing[id] === n.landing[id] ? "（与原版相同）" : `（原版 ${o.landing[id]}）`}`,
        );
        if (!ok && a.text !== b.text) rows.push(`    原：${a.text}\n    新：${b.text}`);
        if (shotsArg && w === 1440) {
          fs.mkdirSync(shotsArg, { recursive: true });
          const tag = q.replace(/[&=]/g, "_");
          fs.writeFileSync(path.join(shotsArg, `${id}-${tag}-original.png`), a.png);
          fs.writeFileSync(path.join(shotsArg, `${id}-${tag}-rebuilt.png`), b.png);
        }
      }
      if (w === 1440 && scene.startsWith("总部 含下级"))
        rows.push(`    数字样例：${CARDS.map(([, id]) => n.cards[id].text.slice(0, 80)).join(" ｜ ")}`);
    }
  await browser.close();
  console.log(rows.join("\n"));
  console.log(`\n三张卡片 × 3 场景 × 3 分辨率 = ${SIZES.length * SCENES.length * CARDS.length} 项：一致 ${SIZES.length * SCENES.length * CARDS.length - failed}，不一致 ${failed}`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
