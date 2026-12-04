/** 投资管理页与其下钻的查询（按 V2.3 原口径）。 */
import { db } from "@/data";
import type { InvPlan } from "@/data/types";
import { fmt, fmtWan, toWan, uniq } from "./format";
import { metricNa, metricOk, type Metric } from "./metric";
import { childrenOf, monthEnd, monthLabel, orgDisplayName, scopeOrgIds, subtree, type Scope } from "./org";

export type InvPhase = "pre" | "mid" | "post" | "closed";

const sumBy = <T,>(rows: T[], pick: (r: T) => number) => rows.reduce((s, r) => s + pick(r), 0);
const project = (id: string) => db.invProjects.find((p) => p.id === id)!;
const stageOn = (projectId: string, date: string) =>
  db.invStages.find((s) => s.projectId === projectId && s.date === date) ?? null;

/** 截至 asOf 最近的项目阶段快照日 */
export function latestStageDate(asOf: string): string | null {
  const dates = [...new Set(db.invStages.map((s) => s.date))].filter((d) => d <= asOf).sort();
  return dates[dates.length - 1] ?? null;
}

export function yearWindow(asOf: string) {
  const year = asOf.slice(0, 4);
  const months: string[] = [];
  for (let i = 1; i <= 12; i++) {
    const m = `${year}-${String(i).padStart(2, "0")}`;
    if (monthEnd(m) > asOf) break;
    months.push(m);
  }
  return { year, start: `${year}-01-01`, end: asOf, months };
}

const yearMonths = (year: string) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
const planEffective = (p: InvPlan) => p.effectiveDate ?? db.sources[p.src]?.bizDate ?? "2026-01-15";

/** 每月取截至 asOf 已生效的最新计划版本 */
export function effectivePlans(projectId: string, asOf: string, year: string): (InvPlan | null)[] {
  const byMonth = new Map<string, InvPlan>();
  for (const p of db.invPlans) {
    if (p.projectId !== projectId || !p.month.startsWith(year)) continue;
    const eff = planEffective(p);
    if (eff > asOf) continue;
    const prev = byMonth.get(p.month);
    if (!prev || eff > planEffective(prev) || (eff === planEffective(prev) && p.version > prev.version))
      byMonth.set(p.month, p);
  }
  return yearMonths(year).map((m) => byMonth.get(m) ?? null);
}

function phaseOf(projectId: string, asOf: string): InvPhase | null {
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
    const start = project(projectId).actualStart;
    return start && start <= asOf ? "mid" : "pre";
  }
  return st.stage === "construction" || st.stage === "handover" ? "mid" : null;
}

export interface InvRow {
  project: (typeof db.invProjects)[number];
  phase: InvPhase;
  inLedger: boolean;
  plan: number | null;
  planKnown: number | null;
  comp: number | null;
  planMonths: number;
  fullYearPlan: boolean;
  planVersion: string | null;
  planSources: string[];
  compSources: string[];
}

function ledgerRow(projectId: string, asOf: string): InvRow | null {
  const phase = phaseOf(projectId, asOf);
  if (!phase) return null;
  const w = yearWindow(asOf);
  const plans = effectivePlans(projectId, asOf, w.year).filter((p): p is InvPlan => p != null);
  const comps = db.invCompletions.filter((c) => c.projectId === projectId && w.months.includes(c.month));
  const full = plans.length === 12;
  const planKnown = plans.length ? sumBy(plans, (p) => p.amount) : null;
  const comp = comps.length ? sumBy(comps, (c) => c.amount) : null;
  return {
    project: project(projectId),
    phase,
    inLedger: planKnown != null || comp != null,
    plan: full ? planKnown : null,
    planKnown,
    comp,
    planMonths: plans.length,
    fullYearPlan: full,
    planVersion: plans.length ? plans[plans.length - 1].version : null,
    planSources: uniq(plans.map((p) => p.src)),
    compSources: uniq(comps.map((c) => c.src)),
  };
}

/** 年度台账：本年已有计划行或完成额的项目（按项目类型筛选） */
export function invLedger(scope: Scope, type = "all"): InvRow[] {
  const set = new Set(scopeOrgIds(scope));
  return db.invProjects
    .filter((p) => set.has(p.orgId))
    .map((p) => ledgerRow(p.id, scope.asOf))
    .filter((r): r is InvRow => !!r && (type === "all" || r.project.type === type))
    .filter((r) => r.inLedger);
}

/** 本年已取得投资完成额的月份 */
function compMonths(asOf: string) {
  const year = asOf.slice(0, 4);
  return [...new Set(db.invCompletions.map((c) => c.month))]
    .filter((m) => m.startsWith(`${year}-`) && monthEnd(m) <= asOf)
    .sort();
}

/** “投资计划执行情况”统计区间说明 */
export function execSpanLabel(asOf: string): string | null {
  const months = compMonths(asOf);
  const last = months[months.length - 1];
  if (!last) return null;
  const n = Number(last.slice(5));
  const y = last.slice(0, 4);
  if (months.length === n && months[0] === `${y}-01`) return n === 1 ? `${y}年1月累计` : `${y}年1—${n}月累计`;
  return `累计至${monthLabel(last)}`;
}

/** 年度指标（项目数、年度计划额、累计完成额、执行率） */
export function annualMetric(rows: InvRow[], kind: "count" | "comp" | "plan" | "rate", asOf: string): Metric {
  const w = yearWindow(asOf);
  const withPlan = rows.filter((r) => r.plan != null);
  const withComp = rows.filter((r) => r.comp != null);
  const knownPlan = withPlan.length ? sumBy(withPlan, (r) => r.plan ?? 0) : null;
  const knownComp = withComp.length ? sumBy(withComp, (r) => r.comp ?? 0) : null;
  const planIncomplete = rows.length !== 0 && (withPlan.length !== rows.length || rows.some((r) => !r.fullYearPlan));
  const compIncomplete = rows.length > 0 && withComp.length !== rows.length;
  let rate: number | null = null;
  let rateState: "ok" | "incomplete" | "nocompute" = "nocompute";
  if (rows.length && knownPlan != null) {
    if (planIncomplete || compIncomplete) rateState = "incomplete";
    else if (knownPlan === 0) rateState = "nocompute";
    else {
      rate = ((knownComp ?? 0) / knownPlan) * 100;
      rateState = "ok";
    }
  }
  if (!rows.length) rateState = "nocompute";
  const planSources = uniq(rows.flatMap((r) => r.planSources));
  const compSources = uniq(rows.flatMap((r) => r.compSources));
  const basis = `统计年度 ${w.year} 年。按年度台账归属纳入：本年已有计划行或完成额的项目计入，没有计划也没有完成额的储备项目不计入。不按资料是否齐全决定去留。年度计划额取截至 ${w.end} 已生效的全年计划总额；完成额为 ${w.start} 至 ${w.end} 的累计发生额。项目按项目编号去重。`;
  if (kind === "count") return metricOk(rows.length, "个", uniq([...planSources, ...compSources]), { basis, dataDate: asOf });
  if (kind === "comp") {
    if (knownComp == null) return metricNa("no_business", "万元", "范围内无投资完成记录", { basis });
    if (compIncomplete)
      return metricNa("incomplete", "万元", "数据不完整", {
        basis,
        note: "部分年度台账项目没有完成记录。这些项目仍计入项目数，缺失的完成额不当成 0，也不与已取得的完成额合成一个合计数。",
        parts: [{ label: "已取得完成额", value: knownComp / 1e4, unit: "万元" }],
        sources: compSources,
      });
    return metricOk(knownComp / 1e4, "万元", compSources, {
      basis: `${basis}完成额取投资统计月报的分月发生额，按月相加；不是付款、合同额或在建工程余额。全年计划未齐的项目，只要有完成额，仍计入本数。`,
      dataDate: monthEnd(w.months[w.months.length - 1] ?? asOf.slice(0, 7)),
    });
  }
  if (kind === "plan") {
    if (!rows.length) return metricNa("no_business", "万元", "无该业务", { basis });
    if (planIncomplete || knownPlan == null)
      return metricNa("incomplete", "万元", "数据不完整", {
        basis,
        note: "年度台账中仍有项目全年计划未齐。这些项目保留在项目数和完成额中，已有月份的合计不能当作年度投资计划额。",
        parts: knownPlan == null ? [] : [{ label: "已取得的全年计划", value: knownPlan / 1e4, unit: "万元" }],
        sources: planSources,
      });
    return metricOk(knownPlan / 1e4, "万元", planSources, {
      basis,
      dataDate: asOf,
      note: "截至日已生效的全年计划总额。生效日晚于截至日的计划不计入。",
    });
  }
  if (rateState === "ok" && rate != null)
    return metricOk(rate, "%", uniq([...planSources, ...compSources]), {
      basis: `${basis}年度计划执行率 = 年初至截至日累计完成合计 ÷ 有效全年计划合计。不是项目执行率的平均，也不是同期计划执行率。`,
      parts: [
        { label: "年度累计完成额", value: (knownComp ?? 0) / 1e4, unit: "万元" },
        { label: "年度计划额", value: (knownPlan ?? 0) / 1e4, unit: "万元" },
      ],
    });
  if (rateState === "incomplete")
    return metricNa("incomplete", "%", "数据不完整", {
      basis,
      note: "年度台账中的全年计划或完成额未齐。项目仍留在项目数里；已取得的完成额仍可单列。不使用同期计划作分母，也不用部分项目的全年计划去除以全部完成额。",
      parts: [
        { label: "已取得的全年计划", value: knownPlan == null ? null : knownPlan / 1e4, unit: "万元" },
        { label: "已取得完成额", value: knownComp == null ? null : knownComp / 1e4, unit: "万元" },
      ],
      sources: uniq([...planSources, ...compSources]),
    });
  return metricNa("na", "%", "无有效全年计划，不计算", { basis, sources: planSources });
}

export interface InvGroup {
  id: string;
  name: string;
  self: boolean;
  rows: InvRow[];
}

/** 按所属单位分组：含下级时本级在前、再列各直属下级；仅本级时只列本级。 */
export function groupByOrg(scope: Scope, rows: InvRow[]): InvGroup[] {
  if (!scope.sub) {
    const own = rows.filter((r) => r.project.orgId === scope.orgId);
    return own.length ? [{ id: scope.orgId, name: orgDisplayName(scope.orgId), self: true, rows: own }] : [];
  }
  const groups = childrenOf(scope.orgId)
    .map((o) => {
      const set = new Set(subtree(o.id));
      return { id: o.id, name: orgDisplayName(o.id), self: false, rows: rows.filter((r) => set.has(r.project.orgId)) };
    })
    .filter((g) => g.rows.length);
  const own = rows.filter((r) => r.project.orgId === scope.orgId);
  if (own.length) groups.unshift({ id: scope.orgId, name: `${orgDisplayName(scope.orgId)}本级`, self: true, rows: own });
  return groups;
}

/** 按项目类型分组 */
export function groupByType(rows: InvRow[]): { name: string; rows: InvRow[] }[] {
  return uniq(rows.map((r) => r.project.type || "未分类")).map((t) => ({
    name: t,
    rows: rows.filter((r) => (r.project.type || "未分类") === t),
  }));
}

function latestEffective<T extends { effectiveDate: string }>(rows: T[], asOf: string): T | null {
  return rows.filter((r) => r.effectiveDate <= asOf).sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : -1))[0] ?? null;
}

/** 项目年度指导计划额（元） */
export function guidanceOf(projectId: string, asOf: string): number | null {
  const year = asOf.slice(0, 4);
  return latestEffective(db.invGuidance.filter((g) => g.projectId === projectId && g.year === year), asOf)?.amount ?? null;
}

/** 项目年度已下达计划额（元） */
export function issuedOf(projectId: string, asOf: string): number | null {
  const year = asOf.slice(0, 4);
  return latestEffective(db.invIssued.filter((g) => g.projectId === projectId && g.year === year), asOf)?.amount ?? null;
}

const sumAll = (vals: (number | null)[]) =>
  !vals.length || vals.some((v) => v == null) ? null : vals.reduce<number>((s, v) => s + (v ?? 0), 0);

export const guidanceSum = (rows: InvRow[], asOf: string) => sumAll(rows.map((r) => guidanceOf(r.project.id, asOf)));
export const issuedSum = (rows: InvRow[], asOf: string) => sumAll(rows.map((r) => issuedOf(r.project.id, asOf)));
export const compSum = (rows: InvRow[]) => sumAll(rows.map((r) => r.comp));
export const ratioPct = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : (a / b) * 100);

/** 金额（元）显示为“X 万元”，空值为“未提供” */
export const wanText = (v: number | null) => (v == null ? "未提供" : `${fmtWan(toWan(v), true)} 万元`);
/** 金额（元）显示为万元数值，空值为“未提供” */
export const wanPlain = (v: number | null) => (v == null ? "未提供" : fmtWan(toWan(v), false));
/** 执行率文本 */
export const rateText = (a: number | null, b: number | null) =>
  a == null || b == null ? "未提供" : b === 0 ? "不计算" : `${fmt((a / b) * 100)}%`;

/** 投中项目月度滚动计划与月度投资完成（万元） */
export function midTrend(rows: InvRow[], asOf: string) {
  const w = yearWindow(asOf);
  const ids = rows.map((r) => r.project.id);
  const roll = w.months.map((m) => {
    const vals = ids.map((id) =>
      monthEnd(m) > asOf ? null : (db.invRolling.find((r) => r.projectId === id && r.month === m)?.amount ?? null),
    );
    const s = sumAll(vals);
    return s == null ? null : s / 1e4;
  });
  const comp = w.months.map((m) => {
    const recs = db.invCompletions.filter((c) => ids.includes(c.projectId) && c.month === m);
    return ids.length && recs.length === ids.length ? sumBy(recs, (c) => c.amount) / 1e4 : null;
  });
  return { months: w.months, roll, comp };
}

/** 截至 asOf 最近的总投资收益率后评价记录 */
export function benefitOf(projectId: string, asOf: string) {
  const periodEnd = (p: string | null | undefined) => {
    const m = p?.match(/(\d{4}-\d{2})\s*$/);
    return m ? monthEnd(m[1]) : null;
  };
  return (
    db.invBenefit
      .filter(
        (b) =>
          b.projectId === projectId &&
          b.metricName === "总投资收益率" &&
          b.reportDate <= asOf &&
          (periodEnd(b.period) == null || periodEnd(b.period)! <= asOf),
      )
      .sort((a, b) => (a.reportDate < b.reportDate ? 1 : -1))[0] ?? null
  );
}

const pctText = (v: number) => `${fmt(v)}%`;

/** 项目关联资产的利用率、完好率、可用率（本年月度记录） */
export function assetRates(projectId: string, asOf: string) {
  const months = yearWindow(asOf).months;
  const assetIds = [...new Set(db.assetAllocs.filter((a) => a.projectId === projectId && a.date <= asOf).map((a) => a.assetId))];
  const assets = assetIds.map((id) => db.assets.find((a) => a.id === id)).filter((a) => !!a);
  const cond = db.assetCondition.filter((c) => assetIds.includes(c.assetId) && months.includes(c.month));
  const condMonths = [...new Set(cond.map((c) => c.month))].sort();
  const period = condMonths.length ? `${condMonths[0]} 至 ${condMonths[condMonths.length - 1]}` : null;
  const cal = sumBy(cond, (c) => c.calendar);
  const intact = cond.length ? (cal === 0 ? "不计算" : pctText((sumBy(cond, (c) => c.good) / cal) * 100)) : "未提供";
  const ready = cond.length ? (cal === 0 ? "不计算" : pctText((sumBy(cond, (c) => c.available) / cal) * 100)) : "未提供";
  const usable = assets.filter((a) => a.usageKind === "hours" || a.usageKind === "days");
  let util = assets.length ? "不适用" : "未提供";
  if (usable.length) {
    const units = new Set(usable.map((a) => (a.usageKind === "days" ? "作业天" : "小时")));
    if (units.size > 1) util = "不适用";
    else {
      const unit = [...units][0];
      const ids = new Set(usable.map((a) => a.id));
      const recs = db.assetUsage.filter((u) => ids.has(u.assetId) && months.includes(u.month) && u.unit === unit);
      if (recs.length) {
        const avail = sumBy(recs, (u) => u.available);
        util = avail === 0 ? "不计算" : pctText((sumBy(recs, (u) => u.actual) / avail) * 100);
      } else util = "未提供";
    }
  }
  return { util, intact, ready, period };
}

/** 截至 asOf 的最新批准概算 */
export function approvedBudget(projectId: string, asOf: string) {
  return (
    db.invBudgets
      .filter((b) => b.projectId === projectId && b.kind === "budget" && b.date && b.date <= asOf)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null
  );
}

/** 截至 asOf 最近一个有投资完成额的月份 */
export function latestCompMonth(asOf: string): string | null {
  let best: string | null = null;
  for (const c of db.invCompletions) if (monthEnd(c.month) <= asOf && (!best || c.month > best)) best = c.month;
  return best;
}

/** 项目当月投资完成额 */
export const monthComp = (projectId: string, month: string | null) =>
  month ? (db.invCompletions.find((c) => c.projectId === projectId && c.month === month)?.amount ?? null) : null;

/** 截至某月的本年累计完成投资；任一月份缺失或重复时为空 */
export function ytdComp(projectId: string, month: string | null): number | null {
  if (!month) return null;
  const year = month.slice(0, 4);
  const n = Number(month.slice(5));
  if (!Number.isInteger(n) || n < 1) return null;
  const seen = new Map<string, number>();
  for (const c of db.invCompletions)
    if (c.projectId === projectId && c.month.startsWith(`${year}-`) && !(c.month > month)) {
      if (seen.has(c.month)) return null;
      seen.set(c.month, c.amount);
    }
  if (seen.size !== n) return null;
  let s = 0;
  for (const v of seen.values()) s += v;
  return s;
}

/** 截至 asOf 最近一期进度月报日期 */
export function latestProgressDate(asOf: string): string | null {
  let best: string | null = null;
  for (const p of db.scenes.progress) if (p.date <= asOf && (!best || p.date > best)) best = p.date;
  return best;
}

export function progressOf(projectId: string, date: string | null) {
  if (!date) return null;
  const p = db.scenes.progress.find((r) => r.projectId === projectId && r.date === date);
  return p ? { ...p, delta: p.actual - p.plan, lag: Math.max(0, p.plan - p.actual) } : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** 开工时间：项目实际开工日，否则取“开工”里程碑实际日期 */
export function startDateOf(projectId: string, asOf: string): string | null {
  const p = db.invProjects.find((x) => x.id === projectId);
  if (p?.actualStart && p.actualStart <= asOf && DAY.test(p.actualStart)) return p.actualStart;
  const m = db.milestones.find((x) => x.projectId === projectId && x.name === "开工" && x.actual && x.actual <= asOf && DAY.test(x.actual));
  return m?.actual ?? null;
}

/** 竣工时间：验收日期，否则取“竣工验收”里程碑实际日期 */
export function finishDateOf(projectId: string, asOf: string): string | null {
  const h = db.handovers.find((x) => x.projectId === projectId);
  if (h?.acceptDate && h.acceptDate <= asOf && DAY.test(h.acceptDate)) return h.acceptDate;
  const m = db.milestones.find(
    (x) => x.projectId === projectId && x.name === "竣工验收" && x.actual && x.actual <= asOf && DAY.test(x.actual),
  );
  return m?.actual ?? null;
}

/** 后评价时间：收益率报告日，否则取移交记录中的后评价日期或月份 */
export function postEvalDateOf(projectId: string, asOf: string): string | null {
  const b = benefitOf(projectId, asOf);
  if (b?.reportDate && DAY.test(b.reportDate) && b.reportDate <= asOf) return b.reportDate;
  const text = db.handovers.find((x) => x.projectId === projectId)?.postEval ?? "";
  const d = text.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (d && d <= asOf) return d;
  const m = text.match(/\d{4}-\d{2}/)?.[0];
  return m && m <= asOf.slice(0, 7) ? m : null;
}

/** 项目 WBS 编码（取截至 asOf 最近的 INV-R026 场景记录） */
export function wbsOf(projectId: string, asOf: string): string | null {
  const f = db.scenes.facts
    .filter((x) => x.scene === "INV-R026" && x.projectIds.includes(projectId) && x.date <= asOf)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const v = f?.f.WBS;
  return typeof v === "string" && v.trim() !== "" && v !== "—" ? v : null;
}

export const wanNa = (v: number | null) => (v == null ? "未取得" : fmtWan(toWan(v), false));

export const wanNaUnit = (v: number | null) => (v == null ? "未取得" : `${fmtWan(toWan(v), false)} 万元`);
