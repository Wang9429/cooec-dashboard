/**
 * 页面端到端核对：在本地预览上打开综合总览和资金管理页，
 * 核对两页数字一致、单据可打开、截至日不取未来数据。
 * 前提：npm run preview 已在 4180 端口运行。用法：npm run e2e
 */
import puppeteer, { type Page } from "puppeteer-core";
import { db } from "@/data";
import { fundDocOf } from "@/lib/funds";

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

  /* 一笔内部经营付款及其对应收款：从流水打开单据 */
  for (const id of ["TX-SI-01-P", "TX-SI-01-R"]) {
    const tx = db.transactions.find((t) => t.id === id)!;
    const acc = db.accounts.find((a) => a.id === tx.accountId)!;
    await open(page, `/funds/?org=HQ&sub=1&asof=${tx.date}&ftab=flow&fspan=day&fflow=self:${acc.orgId}&ftx=${acc.id}`);
    const btn = await page.$(`tr[data-tx="${id}"] [data-testid="fund-tx-doc"]`);
    await btn?.click();
    await page.waitForSelector('[data-testid="fund-doc"]', { timeout: 3000 }).catch(() => null);
    const doc = await page.$eval('[data-testid="fund-doc"]', (el) => (el as HTMLElement).innerText).catch(() => "");
    const want = fundDocOf(id)!;
    check(
      `单据 · 从流水 ${id}（${tx.direction === "in" ? "收款" : "付款"}）打开${want.kind}`,
      !!btn && doc.includes(want.no) && doc.includes(want.kind) && /\*{4}/.test(doc) && page.url().includes(`fdoc=${id}`),
      doc.replace(/\s+/g, " ").slice(0, 160),
    );
  }

  /* 借款、投资类流水：有确认单即可打开，标明不计入经营现金流 */
  for (const cat of ["偿还借款本金", "借款提款", "投资项目付款"]) {
    const tx = db.transactions.find((t) => t.category === cat && t.date >= "2026-01-01" && fundDocOf(t.id))!;
    const acc = db.accounts.find((a) => a.id === tx.accountId)!;
    await open(page, `/funds/?org=HQ&sub=1&asof=${tx.date}&ftab=flow&fspan=day&fflow=self:${acc.orgId}&ftx=${acc.id}`);
    await page.$(`tr[data-tx="${tx.id}"] [data-testid="fund-tx-doc"]`).then((b) => b?.click());
    await page.waitForSelector('[data-testid="fund-doc"]', { timeout: 3000 }).catch(() => null);
    const doc = await page.$eval('[data-testid="fund-doc"]', (el) => (el as HTMLElement).innerText.replace(/\s+/g, " ")).catch(() => "");
    check(
      `单据 · ${cat}流水 ${tx.id} 可打开确认单，标明不计入经营现金流`,
      doc.includes(fundDocOf(tx.id)!.no) && doc.includes("不计入经营现金流"),
      doc.match(/现金流量分类 \S+/)?.[0] ?? doc.slice(0, 80),
    );
  }

  /* 确认单台账起点之前的流水：未关联单据 */
  {
    const tx = db.transactions.find(
      (t) => t.date < "2026-01-01" && !t.internal && t.status === "success" && db.sources[`SRC-TX-${t.date.slice(0, 7)}`],
    )!;
    const acc = db.accounts.find((a) => a.id === tx.accountId)!;
    await open(page, `/funds/?org=HQ&sub=1&asof=${tx.date}&ftab=flow&fspan=day&fflow=self:${acc.orgId}&ftx=${acc.id}`);
    const nodoc = await page.$(`tr[data-tx="${tx.id}"] [data-testid="fund-tx-nodoc"]`);
    check(`单据 · ${tx.date} 的流水 ${tx.id}（确认单台账 2026-01-01 起）显示“未关联单据”`, !!nodoc && !fundDocOf(tx.id));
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
