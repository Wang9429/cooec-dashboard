"use client";

import { ArrowLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { db } from "@/data";
import {
  awardMonth,
  awardOf,
  awardSpan,
  budgetFlow,
  orgSlice,
  pmBudget,
  pmProject,
  pmProjectsOf,
  projectName,
  revenueOf,
  revMonth,
  revSpan,
  statusDate,
  statusKnown,
  unitSlices,
} from "@/lib/biz";
import { cn } from "@/lib/cn";
import { useDrill, type DrillView, type InvMetricKey } from "@/lib/drill";
import { fmtPct, fmtSigned, fmtWan, toWan } from "@/lib/format";
import {
  compSum,
  guidanceSum,
  invLedger,
  issuedSum,
  rateText,
  wanNa,
  wanNaUnit,
  wanText,
  yearWindow,
  type InvRow,
} from "@/lib/inv-ledger";
import { ancestors, childrenOf, orgDisplayName, orgName, subtree, type Scope } from "@/lib/org";
import { useScope } from "@/lib/scope";
import { SheetContent, SheetRoot, SheetTitle } from "./overlays";
import { DataTable, Empty, SortTable, type DataRow } from "./ui";

type InvView = Extract<DrillView, { kind: "invAnnual" }>;
type IntlView = Extract<DrillView, { kind: "bizIntl" }>;
type EngView = Extract<DrillView, { kind: "bizEng" }>;

function kindLabel(v: DrillView): string {
  if (v.kind === "invAnnual") return "投资指标";
  if (v.kind === "bizIntl") return "国际业务指标";
  return { inbuild: "在建项目", master: "项目概况", adjust: "预算调剂", occupy: "合同占用" }[v.topic];
}

function viewTitle(v: DrillView): string {
  if (v.kind === "invAnnual")
    return v.board === "exec"
      ? "投资计划执行情况"
      : { count: "年度计划项目数", plan: "年度指导计划额", comp: "本年累计完成投资", rate: "年度计划执行率" }[v.metric];
  if (v.kind === "bizIntl") return orgDisplayName(v.node);
  if (v.topic === "master") return projectName(v.id ?? "");
  if (v.topic === "adjust" || v.topic === "occupy") return db.pmBudgets.find((b) => b.id === v.id)?.name ?? v.id ?? "";
  return orgName(v.node);
}

export function DrillDrawer() {
  const drill = useDrill();
  const top = drill.stack[drill.stack.length - 1];
  const eng = top?.kind === "bizEng";
  const biz = !!top && (top.kind === "bizIntl" || top.kind === "bizEng");
  return (
    <SheetRoot
      open={!!top}
      onOpenChange={(o) => !o && drill.close()}
      modal={top?.kind !== "bizEng"}
      disablePointerDismissal={top?.kind === "bizEng"}
    >
      <SheetContent
        side="right"
        overlay={top?.kind !== "bizEng"}
        className={
          top?.kind === "invAnnual"
            ? "right-0! bottom-auto! h-auto! max-h-[80vh]! w-[min(1080px,90vw)]! max-w-[90vw]! gap-0 overflow-hidden bg-[#f5f8fc] p-0 data-[side=right]:h-auto!"
            : `${eng ? "top-[120px]! data-[side=right]:top-[120px]!" : "top-[8vh]! data-[side=right]:top-[8vh]!"} right-4! bottom-auto! left-auto! h-auto! max-h-[78vh]! w-[min(960px,94vw)]! max-w-[94vw]! gap-0 overflow-hidden rounded-lg bg-[#f5f8fc] p-0 data-[side=right]:right-4! data-[side=right]:bottom-auto! data-[side=right]:h-auto! data-[side=right]:w-[min(960px,94vw)]! data-[side=right]:sm:max-w-none!`
        }
        style={top?.kind === "invAnnual" || (biz && !eng) ? { top: "8vh", bottom: "auto", height: "auto" } : undefined}
      >
        {top && (
          <>
            <div className="flex items-center gap-2 border-b border-[#dfe6ef] bg-white px-4 py-3 pr-12">
              <button
                onClick={() => (drill.stack.length <= 1 ? drill.close() : drill.back())}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#cfd9e8] px-2 py-1 text-[15px] text-[#2457a7] hover:bg-[#eef4fd] focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none"
              >
                <ArrowLeft className="size-4" />
                返回上一级
              </button>
              <SheetTitle className="sr-only">{viewTitle(top)}</SheetTitle>
              <nav
                aria-label="穿透路径"
                className="flex min-w-0 items-center gap-1 overflow-x-auto overflow-y-hidden text-[15px] whitespace-nowrap"
              >
                {drill.stack.map((v, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight className="size-4 shrink-0 text-[#9aa8bf]" />}
                    {i === drill.stack.length - 1 ? (
                      <span className="font-semibold text-[#102f5b]">
                        <span className="mr-1 text-[14px] font-normal text-[#6a7891]">{kindLabel(v)}</span>
                        {viewTitle(v)}
                      </span>
                    ) : (
                      <button className="text-[#2457a7] hover:underline" onClick={() => drill.goto(i)}>
                        {viewTitle(v)}
                      </button>
                    )}
                  </span>
                ))}
              </nav>
            </div>
            <div className="scroll-thin max-h-[calc(78vh-52px)] overflow-y-auto p-4">
              <DrillBody key={drill.stack.length + JSON.stringify(top)} v={top} />
            </div>
          </>
        )}
      </SheetContent>
    </SheetRoot>
  );
}

function DrillBody({ v }: { v: DrillView }) {
  if (v.kind === "invAnnual") return <InvAnnualView view={v} />;
  if (v.kind === "bizIntl") return <IntlView view={v} />;
  return <EngView view={v} />;
}

/* ───────── 投资指标 ───────── */

function rowsUnder(sub: boolean, node: string, rows: InvRow[]): InvRow[] {
  if (!sub) return rows.filter((r) => r.project.orgId === node);
  const set = new Set(subtree(node));
  return rows.filter((r) => set.has(r.project.orgId));
}

function InvAnnualView({ view }: { view: InvView }) {
  const { scope } = useScope();
  const drill = useDrill();
  const node = view.node ?? scope.orgId;
  const win = yearWindow(scope.asOf);
  const all = invLedger(scope, view.typeName ?? "all");
  const scoped = rowsUnder(scope.sub, node, all);
  const exec = view.board === "exec";
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const onOrg = (id: string) => drill.replaceTop({ ...view, node: id, selfOrg: undefined, projectId: undefined });
  const name = orgDisplayName(node);
  const title = exec
    ? `${name}　年度已下达计划 ${wanNaUnit(issuedSum(scoped, scope.asOf))}　年度累计完成投资额 ${wanNaUnit(compSum(scoped))}`
    : view.metric === "count"
      ? `${name}　年度计划项目 ${scoped.length} 个`
      : view.metric === "plan"
        ? `${name}　年度指导计划 ${wanText(guidanceSum(scoped, scope.asOf))}`
        : view.metric === "comp"
          ? `${name}　本年累计完成 ${wanText(compSum(scoped))}`
          : `${name}　年度计划执行率 ${rateText(compSum(scoped), guidanceSum(scoped, scope.asOf))}（年度指导计划额 ${wanText(guidanceSum(scoped, scope.asOf))}，本年累计完成投资 ${wanText(compSum(scoped))}）`;
  return (
    <div className="grid min-h-0 gap-3 lg:grid-cols-[200px_minmax(0,1fr)]" data-testid="inv-metric-drawer">
      <aside
        className="rounded-lg border border-[#dfe6ef] bg-[#f8fafd] p-2 lg:max-h-[calc(80vh-120px)] lg:overflow-auto"
        data-testid="inv-metric-tree"
      >
        <div className="px-2 pt-1 pb-2 text-xs text-[#5b6b85]">
          {orgDisplayName(scope.orgId)}
          {scope.sub ? " · 含下级" : " · 仅本级"}
        </div>
        <ul>
          <InvTreeNode
            id={scope.orgId}
            depth={0}
            scope={scope}
            rows={all}
            selected={node}
            manual={manual}
            metric={view.metric}
            onToggle={(id) =>
              setManual((m) => ({ ...m, [id]: !(m[id] ?? ancestors(node).some((a) => a.id === id)) }))
            }
            onOrg={onOrg}
          />
        </ul>
      </aside>
      <div className="min-w-0 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#102f5b]" data-testid="inv-drawer-title">
              {title}
            </h3>
            <p className="text-sm text-[#4b5b78]" data-testid="inv-drawer-value">
              统计年度 {win.year} 年 · 截至 {scope.asOf}
              {scope.sub ? " · 含下级" : " · 仅本级"}
            </p>
          </div>
        </div>
        <InvBody metric={view.metric} node={node} scoped={scoped} asOf={scope.asOf} showChildren={scope.sub} onOpen={onOrg} board={view.board} />
      </div>
    </div>
  );
}

function InvTreeNode({
  id,
  depth,
  scope,
  rows,
  selected,
  manual,
  metric,
  onToggle,
  onOrg,
}: {
  id: string;
  depth: number;
  scope: Scope;
  rows: InvRow[];
  selected: string;
  manual: Record<string, boolean>;
  metric: InvMetricKey;
  onToggle: (id: string) => void;
  onOrg: (id: string) => void;
}) {
  const kids = scope.sub ? childrenOf(id) : [];
  const onPath = ancestors(selected).some((a) => a.id === id);
  const open = manual[id] ?? onPath;
  const count = rowsUnder(scope.sub, id, rows).length;
  return (
    <li>
      <div className="flex items-center" style={{ paddingLeft: 12 * depth }}>
        {kids.length > 0 ? (
          <button type="button" aria-label={open ? "折叠" : "展开"} className="rounded p-0.5 text-[#5b6b85]" onClick={() => onToggle(id)}>
            <ChevronRight className={cn("size-3.5 transition", open && "rotate-90")} />
          </button>
        ) : (
          <span className="inline-block w-4" />
        )}
        <button
          type="button"
          onClick={() => onOrg(id)}
          className={cn(
            "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-[#eef4fd]",
            selected === id && "bg-[#e3eefc] font-semibold text-[#102f5b]",
          )}
        >
          <span className="truncate">{orgDisplayName(id)}</span>
          {metric === "count" && <span className="num shrink-0 text-xs text-[#3e4f6d]">{count}</span>}
        </button>
      </div>
      {open && kids.length > 0 && (
        <ul>
          {kids.map((k) => (
            <InvTreeNode
              key={k.id}
              id={k.id}
              depth={depth + 1}
              scope={scope}
              rows={rows}
              selected={selected}
              manual={manual}
              metric={metric}
              onToggle={onToggle}
              onOrg={onOrg}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function invCells(n: string, rows: InvRow[], asOf: string) {
  return {
    n,
    p: wanText(guidanceSum(rows, asOf)),
    a: wanText(compSum(rows)),
    r: rateText(compSum(rows), guidanceSum(rows, asOf)),
  };
}

function InvBody({
  metric,
  node,
  scoped,
  asOf,
  showChildren,
  onOpen,
  board,
}: {
  metric: InvMetricKey;
  node: string;
  scoped: InvRow[];
  asOf: string;
  showChildren: boolean;
  onOpen: (id: string) => void;
  board?: "exec";
}) {
  const units = showChildren
    ? childrenOf(node)
        .map((c) => ({ id: c.id, name: orgDisplayName(c.id), rows: rowsUnder(true, c.id, scoped) }))
        .filter((u) => u.rows.length)
    : [];
  const direct = scoped.filter((r) => r.project.orgId === node);
  if (board === "exec") {
    const rows: DataRow<InvView>[] =
      units.length > 0
        ? units.map((u) => ({
            id: u.id,
            cells: { n: u.name, issued: wanNa(issuedSum(u.rows, asOf)), comp: wanNa(compSum(u.rows)) },
            open: { kind: "invAnnual", metric, node: u.id, board: "exec" },
          }))
        : [{ id: node, cells: { n: orgDisplayName(node), issued: wanNa(issuedSum(scoped, asOf)), comp: wanNa(compSum(scoped)) } }];
    return (
      <div className="min-w-0 space-y-3" data-testid="inv-exec-body" data-leaf={units.length === 0 ? "1" : "0"}>
        <div className="space-y-1">
          <p className="text-sm text-[#5b6b85]">金额单位：万元</p>
          <DataTable
            dense
            pageSize={8}
            columns={[
              { key: "n", label: "所属单位" },
              { key: "issued", label: "年度已下达计划", align: "right" },
              { key: "comp", label: "年度累计完成投资额", align: "right" },
            ]}
            rows={rows}
            onOpen={(o) => onOpen(o.node ?? node)}
          />
        </div>
      </div>
    );
  }
  if (metric === "count") {
    const rows: DataRow<InvView>[] =
      units.length === 0
        ? [{ id: node, cells: { n: orgDisplayName(node), c: `${scoped.length} 个` } }]
        : [
            ...(direct.length > 0 ? [{ id: `${node}-self`, cells: { n: "本级直属", c: `${direct.length} 个` } }] : []),
            ...units.map((u) => ({
              id: u.id,
              cells: { n: u.name, c: `${u.rows.length} 个` },
              open: { kind: "invAnnual" as const, metric: "count" as const, node: u.id },
            })),
          ];
    return (
      <div data-testid="inv-count-composition">
        <DataTable
          dense
          pageSize={20}
          columns={[
            { key: "n", label: "投资主体" },
            { key: "c", label: "年度计划项目数", align: "right" },
          ]}
          rows={rows}
          onOpen={(o) => onOpen(o.node ?? node)}
        />
      </div>
    );
  }
  const rows: DataRow<InvView>[] =
    units.length > 0
      ? units.map((u) => ({ id: u.id, cells: invCells(u.name, u.rows, asOf), open: { kind: "invAnnual", metric, node: u.id } }))
      : scoped.length > 0
        ? [{ id: node, cells: invCells(orgDisplayName(node), scoped, asOf) }]
        : [];
  return (
    <div className="space-y-3" data-testid="inv-subject-body" data-leaf={units.length === 0 ? "1" : "0"}>
      {rows.length > 0 ? (
        <DataTable
          dense
          pageSize={8}
          columns={
            metric === "plan"
              ? [
                  { key: "n", label: "单位名称" },
                  { key: "p", label: "年度指导计划额", align: "right" },
                ]
              : metric === "comp"
                ? [
                    { key: "n", label: "单位名称" },
                    { key: "a", label: "本年累计完成投资", align: "right" },
                  ]
                : [
                    { key: "n", label: "单位名称" },
                    { key: "p", label: "年度指导计划额", align: "right" },
                    { key: "a", label: "本年累计完成投资", align: "right" },
                    { key: "r", label: "年度计划执行率", align: "right" },
                  ]
          }
          rows={rows}
          onOpen={(o) => onOpen(o.node ?? node)}
        />
      ) : (
        <Empty text="当前范围内没有纳入年度计划的投资项目" />
      )}
    </div>
  );
}

/* ───────── 国际业务指标 ───────── */

const wanCell = (v: number | null | undefined) => (v == null ? "—" : fmtWan(toWan(v)));
const pctCell = (v: number | null | undefined) => (v == null ? "—" : fmtPct(v));

interface IntlCol {
  key: string;
  label: string;
  align: "left" | "right" | "center";
  width: string;
}
interface IntlRow {
  id: string;
  testId: string;
  label: string;
  sort: Record<string, string | number | null | undefined>;
  cells: Record<string, string | undefined>;
}

function IntlView({ view }: { view: IntlView }) {
  const { scope } = useScope();
  const month = (view.metric === "rev" ? revMonth(scope.asOf) : awardMonth(scope.asOf)) ?? "";
  const span = view.metric === "rev" ? revSpan(scope.asOf) : awardSpan(scope.asOf);
  const within = new Set(orgSlice(scope.orgId, !scope.sub, new Set(db.orgs.map((o) => o.id))));
  const slices = unitSlices(view.node, view.selfOnly, within, view.metric, month);
  const title = view.metric === "rev" ? "收入计划完成率" : "承揽额计划完成率";
  const columns: IntlCol[] =
    view.metric === "rev"
      ? [
          { key: "org", label: "所属单位", align: "left", width: "18%" },
          { key: "actual", label: "累计收入", align: "right", width: "18%" },
          { key: "plan", label: "同期累计收入计划", align: "right", width: "24%" },
          { key: "gap", label: "收入差额", align: "right", width: "18%" },
          { key: "rate", label: "收入计划完成率", align: "center", width: "22%" },
        ]
      : [
          { key: "org", label: "所属单位", align: "left", width: "22%" },
          { key: "actual", label: "累计承揽额", align: "right", width: "26%" },
          { key: "target", label: "年度承揽目标", align: "right", width: "26%" },
          { key: "rate", label: "承揽额计划完成率", align: "center", width: "26%" },
        ];
  const rows = slices.map((s): IntlRow => {
    const ids = orgSlice(s.id, s.selfOnly, within);
    const id = `${s.id}-${s.selfOnly ? "self" : "sub"}`;
    const testId = `intl-org-${s.id}-${s.selfOnly ? "self" : "sub"}`;
    if (view.metric === "rev") {
      const r = revenueOf(ids, month);
      return {
        id,
        testId,
        label: s.label,
        sort: { org: s.label, actual: r.actual, plan: r.plan, gap: r.gap, rate: r.rate },
        cells: {
          org: s.label,
          actual: wanCell(r.actual),
          plan: wanCell(r.plan),
          gap: r.gap == null ? "—" : fmtSigned(toWan(r.gap)),
          rate: pctCell(r.rate),
        },
      };
    }
    const a = awardOf(ids, month);
    return {
      id,
      testId,
      label: s.label,
      sort: { org: s.label, actual: a.actual, target: a.target, rate: a.rate },
      cells: { org: s.label, actual: wanCell(a.actual), target: wanCell(a.target), rate: pctCell(a.rate) },
    };
  });
  return (
    <div
      className="space-y-3"
      data-testid={`intl-drawer-${view.metric}`}
      data-leaf="1"
      data-node={view.node}
      data-rows={rows.map((r) => r.label).join("|")}
    >
      <div>
        <h3 className="text-base font-semibold text-[#102f5b]">{title}</h3>
        <p className="text-sm text-[#5b6b85]">
          {orgDisplayName(view.node)}
          {view.selfOnly ? " · 仅本级" : " · 含下级"} · {span} · 单位：万元
        </p>
      </div>
      <IntlTable columns={columns} rows={rows} resetKey={`${view.metric}|${view.node}|${view.selfOnly}|${month}`} />
    </div>
  );
}

function IntlTable({ columns, rows, resetKey }: { columns: IntlCol[]; rows: IntlRow[]; resetKey: string }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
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
  return (
    <div data-testid="intl-drawer-table" data-count={rows.length}>
      <table className="w-full table-fixed border-collapse text-[15px]">
        <colgroup>
          {columns.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-[#f4f7fb] text-[13px] text-[#3e4f6d]">
            {columns.map((c) => (
              <th key={c.key} className="h-[42px] border-b border-[#e3ebf5] px-2 align-middle font-semibold">
                <div className="flex justify-center">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 whitespace-nowrap hover:text-[#102f5b]"
                    onClick={() =>
                      setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }))
                    }
                  >
                    <span>{c.label}</span>
                    <ChevronsUpDown className="size-3 shrink-0 opacity-40" aria-hidden />
                  </button>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="h-[38px] px-3 text-center text-[15px] text-[#6a7891]">
                当前范围内暂无承接该指标的单位
              </td>
            </tr>
          )}
          {sorted.map((r) => (
            <tr key={r.id} data-testid={r.testId} className="h-[38px] border-b border-[#eef2f8]">
              {columns.map((c) => {
                const v = r.cells[c.key];
                const muted = v === "—" || v === "未取得";
                const align = c.align === "right" ? "num text-right" : c.align === "center" ? "text-center" : "text-left";
                return (
                  <td key={c.key} className={`px-2 align-middle leading-5 whitespace-nowrap ${align} ${muted ? "text-[#8a97ad]" : "text-[#263952]"}`}>
                    {v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────── 工程业务 ───────── */

function Field({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-[#5b6b85]">{k}</dt>
      <dd className="text-[#102f5b]">{v}</dd>
    </div>
  );
}

function EngView({ view }: { view: EngView }) {
  const { scope } = useScope();
  const drill = useDrill();
  const within = new Set(orgSlice(scope.orgId, !scope.sub, new Set(db.orgs.map((o) => o.id))));
  if (view.topic === "master") {
    const p = pmProject(view.id ?? "");
    if (!p) return <Empty text="无该项目" />;
    const d = statusDate([p]);
    const known = statusKnown([p], scope.asOf);
    const status = known ? p.status : null;
    const note = known && d ? (d === scope.asOf ? "" : `状态数据截至 ${d}`) : "未取得该日项目状态";
    return (
      <div className="space-y-3" data-testid="eng-master">
        {note ? <p className="text-sm text-[#5b6b85]">{note}</p> : null}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm md:grid-cols-4">
          <Field k="所属单位" v={orgName(p.orgId)} />
          <Field k="项目分类" v={p.category} />
          <Field k="项目状态" v={status ?? "—"} />
          <Field k="项目经理" v={p.manager} />
          <Field k="业主" v={p.owner} />
          <Field k="国家/地区" v={p.country} />
          <Field k="开工日期" v={p.startDate} />
          <Field k="承包模式" v={p.delivery} />
        </dl>
        <p className="text-xs text-[#5b6b85]">统计币种：人民币</p>
        <details className="rounded-md border border-[#e6ecf5] px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-[#102f5b]">立项信息</summary>
          <dl className="mt-2 grid grid-cols-2 gap-3 text-sm">
            <Field k="立项文号" v={p.approvalNo} />
            <Field k="立项日期" v={p.approvalDate} />
          </dl>
        </details>
        <details className="rounded-md border border-[#e6ecf5] px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-[#102f5b]">组织团队</summary>
          <div className="mt-2">
            <SortTable
              columns={[
                { key: "role", label: "角色", width: "40%" },
                { key: "name", label: "姓名", width: "60%" },
              ]}
              rows={p.team
                .filter((m) => m.role !== "项目经理" || m.name !== p.manager)
                .map((m, i) => ({ id: String(i), sort: { role: m.role, name: m.name }, cells: { role: m.role, name: m.name } }))}
              pageSize={10}
              emptyText="无其他团队成员"
            />
          </div>
        </details>
      </div>
    );
  }
  if (view.topic === "adjust" || view.topic === "occupy") {
    const b = pmBudget(view.id ?? "");
    const kind = view.topic;
    const f = budgetFlow(view.id ?? "", scope.asOf, kind);
    const word = kind === "adjust" ? "调剂" : "占用";
    const missing = f.ledger == null && f.lines.length === 0;
    return (
      <div className="space-y-3" data-testid={kind === "adjust" ? "eng-adjust" : "eng-occupy"}>
        <div>
          <h3 className="text-base font-semibold text-[#102f5b]">{b?.name ?? view.id}</h3>
          <p className="text-sm text-[#5b6b85]">
            预算{word}记录 · 截至 {scope.asOf} · 单位：万元
          </p>
        </div>
        {missing ? (
          <p className="text-[15px] text-[#5c6d88]" data-testid="eng-flow-missing">
            截至该日未取得{word}记录
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3 text-sm" data-testid="eng-flow-reconcile">
              <div>
                <div className="text-[#5b6b85]">台账金额</div>
                <div className="num text-base font-semibold text-[#102f5b]" data-testid="eng-flow-ledger">
                  {wanCell(f.ledger)}
                </div>
              </div>
              <div>
                <div className="text-[#5b6b85]">已取得明细合计</div>
                <div className="num text-base font-semibold text-[#102f5b]" data-testid="eng-flow-detail">
                  {wanCell(f.detail)}
                </div>
              </div>
              <div>
                <div className="text-[#5b6b85]">差额</div>
                <div className="num text-base font-semibold text-[#102f5b]" data-testid="eng-flow-gap">
                  {f.ledger != null && f.detail != null && f.gap == null ? wanCell(0) : wanCell(f.gap)}
                </div>
              </div>
            </div>
            {f.gap != null ? (
              <p className="text-sm text-[#8a5a12]" data-testid="eng-flow-unbalanced">
                台账与明细尚未核平
              </p>
            ) : null}
            <SortTable
              columns={
                kind === "adjust"
                  ? [
                      { key: "date", label: "日期", width: "18%" },
                      { key: "node", label: "节点", width: "18%" },
                      { key: "amount", label: "调剂金额", align: "right", width: "22%" },
                      { key: "text", label: "说明", width: "42%" },
                    ]
                  : [
                      { key: "text", label: "占用来源", width: "40%" },
                      { key: "node", label: "节点", width: "18%" },
                      { key: "date", label: "日期", width: "18%" },
                      { key: "amount", label: "占用金额", align: "right", width: "24%" },
                    ]
              }
              rows={f.lines.map((l) => ({
                id: l.id,
                sort: { date: l.date, node: l.nodeName, amount: l.amount, text: l.text },
                cells: { date: l.date, node: l.nodeName, amount: wanCell(l.amount), text: l.text },
              }))}
              emptyText={kind === "adjust" ? "无调剂记录" : "无占用记录"}
            />
          </>
        )}
      </div>
    );
  }
  const projects = pmProjectsOf(orgSlice(view.node, false, within));
  if (!statusKnown(projects, scope.asOf)) return <Empty text="未取得该截至日的项目状态" />;
  const inBuild = projects.filter((p) => p.status === "在建");
  const byOrg = new Map<string, number>();
  for (const p of inBuild) byOrg.set(p.orgId, (byOrg.get(p.orgId) ?? 0) + 1);
  if (!view.projects) {
    const rows = [...byOrg.entries()].map(([id, n]) => ({
      id,
      onClick: () => drill.push({ ...view, node: id, projects: true }),
      sort: { org: orgName(id), n },
      cells: { org: orgName(id), n: String(n) },
    }));
    return (
      <div className="space-y-3" data-testid="eng-inbuild">
        <h3 className="text-base font-semibold text-[#102f5b]">在建项目 · {orgName(view.node)}</h3>
        <p className="text-sm text-[#5b6b85]">按项目唯一标识计数。合计 {inBuild.length} 个，所属单位相加等于合计。</p>
        <SortTable
          columns={[
            { key: "org", label: "所属单位", width: "70%" },
            { key: "n", label: "在建项目数", align: "right", width: "30%" },
          ]}
          rows={rows}
          emptyText="无在建项目"
        />
      </div>
    );
  }
  const list = inBuild.filter((p) => p.orgId === view.node);
  return (
    <div className="space-y-3" data-testid="eng-inbuild-list">
      <h3 className="text-base font-semibold text-[#102f5b]">{orgName(view.node)} · 在建项目</h3>
      <SortTable
        columns={[
          { key: "name", label: "项目名称", width: "40%" },
          { key: "org", label: "所属单位", width: "24%" },
          { key: "cat", label: "项目分类", width: "20%" },
          { key: "pm", label: "项目经理", width: "16%" },
        ]}
        rows={list.map((p) => ({
          id: p.id,
          onClick: () => drill.push({ kind: "bizEng", topic: "master", node: p.orgId, projects: false, id: p.id }),
          sort: { name: p.name, org: orgName(p.orgId), cat: p.category, pm: p.manager },
          cells: { name: p.name, org: orgName(p.orgId), cat: p.category, pm: p.manager },
        }))}
        emptyText="无在建项目"
      />
    </div>
  );
}
