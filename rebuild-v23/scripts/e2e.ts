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
    ["下属三级单位A1", "ORG-A1", "1"],
    ["分支机构 境外分支机构A2", "ORG-OV", "1"],
    ["分支机构 分公司B1 仅本级", "ORG-B1", "0"],
    ["所属单位G（经营单据为零）", "ORG-G", "1"],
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

  /* 展示清理：资金页各页签、下钻及总览资金卡片不出现开发演示文字与缺失类别 */
  const FORBIDDEN = ["合成补充", "合成样本", "限额配置", "资金单据口径", "样本批次", "未提供", "未分类", "暂无分类", "未知", "法人"];
  const bodyHits = async (sel = "main") =>
    page.$eval(sel, (el, words) => (words as string[]).filter((w) => (el as HTMLElement).innerText.includes(w)), FORBIDDEN);
  {
    const q = "org=HQ&sub=1&asof=2026-11-13";
    const views = [
      "",
      "&ftab=flow&fspan=month",
      "&ftab=flow&fspan=month&fflow=self:HQ",
      "&ftab=flow&fspan=month&fflow=self:HQ&ftx=ACC-HQ-1",
      "&ftab=due",
      "&ftab=due&fpay=国企",
      "&ftab=due&fpay=民营",
      "&ftab=due&fpay=外资",
    ];
    const hits: string[] = [];
    for (const v of views) {
      await open(page, `/funds/?${q}${v}`);
      const h = await bodyHits();
      if (h.length) hits.push(`${v || "账户余额"}：${h.join("、")}`);
    }
    for (const v of ["&felim=1", "&felim=1&ffocus=ORG-A", "&fmetric=balance"]) {
      await open(page, `/funds/?${q}${v}`);
      const h = await bodyHits("body");
      if (h.length) hits.push(`${v}：${h.join("、")}`);
    }
    await open(page, `/overview/?${q}`);
    const ovHits = await bodyHits('[data-testid="ov-funds"]');
    if (ovHits.length) hits.push(`总览资金卡片：${ovHits.join("、")}`);
    check("展示清理 · 资金页各页签、下钻、总览资金卡片无合成补充／限额配置／资金单据口径／缺失类别／法人等字样", hits.length === 0, hits.join("；") || `${views.length + 4} 个视图`);
    const footer = await page.$eval("footer", (el) => (el as HTMLElement).innerText);
    await open(page, `/funds/?${q}`);
    const fFooter = await page.$eval("footer", (el) => (el as HTMLElement).innerText);
    check("展示清理 · 总览与资金页底部保留“合成数据”标识", footer.includes("合成数据") && fFooter.includes("合成数据"));
  }

  /* 资金集中度：海工整体，切换组织不变，79.03%，存款与限额 */
  {
    const seen = new Set<string>();
    for (const [org, sub] of [["HQ", "1"], ["HQ", "0"], ["ORG-A", "1"], ["ORG-A1", "1"], ["ORG-OV", "1"], ["ORG-G", "1"]]) {
      await open(page, `/funds/?org=${org}&sub=${sub}&asof=2026-11-13`);
      seen.add(`${await text(page, "fund-conc-rate")}|${await text(page, "fund-conc-parts")}`);
    }
    const [only] = [...seen];
    check(
      "资金集中度 · 6 个管理组织下均为海工整体 79.03%，财务公司存款 158,060.00、存款限额 200,000.00",
      seen.size === 1 && only.startsWith("79.03|") && only.includes("158,060.00") && only.includes("200,000.00"),
      [...seen].join(" ／ "),
    );
    await open(page, "/overview/?org=ORG-A&sub=1&asof=2026-11-13");
    const ov = await text(page, "ov-fund-conc");
    check("资金集中度 · 总览（所属单位A）同为海工整体 79.03%，存款 158,060.00、限额 200,000.00", !!ov && ov.includes("79.03") && ov.includes("200,000.00") && ov.includes("海工整体"), ov ?? "");
  }

  /* 账户余额：各分类维度无缺失类别，图例合计与资金余额／范围小计一致；清单不横向溢出、行高一致 */
  {
    await open(page, "/funds/?org=HQ&sub=1&asof=2026-11-13");
    const balance = Number((num(await text(page, "fund-m-bal")) ?? "0").replace(/,/g, ""));
    const dims = await page.$$eval('select[aria-label="分布维度"] option', (os) => os.map((o) => [(o as HTMLOptionElement).value, o.textContent ?? ""]));
    const lines: string[] = [];
    let ok = true;
    for (const [value, label] of dims) {
      await page.select('select[aria-label="分布维度"]', value);
      await new Promise((r) => setTimeout(r, 250));
      const items = await page.$$eval('[data-testid="fund-dist"] ul li button', (bs) =>
        bs.map((b) => {
          const spans = b.querySelectorAll("span");
          return [spans[1]?.textContent ?? "", spans[spans.length - 1]?.textContent ?? ""];
        }),
      );
      const keys = items.map(([k]) => k);
      const total = items.reduce((t, [, v]) => t + Number(v.replace(/[^\d.]/g, "")), 0);
      const scopeOnly = value === "country" || value === "bankNature";
      const bad = keys.filter((k) => FORBIDDEN.includes(k));
      if (bad.length || !keys.length || (!scopeOnly && Math.abs(total - balance) > 0.02)) ok = false;
      lines.push(`${label}：${keys.join("／")} 合计 ${total.toFixed(2)}`);
    }
    check(`账户余额 · ${dims.length} 个分类维度均无缺失类别，非范围维度图例合计 = 资金余额 ${balance.toFixed(2)}`, ok, lines.join("；"));
    await page.select('select[aria-label="分布维度"]', "ccy");
    await new Promise((r) => setTimeout(r, 250));
    const ccyKeys = await page.$$eval('[data-testid="fund-dist"] ul li button span[title]', (s) => s.map((x) => x.getAttribute("title")));
    const ringKeys = await page.$$eval('[data-testid="fund-dist"] svg [data-key]', (s) => s.map((x) => x.getAttribute("data-key")));
    check(
      "账户余额 · 币种维度图例与环图均按人民币／美元／加元／其他排列，其他在最后",
      JSON.stringify(ccyKeys) === JSON.stringify(["人民币", "美元", "加元", "其他"]) && JSON.stringify(ringKeys) === JSON.stringify(ccyKeys),
      `图例 ${ccyKeys.join("／")}；环图 ${ringKeys.join("／")}`,
    );
    for (const vw of [1280, 1440, 1920]) {
      await page.setViewport({ width: vw, height: vw === 1920 ? 1080 : vw === 1440 ? 900 : 800 });
      await open(page, "/funds/?org=HQ&sub=1&asof=2026-11-13&fdim=ccy&fkey=其他");
      const m = await page.$eval('[data-testid="fund-account-table"]', (t) => {
        const box = t.parentElement as HTMLElement;
        const hs = [...t.querySelectorAll("tbody tr")].map((r) => Math.round(r.getBoundingClientRect().height));
        const cells = [...t.querySelectorAll("tbody td span[title]")] as HTMLElement[];
        const cut = cells.filter((c) => c.scrollWidth > c.clientWidth + 1);
        return {
          overflow: box.scrollWidth > box.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth,
          heights: [...new Set(hs)],
          cut: cut.length,
          cutHasTitle: cut.every((c) => !!c.title),
          eur: (t as HTMLElement).innerText.includes("欧元 EUR"),
        };
      });
      check(
        `账户清单 · ${vw}px · 无横向溢出、行高一致，截断文字均有悬停全文；“其他”筛选下显示实际币种“欧元 EUR”`,
        !m.overflow && m.heights.length === 1 && m.cutHasTitle && m.eur,
        `行高 ${m.heights.join("/")}px，截断 ${m.cut} 处`,
      );
    }
    await page.setViewport({ width: 1440, height: 900 });
  }

  /* 逾期未付款：筛选项仅四个，三类之和 = 全部企业，缺少应付日期提示 */
  {
    const q = "org=HQ&sub=1&asof=2026-11-13&ftab=due";
    await open(page, `/funds/?${q}`);
    const seg = await page.$$eval('[data-testid="fund-page"] header button', (bs) =>
      bs.map((b) => b.textContent?.trim() ?? "").filter((t) => ["全部企业", "国企", "民营", "外资", "未提供", "其他", "未知", "未分类"].includes(t)),
    );
    const all = await text(page, "fund-due-summary");
    const totalOf = (s: string | null) => Number((s?.match(/逾期未付款 ([\d,.]+) 万元/)?.[1] ?? "NaN").replace(/,/g, ""));
    const creditors: string[] = [];
    for (let i = 0; i < 10; i++) {
      creditors.push(...(await page.$$eval('[data-testid="fund-due-table"] tbody tr td:nth-child(2)', (tds) => tds.map((t) => t.getAttribute("title") ?? ""))));
      const next = await page.$('[data-testid="fund-due-pager"] button:last-of-type:not([disabled])');
      if (!next) break;
      await next.click();
      await new Promise((r) => setTimeout(r, 200));
    }
    const shown = [...new Set(creditors)];
    check(
      "逾期未付款 · 表格供应商名称为正常企业名称（含海洋工程物资供应商戊、境外工程服务商庚），不含未标注、缺少日期、测试、模拟、合成",
      creditors.length === 11 &&
        ["海洋工程物资供应商戊", "境外工程服务商庚"].every((n) => shown.includes(n)) &&
        shown.every((n) => !/未标注|未知|缺少|日期|测试|模拟|合成|性质|（/.test(n)),
      shown.join("、"),
    );
    await open(page, `/funds/?${q}`);
    const natures = await page.$$eval('[data-testid="fund-due-table"] tbody tr', (trs) => [...new Set(trs.map((t) => t.getAttribute("data-nature")))]);
    const parts: number[] = [];
    const partText: string[] = [];
    for (const n of ["国企", "民营", "外资"]) {
      await open(page, `/funds/?${q}&fpay=${encodeURIComponent(n)}`);
      const s = await text(page, "fund-due-summary");
      const rows = await page.$$eval('[data-testid="fund-due-table"] tbody tr', (trs) => trs.map((t) => t.getAttribute("data-nature")));
      parts.push(totalOf(s));
      partText.push(`${n} ${totalOf(s).toFixed(2)}（${rows.length} 笔${rows.every((x) => x === n) ? "" : "，含其他性质"}）`);
      if (!rows.every((x) => x === n)) parts.push(NaN);
    }
    const sum = parts.reduce((t, v) => t + v, 0);
    check(
      "逾期未付款 · 筛选项从左至右仅为 全部企业｜国企｜民营｜外资",
      seg.join("|") === "全部企业|国企|民营|外资",
      seg.join("｜"),
    );
    check(
      "逾期未付款 · 总部含下级 2026-11-13：全部企业 320.76 万元 = 国企＋民营＋外资；表格性质只有三类；提示“2笔缺少应付日期，未计入逾期”",
      Math.abs(totalOf(all) - 320.76) < 0.005 && Math.abs(sum - totalOf(all)) < 0.015 && natures.every((n) => ["国企", "民营", "外资"].includes(n ?? "")) && !!all?.includes("2笔缺少应付日期，未计入逾期"),
      `${all}｜${partText.join("、")}`,
    );
    const ovHint = await (async () => {
      await open(page, "/overview/?org=HQ&sub=1&asof=2026-11-13");
      return text(page, "ov-fund-due-hint");
    })();
    check("逾期未付款 · 总览提示与详情页一致", ovHint === "2笔缺少应付日期，未计入逾期", ovHint ?? "");
  }

  /* 合并抵消下钻：表头、统计期间、金额单位、当前组织 */
  {
    await open(page, "/funds/?org=HQ&sub=1&asof=2026-11-13&felim=1");
    const head = await page.$eval('[data-testid="fund-elim"]', (el) => (el.querySelector("p") as HTMLElement).innerText);
    const ths = await page.$$eval('[data-testid="fund-elim"] thead th', (t) => t.map((x) => (x as HTMLElement).innerText.trim()).filter(Boolean));
    const title = await page.evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? "");
    check(
      "合并抵消下钻 · 指标名称、统计期间、金额单位、当前组织；表头为所属单位／合并抵消前／合并抵消调整合计／合并抵消后",
      title.includes("经营活动现金流净额") && /2026年1—\d+月累计/.test(head) && head.includes("金额单位：万元") && head.includes("当前组织：海油工程总部") && ths.join("|") === "所属单位|合并抵消前|合并抵消调整合计|合并抵消后",
      `${title}｜${head}｜${ths.join("、")}`,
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
