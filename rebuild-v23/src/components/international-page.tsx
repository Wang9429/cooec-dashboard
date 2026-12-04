"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { db } from "@/data";
import type { IntlReport } from "@/data/pages-types";
import {
  awardMonth,
  awardOf,
  earnedValue,
  lightCounts,
  matchLight,
  orgSlice,
  projectOrg,
  reportMonth,
  reportsOf,
  revenueOf,
  revMonth,
  scopeSet,
  unitSlices,
  type UnitSlice,
} from "@/lib/biz";
import { useDrill } from "@/lib/drill";
import { fmt, fmtPct, fmtSigned, fmtWan, toWan } from "@/lib/format";
import { monthLabel, orgDisplayName } from "@/lib/org";
import { useParam, useScope } from "@/lib/scope";
import { Card, Chip } from "./ui";

const NA = "未取得";
const LIGHT_COLOR: Record<string, string> = { 红: "#e24b4b", 黄: "#e2b100", 绿: "#2ea36a" };
const LIGHT_TEXT: Record<string, string> = { 红: "红灯", 黄: "黄灯", 绿: "绿灯" };

function Light({ color }: { color?: string | null }) {
  return color ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: LIGHT_COLOR[color] }} aria-hidden />
      <span>{LIGHT_TEXT[color]}</span>
    </span>
  ) : (
    <span className="text-[#8a97ad]">未取得</span>
  );
}

const wan = (v: number | null | undefined) => (v == null ? "—" : fmtWan(toWan(v)));
const wanUnit = (v: number | null | undefined, known: boolean) => (known && v != null ? `${wan(v)} 万元` : "—");
const sliceKey = (s: UnitSlice) => `${s.id}:${s.selfOnly ? "1" : "0"}`;
const AWARD_COLS = "128px minmax(140px, 1fr) 64px 112px 124px";

function WrapAt({ text }: { text: string }) {
  const i = text.indexOf("（");
  return i < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, i)}
      <wbr />
      {text.slice(i)}
    </>
  );
}

interface Col {
  key: string;
  label: ReactNode;
  width: string;
  wrap?: boolean;
}

const PROGRESS_COLS: Col[] = [
  { key: "org", label: "所属单位", width: "13%" },
  { key: "name", label: "项目名称", width: "18%" },
  { key: "status", label: "项目状态", width: "7%" },
  { key: "plate", label: "板块", width: "6%" },
  { key: "plan", label: "累计计划进度", width: "10%" },
  { key: "actual", label: "累计实际进度", width: "10%" },
  { key: "gap", label: "进度差值（百分点）", width: "12%" },
  { key: "spi", label: "SPI", width: "6%" },
  { key: "pl", label: "进度预警", width: "9%" },
  { key: "cl", label: "费用预警", width: "9%" },
];

const COST_COLS: Col[] = [
  { key: "org", label: "所属单位", width: "13%" },
  { key: "name", label: "项目名称", width: "18%" },
  { key: "status", label: "项目状态", width: "7%" },
  { key: "planCost", label: "累计计划成本", width: "9%" },
  { key: "actualCost", label: "累计实际成本", width: "9%" },
  { key: "costGap", label: "累计费用差值", width: "10%" },
  { key: "cpi", label: "CPI", width: "5%" },
  { key: "resp", label: <WrapAt text="责任制利润率（全周期）" />, width: "11%", wrap: true },
  { key: "finish", label: <WrapAt text="预估完工利润率（全周期）" />, width: "11%", wrap: true },
  { key: "cl", label: "费用预警", width: "7%" },
];

function ViewTab({ id, current, onSelect, children }: { id: string; current: string; onSelect: () => void; children: ReactNode }) {
  const on = current === id;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      data-testid={`intl-view-${id}`}
      onClick={onSelect}
      className={`rounded px-2.5 py-1 text-sm ${on ? "bg-[#2F6FE4] text-white" : "text-[#2F6FE4] hover:bg-[#eef5fc]"}`}
    >
      {children}
    </button>
  );
}

function Support({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className} data-slot="support">
      <div className="text-[13px] leading-4 whitespace-nowrap text-[#5c6d88]">{label}</div>
      <div className="num mt-1 text-[18px] leading-none font-semibold whitespace-nowrap text-[#102f5b]">{value}</div>
    </div>
  );
}

function RateCard({
  testId,
  title,
  rate,
  leftLabel,
  leftValue,
  rightLabel,
  rightValue,
  extraLabel,
  extraValue,
  onOpen,
  openTestId,
  divided,
}: {
  testId: string;
  title: string;
  rate: number | null;
  leftLabel: string;
  leftValue: string;
  rightLabel: string;
  rightValue: string;
  extraLabel?: string;
  extraValue?: string;
  onOpen: () => void;
  openTestId: string;
  divided?: boolean;
}) {
  return (
    <section
      className={`flex h-full min-w-0 flex-col px-3 py-3 ${divided ? "border-t border-[#e3eef8] min-[720px]:border-t-0 min-[720px]:border-l" : ""}`}
      data-testid={testId}
      data-rate={rate == null ? "" : String(rate)}
    >
      <h2 className="text-[15px] leading-5 font-medium text-[#102f5b]">{title}</h2>
      <div className="num mt-[5px] inline-flex items-baseline whitespace-nowrap" data-slot="rate">
        <span className="text-[36px] leading-none font-semibold text-[#102f5b]">{rate == null ? "—" : fmt(rate, 2)}</span>
        {rate != null && <span className="ml-0.5 text-[16px] font-medium text-[#17325c]">%</span>}
      </div>
      <Support label={leftLabel} value={leftValue} className="mt-2" />
      <Support label={rightLabel} value={rightValue} className="mt-[11px]" />
      {extraLabel ? (
        <p className="mt-2 whitespace-nowrap text-[13px] leading-5 text-[#6a7891]" data-slot="gap">
          {extraLabel} <span className="num text-[#102f5b]">{extraValue}</span>
        </p>
      ) : null}
      <button
        type="button"
        data-testid={openTestId}
        onClick={onOpen}
        className="mt-auto w-fit pt-2 text-[13px] leading-5 text-[#2457a7] hover:underline focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none"
      >
        按所属单位查看
      </button>
    </section>
  );
}

function AwardBar({
  slice,
  actual,
  target,
  rate,
  scale,
  known,
  onOpen,
}: {
  slice: UnitSlice;
  actual: number;
  target: number | null;
  rate: number | null;
  scale: number;
  known: boolean;
  onOpen: () => void;
}) {
  const fill = rate == null || rate <= 0 || scale <= 0 ? 0 : Math.min(100, (rate / scale) * 100);
  const mark = scale <= 0 ? 0 : Math.min(100, (100 / scale) * 100);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="grid h-[28px] w-full items-center gap-x-[12px] rounded-md text-left hover:bg-[#f4f8fd] focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none"
      style={{ gridTemplateColumns: AWARD_COLS }}
      data-testid={`intl-award-bar-${slice.id}`}
      data-self={slice.selfOnly ? "1" : "0"}
      data-rate={rate == null ? "" : String(rate)}
      data-scale={scale}
    >
      <span className="whitespace-nowrap text-[13px] leading-5 text-[#263952]">{slice.label}</span>
      <span className="relative h-2 rounded-[2px] bg-[#e7eef6]">
        {fill > 0 ? (
          <span
            className="absolute inset-y-0 left-0 rounded-[2px] bg-[#2457a7]"
            style={{ width: `${fill}%` }}
            data-testid={`intl-award-fill-${slice.id}`}
          />
        ) : null}
        <span
          className="absolute top-[-4px] bottom-[-4px] z-[1] w-px bg-[#102f5b]"
          style={{ left: `${mark}%` }}
          data-testid={`intl-award-mark-${slice.id}`}
        />
      </span>
      <span className={`num text-right text-[13px] font-medium whitespace-nowrap ${rate == null ? "text-[#8a97ad]" : "text-[#102f5b]"}`}>
        {rate == null ? "—" : fmtPct(rate)}
      </span>
      <span className="num text-right text-[13px] whitespace-nowrap text-[#102f5b]">{known ? wan(actual) : "—"}</span>
      <span className="num text-right text-[13px] whitespace-nowrap text-[#102f5b]">{target == null ? "—" : wan(target)}</span>
    </button>
  );
}

function Clip({ text, title }: { text: string; title?: string }) {
  const muted = text === NA || text === "—" || text === "不计算";
  return (
    <span className={`block max-w-full truncate ${muted ? "text-[#8a97ad]" : ""}`} title={title ?? text}>
      {text}
    </span>
  );
}

interface Row {
  id: string;
  testId: string;
  cells: Record<string, ReactNode>;
}

function KeyTable({
  columns,
  rows,
  pageSize,
  resetKey,
  testId,
  pagerTestId,
}: {
  columns: Col[];
  rows: Row[];
  pageSize: number;
  resetKey: string;
  testId: string;
  pagerTestId: string;
}) {
  const [page, setPage] = useState(0);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setPage(0);
  }
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const view = rows.slice(cur * pageSize, cur * pageSize + pageSize);
  return (
    <div data-testid={testId} className="min-w-0">
      <table className="w-full table-fixed border-collapse text-[15px] text-[#263952]">
        <colgroup>
          {columns.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-[#f8fafc] text-[13px] text-[#5c6d88]">
            {columns.map((c) => (
              <th key={c.key} className="h-[44px] overflow-hidden border-b border-[#dfe6ef] px-0.5 text-center align-middle font-medium">
                <span className={`block leading-4 ${c.wrap ? "" : "whitespace-nowrap"}`}>{c.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="h-[38px] px-2 text-center text-[#6a7891]">
                当前筛选无项目
              </td>
            </tr>
          )}
          {view.map((r) => (
            <tr key={r.id} data-testid={r.testId} className="border-b border-[#eef2f8]">
              {columns.map((c) => {
                const v = r.cells[c.key];
                const muted = v === NA || v === "—" || v === "不计算";
                return (
                  <td
                    key={c.key}
                    className={`h-[38px] max-h-[38px] overflow-hidden px-1 text-center align-middle whitespace-nowrap ${muted ? "text-[#8a97ad]" : ""}`}
                  >
                    {v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > pageSize && (
        <div className="mt-2 flex items-center justify-end gap-2 text-sm text-[#4b5b78]" data-testid={pagerTestId}>
          <span>
            共 {rows.length} 条 · 第 {cur + 1}/{pages} 页
          </span>
          <button
            type="button"
            className="rounded border border-[#dfe6ef] px-2 py-0.5 disabled:opacity-40"
            disabled={cur === 0}
            onClick={() => setPage(cur - 1)}
          >
            上一页
          </button>
          <button
            type="button"
            className="rounded border border-[#dfe6ef] px-2 py-0.5 disabled:opacity-40"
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

function Toggle({ testId, pressed, onClick, children }: { testId: string; pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${pressed ? "bg-[#eef4fd] text-[#2457a7]" : "hover:bg-[#f4f7fb]"}`}
    >
      {children}
    </button>
  );
}

function FilterSelect({
  testId,
  label,
  value,
  onChange,
  options,
}: {
  testId: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="flex items-center gap-1 text-sm text-[#3e4f6d]">
      {label}
      <select
        data-testid={testId}
        aria-label={label === "所属单位" ? "项目所属单位" : label}
        className="h-8 max-w-44 rounded-md border border-[#dfe6ef] bg-white px-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([v, l]) => (
          <option key={v || "all"} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** 每页行数：一页放得下时不分页，否则留出分页条；仍出现页面滚动时再收紧。 */
function useListPageSize(ref: RefObject<HTMLElement | null>, count: number, key: string) {
  const [n, setN] = useState(3);
  const lock = useRef<{ key: string; size: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const table = ref.current?.querySelector("table");
      if (!table || document.body.hasAttribute("data-scroll-locked")) return;
      const foot = document.querySelector("footer")?.getBoundingClientRect().height ?? 32;
      const top = table.getBoundingClientRect().top;
      const room = window.innerHeight - top - foot - 8;
      const all = Math.max(1, Math.floor((room - 44) / 38));
      const paged = Math.max(1, Math.floor((room - 44 - 36) / 38));
      let next = count <= all ? Math.max(count, 1) : paged;
      if (lock.current?.key === key) next = Math.min(next, lock.current.size);
      setN((p) => (p === next ? p : next));
      requestAnimationFrame(() => {
        if (document.body.hasAttribute("data-scroll-locked")) return;
        const over = document.documentElement.scrollHeight - window.innerHeight;
        const shown = table.querySelectorAll("tbody tr[data-testid]").length;
        if (over > 2 && shown > 1) {
          const size = Math.max(1, shown - Math.ceil(over / 38));
          lock.current = { key, size };
          setN((p) => (p === size ? p : size));
        }
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, count, key]);
  return n;
}

function plateOf(projectId: string, month: string) {
  const kinds = new Set(
    db.workPackages.filter((w) => w.projectId === projectId && w.actStart != null && w.actStart.slice(0, 7) <= month).map((w) => w.kind),
  );
  return kinds.size === 0 ? NA : kinds.size === 1 ? "单板块" : "多板块";
}

export function InternationalPage() {
  const { scope } = useScope();
  const drill = useDrill();
  const rMonth = revMonth(scope.asOf);
  const aMonth = awardMonth(scope.asOf);
  const repMonth = reportMonth(scope.asOf);
  const aUpto = aMonth ?? "";
  const within = scopeSet(scope);
  const ids = orgSlice(scope.orgId, !scope.sub, within);
  const rev = revenueOf(ids, rMonth ?? "0000-00");
  const award = awardOf(ids, aMonth ?? "0000-00");
  const slices = unitSlices(scope.orgId, !scope.sub, within, "award", aUpto);
  const reports = reportsOf(ids, repMonth ?? "0000-00");
  const [unit, setUnit] = useState("");
  const [light, setLight] = useState("");
  const [awardUnit, setAwardUnit] = useState("");
  const [itab, setItab] = useParam("itab", "progress");
  const tab = itab === "cost" ? "cost" : "progress";
  const scopeKey = `${scope.orgId}|${scope.sub}|${scope.period}|${scope.asOf}`;
  const sliceKeys = slices.map(sliceKey).join("|");
  const resetKey = `${scopeKey}|${sliceKeys}`;
  const [lastKey, setLastKey] = useState(resetKey);
  if (lastKey !== resetKey) {
    setLastKey(resetKey);
    setUnit("");
    setLight("");
    setAwardUnit((v) => (v && sliceKeys.split("|").includes(v) ? v : ""));
  }
  const units = [...new Set(reports.map((r) => projectOrg(r.projectId)))];
  const byUnit = reports.filter((r) => !unit || projectOrg(r.projectId) === unit);
  const counts = lightCounts(byUnit);
  const shown = byUnit.filter((r) => matchLight(r, light));
  const open = (metric: "rev" | "award", node = scope.orgId, selfOnly = !scope.sub) =>
    drill.open({ kind: "bizIntl", metric, node, selfOnly });
  const shownSlices = awardUnit ? slices.filter((s) => sliceKey(s) === awardUnit) : slices;
  const scale = Math.max(
    130,
    slices.map((s) => awardOf(orgSlice(s.id, s.selfOnly, within), aUpto).rate).reduce<number>((m, r) => (r != null && r > m ? r : m), 0),
  );
  const toggleLight = (k: string) => setLight((v) => (v === k ? "" : k));
  const listRef = useRef<HTMLDivElement>(null);
  const pageSize = useListPageSize(listRef, shown.length, `${scopeKey}|${unit}|${light}|${tab}|${shown.length}`);
  const revKnown = rev.sources.length > 0;
  const awardKnown = award.sources.length > 0;
  const ev = (r: IntlReport | undefined, k: "spi" | "cpi") => {
    if (!r) return NA;
    const v = earnedValue(r)[k];
    return v == null ? "—" : fmt(v, 2);
  };

  return (
    <div className="min-w-0 space-y-2" data-testid="intl-page">
      <section
        className="grid grid-cols-1 overflow-hidden rounded-2xl border border-[#d5e4f5] bg-white shadow-[0_8px_28px_rgba(31,78,140,0.06)] min-[1100px]:grid-cols-[minmax(0,44fr)_minmax(0,56fr)]"
        data-testid="intl-summary"
      >
        <div className="grid h-full min-w-0 grid-cols-1 min-[720px]:grid-cols-2">
          <RateCard
            testId="intl-rev"
            title="收入计划完成率"
            rate={rMonth && revKnown ? rev.rate : null}
            leftLabel="累计收入"
            leftValue={wanUnit(rev.actual, !!rMonth && revKnown)}
            rightLabel="同期累计收入计划"
            rightValue={wanUnit(rev.plan, rev.plan != null)}
            extraLabel="收入差额"
            extraValue={rev.gap != null && revKnown ? `${fmtSigned(toWan(rev.gap))} 万元` : "—"}
            onOpen={() => open("rev")}
            openTestId="intl-rev-open"
          />
          <RateCard
            testId="intl-award-sum"
            title="承揽额计划完成率"
            rate={aMonth && awardKnown ? award.rate : null}
            leftLabel="累计承揽额"
            leftValue={wanUnit(award.actual, !!aMonth && awardKnown)}
            rightLabel="年度承揽目标"
            rightValue={wanUnit(award.target, award.target != null)}
            onOpen={() => open("award")}
            openTestId="intl-award-open"
            divided
          />
        </div>
        <section
          className="flex min-w-0 flex-col border-t border-[#e3eef8] px-3 py-3 min-[1100px]:border-t-0 min-[1100px]:border-l"
          data-testid="intl-award-panel"
        >
          <div className="flex h-7 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <h2 className="whitespace-nowrap text-[15px] leading-5 font-medium text-[#102f5b]">所属单位承揽完成情况</h2>
              <span
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] leading-4 text-[#6a7891]"
                data-testid="intl-award-legend"
              >
                <span className="inline-block h-3 w-px shrink-0 bg-[#102f5b]" aria-hidden />
                100%目标
              </span>
            </div>
            <select
              aria-label="所属单位"
              data-testid="intl-award-unit"
              className={`h-7 max-w-[8.5rem] shrink-0 rounded-md border border-[#e1e7f0] bg-white px-2 text-[13px] [&>option]:text-[#263952] ${awardUnit ? "text-[#263952]" : "text-[#6a7891]"}`}
              value={awardUnit}
              onChange={(e) => setAwardUnit(e.target.value)}
            >
              <option value="">全部单位</option>
              {slices.map((s) => (
                <option key={sliceKey(s)} value={sliceKey(s)}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {slices.length ? (
            <div
              className="mt-1"
              data-testid="intl-award-chart"
              data-scale={scale}
              data-all={slices.map(sliceKey).join("|")}
              data-units={shownSlices.map(sliceKey).join("|")}
            >
              <div
                className="grid h-[18px] items-center gap-x-[12px] text-[12px] leading-4 whitespace-nowrap text-[#6a7891]"
                style={{ gridTemplateColumns: AWARD_COLS }}
              >
                <span>所属单位</span>
                <span className="col-span-2">完成率</span>
                <span className="text-right">累计承揽额（万元）</span>
                <span className="text-right">年度承揽目标（万元）</span>
              </div>
              <div>
                {shownSlices.map((s) => {
                  const a = awardOf(orgSlice(s.id, s.selfOnly, within), aUpto);
                  return (
                    <AwardBar
                      key={sliceKey(s)}
                      slice={s}
                      actual={a.actual}
                      target={a.target}
                      rate={a.rate}
                      scale={scale}
                      known={a.sources.length > 0}
                      onOpen={() => open("award", s.id, s.selfOnly)}
                    />
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-[15px] text-[#5c6d88]" data-testid="intl-award-empty">
              当前范围内暂无承接承揽指标的单位
            </p>
          )}
        </section>
      </section>
      <Card
        className="min-w-0"
        compact
        bodyClass="px-3 pt-2 pb-2"
        title="国际项目红黄绿灯跟踪"
        extra={
          <>
            <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">{repMonth ? monthLabel(repMonth) : "未取得月报"}</span>
            <div role="tablist" className="inline-flex rounded-md border border-[#dfe6ef] bg-white p-0.5">
              <ViewTab id="progress" current={tab} onSelect={() => setItab(null)}>
                进度与预警
              </ViewTab>
              <ViewTab id="cost" current={tab} onSelect={() => setItab("cost")}>
                费用与利润
              </ViewTab>
            </div>
          </>
        }
      >
        <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#3e4f6d]" data-testid="intl-warn">
          <FilterSelect
            testId="intl-project-unit"
            label="所属单位"
            value={unit}
            onChange={(v) => {
              setUnit(v);
              setLight("");
            }}
            options={[["", "全部单位"], ...units.map((u): [string, string] => [u, orgDisplayName(u)])]}
          />
          <Toggle testId="intl-key-total" pressed={light === ""} onClick={() => setLight("")}>
            重点国际项目 <b className="num text-[#102f5b]">{counts.total}</b>
          </Toggle>
          <span className="inline-flex items-center gap-1.5">
            进度预警
            <Toggle testId="intl-warn-pr" pressed={light === "progress-red"} onClick={() => toggleLight("progress-red")}>
              红 <b className="num text-[#102f5b]">{counts.pr}</b>
            </Toggle>
            <Toggle testId="intl-warn-py" pressed={light === "progress-yellow"} onClick={() => toggleLight("progress-yellow")}>
              黄 <b className="num text-[#102f5b]">{counts.py}</b>
            </Toggle>
          </span>
          <span className="inline-flex items-center gap-1.5">
            费用预警
            <Toggle testId="intl-warn-cr" pressed={light === "cost-red"} onClick={() => toggleLight("cost-red")}>
              红 <b className="num text-[#102f5b]">{counts.cr}</b>
            </Toggle>
            <Toggle testId="intl-warn-cy" pressed={light === "cost-yellow"} onClick={() => toggleLight("cost-yellow")}>
              黄 <b className="num text-[#102f5b]">{counts.cy}</b>
            </Toggle>
          </span>
          {light && (
            <Chip
              label={{ "": "", "progress-red": "进度红", "progress-yellow": "进度黄", "cost-red": "费用红", "cost-yellow": "费用黄" }[light] ?? ""}
              onClear={() => setLight("")}
            />
          )}
        </div>
        <div ref={listRef} data-page-size={pageSize}>
          <KeyTable
            testId="intl-key-list"
            pagerTestId="intl-list-pager"
            pageSize={pageSize}
            resetKey={`${scopeKey}|${unit}|${light}|${tab}`}
            columns={tab === "cost" ? COST_COLS : PROGRESS_COLS}
            rows={shown.map((r) => {
              const p = db.engProjects.find((x) => x.id === r.projectId);
              const name = p?.name ?? NA;
              const org = orgDisplayName(projectOrg(r.projectId)) || NA;
              return {
                id: r.id,
                testId: `key-row-${r.projectId}`,
                cells: {
                  org: <Clip text={org} />,
                  name: <Clip text={name} title={name} />,
                  status: p?.status ?? NA,
                  plate: plateOf(r.projectId, repMonth ?? ""),
                  plan: fmtPct(r.planPct),
                  actual: fmtPct(r.actualPct),
                  gap: fmtSigned(r.actualPct - r.planPct),
                  spi: ev(r, "spi"),
                  cpi: ev(r, "cpi"),
                  planCost: NA,
                  actualCost: fmt(r.ac, 2),
                  costGap: NA,
                  resp: NA,
                  finish: NA,
                  pl: <Light color={r.progressLight} />,
                  cl: <Light color={r.costLight} />,
                },
              };
            })}
          />
        </div>
      </Card>
    </div>
  );
}
