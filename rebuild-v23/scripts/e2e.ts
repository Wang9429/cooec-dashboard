/**
 * 页面端到端核对：在本地预览上打开综合总览和资金管理页，
 * 核对两页数字一致、收付款逐笔明细下钻、截至日不取未来数据。
 * 前提：npm run preview 已在 4180 端口运行。用法：npm run e2e
 */
import puppeteer, { type Page } from "puppeteer-core";
import { db } from "@/data";

const BASE = process.env.PREVIEW_URL ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const results: { ok: boolean; name: string; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => results.push({ ok, name, detail });

async function open(page: Page, path: string) {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 300));
}
const text = (page: Page, testId: string) =>
  page.$eval(`[data-testid="${testId}"]`, (el) => (el as HTMLElement).innerText.replace(/\s+/g, " ").trim()).catch(() => null);
const num = (s: string | null) => s?.match(/—|-?[\d,]+(?:\.\d+)?/)?.[0] ?? null;

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const SCOPES = [
    ["总部 含下级", "HQ", "1"],
    ["总部 仅本级", "HQ", "0"],
    ["所属单位A", "ORG-A", "1"],
    ["分支机构 境外分支机构A2", "ORG-OV", "1"],
  ] as const;

  for (const asof of ["2026-11-13", "2026-07-15"]) {
    for (const [label, org, sub] of SCOPES) {
      const q = `org=${org}&sub=${sub}&asof=${asof}`;
      await open(page, `/overview/?${q}`);
      const ov = {
        conc: num(await text(page, "ov-fund-conc")),
        ocf: num(await text(page, "ov-fund-ocf")),
        due: num(await text(page, "ov-fund-due")),
        concText: await text(page, "ov-fund-conc"),
      };
      await open(page, `/funds/?${q}`);
      const fu = {
        conc: num(await text(page, "fund-conc-rate")),
        ocf: num(await text(page, "fund-m-ocf")?.then((s) => s?.replace(/^.*?净额/, "") ?? null)),
        concParts: await text(page, "fund-conc-parts"),
      };
      await open(page, `/funds/?${q}&ftab=due`);
      const dueSummary = await text(page, "fund-due-summary");
      const fuDue = num(dueSummary?.replace(/^截至 [\d-]+ · /, "") ?? null) ?? "—";
      const tag = `${asof} · ${label}`;
      check(`总览＝资金页 · ${tag} · 资金集中度`, ov.conc === fu.conc, `总览 ${ov.conc}%，资金页 ${fu.conc}%（${fu.concParts}）`);
      check(`总览＝资金页 · ${tag} · 经营活动现金流净额`, ov.ocf === fu.ocf, `总览 ${ov.ocf}，资金页 ${fu.ocf} 万元`);
      check(`总览＝资金页 · ${tag} · 逾期未付款（全部企业）`, ov.due === fuDue, `总览 ${ov.due}，资金页 ${fuDue} 万元`);
      if (asof === "2026-07-15") check(`截至日 · ${tag} · 集中度显示“—”（无当日余额）`, ov.conc === "—" && fu.conc === "—");
    }
  }

  /* 收付款：所属单位 → 账户 → 逐笔明细（原 V2.3 六列表格，无单据弹窗），返回上一级保留查询条件 */
  for (const span of ["month", "day"] as const) {
    const asof = span === "month" ? "2026-08-31" : "2026-08-18";
    const start = `/funds/?org=HQ&sub=1&asof=${asof}&ftab=flow&fspan=${span}`;
    await open(page, start);
    const params = () => Object.fromEntries(new URL(page.url()).searchParams);
    const base = params();
    await page.$eval('[data-testid="fund-flow-units"] tbody tr button', (b) => (b as HTMLElement).click());
    await new Promise((r) => setTimeout(r, 300));
    const atUnit = params();
    await page.$eval('[data-testid="fund-flow"] table tbody tr button', (b) => (b as HTMLElement).click());
    await new Promise((r) => setTimeout(r, 300));
    const atAcc = params();
    const head = await page.$$eval('[data-testid="fund-flow-tx"] thead th', (ths) => ths.map((t) => (t as HTMLElement).innerText.trim()));
    const shown = await page.$$eval('[data-testid="fund-flow-tx"] tbody tr', (trs) => trs.length);
    const from = span === "month" ? `${asof.slice(0, 8)}01` : asof;
    const expected = db.transactions.filter(
      (t) => t.accountId === atAcc.ftx && t.status === "success" && !t.internal && t.date >= from && t.date <= asof,
    ).length;
    const pagerText = (await text(page, "fund-flow-pager")) ?? "";
    const total = Number(pagerText.match(/共 (\d+) 条/)?.[1] ?? shown);
    const noDialog = (await page.$('[role="dialog"]')) == null;
    const noDocUi = !(await page.evaluate(() => document.body.innerText.includes("查看单据") || document.body.innerText.includes("未关联单据")));
    check(
      `收付款 · ${span === "month" ? "当月累计" : "当日"} · 点账户后在当前区域直接显示逐笔明细（六列，无单据按钮和弹窗）`,
      head.join("|") === "日期|收付|对方|原币|折人民币（万元）|摘要" && noDialog && noDocUi && total === expected && !!atAcc.ftx,
      `${atUnit.fflow} → ${atAcc.ftx}：明细 ${total} 笔（数据 ${expected} 笔）；表头 ${head.join("、")}`,
    );
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "返回上一级")?.click());
    await new Promise((r) => setTimeout(r, 300));
    const back1 = params();
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "返回上一级")?.click());
    await new Promise((r) => setTimeout(r, 300));
    const back2 = params();
    const same = (x: Record<string, string>, y: Record<string, string>) => JSON.stringify(x) === JSON.stringify(y);
    check(
      `收付款 · ${span === "month" ? "当月累计" : "当日"} · 返回上一级逐级回到账户列表、单位列表，保留组织、日期、当日/当月累计等查询条件`,
      same(back1, atUnit) && same(back2, base) && !!(await page.$('[data-testid="fund-flow-units"]')),
      new URLSearchParams(back2).toString(),
    );
  }
  {
    await open(page, "/funds/?org=HQ&sub=1&asof=2026-08-18&ftab=flow&fspan=day&fflow=self:HQ&ftx=ACC-HQ-1&fdoc=TX-SI-01-P");
    check("收付款 · 旧链接带 fdoc 参数时不再弹出单据详情", (await page.$('[role="dialog"]')) == null && !!(await page.$('[data-testid="fund-flow-tx"]')));
  }

  /* 经营现金流下钻：查看下级、返回上一级 */
  {
    await open(page, `/funds/?org=HQ&sub=1&asof=2026-11-13&felim=1`);
    const before = await text(page, "fund-elim-total");
    const drill = await page.$$eval("button", (bs) => bs.filter((b) => b.textContent?.trim() === "查看下级").length);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "查看下级")?.click());
    await new Promise((r) => setTimeout(r, 300));
    const focused = page.url().includes("ffocus=");
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "返回上一级")?.click());
    await new Promise((r) => setTimeout(r, 300));
    check(
      "下钻 · 查看下级、返回上一级可用",
      drill > 0 && focused && !page.url().includes("ffocus=") && (await text(page, "fund-elim-total")) === before,
      `可展开 ${drill} 行；合计 ${before}`,
    );
  }

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.detail ? `\n    ${r.detail}` : ""}`);
  console.log(`\n页面核对 ${results.length} 项：通过 ${results.length - failed.length}，失败 ${failed.length}`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
