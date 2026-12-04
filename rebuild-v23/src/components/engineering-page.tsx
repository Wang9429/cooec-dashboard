"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  budgetRows,
  budgetSnapDate,
  contractAsOfNote,
  contractRows,
  contractSummary,
  orgSlice,
  pmProject,
  pmProjectsOf,
  scopeSet,
  statusDate,
  statusKnown,
  type BudgetRow,
  type ContractRow,
} from "@/lib/biz";
import { useDrill } from "@/lib/drill";
import { fmtPct, fmtWan, toWan } from "@/lib/format";
import { childrenOf, orgName, subtree } from "@/lib/org";
import { useParam, useScope } from "@/lib/scope";
import { EChart, hbarOption } from "./echart";
import { Card, Chip, Empty, Segmented, SortTable } from "./ui";

const wan = (v: number) => fmtWan(toWan(v));
const wanOrDash = (v: number | null) => (v == null ? "—" : wan(v));
const ratio = (v: number | null) => (v == null ? "—" : fmtPct(100 * v));

function Stat({ testId, label, value, unit }: { testId: string; label: string; value: string; unit?: string }) {
  return (
    <div data-testid={testId} className="min-w-0">
      <div className="text-[15px] text-[#5b6b85]">{label}</div>
      <div className="num mt-1 text-[28px] leading-none font-semibold text-[#102f5b]">
        {value}
        {unit && <span className="ml-1 text-[14px] font-normal text-[#5b6b85]">{unit}</span>}
      </div>
    </div>
  );
}

function Pager({
  testId,
  page,
  pages,
  total,
  size,
  onPage,
}: {
  testId: string;
  page: number;
  pages: number;
  total: number;
  size: number;
  onPage: (p: number) => void;
}) {
  if (total <= size) return null;
  return (
    <div className="mt-2 flex items-center justify-end gap-2 text-sm text-[#4b5b78]" data-testid={testId}>
      <span>
        共 {total} 条 · 第 {page + 1}/{pages} 页
      </span>
      <button
        type="button"
        className="rounded border border-[#dfe6ef] px-2 py-0.5 disabled:opacity-40"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
      >
        上一页
      </button>
      <button
        type="button"
        className="rounded border border-[#dfe6ef] px-2 py-0.5 disabled:opacity-40"
        disabled={page >= pages - 1}
        onClick={() => onPage(page + 1)}
      >
        下一页
      </button>
    </div>
  );
}

/** 切换范围或展开项时，翻到展开项所在页 */
function usePageFollow(ids: string, pageSize: number, resetKey: string, openId: string) {
  const [page, setPage] = useState(0);
  const [key, setKey] = useState(resetKey);
  const [follow, setFollow] = useState(`${openId}|${pageSize}`);
  if (key !== resetKey) {
    setKey(resetKey);
    setFollow(`${openId}|${pageSize}`);
    const i = openId ? ids.split("|").indexOf(openId) : -1;
    setPage(i >= 0 ? Math.floor(i / Math.max(pageSize, 1)) : 0);
  } else if (openId && follow !== `${openId}|${pageSize}`) {
    setFollow(`${openId}|${pageSize}`);
    const i = ids.split("|").indexOf(openId);
    if (i >= 0) setPage(Math.floor(i / Math.max(pageSize, 1)));
  }
  return [page, setPage] as const;
}

function FlowCell({ id, kind, value, onOpen }: { id: string; kind: "adjust" | "occupy"; value: number | null; onOpen: () => void }) {
  return (
    <td className="num px-1.5 py-1.5 text-right">
      <button type="button" data-testid={`${kind}-${id}`} className="text-[#2457a7] underline" onClick={onOpen}>
        {wanOrDash(value)}
      </button>
    </td>
  );
}

const BUDGET_COLS = [
  { label: "项目／WBS", width: "24%" },
  { label: "所属单位", width: "16%" },
  { label: "经济责任制预算", width: "12%", right: true },
  { label: "控制预算零版", width: "12%", right: true },
  { label: "预算调剂", width: "12%", right: true },
  { label: "合同占用", width: "12%", right: true },
  { label: "可用预算", width: "12%", right: true },
];

function BudgetList({
  rows,
  pageSize,
  resetKey,
  openId,
  onToggle,
  onAdjust,
  onOccupy,
}: {
  rows: BudgetRow[];
  pageSize: number;
  resetKey: string;
  openId: string;
  onToggle: (id: string) => void;
  onAdjust: (id: string) => void;
  onOccupy: (id: string) => void;
}) {
  const [page, setPage] = usePageFollow(rows.map((r) => r.project.id).join("|"), pageSize, resetKey, openId);
  const size = Math.max(pageSize, 1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(page, pages - 1);
  const view = rows.slice(cur * size, cur * size + size);
  return (
    <div data-testid="eng-budget-list" className="min-w-0">
      <p className="mb-2 text-[13px] leading-5 text-[#6a7891]" data-testid="eng-budget-note">
        经济责任制预算、控制预算零版和可用预算取不晚于截至日的节点快照。下级不必等于上级，可用预算也不是零版加调剂减占用。调剂和占用没有该日台账时显示“—”。台账与已取得明细不一致时，明细中列出台账、合计和差额。
      </p>
      <table className="w-full table-fixed border-collapse text-[15px]">
        <colgroup>
          {BUDGET_COLS.map((c) => (
            <col key={c.label} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-[#f3f6fb] text-[#3e4f6d]">
            {BUDGET_COLS.map((c) => (
              <th
                key={c.label}
                className={`border-b border-[#dfe6ef] px-1.5 py-2 align-bottom font-medium text-pretty ${c.right ? "text-right" : "text-left"}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-6 text-center text-[#6a7891]">
                无预算数据
              </td>
            </tr>
          )}
          {view.map((r) => {
            if (!r.provided || !r.root)
              return (
                <tr key={r.project.id} className="border-b border-[#eef2f8]" data-testid={`budget-project-${r.project.id}`} data-missing="1">
                  <td className="px-1.5 py-1.5 text-pretty">
                    <span className="pl-5">{r.project.name}</span>
                    <span className="mt-0.5 block pl-5 text-[13px] text-[#8a97ad]">未提供预算数据</span>
                  </td>
                  <td className="px-1.5 py-1.5 text-pretty">{orgName(r.project.orgId)}</td>
                  <td className="num px-1.5 py-1.5 text-right">—</td>
                  <td className="num px-1.5 py-1.5 text-right">—</td>
                  <td className="num px-1.5 py-1.5 text-right">—</td>
                  <td className="num px-1.5 py-1.5 text-right">—</td>
                  <td className="num px-1.5 py-1.5 text-right">—</td>
                </tr>
              );
            const root = r.root;
            const open = openId === r.project.id;
            const hasKids = r.children.length > 0;
            return (
              <Fragment key={root.id}>
                <tr className="border-b border-[#eef2f8]" data-testid={`budget-project-${r.project.id}`}>
                  <td className="px-1.5 py-1.5 text-pretty">
                    {hasKids ? (
                      <button
                        type="button"
                        data-testid={`budget-expand-${r.project.id}`}
                        className="inline-flex items-start gap-1 text-left text-[#2457a7]"
                        onClick={() => onToggle(r.project.id)}
                      >
                        {open ? <ChevronDown className="mt-0.5 size-4 shrink-0" /> : <ChevronRight className="mt-0.5 size-4 shrink-0" />}
                        <span>{root.name}</span>
                      </button>
                    ) : (
                      <span className="pl-5">{root.name}</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1.5 text-pretty">{orgName(root.orgId)}</td>
                  <td className="num px-1.5 py-1.5 text-right">{wanOrDash(root.econ)}</td>
                  <td className="num px-1.5 py-1.5 text-right">{wanOrDash(root.zero)}</td>
                  <FlowCell id={root.id} kind="adjust" value={root.adjust} onOpen={() => onAdjust(root.id)} />
                  <FlowCell id={root.id} kind="occupy" value={root.occupy} onOpen={() => onOccupy(root.id)} />
                  <td className="num px-1.5 py-1.5 text-right">{wanOrDash(root.available)}</td>
                </tr>
                {open &&
                  r.children.map((c) => (
                    <tr key={c.id} className="border-b border-[#eef2f8] bg-[#f8fbfe]" data-testid={`budget-wbs-${c.id}`}>
                      <td className="px-1.5 py-1.5 pl-7 text-pretty">{c.name}</td>
                      <td className="px-1.5 py-1.5 text-pretty">{orgName(c.orgId)}</td>
                      <td className="num px-1.5 py-1.5 text-right">{wanOrDash(c.econ)}</td>
                      <td className="num px-1.5 py-1.5 text-right">{wanOrDash(c.zero)}</td>
                      <FlowCell id={c.id} kind="adjust" value={c.adjust} onOpen={() => onAdjust(c.id)} />
                      <FlowCell id={c.id} kind="occupy" value={c.occupy} onOpen={() => onOccupy(c.id)} />
                      <td className="num px-1.5 py-1.5 text-right">{wanOrDash(c.available)}</td>
                    </tr>
                  ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <Pager testId="eng-budget-pager" page={cur} pages={pages} total={rows.length} size={size} onPage={setPage} />
    </div>
  );
}

const CONTRACT_COLS = [
  { label: "收入合同", width: "18%" },
  { label: "所属项目", width: "24%" },
  { label: "合同总金额", width: "14%", right: true },
  { label: "收款计划批次", width: "14%", right: true },
  { label: "累计开票金额", width: "15%", right: true },
  { label: "累计开具进度", width: "15%", right: true },
];

function contractLabel(id: string, name: string) {
  return name.endsWith("增补收入合同") ? `${id} 增补合同` : name.endsWith("收入合同") ? `${id} 收入合同` : name;
}

function ContractList({
  rows,
  pageSize,
  resetKey,
  openId,
  onToggle,
}: {
  rows: ContractRow[];
  pageSize: number;
  resetKey: string;
  openId: string;
  onToggle: (id: string) => void;
}) {
  const [page, setPage] = usePageFollow(rows.map((r) => r.contract.id).join("|"), pageSize, resetKey, openId);
  const size = Math.max(pageSize, 1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(page, pages - 1);
  const view = rows.slice(cur * size, cur * size + size);
  return (
    <div data-testid="eng-contract-list" className="min-w-0">
      <table className="w-full table-fixed border-collapse text-[15px]">
        <colgroup>
          {CONTRACT_COLS.map((c) => (
            <col key={c.label} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-[#f3f6fb] text-[#3e4f6d]">
            {CONTRACT_COLS.map((c) => (
              <th
                key={c.label}
                className={`border-b border-[#dfe6ef] px-1.5 py-1.5 align-bottom font-medium text-pretty ${c.right ? "text-right" : "text-left"}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.length === 0 && (
            <tr>
              <td colSpan={6} className="px-3 py-6 text-center text-[#6a7891]">
                无收入合同
              </td>
            </tr>
          )}
          {view.map((r) => {
            const c = r.contract;
            const open = openId === c.id;
            const p = pmProject(c.projectId);
            return (
              <Fragment key={c.id}>
                <tr className="border-b border-[#eef2f8]" data-testid={`contract-${c.id}`}>
                  <td className="px-1.5 py-1.5 text-pretty" title={c.name}>
                    {contractLabel(c.id, c.name)}
                  </td>
                  <td className="px-1.5 py-1.5 text-pretty">{p?.name ?? c.projectId}</td>
                  <td className="num px-1.5 py-1.5 text-right">{wan(c.total)}</td>
                  <td className="px-1.5 py-1.5 text-right">
                    <button type="button" data-testid={`batch-${c.id}`} className="text-[#2457a7] underline" onClick={() => onToggle(c.id)}>
                      {r.plans.length}批
                    </button>
                  </td>
                  <td className="num px-1.5 py-1.5 text-right">{wan(r.invoiced)}</td>
                  <td className="num px-1.5 py-1.5 text-right">{ratio(r.progress)}</td>
                </tr>
                {open && (
                  <tr className="border-b border-[#eef2f8] bg-[#f8fbfe]">
                    <td colSpan={6} className="px-3 py-2">
                      <table className="w-full table-fixed text-[15px]" data-testid={`plans-${c.id}`}>
                        <thead>
                          <tr className="text-[#5b6b85]">
                            <th className="py-1 text-left font-medium">批次</th>
                            <th className="py-1 text-left font-medium">计划收款日期</th>
                            <th className="py-1 text-right font-medium">计划收款金额</th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.plans.map((pl) => (
                            <tr key={pl.id}>
                              <td className="py-1">{pl.batch}</td>
                              <td className="num py-1">{pl.planDate}</td>
                              <td className="num py-1 text-right">{wan(pl.amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <Pager testId="eng-contract-pager" page={cur} pages={pages} total={rows.length} size={size} onPage={setPage} />
    </div>
  );
}

/** 每页行数：一页放得下时不分页；仍出现页面滚动时逐行收紧。 */
function useListPageSize(ref: RefObject<HTMLElement | null>, count: number, key: string) {
  const [n, setN] = useState(4);
  const lock = useRef<{ key: string; size: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const table = ref.current?.querySelector("table");
      if (!table || document.body.hasAttribute("data-scroll-locked")) return;
      const head = table.querySelector("thead")?.getBoundingClientRect().height ?? 40;
      const foot = document.querySelector("footer")?.getBoundingClientRect().height ?? 32;
      const top = table.getBoundingClientRect().top;
      const room = window.innerHeight - top - head - foot - 8;
      const all = Math.max(1, Math.floor(room / 40));
      const paged = Math.max(1, Math.floor((room - 32) / 40));
      let next = count <= all ? Math.max(count, 1) : paged;
      if (lock.current?.key === key) next = Math.min(next, lock.current.size);
      setN((p) => (p === next ? p : next));
      requestAnimationFrame(() => {
        if (document.body.hasAttribute("data-scroll-locked")) return;
        if (document.documentElement.scrollHeight - window.innerHeight > 1)
          setN((p) => {
            if (p <= 1) return p;
            const size = p - 1;
            lock.current = { key, size };
            return size;
          });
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

interface DistBar {
  key: string;
  name: string;
  n: number;
  selfOnly: boolean;
}

export function EngineeringPage() {
  const { scope } = useScope();
  const drill = useDrill();
  const within = scopeSet(scope);
  const ids = orgSlice(scope.orgId, !scope.sub, within);
  const projects = pmProjectsOf(ids);
  const known = statusKnown(projects, scope.asOf);
  const stDate = statusDate(projects);
  const statusNote = known && stDate ? (stDate === scope.asOf ? "" : `状态数据截至 ${stDate}`) : "未取得该日项目状态";
  const invoiceNote = contractAsOfNote(scope.asOf);
  const snap = budgetSnapDate();
  const snapNote = snap && scope.asOf > snap ? `预算快照 ${snap}` : snap && scope.asOf < snap ? "未取得该日预算快照" : "";
  const budgets = budgetRows(projects, scope.asOf);
  const contracts = contractRows(ids, scope.asOf);
  const [edim, setEdim] = useParam("edim", "org");
  const [etab, setEtab] = useParam("etab", "overview");
  const [eproj, setEproj] = useParam("eproj", "");
  const [estat, setEstat] = useParam("estat", "");
  const [eunit, setEunit] = useParam("eunit", "");
  const [ecat, setEcat] = useParam("ecat", "");
  const [openBudget, setOpenBudget] = useState("");
  const [openContract, setOpenContract] = useState("");
  const [lastProj, setLastProj] = useState("");
  const projOk = projects.some((p) => p.id === eproj);
  const unitId = eunit.endsWith("+") ? eunit.slice(0, -1) : eunit;
  const unitSet = unitId ? new Set(eunit.endsWith("+") ? subtree(unitId) : [unitId]) : null;
  const unitOk = !!unitSet && projects.some((p) => unitSet.has(p.orgId));
  const catOk = projects.some((p) => p.category === ecat);
  const proj = projOk ? eproj : "";
  const unit = unitOk ? eunit : "";
  const cat = catOk ? ecat : "";
  const status = known && (estat === "在建" || estat === "收尾" || estat === "已完工") ? estat : "";
  useEffect(() => {
    if (eunit && !unitOk) setEunit(null);
    if (eproj && !projOk) setEproj(null);
    if (ecat && !catOk) setEcat(null);
    if (!known && estat) setEstat(null);
  }, [eunit, unitOk, eproj, projOk, ecat, catOk, known, estat, setEunit, setEproj, setEcat, setEstat]);
  if (proj !== lastProj) {
    setLastProj(proj);
    if (proj) setOpenBudget(proj);
  }
  const match = (p: { id: string; status: string; orgId: string; category: string }) =>
    (!proj || p.id === proj) &&
    (!status || p.status === status) &&
    (!unit || (unit.endsWith("+") ? subtree(unit.slice(0, -1)).includes(p.orgId) : p.orgId === unit)) &&
    (!cat || p.category === cat);
  const listed = projects.filter(match);
  const inBuild = known ? projects.filter((p) => p.status === "在建") : null;
  const bars: DistBar[] = (() => {
    if (!inBuild) return [];
    if (edim === "cat") {
      const m = new Map<string, number>();
      for (const p of inBuild) m.set(p.category, (m.get(p.category) ?? 0) + 1);
      return [...m.entries()].map(([k, n]) => ({ key: k, name: k, n, selfOnly: true }));
    }
    if (!scope.sub) {
      const n = inBuild.filter((p) => p.orgId === scope.orgId).length;
      return n ? [{ key: scope.orgId, name: orgName(scope.orgId), n, selfOnly: true }] : [];
    }
    const out: DistBar[] = [];
    const own = inBuild.filter((p) => p.orgId === scope.orgId).length;
    if (own) out.push({ key: scope.orgId, name: "本级", n: own, selfOnly: true });
    for (const c of childrenOf(scope.orgId)) {
      if (!within.has(c.id)) continue;
      const set = new Set(subtree(c.id));
      const n = inBuild.filter((p) => set.has(p.orgId)).length;
      if (n) out.push({ key: c.id, name: orgName(c.id), n, selfOnly: false });
    }
    return out;
  })();
  const active = bars.findIndex((b) =>
    edim === "cat" ? cat === b.key : unit.endsWith("+") ? !b.selfOnly && unit.slice(0, -1) === b.key : b.selfOnly && unit === b.key,
  );
  const budgetShown = budgets.filter((r) => match(r.project));
  const contractShown = contracts.filter((r) => {
    const p = projects.find((x) => x.id === r.contract.projectId);
    return !!p && match(p);
  });
  const summary = contractSummary(contractShown);
  const listRef = useRef<HTMLDivElement>(null);
  const resetKey = `${scope.orgId}|${scope.sub}|${scope.asOf}|${proj}|${status}|${unit}|${cat}|${etab}`;
  const pageSize = useListPageSize(
    listRef,
    etab === "budget" ? budgetShown.length : etab === "contract" ? contractShown.length : listed.length,
    `${resetKey}|${openBudget}|${openContract}`,
  );
  const distOption = useMemo(
    () =>
      hbarOption(
        bars.map((b) => ({ name: b.name, values: [b.n] })),
        ["在建项目数"],
        "个",
        false,
        { labelWidth: 108, integer: true, highlightIndex: active >= 0 ? active : undefined },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(bars), active],
  );

  return (
    <div className="min-w-0 space-y-3" data-testid="eng-page">
      <div className="text-[15px] text-[#5b6b85]">单位：万元 · 合成数据</div>
      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <Card
          className="min-w-0"
          compact
          bodyClass="px-4 py-2"
          title="在建项目分布"
          extra={statusNote ? <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">{statusNote}</span> : undefined}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              data-testid="eng-inbuild-count"
              data-known={known ? "1" : "0"}
              data-count={inBuild ? String(inBuild.length) : ""}
              className="text-left"
              onClick={() => {
                setEunit(null);
                setEcat(null);
                setEproj(null);
                if (known) setEstat("在建");
                setEtab("overview");
              }}
            >
              <span className="text-[15px] text-[#5b6b85]">系统内在建项目数 </span>
              <span className="num text-[36px] leading-none font-semibold text-[#102f5b]">{inBuild ? inBuild.length : "—"}</span>
              {inBuild ? <span className="ml-1 text-[15px] text-[#5b6b85]">个</span> : null}
            </button>
            <Segmented
              size="sm"
              value={edim}
              onChange={setEdim}
              items={[
                { value: "org", label: "所属单位" },
                { value: "cat", label: "项目分类" },
              ]}
            />
          </div>
          {inBuild ? (
            bars.length ? (
              <div
                data-testid="eng-dist"
                data-sum={bars.reduce((s, b) => s + b.n, 0)}
                data-bars={bars.map((b) => `${b.name}:${b.n}`).join("|")}
                data-active={active >= 0 ? bars[active].name : ""}
              >
                <EChart
                  height={8 + 28 * bars.length}
                  option={distOption}
                  onClick={(e) => {
                    const b = bars[e.dataIndex];
                    if (!b) return;
                    setEstat("在建");
                    setEproj(null);
                    if (edim === "org") {
                      setEcat(null);
                      setEunit(b.selfOnly ? b.key : `${b.key}+`);
                    } else {
                      setEunit(null);
                      setEcat(b.key);
                    }
                    setEtab("overview");
                  }}
                />
              </div>
            ) : (
              <Empty text="当前组织无在建项目" />
            )
          ) : (
            <p className="py-6 text-[15px] text-[#5c6d88]" data-testid="eng-status-missing">
              未取得该截至日的项目状态
            </p>
          )}
        </Card>
        <Card
          className="min-w-0"
          compact
          bodyClass="px-4 py-2"
          title="收入合同概况"
          extra={
            invoiceNote ? (
              <span data-testid="eng-invoice-asof" className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">
                {invoiceNote}
              </span>
            ) : undefined
          }
        >
          <div
            className="grid grid-cols-2 gap-x-8 gap-y-5"
            data-testid="eng-contract-overview"
            data-count={contractShown.length}
            data-total={summary.total}
            data-invoiced={summary.invoiced}
          >
            <Stat testId="eng-contract-count" label="收入合同数量" value={String(contractShown.length)} unit="份" />
            <Stat testId="eng-contract-total" label="合同总金额" value={wan(summary.total)} unit="万元" />
            <Stat testId="eng-contract-invoice" label="累计开票金额" value={wan(summary.invoiced)} unit="万元" />
            <Stat testId="eng-contract-progress" label="累计开具进度" value={ratio(summary.progress)} />
          </div>
        </Card>
      </div>
      <Card className="min-w-0" bodyClass="px-4 py-2">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Segmented
            size="sm"
            value={etab === "budget" || etab === "contract" ? etab : "overview"}
            onChange={setEtab}
            items={[
              { value: "overview", label: "项目清单" },
              { value: "budget", label: "预算管理" },
              { value: "contract", label: "收入合同管理" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            {etab === "budget" && snapNote ? <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">{snapNote}</span> : null}
            {etab !== "budget" && etab !== "contract" && statusNote ? (
              <span className="text-[12px] font-normal whitespace-nowrap text-[#6a7891]">{statusNote}</span>
            ) : null}
            <label className="flex items-center gap-1 text-sm text-[#3e4f6d]">
              项目
              <select
                aria-label="项目"
                className="h-8 max-w-48 rounded-md border border-[#dfe6ef] bg-white px-2"
                value={proj}
                onChange={(e) => setEproj(e.target.value || null)}
              >
                <option value="">全部项目</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1 text-sm text-[#3e4f6d]">
              状态
              <select
                aria-label="项目状态"
                className="h-8 rounded-md border border-[#dfe6ef] bg-white px-2 disabled:bg-[#f4f7fb]"
                value={status}
                disabled={!known}
                onChange={(e) => setEstat(e.target.value || null)}
              >
                <option value="">{known ? "全部状态" : "未取得状态"}</option>
                <option value="在建">在建</option>
                <option value="收尾">收尾</option>
                <option value="已完工">已完工</option>
              </select>
            </label>
            {unit && <Chip label={unit.endsWith("+") ? orgName(unit.slice(0, -1)) : orgName(unit)} onClear={() => setEunit(null)} />}
            {cat && <Chip label={cat} onClear={() => setEcat(null)} />}
          </div>
        </div>
        <div ref={listRef} data-page-size={pageSize}>
          {etab === "budget" ? (
            <BudgetList
              rows={budgetShown}
              pageSize={pageSize}
              resetKey={resetKey}
              openId={openBudget}
              onToggle={(id) => setOpenBudget((v) => (v === id ? "" : id))}
              onAdjust={(id) => drill.open({ kind: "bizEng", topic: "adjust", node: "", projects: false, id })}
              onOccupy={(id) => drill.open({ kind: "bizEng", topic: "occupy", node: "", projects: false, id })}
            />
          ) : etab === "contract" ? (
            <ContractList
              rows={contractShown}
              pageSize={pageSize}
              resetKey={resetKey}
              openId={openContract}
              onToggle={(id) => setOpenContract((v) => (v === id ? "" : id))}
            />
          ) : (
            <SortTable
              testId="eng-project-list"
              pagerTestId="eng-list-pager"
              pageSize={pageSize}
              resetKey={resetKey}
              emptyText="无该业务"
              dense
              columns={[
                { key: "name", label: "项目名称", width: "32%" },
                { key: "org", label: "所属单位", width: "20%" },
                { key: "cat", label: "项目分类", width: "18%" },
                { key: "status", label: "项目状态", width: "14%" },
                { key: "pm", label: "项目经理", width: "16%" },
              ]}
              rows={listed.map((p) => ({
                id: p.id,
                testId: `eng-row-${p.id}`,
                onClick: () => drill.open({ kind: "bizEng", topic: "master", node: p.orgId, projects: false, id: p.id }),
                sort: { name: p.name, org: orgName(p.orgId), cat: p.category, status: known ? p.status : "", pm: p.manager },
                cells: {
                  name: <span className="text-pretty">{p.name}</span>,
                  org: <span className="text-pretty">{orgName(p.orgId)}</span>,
                  cat: p.category,
                  status: known ? p.status : "—",
                  pm: p.manager,
                },
              }))}
            />
          )}
        </div>
      </Card>
    </div>
  );
}
