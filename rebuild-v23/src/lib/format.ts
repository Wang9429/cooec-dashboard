/** 千分位、固定小数位；空值显示“—”。 */
export function fmt(v: number | null | undefined, digits = 2): string {
  if (v == null || Number.isNaN(v)) return "—";
  return v.toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** 万元金额：默认两位小数；compact 时一万以上取整。 */
export function fmtWan(v: number | null | undefined, compact = false): string {
  if (v == null) return "—";
  return fmt(v, compact && Math.abs(v) >= 1e4 ? 0 : 2);
}

/** 按单位格式化指标值：比率与倍数两位小数，万元按 fmtWan，其余取整。 */
export function fmtUnit(v: number | null | undefined, unit: string, compact = true): string {
  if (v == null) return "—";
  if (unit === "%" || unit === "倍") return fmt(v, 2);
  if (unit === "万元" || unit === "万美元") return fmtWan(v, compact);
  if (unit === "百分点" || unit === "次") return fmt(v, 2);
  return fmt(v, 0);
}

export const fmtPct = (v: number | null | undefined, digits = 2) => (v == null ? "—" : `${fmt(v, digits)}%`);

/** 带正负号的金额（负号用全角减号）。 */
export const fmtSigned = (v: number, digits = 2) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), digits)}`;

/** 元 → 万元 */
export const toWan = (v: number) => v / 1e4;

export const sum = <T,>(rows: T[], pick: (r: T) => number) => rows.reduce((s, r) => s + pick(r), 0);
export const uniq = <T,>(rows: T[]) => [...new Set(rows)];
