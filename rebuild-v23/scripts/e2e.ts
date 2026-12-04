/**
 * 页面端到端核对：在本地预览上打开综合总览、资金管理和产权管理页，
 * 核对两页数字一致、收付款逐笔明细下钻、截至日不取未来数据。
 * 前提：npm run preview 已在 4180 端口运行。用法：npm run e2e
 */
import puppeteer, { type Page } from "puppeteer-core";
import { db } from "@/data";
import { orgDisplayName } from "@/lib/org";
import { fmt } from "@/lib/format";
import { filingRows as propertyRows, investorMix } from "@/lib/property";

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
      if (org === "HQ") check(`总览＝资金页 · ${tag} · 资金集中度`, ov.conc != null && ov.conc === fu.conc, `总览 ${ov.conc}%，资金页 ${fu.conc}%（${fu.concParts}）`);
      else check(`资金集中度 · ${tag} · 总览与资金页均不展示`, ov.conc == null && fu.conc == null && fu.concParts == null);
      check(`总览＝资金页 · ${tag} · 经营活动现金流净额`, ov.ocf === fu.ocf, `总览 ${ov.ocf}，资金页 ${fu.ocf} 万元`);
      check(`总览＝资金页 · ${tag} · 逾期未付款（全部企业）`, ov.due === fuDue, `总览 ${ov.due}，资金页 ${fuDue} 万元`);
      if (asof === "2026-07-15" && org === "HQ") check(`截至日 · ${tag} · 集中度显示“—”（无当日余额）`, ov.conc === "—" && fu.conc === "—");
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
  }

  /* 资金集中度：只在管理组织为海油工程总部时展示（含下级、仅本级相同）；下级单位整块不渲染 */
  {
    const PLACEHOLDERS = ["资金集中度", "仅总部展示", "公司整体", "海工整体", "不适用"];
    const ovState = async () =>
      page.evaluate(function () {
        const card = document.querySelector('[data-testid="ov-funds"]') as HTMLElement;
        const stats = card.querySelector('[data-testid="ov-fund-stats"]') as HTMLElement;
        const rows = [...stats.children].map((r) => r.children.length);
        const widths = [...stats.children].map((r) => [...r.children].map((c) => Math.round((c as HTMLElement).getBoundingClientRect().width)));
        return {
          text: card.innerText.replace(/\s+/g, " "),
          layout: stats.dataset.layout,
          rows,
          widths,
          height: Math.round(card.getBoundingClientRect().height),
          finance: !!card.querySelector('[data-testid="ov-fund-finance"]'),
          others: [...document.querySelectorAll('[data-testid="overview-page"] > section')].map((x) => {
            const r = x.getBoundingClientRect();
            return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
          }),
        };
      });
    const fuState = async () =>
      page.evaluate(function () {
        const row = document.querySelector('[data-testid="fund-row2"]') as HTMLElement;
        const cards = [...row.querySelectorAll("h2")].map((h) => {
          const c = h.closest("div.rounded-xl") as HTMLElement;
          const r = c.getBoundingClientRect();
          return { title: h.innerText.trim(), w: Math.round(r.width), h: Math.round(r.height) };
        });
        return {
          cards,
          main: (document.querySelector("main") as HTMLElement).innerText.replace(/\s+/g, " "),
          metrics: (document.querySelector('[data-testid="fund-metrics"]') as HTMLElement).getBoundingClientRect().height,
        };
      });
    const pickOrg = async (label: string) => {
      await page.click('[data-slot="select-trigger"][aria-label="管理组织"]');
      await new Promise((r) => setTimeout(r, 300));
      await page.evaluate(function (t: string) {
        const o = [...document.querySelectorAll('[role="option"]')].find((x) => (x as HTMLElement).innerText.trim() === t);
        (o as HTMLElement | undefined)?.click();
      }, label);
      await new Promise((r) => setTimeout(r, 500));
    };

    const hqOv: Record<string, Awaited<ReturnType<typeof ovState>>> = {};
    for (const sub of ["1", "0"]) {
      await open(page, `/overview/?org=HQ&sub=${sub}&asof=2026-11-13`);
      const o = await ovState();
      hqOv[sub] = o;
      await open(page, `/funds/?org=HQ&sub=${sub}&asof=2026-11-13`);
      const f = await fuState();
      const rate = await text(page, "fund-conc-rate");
      const parts = await text(page, "fund-conc-parts");
      check(
        `资金集中度 · 总部${sub === "1" ? "含下级" : "仅本级"} · 总览显示资金集中度 79.03 %，第二行三项、第三行两项与上一行三列对齐`,
        o.text.includes("资金集中度 79.03 %") && o.layout === "hq" && o.rows.join("") === "32" && new Set(o.widths[1]).size === 1 && o.widths[1][0] === o.widths[0][0],
        `${o.rows.join("/")}，第三行宽 ${o.widths[1].join("／")}px`,
      );
      check(
        `资金集中度 · 总部${sub === "1" ? "含下级" : "仅本级"} · 资金页五张卡片，集中度 79.03%、进度条、财务公司存款 158,060.00 万元、存款限额 200,000.00 万元`,
        f.cards.map((c) => c.title).join("|") === "资金概况|资金集中度|经营情况|资产规模|经营现金流" &&
          rate === "79.03" &&
          parts === "财务公司存款 158,060.00 万元 存款限额 200,000.00 万元",
        `${rate}；${parts}`,
      );
    }
    {
      await open(page, "/funds/?org=HQ&sub=1&asof=2026-06-30");
      const hist = await text(page, "fund-conc-rate");
      check("资金集中度 · 总部历史日期 2026-06-30 按当期限额计算，超过 100% 按实际显示", hist === "134.55", hist ?? "");
    }

    const SUBS: [string, string, string][] = [
      ["所属单位A 含下级", "ORG-A", "1"],
      ["所属单位A 仅本级", "ORG-A", "0"],
      ["所属单位B", "ORG-B", "1"],
      ["所属单位D", "ORG-D", "1"],
      ["下属三级单位A1", "ORG-A1", "1"],
      ["境外所属单位E", "ORG-E", "1"],
      ["境外分支机构A2", "ORG-OV", "1"],
      ["分公司H", "ORG-H", "0"],
      ["所属单位D 历史日期 2026-06-30", "ORG-D", "1&asof=2026-06-30"],
      ["所属单位A 历史日期 2026-03-31", "ORG-A", "1&asof=2026-03-31"],
    ];
    for (const [label, org, sub] of SUBS) {
      const q = sub.includes("asof") ? `org=${org}&sub=${sub}` : `org=${org}&sub=${sub}&asof=2026-11-13`;
      await open(page, `/overview/?${q}`);
      const o = await ovState();
      await open(page, `/funds/?${q}`);
      const f = await fuState();
      const ws = f.cards.map((c) => c.w);
      const hs = f.cards.map((c) => c.h);
      const ovHit = PLACEHOLDERS.filter((w) => o.text.includes(w));
      const fuHit = PLACEHOLDERS.filter((w) => f.main.includes(w)).concat(f.main.includes("存款限额") ? ["存款限额"] : []);
      check(
        `资金集中度 · ${label} · 总览不展示，四项指标两行两列等宽，卡片高度与其余三张卡片位置不变`,
        ovHit.length === 0 &&
          o.layout === "unit" &&
          o.rows.join("") === "22" &&
          o.widths.every((r) => r[0] === r[1]) &&
          o.height === hqOv["1"].height &&
          o.others.filter((_, i) => i !== 1).join(";") === hqOv["1"].others.filter((_, i) => i !== 1).join(";"),
        `${ovHit.join("、") || "无集中度字样"}；${o.widths.map((r) => r.join("／")).join("，")}px；资金卡片高 ${o.height}px`,
      );
      check(
        `资金集中度 · ${label} · 资金页删除集中度卡片，其余四张等宽等高、顺序不变`,
        fuHit.length === 0 &&
          f.cards.map((c) => c.title).join("|") === "资金概况|经营情况|资产规模|经营现金流" &&
          Math.max(...ws) - Math.min(...ws) <= 1 &&
          new Set(hs).size === 1,
        `${fuHit.join("、") || "无集中度字样"}；宽 ${ws.join("／")}px，高 ${hs.join("／")}px`,
      );
    }
    {
      await open(page, "/funds/?org=ORG-D&sub=1&asof=2026-11-13");
      const legend = await page.$eval("main", (el) => (el as HTMLElement).innerText.includes("财务公司"));
      await open(page, "/overview/?org=ORG-D&sub=1&asof=2026-11-13");
      const fin = await text(page, "ov-fund-finance");
      check("资金集中度 · 下级单位仍保留财务公司账户与账户分布中的财务公司分类", legend && fin === "财务公司 63.8% 10,700.00", fin ?? "");
    }
    {
      await open(page, "/overview/?org=ORG-A&sub=1&asof=2026-11-13");
      await page.reload({ waitUntil: "networkidle0" });
      await new Promise((r) => setTimeout(r, 400));
      const afterReload = (await ovState()).text.includes("资金集中度");
      await pickOrg("海油工程总部");
      const back = await ovState();
      await pickOrg("下属单位A");
      const away = await ovState();
      check(
        "资金集中度 · 总览：下级单位刷新后仍不展示；切回总部即恢复（无需刷新），再切到下级即隐藏",
        !afterReload && back.text.includes("资金集中度 79.03 %") && back.layout === "hq" && !away.text.includes("资金集中度") && away.layout === "unit",
        `${new URL(page.url()).searchParams.get("org")}`,
      );
      await open(page, "/funds/?org=ORG-A1&sub=1&asof=2026-11-13");
      await page.reload({ waitUntil: "networkidle0" });
      await new Promise((r) => setTimeout(r, 400));
      const fReload = (await fuState()).cards.length;
      await pickOrg("海油工程总部");
      const fBack = await fuState();
      const fRate = await text(page, "fund-conc-rate");
      await pickOrg("下属三级单位A1");
      const fAway = await fuState();
      check(
        "资金集中度 · 资金页：下级单位刷新后仍为四张卡片；切回总部恢复五张及 79.03%，再切到下级恢复四张",
        fReload === 4 && fBack.cards.length === 5 && fRate === "79.03" && fAway.cards.length === 4 && fAway.metrics === fBack.metrics,
        `${fReload} → ${fBack.cards.length} → ${fAway.cards.length}`,
      );
    }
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
      "逾期未付款 · 总部含下级 2026-11-13：全部企业 320.76 万元 = 国企＋民营＋外资；表格性质只有三类；汇总行只显示“逾期未付款 320.76 万元”",
      Math.abs(totalOf(all) - 320.76) < 0.005 && Math.abs(sum - totalOf(all)) < 0.015 && natures.every((n) => ["国企", "民营", "外资"].includes(n ?? "")) && all === "逾期未付款 320.76 万元",
      `${all}｜${partText.join("、")}`,
    );
    await open(page, "/overview/?org=HQ&sub=1&asof=2026-11-13");
    const ovDue = await text(page, "ov-fund-due");
    check("逾期未付款 · 总览只显示指标名称、数值和单位，与详情页一致", ovDue === "逾期未付款 320.76 万元", ovDue ?? "");
  }

  /* 合并抵消下钻：表头、统计期间、金额单位、当前组织 */
  {
    await open(page, "/funds/?org=HQ&sub=1&asof=2026-11-13&felim=1");
    const head = await page.$eval('[data-testid="fund-elim"]', (el) => (el.querySelector("p") as HTMLElement).innerText);
    const ths = await page.$$eval('[data-testid="fund-elim"] thead th', (t) => t.map((x) => (x as HTMLElement).innerText.trim()).filter(Boolean));
    const title = await page.evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? "");
    check(
      "合并抵消下钻 · 指标名称与金额单位（不显示统计期间、当前组织说明）；表头为所属单位／合并抵消前／合并抵消调整合计／合并抵消后",
      title.includes("经营活动现金流净额") && head === "金额单位：万元" && ths.join("|") === "所属单位|合并抵消前|合并抵消调整合计|合并抵消后",
      `${title}｜${head}｜${ths.join("、")}`,
    );
  }

  /* 产权管理上半屏：出资人构成（左）与企业类型统计（右） */
  {
    const upper = () =>
      page.evaluate(() => {
        const up = (document.querySelector('[data-testid="prop-upper"]') as HTMLElement | null)!.getBoundingClientRect();
        const left = (document.querySelector('[data-testid="prop-investors"]') as HTMLElement | null)!;
        const right = (document.querySelector('[data-testid="prop-class-card"]') as HTMLElement | null)!;
        const lb = left.getBoundingClientRect();
        const rb = right.getBoundingClientRect();
        const svg = left.querySelector("svg")!.getBoundingClientRect();
        const legend = [...left.querySelectorAll('[data-testid="prop-investor-legend"] li')] as HTMLElement[];
        const overlap = legend.some((li) => {
          const b = li.getBoundingClientRect();
          return b.left < svg.right - 0.5 || b.right > lb.right + 0.5 || b.bottom > lb.bottom + 0.5;
        });
        const clipped = legend.some((li) => [...li.querySelectorAll("span")].some((s) => s.scrollWidth > s.clientWidth + 1));
        return {
          titles: [left, right].map((c) => (c.querySelector("h2") as HTMLElement).innerText.trim()),
          leftShare: Math.round((lb.width / up.width) * 1000) / 10,
          sameHeight: Math.abs(lb.height - rb.height) < 1 && Math.abs(lb.top - rb.top) < 1,
          subject: (document.querySelector('[data-testid="prop-investor-subject"]') as HTMLElement | null)?.innerText.trim() ?? "",
          layout: (() => {
            const box = (left.querySelector('[data-testid="prop-investor-donut"]') as HTMLElement).getBoundingClientRect();
            const ring = Math.min(svg.width, svg.height) * (184 / 188);
            const ringLeft = svg.left + (svg.width - ring) / 2;
            const lg = left.querySelector('[data-testid="prop-investor-legend"]')?.getBoundingClientRect();
            const names = legend.map((li) => li.children[1].getBoundingClientRect());
            const pcts = legend.map((li) => li.children[2].getBoundingClientRect());
            return {
              ring: Math.round(ring),
              boxH: Math.round(box.height),
              sideGap: lg ? [Math.round(ringLeft - box.left), Math.round(box.right - lg.right)] : [],
              nameGap: names.length ? Math.round(Math.min(...names.map((n, i) => pcts[i].left - n.right))) : 0,
              nameLeft: new Set(names.map((n) => Math.round(n.left))).size,
              pctRight: new Set(pcts.map((n) => Math.round(n.right))).size,
            };
          })(),
          state: (document.querySelector('[data-testid="prop-investor-state"]') as HTMLElement | null)?.textContent ?? "",
          legend: legend.map((li) => li.innerText.replace(/\s+/g, " ").trim()),
          arcs: [...left.querySelectorAll("path[data-investor]")].map((p) => `${p.getAttribute("data-investor")}:${p.getAttribute("data-full")}:${(p as SVGPathElement).getAttribute("fill")}`),
          svgText: [...left.querySelectorAll("svg text")].map((t) => t.textContent),
          labels: (() => {
            const ts = [...left.querySelectorAll('[data-testid="prop-investor-label"]')] as SVGTextElement[];
            const boxes = ts.map((t) => t.getBBox());
            return ts.map((t, i) => {
              const path = t.parentElement!.querySelector("path") as SVGPathElement;
              const b = boxes[i];
              const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height], [b.x + b.width / 2, b.y + b.height / 2]];
              const inside = pts.every(([x, y]) => path.isPointInFill(new DOMPoint(x, y)));
              const overlap = boxes.some((o, j) => j !== i && o.x < b.x + b.width && b.x < o.x + o.width && o.y < b.y + b.height && b.y < o.y + o.height);
              return { text: t.textContent ?? "", fill: t.getAttribute("fill"), sector: path.getAttribute("fill"), inside, overlap, px: Math.round(t.getBoundingClientRect().height) };
            });
          })(),
          legendFont: parseFloat(getComputedStyle(left.querySelector('[data-testid="prop-investor-legend"]') ?? left).fontSize),
          leftText: left.innerText,
          overlap,
          clipped,
          heads: [...right.querySelectorAll("thead th")].map((t) => (t as HTMLElement).innerText.replace(/\s+/g, "")),
          classWidths: (() => {
            const t = (document.querySelector('[data-testid="prop-class"]') as HTMLElement).getBoundingClientRect().width;
            return [...right.querySelectorAll("thead th")].map((th) => Math.round((th.getBoundingClientRect().width / t) * 1000) / 10);
          })(),
          classAlign: [...right.querySelectorAll("thead th")].map(
            (th, i) => `${getComputedStyle(th).textAlign}/${getComputedStyle(right.querySelectorAll("tbody tr:first-child td")[i]).textAlign}`,
          ),
          classText: ((document.querySelector('[data-testid="prop-class"]') as HTMLElement | null) as HTMLElement).innerText.replace(/\s+/g, " "),
          total: (document.querySelector('[data-testid="prop-total-count"]') as HTMLElement | null)?.innerText ?? "",
        };
      });
    const RELS = ["全资企业", "参股", "实际控制企业", "绝对控股企业", "非法人分支机构", "未注册管理机构"];
    const legendOf = (orgId: string, asOf = "2026-11-13") => {
      const m = investorMix(orgId, asOf);
      return m.kind === "ok" ? m.rows.map((r) => `${r.name} ${fmt(r.percent, 2)}%`) : [];
    };
    const sum = (l: string[]) => Math.round(l.reduce((t, x) => t + Number(x.match(/([\d.]+)%$/)![1]), 0) * 100) / 100;
    for (const [w, h] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewport({ width: w, height: h });
      await open(page, "/property-rights/?org=HQ&sub=1&asof=2026-11-13");
      const u = await upper();
      check(
        `出资人构成 · ${w}×${h} · 上半屏左右两个独立卡片，左约 40%：左「出资人构成」、右「企业类型——与国家出资企业关系」，两卡等高`,
        u.titles.join("|") === "出资人构成|企业类型——与国家出资企业关系" && Math.abs(u.leftShare - 40) <= 1.5 && u.sameHeight,
        `左卡占 ${u.leftShare}%`,
      );
      check(
        `出资人构成 · ${w}×${h} · 海油工程总部：海油工程本体的直接出资人按比例降序、两位小数，合计 100.00%；图例完整不截断、不与环图重叠`,
        JSON.stringify(u.legend) === JSON.stringify(legendOf("HQ")) && sum(u.legend) === 100 && u.subject === "海油工程本体 · 数据截至 2026-06-30" && !u.overlap && !u.clipped,
        `${u.legend.join("、")}；合计 ${sum(u.legend)}%`,
      );
      const L = u.layout;
      check(
        `出资人构成 · ${w}×${h} · 环图直径为内容区高度的 78%—87%，环图与图例整体水平居中；图例名称左对齐、比例右对齐，字号不小于 13px`,
        L.ring >= L.boxH * 0.78 && L.ring <= L.boxH * 0.87 && Math.abs(L.sideGap[0] - L.sideGap[1]) <= 4 && L.nameLeft === 1 && L.pctRight === 1 && L.nameGap <= 20 && u.legendFont >= 13,
        `环图直径 ${L.ring}px／内容区高 ${L.boxH}px（${Math.round((L.ring / L.boxH) * 100)}%）；左右留白 ${L.sideGap.join("／")}px；图例字号 ${u.legendFont}px`,
      );
      check(
        `出资人构成 · ${w}×${h} · 环内显示一位小数比例 53.4%、30.8%、13.6%，2.26% 扇区空间不足不显示；文字完整落在所属扇区内、互不重叠，字高不小于 14px`,
        u.labels.map((l) => l.text).join() === "53.4%,30.8%,13.6%" && u.labels.every((l) => l.inside && !l.overlap && l.px >= 14),
        u.labels.map((l) => `${l.text}（${l.inside ? "在扇区内" : "越界"}，${l.px}px）`).join("、"),
      );
    }
    const u = await upper();
    check(
      "出资人构成 · 环图中心留空，环图内只有扇区比例；左侧不再显示全资企业等关系图例",
      u.svgText.length === u.labels.length && u.labels.every((l) => l.inside) && !u.leftText.includes("出资构成") && RELS.every((r) => !u.leftText.includes(r)),
      `环图文字 ${u.svgText.join("、")}`,
    );
    check(
      "出资人构成 · 深色扇区（主蓝）用白字，浅色扇区用深色字",
      u.labels.find((l) => l.sector === "#246BEE")?.fill === "#fff" && u.labels.filter((l) => l.sector === "#6FAEF4").every((l) => l.fill !== "#fff"),
      u.labels.map((l) => `${l.text} ${l.sector}→${l.fill}`).join("、"),
    );
    check(
      "出资人构成 · 扇区使用宝蓝、海洋蓝、青绿、冰蓝配色，最大出资人为宝蓝 #246BEE",
      u.arcs.length === 4 && u.arcs[0].endsWith(":#246BEE"),
      u.arcs.join("、"),
    );
    check(
      "企业类型统计 · 仅 序号｜与国家出资企业关系｜户数｜央企实际出资金额（万元）四列，不含户数占比（含合计行）；2026-11-13 数据不变（6/2/1/2/7/0，合计 18 户）",
      u.heads.join("|") === "序号|与国家出资企业关系|户数|央企实际出资金额（万元）" &&
        !u.classText.includes("%") &&
        u.total === "18" &&
        u.classText.includes("全资企业 6 263,000.00 2 参股 2 19,880.00 3 实际控制企业 1 4,800.00 4 绝对控股企业 2 — 5 非法人分支机构 7 — 6 未注册管理机构 0 0.00 合计 18 —"),
      u.classText,
    );
    check(
      "企业类型统计 · 列宽约 8%／48%／14%／30%；金额列右对齐，其余列居中",
      [8, 48, 14, 30].every((p, i) => Math.abs(u.classWidths[i] - p) <= 1) && u.classAlign.join(",") === "center/center,center/center,center/center,right/right",
      `列宽 ${u.classWidths.join("／")}%；${u.classAlign.join("，")}`,
    );
    const cases: [string, string, (x: Awaited<ReturnType<typeof upper>>) => boolean, string][] = [
      ["ORG-A", "所属单位A：左侧为所属法人A（海油工程本体 100%，整环单色，环内显示 100%），右侧 4 户", (x) => x.subject.startsWith("所属法人A ·") && x.arcs.length === 1 && x.arcs[0].includes(":1:") && x.labels.map((l) => l.text).join() === "100%" && x.labels[0].inside && x.total === "4", ""],
      ["ORG-A1", "下属三级单位A1：左侧为所属法人A1（所属法人A 100%），不并入代管的所属企业A；右侧 2 户", (x) => x.subject.startsWith("所属法人A1 ·") && x.legend.join() === "所属法人A 100.00%" && x.total === "2", ""],
      ["ORG-D", "所属单位D：多出资人（海油工程本体 70.00%、外部股东丁 30.00%），环内显示 70.0%、30.0%", (x) => JSON.stringify(x.legend) === JSON.stringify(legendOf("ORG-D")) && sum(x.legend) === 100 && x.arcs.length === 2 && x.labels.map((l) => l.text).join() === "70.0%,30.0%" && x.labels.every((l) => l.inside && !l.overlap), ""],
      ["ORG-F", "所属单位F：多出资人（海油工程本体 51.00%、外部股东戊 49.00%），环内显示 51.0%、49.0%", (x) => JSON.stringify(x.legend) === JSON.stringify(legendOf("ORG-F")) && sum(x.legend) === 100 && x.labels.map((l) => l.text).join() === "51.0%,49.0%" && x.labels.every((l) => l.inside && !l.overlap), ""],
      ["ORG-OV", "境外分支机构A2（非法人分支机构）：左侧显示「不适用」，不显示 0%", (x) => x.state === "不适用" && x.legend.length === 0 && x.arcs.length === 0 && !x.leftText.includes("0.00%"), ""],
    ];
    for (const [org, name, ok] of cases) {
      await open(page, `/property-rights/?org=${org}&sub=1&asof=2026-11-13`);
      const x = await upper();
      check(`出资人构成 · ${name}`, ok(x), `${x.subject}｜${x.state || x.legend.join("、")}｜环内 ${x.labels.map((l) => l.text).join("、") || "无"}｜右侧合计 ${x.total} 户`);
    }
    await open(page, "/property-rights/?org=HQ&sub=1&asof=2026-03-31");
    const old = await upper();
    await open(page, "/property-rights/?org=HQ&sub=1&asof=2026-07-15");
    const jul = await upper();
    check(
      "出资人构成 · 历史查询日：2026-03-31 无不晚于查询日的出资快照，显示「暂无出资人信息」；2026-07-15 取 06-30 快照",
      old.state === "暂无出资人信息" && old.arcs.length === 0 && !old.leftText.includes("0.00%") && jul.subject.endsWith("数据截至 2026-06-30") && JSON.stringify(jul.legend) === JSON.stringify(legendOf("HQ", "2026-07-15")),
      `03-31 ${old.state}；07-15 ${jul.subject}`,
    );
    await page.click('[data-testid="prop-org"]');
    await page.click('[data-testid="prop-org-ORG-A1"]');
    await new Promise((r) => setTimeout(r, 500));
    const sw = await upper();
    check(
      "出资人构成 · 通过企业名称筛选切换（总部 → A1）后左侧环图随之切换，右侧统计同步为 A1 范围",
      sw.subject.startsWith("所属法人A1 ·") && sw.total === "2",
      `${sw.subject}｜右侧 ${sw.total} 户`,
    );
  }

  /* 产权管理：登记事项表四列、布局、分页、企业切换与历史状态 */
  {
    const all = (orgId: string, asOf: string) => propertyRows(orgId, asOf);
    const pageInfo = () =>
      page.evaluate(() => {
        const table = document.querySelector('[data-testid="prop-matters"]') as HTMLElement;
        const box = table.parentElement as HTMLElement;
        const section = box.parentElement as HTMLElement;
        const pager = [...section.querySelectorAll("button")].at(-1)!.parentElement as HTMLElement;
        const tb = table.getBoundingClientRect();
        const bb = box.getBoundingClientRect();
        const pb = pager.getBoundingClientRect();
        const ths = [...table.querySelectorAll("thead th")] as HTMLElement[];
        const rows = [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => (td as HTMLElement).innerText.trim()));
        const cells = [...table.querySelectorAll("tbody tr:first-child td")] as HTMLElement[];
        const desc = [...table.querySelectorAll('[data-testid="prop-matter-text"]')] as HTMLElement[];
        return {
          heads: ths.map((t) => t.innerText.trim()),
          widths: ths.map((t) => Math.round((t.getBoundingClientRect().width / tb.width) * 1000) / 10),
          align: ths.map((t, i) => `${getComputedStyle(t).textAlign}/${cells[i] ? getComputedStyle(cells[i]).textAlign : ""}`),
          tableVsBox: Math.round(tb.width - bb.width),
          spare: Math.round(bb.bottom - tb.bottom),
          overflow: tb.bottom > bb.bottom + 0.5,
          pagerVisible: pb.top >= 0 && pb.bottom <= window.innerHeight && pb.right <= window.innerWidth,
          pageScroll: document.documentElement.scrollHeight - window.innerHeight,
          rows,
          clamped: desc.some((d) => d.scrollHeight > d.clientHeight + 1 || getComputedStyle(d).webkitLineClamp !== "none" || getComputedStyle(d).textOverflow === "ellipsis"),
          tableButtons: table.querySelectorAll("button, a").length,
          statusClass: [...table.querySelectorAll("tbody td:last-child span")].map((s) => `${s.textContent}:${s.className.match(/bg-\[#[0-9a-f]+\]/)?.[0] ?? ""}`),
          pager: ([...section.querySelectorAll("span")].find((x) => /共 \d+ 条/.test(x.textContent ?? "")) as HTMLElement | undefined)?.innerText.replace(/\s+/g, " ") ?? "",
        };
      });
    const nextPage = async () => {
      const btn = (await page.$$('section:has(> div > [data-testid="prop-matters"]) button')).at(-1);
      if (!btn || (await btn.evaluate((b) => (b as HTMLButtonElement).disabled))) return false;
      await btn.click();
      await new Promise((r) => setTimeout(r, 250));
      return true;
    };
    const FORBID = ["流程发起日期", "流程结束日期", "操作", "查看", "流程发起时间", "流程结束时间", "申请事项描述"];
    for (const [w, h] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewport({ width: w, height: h });
      await open(page, "/property-rights/?org=HQ&sub=1&asof=2026-11-13");
      const first = await pageInfo();
      const seen: string[][] = [];
      const sizes: number[] = [];
      let ok = true;
      const issues: string[] = [];
      let info = first;
      const src = all("HQ", "2026-11-13");
      for (let i = 0; i < 20; i++) {
        seen.push(...info.rows);
        sizes.push(info.rows.length);
        if (info.overflow) (ok = false), issues.push(`第${i + 1}页溢出`);
        if (!info.pagerVisible) (ok = false), issues.push(`第${i + 1}页分页控件不完整`);
        if (info.clamped) (ok = false), issues.push(`第${i + 1}页事项内容被截断`);
        if (info.pageScroll > 0) (ok = false), issues.push(`第${i + 1}页出现整页滚动`);
        const startIdx = seen.length;
        if (startIdx < src.length) {
          const nextH = await page.evaluate((idx) => {
            const m = document.querySelector('table[aria-hidden="true"] tbody') as HTMLElement;
            return m.children[idx].getBoundingClientRect().height;
          }, startIdx);
          if (info.spare >= nextH) (ok = false), issues.push(`第${i + 1}页底部空白 ${info.spare}px 可再放下一条（${Math.round(nextH)}px）`);
        }
        if (!(await nextPage())) break;
        info = await pageInfo();
      }
      const expect = src.map((r) => [orgDisplayName(r.filing.orgId), r.filing.type, r.filing.description, r.status]);
      check(
        `产权登记事项 · ${w}×${h} · 表头仅 企业名称｜登记类型｜事项内容｜流程状态，列宽约 16%／15%／57%／12%，表格占满卡片宽度`,
        first.heads.join("|") === "企业名称|登记类型|事项内容|流程状态" &&
          [16, 15, 57, 12].every((p, i) => Math.abs(first.widths[i] - p) <= 1) &&
          Math.abs(first.tableVsBox) <= 1,
        `列宽 ${first.widths.join("／")}%；表格与卡片宽度差 ${first.tableVsBox}px`,
      );
      check(
        `产权登记事项 · ${w}×${h} · 企业名称、登记类型、流程状态居中，事项内容表头与正文左对齐`,
        first.align.join(",") === "center/center,center/center,left/left,center/center",
        first.align.join("，"),
      );
      check(
        `产权登记事项 · ${w}×${h} · 逐页 ${sizes.join("+")} 条 = 18 条，内容与顺序同数据台账，原文完整不截断；每页不溢出、分页控件完整、底部空白放不下下一条`,
        ok && JSON.stringify(seen) === JSON.stringify(expect) && first.pager.startsWith("共 18 条"),
        issues.join("；") || `${first.pager}；首页底部空白 ${first.spare}px`,
      );
    }
    await page.setViewport({ width: 1440, height: 900 });
    await open(page, "/property-rights/?org=HQ&sub=1&asof=2026-11-13");
    const mainText = await page.$eval("main", (m) => (m as HTMLElement).innerText);
    const st = await pageInfo();
    await page.click('[data-testid="prop-matters"] tbody tr:first-child td:nth-child(3)');
    await page.click('[data-testid="prop-matters"] tbody tr:first-child td:nth-child(1)');
    await new Promise((r) => setTimeout(r, 300));
    const dialogs = await page.$$eval('[role="dialog"]', (d) => d.length);
    check(
      "产权登记事项 · 页面不存在流程发起日期、流程结束日期、操作列及“查看”入口；点击行不弹出详情",
      FORBID.every((t) => !mainText.includes(t)) && st.tableButtons === 0 && dialogs === 0,
      `表格内按钮 ${st.tableButtons} 个，点击后弹窗 ${dialogs} 个`,
    );
    check(
      "产权登记事项 · 流程状态标签保留原配色（办理中 #e7f0ff、完成 #e5f6ec、终止 #eef1f4）",
      st.statusClass.length > 0 &&
        st.statusClass.every((s) => ({ 办理中: "bg-[#e7f0ff]", 完成: "bg-[#e5f6ec]", 终止: "bg-[#eef1f4]" } as Record<string, string>)[s.split(":")[0]] === s.split(":")[1]),
      st.statusClass.join("、"),
    );
    await nextPage();
    await nextPage();
    const before = (await pageInfo()).pager;
    await page.click('[data-testid="prop-org"]');
    await page.click('[data-testid="prop-org-ORG-A"]');
    await new Promise((r) => setTimeout(r, 500));
    const afterOrg = await pageInfo();
    const totalA = await text(page, "prop-total-count");
    check(
      "产权管理 · 切换企业后事项表回到第1页；所属单位A 合计 4 户、事项 5 条",
      /第 3\//.test(before) && /^共 5 条 · 第 1\//.test(afterOrg.pager) && totalA === "4",
      `切换前 ${before}；切换后 ${afterOrg.pager}，合计 ${totalA} 户`,
    );
    await open(page, "/property-rights/?org=ORG-A1&sub=1&asof=2026-11-13");
    const a1 = await page.$eval('[data-testid="prop-class"]', (t) => (t as HTMLElement).innerText.replace(/\s+/g, " "));
    const a1Rows = (await pageInfo()).rows;
    check(
      "产权管理 · 下属三级单位A1：合计 2 户，事项只含本单位（不含上级单位A、兄弟单位A2）",
      (await text(page, "prop-total-count")) === "2" && a1Rows.every((r) => r[0] === "下属三级单位A1") && a1Rows.length === all("ORG-A1", "2026-11-13").length,
      `${a1.slice(0, 60)}…；事项 ${a1Rows.length} 条`,
    );
    await open(page, "/property-rights/?org=ORG-A1&sub=1&asof=2026-06-30");
    const hist = (await pageInfo()).rows.find((r) => r[2].startsWith("因非上市股权转让"));
    check(
      "产权管理 · 历史查询日 2026-06-30：11-20 才完成的事项显示为办理中，06-05 之后才发起的事项不展示",
      hist?.[3] === "办理中" && (await pageInfo()).rows.length === all("ORG-A1", "2026-06-30").length && all("ORG-A1", "2026-06-30").every((r) => r.start <= "2026-06-30"),
      `REG-001 ${hist?.[3]}；事项 ${(await pageInfo()).rows.length} 条`,
    );
  }

  /* 导航与旧地址：五个页面，工程项目管理已下线并跳转综合总览 */
  {
    await page.setViewport({ width: 1440, height: 900 });
    const q = "org=ORG-A&sub=1&asof=2026-10-15";
    await open(page, `/overview/?${q}`);
    const nav = await page.$$eval('nav[aria-label="页面导航"] a', (as) => as.map((a) => (a as HTMLElement).innerText.trim()));
    check("导航 · 顺序为 综合总览｜投资管理｜资金管理｜产权管理｜国际化业务", nav.join("|") === "综合总览|投资管理|资金管理|产权管理|国际化业务", nav.join("｜"));
    const visits: string[] = [];
    let navOk = true;
    for (const [label, path] of [["投资管理", "/investment/"], ["资金管理", "/funds/"], ["产权管理", "/property-rights/"], ["国际化业务", "/international-business/"], ["综合总览", "/overview/"]]) {
      await page.evaluate((l) => [...document.querySelectorAll('nav[aria-label="页面导航"] a')].find((a) => (a as HTMLElement).innerText.trim() === l)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })), label);
      await new Promise((r) => setTimeout(r, 900));
      const u = new URL(page.url());
      const sp = u.searchParams;
      const active = await page.$eval('nav[aria-label="页面导航"] a[aria-current="page"]', (a) => (a as HTMLElement).innerText.trim()).catch(() => "");
      const ok = u.pathname.endsWith(path) && sp.get("org") === "ORG-A" && sp.get("asof") === "2026-10-15" && active === label;
      if (!ok) navOk = false;
      visits.push(`${label}→${u.pathname.replace(/.*\/v23/, "")}?${sp.toString()}（当前项 ${active}）`);
    }
    check("导航 · 依次点击五个页面，地址正确、当前项高亮、保留管理组织与日期", navOk, visits.join("；"));
    await open(page, `/engineering-projects/?${q}`);
    await new Promise((r) => setTimeout(r, 800));
    const red = new URL(page.url());
    check(
      "旧地址 · /engineering-projects/ 带参数访问时跳转到综合总览并保留查询条件",
      red.pathname.endsWith("/overview/") && red.searchParams.get("org") === "ORG-A" && red.searchParams.get("asof") === "2026-10-15" && !!(await page.$('[data-testid="ov-prop"]')),
      `${red.pathname}?${red.searchParams.toString()}`,
    );
    await open(page, "/engineering-projects/");
    await new Promise((r) => setTimeout(r, 800));
    check("旧地址 · /engineering-projects/ 无参数访问时跳转到综合总览", new URL(page.url()).pathname.endsWith("/overview/"), page.url());
    const links: string[] = [];
    for (const path of ["/overview/", "/investment/", "/funds/", "/property-rights/", "/international-business/"]) {
      await open(page, `${path}?org=HQ&sub=1&asof=2026-11-13`);
      links.push(...(await page.$$eval("a", (as) => as.map((a) => a.getAttribute("href") ?? "").filter((h) => h.includes("engineering")))));
      links.push(...(await page.evaluate(() => (document.body.innerText.includes("工程项目管理") ? ["正文含“工程项目管理”"] : []))));
    }
    check("旧地址 · 五个页面不再有指向工程项目管理的链接或入口", links.length === 0, links.join("、") || "无");
  }

  /* 说明性文字：五个页面、下钻、弹窗、抽屉均不显示 */
  {
    const REMOVED = [
      "数据说明", "只读展示", "另注明者除外", "合成数据", "合成示例", "合成补充", "资金单据口径", "限额配置", "按资金单据统计",
      "缺少应付日期", "未计入逾期", "当前期间仅包含", "内部划转不计入", "银行资金流水", "报表期", "余额日期", "财务报表期",
      "海工整体", "未年化", "· 数据日期", "当前组织：", "图表只含", "未折算", "只含已折算", "原币单位，不折成万元", "· 限额", "· 累计", "· 期末",
      "分支机构不对应独立报告主体", "未取得所选日应付台账", "按台账日", "相关行与合计显示",
    ];
    const views = [
      "/overview/?org=HQ&sub=1&asof=2026-11-13",
      "/overview/?org=ORG-B1&sub=0&asof=2026-10-15",
      "/overview/?org=HQ&sub=1&asof=2026-01-15",
      "/investment/?org=HQ&sub=1&asof=2026-11-13",
      "/property-rights/?org=HQ&sub=1&asof=2026-11-13",
      "/international-business/?org=HQ&sub=1&asof=2026-11-13",
      "/international-business/?org=HQ&sub=1&asof=2026-11-13&itab=cost",
      ...["", "&ftab=flow", "&ftab=flow&fspan=month", "&ftab=flow&fspan=month&fflow=self:HQ", "&ftab=due", "&fdim=ccy&fkey=其他", "&fmetric=roe", "&fmetric=balance", "&felim=1", "&felim=1&ffocus=ORG-A"].map(
        (v) => `/funds/?org=HQ&sub=1&asof=2026-11-13${v}`,
      ),
      ...["", "&ftab=flow", "&ftab=due", "&fmetric=roe", "&felim=1"].map((v) => `/funds/?org=ORG-B1&sub=0&asof=2026-10-15${v}`),
      ...["&ftab=due", "&fmetric=roe", "&felim=1"].map((v) => `/funds/?org=HQ&sub=1&asof=2026-01-15${v}`),
      "/funds/?org=HQ&sub=1&asof=2026-03-31&ftab=due",
    ];
    const hits: string[] = [];
    for (const v of views) {
      await open(page, v);
      const h = await page.evaluate((words) => {
        const t = document.body.innerText;
        const titles = [...document.querySelectorAll("[title]")].map((e) => e.getAttribute("title") ?? "").join("\n");
        return (words as string[]).filter((w) => t.includes(w) || titles.includes(w));
      }, REMOVED);
      if (h.length) hits.push(`${v}：${h.join("、")}`);
    }
    const noFooter = await page.$("footer");
    check(`说明性文字 · ${views.length} 个页面状态（含下钻、抽屉）均不含已删除说明文字，页面无底部说明栏`, hits.length === 0 && !noFooter, hits.join("；") || `${views.length} 个状态`);
    await open(page, "/investment/?org=HQ&sub=1&asof=2026-11-13");
    await page.click('[data-testid="inv-kpis"] button:nth-child(4)');
    await new Promise((r) => setTimeout(r, 400));
    const drawer = await page.$eval('[role="dialog"]', (d) => (d as HTMLElement).innerText).catch(() => "");
    check("说明性文字 · 投资下钻抽屉保留指标、单位与返回上一级，无已删除说明文字", drawer.includes("年度计划执行率") && drawer.includes("万元") && REMOVED.every((w) => !drawer.includes(w)), drawer.split("\n").slice(0, 3).join(" "));
    const units: string[] = [];
    for (const [v, sel, unit] of [
      ["/funds/?org=HQ&sub=1&asof=2026-11-13", '[data-testid="fund-conc-parts"]', "万元"],
      ["/funds/?org=HQ&sub=1&asof=2026-11-13", '[data-testid="fund-m-bal"]', "万元"],
      ["/funds/?org=HQ&sub=1&asof=2026-11-13", '[data-testid="fund-account-table"] thead', "万元"],
      ["/funds/?org=HQ&sub=1&asof=2026-11-13&felim=1", '[data-testid="fund-elim"]', "金额单位：万元"],
      ["/overview/?org=HQ&sub=1&asof=2026-11-13", '[data-testid="ov-invest"]', "金额单位：万元"],
      ["/overview/?org=HQ&sub=1&asof=2026-11-13", '[data-testid="ov-intl"]', "单位：万元"],
      ["/property-rights/?org=HQ&sub=1&asof=2026-11-13", '[data-testid="prop-class"] thead', "万元"],
    ] as const) {
      await open(page, v);
      const t = await page.$eval(sel, (el) => (el as HTMLElement).innerText).catch(() => "");
      if (!t.includes(unit)) units.push(`${sel} 缺 ${unit}`);
    }
    check("说明性文字 · 删除页脚后金额单位仍在指标、表头或图表上", units.length === 0, units.join("；") || "7 处单位均在");
  }

  /* 综合总览右下角：产权管理 · 出资人构成，与产权管理页同一取数与配色 */
  {
    const read = (root: string) =>
      page.evaluate((r) => {
        const box = document.querySelector(r) as HTMLElement | null;
        if (!box) return null;
        const legend = [...box.querySelectorAll('ul[data-testid$="-legend"] li')].map((li) => (li as HTMLElement).innerText.replace(/\s+/g, " ").trim());
        const arcs = [...box.querySelectorAll("path[data-investor]")].map((p) => `${p.getAttribute("data-investor")}:${p.getAttribute("fill")}`);
        const labels = [...box.querySelectorAll('text[data-testid$="-label"]')].map((t) => t.textContent);
        const state = (box.querySelector('text[data-testid$="-state"]') as SVGTextElement | null)?.textContent ?? "";
        const svgTexts = [...box.querySelectorAll("svg text")].length;
        return { legend, arcs, labels, state, svgTexts };
      }, root);
    const scopes = ["HQ", "ORG-A", "ORG-A1", "ORG-D", "ORG-F", "ORG-OV", "ORG-B1", "ORG-E"];
    const lines: string[] = [];
    let same = true;
    for (const asof of ["2026-11-13", "2026-07-15", "2026-03-31"]) {
      for (const org of scopes) {
        await open(page, `/overview/?org=${org}&sub=1&asof=${asof}`);
        const ov = await read('[data-testid="ov-prop"]');
        await open(page, `/overview/?org=${org}&sub=0&asof=${asof}`);
        const ovSelf = await read('[data-testid="ov-prop"]');
        await open(page, `/property-rights/?org=${org}&sub=1&asof=${asof}`);
        const pp = await read('[data-testid="prop-investors"]');
        const ok = !!ov && JSON.stringify(ov) === JSON.stringify(pp) && JSON.stringify(ovSelf) === JSON.stringify(ov);
        if (!ok) same = false;
        lines.push(`${asof} ${org}：${ov?.state || ov?.legend.join("、")}${ok ? "" : ` ≠ 产权页 ${pp?.state || pp?.legend.join("、")}`}`);
      }
    }
    check("总览产权管理 · 8 个组织 × 3 个查询日：图例、扇区配色、环内标签、无数据状态与产权管理页完全一致；含下级与仅本级相同（不汇总下级）", same, lines.join("\n    "));
    await open(page, "/overview/?org=HQ&sub=1&asof=2026-11-13");
    const hq = await read('[data-testid="ov-prop"]');
    check(
      "总览产权管理 · 海油工程总部：国家出资企业（集团公司）53.38%、社会公众股东（合计）30.79%、境内外机构投资者（合计）13.57%、集团所属企业甲 2.26%；环内 53.4%、30.8%、13.6%，2.26% 只在图例",
      hq?.legend.join("|") === "国家出资企业（集团公司） 53.38%|社会公众股东（合计） 30.79%|境内外机构投资者（合计） 13.57%|集团所属企业甲 2.26%" &&
        hq?.labels.join() === "53.4%,30.8%,13.6%" && hq?.svgTexts === 3,
      `${hq?.legend.join("、")}；环内 ${hq?.labels.join("、")}`,
    );
    const card = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="ov-prop"]') as HTMLElement;
      const body = c.querySelector('[data-testid="ov-prop-investor-donut"]') as HTMLElement;
      const svg = body.querySelector("svg")!.getBoundingClientRect();
      const lg = body.querySelector("ul")!.getBoundingClientRect();
      const bb = body.getBoundingClientRect();
      const ring = Math.min(svg.width, svg.height) * (184 / 188);
      const ringLeft = svg.left + (svg.width - ring) / 2;
      const grid = document.querySelector('[data-testid="overview-page"]')!.getBoundingClientRect();
      const cb = c.getBoundingClientRect();
      return {
        text: c.innerText.split("\n").map((x) => x.trim()).filter(Boolean),
        leftOfLegend: svg.right <= lg.left,
        gaps: [Math.round(ringLeft - bb.left), Math.round(bb.right - lg.right)],
        legendFont: parseFloat(getComputedStyle(body.querySelector("ul")!).fontSize),
        bottomRight: Math.abs(cb.right - grid.right) < 2 && Math.abs(cb.bottom - grid.bottom) < 2,
        href: (c.querySelector("a") as HTMLAnchorElement).getAttribute("href") ?? "",
      };
    });
    check(
      "总览产权管理 · 位于右下角，只含模块标题、图表标题、环图、出资人名称与比例和“查看 →”；环图在左、图例在右，整体居中",
      card.bottomRight && card.text.join("|") === "产权管理|查看|出资人构成|53.4%|30.8%|13.6%|国家出资企业（集团公司）|53.38%|社会公众股东（合计）|30.79%|境内外机构投资者（合计）|13.57%|集团所属企业甲|2.26%" && card.leftOfLegend && Math.abs(card.gaps[0] - card.gaps[1]) <= 4,
      `${card.text.join("｜")}；左右留白 ${card.gaps.join("／")}px`,
    );
    await open(page, "/property-rights/?org=HQ&sub=1&asof=2026-11-13");
    const propFont = await page.$eval('[data-testid="prop-investor-legend"]', (u) => parseFloat(getComputedStyle(u).fontSize));
    check("总览产权管理 · 图例字号大于产权管理页", card.legendFont > propFont, `总览 ${card.legendFont}px，产权页 ${propFont}px`);
    await open(page, "/overview/?org=ORG-D&sub=0&asof=2026-07-15");
    await page.evaluate(() => (document.querySelector('[data-testid="ov-prop"] a') as HTMLElement).click());
    await new Promise((r) => setTimeout(r, 900));
    const to = new URL(page.url());
    check(
      "总览产权管理 · “查看 →”进入产权管理页并带入当前企业与查询日期",
      to.pathname.endsWith("/property-rights/") && to.searchParams.get("org") === "ORG-D" && to.searchParams.get("asof") === "2026-07-15" && (await text(page, "prop-org")) === orgDisplayName("ORG-D"),
      `${to.pathname}?${to.searchParams.toString()}`,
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
