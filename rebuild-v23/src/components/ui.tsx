"use client";

import { ChevronLeft, ChevronRight, ChevronsUpDown, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { fmt, fmtPct, fmtUnit, fmtWan } from "@/lib/format";

export function Segmented<T extends string>({
  value,
  onChange,
  items,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string }[];
  size?: "sm" | "md";
}) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-lg bg-[#e7f1fb] p-1">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          aria-selected={it.value === value}
          onClick={() => onChange(it.value)}
          className={cn(
            "rounded-md px-3 font-medium whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none",
            size === "sm" ? "py-1 text-sm" : "py-1.5 text-[0.95rem]",
            it.value === value
              ? "bg-white font-semibold text-[#2F6FE4] shadow-sm"
              : "text-[#5c6f88] hover:text-[#17325c]",
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="flex min-h-24 items-center justify-center rounded-md border border-dashed border-[#cfd9e8] bg-[#f7f9fc] px-4 py-6 text-center text-[#5b6b85]">
      {text}
    </div>
  );
}

export function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#b9cdee] bg-[#eef4fd] py-0.5 pr-1 pl-3 text-sm text-[#163a73]">
      {label}
      <button aria-label="清除筛选" onClick={onClear} className="rounded-full p-0.5 hover:bg-[#d9e6fa]">
        <X className="size-3.5" />
      </button>
    </span>
  );
}

export function StatusTag({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center rounded border border-[#cfd9e8] bg-[#f3f6fb] px-2 py-0.5 text-sm text-[#4b5b78]">
      {text}
    </span>
  );
}

/** 指标数值：无值时显示状态标签 */
export function MetricValue({
  m,
  size = "lg",
  compact = true,
}: {
  m: { value: number | null; unit: string; statusText?: string };
  size?: "xl" | "lg" | "md" | "sm";
  compact?: boolean;
}) {
  if (m.value == null) return <StatusTag text={m.statusText ?? "—"} />;
  return (
    <span className="num inline-flex items-baseline gap-1">
      <span
        className={cn(
          "tracking-tight text-[#17325c]",
          { xl: "text-[2.1rem]", lg: "text-[1.75rem]", md: "text-xl", sm: "text-base" }[size],
        )}
        style={{ fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", fontWeight: 500 }}
      >
        {fmtUnit(m.value, m.unit, compact)}
      </span>
      <span className="text-[13px] font-normal whitespace-nowrap text-[#6a7891]">{m.unit}</span>
    </span>
  );
}

export function DescList({ items, cols = 3 }: { items: [string, ReactNode][]; cols?: 2 | 3 | 4 }) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-2.5",
        cols === 2 ? "grid-cols-1 sm:grid-cols-2" : cols === 4 ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2 lg:grid-cols-3",
      )}
    >
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-sm text-[#5b6b85]">{k}</dt>
          <dd className="text-[0.98rem] break-words text-[#13233f]">{v ?? <span className="text-[#8a97ad]">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 带标题栏的卡片 */
export function Card({
  title,
  extra,
  children,
  className,
  bodyClass,
  id,
  compact = false,
}: {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
  id?: string;
  compact?: boolean;
}) {
  return (
    <section
      id={id}
      className={cn("rounded-2xl border border-[#d5e4f5] bg-white shadow-[0_8px_28px_rgba(31,78,140,0.06)]", className)}
    >
      {(title || extra) && (
        <header
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 border-b border-[#e6ecf5] px-4",
            compact ? "min-h-0 py-2" : "min-h-12 py-2.5",
          )}
        >
          <h2 className={cn("flex items-center gap-2 font-semibold text-[#17325c]", compact ? "text-[16px]" : "text-[17px]")}>
            {typeof title === "string" ? <span className="h-4 w-1 rounded-full bg-[#2F6FE4]" /> : null}
            {title}
          </h2>
          {extra && <div className="flex flex-wrap items-center gap-2">{extra}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClass)}>{children}</div>
    </section>
  );
}

export interface DataColumn {
  key: string;
  label: ReactNode;
  align?: "left" | "right" | "center";
  kind?: "wan" | "pct" | "times" | "num";
}

export interface DataRow<O> {
  id: string;
  cells: Record<string, string | number | null | undefined>;
  open?: O;
}

function dataCell(v: string | number | null | undefined, kind?: DataColumn["kind"]) {
  if (v == null || v === "") return <span className="text-[#8a97ad]">—</span>;
  if (typeof v === "string") return v;
  if (kind === "wan") return <span className="num">{fmtWan(v)}</span>;
  if (kind === "pct") return <span className="num">{fmtPct(v)}</span>;
  if (kind === "times") return <span className="num">{fmt(v, 2)}</span>;
  return <span className="num">{fmt(v, Number.isInteger(v) ? 0 : 2)}</span>;
}

/** 下钻数据表：可排序、分页，点击有下钻对象的行时回调。 */
export function DataTable<O>({
  columns,
  rows,
  pageSize = 10,
  onOpen,
  dense,
  emptyText = "无该业务",
  selectedId,
  sortable = true,
  footer,
}: {
  columns: DataColumn[];
  rows: DataRow<O>[];
  pageSize?: number;
  onOpen?: (open: O, row: DataRow<O>) => void;
  dense?: boolean;
  emptyText?: string;
  selectedId?: string;
  sortable?: boolean;
  footer?: Record<string, string | number | null | undefined>;
}) {
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const sorted = useMemo(
    () =>
      sort
        ? [...rows].sort((a, b) => {
            const x = a.cells[sort.key];
            const y = b.cells[sort.key];
            if (x == null) return 1;
            if (y == null) return -1;
            return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
          })
        : rows,
    [rows, sort],
  );
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const view = sorted.slice(cur * pageSize, cur * pageSize + pageSize);
  const align = (a?: DataColumn["align"]) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");
  return (
    <div className="min-w-0">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-max border-collapse text-[15px]">
          <thead>
            <tr className="bg-[#f3f6fb] text-[#3e4f6d]">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={cn("border-b border-[#dfe6ef] px-3 font-medium whitespace-nowrap", dense ? "py-1.5" : "py-2", align(c.align))}
                >
                  {sortable ? (
                    <button
                      className="inline-flex items-center gap-1 hover:text-[#102f5b]"
                      onClick={() =>
                        setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }))
                      }
                    >
                      {c.label}
                      <ChevronsUpDown className="size-3 opacity-40" />
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-6 text-center text-[#6a7891]">
                  {emptyText}
                </td>
              </tr>
            )}
            {view.map((r) => {
              const open = r.open;
              return (
                <tr
                  key={r.id}
                  onClick={open && onOpen ? () => onOpen(open, r) : undefined}
                  className={cn(
                    "border-b border-[#eef2f8]",
                    open && "cursor-pointer hover:bg-[#f2f7ff]",
                    selectedId === r.id && "bg-[#eaf2ff]",
                  )}
                >
                  {columns.map((c, i) => (
                    <td
                      key={c.key}
                      className={cn("px-3", dense ? "py-1.5" : "py-2", align(c.align), i === 0 && open && "text-[#2457a7]")}
                    >
                      {dataCell(r.cells[c.key], c.kind)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {footer && (
            <tfoot>
              <tr className="bg-[#f7f9fc] font-medium">
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 py-2", c.align === "right" ? "text-right" : "text-left")}>
                    {footer[c.key] != null ? dataCell(footer[c.key], c.kind) : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {sorted.length > pageSize && (
        <div className="mt-2 flex items-center justify-end gap-2 text-sm text-[#4b5b78]">
          <span>
            共 {sorted.length} 条 · 第 {cur + 1}/{pages} 页
          </span>
          <button aria-label="上一页" className="rounded border px-1.5 py-0.5 disabled:opacity-40" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
            <ChevronLeft className="size-4" />
          </button>
          <button
            aria-label="下一页"
            className="rounded border px-1.5 py-0.5 disabled:opacity-40"
            disabled={cur >= pages - 1}
            onClick={() => setPage(cur + 1)}
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export interface SortColumn {
  key: string;
  label: ReactNode;
  width?: string;
  align?: "left" | "right";
}

export interface SortRow {
  id: string;
  testId?: string;
  cells: Record<string, ReactNode>;
  sort: Record<string, string | number | null | undefined>;
  onClick?: () => void;
}

const MUTED = new Set(["未取得", "—", "不计算", "未提供"]);

/** 固定列宽的排序分页表 */
export function SortTable({
  columns,
  rows,
  pageSize = 8,
  resetKey,
  emptyText = "无该业务",
  testId,
  dense = false,
  sortable = true,
  headerWrap = false,
  headClassName = "bg-[#f3f6fb] text-[#3e4f6d]",
  pagerTestId,
}: {
  columns: SortColumn[];
  rows: SortRow[];
  pageSize?: number;
  resetKey?: string;
  emptyText?: string;
  testId?: string;
  dense?: boolean;
  sortable?: boolean;
  headerWrap?: boolean;
  headClassName?: string;
  pagerTestId?: string;
}) {
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  useEffect(() => {
    setPage(0);
    setSort(null);
  }, [resetKey]);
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
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const view = sorted.slice(cur * pageSize, cur * pageSize + pageSize);
  return (
    <div data-testid={testId} className="min-w-0">
      <table className="w-full table-fixed border-collapse text-[15px]">
        <colgroup>
          {columns.map((c) => (
            <col key={c.key} style={c.width ? { width: c.width } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr className={headClassName}>
            {columns.map((c) => (
              <th
                key={c.key}
                className={cn(
                  "border-b border-[#dfe6ef] px-1.5 align-bottom font-medium whitespace-normal",
                  dense ? "py-1" : "py-1.5",
                  headerWrap && "leading-snug",
                  c.align === "right" ? "text-right" : "text-left",
                )}
              >
                {sortable ? (
                  <button
                    type="button"
                    className={cn(
                      "inline-flex max-w-full items-start gap-1 text-left hover:text-[#102f5b]",
                      headerWrap && "w-full min-w-0",
                      c.align === "right" && "ml-auto flex-row-reverse text-right",
                    )}
                    onClick={() => {
                      setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }));
                      setPage(0);
                    }}
                  >
                    <span className={cn("break-words", headerWrap && "min-w-0")}>{c.label}</span>
                    <ChevronsUpDown className="mt-0.5 size-3 shrink-0 opacity-40" />
                  </button>
                ) : (
                  <span className={cn("block break-words", headerWrap && "min-w-0")}>{c.label}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-[#6a7891]">
                {emptyText}
              </td>
            </tr>
          )}
          {view.map((r) => (
            <tr
              key={r.id}
              data-testid={r.testId}
              className={cn("border-b border-[#eef2f8]", r.onClick && "cursor-pointer hover:bg-[#f5f8fd]")}
              onClick={r.onClick}
            >
              {columns.map((c) => {
                const v = r.cells[c.key];
                return (
                  <td
                    key={c.key}
                    className={cn(
                      "px-1.5 align-middle break-words whitespace-normal",
                      dense ? "py-1.5" : "py-2",
                      c.align === "right" ? "num text-right" : "text-left",
                      typeof v === "string" && MUTED.has(v) && "text-[#8a97ad]",
                    )}
                  >
                    {v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length > pageSize && (
        <div className="mt-2 flex items-center justify-end gap-2 text-sm text-[#4b5b78]" data-testid={pagerTestId}>
          <span>
            共 {sorted.length} 条 · 第 {cur + 1}/{pages} 页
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

export interface DataBlock<O> {
  title: string;
  columns: DataColumn[];
  rows: DataRow<O>[];
  footer?: Record<string, string | number | null | undefined>;
  note?: string;
}

export function BlockTable<O>({ b, onOpen }: { b: DataBlock<O>; onOpen?: (open: O, row: DataRow<O>) => void }) {
  return (
    <div className="space-y-2">
      <h4 className="text-[0.98rem] font-semibold text-[#102f5b]">{b.title}</h4>
      <DataTable columns={b.columns} rows={b.rows} footer={b.footer} onOpen={onOpen} dense />
      {b.note && <p className="text-sm text-[#5b6b85]">{b.note}</p>}
    </div>
  );
}
