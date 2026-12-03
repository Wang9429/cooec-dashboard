/**
 * 口径校验：直接调用页面使用的查询函数，核对本轮七项要求中的勾稽关系。
 * 用法：npm run validate（失败时退出码为 1）。
 */
import { db, patchAccount, resolveSuppliers } from "@/data";
import type { Account, NatureCode } from "@/data/types";
import { propertySeed } from "@/data/seed";
import {
  CCY_BUCKETS,
  DIMENSIONS,
  MISSING_KEYS,
  NATURES,
  accountCount,
  accountRows,
  accountUsage,
  missingDueText,
  reportMetric,
  balanceSummary,
  bucketKey,
  cashElimination,
  ccyLabel,
  counterpartyClass,
  defaultOcfContext,
  concentration,
  concentrationOf,
  distribution,
  effectiveQuota,
  financeCompanyBalance,
  fundDocOf,
  ocfOf,
  ocfPeriod,
  operatingCashFlow,
  overdueRows,
  overdueSummary,
  payableCoverage,
  txCny,
  unitCoverage,
  type OcfContext,
} from "@/lib/funds";
import { childrenOf, reportScope, scopeOrgIds, subtree, type Scope } from "@/lib/org";
import { classBoard, filingRows, investorMix, paginate, propertyScope, type InvestorMix } from "@/lib/property";

const results: { ok: boolean; name: string; detail: string }[] = [];
const near = (a: number | null | undefined, b: number | null | undefined, eps = 0.005) =>
  a != null && b != null && Math.abs(a - b) <= eps;
const wan = (v: number | null | undefined) => (v == null ? "—" : (v / 1e4).toFixed(2));
function check(name: string, ok: boolean, detail = "") {
  results.push({ ok, name, detail });
}

const DATE = "2026-11-13";
const EARLY = "2026-07-15";
const scope = (orgId: string, sub: boolean, asOf = DATE): Scope => ({ orgId, sub, period: "H1", asOf });
const SCOPES: [string, Scope][] = [
  ["总部 含下级", scope("HQ", true)],
  ["总部 仅本级", scope("HQ", false)],
  ["所属单位A 含下级", scope("ORG-A", true)],
  ["分支机构 境外分支机构A2", scope("ORG-OV", true)],
  ["分支机构 分公司B1 仅本级", scope("ORG-B1", false)],
];

/* ---------- 2. 经营现金流：行合计、上下级不重复、卡片与下钻一致 ---------- */
for (const [label, s] of SCOPES) {
  const card = operatingCashFlow(s).value;
  const elim = cashElimination(s, null);
  const body = elim.rows.filter((r) => !r.total);
  const total = elim.rows.find((r) => r.total);
  const rowSum = body.reduce((t, r) => t + (r.after ?? 0), 0);
  check(
    `经营现金流 · ${label} · 卡片 = 下钻合计 = 各行之和`,
    near(card, total ? total.after : body[0]?.after) && near(card, rowSum),
    `卡片 ${wan(card)}，下钻合计 ${wan(total?.after ?? body[0]?.after)}，各行之和 ${wan(rowSum)} 万元`,
  );
  const p = ocfPeriod(s.asOf)!;
  const leafSum = scopeOrgIds(s).reduce((t, id) => t + (ocfOf([id], p.from, p.to).after ?? NaN), 0);
  check(`经营现金流 · ${label} · 逐单位本级加总 = 合计（不重复）`, near(leafSum, card), `逐单位加总 ${wan(leafSum)} 万元`);
  for (const r of body.filter((x) => x.expandable && x.orgId)) {
    const sub = cashElimination(s, r.orgId);
    const subTotal = sub.rows.find((x) => x.total)?.after;
    check(
      `经营现金流 · ${label} · 「${r.label}」行 = 查看下级合计`,
      near(r.after, subTotal) && near(r.before, sub.rows.find((x) => x.total)?.before),
      `行 ${wan(r.after)}，下级合计 ${wan(subTotal)} 万元`,
    );
  }
  for (const r of elim.rows) check(`经营现金流 · ${label} · 「${r.label}」抵消后 = 抵消前 + 调整`, near(r.after, (r.before ?? 0) + (r.adjust ?? 0)));
}
{
  const hq = cashElimination(scope("HQ", true), null);
  const labels = hq.rows.map((r) => r.label);
  check(
    "经营现金流 · 行名称由组织树决定（所属单位B，不出现报表名“所属法人”）",
    labels.includes("所属单位B") && !labels.some((l) => l.includes("法人")) && !labels.includes("合并层调整"),
    labels.join("、"),
  );
}

/* ---------- 2. 方向：一笔内部付款、一笔外部付款 ---------- */
{
  const inner = db.transactions.find((t) => t.id === "TX-SI-01-P")!;
  const innerDoc = fundDocOf(inner.id)!;
  const day = inner.date;
  const hqDay = ocfOf(["HQ"], day, day);
  const aDay = ocfOf(["ORG-A"], day, day);
  const amt = txCny(inner);
  check(
    "方向 · 内部付款（总部付所属单位A 100万元）：付款方抵消前 −100，调整 +100",
    innerDoc.counterpartyCode === "ORG-A" && near(hqDay.known.innerPay, amt) && near(hqDay.adjust, amt),
    `总部当日：抵消前 ${wan(hqDay.before)}，调整 ${wan(hqDay.adjust)}，抵消后 ${wan(hqDay.after)} 万元`,
  );
  check(
    "方向 · 内部收款方（所属单位A）：调整 −100；仅看所属单位A时总部虽不在范围内仍按内部抵消",
    near(aDay.known.innerRecv, amt) && near(aDay.adjust, -amt),
    `所属单位A当日：抵消前 ${wan(aDay.before)}，调整 ${wan(aDay.adjust)}，抵消后 ${wan(aDay.after)} 万元`,
  );
  const ext = db.fundDocs.find(
    (d) => d.direction === "out" && d.cashFlowClass === "经营活动" && counterpartyClass(d.counterpartyCode) === "外部",
  )!;
  const extOnly = ocfOf([ext.orgId], ext.bizDate, ext.bizDate);
  const extTx = db.transactions.find((t) => t.id === ext.txId)!;
  const sameDayInner = db.fundDocs.some(
    (d) => d.orgId === ext.orgId && d.bizDate === ext.bizDate && counterpartyClass(d.counterpartyCode) === "内部",
  );
  check(
    `方向 · 外部付款（${ext.no}，付 ${ext.counterparty}，客商编码 ${ext.counterpartyCode}）：减少抵消前与抵消后，调整为 0`,
    !sameDayInner && extOnly.adjust === 0 && extOnly.known.pay >= txCny(extTx) - 0.005 && extOnly.after === extOnly.before,
    `当日：经营付款 ${wan(extOnly.known.pay)}，调整 ${wan(extOnly.adjust)} 万元`,
  );
  const named = db.transactions.filter((t) => /合成·下属单位/.test(t.counterparty));
  check(
    "方向 · 名称中含单位名的外部施工单位按客商编码判为外部，不按名称猜测",
    named.length > 0 && named.every((t) => counterpartyClass(fundDocOf(t.id)?.counterpartyCode ?? null) === "外部"),
    `${named.length} 笔`,
  );
}

/* ---------- 2. 三对内部往来独立核对（同一累计期、两端均在总部范围） ---------- */
{
  const p = ocfPeriod(DATE)!;
  const pairs = db.fundDocs.filter((d) => d.txId?.startsWith("TX-SI-"));
  const inPeriod = pairs.every((d) => d.bizDate >= p.from && d.bizDate <= p.to);
  const hq = ocfOf(scopeOrgIds(scope("HQ", true)), p.from, p.to);
  check(
    "内部往来 · 三对（100、45、28 万元）同在 1—10 月累计期，两端都在总部范围：内部收款、内部付款各 173 万元，净调整 0",
    pairs.length === 6 && inPeriod && near(hq.known.innerRecv, 1_730_000) && near(hq.known.innerPay, 1_730_000) && hq.adjust === 0,
    `内部收款 ${wan(hq.known.innerRecv)}（${hq.count.innerRecv} 张），内部付款 ${wan(hq.known.innerPay)}（${hq.count.innerPay} 张），调整 ${wan(hq.adjust)} 万元`,
  );
  const a = ocfOf(scopeOrgIds(scope("ORG-A", true)), p.from, p.to);
  check(
    "内部往来 · 单看所属单位A（含下级）：总部付给 A 的 100 万元体现为 −100 万元调整",
    near(a.known.innerRecv, 1_000_000) && a.known.innerPay === 0 && near(a.adjust, -1_000_000),
    `调整 ${wan(a.adjust)} 万元`,
  );
}

/* ---------- 2. 确实为零与未取得数据 ---------- */
{
  const p = ocfPeriod(DATE)!;
  const g = unitCoverage("ORG-G", p.from, p.to);
  const gr = ocfOf(["ORG-G"], p.from, p.to);
  check(
    "零值依据 · 所属单位G：1—10 月流水与确认单台账均已取得、每笔流水都有确认单、经营确认单 0 张，才显示 0",
    g.complete && gr.count.recv + gr.count.pay === 0 && gr.after === 0,
    `缺月 ${g.missingMonths.length}，台账缺口 ${g.ledgerGap}，无单据流水 ${g.unlinked.length}`,
  );
  const without = (id: string): OcfContext => ({
    ...defaultOcfContext,
    sources: Object.fromEntries(Object.entries(db.sources).filter(([k]) => k !== id)),
  });
  const hqIds = scopeOrgIds(scope("HQ", true));
  const miss = without("SRC-TX-2026-08");
  const gMiss = ocfOf(["ORG-G"], p.from, p.to, miss);
  const hqMiss = ocfOf(hqIds, p.from, p.to, miss);
  check(
    "未取得 · 模拟 8 月流水未取得：所属单位G 显示“—”而非 0；总部合计显示“—”，不把已知 9 个月小计当作累计",
    gMiss.after == null && hqMiss.after == null && hqMiss.before == null && hqMiss.known.recv > 0,
    `已知小计 ${wan(hqMiss.known.recv - hqMiss.known.pay)} 万元（不展示）`,
  );
  const partial: OcfContext = {
    ...defaultOcfContext,
    sources: { ...db.sources, "SRC-TX-2026-09": { ...db.sources["SRC-TX-2026-09"], orgIds: hqIds.filter((x) => x !== "ORG-G") } },
  };
  const gPart = ocfOf(["ORG-G"], p.from, p.to, partial);
  const aPart = ocfOf(["ORG-A"], p.from, p.to, partial);
  const hqPart = cashElimination(scope("HQ", true), null);
  check(
    "未取得 · 模拟 9 月来源未覆盖所属单位G：仅G为“—”，其他单位照常",
    gPart.after == null && gPart.incomplete[0]?.missingMonths.includes("2026-09") && aPart.after != null && hqPart.rows.length > 0,
  );
  const ledger: OcfContext = {
    ...defaultOcfContext,
    sources: { ...db.sources, "SRC-SUP-DOC": { ...db.sources["SRC-SUP-DOC"], bizDate: "2026-09-30" } },
  };
  check("未取得 · 模拟确认单台账只到 9 月末：1—10 月累计显示“—”", ocfOf(hqIds, p.from, p.to, ledger).after == null);
  const late: OcfContext = {
    ...defaultOcfContext,
    sources: { ...db.sources, "SRC-SUP-DOC": { ...db.sources["SRC-SUP-DOC"], from: "2026-02-01" } },
  };
  check("未取得 · 模拟确认单台账从 2 月起：1 月无单据不当作 0，1—10 月累计显示“—”", ocfOf(hqIds, p.from, p.to, late).after == null);
  const unlinkedTx = db.transactions.find((t) => t.id === "TX-SI-02-P")!;
  const dropSlip: OcfContext = { ...defaultOcfContext, docs: db.fundDocs.filter((d) => d.txId !== unlinkedTx.id) };
  const bDrop = ocfOf(["ORG-B"], p.from, p.to, dropSlip);
  check(
    "未取得 · 模拟一笔流水缺确认单：该单位显示“—”",
    bDrop.after == null && bDrop.incomplete[0]?.unlinked.includes(unlinkedTx.id),
  );
}

/* ---------- 2. 对方单位编码缺失或未匹配：不按外部处理 ---------- */
{
  const p = ocfPeriod(DATE)!;
  const target = fundDocOf("TX-SI-01-P")!;
  for (const [label, code] of [
    ["编码缺失", null],
    ["编码未匹配", "KS-999999"],
  ] as const) {
    const ctx: OcfContext = {
      ...defaultOcfContext,
      docs: db.fundDocs.map((d) => (d.id === target.id ? { ...d, counterpartyCode: code } : d)),
    };
    const hq = ocfOf(["HQ"], p.from, p.to, ctx);
    const base = ocfOf(["HQ"], p.from, p.to);
    check(
      `对方单位 · ${label}：判为“未识别”，调整与抵消后显示“—”，不计为外部`,
      counterpartyClass(code, ctx) === "未识别" && hq.adjust == null && hq.after == null && near(hq.before, base.before) && hq.count.unknown === 1,
      `抵消前仍为 ${wan(hq.before)} 万元`,
    );
  }
  const ops = db.fundDocs.filter((d) => d.cashFlowClass === "经营活动");
  check(
    "对方单位 · 现有经营确认单均能按编码判定（内部或外部），未识别 0 张",
    ops.every((d) => counterpartyClass(d.counterpartyCode) !== "未识别"),
    `内部 ${ops.filter((d) => counterpartyClass(d.counterpartyCode) === "内部").length} 张`,
  );
}

/* ---------- 4. 确认单与流水的关联（底层数据；页面不展示单据详情） ---------- */
{
  const recvTx = db.transactions.find((t) => t.direction === "in" && fundDocOf(t.id))!;
  const payTx = db.transactions.find((t) => t.direction === "out" && fundDocOf(t.id))!;
  const r = fundDocOf(recvTx.id)!;
  const p = fundDocOf(payTx.id)!;
  check(
    `单据 · 收款流水 ${recvTx.id} 关联收款确认单`,
    r.kind === "收款确认单" && r.amount === recvTx.amount && r.ccy === recvTx.ccy && r.bizDate === recvTx.date,
    `${r.no} ${ccyLabel(r.ccy)} ${r.amount}`,
  );
  check(
    `单据 · 付款流水 ${payTx.id} 关联付款确认单`,
    p.kind === "付款确认单" && p.amount === payTx.amount && p.accountId === payTx.accountId,
    `${p.no} ${ccyLabel(p.ccy)} ${p.amount}`,
  );
  for (const cat of ["借款提款", "偿还借款本金", "投资项目付款"]) {
    const t = db.transactions.find((x) => x.category === cat && x.date >= "2026-01-01")!;
    const d = fundDocOf(t.id);
    check(
      `单据 · ${cat}流水 ${t.id} 有关联确认单，但不计入经营现金流`,
      !!d && d.cashFlowClass !== "经营活动",
      d ? `${d.no}，${d.cashFlowClass}` : "未关联",
    );
  }
  const in2026 = db.transactions.filter((t) => t.status === "success" && t.date >= "2026-01-01" && t.date <= "2026-11-13");
  check(
    "单据 · 不按业务类别屏蔽：台账期内每笔成功流水都有确认单",
    in2026.every((t) => !!fundDocOf(t.id)),
    `${in2026.length} 笔`,
  );
  const old = db.transactions.find((t) => t.date < "2026-01-01")!;
  check("单据 · 确认单台账起点（2026-01-01）之前的流水没有关联确认单", !fundDocOf(old.id), `${old.id} ${old.date}`);
  const ids = db.fundDocs.map((d) => d.txId);
  check(
    "单据 · 只按流水编号关联（每张单据一个流水编号，无重复，无按金额匹配）",
    ids.every((x) => !!x) && new Set(ids).size === ids.length && db.fundDocs.every((d) => db.transactions.some((t) => t.id === d.txId)),
    `${db.fundDocs.length} 张单据`,
  );
}

/* ---------- 3. 账户：去重、币种分组合计等于余额 ---------- */
{
  const ids = db.accounts.map((a) => a.id);
  check(
    "账户 · 按账户编码去重（工会经费账户在两份清单出现，只计一次）",
    new Set(ids).size === ids.length && ids.filter((x) => x === "ACC-HQ-UNION").length === 1 && db.accountDuplicates.includes("ACC-HQ-UNION"),
    `重复编码：${db.accountDuplicates.join("、")}`,
  );
  const usages = ["ACC-HQ-PARTY", "ACC-HQ-UNION", "ACC-HQ-YOUTH"].map((id) => db.accounts.find((a) => a.id === id));
  check(
    "账户 · 党费、工会经费、团费账户已纳入，账户类型与用途分开",
    usages.every((a) => !!a && a.kind === "bank" && !!a.acctType && !!a.usage && a.acctType !== a.usage),
    usages.map((a) => `${a?.name}：${a?.acctType}／${a?.usage}`).join("；"),
  );
}
for (const [label, s] of SCOPES) {
  const rows = accountRows(scopeOrgIds(s), s.asOf);
  const dist = distribution(rows, "ccy");
  const bal = balanceSummary(s);
  const bucketSum = dist.buckets.reduce((t, b) => t + (b.balance ?? 0), 0);
  check(
    `币种 · ${label} · 币种分组合计 = 资金余额，分组只有人民币／美元／加元／其他，按此顺序展示、其他在最后`,
    near(bucketSum, bal.balance ?? 0) && dist.buckets.every((b) => CCY_BUCKETS.includes(b.key)) &&
      JSON.stringify(dist.buckets.map((b) => b.key)) === JSON.stringify(CCY_BUCKETS.filter((k) => dist.buckets.some((b) => b.key === k))),
    `分组 ${dist.buckets.map((b) => `${b.key} ${wan(b.balance)}`).join("、")}；余额 ${wan(bal.balance)} 万元`,
  );
}
{
  const rows = accountRows(subtree("HQ"), DATE);
  const eur = rows.filter((r) => r.acc.ccy === "EUR");
  check(
    "币种 · 欧元账户列入“其他”，清单仍显示“欧元 EUR”；加元账户列入“加元”",
    eur.length > 0 &&
      eur.every((r) => bucketKey(r, "ccy") === "其他" && ccyLabel(r.acc.ccy) === "欧元 EUR") &&
      rows.some((r) => r.acc.ccy === "CAD" && bucketKey(r, "ccy") === "加元"),
    `欧元账户 ${eur.length} 个`,
  );
}

/* ---------- 3. 账户分类完整性 ---------- */
{
  const banks = db.accounts.filter((a) => a.kind === "bank");
  const gaps = banks.filter(
    (a) =>
      !a.institutionClass ||
      !a.region ||
      !a.acctType ||
      (a.region === "境外" && !a.country) ||
      (a.institutionClass === "商业银行" && !a.bankNature) ||
      (MISSING_KEYS as readonly string[]).includes(accountUsage(a)),
  );
  check(
    "账户分类 · 每个银行账户的开户机构类别、境内外、账户类型、账户用途、境外开户地区、银行性质均已登记",
    gaps.length === 0,
    gaps.length ? gaps.map((a) => a.id).join("、") : `${banks.length} 条账户记录`,
  );
  const j = db.accounts.find((a) => a.id === "ACC-J-1");
  check(
    "账户分类 · 分公司J结算户从主数据补齐：境内、中国、基本户",
    j?.region === "境内" && j.country === "中国" && j.acctType === "基本户",
  );
  const kept = patchAccount({ region: "境外", acctType: "专户" } as Account, { region: "境内", acctType: "基本户" });
  check("账户分类 · 主数据补齐只填空字段，不覆盖已有分类", kept.region === "境外" && kept.acctType === "专户");
  const party = ["ACC-HQ-PARTY", "ACC-HQ-UNION", "ACC-HQ-YOUTH", "ACC-A-PARTY"].map((id) => db.accounts.find((a) => a.id === id)!);
  check(
    "账户分类 · 党费、工会经费、团费账户按实际属性设置类型，不全部归入专户",
    new Set(party.map((a) => a.acctType)).size > 1,
    party.map((a) => `${a.name}：${a.acctType}／${a.usage}`).join("；"),
  );
}
for (const [label, s] of [...SCOPES, ["总部 含下级 2026-06-30", scope("HQ", true, "2026-06-30")] as [string, Scope]]) {
  const rows = accountRows(scopeOrgIds(s), s.asOf);
  const bal = balanceSummary(s);
  if (bal.balance == null) continue;
  const conv = rows.filter((r) => r.balanceCny != null);
  const overseas = conv.filter((r) => r.acc.region === "境外").reduce((t, r) => t + r.balanceCny!, 0);
  const banks = conv.filter((r) => r.acc.institutionClass === "商业银行").reduce((t, r) => t + r.balanceCny!, 0);
  const parts: string[] = [];
  let ok = true;
  for (const d of DIMENSIONS) {
    const dist = distribution(rows, d.value);
    const total = dist.buckets.reduce((t, b) => t + (b.balance ?? 0), 0);
    const expect = d.value === "country" ? overseas : d.value === "bankNature" ? banks : bal.balance;
    const missing = dist.buckets.filter((b) => (MISSING_KEYS as readonly string[]).includes(b.key));
    if (!near(total, expect, 0.5) || missing.length) ok = false;
    parts.push(`${d.label} ${wan(total)}${missing.length ? `（缺失类别 ${missing.map((b) => b.key).join("、")}）` : ""}`);
  }
  check(
    `账户分类 · ${label} · 各维度无缺失类别；开户机构／境内外／账户类型／币种合计 = 资金余额，境外开户地区 = 境外余额，银行性质 = 商业银行余额`,
    ok,
    `${parts.join("；")}｜资金余额 ${wan(bal.balance)}、境外 ${wan(overseas)}、商业银行 ${wan(banks)} 万元`,
  );
}
{
  const s = scope("HQ", true);
  const rows = accountRows(scopeOrgIds(s), DATE);
  const bal = balanceSummary(s);
  const inst = Object.fromEntries(distribution(rows, "institution").buckets.map((b) => [b.key, wan(b.balance)]));
  check(
    "账户 · 总部含下级 2026-11-13 基准：资金余额 453,482.73、可用 446,704.85、受限 6,777.88、商业银行 295,422.73、财务公司 158,060.00 万元，37 个账户、38 条币种余额记录",
    wan(bal.balance) === "453482.73" &&
      wan(bal.available) === "446704.85" &&
      wan(bal.restricted) === "6777.88" &&
      inst["商业银行"] === "295422.73" &&
      inst["财务公司"] === "158060.00" &&
      accountCount(rows) === 37 &&
      rows.length === 38,
    `余额 ${wan(bal.balance)}，账户 ${accountCount(rows)}，记录 ${rows.length}`,
  );
}

/* ---------- 十、报表指标验收基准（只核对，不写死在页面） ---------- */
{
  const rs = reportScope(scope("HQ", true))!;
  const expect: [Parameters<typeof reportMetric>[0], string][] = [
    ["totalProfit", "46360.92"],
    ["roe", "4.46"],
    ["lev", "56.57"],
    ["rd", "2.20"],
    ["labor", "54.30"],
    ["cashRate", "59.64"],
    ["revenue", "883963.91"],
    ["opProfit", "50348.60"],
    ["assets", "2143937.82"],
    ["liab", "1212830.10"],
  ];
  const got = expect.map(([k]) => reportMetric(k, rs).value?.toFixed(2));
  check(
    "报表指标 · 总部含下级 2026-11-13 一利五率、经营情况、资产规模与验收基准一致",
    expect.every(([, v], i) => got[i] === v),
    expect.map(([k], i) => `${k} ${got[i]}`).join("、"),
  );
  check(
    "经营现金流 · 总部含下级 2026-11-13 = 653,307.93 万元（确认单口径不变）",
    wan(operatingCashFlow(scope("HQ", true)).value) === "653307.93",
  );
}

/* ---------- 1. 资金集中度 ---------- */
{
  const c = concentration(DATE);
  const fc = financeCompanyBalance(DATE);
  check(
    "集中度 · 2026-11-13：财务公司存款 158,060.00 ÷ 当日有效限额（2026—2027年度演示参数 20亿元）= 79.03%",
    c.quota?.id === "DQ-2026" &&
      c.quota.amount === 2_000_000_000 &&
      near(fc, 1_580_600_000, 0.5) &&
      near(c.rate, (fc ?? 0) / 2_000_000_000, 1e-12) &&
      (c.rate! * 100).toFixed(2) === "79.03",
    `存款 ${wan(fc)} 万元 ÷ 限额 ${wan(c.quota?.amount)} 万元 = ${c.rate == null ? "—" : (c.rate * 100).toFixed(2)}%`,
  );
  const over = concentrationOf(fc, { amount: 1_200_000_000 });
  check(
    "集中度 · 独立场景：同一存款对 12亿元限额时按实际显示 131.72%，不封顶 100%",
    over.rate != null && (over.rate * 100).toFixed(2) === "131.72",
    `${over.rate == null ? "—" : (over.rate * 100).toFixed(2)}%`,
  );
  const byId = Object.fromEntries(db.depositQuotas.map((q) => [q.id, q]));
  check(
    "限额配置 · 只调整 2026—2027 年度；2025—2026 年度 11亿元、2027—2028 年度 20亿元及各自生效／失效日期不变",
    byId["DQ-2025"]?.amount === 1_100_000_000 &&
      byId["DQ-2025"].effective === "2025-07-01" &&
      byId["DQ-2025"].expiry === "2026-06-30" &&
      byId["DQ-2026"]?.effective === "2026-07-01" &&
      byId["DQ-2026"].expiry === "2027-06-30" &&
      byId["DQ-2027"]?.amount === 2_000_000_000 &&
      byId["DQ-2027"].effective === "2027-07-01" &&
      db.depositQuotas.length === 3,
    db.depositQuotas.map((q) => `${q.id} ${wan(q.amount)} 万元 ${q.effective}～${q.expiry}`).join("；"),
  );
  check(
    "限额配置 · 按生效日切换：06-30 取 2025 年度，07-01 取 2026 年度，2027-07-01 取 2027 年度；期间不重叠",
    effectiveQuota("2026-06-30")?.id === "DQ-2025" &&
      effectiveQuota("2026-07-01")?.id === "DQ-2026" &&
      effectiveQuota("2027-06-30")?.id === "DQ-2026" &&
      effectiveQuota("2027-07-01")?.id === "DQ-2027" &&
      db.depositQuotas.every((a, i) =>
        db.depositQuotas.every((b, j) => i === j || (a.expiry ?? "9999") < b.effective || (b.expiry ?? "9999") < a.effective),
      ),
  );
  const ids = SCOPES.map(([, sc]) => sc);
  check(
    "集中度 · 海工整体口径，只取查询日，不随管理组织筛选变化",
    concentration.length === 1 && ids.every(() => concentration(DATE).rate === c.rate),
  );
  const bal = balanceSummary(scope("HQ", true)).balance ?? 0;
  check(
    "集中度 ≠ 财务公司余额占比：占比按实际账户余额计算，与限额无关",
    fc != null && bal > 0 && Math.abs(fc / bal - (c.rate ?? 0)) > 0.1,
    `财务公司余额占比 ${((fc! / bal) * 100).toFixed(2)}%，资金集中度 ${((c.rate ?? 0) * 100).toFixed(2)}%`,
  );
  const june = concentration("2026-06-30");
  check(
    "集中度 · 2026-06-30 使用 2025—2026年度限额 11亿元",
    june.quota?.id === "DQ-2025" && june.rate != null,
    `${june.rate == null ? "—" : (june.rate * 100).toFixed(2)}%`,
  );
  check("集中度 · 限额为 0 时为空", concentrationOf(1, { amount: 0 }).rate === null);
  check("集中度 · 无有效限额时为空", concentrationOf(1, null).rate === null && effectiveQuota("2025-06-30") === null);
}

/* ---------- 5. 逾期未付款：性质分组合计、总览与资金页一致 ---------- */
for (const [label, s] of [SCOPES[0], SCOPES[2], ["所属单位E 含下级", scope("ORG-E", true)] as [string, Scope]]) {
  const rows = overdueRows(scopeOrgIds(s), s.asOf);
  const all = overdueSummary(rows, "all");
  const parts = NATURES.map((n) => overdueSummary(rows, n));
  const partSum = parts.reduce((t, p) => t + p.total, 0);
  check(
    `逾期 · ${label} · 国企＋民营＋外资 = 全部企业（无未登记性质）`,
    near(partSum, all.total) && parts.reduce((t, p) => t + p.shown.length, 0) === all.shown.length && all.unclassified === 0,
    `${NATURES.map((n, i) => `${n} ${wan(parts[i].total)}`).join("、")}；全部 ${wan(all.total)} 万元`,
  );
}
{
  const rows = overdueRows(subtree("HQ"), DATE);
  const master = new Map(db.supplierMaster.map((m) => [m.code, m]));
  check(
    "企业性质 · 每笔应付都对应到供应商主数据编码，性质只取主数据且仅为国企／民营／外资",
    db.payables.every((p) => !!p.supplierCode && master.has(p.supplierCode)) &&
      rows.every((r) => r.nature != null && (NATURES as readonly string[]).includes(r.nature) && r.nature === master.get(r.supplierCode!)?.nature),
    NATURES.map((n) => `${n} ${db.supplierMaster.filter((m) => m.nature === n).length} 家`).join("、"),
  );
  const byCode = new Map<string, Set<string>>();
  for (const r of rows) byCode.set(r.supplierCode!, (byCode.get(r.supplierCode!) ?? new Set()).add(`${r.creditor}|${r.nature}`));
  check(
    "企业性质 · 同一供应商在不同应付记录中的名称和性质一致",
    [...byCode.values()].every((v) => v.size === 1),
    `${byCode.size} 家供应商，${rows.length} 笔应付`,
  );
  const sme = db.supplierMaster.filter((m) => m.scale === "中小企业");
  check(
    "企业性质 · 企业规模与企业性质分开：中小企业不等同于民营",
    sme.length > 0 && new Set(sme.map((m) => m.nature)).size > 1,
    sme.map((m) => `${m.name}（${m.scale}）${m.nature}`).join("、"),
  );
  const tagged = /（(合成|国企|民营|外资|中小企业)）/;
  check(
    "企业性质 · 展示名称不含人为添加的（合成）（国企）（民营）（外资）（中小企业）；原来源名称保留为别名",
    rows.every((r) => !tagged.test(r.creditor)) &&
      db.supplierMaster.every((m) => !tagged.test(m.name)) &&
      db.payables.every((p) => master.get(p.supplierCode!)?.aliases.includes(p.supplier)),
    [...new Set(rows.map((r) => r.creditor))].join("、"),
  );
  const badName = /未标注|未知|缺少|日期|测试|模拟|合成|性质/;
  check(
    "企业性质 · 展示名称为正常企业名称，不含未标注、缺少日期、测试、模拟、合成等字样",
    db.supplierMaster.every((m) => !badName.test(m.name)) && rows.every((r) => !badName.test(r.creditor)),
    db.supplierMaster.map((m) => m.name).join("、"),
  );
  const renamed: [string, string, string, NatureCode][] = [
    ["GYS-0006", "海洋工程物资供应商戊", "未标注性质供应商", "民营"],
    ["GYS-0005", "工程技术服务商己", "缺少到期日的民营供应商", "民营"],
    ["GYS-0002", "境外工程服务商庚", "海外国企供应商", "国企"],
  ];
  check(
    "企业性质 · 名称调整只改主数据展示名称：编码、性质、规模不变，原来源名称仍映射到同一编码",
    renamed.every(([code, name, old, nature]) => {
      const m = master.get(code);
      return m?.name === name && m.nature === nature && m.scale === null && m.aliases.includes(old) &&
        db.payables.filter((p) => p.supplier === old).every((p) => p.supplierCode === code) &&
        rows.filter((r) => r.supplierCode === code).every((r) => r.creditor === name);
    }),
    renamed.map(([code, name, old]) => `${code} ${old} → ${name}`).join("；"),
  );
  const ghost = resolveSuppliers(
    [{ ...db.payables[0], id: "GHOST", supplier: "主数据未收录供应商" }],
    db.supplierMaster,
  )[0];
  check(
    "企业性质 · 完整性校验：来源名称未在主数据登记时编码为空，不自动归入任何性质",
    ghost.supplierCode === null,
  );
  const all = overdueSummary(rows, "all");
  check(
    "逾期 · 总部含下级 2026-11-13：全部企业 320.76 万元、11 笔、2 笔缺少应付日期，补齐性质后不变",
    wan(all.total) === "320.76" && all.shown.length === 11 && all.missingDue === 2 && missingDueText(all.missingDue) === "2笔缺少应付日期，未计入逾期" && missingDueText(0) === "",
    `${NATURES.map((n) => `${n} ${wan(overdueSummary(rows, n).total)}（${overdueSummary(rows, n).shown.length} 笔）`).join("、")}`,
  );
  const noDue = rows.filter((r) => r.due == null && r.unpaid > 0);
  check(
    "逾期 · 缺少应付日期的不计入逾期",
    noDue.length > 0 && noDue.every((r) => r.overdue == null && r.days == null),
    `${noDue.length} 笔缺少应付日期`,
  );
}

/* ---------- 7. 2026-07-15：不取未来余额、后续付款、未生效限额 ---------- */
{
  const s = scope("HQ", true, EARLY);
  const bal = balanceSummary(s);
  check("截至 2026-07-15 · 无当日余额快照，资金余额显示“—”，不取 11-13 余额", bal.balance == null && bal.missing);
  const c = concentration(EARLY);
  check(
    "截至 2026-07-15 · 集中度为“—”；限额取 7-01 生效的 2026—2027 年度，不取 2027 年未生效限额",
    c.rate == null && c.quota?.id === "DQ-2026" && db.depositQuotas.some((q) => q.effective > EARLY),
  );
  const rows = overdueRows(scopeOrgIds(s), EARLY);
  const fdi2 = rows.find((r) => r.id === "PAY-FDI-2-1");
  const fdi1 = rows.find((r) => r.id === "PAY-FDI-1-1");
  check(
    "截至 2026-07-15 · 8-20 的付款不冲减 7-15 的逾期；8-31 才验收的应付不计入",
    !!fdi2 && fdi2.overdue === 350_000 && !fdi1 && payableCoverage(EARLY).covered,
    `PAY-FDI-2 逾期 ${fdi2?.overdue}（原币）`,
  );
  const p = ocfPeriod(EARLY);
  const after = operatingCashFlow(s);
  check(
    "截至 2026-07-15 · 经营现金流期间截至 6 月末，不含 7-15 之后的单据",
    !!p && p.to <= EARLY && after.value != null,
    `期间 ${p?.from} 至 ${p?.to}`,
  );
}

/* ---------- 7. 真实零值显示 0，不可得显示 — ---------- */
{
  const g = cashElimination(scope("HQ", true), null).rows.find((r) => r.orgId === "ORG-G");
  check("零值 · 所属单位G 期间内无经营单据，抵消后为 0（不是“—”）", g?.after === 0);
  const childless = childrenOf("ORG-G").length === 0;
  check("零值 · 所属单位G 无下级，不显示“查看下级”", childless && g?.expandable === false);
}

/* ---------- 产权管理：分类户数、所属单位范围、登记事项的历史状态 ---------- */
{
  const counts = (orgId: string) => {
    const b = classBoard(orgId, DATE);
    return Object.fromEntries(b.rows.map((r) => [r.relation, r.count])) as Record<string, number>;
  };
  const hq = classBoard("HQ", DATE);
  const c = counts("HQ");
  check(
    "产权 · 海油工程总部 2026-11-13：合计 18 户（全资 6、参股 2、实际控制 1、绝对控股 2、非法人分支机构 7、未注册管理机构 0），事项 18 条",
    hq.total === 18 &&
      c["全资企业"] === 6 &&
      c["参股"] === 2 &&
      c["实际控制企业"] === 1 &&
      c["绝对控股企业"] === 2 &&
      c["非法人分支机构"] === 7 &&
      c["未注册管理机构"] === 0 &&
      filingRows("HQ", DATE).length === 18,
    `数据截至 ${hq.asOf}；${hq.rows.map((r) => `${r.relation} ${r.count}`).join("、")}；事项 ${filingRows("HQ", DATE).length} 条`,
  );
  const a = classBoard("ORG-A", DATE);
  check(
    "产权 · 所属单位A：合计 4 户，含境外分支机构A2（非法人分支机构 1 户），事项 5 条",
    a.total === 4 &&
      counts("ORG-A")["非法人分支机构"] === 1 &&
      propertyScope("ORG-A").includes("ORG-OV") &&
      db.propertyClass.some((r) => r.asOf === a.asOf && r.subjectId === "ORG-OV" && r.relation === "非法人分支机构") &&
      filingRows("ORG-A", DATE).length === 5,
    `范围 ${propertyScope("ORG-A").join("、")}；事项 ${filingRows("ORG-A", DATE).length} 条`,
  );
  const a1 = classBoard("ORG-A1", DATE);
  check(
    "产权 · 下属三级单位A1：合计 2 户，不含上级单位A及兄弟单位A2",
    a1.total === 2 && JSON.stringify(propertyScope("ORG-A1")) === JSON.stringify(["ORG-A1"]),
    `范围 ${propertyScope("ORG-A1").join("、")}；${a1.rows.filter((r) => r.count).map((r) => `${r.relation} ${r.count}`).join("、")}`,
  );
  const dates = ["2025-12-31", "2026-03-31", "2026-06-04", "2026-06-05", "2026-06-30", "2026-10-31", "2026-11-13", "2026-11-20"];
  const bad: string[] = [];
  for (const d of dates)
    for (const r of filingRows("HQ", d)) {
      const evs = r.filing.events;
      if (evs[0].date > d) bad.push(`${d} ${r.filing.id} 未发起即展示`);
      const done = evs.find((e) => e.status === "完成");
      if (r.status === "完成" && (!done || done.date > d)) bad.push(`${d} ${r.filing.id} 提前显示完成`);
    }
  const hidden = dates.flatMap((d) => db.propertyFilings.filter((f) => f.events[0].date <= d && !filingRows("HQ", d).some((r) => r.filing.id === f.id)).map((f) => `${d} ${f.id}`));
  check(
    "产权 · 历史查询日：查询日之后才发起的事项不展示，之后才完成的事项不提前显示为完成；已发起的事项不遗漏",
    bad.length === 0 && hidden.length === 0,
    bad.concat(hidden.map((x) => `${x} 遗漏`)).join("；") || dates.map((d) => `${d} ${filingRows("HQ", d).length} 条`).join("、"),
  );
  const reg1 = (d: string) => filingRows("ORG-A1", d).find((r) => r.filing.id === "REG-001")?.status ?? "不展示";
  check(
    "产权 · REG-001（A1 变动产权登记）：06-04 不展示，06-05 至 11-19 办理中，11-20 完成",
    reg1("2026-06-04") === "不展示" && reg1("2026-06-05") === "办理中" && reg1(DATE) === "办理中" && reg1("2026-11-19") === "办理中" && reg1("2026-11-20") === "完成",
    `06-04 ${reg1("2026-06-04")}、06-05 ${reg1("2026-06-05")}、11-13 ${reg1(DATE)}、11-20 ${reg1("2026-11-20")}`,
  );
  const order = filingRows("HQ", DATE).map((r) => r.start);
  check(
    "产权 · 事项按流程发起日期从近到远排列（日期字段保留在数据中，仅用于判断与排序）",
    order.every((d, i) => i === 0 || order[i - 1] >= d),
    `首条 ${order[0]}，末条 ${order.at(-1)}`,
  );
  const hs = [48, 72, 96, 48, 120, 48, 72];
  const st = paginate(hs, 200);
  const spans = st.map((a, i) => hs.slice(a, st[i + 1] ?? hs.length));
  check(
    "产权 · 按行高分页：每页不超出可用高度，条目不重复不遗漏，下一条放不下才换页",
    spans.flat().length === hs.length &&
      spans.every((p) => p.reduce((t, h) => t + h, 0) <= 200) &&
      spans.every((p, i) => i === spans.length - 1 || p.reduce((t, h) => t + h, 0) + spans[i + 1][0] > 200),
    spans.map((p) => `${p.length} 条（${p.reduce((t, h) => t + h, 0)}px）`).join("、"),
  );
  check("产权 · 按行高分页：单条高于可用高度时独占一页；无事项时为 1 页", JSON.stringify(paginate([300, 40, 40], 200)) === "[0,1]" && JSON.stringify(paginate([], 200)) === "[0]");
  const june = classBoard("HQ", "2026-06-30");
  check(
    "产权 · 分类快照取不晚于查询日的最近一期：11-13 用 10-31 快照，06-30 用 06-30 快照，此前无快照时为未取得",
    hq.asOf === "2026-10-31" && june.asOf === "2026-06-30" && !classBoard("HQ", "2026-06-29").covered,
    `06-30 合计 ${june.total} 户`,
  );

  const mix = (orgId: string, d = DATE) => investorMix(orgId, d);
  const desc = (m: InvestorMix) => (m.kind === "ok" ? `${m.entityName} ${m.asOf}：${m.rows.map((r) => `${r.name} ${r.percent.toFixed(2)}%`).join("、")}` : m.kind);
  const orgs = db.orgs.map((o) => o.id);
  const sums = orgs.flatMap((o) => {
    const m = mix(o);
    return m.kind === "ok" ? [`${o} ${m.covered.toFixed(4)}`] : [];
  });
  check(
    "出资人 · 每户出资比例合计为 100%（逐户，不归一化），且出资人按比例从高到低排列",
    sums.length >= 9 &&
      orgs.every((o) => {
        const m = mix(o);
        return m.kind !== "ok" || (m.complete && m.rows.every((r, i) => i === 0 || m.rows[i - 1].percent >= r.percent));
      }),
    sums.join("、"),
  );
  const hqMix = mix("HQ");
  const hqAmt = hqMix.kind === "ok" ? hqMix.rows.map((r) => r.amountWan ?? NaN) : [];
  const hqCap = db.entities.find((e) => e.id === "LE-HQ")?.regCapitalWan;
  check(
    "出资人 · 海油工程总部取海油工程本体（LE-HQ）的直接出资人：合成股东名册，金额同一口径（股本），合计等于注册资本，比例 = 金额 ÷ 合计",
    hqMix.kind === "ok" &&
      hqMix.entityId === "LE-HQ" &&
      hqMix.rows.length === 4 &&
      hqMix.rows.every((r) => r.syn === db.propertyBatch && r.src === "SRC-SUP-HOLD-HQ") &&
      hqAmt.every(Number.isFinite) &&
      hqAmt.reduce((t, v) => t + v, 0) === hqCap &&
      hqMix.rows.every((r) => Math.abs(r.percent - (r.amountWan! / hqCap!) * 100) < 1e-9),
    `${desc(hqMix)}；注册资本 ${hqCap} 万元`,
  );
  check(
    "出资人 · 原有出资登记未改动：16 条、逐户合计 100%，无出资金额字段",
    propertySeed.holdings.length === 16 &&
      [...new Set(propertySeed.holdings.map((h) => h.investeeId))].every(
        (e) => Math.abs(propertySeed.holdings.filter((h) => h.investeeId === e).reduce((t, h) => t + h.percent, 0) - 100) < 1e-9,
      ) &&
      propertySeed.holdings.every((h) => h.amountWan == null && !h.syn),
    `被出资企业 ${new Set(propertySeed.holdings.map((h) => h.investeeId)).size} 户`,
  );
  const ma = mix("ORG-A");
  const ma1 = mix("ORG-A1");
  const md = mix("ORG-D");
  check(
    "出资人 · 按组织自身法人主体取数：A=所属法人A（本体 100%）；A1=所属法人A1（所属法人A 100%），不并入代管的所属企业A；D=本体 70%+外部股东丁 30%",
    ma.kind === "ok" && ma.entityId === "LE-A" && ma.rows.length === 1 && ma.rows[0].percent === 100 &&
      ma1.kind === "ok" && ma1.entityId === "LE-A1" && ma1.rows.length === 1 && ma1.rows[0].name === "所属法人A" &&
      md.kind === "ok" && md.rows.map((r) => r.percent).join() === "70,30",
    [ma, ma1, md].map(desc).join("；"),
  );
  const branches = db.orgEntity.filter((m) => m.relation === "所属分支").map((m) => m.orgId);
  check(
    "出资人 · 非法人分支机构（如境外分支机构A2）无独立出资关系，显示不适用",
    branches.length > 0 && branches.every((o) => mix(o).kind === "na"),
    branches.join("、"),
  );
  const future: typeof db.holdings = [...db.holdings, { id: "T", investorId: null, investorName: "未来股东", investeeId: "LE-D", percent: 100, asOf: "2026-12-31", src: "T" }];
  const partial: typeof db.holdings = [{ id: "P", investorId: null, investorName: "部分股东", investeeId: "LE-D", percent: 60, asOf: "2026-06-30", src: "T" }];
  const fm = investorMix("ORG-D", DATE, future);
  const pm = investorMix("ORG-D", DATE, partial);
  check(
    "出资人 · 历史查询日取不晚于查询日的最近一期快照：06-30 前暂无出资人信息，查询日之后的快照不提前使用，不完整数据不归一化",
    mix("HQ", "2026-06-29").kind === "missing" &&
      mix("ORG-A", "2026-03-31").kind === "missing" &&
      mix("HQ", "2026-06-30").kind === "ok" &&
      fm.kind === "ok" && fm.asOf === "2026-06-30" &&
      pm.kind === "ok" && !pm.complete && pm.covered === 60 && pm.rows[0].percent === 60,
    `03-31 ${mix("HQ", "2026-03-31").kind}；06-30 ${desc(mix("HQ", "2026-06-30"))}`,
  );
}

/* ---------- 合成样本标注 ---------- */
{
  const supAcc = db.accounts.filter((a) => a.syn === db.supBatch).length;
  const supTx = db.transactions.filter((t) => t.syn === db.supBatch).length;
  check(
    "标注 · 新增样本均带批次标记 SYN-2026H2-FUNDS",
    supAcc === 5 && supTx > 0 && db.fundDocs.every((d) => d.syn === db.supBatch) && db.depositQuotas.every((q) => q.syn === db.supBatch),
    `账户 ${supAcc}、流水 ${supTx}、单据 ${db.fundDocs.length}、限额 ${db.depositQuotas.length}`,
  );
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.detail ? `\n    ${r.detail}` : ""}`);
console.log(`\n校验 ${results.length} 项：通过 ${results.length - failed.length}，失败 ${failed.length}`);
if (failed.length) process.exit(1);
