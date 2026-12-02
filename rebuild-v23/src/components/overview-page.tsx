"use client";

import { ArrowRight, LayoutGrid } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { fmt, fmtWan, toWan } from "@/lib/format";
import {
  balanceSummary,
  OCF_BASIS,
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
import {
  intlAward,
  intlAwardMonth,
  intlOrgSet,
  intlRevenue,
  intlRevenueMonth,
  pmContractDataDate,
  pmContracts,
  pmInvoiceDataDate,
  pmInvoiceProgress,
  pmProjectsOf,
  pmStatusDate,
  pmStatusKnown,
} from "@/lib/intl-eng";
import {
  investmentCompletion,
  investmentDataDate,
  investmentGuidance,
  investmentLedger,
  investmentMetric,
  ratio,
} from "@/lib/investment";
import type { Metric } from "@/lib/metric";
import { monthEnd, reportScope, reportWindow, scopeOrgIds, scopeParams, windowComplete, windowLabel } from "@/lib/org";
import { useScope } from "@/lib/scope";
import { NavLink } from "./app-shell";

const OV_CSS = `
.ov-page {
  --ov-title: 16px; --ov-hero: 34px; --ov-rate: 28px; --ov-aux: 18px; --ov-foot: 16px;
  --ov-label: 13px; --ov-meta: 12px; --ov-unit: 13px; --ov-tick: 11px; --ov-bar-label: 12px;
  --ov-ring: 112px; --ov-bar: 14px; --ov-vbar: 40px; --ov-strip: 64px; --ov-icon: 36px;
  --ov-prog: 16px; --ov-eng-num: 32px; --ov-eng-pct: 30px; --ov-pad-x: 16px; --ov-pad-y: 10px;
  --ov-body: 10px; --ov-eng-top: 24px; --ov-eng-gap: 24px; --ov-metric-gap: 18px;
  --ov-rate-gap: 18px; --ov-bar-gap: 14px; --ov-fund-gap: 8px; --ov-cat: 36px; --ov-head: 28px;
}
@media (min-width: 1440px) {
  .ov-page {
    --ov-title: 17px; --ov-hero: 42px; --ov-rate: 34px; --ov-aux: 24px; --ov-foot: 18px;
    --ov-label: 14px; --ov-meta: 13px; --ov-unit: 14px; --ov-tick: 12px; --ov-bar-label: 13px;
    --ov-ring: 148px; --ov-bar: 18px; --ov-vbar: 52px; --ov-strip: 76px; --ov-icon: 40px;
    --ov-prog: 18px; --ov-eng-num: 40px; --ov-eng-pct: 36px; --ov-pad-x: 18px; --ov-pad-y: 14px;
    --ov-body: 16px; --ov-eng-top: 28px; --ov-eng-gap: 28px; --ov-metric-gap: 22px;
    --ov-rate-gap: 22px; --ov-bar-gap: 16px; --ov-fund-gap: 10px;
  }
}
@media (min-width: 1800px) {
  .ov-page {
    --ov-title: 19px; --ov-hero: 52px; --ov-rate: 40px; --ov-aux: 28px; --ov-foot: 20px;
    --ov-label: 15px; --ov-meta: 14px; --ov-unit: 15px; --ov-tick: 13px; --ov-bar-label: 14px;
    --ov-ring: 180px; --ov-bar: 22px; --ov-vbar: 64px; --ov-strip: 84px; --ov-icon: 44px;
    --ov-prog: 20px; --ov-eng-num: 48px; --ov-eng-pct: 40px; --ov-pad-x: 24px; --ov-pad-y: 16px;
    --ov-body: 20px; --ov-eng-top: 32px; --ov-eng-gap: 32px; --ov-metric-gap: 28px;
    --ov-rate-gap: 28px; --ov-bar-gap: 18px; --ov-fund-gap: 16px; --ov-cat: 40px;
  }
}
`;

const NUM_FONT: CSSProperties = { fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", fontWeight: 500 };
const MUTED = "#c5d4e8";
const BLUE = "#2F6FE4";

function metricText(m: Metric, compact: boolean) {
  if (m.value == null) return { text: "—", hint: m.statusText || "未取得" };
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
  return (
    <div className="flex items-baseline gap-1 whitespace-nowrap">
      <span className="num leading-none tracking-tight" style={{ ...NUM_FONT, fontSize: size, color }}>
        {value}
      </span>
      {unit && value !== "—" ? (
        <span className="leading-none font-medium text-[#5c6f88]" style={{ fontSize: "var(--ov-unit)" }}>
          {unit}
        </span>
      ) : null}
    </div>
  );
}

function Card({
  title,
  when,
  href,
  rebuilt,
  testId,
  bodyGap,
  children,
}: {
  title: string;
  when: string;
  href: string;
  rebuilt: boolean;
  testId: string;
  bodyGap?: string;
  children: ReactNode;
}) {
  return (
    <section
      className="flex h-full min-h-0 flex-col rounded-2xl border border-[#e3eef8] bg-white shadow-[0_8px_24px_rgba(31,78,140,0.05)]"
      style={{ padding: "var(--ov-pad-y) var(--ov-pad-x)" }}
      data-testid={testId}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          className="flex items-center gap-2 leading-none font-semibold text-[#17325c]"
          style={{ fontSize: "var(--ov-title)" }}
        >
          <span className="h-4 w-1 rounded-full bg-[#2F6FE4]" />
          {title}
        </h2>
        <span
          className="flex items-center gap-3 whitespace-nowrap text-[#8aa0b8]"
          style={{ fontSize: "var(--ov-meta)" }}
        >
          <span>{when}</span>
          <NavLink
            href={href}
            rebuilt={rebuilt}
            className="inline-flex items-center gap-0.5 text-[#5c6f88] hover:text-[#2F6FE4]"
          >
            查看
            <ArrowRight className="size-3.5" aria-hidden />
          </NavLink>
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col" style={{ marginTop: bodyGap ?? "var(--ov-body)" }}>
        {children}
      </div>
    </section>
  );
}

function HBar({ label, value, max, color }: { label: string; value: number | null; max: number; color: string }) {
  const w = value == null || max <= 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[#5c6f88]" style={{ fontSize: "var(--ov-label)" }}>
          {label}
        </span>
        <span className="num font-medium whitespace-nowrap text-[#17325c]" style={{ fontSize: "var(--ov-label)" }}>
          {value == null ? "—" : tick(value)}
        </span>
      </div>
      <div className="mt-1.5 rounded-sm bg-[#eef3f8]" style={{ height: "var(--ov-bar)" }}>
        <div className="h-full rounded-sm" style={{ width: `${w}%`, background: color }} data-width={w.toFixed(2)} />
      </div>
    </div>
  );
}

function Axis({ max }: { max: number }) {
  const ticks = [0, max / 3, (2 * max) / 3, max];
  return (
    <div className="mt-1">
      <div className="relative h-4">
        {ticks.map((t, i) => (
          <span
            key={t}
            className={`num absolute top-0 whitespace-nowrap text-[#8aa0b8] ${i === 0 ? "left-0" : i === ticks.length - 1 ? "right-0" : "-translate-x-1/2"}`}
            style={{
              fontSize: "var(--ov-tick)",
              ...(i === 0 || i === ticks.length - 1 ? {} : { left: `${(t / max) * 100}%` }),
            }}
          >
            {tick(t)}
          </span>
        ))}
      </div>
      <div className="text-right text-[#8aa0b8]" style={{ fontSize: "var(--ov-tick)" }}>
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
  return (
    <svg viewBox="0 0 120 120" className="block h-full w-full" aria-hidden>
      <circle cx="60" cy="60" r="46" fill="none" stroke="#e7eef6" strokeWidth="14" />
      {arcs.map((p) =>
        p.sweep > 0.001 ? (
          <path
            key={p.key}
            d={arcPath(60, 60, 32, 52, p.a0, p.sweep >= 2 * Math.PI - 0.001 ? p.a0 + 2 * Math.PI : p.a1)}
            fill={p.color}
          />
        ) : null,
      )}
      <text x="60" y="56" textAnchor="middle" fill="#17325c" fontSize="11" fontWeight="600">
        账户余额
      </text>
      <text x="60" y="72" textAnchor="middle" fill="#6a7891" fontSize="11">
        分布
      </text>
    </svg>
  );
}

function VBars({ items, max }: { items: { label: string; value: number | null; color: string }[]; max: number }) {
  return (
    <div className="flex h-full min-h-0 w-full gap-1.5">
      <div className="flex w-12 shrink-0 flex-col text-right">
        <div className="shrink-0" style={{ height: "var(--ov-head)" }} />
        <div className="relative min-h-0 flex-1">
          {[
            { value: max, top: "0%" },
            { value: max / 2, top: "50%" },
            { value: 0, top: "100%" },
          ].map((t) => (
            <span
              key={t.top}
              className="num absolute right-0 -translate-y-1/2 leading-none whitespace-nowrap text-[#8aa0b8]"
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
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[#e7eef6]" />
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#e7eef6]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[#e7eef6]" />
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
                      className="num absolute left-1/2 -translate-x-1/2 font-medium whitespace-nowrap text-[#17325c]"
                      style={{ bottom: "calc(100% + 10px)", fontSize: "var(--ov-bar-label)" }}
                      data-bar-label={it.value == null ? "" : tick(it.value)}
                    >
                      {it.value == null ? "—" : tick(it.value)}
                    </div>
                    {it.value == null ? null : (
                      <div
                        className="h-full w-full rounded-t-sm"
                        style={{ background: it.color }}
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
              className="flex min-w-0 flex-1 items-start justify-center text-center leading-4 text-[#5c6f88]"
              style={{ fontSize: "var(--ov-label)" }}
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
    <div className="text-[#5c6f88]" style={{ fontSize: "var(--ov-label)" }}>
      {children}
    </div>
  );
}

function Meta({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="mt-1 text-[#8aa0b8]" style={{ fontSize: "var(--ov-meta)" }} data-testid={testId}>
      {children}
    </div>
  );
}

export function OverviewPage() {
  const { scope } = useScope();
  const link = (p: string) => `${p}?${new URLSearchParams(scopeParams(scope)).toString()}`;

  /* 投资管理 */
  const ledger = investmentLedger(scope, "all");
  const comp = metricText(investmentMetric(ledger, "comp"), true);
  const count = metricText(investmentMetric(ledger, "count"), false);
  const guidance = investmentGuidance(ledger, scope.asOf);
  const compSum = investmentCompletion(ledger);
  const guideWan = wan(guidance);
  const compWan = comp.text === "—" ? null : wan(compSum);
  const invRate = compSum == null || guidance == null || guidance === 0 ? null : ratio(compSum, guidance);
  const invMax = niceMax(Math.max(guideWan ?? 0, compWan ?? 0));
  const invDate = investmentDataDate(scope.asOf);

  /* 资金管理 */
  const bal = balanceSummary(scope);
  const balMissing = bal.missing || bal.empty || bal.balance == null;
  const dist = distribution(accountRows(scopeOrgIds(scope), scope.asOf), "institution");
  const parts = ["商业银行", "财务公司"].map((key) => {
    const b = dist.buckets.find((x) => x.key === key);
    return {
      key,
      balance: balMissing ? null : (b?.balance ?? 0),
      share: balMissing ? null : (b?.share ?? 0),
      color: key === "财务公司" ? "#3DDBD0" : BLUE,
    };
  });
  const w = reportWindow(scope.asOf);
  const rs = reportScope(scope);
  const profit: ReportMetric | null = rs ? reportMetric("totalProfit", rs) : null;
  const lev: ReportMetric | null = rs ? reportMetric("lev", rs) : null;
  const ocf = operatingCashFlow(scope);
  const period = w && windowComplete(w) ? windowLabel(w).replace(/累计$/, "") : w ? "未取得完整累计月份" : "未取得";
  const conc = concentration(scope.asOf);
  const cover = payableCoverage(scope.asOf);
  const due = cover.covered ? overdueSummary(overdueRows(scopeOrgIds(scope), scope.asOf), "all") : null;
  const dueText = cover.covered && due ? (due.missingFx > 0 ? "—" : fmtWan(toWan(due.total))) : "—";
  const dueHint = cover.covered
    ? due && due.missingDue > 0
      ? `${due.missingDue} 笔缺少到期日，未计入逾期`
      : ""
    : "逾期未付款未取得所选日台账";
  const wanText = (m: ReportMetric | null) => (m?.value == null ? "—" : fmtWan(m.value));

  /* 国际化业务 */
  const revMonth = intlRevenueMonth(scope.asOf);
  const awardMonth = intlAwardMonth(scope.asOf);
  const orgs = intlOrgSet(scope.orgId, !scope.sub, new Set(scopeOrgIds(scope)));
  const rev = intlRevenue(orgs, revMonth ?? "0000-00");
  const award = intlAward(orgs, awardMonth ?? "0000-00");
  const revRate = revMonth && rev.rate != null ? rev.rate : null;
  const awardRate = awardMonth && award.rate != null ? award.rate : null;
  const revPlan = revMonth ? wan(rev.plan) : null;
  const revActual = revMonth ? wan(rev.actual) : null;
  const awardTarget = awardMonth ? wan(award.target) : null;
  const awardActual = awardMonth ? wan(award.actual) : null;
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

  /* 工程项目管理 */
  const pm = pmProjectsOf(orgs);
  const statusDate = pmStatusDate(pm);
  const statusKnown = pmStatusKnown(pm, scope.asOf);
  const building = pm.filter((p) => p.status === "在建").length;
  const prog = pmInvoiceProgress(pmContracts(orgs, scope.asOf));
  const progPct = prog.progress == null ? null : Math.round(prog.progress * 1e4) / 100;
  const dataDates = [pmInvoiceDataDate(), pmContractDataDate()].filter((d): d is string => !!d);
  const invoiceDate = dataDates.length ? dataDates.sort()[0] : null;
  const engWhen =
    statusKnown && statusDate
      ? invoiceDate && invoiceDate !== statusDate && progPct != null
        ? `状态截至 ${statusDate} · 开票截至 ${invoiceDate}`
        : `截至 ${statusDate}`
      : "未取得该日项目状态";
  const progFill = progPct == null ? 0 : Math.max(0, Math.min(100, progPct));

  return (
    <div
      className="ov-page grid h-full min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2 lg:grid-rows-2"
      data-testid="overview-page"
    >
      <style>{OV_CSS}</style>

      <Card
        title="投资管理"
        when={invDate ? `截至 ${invDate}` : "未取得完成投资"}
        href={link("/investment/")}
        rebuilt={false}
        testId="ov-invest"
      >
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(140px,0.72fr)_minmax(0,1.28fr)] items-stretch">
          <div className="flex flex-col pr-4" style={{ gap: "var(--ov-metric-gap)" }}>
            <div data-testid="ov-inv-comp">
              <Label>本年累计完成投资</Label>
              <div className="mt-1">
                <Num value={comp.text} unit="万元" color="#17325c" size="var(--ov-hero)" />
              </div>
              {comp.hint ? <Meta>{comp.hint}</Meta> : null}
            </div>
            <div data-testid="ov-inv-count">
              <Label>年度计划项目数</Label>
              <div className="mt-1">
                <Num value={count.text} unit="个" color="#17325c" size="var(--ov-hero)" />
              </div>
              {count.hint ? <Meta>{count.hint}</Meta> : null}
            </div>
          </div>
          <div className="flex min-h-0 flex-col border-l border-[#e7eef6] pl-4">
            <div className="flex items-baseline justify-between gap-2" data-testid="ov-inv-rate">
              <span className="text-[#5c6f88]" style={{ fontSize: "var(--ov-label)" }}>
                年度计划执行率
              </span>
              <Num value={invRate == null ? "—" : fmt(invRate, 2)} unit="%" color={BLUE} size="var(--ov-rate)" />
            </div>
            <div className="flex flex-col" style={{ marginTop: "var(--ov-rate-gap)", gap: "var(--ov-bar-gap)" }}>
              <HBar label="年度指导计划额" value={guideWan} max={invMax} color={MUTED} />
              <HBar label="本年累计完成投资" value={compWan} max={invMax} color={BLUE} />
              <Axis max={invMax} />
            </div>
          </div>
        </div>
      </Card>

      <Card
        title="资金管理"
        when={balMissing ? "未取得所选日余额" : `余额日期 ${scope.asOf}`}
        href={link("/funds/")}
        rebuilt
        testId="ov-funds"
      >
        <div className="flex min-h-0 flex-1 flex-col" style={{ gap: "var(--ov-fund-gap)" }}>
          <div className="flex items-center gap-4">
            <div className="min-w-0 shrink-0" data-testid="ov-fund-bal">
              <Label>资金余额</Label>
              <div className="mt-1">
                <Num
                  value={bal.balance == null ? "—" : fmtWan(toWan(bal.balance))}
                  unit="万元"
                  color="#17325c"
                  size="var(--ov-hero)"
                />
              </div>
              <Meta>折人民币</Meta>
            </div>
            <div className="ml-auto flex items-center gap-4">
              <div className="w-fit space-y-1">
                {parts.map((p) => (
                  <div
                    key={p.key}
                    className="grid grid-cols-[auto_4.75rem_3.4rem_auto] items-center gap-x-2.5"
                    style={{ fontSize: "var(--ov-label)" }}
                    data-testid={p.key === "商业银行" ? "ov-fund-bank" : "ov-fund-finance"}
                  >
                    <span className="size-2 rounded-full" style={{ background: p.color }} />
                    <span className="text-[#5c6f88]">{p.key}</span>
                    <span className="num text-[#5c6f88]">{p.share == null ? "—" : `${fmt(p.share, 1)}%`}</span>
                    <span className="num font-medium whitespace-nowrap text-[#17325c]">
                      {p.balance == null ? "—" : fmtWan(toWan(p.balance))}
                    </span>
                  </div>
                ))}
              </div>
              <div className="shrink-0" style={{ width: "var(--ov-ring)", height: "var(--ov-ring)" }} data-testid="ov-fund-ring">
                {balMissing ? (
                  <div className="flex h-full items-center justify-center text-[#8aa0b8]" style={{ fontSize: "var(--ov-meta)" }}>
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
          </div>
          <div className="border-t border-[#e7eef6] pt-1.5">
            <div className="text-[#8aa0b8]" style={{ fontSize: "var(--ov-meta)" }}>
              财务报表期 {period}
              <span data-testid="ov-fund-ocf-basis"> · 经营现金流为{OCF_BASIS}</span>
            </div>
            <div className="mt-1 grid grid-cols-3 gap-3">
              <div data-testid="ov-fund-profit">
                <Label>利润总额 · 累计</Label>
                <div className="mt-1">
                  <Num value={wanText(profit)} unit="万元" color="#17325c" size="var(--ov-aux)" />
                </div>
              </div>
              <div data-testid="ov-fund-lev">
                <Label>资产负债率 · 期末</Label>
                <div className="mt-1">
                  <Num
                    value={lev?.value == null ? "—" : fmt(lev.value, 2)}
                    unit="%"
                    color="#17325c"
                    size="var(--ov-aux)"
                  />
                </div>
              </div>
              <div data-testid="ov-fund-ocf">
                <Label>经营活动现金流净额 · 累计</Label>
                <div className="mt-1">
                  <Num value={ocf.value == null ? "—" : fmtWan(toWan(ocf.value))} unit="万元" color="#17325c" size="var(--ov-aux)" />
                </div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-[#e7eef6] pt-1.5">
            <div data-testid="ov-fund-conc">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[#5c6f88]" style={{ fontSize: "var(--ov-label)" }}>
                  资金集中度 · 海工整体
                </span>
                <Num value={conc.rate == null ? "—" : fmt(conc.rate * 100, 2)} unit="%" color="#17325c" size="var(--ov-foot)" />
              </div>
              <Meta testId="ov-fund-conc-parts">
                存款 {conc.balance == null ? "—" : fmtWan(toWan(conc.balance))} · 限额{" "}
                {conc.quota ? fmtWan(toWan(conc.quota.amount)) : "—"} 万元
              </Meta>
            </div>
            <div data-testid="ov-fund-due">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[#5c6f88]" style={{ fontSize: "var(--ov-label)" }}>
                  逾期未付款 · 全部企业
                </span>
                <Num value={dueText} unit="万元" color="#17325c" size="var(--ov-foot)" />
              </div>
              {dueHint ? <Meta testId="ov-fund-due-hint">{dueHint}</Meta> : null}
            </div>
          </div>
        </div>
      </Card>

      <Card title="国际化业务" when={intlWhen} href={link("/international-business/")} rebuilt={false} testId="ov-intl">
        <div className="mb-1 flex items-center justify-end gap-3 text-[#8aa0b8]" style={{ fontSize: "var(--ov-meta)" }}>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-sm" style={{ background: MUTED }} />
            计划 / 目标
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-sm" style={{ background: BLUE }} />
            实际
          </span>
          <span>单位：万元</span>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-5">
          <div className="flex min-h-0 flex-col" data-testid="ov-intl-rev">
            <div className="shrink-0">
              <Label>收入计划完成率</Label>
              <div className="mt-0.5">
                <Num value={revRate == null ? "—" : fmt(revRate, 2)} unit="%" color={BLUE} size="var(--ov-rate)" />
              </div>
            </div>
            <div className="mt-1 flex min-h-0 flex-1">
              <VBars
                max={intlMax}
                items={[
                  { label: "同期累计收入计划", value: revPlan, color: MUTED },
                  { label: "累计收入", value: revActual, color: BLUE },
                ]}
              />
            </div>
          </div>
          <div className="flex min-h-0 flex-col" data-testid="ov-intl-award">
            <div className="shrink-0">
              <Label>承揽计划完成率</Label>
              <div className="mt-0.5">
                <Num value={awardRate == null ? "—" : fmt(awardRate, 2)} unit="%" color={BLUE} size="var(--ov-rate)" />
              </div>
            </div>
            <div className="mt-1 flex min-h-0 flex-1">
              <VBars
                max={intlMax}
                items={[
                  { label: "年度承揽目标", value: awardTarget, color: MUTED },
                  { label: "累计承揽额", value: awardActual, color: BLUE },
                ]}
              />
            </div>
          </div>
        </div>
      </Card>

      <Card
        title="工程项目管理"
        when={engWhen}
        href={link("/engineering-projects/")}
        rebuilt={false}
        testId="ov-eng"
        bodyGap="var(--ov-eng-top)"
      >
        <div className="flex min-h-0 flex-col">
          <div
            className="flex items-center gap-3 rounded-xl bg-[#f3f7fb] px-4"
            style={{ height: "var(--ov-strip)" }}
            data-testid="ov-eng-n"
            data-known={statusKnown ? "1" : "0"}
            data-count={statusKnown ? String(building) : ""}
          >
            <span
              className="flex items-center justify-center rounded-lg bg-white text-[#2F6FE4]"
              style={{ width: "var(--ov-icon)", height: "var(--ov-icon)" }}
            >
              <LayoutGrid className="size-5" aria-hidden />
            </span>
            <span className="text-[#17325c]" style={{ fontSize: "var(--ov-label)" }}>
              在建项目数
            </span>
            <span className="ml-auto flex items-baseline gap-1 whitespace-nowrap">
              <span className="num leading-none text-[#17325c]" style={{ ...NUM_FONT, fontSize: "var(--ov-eng-num)" }}>
                {statusKnown ? String(building) : "—"}
              </span>
              {statusKnown ? (
                <span className="text-[#5c6f88]" style={{ fontSize: "var(--ov-unit)" }}>
                  个
                </span>
              ) : null}
            </span>
          </div>
          {statusKnown ? null : <Meta>未取得该日项目状态</Meta>}
          <div style={{ marginTop: "var(--ov-eng-gap)" }} data-testid="ov-eng-prog">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[#17325c]" style={{ fontSize: "var(--ov-label)" }}>
                收入合同累计开具进度
              </span>
              <Num value={progPct == null ? "—" : fmt(progPct, 2)} unit="%" color={BLUE} size="var(--ov-eng-pct)" />
            </div>
            <div className="mt-3 overflow-hidden rounded-full bg-[#d9e4f0]" style={{ height: "var(--ov-prog)" }}>
              <div className="h-full rounded-full bg-[#2F6FE4]" style={{ width: `${progFill}%` }} data-fill={progFill.toFixed(2)} />
            </div>
            <div className="relative mt-1.5 h-4 text-[#8aa0b8]" style={{ fontSize: "var(--ov-tick)" }}>
              {[0, 25, 50, 75, 100].map((p) => (
                <span
                  key={p}
                  className={`absolute top-0 ${p === 0 ? "left-0" : p === 100 ? "right-0" : "-translate-x-1/2"}`}
                  style={p === 0 || p === 100 ? undefined : { left: `${p}%` }}
                >
                  {p}%
                </span>
              ))}
            </div>
            <div className="mt-1.5 flex gap-4 text-[#5c6f88]" style={{ fontSize: "var(--ov-meta)" }}>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[#2F6FE4]" />
                已开具
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[#d9e4f0]" />
                未开具
              </span>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
