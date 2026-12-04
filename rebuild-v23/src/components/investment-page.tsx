"use client";

import { ChevronsUpDown } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useDrill } from "@/lib/drill";
import { fmt, fmtPct, fmtSigned, fmtUnit, fmtWan, toWan } from "@/lib/format";
import {
  annualMetric,
  approvedBudget,
  assetRates,
  benefitOf,
  compSum,
  execSpanLabel,
  finishDateOf,
  groupByOrg,
  groupByType,
  guidanceOf,
  guidanceSum,
  invLedger,
  issuedOf,
  issuedSum,
  latestCompMonth,
  latestProgressDate,
  latestStageDate,
  midTrend,
  monthComp,
  postEvalDateOf,
  progressOf,
  ratioPct,
  startDateOf,
  wanPlain,
  wbsOf,
  ytdComp,
  type InvRow,
} from "@/lib/inv-ledger";
import { metricNa, metricOk, type Metric } from "@/lib/metric";
import { orgDisplayName, type Scope } from "@/lib/org";
import { useParam, useScope } from "@/lib/scope";
import { EChart, trendOption } from "./echart";
import { DialogContent, DialogHeader, DialogRoot, DialogTitle } from "./overlays";
import { Empty, Segmented } from "./ui";

const PLAN_COLOR = "#2457a7";
const COMP_COLOR = "#279fb3";

const amount = (v: number | null) => (v == null ? "未取得" : fmt(v, 2));
const barWidth = (v: number | null, scale: number) => (v == null || scale <= 0 || v <= 0 ? "0%" : `${Math.min(100, (v / scale) * 100)}%`);

interface BarItem {
  id?: string;
  self?: boolean;
  name: string;
  plan: number | null;
  comp: number | null;
}

function ExecBars({ items, scale, onOpen }: { items: BarItem[]; scale: number; onOpen: (name: string) => void }) {
  return (
    <div
      className="grid min-h-0 flex-1 gap-x-3 px-3 pt-1 pb-1"
      style={{ gridTemplateColumns: "148px minmax(0,1fr) max-content max-content", gridTemplateRows: "auto repeat(4, minmax(0,1fr))" }}
    >
      <span />
      <span className="self-center text-right text-[13px] leading-5 text-[#5b6b85]">万元</span>
      <span className="inline-flex items-center justify-end gap-1 self-center text-[13px] leading-5 whitespace-nowrap text-[#5b6b85]">
        <i className="size-2 shrink-0 rounded-[2px]" style={{ background: PLAN_COLOR }} />
        年度已下达计划
      </span>
      <span className="inline-flex items-center justify-end gap-1 self-center text-[13px] leading-5 whitespace-nowrap text-[#5b6b85]">
        <i className="size-2 shrink-0 rounded-[2px]" style={{ background: COMP_COLOR }} />
        年度累计完成投资额
      </span>
      {items.map((it) => (
        <button
          key={it.name}
          type="button"
          onClick={() => onOpen(it.name)}
          className="col-span-4 grid grid-cols-subgrid items-center rounded-md text-left hover:bg-[#f4f8fd] focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none"
          data-testid={`inv-bar-${it.name}`}
        >
          <span className="line-clamp-2 text-[15px] leading-5 text-[#263952]" title={it.name}>
            {it.name}
          </span>
          <span className="flex min-w-0 flex-col justify-center gap-1" aria-hidden>
            <span className="block h-[9px] overflow-hidden rounded-[2px] bg-[#f3f6fb]">
              <span className="block h-full rounded-[2px]" style={{ width: barWidth(it.plan, scale), background: PLAN_COLOR }} />
            </span>
            <span className="block h-[9px] overflow-hidden rounded-[2px] bg-[#f3f6fb]">
              <span className="block h-full rounded-[2px]" style={{ width: barWidth(it.comp, scale), background: COMP_COLOR }} />
            </span>
          </span>
          <span className="num text-right text-[15px] leading-5 whitespace-nowrap text-[#102f5b]">{amount(it.plan)}</span>
          <span className="num text-right text-[15px] leading-5 whitespace-nowrap text-[#102f5b]">{amount(it.comp)}</span>
        </button>
      ))}
    </div>
  );
}

/* ───────── 阶段看板 ───────── */

const PHASES = [
  { id: "pre", label: "投前" },
  { id: "mid", label: "投中" },
  { id: "post", label: "投后" },
] as const;

type Cls = "1" | "2";

function useClassParam(name: string): [Cls, (v: Cls) => void] {
  const [v, set] = useParam(name, "1");
  return [v === "2" ? "2" : "1", (x) => set(x)];
}

function twoLine(lines: string[]) {
  return (
    <span className="text-center leading-[16px]">
      {lines.map((l) => (
        <span key={l} className="block">
          {l}
        </span>
      ))}
    </span>
  );
}

interface PhaseCol {
  key: string;
  label: ReactNode;
  name: string;
  width: string;
  clip?: boolean;
}

interface PhaseRow {
  id: string;
  title?: Record<string, string>;
  cells: Record<string, string>;
  sort: Record<string, string | number | null>;
}

function PhaseTable({
  columns,
  rows,
  resetKey,
  testId,
  emptyText,
  pageSize,
}: {
  columns: PhaseCol[];
  rows: PhaseRow[];
  resetKey: string;
  testId: string;
  emptyText: string;
  pageSize: number;
}) {
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setPage(0);
    setSort(null);
  }
  const sorted = useMemo(
    () =>
      sort
        ? [...rows].sort((a, b) => {
            const x = a.sort[sort.key];
            const y = b.sort[sort.key];
            if (x == null && y == null) return 0;
            if (x == null) return 1;
            if (y == null) return -1;
            return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "zh")) * sort.dir;
          })
        : rows,
    [rows, sort],
  );
  const size = Math.max(1, pageSize);
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const cur = Math.min(page, pages - 1);
  const view = sorted.slice(cur * size, cur * size + size);
  return (
    <div
      className="min-w-0"
      data-testid={testId}
      data-count={sorted.length}
      data-page-size={size}
      data-page={cur + 1}
      data-page-ids={view.map((r) => r.id).join("|")}
    >
      <div className="min-w-0 overflow-x-hidden">
        <table className="w-full table-fixed border-collapse text-[15px]" data-col-count={columns.length}>
          <colgroup>
            {columns.map((c) => (
              <col key={c.key} style={{ width: c.width }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-[#f4f7fb] text-[13px] text-[#3e4f6d]">
              {columns.map((c) => (
                <th key={c.key} aria-label={c.name} className="h-[42px] border-b border-[#e3ebf5] px-1.5 align-middle font-semibold">
                  <button
                    type="button"
                    className="inline-flex w-full items-center justify-center gap-[4px] text-center hover:text-[#102f5b]"
                    onClick={() => {
                      setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }));
                      setPage(0);
                    }}
                  >
                    {c.label}
                    <ChevronsUpDown className="size-3 shrink-0 opacity-40" aria-hidden />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="h-[38px] px-3 text-center align-middle text-[15px] text-[#6a7891]">
                  {emptyText}
                </td>
              </tr>
            )}
            {view.map((r) => (
              <tr key={r.id} className="h-[38px] border-b border-[#eef2f8]" data-testid={`inv-row-${r.id}`}>
                {columns.map((c) => (
                  <td key={c.key} title={r.title?.[c.key]} className="h-[38px] max-w-0 overflow-hidden px-2 text-center align-middle leading-5">
                    <span className={`block truncate ${c.clip ? "" : "num"}`}>{r.cells[c.key]}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > 0 && (
        <div className="mt-[10px] flex h-8 items-center justify-end gap-2 text-sm text-[#4b5b78]" data-testid="inv-list-pager">
          <span>
            共 {sorted.length} 条 · 第 {cur + 1}/{pages} 页
          </span>
          <button type="button" className="rounded border px-2 py-0.5 disabled:opacity-40" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
            上一页
          </button>
          <button
            type="button"
            className="rounded border px-2 py-0.5 disabled:opacity-40"
            disabled={cur >= pages - 1}
            onClick={() => setPage(cur + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
}

const pctLabel = (v: number) => (Number.isInteger(v) ? `${v}%` : `${fmt(v, 2)}%`);
const wanOrDash = (v: number | null) => (v == null ? "—" : fmtWan(toWan(v), false));

function ratio(a: number | null, b: number | null): { text: string; sort: number | null } {
  if (a == null || b == null) return { text: "—", sort: null };
  if (b === 0) return { text: "不计算", sort: null };
  const r = (a / b) * 100;
  return { text: fmtPct(r), sort: r };
}

const dashNa = (v: string) => (v === "未提供" ? "—" : v);

function pctValue(v: string): number | null {
  if (!v.endsWith("%")) return null;
  const n = Number(v.slice(0, -1));
  return Number.isFinite(n) ? n : null;
}

const unitName = (id: string) => orgDisplayName(id);

/** 每页行数随可视高度自适应 */
function useAutoPageSize(ref: RefObject<HTMLElement | null>) {
  const [n, setN] = useState(6);
  useEffect(() => {
    const measure = () => {
      const table = ref.current?.querySelector("table");
      if (!table) return;
      const head = table.querySelector("thead")?.getBoundingClientRect().height ?? 42;
      const top = table.getBoundingClientRect().top;
      const foot = document.querySelector("footer")?.getBoundingClientRect().height ?? 0;
      const next = Math.max(1, Math.floor((window.innerHeight - top - head - 32 - 10 - foot) / 38));
      setN((p) => (p === next ? p : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return n;
}

function PhaseBoard({ rows, scope }: { rows: InvRow[]; scope: Scope }) {
  const params = useSearchParams();
  const ref = useRef<HTMLElement>(null);
  const pageSize = useAutoPageSize(ref);
  const stage = params.get("stage");
  const [phaseRaw, setPhase] = useParam(
    "phase",
    stage === "reserve" || stage === "decision" ? "pre" : stage === "handover" ? "post" : "mid",
  );
  const phase = phaseRaw === "pre" || phaseRaw === "post" ? phaseRaw : "mid";
  const [preCls, setPreCls] = useClassParam("preclass");
  const [midCls, setMidCls] = useClassParam("midclass");
  const [postCls, setPostCls] = useClassParam("postclass");
  const [ctab, setCtab] = useParam("ctab", "plan");
  const [trendOpen, setTrendOpen] = useState(false);
  const midView = ctab === "progress" || ctab === "prog" ? "progress" : "plan";
  const pre = useMemo(() => rows.filter((r) => r.phase === "pre"), [rows]);
  const mid = useMemo(() => rows.filter((r) => r.phase === "mid"), [rows]);
  const post = useMemo(() => rows.filter((r) => r.phase === "post"), [rows]);
  const list = phase === "pre" ? pre : phase === "post" ? post : mid;
  const counts = {
    "1": list.filter((r) => r.project.invClass === "1").length,
    "2": list.filter((r) => r.project.invClass === "2").length,
  };
  const cls = phase === "pre" ? preCls : phase === "post" ? postCls : midCls;
  const setCls = phase === "pre" ? setPreCls : phase === "post" ? setPostCls : setMidCls;
  const shown = list.filter((r) => r.project.invClass === cls);
  const compMonth = latestCompMonth(scope.asOf);
  const progDate = latestProgressDate(scope.asOf);
  const compMonthText = compMonth ? `${compMonth.slice(0, 4)}年${Number(compMonth.slice(5))}月` : "未取得";
  const unitText =
    phase === "pre"
      ? "金额单位：万元"
      : phase === "mid" && midView === "plan"
        ? `金额单位：万元 · 当月 ${compMonthText}`
        : phase === "mid"
          ? progDate
            ? `进度月报 ${progDate}`
            : "进度月报未取得"
          : "";
  const trendBtn = phase === "mid" && midView === "plan";
  const trend = useMemo(() => midTrend(mid, scope.asOf), [mid, scope.asOf]);
  const trendData = trend.months.map((m, i) => `${m}:${trend.roll[i] ?? ""}:${trend.comp[i] ?? ""}`).join("|");
  const trendOpt = useMemo(
    () =>
      trendOption(
        {
          x: trend.months.map((m) => `${Number(m.slice(5))}月`),
          lines: [
            { name: "月度滚动计划", data: trend.roll, type: "line" },
            { name: "月度投资完成", data: trend.comp, type: "line" },
          ],
          unit: "万元",
        },
        { consistentMoney: true },
      ),
    [trend],
  );
  const reset = `${scope.orgId}|${scope.sub}|${scope.asOf}|${phase}|${cls}|${list.map((r) => r.project.id).join(",")}`;
  const emptyText = counts[cls] === 0 ? `当前范围内没有${cls === "1" ? "一类" : "二类"}项目` : "当前范围内没有该类项目";
  const stageDate = latestStageDate(scope.asOf);
  const stageNote = stageDate ? (stageDate === scope.asOf ? "" : `阶段数据截至 ${stageDate}`) : "未取得该日阶段数据";

  return (
    <section
      ref={ref}
      className="rounded-2xl border border-[#d5e4f5] bg-white shadow-[0_8px_28px_rgba(31,78,140,0.06)] px-4 pt-1 pb-0"
      data-testid="inv-phase-board"
      data-phase={phase}
      data-page-size={pageSize}
    >
      <div className="flex h-[44px] items-end justify-between gap-3 border-b border-[#e6ecf5]" data-testid="inv-phases">
        <div role="tablist" aria-label="投资阶段" className="flex h-[44px] items-end gap-6">
          {PHASES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={phase === p.id}
              data-testid={`inv-phase-${p.id}`}
              onClick={() => setPhase(p.id)}
              className={
                phase === p.id
                  ? "h-[44px] border-b-2 border-[#2457a7] text-[18px] leading-none font-semibold text-[#102f5b]"
                  : "h-[44px] border-b-2 border-transparent text-[18px] leading-none font-medium text-[#5c6d88] hover:text-[#102f5b]"
              }
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex h-[44px] items-center gap-3">
          {stageNote ? <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">{stageNote}</span> : null}
          {trendBtn ? (
            <button
              type="button"
              data-testid="inv-mid-trend-open"
              onClick={() => setTrendOpen(true)}
              className="rounded-md px-2 py-1 text-[15px] font-medium text-[#2457a7] hover:bg-[#eef4fd]"
            >
              月度趋势
            </button>
          ) : (
            <span className="inline-block h-8 w-16" aria-hidden />
          )}
        </div>
      </div>
      <div className="flex h-[40px] items-center justify-between gap-3">
        <div className="flex h-[40px] items-end gap-5" data-testid={phase === "mid" ? "inv-mid-tabs" : undefined}>
          {phase === "mid" &&
            (
              [
                ["plan", "投资执行"],
                ["progress", "项目进度"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={midView === k}
                data-testid={`inv-mid-view-${k}`}
                onClick={() => setCtab(k)}
                className={
                  midView === k
                    ? "h-[40px] border-b-2 border-[#7aa2d6] text-[15px] font-medium text-[#102f5b]"
                    : "h-[40px] border-b-2 border-transparent text-[15px] text-[#5c6d88] hover:text-[#102f5b]"
                }
              >
                {label}
              </button>
            ))}
        </div>
        <div className="ml-auto flex h-[40px] items-center gap-3">
          <span
            className="text-sm whitespace-nowrap text-[#5b6b85]"
            data-testid="inv-money-unit"
            data-month={phase === "mid" && midView === "plan" ? (compMonth ?? "") : ""}
            data-progress={phase === "mid" && midView === "progress" ? (progDate ?? "") : ""}
          >
            {unitText}
          </span>
          <div role="tablist" aria-label="项目分类" className="inline-flex h-8 items-center rounded-lg bg-[#eef3f9] p-0.5" data-testid={`inv-${phase}-classes`}>
            {(["1", "2"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={cls === c}
                data-testid={`inv-${phase}-class-${c}`}
                data-count={counts[c]}
                onClick={() => setCls(c)}
                className={
                  cls === c
                    ? "h-7 rounded-md bg-white px-2.5 text-sm font-medium text-[#102f5b] shadow-sm"
                    : "h-7 rounded-md px-2.5 text-sm text-[#4b5b78] hover:text-[#102f5b]"
                }
              >
                {c === "1" ? "一类项目" : "二类项目"}（{counts[c]}）
              </button>
            ))}
          </div>
        </div>
      </div>
      {phase === "pre" && (
        <div data-testid="inv-pre" data-class={preCls}>
          <PhaseTable
            testId="inv-pre-table"
            resetKey={reset}
            pageSize={pageSize}
            emptyText={emptyText}
            columns={[
              { key: "n", label: "项目名称", name: "项目名称", width: "45%", clip: true },
              { key: "o", label: "所属单位", name: "所属单位", width: "30%" },
              { key: "a", label: "拟投资金额", name: "拟投资金额", width: "25%" },
            ]}
            rows={shown.map((r) => ({
              id: r.project.id,
              title: { n: r.project.name, o: unitName(r.project.orgId) },
              cells: { n: r.project.name, o: unitName(r.project.orgId), a: wanPlain(r.project.proposedAmount ?? null) },
              sort: {
                n: r.project.name,
                o: unitName(r.project.orgId),
                a: r.project.proposedAmount == null ? null : toWan(r.project.proposedAmount),
              },
            }))}
          />
        </div>
      )}
      {phase === "mid" && midView === "plan" && (
        <div data-testid="inv-mid" data-class={midCls}>
          <div data-testid="inv-mid-plan">
            <PhaseTable
              testId="inv-mid-exec"
              resetKey={`${reset}|plan`}
              pageSize={pageSize}
              emptyText={emptyText}
              columns={[
                { key: "o", label: "所属单位", name: "所属单位", width: "14%" },
                { key: "w", label: "WBS编码", name: "WBS编码", width: "11%" },
                { key: "n", label: "项目名称", name: "项目名称", width: "18%", clip: true },
                { key: "b", label: "批准概算", name: "批准概算", width: "12%" },
                { key: "m", label: twoLine(["当月", "投资完成"]), name: "当月投资完成", width: "12%" },
                { key: "c", label: twoLine(["截至当月", "累计完成投资"]), name: "截至当月累计完成投资", width: "13%" },
                { key: "i", label: twoLine(["已下达", "计划完成率（%）"]), name: "已下达计划完成率（%）", width: "10%" },
                { key: "g", label: twoLine(["年度指导计划", "完成率（%）"]), name: "年度指导计划完成率（%）", width: "10%" },
              ]}
              rows={shown.map((r) => {
                const id = r.project.id;
                const b = approvedBudget(id, scope.asOf);
                const budget = b && /批复|批准/.test(b.version) ? b : null;
                const m = monthComp(id, compMonth);
                const c = ytdComp(id, compMonth);
                const iss = ratio(c, issuedOf(id, scope.asOf));
                const gui = ratio(c, guidanceOf(id, scope.asOf));
                const wbs = wbsOf(id, scope.asOf);
                return {
                  id,
                  title: { n: r.project.name, o: unitName(r.project.orgId) },
                  cells: {
                    o: unitName(r.project.orgId),
                    w: wbs ?? "—",
                    n: r.project.name,
                    b: wanOrDash(budget?.amount ?? null),
                    m: wanOrDash(m),
                    c: wanOrDash(c),
                    i: iss.text,
                    g: gui.text,
                  },
                  sort: {
                    o: unitName(r.project.orgId),
                    w: wbs,
                    n: r.project.name,
                    b: budget ? toWan(budget.amount) : null,
                    m: m == null ? null : toWan(m),
                    c: c == null ? null : toWan(c),
                    i: iss.sort,
                    g: gui.sort,
                  },
                };
              })}
            />
          </div>
        </div>
      )}
      {phase === "mid" && midView === "progress" && (
        <div data-testid="inv-mid" data-class={midCls}>
          <div data-testid="inv-mid-progress">
            <PhaseTable
              testId="inv-mid-progress-table"
              resetKey={`${reset}|progress`}
              pageSize={pageSize}
              emptyText={emptyText}
              columns={[
                { key: "o", label: "所属单位", name: "所属单位", width: "16%" },
                { key: "w", label: "WBS编码", name: "WBS编码", width: "12%" },
                { key: "n", label: "项目名称", name: "项目名称", width: "24%", clip: true },
                { key: "p", label: twoLine(["计划累计", "进度（%）"]), name: "计划累计进度（%）", width: "16%" },
                { key: "a", label: twoLine(["实际累计", "进度（%）"]), name: "实际累计进度（%）", width: "16%" },
                { key: "d", label: twoLine(["累计进度", "执行偏差（%）"]), name: "累计进度执行偏差（%）", width: "16%" },
              ]}
              rows={shown.map((r) => {
                const p = progressOf(r.project.id, progDate);
                const wbs = wbsOf(r.project.id, scope.asOf);
                return {
                  id: r.project.id,
                  title: { n: r.project.name, o: unitName(r.project.orgId) },
                  cells: {
                    o: unitName(r.project.orgId),
                    w: wbs ?? "—",
                    n: r.project.name,
                    p: p ? pctLabel(p.plan) : "—",
                    a: p ? pctLabel(p.actual) : "—",
                    d: p ? `${fmtSigned(p.delta, 2)}%` : "—",
                  },
                  sort: {
                    o: unitName(r.project.orgId),
                    w: wbs,
                    n: r.project.name,
                    p: p?.plan ?? null,
                    a: p?.actual ?? null,
                    d: p?.delta ?? null,
                  },
                };
              })}
            />
          </div>
        </div>
      )}
      {phase === "post" && (
        <div data-testid="inv-post" data-class={postCls}>
          <PhaseTable
            testId="inv-post-table"
            resetKey={`${reset}|post`}
            pageSize={pageSize}
            emptyText={emptyText}
            columns={[
              { key: "o", label: "所属单位", name: "所属单位", width: "14%" },
              { key: "w", label: "WBS编码", name: "WBS编码", width: "10%" },
              { key: "n", label: "项目名称", name: "项目名称", width: "18%", clip: true },
              { key: "s", label: "开工时间", name: "开工时间", width: "8%" },
              { key: "f", label: "竣工时间", name: "竣工时间", width: "8%" },
              { key: "e", label: "后评价时间", name: "后评价时间", width: "8%" },
              { key: "y", label: "投资收益率", name: "投资收益率", width: "8.5%" },
              { key: "u", label: "利用率", name: "利用率", width: "8.5%" },
              { key: "h", label: "完好率", name: "完好率", width: "8.5%" },
              { key: "a", label: "可用率", name: "可用率", width: "8.5%" },
            ]}
            rows={shown.map((r) => {
              const id = r.project.id;
              const ben = benefitOf(id, scope.asOf);
              const rates = assetRates(id, scope.asOf);
              const wbs = wbsOf(id, scope.asOf);
              const s = startDateOf(id, scope.asOf);
              const f = finishDateOf(id, scope.asOf);
              const e = postEvalDateOf(id, scope.asOf);
              const u = dashNa(rates.util);
              const h = dashNa(rates.intact);
              const a = dashNa(rates.ready);
              return {
                id,
                title: { n: r.project.name, o: unitName(r.project.orgId) },
                cells: {
                  o: unitName(r.project.orgId),
                  w: wbs ?? "—",
                  n: r.project.name,
                  s: s ?? "—",
                  f: f ?? "—",
                  e: e ?? "—",
                  y: ben ? fmtPct(ben.metricValue) : "—",
                  u,
                  h,
                  a,
                },
                sort: {
                  o: unitName(r.project.orgId),
                  w: wbs,
                  n: r.project.name,
                  s,
                  f,
                  e,
                  y: ben?.metricValue ?? null,
                  u: pctValue(u),
                  h: pctValue(h),
                  a: pctValue(a),
                },
              };
            })}
          />
        </div>
      )}
      <DialogRoot open={trendOpen} onOpenChange={setTrendOpen}>
        <DialogContent className="max-w-[760px] sm:max-w-[760px]" data-testid="inv-mid-trend" data-trend={trendData}>
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-3 pr-8">
              <DialogTitle className="text-[18px] text-[#102f5b]">投中项目月度计划与完成</DialogTitle>
              <span className="rounded-md bg-[#eef3f9] px-2 py-0.5 text-sm text-[#3e4f6d]">全部投中项目</span>
            </div>
          </DialogHeader>
          <EChart height={300} option={trendOpt} />
        </DialogContent>
      </DialogRoot>
    </section>
  );
}

/* ───────── 页面 ───────── */

const KPIS = ["count", "plan", "comp", "rate"] as const;
const KPI_LABEL = { count: "年度计划项目数", plan: "年度指导计划额", comp: "本年累计完成投资", rate: "年度计划执行率" };
const KPI_TONE = { count: "#2F6FE4", plan: "#3C4FA8", comp: "#0E8A84", rate: "#1C7CA6" };
const SERIES = ["年度已下达计划", "年度累计完成投资额"];

function KpiCard({ label, m, tone, onClick }: { label: string; m: Metric; tone: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-full min-w-0 flex-col justify-center rounded-2xl border border-[#e3eef8] bg-[#f7fbfe] px-2 py-2 text-left shadow-[0_8px_28px_rgba(31,78,140,0.06)] hover:border-[#8fb0e6] focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none"
      style={{ borderTop: `2px solid ${tone}` }}
    >
      <span className="text-[14px] leading-[18px] text-[#17325c]">{label}</span>
      <span className="num mt-1 flex items-baseline gap-1 whitespace-nowrap">
        <span className="text-[32px] leading-none font-medium" style={{ color: tone }}>
          {m.value == null ? (m.statusText ?? "—") : fmtUnit(m.value, m.unit, true)}
        </span>
        {m.value != null && <span className="shrink-0 text-[14px] leading-none font-medium text-[#5c6f88]">{m.unit}</span>}
      </span>
    </button>
  );
}

export function InvestmentPage() {
  const { scope } = useScope();
  const drill = useDrill();
  const [itype] = useParam("itype", "all");
  const [dim, setDim] = useState<"org" | "type">("org");
  const [page, setPage] = useState(0);
  const rows = useMemo(() => invLedger(scope, itype), [scope, itype]);
  const guide = guidanceSum(rows, scope.asOf);
  const comp = compSum(rows);
  const span = execSpanLabel(scope.asOf);
  const orgGroups = groupByOrg(scope, rows);
  const typeGroups = groupByType(rows);
  const groups: { name: string; rows: InvRow[]; id?: string; self?: boolean }[] = dim === "org" ? orgGroups : typeGroups;
  const items: BarItem[] = groups.map((g) => {
    const plan = issuedSum(g.rows, scope.asOf);
    const done = compSum(g.rows);
    return {
      id: g.id,
      self: g.self,
      name: g.name,
      plan: plan == null ? null : toWan(plan),
      comp: done == null ? null : toWan(done),
    };
  });
  const positives = items.flatMap((i) => [i.plan, i.comp]).filter((v): v is number => v != null && v > 0);
  const scale = positives.length ? Math.max(...positives) : 0;
  const pages = Math.max(1, Math.ceil(items.length / 4));
  const cur = Math.min(page, pages - 1);
  const pageItems = items.slice(cur * 4, cur * 4 + 4);
  const key = `${dim}|${itype}|${scope.orgId}|${scope.sub}|${scope.asOf}`;
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) {
    setLastKey(key);
    setPage(0);
  }
  const kpi = (k: (typeof KPIS)[number]): Metric =>
    k === "count"
      ? annualMetric(rows, "count", scope.asOf)
      : k === "comp"
        ? annualMetric(rows, "comp", scope.asOf)
        : k === "plan"
          ? guide == null
            ? metricNa("na", "万元", "未提供")
            : metricOk(toWan(guide), "万元", ["SRC-INV-GUIDE"])
          : comp == null || guide == null
            ? metricNa("na", "%", "未提供")
            : guide === 0
              ? metricNa("na", "%", "不计算")
              : metricOk(ratioPct(comp, guide)!, "%", ["SRC-INV-GUIDE", "SRC-INV-COMP"]);
  const chartData = (list: BarItem[]) => list.map((i) => `${i.name}:${i.plan ?? "null"},${i.comp ?? "null"}`).join("|");

  return (
    <div className="min-w-0 -mb-3 space-y-2" data-testid="inv-page">
      <div className="grid h-[230px] grid-cols-1 gap-[12px] min-[1100px]:grid-cols-[minmax(390px,3fr)_minmax(0,7fr)] min-[1100px]:gap-4 min-[1440px]:h-[250px]">
        <div className="grid h-full grid-cols-2 grid-rows-2 gap-[12px]" data-testid="inv-kpis">
          {KPIS.map((k) => (
            <KpiCard
              key={k}
              label={KPI_LABEL[k]}
              tone={KPI_TONE[k]}
              m={kpi(k)}
              onClick={() => drill.open({ kind: "invAnnual", metric: k, ...(k === "count" && itype !== "all" ? { typeName: itype } : {}) })}
            />
          ))}
        </div>
        <section
          className="flex h-full min-w-0 flex-col rounded-2xl border border-[#d5e4f5] bg-white shadow-[0_8px_28px_rgba(31,78,140,0.06)]"
          data-testid="inv-exec-chart"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e6ecf5] px-3 py-1.5">
            <div className="flex min-w-0 items-baseline gap-3">
              <h2 className="shrink-0 text-[16px] font-medium text-[#102f5b]">投资计划执行情况</h2>
              <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]" data-testid="inv-exec-span">
                {span ?? "未取得"}
              </span>
            </div>
            <Segmented
              size="sm"
              value={dim}
              onChange={setDim}
              items={[
                { value: "org", label: "所属单位" },
                { value: "type", label: "项目类型" },
              ]}
            />
          </header>
          <div
            className="flex min-h-0 flex-1 flex-col px-2 pt-1 pb-2"
            data-testid={dim === "org" ? "inv-org-chart" : "inv-type-chart"}
            data-series={SERIES.join("|")}
            data-scale={scale}
            data-chart={chartData(items)}
            data-page-chart={chartData(pageItems)}
          >
            {pageItems.length ? (
              <ExecBars
                items={pageItems}
                scale={scale}
                onOpen={(name) => {
                  if (dim === "org") {
                    const g = orgGroups.find((x) => x.name === name);
                    if (g)
                      drill.open({
                        kind: "invAnnual",
                        metric: "comp",
                        board: "exec",
                        node: g.id,
                        selfOrg: g.self ? g.id : undefined,
                        typeName: itype === "all" ? undefined : itype,
                      });
                  } else drill.open({ kind: "invAnnual", metric: "comp", board: "exec", typeName: name });
                }}
              />
            ) : (
              <Empty text="当前范围内没有纳入本年度台账的项目" />
            )}
            {pages > 1 && (
              <div className="flex items-center justify-end gap-2 text-sm text-[#4b5b78]" data-testid="inv-chart-pager">
                <span>
                  共 {items.length} 个{dim === "org" ? "单位" : "类型"} · 第 {cur + 1}/{pages} 页
                </span>
                <button type="button" className="rounded border px-2 py-0.5 disabled:opacity-40" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
                  上一页
                </button>
                <button
                  type="button"
                  className="rounded border px-2 py-0.5 disabled:opacity-40"
                  disabled={cur >= pages - 1}
                  onClick={() => setPage(cur + 1)}
                >
                  下一页
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
      <PhaseBoard rows={rows} scope={scope} />
    </div>
  );
}
