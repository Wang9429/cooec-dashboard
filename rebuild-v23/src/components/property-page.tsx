"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { fmt } from "@/lib/format";
import { orgDisplayName } from "@/lib/org";
import { classBoard, filingRows, investorMix, paginate, type ClassBoard, type FilingRow, type InvestorMix } from "@/lib/property";
import { useScope } from "@/lib/scope";

/** 出资人扇区配色：按出资比例从高到低依次取色，以页面主色蓝为首。 */
const INVESTOR_COLORS = ["#2F6FE4", "#62A0F5", "#1AA6A0", "#A8C4EE", "#E6B325", "#7A4EA3", "#5e6d82"];
const UNCOVERED = "#dfe6ef";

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

function InvestorDonut({ mix }: { mix: InvestorMix }) {
  const parts =
    mix.kind === "ok"
      ? [
          ...mix.rows.map((r, i) => ({ key: r.name, label: r.name, percent: r.percent, color: INVESTOR_COLORS[i % INVESTOR_COLORS.length] })),
          ...(mix.complete ? [] : [{ key: "__uncovered", label: "未取得出资人信息", percent: Math.max(0, 100 - mix.covered), color: UNCOVERED }]),
        ]
      : [];
  let a = -Math.PI / 2;
  const arcs = parts
    .filter((p) => p.percent > 0)
    .map((p) => {
      const sweep = (Math.min(p.percent, 100) / 100) * Math.PI * 2;
      const out = { ...p, a0: a, a1: a + sweep, sweep };
      a += sweep;
      return out;
    });
  const state = mix.kind === "na" ? "不适用" : mix.kind === "missing" ? "暂无出资人信息" : null;
  return (
    <div data-testid="prop-investor-donut" className="flex min-h-0 min-w-0 flex-1 items-center gap-4">
      <svg
        viewBox="-18 -18 256 256"
        className="h-[188px] w-[188px] shrink-0 overflow-visible min-[1440px]:h-[214px] min-[1440px]:w-[214px]"
      >
        {state ? (
          <>
            <circle cx="110" cy="110" r="78" fill="none" stroke="#e6edf6" strokeWidth="28" />
            <text x="110" y="114" textAnchor="middle" className="fill-[#5b6b85] text-[13px]" data-testid="prop-investor-state">
              {state}
            </text>
          </>
        ) : (
          <>
            {arcs.map((s) => {
              const full = s.sweep >= 2 * Math.PI - 0.001;
              return (
                <g key={s.key}>
                  <path d={arcPath(110, 110, 52, 92, s.a0, s.a1)} fill={s.color} data-full={full ? "1" : "0"} data-investor={s.label}>
                    <title>{`${s.label} ${pct(s.percent)}`}</title>
                  </path>
                </g>
              );
            })}
            <text x="110" y="116" textAnchor="middle" className="fill-[#3e4f6d] text-[15px] font-medium" data-testid="prop-investor-center">
              出资构成
            </text>
          </>
        )}
      </svg>
      {parts.length > 0 && (
        <ul data-testid="prop-investor-legend" className="min-w-0 flex-1 space-y-1.5 text-[13px] text-[#3e4f6d]">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="truncate" title={p.label}>
                {p.label}
              </span>
              <span className="num ml-auto pl-2 text-[#17325c]">{pct(p.percent)}</span>
            </li>
          ))}
        </ul>
      )}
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
          <th className="w-[5rem] px-2 py-1 text-center font-medium">户数占比</th>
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

const UPPER_CARD =
  "flex min-h-0 min-w-0 flex-col rounded-md border border-[#e4ebf5] bg-white px-4 py-2.5 shadow-[0_8px_22px_rgba(30,74,143,0.05)]";

const MATTER_HEAD = (
  <thead>
    <tr className="bg-[#5e6d82] text-white">
      <th className="w-[16%] px-2 py-2.5 text-center font-medium">企业名称</th>
      <th className="w-[15%] px-2 py-2.5 text-center font-medium">登记类型</th>
      <th className="w-[57%] px-3 py-2.5 text-left font-medium">事项内容</th>
      <th className="w-[12%] px-2 py-2.5 text-center font-medium">流程状态</th>
    </tr>
  </thead>
);
const MATTER_TABLE = "w-full table-fixed border-separate border-spacing-0 text-[14px] text-[#17325c]";

/** 事项内容按申请原文完整展示，长文本在单元格内换行。 */
function FilingTr({ row }: { row: FilingRow }) {
  return (
    <tr className="border-b border-[#eef2f7] align-top odd:bg-[#f8fbfe]">
      <td className="px-2 py-3 text-center">{orgDisplayName(row.filing.orgId)}</td>
      <td className="px-2 py-3 text-center">{row.filing.type}</td>
      <td className="px-3 py-3 text-left leading-6 break-words whitespace-pre-wrap" data-testid="prop-matter-text">
        {row.filing.description}
      </td>
      <td className="px-2 py-3 text-center">
        <span className={`inline-flex rounded px-2 py-0.5 text-[13px] ${STATUS_STYLE[row.status] ?? ""}`}>{row.status}</span>
      </td>
    </tr>
  );
}

export function PropertyPage() {
  const { scope } = useScope();
  const board = classBoard(scope.orgId, scope.asOf);
  const mix = investorMix(scope.orgId, scope.asOf);
  const rows = filingRows(scope.orgId, scope.asOf);
  const epoch = `${scope.orgId}|${scope.asOf}`;
  const [pageState, setPageState] = useState({ epoch: "", page: 0 });
  const wanted = pageState.epoch === epoch ? pageState.page : 0;
  const boxRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLTableElement>(null);
  const [starts, setStarts] = useState<number[]>([0]);
  const pages = starts.length;
  const page = Math.min(wanted, pages - 1);

  // 每条事项的行高随原文长度不同：在隐藏的同宽表格中量出全部行高，按卡片可用高度依次排入各页。
  // 卡片尺寸或行高变化（窗口缩放、字体加载）时重排。
  useLayoutEffect(() => {
    const box = boxRef.current;
    const m = measureRef.current;
    if (!box || !m) {
      setStarts([0]);
      return;
    }
    const calc = () => {
      const head = m.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      const heights = [...m.querySelectorAll("tbody tr")].map((tr) => tr.getBoundingClientRect().height);
      const next = paginate(heights, box.clientHeight - head);
      setStarts((prev) => (prev.join() === next.join() ? prev : next));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(box);
    ro.observe(m);
    return () => ro.disconnect();
  }, [epoch, rows.length]);

  const shown = rows.slice(starts[page] ?? 0, starts[page + 1] ?? rows.length);
  const goPage = (p: number) => setPageState({ epoch, page: p });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div
        data-testid="prop-upper"
        className="grid h-[278px] shrink-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 min-[1440px]:h-[290px] min-[1800px]:h-[320px]"
      >
        <section data-testid="prop-investors" className={UPPER_CARD}>
          <div className="mb-1.5 flex items-center gap-2">
            <h2 className="flex shrink-0 items-center gap-2 text-[15px] font-semibold text-[#17325c]">
              <span className="h-4 w-1 rounded bg-[#2F6FE4]" />
              出资人构成
            </h2>
            {mix.kind !== "na" ? (
              <span data-testid="prop-investor-subject" className="ml-auto truncate text-[13px] font-normal text-[#5c6f88]">
                {mix.entityName}
                {mix.kind === "ok" ? ` · 数据截至 ${mix.asOf}` : ""}
              </span>
            ) : null}
          </div>
          <InvestorDonut mix={mix} />
        </section>
        <section data-testid="prop-class-card" className={UPPER_CARD}>
          <div className="mb-1.5 flex items-center gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17325c]">
              <span className="h-4 w-1 rounded bg-[#2F6FE4]" />
              企业类型——与国家出资企业关系
            </h2>
            {board.covered && board.asOf ? (
              <span data-testid="prop-class-asof" className="ml-auto text-[13px] font-normal text-[#5c6f88]">
                数据截至 {board.asOf}
              </span>
            ) : null}
          </div>
          <div className="min-h-0 flex-1">
            <ClassTable board={board} />
          </div>
        </section>
      </div>
      <section className="flex min-h-0 flex-1 flex-col rounded-md border border-[#e4ebf5] bg-white px-4 py-3 shadow-[0_8px_22px_rgba(30,74,143,0.05)]">
        <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold text-[#17325c]">
          <span className="h-4 w-1 rounded bg-[#2F6FE4]" />
          产权登记事项
        </h2>
        <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden">
          {rows.length === 0 ? (
            <div data-testid="prop-matters-empty" className="flex h-full items-center justify-center text-sm text-[#5b6b85]">
              截至该日没有已发起的产权登记事项
            </div>
          ) : (
            <>
              <table data-testid="prop-matters" className={MATTER_TABLE}>
                {MATTER_HEAD}
                <tbody>
                  {shown.map((r) => (
                    <FilingTr key={r.filing.id} row={r} />
                  ))}
                </tbody>
              </table>
              <table ref={measureRef} aria-hidden className={`${MATTER_TABLE} pointer-events-none invisible absolute inset-x-0 top-0`}>
                {MATTER_HEAD}
                <tbody>
                  {rows.map((r) => (
                    <FilingTr key={r.filing.id} row={r} />
                  ))}
                </tbody>
              </table>
            </>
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
    </div>
  );
}
