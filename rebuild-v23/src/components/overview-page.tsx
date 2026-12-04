"use client";

import { ArrowRight, ChartColumnIncreasing, Globe, Network, WalletCards, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { fmt, fmtWan, toWan } from "@/lib/format";
import {
  balanceSummary,
  concentration,
  distribution,
  operatingCashFlow,
  accountRows,
  overdueRows,
  overdueSummary,
  payableCoverage,
  reportMetric,
  type ReportMetric,
} from "@/lib/funds";
import { intlAward, intlAwardMonth, intlFigure, intlOrgSet, intlRevenue, intlRevenueMonth } from "@/lib/intl-eng";
import {
  investmentCompletion,
  investmentDataDate,
  investmentGuidance,
  investmentLedger,
  investmentMetric,
  ratio,
} from "@/lib/investment";
import type { Metric } from "@/lib/metric";
import { isHeadquarters, monthEnd, reportScope, scopeOrgIds, scopeParams } from "@/lib/org";
import { investorMix } from "@/lib/property";
import { useScope } from "@/lib/scope";
import { NavLink } from "./app-shell";
import { InvestorDonut } from "./investor-donut";

const OV_CSS = `
.ov-page {
  --ov-title: 17px; --ov-hero: 34px; --ov-rate: 30px; --ov-aux: 21px;
  --ov-label: 14px; --ov-meta: 13px; --ov-unit: 13px; --ov-tick: 12px; --ov-bar-label: 13px;
  --ov-ring: 100px; --ov-bar: 14px; --ov-vbar: 40px; --ov-icon: 28px; --ov-btn: 26px;
  --ov-pad-x: 18px; --ov-pad-y: 12px;
  --ov-body: 10px; --ov-bar-gap: 12px; --ov-cat: 30px; --ov-head: 28px; --ov-cat-font: 13px;
}
@media (min-width: 1440px) {
  .ov-page {
    --ov-title: 18px; --ov-hero: 40px; --ov-rate: 34px; --ov-aux: 24px;
    --ov-label: 15px; --ov-meta: 13px; --ov-unit: 14px; --ov-tick: 12px; --ov-bar-label: 14px;
    --ov-ring: 124px; --ov-bar: 18px; --ov-vbar: 50px; --ov-icon: 30px; --ov-btn: 28px;
    --ov-pad-x: 22px; --ov-pad-y: 16px;
    --ov-body: 14px; --ov-bar-gap: 18px; --ov-cat-font: 14px;
  }
}
@media (min-width: 1800px) {
  .ov-page {
    --ov-title: 20px; --ov-hero: 50px; --ov-rate: 42px; --ov-aux: 29px;
    --ov-label: 16px; --ov-meta: 15px; --ov-unit: 16px; --ov-tick: 13px; --ov-bar-label: 15px;
    --ov-ring: 184px; --ov-bar: 22px; --ov-vbar: 62px; --ov-icon: 34px; --ov-btn: 32px;
    --ov-pad-x: 28px; --ov-pad-y: 20px;
    --ov-body: 18px; --ov-bar-gap: 24px; --ov-cat: 36px; --ov-cat-font: 16px;
  }
}
.ov-card {
  background: linear-gradient(180deg, #ffffff 0%, #ffffff 62%, #f6faff 100%);
  border: 1px solid #dfeaf5;
  box-shadow: 0 1px 2px rgba(17, 46, 80, 0.04), 0 6px 20px rgba(17, 46, 80, 0.06);
}
.ov-card-accent {
  background: linear-gradient(90deg, #246bee 0%, #4096f3 38%, #0faaa5 72%, rgba(15, 170, 165, 0) 100%);
}
.ov-icon {
  background: linear-gradient(135deg, #eaf2ff 0%, #e2f5f4 100%);
  box-shadow: inset 0 0 0 1px #d6e5f8;
}
.ov-view {
  border: 1px solid #d5e3f8;
  background: #f1f6fe;
  color: #246bee;
}
.ov-view:hover {
  border-color: #b4cdf4;
  background: #e3edfd;
}
.ov-view:hover .ov-view-arrow { transform: translateX(2px); }
`;

const NUM_FONT: CSSProperties = {
  fontFamily: 'Inter, "DIN Alternate", Bahnschrift, Roboto, "Helvetica Neue", Arial, sans-serif',
  fontWeight: 600,
  letterSpacing: "-0.01em",
};
const DEEP = "#112E50";
const TECH = "#246BEE";
const OCEAN = "#4096F3";
const TEAL = "#0FAAA5";
const EMPTY = "#A3B3C6";
const PLAN_FILL = "linear-gradient(90deg, #CADDF8 0%, #A9C9F5 100%)";
const ACTUAL_FILL = `linear-gradient(90deg, ${OCEAN} 0%, ${TECH} 100%)`;
const PLAN_COL = "linear-gradient(180deg, #C4D9F8 0%, #A9C9F5 100%)";
const ACTUAL_COL = `linear-gradient(180deg, ${OCEAN} 0%, ${TECH} 100%)`;

function metricText(m: Metric, compact: boolean) {
  if (m.value == null) return { text: "—", hint: m.status === "incomplete" ? "数据不完整" : "" };
  return {
    text: m.unit === "万元" ? fmtWan(m.value, compact) : m.unit === "个" ? fmt(m.value, 0) : fmt(m.value, 2),
    hint: "",
  };
}

/** 坐标轴上限：取 1、1.2、1.5、2 … 10 倍数中不小于最大值的一档 */
function niceMax(v: number) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const r = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x + 1e-9 >= r) ?? 10) * p;
}

function tick(v: number) {
  const r = Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100;
  return fmt(r, Number.isInteger(r) ? 0 : 2);
}

const wan = (v: number | null) => (v == null ? null : v / 1e4);

function Num({ value, unit, color, size }: { value: string; unit?: string; color: string; size: string }) {
  const empty = value === "—";
  return (
    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span
        className="num leading-none"
        style={{ ...NUM_FONT, ...(empty ? { fontWeight: 400 } : {}), fontSize: size, color: empty ? EMPTY : color }}
      >
        {value}
      </span>
      {unit && !empty ? (
        <span className="leading-none font-medium text-[#6B819A]" style={{ fontSize: "var(--ov-unit)" }}>
          {unit}
        </span>
      ) : null}
    </div>
  );
}

function Card({
  title,
  icon: Icon,
  when,
  href,
  rebuilt,
  testId,
  children,
}: {
  title: string;
  icon: LucideIcon;
  when?: string;
  href: string;
  rebuilt: boolean;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section
      className="ov-card relative flex h-full min-h-0 flex-col overflow-hidden rounded-[14px]"
      style={{ padding: "var(--ov-pad-y) var(--ov-pad-x)" }}
      data-testid={testId}
    >
      <span aria-hidden className="ov-card-accent pointer-events-none absolute inset-x-0 top-0 h-[3px]" />
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 leading-none font-semibold" style={{ fontSize: "var(--ov-title)", color: DEEP }}>
          <span
            className="ov-icon grid shrink-0 place-items-center rounded-[9px]"
            style={{ width: "var(--ov-icon)", height: "var(--ov-icon)", color: TECH }}
          >
            <Icon className="size-[58%]" strokeWidth={1.8} aria-hidden />
          </span>
          {title}
        </h2>
        <span className="flex items-center gap-3 whitespace-nowrap text-[#7D90A8]" style={{ fontSize: "var(--ov-meta)" }}>
          {when ? <span>{when}</span> : null}
          <NavLink
            href={href}
            rebuilt={rebuilt}
            className="ov-view inline-flex items-center gap-1 rounded-full px-3 leading-none font-medium transition-colors"
            style={{ height: "var(--ov-btn)" }}
          >
            查看
            <ArrowRight className="ov-view-arrow size-3.5 transition-transform" aria-hidden />
          </NavLink>
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col" style={{ marginTop: "var(--ov-body)" }}>
        {children}
      </div>
    </section>
  );
}

function HBar({ label, value, max, fill }: { label: string; value: number | null; max: number; fill: string }) {
  const w = value == null || max <= 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[#526B85]" style={{ fontSize: "var(--ov-label)" }}>
          {label}
        </span>
        <span
          className="num whitespace-nowrap"
          style={{ ...NUM_FONT, fontSize: "var(--ov-bar-label)", color: value == null ? EMPTY : DEEP }}
        >
          {value == null ? "—" : fmt(value, 2)}
        </span>
      </div>
      <div className="mt-2 overflow-hidden rounded-full bg-[#EEF3FA]" style={{ height: "var(--ov-bar)" }}>
        <div className="h-full rounded-full" style={{ width: `${w}%`, background: fill }} data-width={w.toFixed(2)} />
      </div>
    </div>
  );
}

function Axis({ max }: { max: number }) {
  const ticks = [0, max / 3, (2 * max) / 3, max];
  return (
    <div>
      <div className="relative h-px bg-[#DCE6F2]">
        {ticks.map((t) => (
          <span key={t} className="absolute top-0 h-1.5 w-px bg-[#C9D6E6]" style={{ left: `${(t / max) * 100}%` }} />
        ))}
      </div>
      <div className="relative mt-2 h-4">
        {ticks.map((t, i) => (
          <span
            key={t}
            className={`num absolute top-0 whitespace-nowrap text-[#8396AD] ${i === 0 ? "left-0" : i === ticks.length - 1 ? "right-0" : "-translate-x-1/2"}`}
            style={{
              fontSize: "var(--ov-tick)",
              ...(i === 0 || i === ticks.length - 1 ? {} : { left: `${(t / max) * 100}%` }),
            }}
          >
            {tick(t)}
          </span>
        ))}
      </div>
      <div className="mt-1 text-right text-[#8396AD]" style={{ fontSize: "var(--ov-tick)" }}>
        金额单位：万元
      </div>
    </div>
  );
}

const r2 = (v: number) => Math.round(v * 100) / 100;

function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const sweep = a1 - a0;
  if (sweep >= 2 * Math.PI - 1e-4) {
    const mid = a0 + Math.PI;
    return `${arcPath(cx, cy, r0, r1, a0, mid)} ${arcPath(cx, cy, r0, r1, mid, a0 + 2 * Math.PI - 1e-4)}`;
  }
  const large = sweep > Math.PI ? 1 : 0;
  const pt = (r: number, a: number) => [r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))];
  const [x0, y0] = pt(r1, a0);
  const [x1, y1] = pt(r1, a1);
  const [x2, y2] = pt(r0, a1);
  const [x3, y3] = pt(r0, a0);
  return `M ${x0} ${y0} A ${r1} ${r1} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`;
}

function Ring({ parts }: { parts: { key: string; balance: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + Math.max(p.balance, 0), 0);
  let a = -Math.PI / 2;
  const arcs = parts.map((p) => {
    const sweep = total > 0 ? (Math.max(p.balance, 0) / total) * Math.PI * 2 : 0;
    const arc = { ...p, a0: a, a1: a + sweep, sweep };
    a += sweep;
    return arc;
  });
  const split = arcs.filter((p) => p.sweep > 0.001).length > 1;
  return (
    <svg viewBox="0 0 120 120" className="block h-full w-full" aria-hidden>
      <circle cx="60" cy="60" r="43" fill="none" stroke="#EEF3FA" strokeWidth="20" />
      {arcs.map((p) =>
        p.sweep > 0.001 ? (
          <path
            key={p.key}
            d={arcPath(60, 60, 33, 53, p.a0, p.sweep >= 2 * Math.PI - 0.001 ? p.a0 + 2 * Math.PI : p.a1)}
            fill={p.color}
            stroke={split ? "#fff" : undefined}
            strokeWidth={split ? 1.2 : undefined}
            strokeLinejoin="round"
          />
        ) : null,
      )}
      <text x="60" y="57" textAnchor="middle" fill={DEEP} fontSize="10.5" fontWeight="600">
        账户余额
      </text>
      <text x="60" y="71" textAnchor="middle" fill="#6B819A" fontSize="10">
        分布
      </text>
    </svg>
  );
}

function VBars({ items, max }: { items: { label: string; value: number | null; fill: string }[]; max: number }) {
  return (
    <div className="flex h-full min-h-0 w-full gap-1.5">
      <div className="flex w-11 shrink-0 flex-col text-right">
        <div className="shrink-0" style={{ height: "var(--ov-head)" }} />
        <div className="relative min-h-0 flex-1">
          {[
            { value: max, top: "0%" },
            { value: max / 2, top: "50%" },
            { value: 0, top: "100%" },
          ].map((t) => (
            <span
              key={t.top}
              className="num absolute right-0 -translate-y-1/2 leading-none whitespace-nowrap text-[#94A6BB]"
              style={{ top: t.top, fontSize: "var(--ov-tick)" }}
            >
              {tick(t.value)}
            </span>
          ))}
        </div>
        <div className="shrink-0" style={{ height: "calc(var(--ov-cat) + 4px)" }} />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="shrink-0" style={{ height: "var(--ov-head)" }} />
        <div className="relative min-h-0 flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[#E6EDF6]" />
          <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[#E6EDF6]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[#D5E0EE]" />
          <div className="absolute inset-0 flex items-stretch justify-center gap-3">
            {items.map((it) => {
              const ratioV = it.value == null || max <= 0 ? 0 : Math.max(0, it.value / max);
              const h = Math.min(1, ratioV);
              return (
                <div key={it.label} className="relative h-full min-w-0 flex-1">
                  <div
                    className="absolute bottom-0 left-1/2 -translate-x-1/2"
                    style={{ width: "var(--ov-vbar)", height: `${h * 100}%`, minHeight: it.value === 0 ? 2 : undefined }}
                  >
                    <div
                      className="num absolute left-1/2 -translate-x-1/2 whitespace-nowrap"
                      style={{
                        ...NUM_FONT,
                        bottom: "calc(100% + 8px)",
                        fontSize: "var(--ov-bar-label)",
                        color: it.value == null ? EMPTY : "#33506F",
                        ...(it.value == null ? { fontWeight: 400 } : {}),
                      }}
                      data-bar-label={it.value == null ? "" : tick(it.value)}
                    >
                      {it.value == null ? "—" : tick(it.value)}
                    </div>
                    {it.value == null ? null : (
                      <div
                        className="h-full w-full rounded-t-[6px]"
                        style={{ background: it.fill }}
                        data-ratio={ratioV.toFixed(4)}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-1 flex shrink-0 justify-center gap-3" style={{ height: "var(--ov-cat)" }}>
          {items.map((it) => (
            <div
              key={it.label}
              className="flex min-w-0 flex-1 items-start justify-center pt-1 text-center leading-4 whitespace-nowrap text-[#526B85]"
              style={{ fontSize: "var(--ov-cat-font)" }}
            >
              {it.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <div className="leading-tight text-[#526B85]" style={{ fontSize: "var(--ov-label)" }}>
      {children}
    </div>
  );
}

function Meta({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="mt-1 text-[#8396AD]" style={{ fontSize: "var(--ov-meta)" }} data-testid={testId}>
      {children}
    </div>
  );
}

function Stat({ label, value, unit, testId }: { label: string; value: string; unit: string; testId: string }) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <Label>{label}</Label>
      <div className="mt-1.5">
        <Num value={value} unit={unit} color={DEEP} size="var(--ov-aux)" />
      </div>
    </div>
  );
}

function IntlBlock({
  label,
  rate,
  items,
  max,
  testId,
  empty,
}: {
  label: string;
  rate: number | null;
  items: { label: string; value: number | null; fill: string }[];
  max: number;
  testId: string;
  empty: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-col" data-testid={testId}>
      <div className="shrink-0">
        <Label>{label}</Label>
        <div className="mt-1.5">
          <Num value={rate == null ? "—" : fmt(rate, 2)} unit="%" color={TECH} size="var(--ov-rate)" />
        </div>
      </div>
      <div className="mt-1 flex min-h-0 flex-1">
        {empty ? (
          <div className="flex flex-1 items-center justify-center text-[#A3B3C6]" style={{ fontSize: "var(--ov-label)" }}>
            暂无数据
          </div>
        ) : (
          <VBars max={max} items={items} />
        )}
      </div>
    </div>
  );
}

export function OverviewPage() {
  const { scope } = useScope();
  const link = (p: string) => `${p}?${new URLSearchParams(scopeParams(scope)).toString()}`;

  /* 投资管理 */
  const ledger = investmentLedger(scope, "all");
  const comp = metricText(investmentMetric(ledger, "comp"), false);
  const count = metricText(investmentMetric(ledger, "count"), false);
  const guidance = investmentGuidance(ledger, scope.asOf);
  const compSum = investmentCompletion(ledger);
  const guideWan = wan(guidance);
  const compWan = comp.text === "—" ? null : wan(compSum);
  const invRate = compSum == null || guidance == null || guidance === 0 ? null : ratio(compSum, guidance);
  const invMax = niceMax(Math.max(guideWan ?? 0, compWan ?? 0));
  const invDate = investmentDataDate(scope.asOf);

  /* 资金管理 */
  const hq = isHeadquarters(scope.orgId);
  const bal = balanceSummary(scope);
  const balMissing = bal.missing || bal.empty || bal.balance == null;
  const dist = distribution(accountRows(scopeOrgIds(scope), scope.asOf), "institution");
  const parts = ["商业银行", "财务公司"].map((key) => {
    const b = dist.buckets.find((x) => x.key === key);
    return {
      key,
      balance: balMissing ? null : (b?.balance ?? 0),
      share: balMissing ? null : (b?.share ?? 0),
      color: key === "财务公司" ? TEAL : TECH,
    };
  });
  const rs = reportScope(scope);
  const profit: ReportMetric | null = rs ? reportMetric("totalProfit", rs) : null;
  const lev: ReportMetric | null = rs ? reportMetric("lev", rs) : null;
  const ocf = operatingCashFlow(scope);
  const conc = hq ? concentration(scope.asOf) : null;
  const cover = payableCoverage(scope.asOf);
  const due = cover.covered ? overdueSummary(overdueRows(scopeOrgIds(scope), scope.asOf), "all") : null;
  const dueText = cover.covered && due ? (due.missingFx > 0 ? "—" : fmtWan(toWan(due.total))) : "—";
  const wanText = (m: ReportMetric | null) => (m?.value == null ? "—" : fmtWan(m.value));
  const stats = {
    profit: <Stat key="profit" label="利润总额" value={wanText(profit)} unit="万元" testId="ov-fund-profit" />,
    lev: <Stat key="lev" label="资产负债率" value={lev?.value == null ? "—" : fmt(lev.value, 2)} unit="%" testId="ov-fund-lev" />,
    ocf: (
      <Stat
        key="ocf"
        label="经营活动现金流净额"
        value={ocf.value == null ? "—" : fmtWan(toWan(ocf.value))}
        unit="万元"
        testId="ov-fund-ocf"
      />
    ),
    conc: conc ? (
      <Stat key="conc" label="资金集中度" value={conc.rate == null ? "—" : fmt(conc.rate * 100, 2)} unit="%" testId="ov-fund-conc" />
    ) : null,
    due: <Stat key="due" label="逾期未付款" value={dueText} unit="万元" testId="ov-fund-due" />,
  };
  const statRows = hq
    ? [
        [stats.profit, stats.lev, stats.ocf],
        [stats.conc, stats.due],
      ]
    : [
        [stats.profit, stats.lev],
        [stats.ocf, stats.due],
      ];

  /* 国际化业务 */
  const revMonth = intlRevenueMonth(scope.asOf);
  const awardMonth = intlAwardMonth(scope.asOf);
  const orgs = intlOrgSet(scope.orgId, !scope.sub, new Set(scopeOrgIds(scope)));
  const rev = intlRevenue(orgs, revMonth ?? "0000-00");
  const award = intlAward(orgs, awardMonth ?? "0000-00");
  const revFig = intlFigure(rev, revMonth);
  const awardFig = intlFigure({ ...award, plan: award.target }, awardMonth);
  const revRate = revFig.rate;
  const awardRate = awardFig.rate;
  const revPlan = revFig.plan;
  const revActual = revFig.actual;
  const awardTarget = awardFig.plan;
  const awardActual = awardFig.actual;
  const intlMax = niceMax(Math.max(revPlan ?? 0, revActual ?? 0, awardTarget ?? 0, awardActual ?? 0));
  const revEnd = revMonth ? monthEnd(revMonth) : null;
  const awardEnd = awardMonth ? monthEnd(awardMonth) : null;
  const intlWhen =
    revEnd && awardEnd && revEnd === awardEnd
      ? `截至 ${revEnd}`
      : revEnd && awardEnd
        ? `收入截至 ${revEnd} · 承揽截至 ${awardEnd}`
        : revEnd
          ? `收入截至 ${revEnd}`
          : awardEnd
            ? `承揽截至 ${awardEnd}`
            : "未取得";

  /* 产权管理 */
  const mix = investorMix(scope.orgId, scope.asOf);

  return (
    <div
      className="ov-page grid h-full min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2 lg:grid-rows-2 min-[1800px]:gap-5"
      data-testid="overview-page"
    >
      <style>{OV_CSS}</style>

      <Card
        title="投资管理"
        icon={ChartColumnIncreasing}
        when={invDate ? `截至 ${invDate}` : "未取得完成投资"}
        href={link("/investment/")}
        rebuilt={false}
        testId="ov-invest"
      >
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] items-stretch">
          <div className="flex min-w-0 flex-col justify-evenly pr-5">
            <div data-testid="ov-inv-comp">
              <Label>本年累计完成投资</Label>
              <div className="mt-2">
                <Num value={comp.text} unit="万元" color={DEEP} size="var(--ov-hero)" />
              </div>
              {comp.hint ? <Meta>{comp.hint}</Meta> : null}
            </div>
            <div data-testid="ov-inv-count">
              <Label>年度计划项目数</Label>
              <div className="mt-2">
                <Num value={count.text} unit="个" color={DEEP} size="var(--ov-hero)" />
              </div>
              {count.hint ? <Meta>{count.hint}</Meta> : null}
            </div>
          </div>
          <div className="flex min-h-0 min-w-0 flex-col border-l border-[#E6EEF7] pl-5">
            <div data-testid="ov-inv-rate">
              <Label>年度计划执行率</Label>
              <div className="mt-2">
                <Num value={invRate == null ? "—" : fmt(invRate, 2)} unit="%" color={TECH} size="var(--ov-rate)" />
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: "var(--ov-bar-gap)", paddingTop: "var(--ov-bar-gap)" }}>
              {guideWan == null && compWan == null ? (
                <div className="flex flex-1 items-center justify-center text-[#A3B3C6]" style={{ fontSize: "var(--ov-label)" }} data-testid="ov-inv-empty">
                  暂无数据
                </div>
              ) : (
                <>
                  <HBar label="年度指导计划额" value={guideWan} max={invMax} fill={PLAN_FILL} />
                  <HBar label="本年累计完成投资" value={compWan} max={invMax} fill={ACTUAL_FILL} />
                  <Axis max={invMax} />
                </>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Card title="资金管理" icon={WalletCards} href={link("/funds/")} rebuilt testId="ov-funds">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="grid flex-[1.25] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-6 pb-3">
            <div className="min-w-0 shrink-0" data-testid="ov-fund-bal">
              <Label>资金余额</Label>
              <div className="mt-2">
                <Num value={bal.balance == null ? "—" : fmtWan(toWan(bal.balance))} unit="万元" color={DEEP} size="var(--ov-hero)" />
              </div>
            </div>
            <div className="grid w-fit grid-cols-[auto_auto_auto_auto] items-center gap-x-2.5 gap-y-2.5 justify-self-center" data-testid="ov-fund-legend">
              {parts.map((p) => (
                <div
                  key={p.key}
                  className="col-span-4 grid grid-cols-subgrid items-center"
                  style={{ fontSize: "var(--ov-label)" }}
                  data-testid={p.key === "商业银行" ? "ov-fund-bank" : "ov-fund-finance"}
                >
                  <span className="size-2.5 rounded-[3px]" style={{ background: p.color }} />
                  <span className="whitespace-nowrap text-[#526B85]">{p.key}</span>
                  <span className="num pl-1 text-right text-[#526B85]">{p.share == null ? "—" : `${fmt(p.share, 1)}%`}</span>
                  <span className="num text-right font-semibold whitespace-nowrap" style={{ color: DEEP }}>
                    {p.balance == null ? "—" : fmtWan(toWan(p.balance))}
                  </span>
                </div>
              ))}
            </div>
            <div className="shrink-0" style={{ width: "var(--ov-ring)", height: "var(--ov-ring)" }} data-testid="ov-fund-ring">
              {balMissing ? (
                <div className="flex h-full items-center justify-center text-[#A3B3C6]" style={{ fontSize: "var(--ov-meta)" }}>
                  未取得
                </div>
              ) : (
                <Ring
                  parts={parts
                    .filter((p) => p.balance != null)
                    .map((p) => ({ key: p.key, balance: p.balance ?? 0, color: p.color }))}
                />
              )}
            </div>
          </div>
          <div className="flex flex-[1.6] flex-col border-t border-[#E6EEF7] pt-1" data-testid="ov-fund-stats" data-layout={hq ? "hq" : "unit"}>
            {statRows.map((row, i) => (
              <div key={i} className={`grid flex-1 items-center gap-4 ${hq ? "grid-cols-3" : "grid-cols-2"}`}>
                {row}
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card title="国际化业务" icon={Globe} when={intlWhen} href={link("/international-business/")} rebuilt={false} testId="ov-intl">
        <div className="-mt-1 mb-1 flex items-center justify-end gap-4 text-[#7D90A8]" style={{ fontSize: "var(--ov-meta)" }}>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: PLAN_COL }} />
            计划 / 目标
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: ACTUAL_COL }} />
            实际
          </span>
          <span className="border-l border-[#DFEAF5] pl-4">单位：万元</span>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-6">
          <IntlBlock
            label="收入计划完成率"
            rate={revRate}
            max={intlMax}
            testId="ov-intl-rev"
            empty={revFig.empty}
            items={[
              { label: "同期累计收入计划", value: revPlan, fill: PLAN_COL },
              { label: "累计收入", value: revActual, fill: ACTUAL_COL },
            ]}
          />
          <IntlBlock
            label="承揽额计划完成率"
            rate={awardRate}
            max={intlMax}
            testId="ov-intl-award"
            empty={awardFig.empty}
            items={[
              { label: "年度承揽目标", value: awardTarget, fill: PLAN_COL },
              { label: "累计承揽额", value: awardActual, fill: ACTUAL_COL },
            ]}
          />
        </div>
      </Card>

      <Card title="产权管理" icon={Network} href={link("/property-rights/")} rebuilt testId="ov-prop">
        <div className="flex min-h-0 flex-1 flex-col" data-testid="ov-prop-investors">
          <div className="shrink-0 font-medium text-[#34506E]" style={{ fontSize: "var(--ov-label)" }}>
            出资人构成
          </div>
          <div className="flex min-h-0 flex-1 py-2">
            <InvestorDonut mix={mix} variant="overview" testId="ov-prop-investor" />
          </div>
        </div>
      </Card>
    </div>
  );
}
