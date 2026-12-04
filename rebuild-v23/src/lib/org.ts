import { db } from "@/data";
import type { Org } from "@/data/types";

export const DEFAULT_ASOF = "2026-11-13";
const CONS_REPORT = "REP-HQ-CONS";

export interface Scope {
  orgId: string;
  sub: boolean;
  period: "H1";
  asOf: string;
}

export interface ReportWindow {
  /** 最近一个已取得的月份（YYYY-MM） */
  month: string;
  /** 该月月末 */
  end: string;
  year: string;
  /** 本年已取得的月份 */
  months: string[];
}

const orgMap = new Map<string, Org>(db.orgs.map((o) => [o.id, o]));

export const getOrg = (id: string) => orgMap.get(id);
export const orgName = (id: string) => orgMap.get(id)?.name ?? id;
export const childrenOf = (id: string) => db.orgs.filter((o) => o.parentId === id);

/** 按组织主数据判断是否为总部；资金集中度只在总部展示。 */
export const isHeadquarters = (id: string) => orgMap.get(id)?.type === "总部";

/** 页面显示名：“下属单位X”显示为“所属单位X”，三级单位保持原名。 */
export function displayLabel(name: string): string {
  if (name.startsWith("下属三级单位")) return name;
  if (name.startsWith("下属单位")) return `所属单位${name.slice(4)}`;
  return name;
}

export function orgDisplayName(id: string): string {
  const o = orgMap.get(id);
  return o ? displayLabel(o.name) : id;
}

export function subtree(id: string): string[] {
  const out = [id];
  for (const c of childrenOf(id)) out.push(...subtree(c.id));
  return out;
}

export function ancestors(id: string): Org[] {
  const out: Org[] = [];
  let o = orgMap.get(id);
  while (o) {
    out.unshift(o);
    o = o.parentId ? orgMap.get(o.parentId) : undefined;
  }
  return out;
}

export const scopeOrgIds = (s: Pick<Scope, "orgId" | "sub">) => (s.sub ? subtree(s.orgId) : [s.orgId]);

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, "0")}`;
}

export const monthLabel = (m: string) => `${m.slice(0, 4)}年${Number(m.slice(5))}月`;
export const monthEndLabel = (d: string) => `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月末`;

/** 某月的月报（利润表、资产负债表）是否截至 asOf 已取得：来源业务日须为该月月末且不晚于 asOf。 */
function monthReady(reportId: string, month: string, asOf: string): boolean {
  const end = monthEnd(month);
  if (end > asOf) return false;
  const flow = db.flows.find((f) => f.reportId === reportId && f.month === month);
  const fs = flow ? db.sources[flow.src] : undefined;
  if (!flow || !fs || fs.bizDate !== end) return false;
  const bal = db.balances.find((b) => b.reportId === reportId && b.date === end);
  const bs = bal ? db.sources[bal.src] : undefined;
  return !!bal && !!bs && bs.bizDate === end;
}

/** 截至 asOf 可用的报表窗口：最近一个已取得月份及本年已取得月份。 */
export function reportWindow(asOf: string): ReportWindow | null {
  const months = [...new Set(db.flows.filter((f) => f.reportId === CONS_REPORT).map((f) => f.month))]
    .filter((m) => monthReady(CONS_REPORT, m, asOf))
    .sort();
  const last = months[months.length - 1];
  if (!last) return null;
  const year = last.slice(0, 4);
  const got: string[] = [];
  for (let i = 1; i <= Number(last.slice(5)); i++) {
    const m = `${year}-${String(i).padStart(2, "0")}`;
    if (monthReady(CONS_REPORT, m, asOf)) got.push(m);
  }
  return { month: last, end: monthEnd(last), year, months: got };
}

export function windowComplete(w: ReportWindow): boolean {
  return w.months.length === Number(w.month.slice(5)) && w.months[0] === `${w.year}-01`;
}

export function windowLabel(w: ReportWindow): string {
  if (!windowComplete(w)) return monthLabel(w.month);
  const a = Number(w.months[0].slice(5));
  const b = Number(w.month.slice(5));
  return a === b ? `${w.year}年${a}月累计` : `${w.year}年${a}—${b}月累计`;
}

/** 报表口径的查询范围：asOf 取报表窗口月末。 */
export function reportScope(s: Scope): Scope | null {
  const w = reportWindow(s.asOf);
  return w ? { orgId: s.orgId, sub: s.sub, period: "H1", asOf: w.end } : null;
}

export function parseScope(params: URLSearchParams | null, fallback = DEFAULT_ASOF): Scope {
  const org = params?.get("org");
  const asof = params?.get("asof");
  return {
    orgId: org && orgMap.has(org) ? org : "HQ",
    sub: params?.get("sub") !== "0",
    period: "H1",
    asOf: asof && isValidDate(asof) ? asof : fallback,
  };
}

export function scopeParams(s: Scope): Record<string, string> {
  return { org: s.orgId, sub: s.sub ? "1" : "0", asof: s.asOf };
}