"use client";

import { Fragment, useState } from "react";
import { fmt, fmtWan, toWan } from "@/lib/format";
import type { Bucket, Dim } from "@/lib/funds";

const PALETTE = ["#2563EB", "#0EA5A0", "#7DA8F5", "#2BB5AE", "#A9C8FA", "#4F6FE0"];
const FIXED: Record<string, string> = {
  商业银行: "#2563EB",
  财务公司: "#0EA5A0",
  境内: "#2563EB",
  境外: "#0EA5A0",
  未提供: "#A9C8FA",
  未分类: "#A9C8FA",
  一般户: "#2563EB",
  基本户: "#0EA5A0",
  专户: "#7DA8F5",
  中资行: "#2563EB",
  外资行: "#0EA5A0",
  新加坡: "#2563EB",
  英国: "#0EA5A0",
  "人民币 CNY": "#2563EB",
  "美元 USD": "#0EA5A0",
  "欧元 EUR": "#7DA8F5",
  人民币: "#2563EB",
  美元: "#0EA5A0",
  加元: "#7DA8F5",
  其他: "#A9C8FA",
};

export function bucketColor(key: string): string {
  const c = FIXED[key];
  if (c) return c;
  let h = 0;
  for (const ch of key) h = (31 * h + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

const countText = (b: Bucket, dim: Dim) => (dim === "ccy" ? `${b.lines}条` : `${b.accounts}户`);
const countLong = (b: Bucket, dim: Dim) => (dim === "ccy" ? `${b.lines} 条币种余额记录` : `${b.accounts} 个账户`);
const wanOf = (v: number | null) => toWan(v ?? 0);

function axis(max: number) {
  if (!(max > 0)) return { top: 1, marks: [0] };
  const raw = max / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  const r = raw / p;
  const step = (r >= 7.5 ? 10 : r >= 3.5 ? 5 : r >= 1.5 ? 2 : 1) * p;
  const top = Math.ceil((1.001 * max) / step) * step;
  const marks: number[] = [];
  for (let v = 0; v <= top + 0.001 * step; v += step) marks.push(Math.round(100 * v) / 100);
  return { top, marks };
}

function Tip({ b, dim, className, style }: { b: Bucket; dim: Dim; className: string; style?: React.CSSProperties }) {
  return (
    <div role="tooltip" className={className} style={style}>
      <div>{b.key}</div>
      <div>折人民币余额 {fmtWan(wanOf(b.balance))} 万元</div>
      <div>
        {b.share == null ? "" : `占比 ${fmt(b.share, 1)}% · `}
        {countLong(b, dim)}
      </div>
    </div>
  );
}

interface ChartProps {
  items: Bucket[];
  dim: Dim;
  selected: string;
  onPick: (key: string) => void;
}

/** 分类多于 4 个时用横向条形图 */
export function BarDist({ items, dim, selected, onPick }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const { top, marks } = axis(Math.max(...items.map((b) => wanOf(b.balance)), 0));
  const tip = hover == null ? null : items[hover];
  return (
    <div data-testid="fund-dist" className="relative mb-0.5" onMouseLeave={() => setHover(null)}>
      <div className="grid items-center gap-x-2.5 gap-y-2.5" style={{ gridTemplateColumns: "max-content minmax(0,1fr)" }}>
        {items.map((b, i) => {
          const pct = top <= 0 ? 0 : Math.round((wanOf(b.balance) / top) * 1e4) / 100;
          const label = `${b.share == null ? "" : `${fmt(b.share, 1)}% · `}${countText(b, dim)}`;
          const on = b.key === selected;
          const dim2 = !!selected && !on;
          return (
            <Fragment key={b.key}>
              <button
                type="button"
                className="text-left text-[12px] leading-4 font-normal whitespace-nowrap text-ink focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
                onClick={() => onPick(b.key)}
              >
                {b.key}
              </button>
              <button
                type="button"
                aria-pressed={on}
                className="relative h-3.5 overflow-visible focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
                style={{ marginRight: 116 }}
                onClick={() => onPick(b.key)}
                onMouseEnter={() => setHover(i)}
              >
                <span
                  className="absolute inset-y-0 left-0 rounded-[2px]"
                  style={{
                    width: `${b.balance != null && b.balance > 0 ? pct : 0}%`,
                    background: bucketColor(b.key),
                    opacity: dim2 ? 0.35 : 1,
                  }}
                />
                <span
                  className="absolute top-1/2 -translate-y-1/2 pl-2 text-[12px] leading-none whitespace-nowrap text-ink"
                  style={{ left: `${pct}%` }}
                >
                  {label}
                </span>
              </button>
            </Fragment>
          );
        })}
        <span />
        <div className="relative mt-0.5 h-4" style={{ marginRight: 116 }} aria-hidden="true">
          {marks.map((m, i) => (
            <span
              key={m}
              className={`absolute top-0 text-[12px] leading-4 whitespace-nowrap text-ink ${i === 0 ? "" : i === marks.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: `${top ? (m / top) * 100 : 0}%` }}
            >
              {fmt(m, 0)}
            </span>
          ))}
          <span className="absolute top-0 left-full ml-2 text-[12px] leading-4 font-normal whitespace-nowrap text-ink-2">
            万元
          </span>
        </div>
      </div>
      {tip && (
        <Tip
          b={tip}
          dim={dim}
          className="pointer-events-none absolute z-10 rounded-lg border border-line bg-white px-3 py-2 text-[12px] leading-5 text-ink shadow-[0_6px_20px_rgba(16,45,80,0.12)]"
          style={{ top: (hover ?? 0) * 24, left: 120 }}
        />
      )}
    </div>
  );
}

const r2 = (v: number) => Math.round(100 * v) / 100;

function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const sweep = a1 - a0;
  if (sweep >= 2 * Math.PI - 1e-4) {
    const mid = a0 + Math.PI;
    return `${arc(cx, cy, r0, r1, a0, mid)} ${arc(cx, cy, r0, r1, mid, a0 + 2 * Math.PI - 1e-4)}`;
  }
  const large = sweep > Math.PI ? 1 : 0;
  const pt = (r: number, a: number) => [r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))];
  const [x0, y0] = pt(r1, a0);
  const [x1, y1] = pt(r1, a1);
  const [x2, y2] = pt(r0, a1);
  const [x3, y3] = pt(r0, a0);
  return `M ${x0} ${y0} A ${r1} ${r1} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`;
}

/** 分类不多于 4 个时用环形图 */
export function RingDist({ items, dim, selected, onPick }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const total = items.reduce((s, b) => s + Math.max(b.balance ?? 0, 0), 0);
  let angle = -Math.PI / 2;
  const arcs = items.map((b, i) => {
    const sweep = total > 0 ? (Math.max(b.balance ?? 0, 0) / total) * Math.PI * 2 : 0;
    const a = { ...b, i, a0: angle, a1: angle + sweep, sweep };
    angle += sweep;
    return a;
  });
  const tip = hover == null ? null : items[hover];
  const known = items.filter((b) => b.balance != null);
  const allZero = known.length > 0 && known.every((b) => b.balance === 0);
  return (
    <div data-testid="fund-dist" className="relative" onMouseLeave={() => setHover(null)}>
      <svg
        viewBox="0 0 220 220"
        className="mx-auto h-[164px] w-[164px] max-w-full min-[1440px]:h-[220px] min-[1440px]:w-[220px] min-[1800px]:h-[320px] min-[1800px]:w-[320px]"
      >
        {arcs.map((a) => {
          if (a.balance == null || a.balance <= 0 || a.sweep <= 0.001) return null;
          const full = a.sweep >= 2 * Math.PI - 0.001;
          const mid = full ? -Math.PI / 2 : (a.a0 + a.a1) / 2;
          const on = a.key === selected;
          return (
            <g key={a.key} data-key={a.key}>
              <path
                d={arc(110, 110, 58, 96, a.a0, full ? a.a0 + 2 * Math.PI : a.a1)}
                fill={bucketColor(a.key)}
                opacity={selected && !on ? 0.35 : 1}
                data-full={full ? "1" : "0"}
                className="cursor-pointer"
                onClick={() => onPick(a.key)}
                onMouseEnter={() => setHover(a.i)}
              />
              {a.share != null && a.share >= 8 ? (
                <text
                  x={r2(110 + 78 * Math.cos(mid))}
                  y={r2(110 + 78 * Math.sin(mid))}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#fff"
                  fontSize="12"
                  fontFamily="Inter, sans-serif"
                  className="pointer-events-none"
                >
                  {fmt(a.share, 1)}%
                </text>
              ) : null}
            </g>
          );
        })}
        <text
          data-testid="fund-dist-center"
          x="110"
          y={allZero ? 114 : 104}
          textAnchor="middle"
          fill="#162F4D"
          fontSize={dim !== "bankNature" || allZero ? 15 : 13}
          fontWeight="600"
        >
          {allZero ? "零余额" : dim === "bankNature" ? "银行账户余额" : "余额分布"}
        </text>
        {allZero ? null : (
          <text x="110" y="124" textAnchor="middle" fill="#526983" fontSize="12">
            折人民币
          </text>
        )}
      </svg>
      <ul className="mt-1 space-y-1.5">
        {items.map((b, i) => {
          const on = b.key === selected;
          return (
            <li key={b.key}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(b.key)}
                onMouseEnter={() => setHover(i)}
                className={`flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left text-[13px] text-ink focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none ${on ? "bg-brand-50" : ""}`}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: bucketColor(b.key) }} />
                <span className="min-w-0 flex-1 truncate" title={b.key}>
                  {b.key}
                </span>
                <span className="num shrink-0 text-ink-mid">
                  {b.share == null ? "—" : `${fmt(b.share, 1)}%`} · {countText(b, dim)}
                </span>
                <span className="num shrink-0 text-ink">{fmtWan(wanOf(b.balance))} 万元</span>
              </button>
            </li>
          );
        })}
      </ul>
      {tip && (
        <Tip
          b={tip}
          dim={dim}
          className="pointer-events-none absolute top-2 left-2 z-10 rounded-lg border border-line bg-white px-3 py-2 text-[12px] leading-5 text-ink shadow-[0_6px_20px_rgba(16,45,80,0.12)]"
        />
      )}
    </div>
  );
}
