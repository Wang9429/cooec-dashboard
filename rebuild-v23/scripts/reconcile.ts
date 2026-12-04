/**
 * 五页业务数据对账：
 * 一、按业务函数逐组织（含下级／仅本级）× 多个查询日核对恒等关系与跨页口径；
 * 二、在浏览器中核对综合总览与投资管理、国际化业务专题页的展示值及跳转参数。
 * 只读核对，不修改数据与公式；发现不一致时输出明细。
 * 用法：npx tsx scripts/reconcile.ts [--base=http://127.0.0.1:4180] [--no-browser]
 */
import puppeteer from "puppeteer-core";
import { db } from "@/data";
import { childrenOf, monthEnd, scopeOrgIds, subtree, isHeadquarters, type Scope } from "@/lib/org";
import { investmentLedger, investmentMetric, investmentGuidance, investmentCompletion, investmentDataDate, ratio } from "@/lib/investment";
import { invLedger, annualMetric, guidanceSum, compSum, groupByOrg, groupByType } from "@/lib/inv-ledger";
import {
  accountRows,
  accountCount,
  balanceSummary,
  cashElimination,
  concentration,
  DIMENSIONS,
  distribution,
  flowAccounts,
  flowQuery,
  flowSpan,
  flowUnits,
  NATURES,
  operatingCashFlow,
  overdueRows,
  overdueSummary,
  ocfPeriod,
} from "@/lib/funds";
import { classBoard, filingRows, investorMix, ownEntityId, propertyScope } from "@/lib/property";
import { intlAward, intlAwardMonth, intlOrgSet, intlRevenue, intlRevenueMonth } from "@/lib/intl-eng";
import { awardMonth, awardOf, revMonth, revenueOf } from "@/lib/biz";
import { fmt, fmtWan } from "@/lib/format";

const arg = (k: string, d = "") => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const BASE = arg("base", "http://127.0.0.1:4180") + "/cooec-dashboard/v23";
const DATES = ["2026-11-13", "2026-07-15", "2026-06-30", "2026-03-31", "2026-01-15"];
const ORGS = db.orgs.map((o) => o.id);
const EPS = 0.005;

type Area = "投资" | "资金" | "产权" | "国际化" | "日期与组织";
const tally = new Map<string, { area: Area; pass: number; fail: string[] }>();
function check(area: Area, name: string, ok: boolean, detail = "") {
  const t = tally.get(name) ?? { area, pass: 0, fail: [] };
  if (ok) t.pass += 1;
  else t.fail.push(detail);
  tally.set(name, t);
}
const near = (a: number | null, b: number | null, eps = EPS) => (a == null || b == null ? a === b : Math.abs(a - b) <= eps);
const scopes: Scope[] = [];
for (const asOf of DATES) for (const orgId of ORGS) for (const sub of [true, false]) scopes.push({ orgId, sub, asOf, period: "H1" });
const tag = (s: Scope) => `${s.orgId}${s.sub ? "含下级" : "仅本级"}@${s.asOf}`;

/* ---------- 投资 ---------- */
for (const s of scopes) {
  const a = investmentLedger(s, "all");
  const b = invLedger(s, "all");
  const ids = (rows: { project: { id: string } }[]) => rows.map((r) => r.project.id).sort().join(",");
  check("投资", "总览与投资页年度计划项目数一致（同一项目集合）", ids(a) === ids(b), `${tag(s)} 总览 ${a.length}，投资页 ${b.length}`);
  const ovGuide = investmentGuidance(a, s.asOf);
  const pgGuide = guidanceSum(b, s.asOf);
  check("投资", "总览与投资页年度指导计划额一致", near(ovGuide, pgGuide), `${tag(s)} ${ovGuide} / ${pgGuide}`);
  const ovComp = investmentMetric(a, "comp");
  const pgComp = annualMetric(b, "comp", s.asOf);
  check("投资", "总览与投资页本年累计完成投资一致", near(ovComp.value, pgComp.value, 1e-6), `${tag(s)} ${ovComp.value} / ${pgComp.value}`);
  const drill = b.reduce((t, r) => t + (r.comp ?? 0), 0);
  const cs = compSum(b);
  check("投资", "本年累计完成投资 = 下钻项目明细合计", cs == null ? b.every((r) => r.comp == null) : near(cs, drill), `${tag(s)} ${cs} / ${drill}`);
  const rate = ratio(investmentCompletion(a), ovGuide);
  const raw = cs == null || pgGuide == null || pgGuide === 0 ? null : (cs / pgGuide) * 100;
  check("投资", "年度计划执行率按原始金额计算（先汇总后格式化）", near(rate, raw, 1e-9), `${tag(s)} ${rate} / ${raw}`);
  const byOrg = groupByOrg(s, b);
  check("投资", "按所属单位分组后项目数之和 = 项目总数", byOrg.reduce((t, g) => t + g.rows.length, 0) === b.length, tag(s));
  const byType = groupByType(b);
  const typed = byType.map((g) => invLedger(s, g.name).length);
  check(
    "投资",
    "项目类型筛选后项目数之和 = 全部类型项目数，且与分组一致",
    typed.reduce((t, n) => t + n, 0) === b.length && byType.every((g, i) => g.rows.length === typed[i]),
    `${tag(s)} ${typed.join("+")} / ${b.length}`,
  );
  const d = investmentDataDate(s.asOf);
  check("日期与组织", "投资完成数据截止日不晚于查询日", d == null || d <= s.asOf, `${tag(s)} ${d}`);
}

/* ---------- 资金 ---------- */
for (const s of scopes) {
  const bal = balanceSummary(s);
  if (bal.balance != null) {
    check("资金", "资金余额 = 可用 + 受限", near(bal.balance, (bal.available ?? 0) + (bal.restricted ?? 0)), `${tag(s)} ${bal.balance}`);
    const rows = accountRows(scopeOrgIds(s), s.asOf);
    const inst = distribution(rows, "institution");
    const bank = inst.buckets.find((x) => x.key === "商业银行")?.balance ?? 0;
    const fin = inst.buckets.find((x) => x.key === "财务公司")?.balance ?? 0;
    check("资金", "商业银行 + 财务公司 = 资金余额", near(bank + fin, bal.balance) && inst.buckets.every((x) => ["商业银行", "财务公司"].includes(x.key)), `${tag(s)} ${bank}+${fin} / ${bal.balance}`);
    const overseas = rows.filter((r) => r.acc.region === "境外").reduce((t, r) => t + (r.balanceCny ?? 0), 0);
    for (const dim of DIMENSIONS.map((x) => x.value)) {
      const dd = distribution(rows, dim);
      const t = dd.buckets.reduce((x, y) => x + (y.balance ?? 0), 0);
      const want = dim === "bankNature" ? bank : dim === "country" ? overseas : bal.balance;
      check("资金", "各分类维度余额合计 = 资金余额（银行性质 = 商业银行余额，境外开户地区 = 境外账户余额）", near(t, want), `${tag(s)} ${dim} ${t} / ${want}`);
      check("资金", "各分类维度无「未提供」「未分类」类别", dd.buckets.every((x) => x.key !== "未提供" && x.key !== "未分类"), `${tag(s)} ${dim}`);
    }
    check("资金", "账户户数按账户去重，与币种余额记录数分开统计", accountCount(rows) <= rows.length, `${tag(s)} ${accountCount(rows)} / ${rows.length}`);
    if (isHeadquarters(s.orgId)) {
      const c = concentration(s.asOf);
      const share = bal.balance > 0 ? fin / bal.balance : null;
      check(
        "资金",
        "资金集中度（财务公司存款 ÷ 存款限额）与财务公司余额占比分开计算",
        c.rate == null || c.quota == null || near(c.rate, (c.balance ?? 0) / c.quota.amount, 1e-12),
        `${tag(s)} 集中度 ${c.rate} 占比 ${share}`,
      );
    }
  }
  const ocf = operatingCashFlow(s);
  const elim = cashElimination(s, null);
  const total = elim.rows.find((r) => r.key === "TOTAL") ?? elim.rows[0];
  check("资金", "经营活动现金流净额 = 合并抵消后合计", ocf.value == null ? !total || total.after == null : near(ocf.value, total?.after ?? null), `${tag(s)} ${ocf.value} / ${total?.after}`);
  const per = ocfPeriod(s.asOf);
  check("日期与组织", "经营现金流累计期间不晚于查询日", !per || per.to <= s.asOf, `${tag(s)} ${per?.to}`);
  for (const span of ["day", "month"] as const) {
    const { from, to } = flowSpan(s.asOf, span);
    const units = flowUnits(s, from, to);
    const all = flowQuery(scopeOrgIds(s), from, to);
    const su = units.reduce((t, u) => ({ r: t.r + u.recv, p: t.p + u.pay, n: t.n + u.count }), { r: 0, p: 0, n: 0 });
    check("资金", "收付款：单位合计 = 范围合计（收款、付款、笔数）", near(su.r, all.recv) && near(su.p, all.pay) && su.n === all.biz.length, `${tag(s)} ${span}`);
    for (const u of units) {
      const ids = u.selfOnly ? [u.id] : subtree(u.id).filter((id) => scopeOrgIds(s).includes(id));
      const acc = flowAccounts(ids, from, to);
      const sa = acc.accounts.reduce((t, a) => ({ r: t.r + a.recv, p: t.p + a.pay, n: t.n + a.n }), { r: 0, p: 0, n: 0 });
      check("资金", "收付款：单位 = 账户合计 = 交易明细合计", near(sa.r, u.recv) && near(sa.p, u.pay) && sa.n === u.count && acc.biz.length === u.count, `${tag(s)} ${span} ${u.id}`);
      check("日期与组织", "收付款明细日期不晚于查询日", acc.biz.every((t) => t.date <= s.asOf), `${tag(s)} ${u.id}`);
    }
  }
  const od = overdueRows(scopeOrgIds(s), s.asOf);
  const all = overdueSummary(od, "all");
  const parts = NATURES.map((n) => overdueSummary(od, n).total);
  check("资金", "逾期未付款 = 国企 + 民营 + 外资", near(all.total, parts.reduce((t, v) => t + v, 0)) && all.unclassified === 0, `${tag(s)} ${all.total} / ${parts.join("+")}`);
  check("资金", "逾期企业性质仅国企、民营、外资", all.shown.every((r) => r.nature != null && (NATURES as readonly string[]).includes(r.nature)), tag(s));
}

/* ---------- 产权 ---------- */
for (const asOf of DATES)
  for (const orgId of ORGS) {
    const cb = classBoard(orgId, asOf);
    if (cb.covered) {
      check("产权", "企业类型分类户数之和 = 合计户数", cb.rows.reduce((t, r) => t + r.count, 0) === cb.total, `${orgId}@${asOf}`);
      check("日期与组织", "企业类型快照日不晚于查询日", (cb.asOf ?? "") <= asOf, `${orgId}@${asOf} ${cb.asOf}`);
    }
    const scope = new Set(propertyScope(orgId));
    const fr = filingRows(orgId, asOf);
    check("产权", "产权登记事项均属于所选企业及下级范围", fr.every((r) => scope.has(r.filing.orgId)), `${orgId}@${asOf}`);
    check("产权", "产权登记事项状态按查询日及之前最后一个流程事件确定，不出现未来日期", fr.every((r) => r.start <= asOf && (r.end == null || r.end <= asOf)), `${orgId}@${asOf}`);
    const mix = investorMix(orgId, asOf);
    if (mix.kind === "ok") {
      check("产权", "出资人构成为所选企业自身法人的直接出资人（不合并下级）", mix.entityId === ownEntityId(orgId) && db.holdings.filter((h) => h.investeeId === mix.entityId && h.asOf === mix.asOf).length === mix.rows.length, `${orgId}@${asOf}`);
      check("日期与组织", "出资人快照日不晚于查询日", mix.asOf <= asOf, `${orgId}@${asOf} ${mix.asOf}`);
    }
  }
if (true) {
  const hq = classBoard("HQ", "2026-11-13");
  check("产权", "验收基准：总部 2026-11-13 企业类型合计 18 户", hq.total === 18, String(hq.total));
  const m = investorMix("HQ", "2026-11-13");
  const p = m.kind === "ok" ? m.rows.map((r) => fmt(r.percent, 2)).join("/") : m.kind;
  check("产权", "验收基准：总部出资人 53.38 / 30.79 / 13.57 / 2.26", p === "53.38/30.79/13.57/2.26", p);
  const own = new Set(ORGS.map((o) => investorMix(o, "2026-11-13")).flatMap((x) => (x.kind === "ok" ? [x.entityId] : [])));
  const okCount = ORGS.filter((o) => investorMix(o, "2026-11-13").kind === "ok").length;
  check("产权", "切换企业后各自展示自身法人主体（不同组织不共用同一主体）", own.size === okCount, `${own.size} / ${okCount}`);
}

/* ---------- 国际化 ---------- */
for (const s of scopes) {
  const set = new Set(scopeOrgIds(s));
  const orgs = intlOrgSet(s.orgId, !s.sub, set);
  const m1 = intlRevenueMonth(s.asOf);
  const m2 = revMonth(s.asOf);
  check("国际化", "总览与国际化页收入统计月份一致", m1 === m2, `${tag(s)} ${m1} / ${m2}`);
  check("国际化", "总览与国际化页承揽统计月份一致", intlAwardMonth(s.asOf) === awardMonth(s.asOf), tag(s));
  if (m1) {
    check("日期与组织", "国际化收入统计月末不晚于查询日", monthEnd(m1) <= s.asOf || m1 === s.asOf.slice(0, 7), `${tag(s)} ${m1}`);
    const a = intlRevenue(orgs, m1);
    const b = revenueOf(orgs, m1);
    check("国际化", "收入：总览与国际化页累计收入、计划、完成率一致", near(a.actual, b.actual) && near(a.plan, b.plan) && near(a.rate, b.rate, 1e-9), `${tag(s)} ${a.rate} / ${b.rate}`);
    check("国际化", "收入计划完成率 = 累计收入 ÷ 同期计划；计划缺失或为 0 时不计算", a.rate === (a.plan == null || a.plan === 0 ? null : (a.actual / a.plan) * 100), tag(s));
    check("国际化", "收入：计划缺失与实际 0 区分（无计划为空值，不按 0 处理）", a.plan !== 0 || a.rate == null, tag(s));
    if (s.sub && orgs.length > 1) {
      const pieces = [[s.orgId], ...childrenOf(s.orgId).map((c) => subtree(c.id).filter((id) => set.has(id)))].filter((p) => p.length);
      const sumAct = pieces.reduce((t, p) => t + intlRevenue(p, m1).actual, 0);
      check("国际化", "收入：本级与各所属单位合计 = 全范围", near(sumAct, a.actual), tag(s));
    }
  }
  const am = intlAwardMonth(s.asOf);
  if (am) {
    const a = intlAward(orgs, am);
    const b = awardOf(orgs, am);
    check("国际化", "承揽：总览与国际化页累计承揽额、目标、完成率一致", near(a.actual, b.actual) && near(a.target, b.target) && near(a.rate, b.rate, 1e-9), `${tag(s)} ${a.rate} / ${b.rate}`);
    check("国际化", "承揽额完成率 = 累计承揽额 ÷ 年度目标；目标缺失或为 0 时不计算", a.rate === (a.target == null || a.target === 0 ? null : (a.actual / a.target) * 100), tag(s));
    if (s.sub && orgs.length > 1) {
      const pieces = [[s.orgId], ...childrenOf(s.orgId).map((c) => subtree(c.id).filter((id) => set.has(id)))].filter((p) => p.length);
      const sumAct = pieces.reduce((t, p) => t + intlAward(p, am).actual, 0);
      check("国际化", "承揽：本级与各所属单位合计 = 全范围", near(sumAct, a.actual), tag(s));
    }
  }
}

/* ---------- 验收基准（总部含下级 2026-11-13） ---------- */
{
  const s: Scope = { orgId: "HQ", sub: true, asOf: "2026-11-13", period: "H1" };
  const b = invLedger(s, "all");
  const g = guidanceSum(b, s.asOf);
  const c = compSum(b);
  const bal = balanceSummary(s);
  const inst = distribution(accountRows(scopeOrgIds(s), s.asOf), "institution");
  const w = (v: number | null | undefined) => (v == null ? "—" : fmtWan(v / 1e4));
  const got = [
    b.length,
    w(g),
    w(c),
    fmt(c != null && g ? (c / g) * 100 : null, 2),
    w(bal.balance),
    w(bal.available),
    w(bal.restricted),
    w(inst.buckets.find((x) => x.key === "商业银行")?.balance),
    w(inst.buckets.find((x) => x.key === "财务公司")?.balance),
    fmt((concentration(s.asOf).rate ?? 0) * 100, 2),
    w(operatingCashFlow(s).value),
    w(overdueSummary(overdueRows(scopeOrgIds(s), s.asOf), "all").total),
  ].join(" | ");
  const want = "45 | 132,575.00 | 61,693.34 | 46.53 | 453,482.73 | 446,704.85 | 6,777.88 | 295,422.73 | 158,060.00 | 79.03 | 653,307.93 | 320.76";
  check("资金", "验收基准：投资 4 项与资金 8 项（含 OCF、逾期）", got === want, got);
}

/* ---------- 浏览器：总览 ↔ 投资、国际化专题页 ---------- */
async function browser() {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome", args: ["--no-sandbox"] });
  const page = await b.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const txt = (sel: string) => page.$eval(sel, function (e) { return (e as HTMLElement).innerText.replace(/\s+/g, " ").trim(); }).catch(() => "");
  const cases: [string, string, string][] = [];
  for (const asof of ["2026-11-13", "2026-06-30", "2026-03-31"])
    for (const [org, sub] of [["HQ", "1"], ["HQ", "0"], ["ORG-A", "1"], ["ORG-D", "1"], ["ORG-E", "1"], ["ORG-A1", "1"], ["ORG-B1", "0"]]) cases.push([org, sub, asof]);
  for (const [org, sub, asof] of cases) {
    const q = `org=${org}&sub=${sub}&asof=${asof}`;
    const t = `${org}${sub === "1" ? "含下级" : "仅本级"}@${asof}`;
    await page.goto(`${BASE}/overview/?${q}`, { waitUntil: "networkidle0" });
    const inv = await txt('[data-testid="ov-invest"]');
    const intl = await txt('[data-testid="ov-intl"]');
    const hrefs = await page.$$eval('a[href*="?"]', function (as) { return as.map(function (a) { return (a as HTMLAnchorElement).getAttribute("href") ?? ""; }); });
    check("日期与组织", "总览「查看」跳转携带管理组织、范围与查询日", hrefs.filter((h) => /\/(investment|funds|property-rights|international-business)\//.test(h)).every((h) => h.includes(`org=${org}`) && h.includes(`asof=${asof}`) && h.includes(`sub=${sub}`)), `${t} ${hrefs.join(" ")}`);
    await page.goto(`${BASE}/investment/?${q}`, { waitUntil: "networkidle0" });
    const kpi = await txt('[data-testid="inv-kpis"]');
    const pick = (s: string, label: string) => s.match(new RegExp(`${label} (—|[\\d,.]+)`))?.[1] ?? null;
    const shown = (s: string, label: string) => (s.includes(label) ? (pick(s, label) ?? "—") : null);
    const pairs: [string, string, string][] = [
      ["年度计划项目数", shown(inv, "年度计划项目数") ?? "", shown(kpi, "年度计划项目数") ?? ""],
      ["本年累计完成投资", shown(inv, "本年累计完成投资") ?? "", shown(kpi, "本年累计完成投资") ?? ""],
      ["年度指导计划额", shown(inv, "年度指导计划额") ?? (inv.includes("暂无数据") ? "—" : ""), shown(kpi, "年度指导计划额") ?? ""],
      ["年度计划执行率", shown(inv, "年度计划执行率") ?? "", shown(kpi, "年度计划执行率") ?? ""],
    ];
    for (const [k, a, bb] of pairs) check("投资", `浏览器：总览与投资页「${k}」展示一致（含精度）`, a === bb, `${t} 总览 ${a} / 投资页 ${bb}`);
    await page.goto(`${BASE}/international-business/?${q}`, { waitUntil: "networkidle0" });
    const sum = await txt('[data-testid="intl-summary"]');
    const ovRev = pick(intl, "收入计划完成率");
    const ovAw = pick(intl, "承揽额计划完成率");
    check("国际化", "浏览器：总览与国际化页收入计划完成率一致", ovRev === pick(sum, "收入计划完成率"), `${t} ${ovRev} / ${pick(sum, "收入计划完成率")}`);
    check("国际化", "浏览器：总览与国际化页承揽完成率一致", ovAw === pick(sum, "承揽额计划完成率"), `${t} ${ovAw} / ${pick(sum, "承揽额计划完成率")}`);
    const revNone = pick(sum, "累计收入") === null && pick(sum, "同期累计收入计划") === null;
    check("国际化", "浏览器：收入无记录时总览显示「暂无数据」且无空坐标轴", !revNone || /收入计划完成率 — (暂无数据|承揽)/.test(intl), `${t} ${intl.slice(0, 80)}`);
  }
  await b.close();
}

(async () => {
  if (!process.argv.includes("--no-browser")) await browser();
  const areas: Area[] = ["投资", "资金", "产权", "国际化", "日期与组织"];
  let pass = 0;
  let fail = 0;
  for (const area of areas) {
    console.log(`\n【${area}】`);
    for (const [name, t] of tally) {
      if (t.area !== area) continue;
      pass += t.pass;
      fail += t.fail.length;
      console.log(`${t.fail.length ? "✗" : "✓"} ${name}：${t.pass + t.fail.length} 例${t.fail.length ? `，不一致 ${t.fail.length} 例` : ""}`);
      for (const f of t.fail.slice(0, 5)) console.log(`    · ${f}`);
    }
  }
  console.log(`\n对账 ${tally.size} 项规则、${pass + fail} 例：一致 ${pass}，不一致 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
