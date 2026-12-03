"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PropertyRelation } from "@/data/types";
import { fmt } from "@/lib/format";
import { orgDisplayName } from "@/lib/org";
import { classBoard, filingRows, type ClassBoard, type FilingRow } from "@/lib/property";
import { useScope } from "@/lib/scope";
import { Dialog, DialogTitle } from "./overlays";

const COLORS: Record<PropertyRelation, string> = {
  全资企业: "#2F6FE4",
  参股: "#E6B325",
  实际控制企业: "#E08A3C",
  绝对控股企业: "#7A4EA3",
  非法人分支机构: "#C43B8C",
  未注册管理机构: "#1AA6A0",
};

const STATUS_STYLE: Record<string, string> = {
  完成: "bg-[#e5f6ec] text-[#1c8a4a]",
  办理中: "bg-[#e7f0ff] text-[#2F6FE4]",
  终止: "bg-[#eef1f4] text-[#6b778c]",
};

const r2 = (v: number) => Math.round(100 * v) / 100;
const wan = (v: number | null) => (v == null ? "—" : fmt(v, 2));
const pct = (v: number | null) => (v == null ? "—" : `${fmt(v, 2)}%`);

function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const sweep = a1 - a0;
  if (sweep >= 2 * Math.PI - 1e-4) {
    const mid = a0 + Math.PI;
    return `${arcPath(cx, cy, r0, r1, a0, mid)} ${arcPath(cx, cy, r0, r1, mid, a0 + 2 * Math.PI - 1e-4)}`;
  }
  const large = +(sweep > Math.PI);
  const pt = (r: number, a: number) => [r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))];
  const [x1, y1] = pt(r1, a0);
  const [x2, y2] = pt(r1, a1);
  const [x3, y3] = pt(r0, a1);
  const [x4, y4] = pt(r0, a0);
  return `M ${x1} ${y1} A ${r1} ${r1} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${r0} ${r0} 0 ${large} 0 ${x4} ${y4} Z`;
}

function ClassDonut({ board }: { board: ClassBoard }) {
  let a = -Math.PI / 2;
  const arcs = board.rows
    .filter((r) => r.count > 0)
    .map((r) => {
      const sweep = board.total > 0 ? (r.count / board.total) * Math.PI * 2 : 0;
      const out = { ...r, a0: a, a1: a + sweep, sweep };
      a += sweep;
      return out;
    });
  return (
    <div data-testid="prop-donut" className="flex min-w-0 items-center gap-4">
      <svg
        viewBox="-18 -18 256 256"
        className="h-[188px] w-[188px] shrink-0 overflow-visible min-[1440px]:h-[214px] min-[1440px]:w-[214px]"
      >
        {board.covered && board.total !== 0 ? (
          arcs.map((s) => {
            const full = s.sweep >= 2 * Math.PI - 0.001;
            const mid = full ? -Math.PI / 2 : (s.a0 + s.a1) / 2;
            const lr = 70 * Number(!full);
            return (
              <g key={s.relation}>
                <path
                  d={arcPath(110, 110, 52, 92, s.a0, s.a1)}
                  fill={COLORS[s.relation]}
                  data-full={full ? "1" : "0"}
                  data-relation={s.relation}
                >
                  <title>{`${s.relation} ${s.count}户 ${pct(s.share)}`}</title>
                </path>
                {s.share != null && s.share >= 8 && (
                  <text
                    x={r2(110 + lr * Math.cos(mid))}
                    y={r2(114 + lr * Math.sin(mid))}
                    textAnchor="middle"
                    fill="#fff"
                    fontSize="16"
                    fontWeight="600"
                  >
                    {fmt(s.share, 1)}%
                  </text>
                )}
              </g>
            );
          })
        ) : (
          <>
            <circle cx="110" cy="110" r="78" fill="none" stroke="#e6edf6" strokeWidth="28" />
            <text x="110" y="114" textAnchor="middle" className="fill-[#5b6b85] text-[13px]">
              {board.covered ? "零户" : "未取得"}
            </text>
          </>
        )}
      </svg>
      <ul className="min-w-0 space-y-1 text-[13px] text-[#3e4f6d]">
        {board.rows.map((r) => (
          <li key={r.relation} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLORS[r.relation] }} />
            <span className="truncate">{r.relation}</span>
            <span className="num ml-auto pl-2 text-[#17325c]">{board.covered ? `${r.count}户` : "—"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClassTable({ board }: { board: ClassBoard }) {
  return (
    <table data-testid="prop-class" className="h-full w-full border-separate border-spacing-0 text-[13px] text-[#17325c]">
      <thead>
        <tr className="bg-[#5e6d82] text-white">
          <th className="w-12 px-2 py-1 text-center font-medium">序号</th>
          <th className="px-2 py-1 text-center font-medium">与国家出资企业关系</th>
          <th className="w-14 px-2 py-1 text-center font-medium">户数</th>
          <th className="w-[4.5rem] px-2 py-1 text-center font-medium">占比</th>
          <th className="w-[8.6rem] px-2 py-1 text-center font-medium leading-tight">
            央企实际出资金额
            <br />
            （万元）
          </th>
        </tr>
      </thead>
      <tbody>
        {board.rows.map((r, i) => (
          <tr key={r.relation} className="border-b border-[#eef2f7] odd:bg-[#f8fbfe]">
            <td className="px-2 py-0.5 text-center leading-5">{i + 1}</td>
            <td className="px-2 py-0.5 text-center leading-5">{r.relation}</td>
            <td className="num px-2 py-0.5 text-center leading-5">{board.covered ? r.count : "—"}</td>
            <td className="num px-2 py-0.5 text-center leading-5">{pct(r.share)}</td>
            <td className="num px-2 py-0.5 text-right leading-5">{wan(board.covered ? r.centralWan : null)}</td>
          </tr>
        ))}
        <tr className="bg-[#f3f6fb] font-semibold">
          <td className="px-2 py-0.5 text-center leading-5" colSpan={2}>
            合计
          </td>
          <td className="num px-2 py-0.5 text-center leading-5" data-testid="prop-total-count">
            {board.covered ? board.total : "—"}
          </td>
          <td className="num px-2 py-0.5 text-center leading-5">
            {board.covered ? (board.total > 0 ? "100.00%" : "0.00%") : "—"}
          </td>
          <td className="num px-2 py-0.5 text-right leading-5" data-testid="prop-total-wan">
            {wan(board.covered ? board.totalWan : null)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function FilingTr({ row, onOpen }: { row: FilingRow; onOpen: () => void }) {
  return (
    <tr className="border-b border-[#eef2f7] align-top odd:bg-[#f8fbfe]">
      <td className="px-2 py-3 text-center">{orgDisplayName(row.filing.orgId)}</td>
      <td className="px-2 py-3 text-center">{row.filing.type}</td>
      <td className="px-3 py-3 text-left leading-6">
        <p className="line-clamp-3" title={row.filing.description}>
          {row.filing.description}
        </p>
      </td>
      <td className="px-2 py-3 text-center">
        <span className={`inline-flex rounded px-2 py-0.5 text-[13px] ${STATUS_STYLE[row.status] ?? ""}`}>{row.status}</span>
      </td>
      <td className="num px-2 py-3 text-center">{row.start}</td>
      <td className="num px-2 py-3 text-center">{row.end ?? "—"}</td>
      <td className="px-2 py-3 text-center">
        <button type="button" className="text-[#2F6FE4]" onClick={onOpen}>
          查看
        </button>
      </td>
    </tr>
  );
}

function FilingDetail({ row }: { row: FilingRow }) {
  const items: [string, string][] = [
    ["企业名称", orgDisplayName(row.filing.orgId)],
    ["登记类型", row.filing.type],
    ["流程状态", row.status],
    ["流程发起时间", row.startAt],
    ["流程结束时间", row.endAt ?? "—"],
  ];
  return (
    <div className="min-h-0 overflow-y-auto bg-white pr-6">
      <DialogTitle>产权登记事项</DialogTitle>
      <dl className="mt-3 space-y-2 text-[14px] text-[#17325c]">
        {items.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
            <dt className="text-[#5c6f88]">{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
        <div>
          <dt className="text-[#5c6f88]">申请事项描述</dt>
          <dd data-testid="prop-case-text" className="mt-1 whitespace-pre-wrap leading-7">
            {row.filing.description}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function PropertyPage() {
  const { scope } = useScope();
  const board = classBoard(scope.orgId, scope.asOf);
  const rows = filingRows(scope.orgId, scope.asOf);
  const epoch = `${scope.orgId}|${scope.asOf}`;
  const [pageState, setPageState] = useState({ epoch: "", page: 0 });
  const wanted = pageState.epoch === epoch ? pageState.page : 0;
  const boxRef = useRef<HTMLDivElement>(null);
  const overflowAt = useRef(0);
  const [size, setSize] = useState(4);
  const [tick, setTick] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(wanted, pages - 1);

  useEffect(() => {
    const h = () => setTick((t) => t + 1);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  useLayoutEffect(() => {
    overflowAt.current = 0;
  }, [epoch, tick]);
  // 每页条数随卡片可用高度调整：溢出则减一条；剩余高度够一行且不会回到曾溢出的条数则加一条。
  useLayoutEffect(() => {
    const box = boxRef.current;
    const table = box?.querySelector("table");
    if (!box || !table) return;
    if (table.getBoundingClientRect().height > box.clientHeight + 1 && size > 2) {
      overflowAt.current = size;
      setSize(size - 1);
      return;
    }
    const tr = table.querySelector("tbody tr");
    const head = table.querySelector("thead");
    if (!tr || !head) return;
    const rowH = tr.getBoundingClientRect().height;
    const spare = box.clientHeight - head.getBoundingClientRect().height - rowH * size;
    if ((!overflowAt.current || !(size + 1 >= overflowAt.current)) && spare >= rowH && size < rows.length) setSize(size + 1);
  }, [size, epoch, page, rows.length, tick]);

  const shown = rows.slice(page * size, page * size + size);
  const open = rows.find((r) => r.filing.id === openId) ?? null;
  const goPage = (p: number) => setPageState({ epoch, page: p });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <section
        data-testid="prop-upper"
        className="flex h-[278px] shrink-0 flex-col rounded-md border border-[#e4ebf5] bg-white px-4 py-2.5 shadow-[0_8px_22px_rgba(30,74,143,0.05)] min-[1440px]:h-[290px] min-[1800px]:h-[320px]"
      >
        <div className="mb-1.5 flex items-center gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17325c]">
            <span className="h-4 w-1 rounded bg-[#2F6FE4]" />
            企业类型—与国家出资企业关系
          </h2>
          {board.covered && board.asOf ? (
            <span data-testid="prop-class-asof" className="ml-auto text-[13px] font-normal text-[#5c6f88]">
              数据截至 {board.asOf}
            </span>
          ) : null}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(280px,0.9fr)_minmax(0,1.25fr)] gap-3">
          <ClassDonut board={board} />
          <ClassTable board={board} />
        </div>
      </section>
      <section className="flex min-h-0 flex-1 flex-col rounded-md border border-[#e4ebf5] bg-white px-4 py-3 shadow-[0_8px_22px_rgba(30,74,143,0.05)]">
        <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold text-[#17325c]">
          <span className="h-4 w-1 rounded bg-[#2F6FE4]" />
          产权登记事项
        </h2>
        <div ref={boxRef} className="min-h-0 flex-1">
          {rows.length === 0 ? (
            <div data-testid="prop-matters-empty" className="flex h-full items-center justify-center text-sm text-[#5b6b85]">
              截至该日没有已发起的产权登记事项
            </div>
          ) : (
            <table
              data-testid="prop-matters"
              className="w-full table-fixed border-separate border-spacing-0 text-[14px] text-[#17325c]"
            >
              <thead>
                <tr className="bg-[#5e6d82] text-white">
                  <th className="w-[12%] px-2 py-2.5 text-center font-medium">企业名称</th>
                  <th className="w-[12%] px-2 py-2.5 text-center font-medium">登记类型</th>
                  <th className="w-[39%] px-3 py-2.5 text-left font-medium">事项内容</th>
                  <th className="w-[9%] px-2 py-2.5 text-center font-medium">流程状态</th>
                  <th className="w-[10%] px-2 py-2.5 text-center font-medium">流程发起日期</th>
                  <th className="w-[10%] px-2 py-2.5 text-center font-medium">流程结束日期</th>
                  <th className="w-[8%] px-2 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <FilingTr key={r.filing.id} row={r} onOpen={() => setOpenId(r.filing.id)} />
                ))}
              </tbody>
            </table>
          )}
        </div>
        {rows.length > 0 && (
          <div className="mt-2 flex items-center justify-end gap-2 text-sm text-[#5c6f88]">
            <span>
              共 {rows.length} 条 · 第 {page + 1}/{pages} 页
            </span>
            <button
              type="button"
              className="rounded border border-[#d5e0ee] px-2 py-1 disabled:opacity-40"
              disabled={page === 0}
              onClick={() => goPage(page - 1)}
            >
              上一页
            </button>
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i}
                type="button"
                className={
                  i === page ? "min-w-7 rounded bg-[#2F6FE4] px-2 py-1 text-white" : "min-w-7 rounded border border-[#d5e0ee] px-2 py-1"
                }
                onClick={() => goPage(i)}
              >
                {i + 1}
              </button>
            ))}
            <button
              type="button"
              className="rounded border border-[#d5e0ee] px-2 py-1 disabled:opacity-40"
              disabled={page >= pages - 1}
              onClick={() => goPage(page + 1)}
            >
              下一页
            </button>
          </div>
        )}
      </section>
      <div className="shrink-0 text-xs text-[#8b97ab]">只读展示 · 金额单位：万元（另注明者除外）</div>
      <Dialog
        open={!!open}
        onOpenChange={(o) => !o && setOpenId(null)}
        className="flex max-h-[calc(100dvh-4rem)] flex-col overflow-hidden bg-white sm:max-w-[680px]"
        data-testid="prop-case-detail"
      >
        {open && <FilingDetail row={open} />}
      </Dialog>
    </div>
  );
}
