/**
 * 产权管理页与原 V2.3 发布包对照：同一 URL 分别在原站与本工程预览中打开，逐页读取。
 * 前提：原站 4173、预览 4180 均在运行。
 * 用法：npx tsx scripts/property-parity.ts [--mode=replica|modified] [--out=文件]
 *   replica（默认）：复刻阶段，筛选栏、分类、事项表（含全部列与详情弹窗）、每页条数、整屏像素均须一致。
 *   modified：调整阶段，事项表只核对 企业名称｜登记类型｜事项内容｜流程状态 四列与条数、顺序；
 *             筛选栏须一致；上半屏左侧已改为出资人构成，只核对右侧企业类型统计表除占比列以外各列
 *             （序号、关系、户数、央企实际出资金额，含合计行）与数据截至日期。
 */
import fs from "node:fs";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import sharp from "sharp";

const ORIGINAL = process.env.ORIGINAL_URL ?? "http://127.0.0.1:4173/cooec-dashboard/v23";
const REBUILT = process.env.PREVIEW_URL ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
const MODE = args.mode === "modified" ? "modified" : "replica";

const ORGS = ["HQ", "ORG-A", "ORG-A1", "ORG-B", "ORG-C", "ORG-D", "ORG-E", "ORG-F", "ORG-G", "ORG-OV", "ORG-B1"];
const DATES = ["2026-11-13", "2026-11-20", "2026-10-31", "2026-08-15", "2026-07-15", "2026-06-30", "2026-06-05", "2026-06-04", "2026-03-31", "2025-12-31"];
const SIZES = [
  [1440, 900, ORGS, DATES],
  [1280, 800, ["HQ", "ORG-A", "ORG-A1", "ORG-G"], ["2026-11-13", "2026-06-30", "2026-03-31"]],
  [1920, 1080, ["HQ", "ORG-A", "ORG-A1", "ORG-G"], ["2026-11-13", "2026-06-30", "2026-03-31"]],
] as const;

interface Snap {
  filter: string;
  upper: string;
  classTable: string;
  upperPng: Buffer;
  screenPng: Buffer;
  heads: string[];
  pageSize: number;
  pager: string;
  rows: string[][];
  empty: string;
  dialogs: string[];
  footer: string;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

async function open(page: Page, url: string) {
  await page.goto(url, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 450));
}

async function cells(page: Page) {
  return page.$$eval('[data-testid="prop-matters"] tbody tr', (trs) =>
    trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => (td as HTMLElement).innerText.replace(/\s+/g, " ").trim())),
  );
}

async function clickText(page: Page, text: string) {
  const btns = await page.$$("main button");
  for (const b of btns) {
    const t = await b.evaluate((n) => ({ text: (n.textContent ?? "").trim(), disabled: (n as HTMLButtonElement).disabled }));
    if (t.text === text && !t.disabled) {
      await b.click();
      await new Promise((r) => setTimeout(r, 250));
      return true;
    }
  }
  return false;
}

async function snap(browser: Browser, base: string, org: string, asof: string, w: number, h: number, dialogs: boolean): Promise<Snap> {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  await open(page, `${base}/property-rights/?org=${org}&sub=1&asof=${asof}`);
  const filter = norm(await page.$eval("header + div", (n) => (n as HTMLElement).innerText));
  const upperEl = (await page.$('[data-testid="prop-upper"]'))!;
  const upper = norm(await upperEl.evaluate((n) => (n as HTMLElement).innerText));
  const upperPng = Buffer.from(await upperEl.screenshot());
  const classCells = await page.$eval('[data-testid="prop-class"]', (t) => {
    const heads = [...t.querySelectorAll("thead th")].map((th) => (th as HTMLElement).innerText.replace(/\s+/g, ""));
    return [heads, ...[...t.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => [(td as HTMLElement).innerText.trim(), td.colSpan] as [string, number]))];
  });
  const [heads0, ...body] = classCells as [string[], ...[string, number][][]];
  const drop = heads0.findIndex((h) => /占比$/.test(h));
  const keep = (cells: [string, number][]) => {
    let col = 0;
    return cells.filter(([, span]) => {
      const at = col;
      col += span;
      return at !== drop;
    }).map(([v]) => v);
  };
  const classTable = norm(
    `${heads0.filter((_, i) => i !== drop).join(" ")} ${body.map((r) => keep(r).join(" ")).join(" ")} | ${await page.$eval('[data-testid="prop-class-asof"]', (n) => (n as HTMLElement).innerText).catch(() => "")}`,
  );
  const screenPng = Buffer.from(await page.screenshot());
  const heads = await page.$$eval('[data-testid="prop-matters"] thead th', (t) => t.map((x) => (x as HTMLElement).innerText.trim()));
  const first = await cells(page);
  const pager = norm(await page.evaluate(() => [...document.querySelectorAll("main span")].map((s) => s.textContent ?? "").find((t) => /共 \d+ 条/.test(t)) ?? ""));
  const empty = norm(await page.$eval('[data-testid="prop-matters-empty"]', (n) => (n as HTMLElement).innerText).catch(() => ""));
  const footer = norm(await page.evaluate(() => (document.querySelector("footer") as HTMLElement | null)?.innerText ?? "（无页脚）"));
  const texts: string[] = [];
  if (dialogs)
    for (let i = 0; i < first.length; i++) {
      const btn = (await page.$$('[data-testid="prop-matters"] tbody tr td:last-child button'))[i];
      if (!btn) break;
      await btn.click();
      await page.waitForSelector('[role="dialog"]');
      await new Promise((r) => setTimeout(r, 200));
      texts.push(norm(await page.$eval('[role="dialog"]', (n) => (n as HTMLElement).innerText)));
      await page.keyboard.press("Escape");
      await new Promise((r) => setTimeout(r, 300));
    }
  const rows = [...first];
  for (let i = 0; i < 20 && (await clickText(page, "下一页")); i++) rows.push(...(await cells(page)));
  await page.close();
  return { filter, upper, classTable, upperPng, screenPng, heads, pageSize: first.length, pager, rows, empty, dialogs: texts, footer };
}

async function pixelDiff(a: Buffer, b: Buffer) {
  const [ra, rb] = await Promise.all([a, b].map((x) => sharp(x).raw().toBuffer({ resolveWithObject: true })));
  if (ra.info.width !== rb.info.width || ra.info.height !== rb.info.height) return -1;
  let diff = 0;
  for (let i = 0; i < ra.data.length; i += ra.info.channels)
    if (ra.data[i] !== rb.data[i] || ra.data[i + 1] !== rb.data[i + 1] || ra.data[i + 2] !== rb.data[i + 2]) diff += 1;
  return diff;
}

async function orgList(browser: Browser, base: string) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await open(page, `${base}/property-rights/?org=HQ&sub=1&asof=2026-11-13`);
  await page.click('[data-testid="prop-org"]');
  await new Promise((r) => setTimeout(r, 200));
  const all = await page.$$eval('[role="listbox"] [role="option"]', (o) => o.map((x) => `${(x as HTMLElement).style.paddingLeft}|${x.textContent}`));
  await page.type('[data-testid="prop-org-search"]', "A1");
  await new Promise((r) => setTimeout(r, 200));
  const searched = await page.$$eval('[role="listbox"] [role="option"]', (o) => o.map((x) => x.textContent ?? ""));
  await page.$eval('[data-testid="prop-org-search"]', (i) => ((i as HTMLInputElement).value = ""));
  await page.type('[data-testid="prop-org-search"]', "不存在的企业");
  await new Promise((r) => setTimeout(r, 200));
  const none = norm(await page.$eval('[role="listbox"]', (n) => (n as HTMLElement).innerText));
  await page.close();
  return `${all.join("；")}｜搜索A1：${searched.join("、")}｜${none}`;
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const lines: string[] = [];
  let total = 0;
  let failed = 0;
  const rec = (ok: boolean, name: string, detail = "") => {
    total += 1;
    if (!ok) failed += 1;
    lines.push(`${ok ? "✓" : "✗"} ${name}${detail ? `\n    ${detail}` : ""}`);
  };

  const [la, lb] = [await orgList(browser, ORIGINAL), await orgList(browser, REBUILT)];
  rec(la === lb, "企业名称下拉：选项、层级缩进、搜索结果与无匹配提示一致", la === lb ? lb : `原：${la}\n    新：${lb}`);

  for (const [w, h, orgs, dates] of SIZES)
    for (const org of orgs)
      for (const d of dates) {
        const dialogs = MODE === "replica" && w === 1440;
        const [a, b] = [await snap(browser, ORIGINAL, org, d, w, h, dialogs), await snap(browser, REBUILT, org, d, w, h, dialogs)];
        const tag = `${w}×${h} · ${org} · ${d}`;
        const upperPx = await pixelDiff(a.upperPng, b.upperPng);
        const sameTop = a.filter === b.filter && a.upper === b.upper && upperPx === 0 && a.footer === b.footer;
        const keyOf = (r: string[]) => r.slice(0, 4).join("｜");
        if (MODE === "replica") {
          const screenPx = await pixelDiff(a.screenPng, b.screenPng);
          const ok =
            sameTop &&
            JSON.stringify(a.heads) === JSON.stringify(b.heads) &&
            a.pageSize === b.pageSize &&
            a.pager === b.pager &&
            JSON.stringify(a.rows) === JSON.stringify(b.rows) &&
            a.empty === b.empty &&
            JSON.stringify(a.dialogs) === JSON.stringify(b.dialogs) &&
            screenPx === 0;
          rec(
            ok,
            `${tag}：${b.rows.length} 条事项，每页 ${b.pageSize} 条，${b.pager || b.empty}${dialogs ? `，详情弹窗 ${b.dialogs.length} 个` : ""}；整屏像素${screenPx === 0 ? "一致" : `差 ${screenPx}`}`,
            ok
              ? ""
              : [
                  a.filter !== b.filter && `筛选栏 原「${a.filter}」新「${b.filter}」`,
                  a.upper !== b.upper && `分类区 原「${a.upper}」新「${b.upper}」`,
                  upperPx !== 0 && `分类区像素差 ${upperPx}`,
                  a.footer !== b.footer && `页脚 原「${a.footer}」新「${b.footer}」`,
                  JSON.stringify(a.heads) !== JSON.stringify(b.heads) && `表头 原 ${a.heads.join("｜")} 新 ${b.heads.join("｜")}`,
                  a.pageSize !== b.pageSize && `每页 原 ${a.pageSize} 新 ${b.pageSize}`,
                  a.pager !== b.pager && `分页 原「${a.pager}」新「${b.pager}」`,
                  JSON.stringify(a.rows) !== JSON.stringify(b.rows) && `事项行不同（原 ${a.rows.length} 新 ${b.rows.length}）`,
                  a.empty !== b.empty && `空状态 原「${a.empty}」新「${b.empty}」`,
                  JSON.stringify(a.dialogs) !== JSON.stringify(b.dialogs) && `详情弹窗不同`,
                ]
                  .filter(Boolean)
                  .join("；"),
          );
        } else {
          const ka = a.rows.map(keyOf);
          const kb = b.rows.map((r) => r.join("｜"));
          const classA = a.classTable;
          const sameClass = classA === b.classTable;
          const ok = a.filter === b.filter && a.footer === b.footer && sameClass && JSON.stringify(ka) === JSON.stringify(kb) && a.empty === b.empty && (a.pager.match(/共 \d+ 条/)?.[0] ?? "") === (b.pager.match(/共 \d+ 条/)?.[0] ?? "");
          rec(
            ok,
            `${tag}：筛选栏一致，企业类型统计表数据一致；事项 ${b.rows.length} 条（原 ${a.rows.length} 条），四列内容与顺序${JSON.stringify(ka) === JSON.stringify(kb) ? "一致" : "不一致"}；每页 ${b.pageSize} 条（原 ${a.pageSize} 条）`,
            ok
              ? ""
              : [
                  a.filter !== b.filter && `筛选栏 原「${a.filter}」新「${b.filter}」`,
                  !sameClass && `企业类型统计 原「${classA}」新「${b.classTable}」`,
                  a.footer !== b.footer && `页脚 原「${a.footer}」新「${b.footer}」`,
                  JSON.stringify(ka) !== JSON.stringify(kb) && `事项四列 原 ${ka.length} 行 新 ${kb.length} 行`,
                ]
                  .filter(Boolean)
                  .join("；"),
          );
        }
      }
  await browser.close();
  const summary = `产权管理对照（${MODE === "replica" ? "复刻阶段" : "调整阶段"}）${total} 项：一致 ${total - failed}，不一致 ${failed}`;
  const body = `${lines.join("\n")}\n\n${summary}\n`;
  if (args.out) fs.writeFileSync(args.out, body);
  console.log(body);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
