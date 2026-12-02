/** 综合总览“投资管理”卡片所需查询（与 V2.3 原口径一致）。 */
import { db } from "@/data";
import { sum } from "./format";
import { metricNa, metricOk, type Metric } from "./metric";
import { monthEnd, scopeOrgIds, type Scope } from "./org";

type Phase = "pre" | "mid" | "post" | "closed";

const project = (id: string) => db.invProjects.find((p) => p.id === id);
const stageOn = (projectId: string, date: string) =>
  db.invStages.find((s) => s.projectId === projectId && s.date === date) ?? null;

/** 截至 asOf 最近的项目阶段快照日 */
function latestStageDate(asOf: string): string | null {
  const dates = [...new Set(db.invStages.map((s) => s.date))].filter((d) => d <= asOf).sort();
  return dates[dates.length - 1] ?? null;
}

function yearWindow(asOf: string) {
  const year = asOf.slice(0, 4);
  const months: string[] = [];
  for (let i = 1; i <= 12; i++) {
    const m = `${year}-${String(i).padStart(2, "0")}`;
    if (monthEnd(m) > asOf) break;
    months.push(m);
  }
  return { year, start: `${year}-01-01`, end: asOf, months };
}

const planEffective = (p: (typeof db.invPlans)[number]) =>
  p.effectiveDate ?? db.sources[p.src]?.bizDate ?? "2026-01-15";

/** 每月取截至 asOf 已生效的最新计划版本 */
function effectivePlans(projectId: string, asOf: string, year: string) {
  const byMonth = new Map<string, (typeof db.invPlans)[number]>();
  for (const p of db.invPlans) {
    if (p.projectId !== projectId || !p.month.startsWith(year)) continue;
    const eff = planEffective(p);
    if (eff > asOf) continue;
    const prev = byMonth.get(p.month);
    if (!prev || eff > planEffective(prev) || (eff === planEffective(prev) && p.version > prev.version))
      byMonth.set(p.month, p);
  }
  return Array.from({ length: 12 }, (_, i) => byMonth.get(`${year}-${String(i + 1).padStart(2, "0")}`) ?? null);
}

function phaseOf(projectId: string, asOf: string): Phase | null {
  const d = latestStageDate(asOf);
  if (!d) return null;
  const st = stageOn(projectId, d);
  if (!st) return null;
  const ho = db.handovers.find((h) => h.projectId === projectId);
  const inService = !!ho?.inServiceDate && ho.inServiceDate <= d;
  if (st.status === "已关闭" || st.stage == null) return inService ? "post" : "closed";
  if (st.stage === "handover" && inService) return "post";
  if (st.stage === "reserve" || st.stage === "decision") return "pre";
  if (st.stage === "preparation") {
    const start = project(projectId)?.actualStart;
    return start && start <= asOf ? "mid" : "pre";
  }
  return st.stage === "construction" || st.stage === "handover" ? "mid" : null;
}

export interface InvLedgerRow {
  project: (typeof db.invProjects)[number];
  phase: Phase;
  inLedger: boolean;
  plan: number | null;
  comp: number | null;
  fullYearPlan: boolean;
}

function ledgerRow(projectId: string, asOf: string): InvLedgerRow | null {
  const phase = phaseOf(projectId, asOf);
  if (!phase) return null;
  const w = yearWindow(asOf);
  const plans = effectivePlans(projectId, asOf, w.year).filter((p) => p != null);
  const comps = db.invCompletions.filter((c) => c.projectId === projectId && w.months.includes(c.month));
  const full = plans.length === 12;
  const planKnown = plans.length ? sum(plans, (p) => p.amount) : null;
  const comp = comps.length ? sum(comps, (c) => c.amount) : null;
  return {
    project: project(projectId)!,
    phase,
    inLedger: planKnown != null || comp != null,
    plan: full ? planKnown : null,
    comp,
    fullYearPlan: full,
  };
}

/** 年度台账项目：本年有计划行或完成额的项目 */
export function investmentLedger(scope: Scope, type = "all"): InvLedgerRow[] {
  const set = new Set(scopeOrgIds(scope));
  return db.invProjects
    .filter((p) => set.has(p.orgId))
    .map((p) => ledgerRow(p.id, scope.asOf))
    .filter((r): r is InvLedgerRow => !!r && (type === "all" || r.project.type === type))
    .filter((r) => r.inLedger);
}

export function investmentMetric(rows: InvLedgerRow[], kind: "count" | "comp"): Metric {
  if (kind === "count") return metricOk(rows.length, "个");
  const withComp = rows.filter((r) => r.comp != null);
  const knownComp = withComp.length ? sum(withComp, (r) => r.comp ?? 0) : null;
  if (knownComp == null) return metricNa("no_business", "万元", "范围内无投资完成记录");
  if (rows.length > 0 && withComp.length !== rows.length) return metricNa("incomplete", "万元", "数据不完整");
  return metricOk(knownComp / 1e4, "万元");
}

/** 截至 asOf 最近一个有投资完成额的月末 */
export function investmentDataDate(asOf: string): string | null {
  const year = asOf.slice(0, 4);
  const months = [...new Set(db.invCompletions.map((c) => c.month))]
    .filter((m) => m.startsWith(`${year}-`) && monthEnd(m) <= asOf)
    .sort();
  const last = months[months.length - 1];
  return last ? monthEnd(last) : null;
}

function guidanceOf(projectId: string, asOf: string): number | null {
  const year = asOf.slice(0, 4);
  const rec = db.invGuidance
    .filter((g) => g.projectId === projectId && g.year === year && g.effectiveDate <= asOf)
    .sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : -1))[0];
  return rec?.amount ?? null;
}

const sumAll = (vals: (number | null)[]) =>
  !vals.length || vals.some((v) => v == null) ? null : vals.reduce<number>((s, v) => s + (v ?? 0), 0);

/** 年度指导计划额合计（任一项目缺失即为空） */
export const investmentGuidance = (rows: InvLedgerRow[], asOf: string) =>
  sumAll(rows.map((r) => guidanceOf(r.project.id, asOf)));

/** 本年累计完成投资合计（任一项目缺失即为空） */
export const investmentCompletion = (rows: InvLedgerRow[]) => sumAll(rows.map((r) => r.comp));

export const ratio = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : (a / b) * 100);
