/** 综合总览“国际化业务”“工程项目管理”卡片所需查询（与 V2.3 原口径一致）。 */
import { db } from "@/data";
import { sum } from "./format";
import { monthEnd, subtree } from "./org";

const engOrg = new Map(db.engProjects.map((p) => [p.id, p.orgId]));
const projectOrg = (id: string) => engOrg.get(id) ?? "";
const bizDate = (src: string) => db.sources[src]?.bizDate ?? "";
const inYearTo = (month: string, upto: string) => month >= `${upto.slice(0, 4)}-01` && month <= upto;

function latestMonth(months: string[], asOf: string): string | null {
  let best: string | null = null;
  for (const m of months) if (/^\d{4}-\d{2}$/.test(m) && monthEnd(m) <= asOf && (!best || m > best)) best = m;
  return best;
}

/** 截至 asOf 最近一个有收入或收入计划的月份 */
export const intlRevenueMonth = (asOf: string) =>
  latestMonth([...db.intlRevenue, ...db.intlRevPlans].map((r) => r.month), asOf);

/** 截至 asOf 最近一个有承揽额的月份 */
export const intlAwardMonth = (asOf: string) => latestMonth(db.intlAwards.map((r) => r.month), asOf);

export function intlOrgSet(orgId: string, selfOnly: boolean, scopeSet: Set<string>): string[] {
  return selfOnly ? (scopeSet.has(orgId) ? [orgId] : []) : subtree(orgId).filter((id) => scopeSet.has(id));
}

export function intlRevenue(orgIds: string[], upto: string) {
  const set = new Set(orgIds);
  const rows = db.intlRevenue.filter((r) => set.has(projectOrg(r.projectId)) && inYearTo(r.month, upto));
  const actual = sum(rows, (r) => r.amount);
  const plans = db.intlRevPlans.filter((r) => set.has(r.orgId) && inYearTo(r.month, upto));
  const plan = plans.length ? sum(plans, (r) => r.amount) : null;
  return { actual, plan, records: rows.length, rate: plan == null || plan === 0 ? null : (actual / plan) * 100 };
}

/**
 * 综合总览国际化柱图取值（万元）：无统计月份或计划、实际均无记录时为空状态；
 * 计划缺失为空值（不当成 0），有计划而无实际记录时实际为 0；完成率沿用计算结果。
 */
export function intlFigure(r: { actual: number; plan: number | null; records: number; rate: number | null }, month: string | null) {
  if (!month) return { rate: null, plan: null, actual: null, empty: true };
  return {
    rate: r.rate,
    plan: r.plan == null ? null : r.plan / 1e4,
    actual: r.actual / 1e4,
    empty: r.plan == null && r.records === 0,
  };
}

export function intlAward(orgIds: string[], upto: string) {
  const set = new Set(orgIds);
  const year = Number(upto.slice(0, 4));
  const rows = db.intlAwards.filter((r) => set.has(projectOrg(r.projectId)) && inYearTo(r.month, upto));
  const actual = sum(rows, (r) => r.amount);
  const targets = db.intlAwardTargets.filter((r) => set.has(r.orgId) && r.year === year);
  const target = targets.length ? sum(targets, (r) => r.amount) : null;
  return { actual, target, records: rows.length, rate: target == null || target === 0 ? null : (actual / target) * 100 };
}

export function pmProjectsOf(orgIds: string[]) {
  const set = new Set(orgIds);
  return db.pmProjects.filter((p) => set.has(p.orgId));
}

/** 项目状态是否截至 asOf 都已取得 */
export const pmStatusKnown = (rows: { src: string }[], asOf: string) =>
  rows.every((r) => {
    const d = bizDate(r.src);
    return d !== "" && asOf >= d;
  });

export function pmStatusDate(rows: { src: string }[]): string | null {
  const dates = [...new Set(rows.map((r) => bizDate(r.src)).filter(Boolean))].sort();
  return dates[dates.length - 1] ?? null;
}

const srcDate = (src: string) => db.sources[src]?.bizDate ?? null;
const minDate = (dates: (string | null)[]) => {
  const d = dates.filter((x): x is string => !!x);
  return d.length ? d.reduce((a, b) => (a < b ? a : b)) : null;
};
export const pmInvoiceDataDate = () => minDate(db.pmInvoices.map((r) => srcDate(r.src)));
export const pmContractDataDate = () => minDate(db.pmContracts.map((r) => srcDate(r.src)));

/** 收入合同：截至 asOf 的最新版本及已开票金额 */
export function pmContracts(orgIds: string[], asOf: string) {
  const set = new Set(orgIds);
  const latest = new Map<string, (typeof db.pmContracts)[number]>();
  for (const c of db.pmContracts) {
    if (c.versionDate > asOf || !set.has(projectOrg(c.projectId))) continue;
    const prev = latest.get(c.id);
    if (!prev || prev.versionDate < c.versionDate) latest.set(c.id, c);
  }
  return [...latest.values()].map((contract) => {
    const invoices = db.pmInvoices.filter((i) => {
      if (i.contractId !== contract.id || i.date > asOf) return false;
      const d = srcDate(i.src);
      return d == null || i.date <= d;
    });
    return { contract, invoiced: sum(invoices, (i) => i.amount) };
  });
}

export function pmInvoiceProgress(rows: ReturnType<typeof pmContracts>) {
  const total = sum(rows, (r) => r.contract.total);
  const invoiced = sum(rows, (r) => r.invoiced);
  return { total, invoiced, progress: total === 0 ? null : invoiced / total };
}
