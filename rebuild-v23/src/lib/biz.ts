/** 国际化业务、工程项目管理两页与其下钻的查询（按 V2.3 原口径）。 */
import { db } from "@/data";
import type { IntlReport, PmBudget } from "@/data/pages-types";
import type { PmContract, PmReceipt } from "@/data/types";
import { childrenOf, monthEnd, monthLabel, orgDisplayName, orgName, scopeOrgIds, subtree, type Scope } from "./org";

const sumBy = <T,>(rows: T[], pick: (r: T) => number) => rows.reduce((s, r) => s + pick(r), 0);
const engOrg = new Map(db.engProjects.map((p) => [p.id, p.orgId]));
const engName = new Map(db.engProjects.map((p) => [p.id, p.name]));

/** 工程项目所属单位 */
export const projectOrg = (projectId: string) => engOrg.get(projectId) ?? "";
/** 项目名称（工程项目或项目管理项目） */
export const projectName = (id: string) => engName.get(id) ?? db.pmProjects.find((p) => p.id === id)?.name ?? id;

function latestMonth(months: string[], asOf: string): string | null {
  let best: string | null = null;
  for (const m of months) if (/^\d{4}-\d{2}$/.test(m) && !(monthEnd(m) > asOf) && (!best || m > best)) best = m;
  return best;
}

function ytdLabel(months: string[], asOf: string): string {
  const year = asOf.slice(0, 4);
  const got = [...new Set(months)].filter((m) => m.startsWith(`${year}-`) && monthEnd(m) <= asOf).sort();
  const last = got[got.length - 1];
  if (!last) return "未取得";
  const n = Number(last.slice(5));
  const y = last.slice(0, 4);
  if (got.length !== n || got[0] !== `${y}-01`) return `累计至${monthLabel(last)}`;
  return n === 1 ? `${y}年1月累计` : `${y}年1—${n}月累计`;
}

const inYear = (month: string, upto: string) => month >= `${upto.slice(0, 4)}-01` && month <= upto;

/** 收入数据（实际或计划）最近月份 */
export const revMonth = (asOf: string) => latestMonth([...db.intlRevenue, ...db.intlRevPlans].map((r) => r.month), asOf);
/** 承揽数据最近月份 */
export const awardMonth = (asOf: string) => latestMonth(db.intlAwards.map((r) => r.month), asOf);
/** 国际项目月报最近月份 */
export const reportMonth = (asOf: string) => latestMonth(db.intlReports.map((r) => r.month), asOf);
export const revSpan = (asOf: string) => ytdLabel([...db.intlRevenue, ...db.intlRevPlans].map((r) => r.month), asOf);
export const awardSpan = (asOf: string) => ytdLabel(db.intlAwards.map((r) => r.month), asOf);

/** 查询范围内的单位集合 */
export const scopeSet = (s: Scope) => new Set(scopeOrgIds(s));

/** 某单位（仅本级或含下级）落在范围内的单位 */
export function orgSlice(orgId: string, selfOnly: boolean, within: Set<string>): string[] {
  return selfOnly ? (within.has(orgId) ? [orgId] : []) : subtree(orgId).filter((id) => within.has(id));
}

export function revenueOf(orgIds: string[], upto: string) {
  const set = new Set(orgIds);
  const act = db.intlRevenue.filter((r) => set.has(projectOrg(r.projectId)) && inYear(r.month, upto));
  const plans = db.intlRevPlans.filter((r) => set.has(r.orgId) && inYear(r.month, upto));
  const actual = sumBy(act, (r) => r.amount);
  const plan = plans.length ? sumBy(plans, (r) => r.amount) : null;
  return {
    actual,
    plan,
    rate: plan == null || plan === 0 ? null : (actual / plan) * 100,
    gap: plan == null ? null : actual - plan,
    sources: [...new Set([...act.map((r) => r.src), ...plans.map((r) => r.src)])],
  };
}

/** 国际化专题页完成率卡片取值：有统计月份且取得实际或计划记录时展示完成率与实际（无实际记录为 0）；计划缺失为空值。 */
export function rateCardValues(r: { actual: number; plan: number | null; rate: number | null; sources: string[] }, month: string | null) {
  const known = !!month && r.sources.length > 0;
  return { rate: known ? r.rate : null, actual: known ? r.actual : null, plan: r.plan };
}

export function awardOf(orgIds: string[], upto: string) {
  const set = new Set(orgIds);
  const year = Number(upto.slice(0, 4));
  const act = db.intlAwards.filter((r) => set.has(projectOrg(r.projectId)) && inYear(r.month, upto));
  const targets = db.intlAwardTargets.filter((r) => set.has(r.orgId) && r.year === year);
  const actual = sumBy(act, (r) => r.amount);
  const target = targets.length ? sumBy(targets, (r) => r.amount) : null;
  return {
    actual,
    target,
    rate: target == null || target === 0 ? null : (actual / target) * 100,
    sources: [...new Set([...act.map((r) => r.src), ...targets.map((r) => r.src)])],
  };
}

type IntlMetric = "rev" | "award" | "order";

function hasBusiness(orgId: string, metric: IntlMetric, upto: string): boolean {
  if (metric === "rev")
    return (
      db.intlRevenue.some((r) => projectOrg(r.projectId) === orgId && inYear(r.month, upto)) ||
      db.intlRevPlans.some((r) => r.orgId === orgId && inYear(r.month, upto))
    );
  if (metric === "award")
    return (
      db.intlAwards.some((r) => projectOrg(r.projectId) === orgId && inYear(r.month, upto)) ||
      db.intlAwardTargets.some((r) => r.orgId === orgId && r.year === Number(upto.slice(0, 4)))
    );
  return db.intlOrders.some((r) => projectOrg(r.projectId) === orgId && r.month === upto);
}

export interface UnitSlice {
  id: string;
  selfOnly: boolean;
  label: string;
}

/** 承接指标的单位切片：二级单位或仅本级时为自身；否则为各直属下级（含下级）。 */
export function unitSlices(orgId: string, selfOnly: boolean, within: Set<string>, metric: IntlMetric, upto: string): UnitSlice[] {
  if (!upto) return [];
  const childInScope = childrenOf(orgId).some((c) => within.has(c.id));
  if (selfOnly || db.orgs.find((o) => o.id === orgId)?.type === "二级单位" || !childInScope)
    return orgSlice(orgId, selfOnly, within).filter((id) => hasBusiness(id, metric, upto)).length
      ? [{ id: orgId, selfOnly, label: orgDisplayName(orgId) }]
      : [];
  if (!within.has(orgId)) return [];
  const out: UnitSlice[] = [];
  if (hasBusiness(orgId, metric, upto)) out.push({ id: orgId, selfOnly: true, label: "本级" });
  for (const c of childrenOf(orgId))
    if (within.has(c.id) && orgSlice(c.id, false, within).some((id) => hasBusiness(id, metric, upto)))
      out.push({ id: c.id, selfOnly: false, label: orgName(c.id) });
  return out.filter((s) => !s.selfOnly).map((s) => ({ id: s.id, selfOnly: false, label: orgDisplayName(s.id) }));
}

/** 某月范围内的国际项目月报 */
export function reportsOf(orgIds: string[], month: string): IntlReport[] {
  const set = new Set(orgIds);
  return db.intlReports.filter((r) => r.month === month && set.has(projectOrg(r.projectId)));
}

export function lightCounts(rows: IntlReport[]) {
  const n = (v: string, k: "progressLight" | "costLight") => rows.filter((r) => r[k] === v).length;
  return {
    total: new Set(rows.map((r) => r.projectId)).size,
    pr: n("红", "progressLight"),
    py: n("黄", "progressLight"),
    cr: n("红", "costLight"),
    cy: n("黄", "costLight"),
  };
}

export function matchLight(r: IntlReport, key: string): boolean {
  if (key === "progress-red") return r.progressLight === "红";
  if (key === "progress-yellow") return r.progressLight === "黄";
  if (key === "cost-red") return r.costLight === "红";
  return key !== "cost-yellow" || r.costLight === "黄";
}

export function earnedValue(r: IntlReport) {
  return {
    sv: r.pv === 0 ? null : ((r.ev - r.pv) / r.pv) * 100,
    spi: r.pv === 0 ? null : r.ev / r.pv,
    cpi: r.ac === 0 ? null : r.ev / r.ac,
  };
}

/** 项目管理项目 */
export function pmProjectsOf(orgIds: string[]) {
  const set = new Set(orgIds);
  return db.pmProjects.filter((p) => set.has(p.orgId));
}
export const pmProject = (id: string) => db.pmProjects.find((p) => p.id === id);
export const pmBudget = (id: string) => db.pmBudgets.find((b) => b.id === id);

const srcDate = (src: string) => db.sources[src]?.bizDate ?? "";

/** 项目状态是否截至 asOf 已取得 */
export const statusKnown = (rows: { src: string }[], asOf: string) =>
  rows.every((r) => {
    const d = srcDate(r.src);
    return d !== "" && asOf >= d;
  });

/** 项目状态数据日期 */
export function statusDate(rows: { src: string }[]): string | null {
  const ds = [...new Set(rows.map((r) => srcDate(r.src)).filter((d) => d))];
  return ds.sort()[ds.length - 1] ?? null;
}

function flow<T extends { date: string }>(ledger: number, lines: T[], asOf: string, snap: string) {
  const got = lines.filter((l) => l.date <= asOf);
  return snap !== "" && asOf >= snap ? { value: ledger as number | null, lines: got } : { value: null, lines: got };
}

export interface BudgetNode {
  id: string;
  name: string;
  orgId: string;
  econ: number | null;
  zero: number | null;
  available: number | null;
  adjust: number | null;
  occupy: number | null;
}

function budgetNode(b: PmBudget, asOf: string): BudgetNode {
  const snap = srcDate(b.src);
  const ok = snap !== "" && asOf >= snap;
  const adj = flow(b.adjust, db.pmAdjusts.filter((x) => x.budgetId === b.id), asOf, snap);
  const occ = flow(b.occupy, db.pmOccupies.filter((x) => x.budgetId === b.id), asOf, snap);
  return {
    id: b.id,
    name: b.name,
    orgId: b.orgId,
    econ: ok ? b.econ : null,
    zero: ok ? b.zero : null,
    available: ok ? b.available : null,
    adjust: adj.value,
    occupy: occ.value,
  };
}

export interface BudgetRow {
  project: (typeof db.pmProjects)[number];
  provided: boolean;
  root: BudgetNode | null;
  children: BudgetNode[];
}

export function budgetRows(projects: (typeof db.pmProjects)[number][], asOf: string): BudgetRow[] {
  return projects.map((p) => {
    const all = db.pmBudgets.filter((b) => b.projectId === p.id);
    const root = all.find((b) => b.parentId == null) ?? null;
    const kids = root ? all.filter((b) => b.parentId === root.id) : [];
    return root
      ? { project: p, provided: true, root: budgetNode(root, asOf), children: kids.map((k) => budgetNode(k, asOf)) }
      : { project: p, provided: false, root: null, children: [] };
  });
}

/** 预算快照最新日期 */
export function budgetSnapDate(): string | null {
  const ds = [...new Set(db.pmBudgets.map((b) => srcDate(b.src)).filter((d) => d))].sort();
  return ds[ds.length - 1] ?? null;
}

const bizDate = (src: string) => db.sources[src]?.bizDate ?? null;
const minDate = (ds: (string | null)[]) => {
  const v = ds.filter((d): d is string => !!d);
  return v.length ? v.reduce((a, b) => (a < b ? a : b)) : null;
};
export const invoiceDataDate = () => minDate(db.pmInvoices.map((r) => bizDate(r.src)));
export const contractDataDate = () => minDate(db.pmContracts.map((r) => bizDate(r.src)));

/** 收入合同概况的数据截至说明 */
export function contractAsOfNote(asOf: string): string {
  const inv = invoiceDataDate();
  const con = contractDataDate();
  const a = !!inv && inv < asOf;
  const b = !!con && con < asOf;
  if (a && b) return `合同及开票数据截至 ${inv! < con! ? inv : con}`;
  if (a) return `开票数据截至 ${inv}`;
  if (b) return `合同数据截至 ${con}`;
  return "";
}

export interface ContractRow {
  contract: PmContract;
  invoiced: number;
  progress: number | null;
  plans: PmReceipt[];
}

/** 截至 asOf 的收入合同（取最新版本）及开票、收款计划 */
export function contractRows(orgIds: string[], asOf: string): ContractRow[] {
  const set = new Set(orgIds);
  const latest = new Map<string, PmContract>();
  for (const c of db.pmContracts) {
    if (c.versionDate > asOf || !set.has(projectOrg(c.projectId))) continue;
    const prev = latest.get(c.id);
    if (!prev || prev.versionDate < c.versionDate) latest.set(c.id, c);
  }
  return [...latest.values()].map((c) => {
    const inv = db.pmInvoices.filter((i) => {
      if (i.contractId !== c.id || i.date > asOf) return false;
      const d = bizDate(i.src);
      return d == null || i.date <= d;
    });
    const plans = db.pmReceipts.filter((r) => r.contractId === c.id && r.versionDate <= asOf && r.batch !== "未生效批次");
    const invoiced = sumBy(inv, (i) => i.amount);
    return { contract: c, invoiced, progress: c.total === 0 ? null : invoiced / c.total, plans };
  });
}

export function contractSummary(rows: ContractRow[]) {
  const total = sumBy(rows, (r) => r.contract.total);
  const invoiced = sumBy(rows, (r) => r.invoiced);
  return { total, invoiced, progress: total === 0 ? null : invoiced / total };
}

/** 预算节点（含下级节点）的调剂或占用明细与台账核对 */
export function budgetFlow(id: string, asOf: string, kind: "adjust" | "occupy") {
  const b = db.pmBudgets.find((x) => x.id === id);
  const snap = b ? srcDate(b.src) : "";
  const ledger = b && snap !== "" && asOf >= snap ? (kind === "adjust" ? b.adjust : b.occupy) : null;
  const ids: string[] = [];
  const walk = (x: string) => {
    ids.push(x);
    for (const c of db.pmBudgets) if (c.parentId === x) walk(c.id);
  };
  walk(id);
  const set = new Set(ids);
  const nodeName = (bid: string) => db.pmBudgets.find((x) => x.id === bid)?.name ?? bid;
  const lines = (
    kind === "adjust"
      ? db.pmAdjusts.filter((x) => set.has(x.budgetId) && x.date <= asOf).map((x) => ({ ...x, text: x.note }))
      : db.pmOccupies.filter((x) => set.has(x.budgetId) && x.date <= asOf).map((x) => ({ ...x, text: x.contractName }))
  )
    .map((x) => ({ id: x.id, nodeName: nodeName(x.budgetId), date: x.date, amount: x.amount, text: x.text }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  const detail = ledger == null && lines.length === 0 ? null : lines.reduce((s, l) => s + l.amount, 0);
  return { ledger, detail, gap: ledger != null && detail != null && ledger !== detail ? ledger - detail : null, lines };
}
