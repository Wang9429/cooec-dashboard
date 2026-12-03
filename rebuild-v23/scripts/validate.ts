/**
 * 口径校验：直接调用页面使用的查询函数，核对本轮七项要求中的勾稽关系。
 * 用法：npm run validate（失败时退出码为 1）。
 */
import { db } from "@/data";
import {
  CCY_BUCKETS,
  NATURES,
  accountRows,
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
import { childrenOf, scopeOrgIds, subtree, type Scope } from "@/lib/org";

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

/* ---------- 4. 单据：收款单、付款单打开；无关联时“未关联单据” ---------- */
{
  const recvTx = db.transactions.find((t) => t.direction === "in" && fundDocOf(t.id))!;
  const payTx = db.transactions.find((t) => t.direction === "out" && fundDocOf(t.id))!;
  const r = fundDocOf(recvTx.id)!;
  const p = fundDocOf(payTx.id)!;
  check(
    `单据 · 收款流水 ${recvTx.id} 打开收款确认单`,
    r.kind === "收款确认单" && r.amount === recvTx.amount && r.ccy === recvTx.ccy && r.bizDate === recvTx.date,
    `${r.no} ${ccyLabel(r.ccy)} ${r.amount}`,
  );
  check(
    `单据 · 付款流水 ${payTx.id} 打开付款确认单`,
    p.kind === "付款确认单" && p.amount === payTx.amount && p.accountId === payTx.accountId,
    `${p.no} ${ccyLabel(p.ccy)} ${p.amount}`,
  );
  for (const cat of ["借款提款", "偿还借款本金", "投资项目付款"]) {
    const t = db.transactions.find((x) => x.category === cat && x.date >= "2026-01-01")!;
    const d = fundDocOf(t.id);
    check(
      `单据 · ${cat}流水 ${t.id} 有关联确认单即可打开，但不计入经营现金流`,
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
  check("单据 · 确认单台账起点（2026-01-01）之前的流水显示“未关联单据”", !fundDocOf(old.id), `${old.id} ${old.date}`);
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
    `币种 · ${label} · 币种分组合计 = 资金余额，分组只有人民币／美元／加元／其他`,
    near(bucketSum, bal.balance ?? 0) && dist.buckets.every((b) => CCY_BUCKETS.includes(b.key)),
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

/* ---------- 1. 资金集中度 ---------- */
{
  const c = concentration(DATE);
  const fc = financeCompanyBalance(DATE);
  check(
    "集中度 · 2026-11-13：财务公司存款 ÷ 当日有效限额（2026—2027年度 12亿元）",
    c.quota?.id === "DQ-2026" && near(c.rate, (fc ?? 0) / 1_200_000_000, 1e-9),
    `存款 ${wan(fc)} 万元 ÷ 限额 ${wan(c.quota?.amount)} 万元 = ${c.rate == null ? "—" : (c.rate * 100).toFixed(2)}%（超过100%按实际显示）`,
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
    `逾期 · ${label} · 国企＋民营＋外资＋未提供 = 全部企业`,
    near(partSum, all.total) && parts.reduce((t, p) => t + p.shown.length, 0) === all.shown.length,
    `${NATURES.map((n, i) => `${n} ${wan(parts[i].total)}`).join("、")}；全部 ${wan(all.total)} 万元`,
  );
}
{
  const rows = overdueRows(subtree("HQ"), DATE);
  const master = new Map(db.supplierMaster.map((m) => [m.name, m.nature]));
  const unlisted = rows.filter((r) => !master.has(r.creditor));
  check(
    "逾期 · 性质只取供应商主数据：主数据未收录的列为“未提供”，不按中小企业或非国企推断为民营",
    rows.every((r) => r.nature === (master.get(r.creditor) ?? "未提供")) && unlisted.length > 0,
    `主数据未收录 ${unlisted.length} 笔：${[...new Set(unlisted.map((r) => r.creditor))].join("、")}`,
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
