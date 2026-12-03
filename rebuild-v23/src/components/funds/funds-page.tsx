"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { db } from "@/data";
import { fmt } from "@/lib/format";
import {
  DIMENSIONS,
  accountCount,
  accountRows,
  balanceSummary,
  bucketKey,
  cashElimination,
  CCY_NAME,
  NATURES,
  accountUsage,
  ccyLabel,
  concentration,
  focusParent,
  missingDueText,
  operatingCashFlow,
  distribution,
  flowAccounts,
  flowCoverage,
  flowSpan,
  flowUnits,
  overdueRows,
  overdueSummary,
  payableCoverage,
  reportMetric,
  reportMetricRows,
  txCny,
  type Dim,
  type ReportMetric,
  type ReportMetricKey,
} from "@/lib/funds";
import { monthEndLabel, monthLabel, orgDisplayName, reportScope, reportWindow, scopeOrgIds, subtree, windowComplete, windowLabel } from "@/lib/org";
import { usePatchParams, useParam, useScope } from "@/lib/scope";
import { Sheet } from "../overlays";
import { Chip, Empty, Segmented } from "../ui";

import { BarDist, RingDist } from "./charts";
import {
  BalanceUnits,
  ElimTable,
  FlowAccounts,
  FlowUnits,
  MetricRows,
  Pager,
  TxTable,
  metricText,
  wanText,
} from "./tables";

const NUM: CSSProperties = {
  fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
  fontWeight: 500,
  fontVariantNumeric: "tabular-nums",
  fontFeatureSettings: '"tnum" 1',
};
const CARD = "rounded-xl border border-[#e3eef8] bg-white px-3 py-2 shadow-[0_8px_28px_rgba(31,78,140,0.05)]";
const FOCUS = "focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none";

const METRIC_KEYS: ReportMetricKey[] = [
  "totalProfit",
  "roe",
  "lev",
  "rd",
  "labor",
  "cashRate",
  "revenue",
  "opProfit",
  "assets",
  "liab",
  "opCash",
];
const METRIC_TITLE: Record<string, string> = {
  totalProfit: "利润总额",
  roe: "净资产收益率",
  lev: "资产负债率",
  rd: "研发经费投入强度",
  labor: "全员劳动生产率",
  cashRate: "营业收现率",
  revenue: "营业收入",
  opProfit: "营业利润",
  assets: "资产总额",
  liab: "负债总额",
  balance: "资金余额",
};

const noReport = (unit: string): ReportMetric => ({
  value: null,
  unit,
  note: "未取得截至该日已结束的报表",
  period: "—",
  basis: "",
  dataDate: null,
});

function outerHeight(el: Element | null) {
  if (!el) return 0;
  const cs = getComputedStyle(el);
  return el.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
}

/** 表格行数按视口剩余高度自适应，放得下全部行时不分页。 */
function useFitRows(ref: RefObject<HTMLDivElement | null>, total: number, key: string) {
  const [rows, setRows] = useState(4);
  useEffect(() => {
    const fit = () => {
      const box = ref.current;
      const table = box?.querySelector("table");
      if (!box || !table || document.body.hasAttribute("data-scroll-locked")) return;
      const top = (table.querySelector("thead") ?? table).getBoundingClientRect().bottom;
      const tr = table.querySelector("tbody tr");
      const rowH = Math.max(40, tr?.getBoundingClientRect().height ?? 40);
      const footer = outerHeight(document.querySelector("footer"));
      const main = document.querySelector("main");
      const mainPad = (main && parseFloat(getComputedStyle(main).paddingBottom)) || 0;
      const boxPad = parseFloat(getComputedStyle(box).paddingBottom) || 0;
      const pager = box.querySelector("[data-fit-pager]");
      const pagerH = pager ? outerHeight(pager) : 32;
      const avail = window.innerHeight - top - footer - mainPad - boxPad;
      const all = Math.max(1, Math.floor(avail / rowH));
      const paged = Math.max(1, Math.floor((avail - pagerH) / rowH));
      const n = total <= all ? Math.max(total, 1) : paged;
      setRows((cur) => (cur === n ? cur : n));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [ref, total, key]);
  return rows;
}

function MetricTile({
  testId,
  label,
  tag,
  value,
  unit,
  tone,
  onClick,
}: {
  testId: string;
  label: string;
  tag: string;
  value: string;
  unit?: string;
  tone: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={`min-w-0 rounded-xl border border-[#e3eef8] bg-[#f7fbfe] px-2 py-2 text-left shadow-[0_1px_2px_rgba(31,78,140,0.04)] ${FOCUS}`}
      style={{ borderTop: `2px solid ${tone}` }}
    >
      <span className="flex items-baseline gap-1 text-[13px] leading-4 text-[#5c6f88]">
        <span>{label}</span>
        <span className="text-[12px] leading-4 text-[#7d8da3]">{tag}</span>
      </span>
      <span className="mt-1 flex items-baseline gap-1 whitespace-nowrap">
        <span style={{ ...NUM, color: tone }} className="text-[30px] leading-none">
          {value}
        </span>
        {unit && value !== "—" ? (
          <span data-unit={unit} className="shrink-0 text-[12px] leading-none font-medium whitespace-nowrap text-[#5c6f88]">
            {unit}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function SmallMetric({
  testId,
  label,
  value,
  unit,
  onClick,
}: {
  testId: string;
  label: string;
  value: string;
  unit?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" data-testid={testId} onClick={onClick} className={`min-w-0 text-left ${FOCUS}`}>
      <span className="block text-[13px] leading-4 font-normal text-[#5c6f88]">{label}</span>
      <span className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
        <span style={NUM} className="text-[23px] leading-none text-[#17325c]">
          {value}
        </span>
        {unit && value !== "—" ? (
          <span data-unit={unit} className="shrink-0 text-[12px] leading-none font-medium whitespace-nowrap text-[#5c6f88]">
            {unit}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function CardHead({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-1 flex items-baseline justify-between gap-2">
      <h2 className="text-[14px] font-medium text-[#17325c]">{title}</h2>
      {note ? <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">{note}</span> : null}
    </div>
  );
}

function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div role="tablist" className="flex gap-6">
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(it.value)}
            className={`relative py-2.5 text-[15px] ${FOCUS} ${on ? "font-semibold text-[#2F6FE4] after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-[#2F6FE4]" : "text-[#667892] hover:text-[#17325c]"}`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

export function FundsPage() {
  const { scope } = useScope();
  const patch = usePatchParams();
  const [ftab] = useParam("ftab");
  const [fdim] = useParam("fdim");
  const [fkey] = useParam("fkey");
  const [fspan] = useParam("fspan");
  const [fflow] = useParam("fflow");
  const [ftx] = useParam("ftx");
  const [fdetail] = useParam("fdetail");
  const [fpay] = useParam("fpay");
  const [fduehist] = useParam("fduehist");
  const [fmetric] = useParam("fmetric");
  const [felim] = useParam("felim");
  const [ffocus] = useParam("ffocus");
  const [fadj] = useParam("fadj");
  const [fbankorg] = useParam("fbankorg");
  const [fbankself] = useParam("fbankself");

  const tab = ftab === "flow" || ftab === "day" ? "flow" : ftab === "due" || ftab === "sme" ? "due" : "bank";
  const dim: Dim = DIMENSIONS.some((d) => d.value === fdim) ? (fdim as Dim) : "institution";
  const span = fspan === "month" ? "month" : "day";
  const inScope = useMemo(() => new Set(scopeOrgIds(scope)), [scope]);
  const scopeKey = `${scope.orgId}|${scope.sub}|${scope.asOf}`;
  const lastScope = useRef(scopeKey);

  useEffect(() => {
    if (fdetail) patch({ fdetail: null });
  }, [fdetail, patch]);

  const bankOrgs = useMemo(
    () =>
      fbankorg && inScope.has(fbankorg)
        ? fbankself === "1"
          ? [fbankorg]
          : subtree(fbankorg).filter((id) => inScope.has(id))
        : [...inScope],
    [inScope, fbankorg, fbankself],
  );
  const acctRows = useMemo(() => accountRows(bankOrgs, scope.asOf), [bankOrgs, scope.asOf]);
  const dist = useMemo(() => distribution(acctRows, dim), [acctRows, dim]);
  const pick = fkey && dist.buckets.some((b) => b.key === fkey) ? fkey : "";

  useEffect(() => {
    const changed = lastScope.current !== scopeKey;
    lastScope.current = scopeKey;
    const stale = !!fkey && !pick;
    const p: Record<string, null> = {};
    if (changed) {
      if (fflow) p.fflow = null;
      if (ftx) p.ftx = null;
      if (fdetail) p.fdetail = null;
      if (fadj) p.fadj = null;
      if (ffocus) p.ffocus = null;
      if (fbankorg) p.fbankorg = null;
      if (fbankself) p.fbankself = null;
      if (fduehist) p.fduehist = null;
    }
    if (stale) p.fkey = null;
    if (Object.keys(p).length) patch(p);
  }, [scopeKey, patch, fkey, pick, fflow, ftx, fdetail, fadj, ffocus, fbankorg, fbankself, fduehist]);

  const filtered = pick ? acctRows.filter((r) => bucketKey(r, dim) === pick) : acctRows;
  const noSnapshot = filtered.length > 0 && filtered.every((r) => !r.snapshot);
  const [sortBy, setSortBy] = useState<"cny" | "name">("cny");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const sorted = [...filtered].sort((a, b) => {
    const x = sortBy === "name" ? orgDisplayName(a.acc.orgId) : a.balanceCny;
    const y = sortBy === "name" ? orgDisplayName(b.acc.orgId) : b.balanceCny;
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    const c = x < y ? -1 : x > y ? 1 : 0;
    return sortDir === "asc" ? c : -c;
  });

  const range = flowSpan(scope.asOf, span);
  const flowCov = flowCoverage(range.from, range.to);
  const flowCovered = flowCov.covered;
  const flowOrgs = useMemo(() => {
    if (!fflow) return [...inScope];
    const [mode, id] = fflow.split(":");
    return id && inScope.has(id) ? (mode === "self" ? [id] : subtree(id).filter((x) => inScope.has(x))) : [...inScope];
  }, [inScope, fflow]);
  const units = useMemo(() => flowUnits(scope, range.from, range.to), [scope, range.from, range.to]);
  const accFlows = useMemo(() => flowAccounts(flowOrgs, range.from, range.to), [flowOrgs, range.from, range.to]);
  const txRows = ftx && accFlows.accounts.find((a) => a.id === ftx) ? accFlows.biz.filter((t) => t.accountId === ftx) : [];

  const cover = payableCoverage(scope.asOf);
  const showHist = !cover.covered && fduehist === "1" && !!cover.ledger;
  const dueDate = cover.covered ? scope.asOf : showHist ? cover.ledger! : "";
  const dueOk = cover.covered || showHist;
  const dueRows = useMemo(() => (dueDate ? overdueRows([...inScope], dueDate) : []), [inScope, dueDate]);
  const due = useMemo(() => overdueSummary(dueRows, fpay), [dueRows, fpay]);
  const dueSorted = [...due.shown].sort((a, b) => (b.overdueCny ?? -1) - (a.overdueCny ?? -1));

  const listKey = tab === "bank" ? `bank|${dim}|${pick}|${fbankorg}|${fbankself}` : tab === "flow" ? `flow|${span}|${fflow}|${ftx}` : `due|${fpay}`;
  const epoch = `${listKey}|${scope.orgId}|${scope.sub}|${scope.asOf}`;
  const [pageState, setPageState] = useState({ epoch: "", page: 0 });
  const total =
    tab === "bank" ? sorted.length : tab === "flow" ? (ftx ? txRows.length : fflow ? accFlows.accounts.length : units.length) : dueSorted.length;
  const listRef = useRef<HTMLDivElement>(null);
  const perPage = useFitRows(listRef, total, `${listKey}|${scope.asOf}|${scope.period}`);
  const pages = Math.max(1, Math.ceil(total / Math.max(perPage, 1)));
  const page = Math.min(pageState.epoch === epoch ? pageState.page : 0, pages - 1);
  const goPage = (p: number) => setPageState({ epoch, page: p });
  const slice = <T,>(rows: T[]) => rows.slice(page * perPage, page * perPage + perPage);

  const bal = balanceSummary(scope);
  const conc = concentration(scope.asOf);
  const w = reportWindow(scope.asOf);
  const rs = reportScope(scope);
  const m = (k: ReportMetricKey, unit: string) => (rs ? reportMetric(k, rs) : noReport(unit));
  const mProfit = m("totalProfit", "万元");
  const mRoe = m("roe", "%");
  const mLev = m("lev", "%");
  const mRd = m("rd", "%");
  const mLabor = m("labor", "万元/人");
  const mCash = m("cashRate", "%");
  const mRev = m("revenue", "万元");
  const mOp = m("opProfit", "万元");
  const mAssets = m("assets", "万元");
  const mLiab = m("liab", "万元");
  const ocf = operatingCashFlow(scope);
  const elim = ocf.period ? cashElimination(scope, ffocus || null) : null;
  const sheetOpen = !!(fmetric || felim === "1");
  const quotaWan = conc.quota ? wanText(conc.quota.amount) : "—";
  const monthText = w && windowComplete(w) ? windowLabel(w).replace(/累计$/, "") : w ? monthLabel(w.month) : "—";
  const cumNote = w && windowComplete(w) ? windowLabel(w) : w ? "累计不完整" : "未取得";
  const endNote = w ? monthEndLabel(w.end) : "未取得";
  const buckets = dist.buckets.filter((b) => b.balance != null);
  const onPick = (k: string) => patch({ fkey: k === pick ? null : k });
  const openMetric = (k: string) => rs && patch({ fmetric: k, felim: null });

  const flowSum = (dir: "in" | "out") =>
    flowCovered
      ? ftx
        ? txRows.filter((t) => t.direction === dir).reduce((s, t) => s + txCny(t), 0)
        : fflow
          ? dir === "in"
            ? accFlows.recv
            : accFlows.pay
          : units.reduce((s, u) => s + (dir === "in" ? u.recv : u.pay), 0)
      : null;

  const balanceUnitRows = (
    scope.sub
      ? [
          { id: scope.orgId, label: "本级", sub: false },
          ...db.orgs.filter((o) => o.parentId === scope.orgId).map((o) => ({ id: o.id, label: orgDisplayName(o.id), sub: true })),
        ]
      : [{ id: scope.orgId, label: orgDisplayName(scope.orgId), sub: false }]
  ).map((r) => {
    const s = balanceSummary({ orgId: r.id, sub: r.sub, asOf: scope.asOf });
    return { ...r, value: s.missing || s.empty ? null : s.balance };
  });

  return (
    <div className="flex flex-col gap-3 overflow-x-hidden" data-testid="fund-page">
      <section
        data-testid="fund-metrics"
        className="rounded-2xl border border-[#e3eef8] bg-white px-3 py-3 shadow-[0_8px_28px_rgba(31,78,140,0.05)] min-[1440px]:px-4"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17325c]">
            <span className="h-3.5 w-1 rounded-full bg-[#2F6FE4]" />
            一利五率
          </h2>
          <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]" data-testid="fund-month">
            报表期 {monthText}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 min-[1100px]:grid-cols-6">
          <MetricTile testId="fund-m-profit" tone="#2F6FE4" tag="累计" label="利润总额" value={metricText(mProfit)} unit="万元" onClick={() => openMetric("totalProfit")} />
          <MetricTile testId="fund-m-roe" tone="#0E8A84" tag="累计" label="净资产收益率" value={metricText(mRoe)} unit={mRoe.value == null ? undefined : "%"} onClick={() => openMetric("roe")} />
          <MetricTile testId="fund-m-lev" tone="#3C4FA8" tag="期末" label="资产负债率" value={metricText(mLev)} unit={mLev.value == null ? undefined : "%"} onClick={() => openMetric("lev")} />
          <MetricTile testId="fund-m-rd" tone="#1C7CA6" tag="累计" label="研发经费投入强度" value={metricText(mRd)} unit={mRd.value == null ? undefined : "%"} onClick={() => openMetric("rd")} />
          <MetricTile testId="fund-m-labor" tone="#2A6A9A" tag="累计" label="全员劳动生产率" value={metricText(mLabor)} unit={mLabor.value == null ? undefined : "万元/人"} onClick={() => openMetric("labor")} />
          <MetricTile testId="fund-m-cashrate" tone="#3B6FD8" tag="累计" label="营业收现率" value={metricText(mCash)} unit={mCash.value == null ? undefined : "%"} onClick={() => openMetric("cashRate")} />
        </div>
      </section>

      <section className="grid gap-2 min-[1100px]:grid-cols-[minmax(0,1.55fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.95fr)]">
        <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(7.5rem,0.8fr)] gap-2">
          <div className={CARD}>
            <CardHead title="资金概况" note={bal.missing ? "暂无所选日" : scope.asOf} />
            <button
              type="button"
              data-testid="fund-m-bal"
              onClick={() => patch({ fmetric: "balance", felim: null })}
              className={`min-w-0 text-left ${FOCUS}`}
            >
              <span className="block text-[13px] leading-4 text-[#5c6f88]">资金余额</span>
              <span className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span style={NUM} className="text-[31px] leading-none text-[#2F6FE4]">
                  {bal.empty || bal.missing ? "—" : wanText(bal.balance)}
                </span>
                {bal.empty || bal.missing ? null : (
                  <span data-unit="万元" className="shrink-0 text-[12px] leading-none font-medium whitespace-nowrap text-[#5c6f88]">
                    万元
                  </span>
                )}
              </span>
            </button>
            <div data-testid="fund-balance-parts" className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px] leading-4 text-[#5c6f88]">
              <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                可用{" "}
                <span style={NUM} className="text-[23px] leading-none text-[#17325c]">
                  {bal.missing || bal.empty ? "—" : wanText(bal.available)}
                </span>{" "}
                万元
              </span>
              <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                受限{" "}
                <span style={NUM} className="text-[23px] leading-none text-[#17325c]">
                  {bal.missing || bal.empty ? "—" : wanText(bal.restricted)}
                </span>{" "}
                万元
              </span>
            </div>
          </div>
          <div data-testid="fund-m-conc" className={`${CARD} flex flex-col`}>
            <CardHead title="资金集中度" note="海工整体" />
            <span className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span style={NUM} className="text-[31px] leading-none text-[#0E8A84]" data-testid="fund-conc-rate">
                {conc.rate == null ? "—" : fmt(100 * conc.rate, 2)}
              </span>
              {conc.rate == null ? null : (
                <span data-unit="%" className="shrink-0 text-[12px] leading-none font-medium whitespace-nowrap text-[#5c6f88]">
                  %
                </span>
              )}
            </span>
            <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-[#e6eef6]" aria-hidden="true">
              <span
                className="block h-1 rounded-full bg-[#0E8A84]"
                style={{ width: `${conc.rate == null ? 0 : Math.max(0, Math.min(100, 100 * conc.rate))}%` }}
              />
            </span>
            <span className="mt-auto block space-y-0.5 pt-2 text-[12px] leading-4 text-[#5c6f88]" data-testid="fund-conc-parts">
              <span className="flex items-baseline justify-between gap-2 whitespace-nowrap">
                财务公司存款 <span className="num text-[#17325c]">{wanText(conc.balance)}</span>
              </span>
              <span className="flex items-baseline justify-between gap-2 whitespace-nowrap">
                存款限额 <span className="num text-[#17325c]">{quotaWan}</span>
              </span>
            </span>
          </div>
        </div>
        <div className={CARD}>
          <CardHead title="经营情况" note={cumNote} />
          <div className="mt-1 flex flex-col gap-2">
            <SmallMetric testId="fund-m-rev" label="营业收入" value={metricText(mRev)} unit="万元" onClick={() => openMetric("revenue")} />
            <SmallMetric testId="fund-m-op" label="营业利润" value={metricText(mOp)} unit="万元" onClick={() => openMetric("opProfit")} />
          </div>
        </div>
        <div className={CARD}>
          <CardHead title="资产规模" note={endNote} />
          <div className="mt-1 flex flex-col gap-2">
            <SmallMetric testId="fund-m-asset" label="资产总额" value={metricText(mAssets)} unit="万元" onClick={() => openMetric("assets")} />
            <SmallMetric testId="fund-m-liab" label="负债总额" value={metricText(mLiab)} unit="万元" onClick={() => openMetric("liab")} />
          </div>
        </div>
        <div className={`${CARD} flex flex-col`}>
          <CardHead title="经营现金流" note={ocf.period?.label ?? cumNote} />
          <button
            type="button"
            data-testid="fund-m-ocf"
            onClick={() => ocf.period && patch({ felim: "1", fmetric: null, ffocus: null, fadj: null })}
            className={`mt-1 min-w-0 text-left ${FOCUS}`}
          >
            <span className="block text-[13px] leading-4 text-[#5c6f88]">经营活动现金流净额</span>
            <span className="mt-1.5 flex items-baseline gap-1 whitespace-nowrap">
              <span style={NUM} className="text-[31px] leading-none text-[#17325c]">
                {wanText(ocf.value)}
              </span>
              {ocf.value == null ? null : (
                <span data-unit="万元" className="shrink-0 text-[12px] leading-none font-medium whitespace-nowrap text-[#5c6f88]">
                  万元
                </span>
              )}
            </span>
          </button>
          {ocf.issue ? (
            <p className="mt-auto pt-1 text-[12px] text-[#6a7891]" data-testid="fund-ocf-issue" title={ocf.issue}>
              数据不完整
            </p>
          ) : null}
        </div>
      </section>

      <section className="flex min-h-0 flex-col rounded-2xl bg-white shadow-[0_8px_28px_rgba(31,78,140,0.06)]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6eef6] px-4">
          <Tabs
            value={tab}
            onChange={(v) => patch({ ftab: v })}
            items={[
              { value: "bank", label: "账户余额" },
              { value: "flow", label: "收付款" },
              { value: "due", label: "逾期未付款" },
            ]}
          />
          {tab === "flow" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                size="sm"
                value={span}
                onChange={(v) => patch({ fspan: v })}
                items={[
                  { value: "day", label: "当日" },
                  { value: "month", label: "当月累计" },
                ]}
              />
              {span === "month" ? (
                <span data-testid="fund-flow-range" className="text-[12px] whitespace-nowrap text-[#6a7891]">
                  {range.from} 至 {range.to}
                </span>
              ) : (
                <span data-testid="fund-flow-range" className="sr-only">
                  当日
                </span>
              )}
            </div>
          ) : tab === "bank" && noSnapshot ? (
            <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">暂无所选日数据</span>
          ) : tab === "due" ? (
            <Segmented
              size="sm"
              value={fpay || "all"}
              onChange={(v) => patch({ fpay: v === "all" ? null : v })}
              items={[{ value: "all", label: "全部企业" }, ...NATURES.map((n) => ({ value: n, label: n }))]}
            />
          ) : null}
        </header>

        {tab === "bank" ? (
          <div data-testid="fund-accounts" className="grid min-[1100px]:grid-cols-[minmax(240px,28%)_minmax(0,1fr)]">
            <aside className="flex flex-col border-b border-[#e6eef6] px-4 py-3 min-[1100px]:border-r min-[1100px]:border-b-0">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[#17325c]">账户分布</h2>
                <select
                  aria-label="分布维度"
                  value={dim}
                  onChange={(e) => patch({ fdim: e.target.value, fkey: null })}
                  className="h-8 max-w-[9.5rem] rounded-lg border border-[#d5e4f5] bg-white px-2 text-[13px] text-[#17325c]"
                >
                  {DIMENSIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              {(pick || (fbankorg && inScope.has(fbankorg))) && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {pick && <Chip label={`分布：${pick}`} onClear={() => patch({ fkey: null })} />}
                  {fbankorg && inScope.has(fbankorg) && (
                    <Chip
                      label={`所属单位：${fbankself === "1" ? `${orgDisplayName(fbankorg)}本级` : orgDisplayName(fbankorg)}`}
                      onClear={() => patch({ fbankorg: null, fbankself: null })}
                    />
                  )}
                </div>
              )}
              <div className="flex flex-1 flex-col justify-center">
                {buckets.length > 0 ? (
                  buckets.length > 4 ? (
                    <BarDist items={buckets} dim={dim} selected={pick} onPick={onPick} />
                  ) : (
                    <RingDist items={buckets} dim={dim} selected={pick} onPick={onPick} />
                  )
                ) : (
                  <p
                    data-testid="fund-dist-empty"
                    className="flex min-h-48 flex-1 items-center justify-center px-4 text-center text-sm text-[#5b6b85]"
                  >
                    暂无所选日余额数据
                  </p>
                )}
              </div>
              {dist.overseasOnly ? <p className="mt-2 text-xs text-[#5b6b85]">图表只含当前范围内境外账户。</p> : null}
            </aside>
            <div ref={listRef} className="min-w-0 px-3 pt-3 pb-2">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-1">
                <h2 className="text-[15px] font-semibold text-[#17325c]">账户清单</h2>
                <p className="text-xs text-[#5b6b85]">
                  {pick ? `表格已筛选「${pick}」 · ` : ""}
                  {accountCount(sorted)} 个账户 · {sorted.length} 条币种余额记录
                  {dist.unconverted > 0 ? ` · ${dist.unconverted} 条未折算，未画入图中` : ""}
                  {sorted.some((r) => r.balance != null && r.balanceCny == null) ? " · 折人民币合计只含已折算记录" : ""}
                </p>
              </div>
              {sorted.length === 0 ? (
                <Empty text={noSnapshot ? "未取得该日期数据" : "没有符合条件的记录"} />
              ) : (
                <div className="overflow-x-hidden">
                  <table className="w-full table-fixed text-sm" data-testid="fund-account-table">
                    <colgroup>
                      <col className="w-[11.5%]" />
                      <col className="w-[15%]" />
                      <col className="w-[9%]" />
                      <col className="w-[9.5%]" />
                      <col className="w-[6.5%]" />
                      <col className="w-[12.5%]" />
                      <col className="w-[10.5%]" />
                      <col className="w-[15.5%]" />
                      <col className="w-[10%]" />
                    </colgroup>
                    <thead className="bg-[#f7fafd] text-xs text-[#5b6b85]">
                      <tr className="border-b border-[#e6eef6]">
                        <th className="px-1.5 py-2 text-left font-medium">
                          <button
                            type="button"
                            className={FOCUS}
                            onClick={() => {
                              setSortBy("name");
                              setSortDir(sortBy === "name" && sortDir === "asc" ? "desc" : "asc");
                            }}
                          >
                            所属单位
                          </button>
                        </th>
                        <th className="px-1.5 py-2 text-left font-medium">账户</th>
                        <th className="px-1.5 py-2 text-left font-medium">账号</th>
                        <th className="px-1.5 py-2 text-left font-medium">开户行</th>
                        <th className="px-1.5 py-2 text-left font-medium">账户类型</th>
                        <th className="px-1.5 py-2 text-left font-medium">账户用途</th>
                        <th className="px-1.5 py-2 text-left font-medium">币种</th>
                        <th className="px-1.5 py-2 text-right leading-tight font-medium" title="原币单位，不折成万元">
                          <span className="block">原币余额</span>
                          <span className="block font-normal">（原币单位）</span>
                        </th>
                        <th className="px-1.5 py-2 text-right leading-tight font-medium">
                          <button
                            type="button"
                            className={FOCUS}
                            onClick={() => {
                              setSortBy("cny");
                              setSortDir(sortBy === "cny" && sortDir === "desc" ? "asc" : "desc");
                            }}
                          >
                            <span className="block">折人民币</span>
                            <span className="block font-normal">（万元）</span>
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {slice(sorted).map((r) => (
                        <tr key={r.acc.id} className="h-10 border-b border-[#f0f3f8]">
                          <td className="overflow-hidden px-1.5">
                            <span className="block truncate" title={orgDisplayName(r.acc.orgId)}>
                              {orgDisplayName(r.acc.orgId)}
                            </span>
                          </td>
                          <td className="overflow-hidden px-1.5">
                            <span className="block truncate text-[#17325c]" title={r.acc.name}>
                              {r.acc.name}
                            </span>
                          </td>
                          <td className="overflow-hidden px-1.5">
                            <span className="num block truncate" title={r.acc.maskedNo}>
                              {r.acc.maskedNo}
                            </span>
                          </td>
                          <td className="overflow-hidden px-1.5">
                            <span className="block truncate" title={r.acc.bank}>
                              {r.acc.bank}
                            </span>
                          </td>
                          <td className="overflow-hidden px-1.5">
                            <span className="block truncate" title={r.acc.acctType ?? "未分类"}>
                              {r.acc.acctType ?? "未分类"}
                            </span>
                          </td>
                          <td className="overflow-hidden px-1.5">
                            <span className="block truncate" title={accountUsage(r.acc)}>
                              {accountUsage(r.acc)}
                            </span>
                          </td>
                          <td className="overflow-hidden px-1.5">
                            <span className="block truncate" title={ccyLabel(r.acc.ccy)}>
                              {ccyLabel(r.acc.ccy)}
                            </span>
                          </td>
                          <td
                            className="num px-1.5 text-right"
                            title={r.balance == null ? undefined : `${fmt(r.balance, 2)} ${CCY_NAME[r.acc.ccy] ?? r.acc.ccy}`}
                          >
                            {r.balance == null ? "—" : fmt(r.balance, 2)}
                          </td>
                          <td className="num px-1.5 text-right">{wanText(r.balanceCny)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pager testId="fund-pager" page={page} pages={pages} total={sorted.length} onPage={goPage} />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div ref={listRef} className="min-w-0 px-3 pt-3 pb-2">
            {tab === "flow" && (
              <div data-testid="fund-flow">
                <p className="mb-1 text-xs text-[#5b6b85]">
                  银行资金流水 · 收款 {wanText(flowSum("in"))} 万元 · 付款 {wanText(flowSum("out"))} 万元 · 内部划转不计入收付款
                  {flowCov.opsOnly.length ? " · 当前期间仅包含经营类收付款" : ""}
                </p>
                {(fflow || ftx) && (
                  <button
                    type="button"
                    className="mb-1 text-sm text-[#2457a7]"
                    onClick={() => patch(ftx ? { ftx: null } : { fflow: null })}
                  >
                    返回上一级
                  </button>
                )}
                {flowCovered ? (
                  total === 0 ? (
                    <Empty text="该期间没有收付款" />
                  ) : ftx ? (
                    <TxTable rows={slice(txRows)} />
                  ) : fflow ? (
                    <FlowAccounts rows={slice(accFlows.accounts)} onOpen={(id) => patch({ ftx: id })} />
                  ) : (
                    <FlowUnits rows={slice(units)} onOpen={(id, self) => patch({ fflow: `${self ? "self" : "org"}:${id}`, ftx: null })} />
                  )
                ) : (
                  <Empty text="未取得该期间数据" />
                )}
                {flowCovered ? <Pager testId="fund-flow-pager" page={page} pages={pages} total={total} onPage={goPage} /> : null}
              </div>
            )}
            {tab === "due" && (
              <div data-testid="fund-due">
                {cover.covered ? (
                  <p className="mb-1 text-xs text-[#5b6b85]" data-testid="fund-due-summary">
                    截至 {scope.asOf} · 逾期未付款 {wanText(due.total)} 万元
                    {due.missingFx ? ` · ${due.missingFx} 笔未取得折人民币` : ""}
                    {due.missingDue ? ` · ${missingDueText(due.missingDue)}` : ""}
                  </p>
                ) : (
                  <div className="mb-1 space-y-1 text-xs leading-5 text-[#5b6b85]" data-testid="fund-due-coverage">
                    <p>未取得所选日应付台账。</p>
                    {cover.ledger ? (
                      <button type="button" className="text-[#2457a7]" onClick={() => patch({ fduehist: showHist ? null : "1" })}>
                        {showHist ? "返回所选日" : `查看台账日 ${cover.ledger}`}
                      </button>
                    ) : null}
                    {showHist ? (
                      <p>
                        按台账日 {cover.ledger} 计算：逾期未付款 {wanText(due.total)} 万元。
                      </p>
                    ) : null}
                  </div>
                )}
                {dueOk && due.shown.length !== 0 ? (
                  <table className="w-full table-fixed text-sm" data-testid="fund-due-table">
                    <thead className="text-xs text-[#5b6b85]">
                      <tr className="border-b border-[#e6ecf5]">
                        <th className="py-1 text-left font-medium">所属单位</th>
                        <th className="py-1 text-left font-medium">收款企业</th>
                        <th className="w-[10%] py-1 text-left font-medium">企业性质</th>
                        <th className="py-1 text-left font-medium">业务标识</th>
                        <th className="w-[12%] py-1 text-left font-medium">应付日期</th>
                        <th className="w-[14%] py-1 text-right leading-tight font-medium">逾期未付款（万元）</th>
                        <th className="w-[9%] py-1 text-right font-medium">逾期天数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {slice(dueSorted).map((r) => (
                        <tr key={r.id} className="h-10 border-b border-[#f0f3f8]" data-nature={r.nature ?? ""}>
                          <td className="truncate pr-2" title={orgDisplayName(r.orgId)}>
                            {orgDisplayName(r.orgId)}
                          </td>
                          <td className="truncate pr-2" title={r.creditor}>
                            {r.creditor}
                          </td>
                          <td>{r.nature ?? "—"}</td>
                          <td className="truncate pr-2" title={r.matter}>
                            {r.matter}
                          </td>
                          <td className="num">{r.due ?? "—"}</td>
                          <td className="num text-right">{wanText(r.overdueCny)}</td>
                          <td className="num text-right">{r.days == null ? "—" : r.days}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <Empty text={dueOk ? "没有符合条件的记录" : "未取得该日期数据"} />
                )}
                <Pager testId="fund-due-pager" page={page} pages={pages} total={due.shown.length} onPage={goPage} />
              </div>
            )}
          </div>
        )}
      </section>

      <Sheet
        open={sheetOpen}
        onOpenChange={(o) => !o && patch({ fmetric: null, felim: null, ffocus: null, fadj: null })}
        className="w-[min(960px,94vw)]! max-w-[94vw]! gap-0 overflow-y-auto bg-white p-4 data-[side=right]:w-[min(960px,94vw)]! data-[side=right]:sm:max-w-none!"
        title={felim === "1" ? "经营活动现金流净额" : (METRIC_TITLE[fmetric] ?? "明细")}
        headerExtra={
          felim === "1" && ffocus ? (
            <button
              type="button"
              className={`mt-1 text-sm text-[#2457a7] ${FOCUS}`}
              onClick={() => patch({ ffocus: focusParent(scope, ffocus) })}
            >
              返回上一级
            </button>
          ) : null
        }
      >
        {fmetric === "balance" && (
          <div>
            <p className="my-2 text-xs text-[#5b6b85]">
              资金余额 {bal.missing ? "—" : wanText(bal.balance)} 万元
            </p>
            <BalanceUnits
              rows={balanceUnitRows}
              onOpen={(id, sub) => patch({ fmetric: null, ftab: "bank", fbankorg: id, fbankself: sub ? null : "1" })}
            />
          </div>
        )}
        {fmetric !== "balance" && METRIC_KEYS.includes(fmetric as ReportMetricKey) && rs && (
          <MetricRows
            metric={reportMetric(fmetric as ReportMetricKey, rs)}
            rows={reportMetricRows(fmetric as ReportMetricKey, rs)}
          />
        )}
        {fmetric !== "balance" && METRIC_KEYS.includes(fmetric as ReportMetricKey) && !rs && <Empty text="未取得截至该日已结束的报表" />}
        {felim === "1" && elim && (
          <ElimTable
            rows={elim.rows}
            head={`${elim.period} · 金额单位：万元 · 当前组织：${orgDisplayName(ffocus || scope.orgId)}${ffocus || scope.sub ? "（含下级）" : "（仅本级）"}`}
            onOpen={(id) => patch({ ffocus: id })}
            note={elim.issue ? `${elim.issue}，相关行与合计显示“—”。` : undefined}
            empty={elim.covered ? undefined : "未取得该期间资金单据"}
          />
        )}
        {felim === "1" && !elim && <Empty text="未取得完整累计月份" />}
      </Sheet>
    </div>
  );
}
