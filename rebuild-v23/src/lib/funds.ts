/** 资金管理页与综合总览资金卡片共用的查询。 */
import { db } from "@/data";
import type { Account, DepositQuota, FundDoc, NatureCode, Source, SupplierMaster, Transaction } from "@/data/types";
import { sum, toWan } from "./format";
import { fxMonthRate, fxRateAsOf } from "./metric";
import {
  childrenOf,
  monthEnd,
  monthLabel,
  orgDisplayName,
  orgName,
  reportWindow,
  scopeOrgIds,
  subtree,
  windowComplete,
  windowLabel,
  type Scope,
} from "./org";

/* ---------------- 报表 ---------------- */

export function reportFor(orgId: string, sub: boolean) {
  const rule = db.reportRules.find((r) => r.orgId === orgId && (r.sub === "any" || r.sub === sub));
  if (rule) return { reportId: rule.reportId, status: "ok" as const, text: rule.note };
  return db.orgs.find((o) => o.id === orgId)?.type === "分支机构"
    ? { reportId: null, status: "no_statement" as const, text: "分支机构不对应独立报告主体" }
    : { reportId: null, status: "no_report" as const, text: "该范围无对应报表" };
}

export const reportName = (id: string) => db.reports.find((r) => r.id === id)?.name ?? id;
export const reportBasis = (id: string) =>
  db.reports.find((r) => r.id === id)?.basis === "consolidated" ? "合并" : "个别";

type FlowKey = "revenue" | "opProfit" | "netProfit" | "opCashFlow" | "opCost";

function flowSet(reportId: string, months: string[]) {
  const recs = months.map((m) => db.flows.find((f) => f.reportId === reportId && f.month === m));
  return {
    missing: months.filter((_, i) => !recs[i]),
    total: (k: FlowKey) => sum(recs, (r) => r?.values[k] ?? 0),
  };
}

export const balanceOf = (reportId: string, date: string) =>
  db.balances.find((b) => b.reportId === reportId && b.date === date) ?? null;

export type ReportMetricKey =
  | "totalProfit"
  | "roe"
  | "lev"
  | "rd"
  | "labor"
  | "cashRate"
  | "revenue"
  | "opProfit"
  | "assets"
  | "liab"
  | "opCash";

export interface ReportMetric {
  value: number | null;
  unit: string;
  note: string;
  period: string;
  basis: string;
  dataDate: string | null;
}

const unitOf = (k: ReportMetricKey) =>
  k === "labor" ? "万元/人" : k === "lev" || k === "roe" || k === "rd" || k === "cashRate" ? "%" : "万元";

/** 一利五率及经营、资产指标：取截至查询日已取得的月报，按本年累计或期末取数。 */
export function reportMetric(key: ReportMetricKey, scope: Scope): ReportMetric {
  const w = reportWindow(scope.asOf);
  const res = reportFor(scope.orgId, scope.sub);
  const basis = res.reportId ? `${reportName(res.reportId)}（${reportBasis(res.reportId)}）` : "";
  const empty = (unit: string, note: string, period: string): ReportMetric => ({
    value: null,
    unit,
    note,
    period,
    basis,
    dataDate: null,
  });
  if (!w) return empty(unitOf(key), "未取得不晚于该日的月度报表", "—");
  const cumLabel = windowComplete(w) ? windowLabel(w) : "累计月份不完整";
  const endLabel = `${monthLabel(w.month)}末`;
  if (!res.reportId) return empty(key === "labor" ? "万元/人" : "万元", res.text, cumLabel);
  const reportId = res.reportId;
  const ok = (value: number, unit: string, period: string, note = ""): ReportMetric => ({
    value,
    unit,
    note,
    period,
    basis,
    dataDate: w.end,
  });

  if (key === "lev" || key === "assets" || key === "liab") {
    const b = balanceOf(reportId, w.end);
    if (!b) return empty(key === "lev" ? "%" : "万元", `未取得${w.end}资产负债表`, endLabel);
    if (key === "assets") return ok(toWan(b.values.totalAssets), "万元", endLabel);
    if (key === "liab") return ok(toWan(b.values.totalLiab), "万元", endLabel);
    return b.values.totalAssets <= 0
      ? empty("%", "资产总额不为正", endLabel)
      : ok((b.values.totalLiab / b.values.totalAssets) * 100, "%", endLabel);
  }

  const flow = flowSet(reportId, w.months);
  if (!windowComplete(w) || flow.missing.length)
    return empty(unitOf(key), "该累计月份的月报未齐，未按缺失月份补数", cumLabel);
  const extras = w.months.map((m) => db.reportExtras.find((x) => x.reportId === reportId && x.month === m) ?? null);

  switch (key) {
    case "revenue":
      return ok(toWan(flow.total("revenue")), "万元", cumLabel);
    case "opProfit":
      return ok(toWan(flow.total("opProfit")), "万元", cumLabel);
    case "opCash":
      return ok(toWan(flow.total("opCashFlow")), "万元", cumLabel);
    case "roe": {
      const open = balanceOf(reportId, `${Number(w.year) - 1}-12-31`);
      const close = balanceOf(reportId, w.end);
      if (!open || !close) return empty("%", "未取得净资产收益率所需的期初期末净资产", cumLabel);
      const avg = (open.values.netAssets + close.values.netAssets) / 2;
      return avg <= 0
        ? empty("%", "平均净资产不为正，不适宜计算", cumLabel)
        : ok((flow.total("netProfit") / avg) * 100, "%", cumLabel, "累计净利润／平均净资产，未年化");
    }
    case "labor": {
      const p = db.laborPoints.find(
        (l) => l.reportId === reportId && l.periodStart === `${w.year}-01-01` && l.periodEnd === w.end,
      );
      return p && p.value != null
        ? ok(p.value, p.unit, cumLabel)
        : empty("万元/人", "未取得该累计期间的全员劳动生产率", cumLabel);
    }
    case "totalProfit":
      return extras.some((x) => !x || x.totalProfit == null)
        ? empty("万元", "未取得该累计期间的利润总额", cumLabel)
        : ok(toWan(sum(extras, (x) => x?.totalProfit ?? 0)), "万元", cumLabel);
    default: {
      const field = key === "cashRate" ? "salesCash" : "rdExpense";
      if (extras.some((x) => !x || x[field] == null))
        return empty(
          "%",
          `未取得${key === "cashRate" ? "营业收现率" : "研发经费投入强度"}所需的同一累计期间数据`,
          cumLabel,
        );
      const rev = flow.total("revenue");
      return rev <= 0
        ? empty("%", "营业收入不为正，未计算比例", cumLabel)
        : ok(
            (sum(extras, (x) => x?.[field] ?? 0) / rev) * 100,
            "%",
            cumLabel,
            key === "cashRate"
              ? "累计销售收现／累计营业收入"
              : "累计研发经费投入／累计营业收入",
          );
    }
  }
}

/** 指标明细：本级与各直属单位分别取各自报表。 */
export function reportMetricRows(key: ReportMetricKey, scope: Scope) {
  const rows = scope.sub
    ? [
        { id: scope.orgId, label: "本级", sub: false },
        ...childrenOf(scope.orgId).map((o) => ({ id: o.id, label: orgName(o.id), sub: true })),
      ]
    : [{ id: scope.orgId, label: orgName(scope.orgId), sub: false }];
  return rows.map((r) => ({ ...r, metric: reportMetric(key, { ...scope, orgId: r.id, sub: r.sub }) }));
}

/* ---------------- 账户余额 ---------------- */

const accountBalance = (accountId: string, date: string) =>
  db.accountBalances.find((b) => b.accountId === accountId && b.date === date) ?? null;

function restrictedOn(accountId: string, date: string) {
  const recs = db.restrictions.filter((r) => r.accountId === accountId && r.start <= date && (!r.end || r.end >= date));
  const bal = accountBalance(accountId, date)?.balance ?? 0;
  const byTag = new Map<string, number>();
  for (const r of recs) byTag.set(r.fundTag, Math.max(byTag.get(r.fundTag) ?? 0, r.fullBalance ? bal : r.amount));
  return sum([...byTag.values()], (v) => v);
}

export const bankAccountsOf = (orgIds: string[]) => {
  const set = new Set(orgIds);
  return db.accounts.filter((a) => a.kind === "bank" && set.has(a.orgId));
};

export interface AccountRow {
  acc: Account;
  balance: number | null;
  balanceCny: number | null;
  restricted: number | null;
  restrictedCny: number | null;
  availableCny: number | null;
  snapshot: boolean;
  date: string;
}

/** 范围内银行账户在 date 的余额；没有当日快照的账户余额为空，不取其他日期。 */
export function accountRows(orgIds: string[], date: string): AccountRow[] {
  return bankAccountsOf(orgIds).map((acc) => {
    const b = accountBalance(acc.id, date);
    const fx = fxRateAsOf(acc.ccy, date);
    const balance = b ? b.balance : null;
    const restricted = b ? restrictedOn(acc.id, date) : null;
    return {
      acc,
      balance,
      balanceCny: balance != null && fx ? balance * fx.rate : null,
      restricted,
      restrictedCny: restricted != null && fx ? restricted * fx.rate : null,
      availableCny: balance != null && restricted != null && fx ? (balance - restricted) * fx.rate : null,
      snapshot: !!b,
      date,
    };
  });
}

interface Totals {
  balance: number;
  available: number;
  restricted: number;
  count: number;
  missing: number;
}

function totalsOf(orgIds: string[], date: string): Totals {
  const t: Totals = { balance: 0, available: 0, restricted: 0, count: 0, missing: 0 };
  for (const r of accountRows(orgIds, date)) {
    t.count += 1;
    if (r.balanceCny == null || r.availableCny == null) {
      t.missing += 1;
      continue;
    }
    t.balance += r.balanceCny;
    t.available += r.availableCny;
    t.restricted += r.restrictedCny ?? 0;
  }
  return t;
}

/** 资金余额、可用、受限（折人民币，元）。任一账户缺当日快照则整体缺失。 */
export function balanceSummary(scope: Pick<Scope, "orgId" | "sub" | "asOf">) {
  const t = totalsOf(scopeOrgIds(scope), scope.asOf);
  if (!t.count) return { balance: null, available: null, restricted: null, missing: false, empty: true };
  if (t.missing) return { balance: null, available: null, restricted: null, missing: true, empty: false };
  return { balance: t.balance, available: t.available, restricted: t.restricted, missing: false, empty: false };
}

/** 查询日有效的金融服务框架协议存款限额：生效日 ≤ 查询日 ≤ 到期日。 */
export function effectiveQuota(asOf: string): DepositQuota | null {
  return (
    db.depositQuotas
      .filter((q) => q.effective <= asOf && (!q.expiry || asOf <= q.expiry))
      .sort((a, b) => (a.effective < b.effective ? 1 : -1))[0] ?? null
  );
}

/** 海工整体在财务公司的存款余额（折人民币，元）；任一财务公司账户缺当日快照即为空。 */
export function financeCompanyBalance(asOf: string): number | null {
  const rows = accountRows(subtree("HQ"), asOf).filter((r) => r.acc.institutionClass === "财务公司");
  if (!rows.length || rows.some((r) => r.balanceCny == null)) return null;
  return sum(rows, (r) => r.balanceCny ?? 0);
}

/**
 * 资金集中度（海工整体）：查询日财务公司存款余额 ÷ 查询日有效的协议存款限额。
 * 不随管理组织筛选改变；余额或有效限额缺失、限额为 0 时为空；超过 100% 按实际显示。
 */
export function concentrationOf(balance: number | null, quota: Pick<DepositQuota, "amount"> | null) {
  const reason =
    balance == null ? "未取得查询日财务公司存款余额" : !quota ? "查询日无有效存款限额" : quota.amount === 0 ? "存款限额为 0" : "";
  return { rate: reason || !quota || balance == null ? null : balance / quota.amount, reason };
}

export function concentration(asOf: string) {
  const balance = financeCompanyBalance(asOf);
  const quota = effectiveQuota(asOf);
  return { asOf, balance, quota, ...concentrationOf(balance, quota) };
}

/**
 * 主数据缺失分类属性时的兜底类别。Demo 主数据已补齐，正常不应出现；
 * 保留它们是为了真实数据缺失时如实显示，而不是自动归入某一业务类别。
 */
export const MISSING_KEYS = ["未提供", "未分类"] as const;

/** 账户用途：取账户登记的用途，与账户类型（基本户／一般户／专户）分开。 */
export const accountUsage = (a: Account) => a.usage ?? a.specialUse ?? a.purpose ?? "未提供";

export type Dim = "institution" | "region" | "type" | "country" | "bankNature" | "ccy";

export const DIMENSIONS: { value: Dim; label: string }[] = [
  { value: "institution", label: "开户机构类别" },
  { value: "region", label: "境内／境外" },
  { value: "type", label: "账户类型" },
  { value: "country", label: "境外开户地区" },
  { value: "bankNature", label: "银行性质" },
  { value: "ccy", label: "币种" },
];

export const CCY_NAME: Record<string, string> = { CNY: "人民币", USD: "美元", EUR: "欧元", CAD: "加元" };
export const ccyLabel = (ccy: string) => `${CCY_NAME[ccy] ?? ccy} ${ccy}`;

/** 币种分布分组：人民币、美元、加元单列，其余币种归入“其他”，按此固定顺序展示。清单仍显示真实币种。 */
const CCY_BUCKET: Record<string, string> = { CNY: "人民币", USD: "美元", CAD: "加元" };
export const CCY_BUCKETS = ["人民币", "美元", "加元", "其他"];
export const ccyBucket = (ccy: string) => CCY_BUCKET[ccy] ?? "其他";

export function bucketKey(r: AccountRow, dim: Dim): string | null {
  const a = r.acc;
  switch (dim) {
    case "institution":
      return a.institutionClass ?? "未分类";
    case "region":
      return a.region ?? "未提供";
    case "type":
      return a.acctType ?? "未分类";
    case "country":
      return a.region === "境外" ? (a.country ?? "未提供") : null;
    case "bankNature":
      return a.institutionClass === "财务公司" ? null : (a.bankNature ?? "未提供");
    default:
      return ccyBucket(a.ccy);
  }
}

/** 账户数按账户标识（同一账户的多币种分户合并）去重。 */
export const accountCount = (rows: AccountRow[]) => new Set(rows.map((r) => r.acc.groupId || r.acc.id)).size;

export interface Bucket {
  key: string;
  balance: number | null;
  share: number | null;
  accounts: number;
  lines: number;
}

export function distribution(rows: AccountRow[], dim: Dim) {
  const pool = rows.filter((r) => bucketKey(r, dim) != null);
  const denom = sum(pool, (r) => r.balanceCny ?? 0);
  const groups = new Map<string, AccountRow[]>();
  for (const r of pool) {
    const k = bucketKey(r, dim)!;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const buckets: Bucket[] = [...groups.entries()].map(([key, rs]) => {
    const conv = rs.filter((r) => r.balanceCny != null);
    const balance = conv.length ? sum(conv, (r) => r.balanceCny ?? 0) : null;
    return {
      key,
      balance,
      share: balance == null ? null : denom > 0 ? (balance / denom) * 100 : balance === 0 ? 0 : null,
      accounts: accountCount(rs),
      lines: rs.length,
    };
  });
  if (dim === "ccy") buckets.sort((a, b) => CCY_BUCKETS.indexOf(a.key) - CCY_BUCKETS.indexOf(b.key));
  else buckets.sort((a, b) => (b.balance ?? -1) - (a.balance ?? -1) || a.key.localeCompare(b.key, "zh"));
  return {
    buckets,
    denom,
    unconverted: pool.filter((r) => r.snapshot && r.balanceCny == null).length,
    overseasOnly: dim === "country",
  };
}

/* ---------------- 收付款 ---------------- */

export const txCny = (t: { amount: number; ccy: string; date: string }) => t.amount * fxMonthRate(t.ccy, t.date);

const accountOrg = new Map(db.accounts.map((a) => [a.id, a.orgId]));

export function flowQuery(orgIds: string[], from: string, to: string, accountId?: string) {
  const set = new Set(orgIds);
  const rows = db.transactions.filter(
    (t) =>
      t.status === "success" &&
      t.date >= from &&
      t.date <= to &&
      set.has(accountOrg.get(t.accountId) ?? "") &&
      (!accountId || t.accountId === accountId),
  );
  const biz = rows.filter((t) => !t.internal);
  const recv = sum(
    biz.filter((t) => t.direction === "in"),
    txCny,
  );
  const pay = sum(
    biz.filter((t) => t.direction === "out"),
    txCny,
  );
  return { recv, pay, rows, biz };
}

export interface FlowUnitRow {
  id: string;
  selfOnly: boolean;
  label: string;
  recv: number;
  pay: number;
  count: number;
}

/** 收付款按单位汇总：本级与各直属单位（含其下级）。 */
export function flowUnits(scope: Scope, from: string, to: string): FlowUnitRow[] {
  const inScope = new Set(scopeOrgIds(scope));
  const row = (id: string, selfOnly: boolean, label: string, orgIds: string[]): FlowUnitRow => {
    const q = flowQuery(orgIds, from, to);
    return { id, selfOnly, label, recv: q.recv, pay: q.pay, count: q.biz.length };
  };
  if (!scope.sub) {
    const r = row(scope.orgId, true, orgName(scope.orgId), [scope.orgId]);
    return r.count ? [r] : [];
  }
  const out: FlowUnitRow[] = [];
  const self = row(scope.orgId, true, "本级", [scope.orgId]);
  if (self.count) out.push(self);
  for (const c of childrenOf(scope.orgId)) {
    if (!inScope.has(c.id)) continue;
    const r = row(c.id, false, orgName(c.id), subtree(c.id).filter((id) => inScope.has(id)));
    if (r.count) out.push(r);
  }
  return out;
}

/** 收付款按账户汇总 */
export function flowAccounts(orgIds: string[], from: string, to: string) {
  const q = flowQuery(orgIds, from, to);
  const byAcc = new Map<string, { recv: number; pay: number; n: number }>();
  for (const t of q.biz) {
    const cur = byAcc.get(t.accountId) ?? { recv: 0, pay: 0, n: 0 };
    if (t.direction === "in") cur.recv += txCny(t);
    else cur.pay += txCny(t);
    cur.n += 1;
    byAcc.set(t.accountId, cur);
  }
  return {
    recv: q.recv,
    pay: q.pay,
    biz: q.biz,
    accounts: [...byAcc.entries()].map(([id, v]) => ({ id, ...v, acc: db.accounts.find((a) => a.id === id) })),
  };
}

/** from—to 跨越的月份（YYYY-MM）。 */
function monthsBetween(from: string, to: string) {
  const months: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  while (`${y}-${String(m).padStart(2, "0")}` <= to.slice(0, 7)) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

/** 收付流水某月对某单位是否已取得：来源业务日不早于该月月末（当月为 to），且覆盖该单位。 */
function monthSource(mo: string, to: string, orgId: string | null, sources: Record<string, Source>) {
  const src = sources[`SRC-TX-${mo}`];
  const need = mo === to.slice(0, 7) ? to : monthEnd(mo);
  if (!src?.bizDate || src.bizDate < need) return null;
  if (orgId && src.orgIds && !src.orgIds.includes(orgId)) return null;
  return src;
}

/** 收付流水是否覆盖 from—to；opsOnly 为只含经营类收付的月份。 */
export function flowCoverage(from: string, to: string, sources: Record<string, Source> = db.sources) {
  const months = monthsBetween(from, to);
  const missing = months.filter((mo) => !monthSource(mo, to, null, sources));
  const opsOnly = months.filter((mo) => sources[`SRC-TX-${mo}`]?.coverage === "经营类");
  return { covered: months.length > 0 && missing.length === 0, months, missing, opsOnly };
}

export function flowSpan(asOf: string, span: "day" | "month") {
  if (span === "month") {
    const from = `${asOf.slice(0, 7)}-01`;
    return { from, to: asOf };
  }
  return { from: asOf, to: asOf };
}

/* ---------------- 收付款确认单 ---------------- */

const docByTx = new Map(db.fundDocs.filter((d) => d.txId).map((d) => [d.txId!, d]));

/** 交易流水关联的确认单；只按流水编号关联，不按金额匹配。 */
export const fundDocOf = (txId: string): FundDoc | null => docByTx.get(txId) ?? null;

/* ---------------- 经营活动现金流净额（按收付款确认单计算） ---------------- */

export interface ElimRow {
  key: string;
  orgId: string | null;
  label: string;
  before: number | null;
  adjust: number | null;
  after: number | null;
  expandable: boolean;
  layer: boolean;
  total?: boolean;
}

/** 卡片累计期间：报表窗口所在年度 1 月 1 日至窗口月末。 */
export function ocfPeriod(asOf: string) {
  const w = reportWindow(asOf);
  if (!w || !windowComplete(w)) return null;
  return { from: `${w.year}-01-01`, to: w.end, label: windowLabel(w) };
}

/** 对方单位性质：只按确认单上的对方单位编码判断；编码缺失或在两份主数据中都查不到时为“未识别”。 */
export type CounterpartyClass = "内部" | "外部" | "未识别";

export interface OcfContext {
  docs: FundDoc[];
  transactions: Transaction[];
  sources: Record<string, Source>;
  accountOrg: Map<string, string>;
  orgCodes: Set<string>;
  merchantCodes: Set<string>;
  docSource: string;
}

export const defaultOcfContext: OcfContext = {
  docs: db.fundDocs,
  transactions: db.transactions,
  sources: db.sources,
  accountOrg,
  orgCodes: new Set(db.orgs.map((o) => o.id)),
  merchantCodes: new Set(db.merchants.map((m) => m.code)),
  docSource: "SRC-SUP-DOC",
};

export function counterpartyClass(code: string | null, ctx: OcfContext = defaultOcfContext): CounterpartyClass {
  if (!code) return "未识别";
  if (ctx.orgCodes.has(code)) return "内部";
  if (ctx.merchantCodes.has(code)) return "外部";
  return "未识别";
}

export const docCny = (d: Pick<FundDoc, "amount" | "ccy" | "bizDate">) => d.amount * fxMonthRate(d.ccy, d.bizDate);

export interface UnitCoverage {
  orgId: string;
  complete: boolean;
  /** 未取得收付流水的月份 */
  missingMonths: string[];
  /** 确认单台账未覆盖整个期间 */
  ledgerGap: boolean;
  /** 期间内没有关联确认单的收付流水 */
  unlinked: string[];
  /** 现金流量分类为“未分类”的确认单 */
  unclassified: string[];
}

/** 某单位某期间的数据是否完整取得：各月流水已取得、确认单台账覆盖全期、每笔流水都有确认单且已分类。 */
export function unitCoverage(orgId: string, from: string, to: string, ctx: OcfContext = defaultOcfContext): UnitCoverage {
  const missingMonths = monthsBetween(from, to).filter((mo) => !monthSource(mo, to, orgId, ctx.sources));
  const ledger = ctx.sources[ctx.docSource];
  const ledgerGap = !ledger?.from || !ledger.bizDate || ledger.from > from || ledger.bizDate < to;
  const linked = new Set(ctx.docs.map((d) => d.txId));
  const unlinked = ctx.transactions
    .filter((t) => t.status === "success" && t.date >= from && t.date <= to && ctx.accountOrg.get(t.accountId) === orgId)
    .filter((t) => !linked.has(t.id))
    .map((t) => t.id);
  const unclassified = ctx.docs
    .filter((d) => d.orgId === orgId && d.bizDate >= from && d.bizDate <= to && d.cashFlowClass === "未分类")
    .map((d) => d.no);
  return {
    orgId,
    complete: missingMonths.length === 0 && !ledgerGap && unlinked.length === 0 && unclassified.length === 0,
    missingMonths,
    ledgerGap,
    unlinked,
    unclassified,
  };
}

export interface OcfResult {
  /** 抵消前、调整、抵消后（元）；数据不完整时为 null，对方单位未识别时调整与抵消后为 null。 */
  before: number | null;
  adjust: number | null;
  after: number | null;
  /** 已取得部分的小计（元），仅供核对，不作为累计值展示。 */
  known: { recv: number; pay: number; innerRecv: number; innerPay: number };
  count: { recv: number; pay: number; innerRecv: number; innerPay: number; unknown: number };
  incomplete: UnitCoverage[];
  unknownDocs: FundDoc[];
}

/**
 * 一组单位在期间内的经营活动确认单汇总：
 * 抵消前 = 经营收款 − 经营付款；调整 = 海工内部经营付款 − 海工内部经营收款；抵消后 = 抵消前 + 调整。
 * 是否内部以对方单位编码对照海工全部管理组织判断，与当前筛选无关；未识别的不按外部处理。
 */
export function ocfOf(orgIds: string[], from: string, to: string, ctx: OcfContext = defaultOcfContext): OcfResult {
  const set = new Set(orgIds);
  const known = { recv: 0, pay: 0, innerRecv: 0, innerPay: 0 };
  const count = { recv: 0, pay: 0, innerRecv: 0, innerPay: 0, unknown: 0 };
  const unknownDocs: FundDoc[] = [];
  for (const d of ctx.docs) {
    if (!set.has(d.orgId) || d.cashFlowClass !== "经营活动" || d.bizDate < from || d.bizDate > to) continue;
    const v = docCny(d);
    const cls = counterpartyClass(d.counterpartyCode, ctx);
    const side = d.direction === "in" ? "recv" : "pay";
    known[side] += v;
    count[side] += 1;
    if (cls === "内部") {
      const inner = d.direction === "in" ? "innerRecv" : "innerPay";
      known[inner] += v;
      count[inner] += 1;
    } else if (cls === "未识别") {
      count.unknown += 1;
      unknownDocs.push(d);
    }
  }
  const incomplete = orgIds.map((id) => unitCoverage(id, from, to, ctx)).filter((c) => !c.complete);
  const before = incomplete.length ? null : known.recv - known.pay;
  const adjust = incomplete.length || unknownDocs.length ? null : known.innerPay - known.innerRecv;
  return {
    before,
    adjust,
    after: before == null || adjust == null ? null : before + adjust,
    known,
    count,
    incomplete,
    unknownDocs,
  };
}

/** 数据不完整、对方未识别时的简短说明。 */
export function ocfIssue(r: Pick<OcfResult, "incomplete" | "unknownDocs">): string {
  const parts: string[] = [];
  if (r.incomplete.length)
    parts.push(
      `${r.incomplete
        .slice(0, 3)
        .map((c) => orgDisplayName(c.orgId))
        .join("、")}${r.incomplete.length > 3 ? `等 ${r.incomplete.length} 个单位` : ""}未取得完整数据`,
    );
  if (r.unknownDocs.length) parts.push(`${r.unknownDocs.length} 张确认单对方单位未识别`);
  return parts.join("；");
}

/** 经营现金流卡片、下钻合计与总览共用：当前筛选范围的抵消后金额。 */
export function operatingCashFlow(scope: Pick<Scope, "orgId" | "sub" | "asOf">) {
  const period = ocfPeriod(scope.asOf);
  if (!period) return { value: null, period, issue: "" };
  const r = ocfOf(scopeOrgIds(scope), period.from, period.to);
  return { value: r.after, period, issue: ocfIssue(r) };
}

/**
 * 按管理组织上下级展开：本级一行，各直属单位（含其下级）各一行，末行合计；
 * 进入某单位后展示该单位本级及其直属单位。行与行不重叠，合计等于各行之和。
 */
export function cashElimination(scope: Scope, focus: string | null) {
  const period = ocfPeriod(scope.asOf);
  const periodLabel = period?.label ?? "未取得完整累计月份";
  if (!period) return { period: periodLabel, rows: [] as ElimRow[], covered: false, issue: "" };
  const inScope = new Set(scopeOrgIds(scope));
  const root = focus && inScope.has(focus) && focus !== scope.orgId ? focus : scope.orgId;
  const expand = scope.sub || root !== scope.orgId;
  const issues: OcfResult[] = [];
  const row = (key: string, orgId: string, label: string, ids: string[], expandable: boolean): ElimRow => {
    const v = ocfOf(ids, period.from, period.to);
    if (v.incomplete.length || v.unknownDocs.length) issues.push(v);
    return { key, orgId, label, before: v.before, adjust: v.adjust, after: v.after, expandable, layer: false };
  };
  const issue = () =>
    ocfIssue({ incomplete: issues.flatMap((v) => v.incomplete), unknownDocs: issues.flatMap((v) => v.unknownDocs) });
  const rows: ElimRow[] = [];
  if (!expand) {
    rows.push(row(root, root, orgDisplayName(root), [root], false));
    return { period: periodLabel, rows, covered: true, issue: issue() };
  }
  rows.push(row(`${root}-self`, root, `${orgDisplayName(root)}本级`, [root], false));
  for (const c of childrenOf(root)) {
    if (!inScope.has(c.id)) continue;
    const ids = subtree(c.id).filter((id) => inScope.has(id));
    rows.push(row(c.id, c.id, orgDisplayName(c.id), ids, ids.length > 1));
  }
  rows.push({
    key: "TOTAL",
    orgId: null,
    label: "合计",
    before: sumOrNull(rows, (r) => r.before),
    adjust: sumOrNull(rows, (r) => r.adjust),
    after: sumOrNull(rows, (r) => r.after),
    expandable: false,
    layer: false,
    total: true,
  });
  return { period: periodLabel, rows, covered: true, issue: issue() };
}

/** 任一行缺失时合计为 null，不把已知小计当作完整合计。 */
function sumOrNull<T>(rows: T[], f: (r: T) => number | null): number | null {
  let t = 0;
  for (const r of rows) {
    const v = f(r);
    if (v == null) return null;
    t += v;
  }
  return t;
}

/** 下钻“返回上一级”的目标：上一级仍在当前范围内且不是范围根时返回上一级，否则回到顶层。 */
export function focusParent(scope: Scope, focus: string): string | null {
  const parent = db.orgs.find((o) => o.id === focus)?.parentId ?? null;
  return parent && parent !== scope.orgId && scopeOrgIds(scope).includes(parent) ? parent : null;
}

/* ---------------- 逾期未付款 ---------------- */

/** 应付台账日：各台账来源业务日中最早的一个 */
export function payableLedgerDate(): string | null {
  let d: string | null = null;
  for (const o of db.payables) {
    const s = db.sources[o.src];
    if (!s?.bizDate) return null;
    if (d == null || s.bizDate < d) d = s.bizDate;
  }
  return d;
}

export function payableCoverage(asOf: string) {
  const ledger = payableLedgerDate();
  return { ledger, covered: !!ledger && asOf <= ledger };
}

/**
 * 企业性质筛选项；性质只取供应商主数据，不按是否中小企业推断，也不把非国企一律视为民营。
 * 主数据未登记性质或未收录的供应商 nature 为 null：只计入“全部企业”，不归入任何一类。
 */
export const NATURES = ["国企", "民营", "外资"] as const satisfies readonly NatureCode[];

const supplierByCode = new Map(db.supplierMaster.map((m) => [m.code, m]));
export const supplierOf = (code: string | null | undefined): SupplierMaster | null =>
  (code && supplierByCode.get(code)) || null;

export interface OverdueRow {
  id: string;
  orgId: string;
  creditor: string;
  supplierCode: string | null;
  nature: NatureCode | null;
  matter: string;
  due: string | null;
  overdue: number | null;
  overdueCny: number | null;
  days: number | null;
  ccy: string;
  unpaid: number;
}

const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5);

export function overdueRows(orgIds: string[], asOf: string): OverdueRow[] {
  const set = new Set(orgIds);
  const out: OverdueRow[] = [];
  for (const o of db.payables) {
    if (!set.has(o.orgId)) continue;
    for (const inst of o.installments) {
      const factDate = inst.fact.match(/\d{4}-\d{2}-\d{2}/)?.[0];
      if (factDate && factDate > asOf) continue;
      const paid = sum(
        inst.discharges.filter((d) => d.date <= asOf),
        (d) => d.amount,
      );
      const unpaid = Math.max(0, inst.amount - paid);
      const net = unpaid - Math.min(unpaid, inst.disputed);
      const overdue = inst.due == null ? null : inst.due < asOf ? net : 0;
      const ccy = o.ccy ?? "CNY";
      const fx = fxRateAsOf(ccy, asOf);
      const master = supplierOf(o.supplierCode);
      out.push({
        id: inst.id,
        orgId: o.orgId,
        creditor: master?.name ?? o.supplier,
        supplierCode: master?.code ?? null,
        nature: master?.nature ?? null,
        matter: inst.label,
        due: inst.due,
        overdue,
        overdueCny: overdue != null && fx ? overdue * fx.rate : null,
        days: overdue != null && overdue > 0 && inst.due ? dayDiff(asOf, inst.due) : null,
        ccy,
        unpaid,
      });
    }
  }
  return out;
}

/** nature 为具体性质时只统计该性质；其他取值（如“all”）为全部企业。缺少应付日期笔数随同一筛选计算。 */
export function overdueSummary(rows: OverdueRow[], nature: string) {
  const picked = (NATURES as readonly string[]).includes(nature) ? rows.filter((r) => r.nature === nature) : rows;
  const shown = picked.filter((r) => r.overdue != null && r.overdue > 0);
  const conv = shown.filter((r) => r.overdueCny != null);
  return {
    shown,
    total: sum(conv, (r) => r.overdueCny ?? 0),
    missingFx: shown.length - conv.length,
    missingDue: picked.filter((r) => r.due == null && r.unpaid > 0).length,
    notDue: picked.filter((r) => r.overdue === 0 && r.unpaid > 0).length,
    /** 未登记企业性质的逾期笔数（只计入全部企业）；正常应为 0。 */
    unclassified: rows.filter((r) => r.nature == null && r.overdue != null && r.overdue > 0).length,
  };
}

/** 缺少应付日期的提示；0 笔时不显示。 */
export const missingDueText = (n: number) => (n > 0 ? `${n}笔缺少应付日期，未计入逾期` : "");
