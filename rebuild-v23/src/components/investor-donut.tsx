import { fmt } from "@/lib/format";
import type { InvestorMix } from "@/lib/property";

/** 出资人扇区配色：按出资比例从高到低依次取宝蓝、海洋蓝、青绿、冰蓝。 */
export const INVESTOR_COLORS = ["#246BEE", "#6FAEF4", "#0FAAA5", "#A9C9F5", "#E6B325", "#7A4EA3", "#5e6d82"];
const UNCOVERED = "#dfe6ef";

const r2 = (v: number) => Math.round(100 * v) / 100;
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

const RING = { cx: 110, cy: 110, r0: 44, r1: 92 };
const LABEL_R = (RING.r0 + RING.r1) / 2;
const LABEL_FONT = 14;
const LABEL_PAD = 3;

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const DARK_TEXT = "#14305a";
/** 扇区内文字取白色与深蓝中对比度较高者。 */
const labelColor = (fill: string) => {
  const l = luminance(fill);
  return 1.05 / (l + 0.05) >= (l + 0.05) / (luminance(DARK_TEXT) + 0.05) ? "#fff" : DARK_TEXT;
};

const ringLabel = (percent: number) => (Math.abs(percent - 100) < 1e-9 ? "100%" : `${fmt(percent, 1)}%`);

/** 按字形估算文字框，检查其四角与各边中点是否全部落在扇区内（留出内边距）。 */
function labelFits(text: string, a0: number, a1: number, mid: number): boolean {
  const w = [...text].reduce((t, ch) => t + (ch === "." ? 0.3 : ch === "%" ? 0.9 : 0.62), 0) * LABEL_FONT;
  const h = LABEL_FONT * 0.8;
  const x = RING.cx + LABEL_R * Math.cos(mid);
  const y = RING.cy + LABEL_R * Math.sin(mid);
  const full = a1 - a0 >= 2 * Math.PI - 0.001;
  for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
    const px = x + (dx * w) / 2 - RING.cx;
    const py = y + (dy * h) / 2 - RING.cy;
    const r = Math.hypot(px, py);
    if (r < RING.r0 + LABEL_PAD || r > RING.r1 - LABEL_PAD) return false;
    if (full) continue;
    let ang = Math.atan2(py, px);
    while (ang < a0) ang += 2 * Math.PI;
    if (ang > a1) return false;
    if (Math.min(ang - a0, a1 - ang) * r < LABEL_PAD) return false;
  }
  return true;
}

/**
 * 环内标签位置：优先扇区角度中点；圆环左右两侧径向空间不足以横排文字时，在扇区内向两侧逐步偏移寻找能完整容纳的位置。
 * 扇区内任何位置都放不下时返回 null，该比例只在图例中展示。
 */
function labelAngle(text: string, a0: number, a1: number): number | null {
  if (a1 - a0 >= 2 * Math.PI - 0.001) return labelFits(text, a0, a1, -Math.PI / 2) ? -Math.PI / 2 : null;
  const mid = (a0 + a1) / 2;
  const step = Math.PI / 90;
  for (let k = 0; k * step <= (a1 - a0) / 2; k++)
    for (const ang of k === 0 ? [mid] : [mid - k * step, mid + k * step]) if (labelFits(text, a0, a1, ang)) return ang;
  return null;
}

const LAYOUT = {
  page: {
    box: "flex min-h-0 min-w-0 flex-1 items-center justify-center gap-5 min-[1440px]:gap-8 min-[1800px]:gap-12",
    svg: "aspect-square h-[85%] min-h-0 min-w-0 shrink",
    legend:
      "grid shrink-0 grid-cols-[auto_auto_auto] items-center gap-x-2 gap-y-2.5 text-[13px] text-ink-mid min-[1440px]:gap-y-3 min-[1440px]:text-[14px] min-[1800px]:gap-x-2.5 min-[1800px]:gap-y-4 min-[1800px]:text-[16px]",
    dot: "size-2.5 rounded-full min-[1800px]:size-3",
  },
  overview: {
    box: "flex min-h-0 min-w-0 flex-1 items-center justify-center gap-8 min-[1440px]:gap-12 min-[1800px]:gap-16",
    svg: "aspect-square h-[88%] max-h-[196px] min-h-0 min-w-0 shrink min-[1440px]:max-h-[232px] min-[1800px]:max-h-[292px]",
    legend:
      "grid shrink-0 grid-cols-[auto_auto_auto] items-center gap-x-2.5 gap-y-3.5 text-[14px] text-[#34506E] min-[1440px]:gap-y-[18px] min-[1440px]:text-[15px] min-[1800px]:gap-x-3 min-[1800px]:gap-y-6 min-[1800px]:text-[17px]",
    dot: "size-2.5 rounded-[3px] min-[1440px]:size-3 min-[1800px]:size-3.5",
  },
};

/** 出资人构成环形图：产权管理页与综合总览共用，取数、配色、排序与标签规则一致。 */
export function InvestorDonut({
  mix,
  variant = "page",
  testId = "prop-investor",
}: {
  mix: InvestorMix;
  variant?: keyof typeof LAYOUT;
  testId?: string;
}) {
  const L = LAYOUT[variant];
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
    <div data-testid={`${testId}-donut`} className={L.box}>
      <svg viewBox="16 16 188 188" className={L.svg}>
        {state ? (
          <>
            <circle cx="110" cy="110" r="78" fill="none" stroke="#E6EDF5" strokeWidth="28" />
            <text x="110" y="114" textAnchor="middle" className="fill-ink-2 text-[13px]" data-testid={`${testId}-state`}>
              {state}
            </text>
          </>
        ) : (
          <>
            {arcs.map((s) => {
              const full = s.sweep >= 2 * Math.PI - 0.001;
              const text = ringLabel(s.percent);
              const mid = s.key === "__uncovered" ? null : labelAngle(text, s.a0, s.a1);
              return (
                <g key={s.key}>
                  <path d={full ? arcPath(RING.cx, RING.cy, RING.r0, RING.r1, 0, 2 * Math.PI) : arcPath(RING.cx, RING.cy, RING.r0, RING.r1, s.a0, s.a1)} fill={s.color} stroke={full ? undefined : "#fff"} strokeWidth={full ? undefined : 1.5} strokeLinejoin="round" data-full={full ? "1" : "0"} data-investor={s.label}>
                    <title>{`${s.label} ${pct(s.percent)}`}</title>
                  </path>
                  {mid != null && (
                    <text
                      data-testid={`${testId}-label`}
                      x={r2(RING.cx + LABEL_R * Math.cos(mid))}
                      y={r2(RING.cy + LABEL_R * Math.sin(mid))}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={labelColor(s.color)}
                      fontSize={LABEL_FONT}
                      fontFamily="Inter, sans-serif"
                      fontWeight="600"
                      className="pointer-events-none"
                    >
                      {text}
                    </text>
                  )}
                </g>
              );
            })}
          </>
        )}
      </svg>
      {parts.length > 0 && (
        <ul data-testid={`${testId}-legend`} className={L.legend}>
          {parts.map((p) => (
            <li key={p.key} className="col-span-3 grid grid-cols-subgrid items-center">
              <span className={L.dot} style={{ background: p.color }} />
              <span className="truncate" title={p.label}>
                {p.label}
              </span>
              <span className="num pl-4 text-right font-medium text-ink">{pct(p.percent)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
