/** 资金管理页与综合总览资金卡片共用的查询。 */
import { db } from "@/data";
import type { Account } from "@/data/types";
import { sum, toWan } from "./format";
import { fxMonthRate, fxRateAsOf } from "./metric";
import {
  childrenOf,
  monthEnd,
  monthLabel,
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
      return ok(toWan(flow.total("revenue")), "万元", cumLabel, "本年累计至实际数据月份，不是单月发生额");
    case "opProfit":
      return ok(toWan(flow.total("opProfit")), "万元", cumLabel, "本年累计至实际数据月份，不是单月发生额");
    case "opCash":
      return ok(toWan(flow.total("opCashFlow")), "万元", cumLabel, "本年累计至实际数据月份，不是单月发生额");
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
        ? ok(p.value, p.unit, cumLabel, "来源期间值，未按月平均或年化")
        : empty("万元/人", "未取得该累计期间的全员劳动生产率", cumLabel);
    }
    case "totalProfit":
      return extras.some((x) => !x || x.totalProfit == null)
        ? empty("万元", "未取得该累计期间的利润总额", cumLabel)
        : ok(toWan(sum(extras, (x) => x?.totalProfit ?? 0)), "万元", cumLabel, "本年累计至实际数据月份，不是单月利润");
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
              ? "累计销售收现／累计营业收入，不是各月比率的平均"
              : "累计研发经费投入／累计营业收入，不是各月比率的平均",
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
  collected: number;
  retained: number;
  count: number;
  missing: number;
}

function totalsOf(orgIds: string[], date: string): Totals {
  const t: Totals = { balance: 0, available: 0, restricted: 0, collected: 0, retained: 0, count: 0, missing: 0 };
  for (const r of accountRows(orgIds, date)) {
    t.count += 1;
    if (r.balanceCny == null || r.availableCny == null) {
      t.missing += 1;
      continue;
    }
    t.balance += r.balanceCny;
    t.available += r.availableCny;
    t.restricted += r.restrictedCny ?? 0;
    if (r.acc.poolRole === "collected") t.collected += r.balanceCny;
    else t.retained += r.balanceCny;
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

/** 总部资金集中度（V2.3 原口径）：归集至财务公司的余额 ÷ 总部含下级银行账户余额。 */
export function concentration(asOf: string) {
  const t = totalsOf(subtree("HQ"), asOf);
  const denom = t.collected + t.retained;
  return {
    rate: t.missing || denom <= 0 ? null : t.collected / denom,
    asOf,
    missing: t.missing > 0 || t.count === 0,
  };
}

export type Dim = "institution" | "region" | "type" | "country" | "bankNature" | "ccy";

export const DIMENSIONS: { value: Dim; label: string }[] = [
  { value: "institution", label: "开户机构类别" },
  { value: "region", label: "境内／境外" },
  { value: "type", label: "账户类型" },
  { value: "country", label: "境外开户地区" },
  { value: "bankNature", label: "银行性质" },
  { value: "ccy", label: "币种" },
];

export const CCY_NAME: Record<string, string> = { CNY: "人民币", USD: "美元", EUR: "欧元" };
export const ccyLabel = (ccy: string) => `${CCY_NAME[ccy] ?? ccy} ${ccy}`;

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
      return ccyLabel(a.ccy);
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
  buckets.sort((a, b) => (b.balance ?? -1) - (a.balance ?? -1) || a.key.localeCompare(b.key, "zh"));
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

/** 收付流水是否覆盖 from—to：每个月的流水来源业务日须不早于该月月末（当月为 to）。 */
export function flowCoverage(from: string, to: string) {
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
  const missing = months.filter((mo) => {
    const src = db.sources[`SRC-TX-${mo}`];
    const need = mo === to.slice(0, 7) ? to : monthEnd(mo);
    return !src?.bizDate || src.bizDate < need;
  });
  return { covered: months.length > 0 && missing.length === 0, months, missing };
}

export function flowSpan(asOf: string, span: "day" | "month") {
  if (span === "month") {
    const from = `${asOf.slice(0, 7)}-01`;
    return { from, to: asOf };
  }
  return { from: asOf, to: asOf };
}

/* ---------------- 经营现金流抵消（V2.3 原口径：报表抵消明细） ---------------- */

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

const nullableSum = (vals: (number | null)[]) => (vals.some((v) => v == null) ? null : sum(vals, (v) => v ?? 0));

export function cashElimination(scope: Scope, focus: string | null) {
  const w = reportWindow(scope.asOf);
  const period = w && windowComplete(w) ? windowLabel(w) : "未取得完整累计月份";
  const res = reportFor(scope.orgId, scope.sub);
  if (!w || !windowComplete(w) || !res.reportId)
    return { report: "", period, rows: [] as ElimRow[] };
  const report = `${reportName(res.reportId)}（${reportBasis(res.reportId)}）`;
  const flow = flowSet(res.reportId, w.months);
  const headline = flow.missing.length ? null : flow.total("opCashFlow");
  if (reportBasis(res.reportId) !== "合并")
    return {
      report,
      period,
      rows: [
        {
          key: scope.orgId,
          orgId: scope.orgId,
          label: orgName(scope.orgId),
          before: null,
          adjust: null,
          after: headline,
          expandable: false,
          layer: false,
        },
      ],
    };
  const lines = db.cashElimLines.filter((l) => l.reportId === res.reportId && w.months.includes(l.month));
  const leaves = [...new Set(lines.filter((l) => l.entityId).map((l) => l.entityId!))].map((entityId) => {
    const ls = lines.filter((l) => l.entityId === entityId);
    const full = ls.length === w.months.length;
    return {
      key: entityId,
      orgId: ls[0].orgId,
      label: ls[0].label,
      before: full ? nullableSum(ls.map((l) => l.before)) : null,
      adjust: full ? nullableSum(ls.map((l) => l.adjust)) : null,
      after: full ? nullableSum(ls.map((l) => l.after)) : null,
      expandable: false,
      layer: false,
    };
  });
  const layerLines = lines.filter((l) => !l.entityId);
  const layerFull = layerLines.length === w.months.length;
  const layer: ElimRow | null = layerLines.length
    ? {
        key: "LAYER",
        orgId: null,
        label: "合并层调整",
        before: layerFull ? nullableSum(layerLines.map((l) => l.before)) : null,
        adjust: layerFull ? nullableSum(layerLines.map((l) => l.adjust)) : null,
        after: layerFull ? nullableSum(layerLines.map((l) => l.after)) : null,
        expandable: false,
        layer: true,
      }
    : null;
  const inScope = new Set(scopeOrgIds(scope));
  const rows: ElimRow[] = [];
  if (focus) {
    const set = new Set(subtree(focus).filter((id) => inScope.has(id)));
    for (const l of leaves) if (l.orgId && set.has(l.orgId)) rows.push(l);
  } else if (scope.sub) {
    for (const l of leaves) if (l.orgId === scope.orgId) rows.push(l);
    for (const c of childrenOf(scope.orgId)) {
      const set = new Set(subtree(c.id).filter((id) => inScope.has(id)));
      const ls = leaves.filter((l) => l.orgId && set.has(l.orgId));
      if (!ls.length) continue;
      rows.push(
        ls.length === 1
          ? ls[0]
          : {
              key: c.id,
              orgId: c.id,
              label: orgName(c.id),
              before: nullableSum(ls.map((l) => l.before)),
              adjust: nullableSum(ls.map((l) => l.adjust)),
              after: nullableSum(ls.map((l) => l.after)),
              expandable: true,
              layer: false,
            },
      );
    }
    if (layer) rows.push(layer);
  } else {
    for (const l of leaves) if (l.orgId === scope.orgId) rows.push(l);
    if (layer) rows.push(layer);
  }
  return { report, period, rows };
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

export interface OverdueRow {
  id: string;
  orgId: string;
  creditor: string;
  nature: string;
  natureRaw: string | null;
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
      out.push({
        id: inst.id,
        orgId: o.orgId,
        creditor: o.supplier,
        nature: o.creditorNature ?? "未提供",
        natureRaw: o.creditorNatureRaw ?? null,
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

export function overdueSummary(rows: OverdueRow[], nature: string) {
  const overdue = rows.filter((r) => r.overdue != null && r.overdue > 0);
  const shown = nature === "国企" || nature === "民营" || nature === "未提供" ? overdue.filter((r) => r.nature === nature) : overdue;
  const conv = shown.filter((r) => r.overdueCny != null);
  return {
    shown,
    total: sum(conv, (r) => r.overdueCny ?? 0),
    missingFx: shown.length - conv.length,
    missingDue: rows.filter((r) => r.due == null && r.unpaid > 0).length,
    notDue: rows.filter((r) => r.overdue === 0 && r.unpaid > 0).length,
  };
}
