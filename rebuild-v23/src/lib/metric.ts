import { db } from "@/data";
import { uniq } from "./format";

export const STATUS_TEXT: Record<string, string> = {
  ok: "",
  zero: "",
  no_business: "无该业务",
  not_covered: "该期间数据未覆盖",
  no_statement: "无独立报表",
  no_report: "该范围无对应报表",
  incomplete: "数据不完整",
  unlinked: "尚未建立关联",
  na: "不适宜计算",
};

export interface MetricPart {
  label: string;
  value: number | null;
  unit: string;
}

/** 指标口径附注：口径说明、数据日期、构成与备注。 */
export interface MetricExtra {
  basis?: string;
  dataDate?: string;
  parts?: MetricPart[];
  note?: string;
  statusText?: string;
  sources?: string[];
}

export interface Metric extends MetricExtra {
  value: number | null;
  unit: string;
  status: string;
  sources: string[];
}

export const metricOk = (value: number, unit: string, sources: string[] = [], extra: MetricExtra = {}): Metric => ({
  value,
  unit,
  status: value === 0 ? "zero" : "ok",
  sources: uniq(sources),
  ...extra,
});

export const metricNa = (status: string, unit: string, text?: string, extra: MetricExtra = {}): Metric => ({
  value: null,
  unit,
  status,
  statusText: text ?? STATUS_TEXT[status],
  sources: [],
  ...extra,
});

/** 汇率：取当日，否则取不晚于该日的最近一日，再否则取最早一条。 */
export function fxRate(ccy: string, date: string): number {
  if (ccy === "CNY") return 1;
  const exact = db.fx.find((r) => r.ccy === ccy && r.date === date);
  if (exact) return exact.rate;
  const prior = db.fx.filter((r) => r.ccy === ccy && r.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return prior?.rate ?? db.fx.filter((r) => r.ccy === ccy).sort((a, b) => (a.date < b.date ? -1 : 1))[0].rate;
}

/** 交易折算汇率：同月第一条汇率，否则按 fxRate。 */
export function fxMonthRate(ccy: string, date: string): number {
  if (ccy === "CNY") return 1;
  const month = date.slice(0, 7);
  return db.fx.find((r) => r.ccy === ccy && r.date.slice(0, 7) === month)?.rate ?? fxRate(ccy, date);
}

/** 截至 date 的汇率；没有不晚于该日的汇率时返回 null（不回退到未来汇率）。 */
export function fxRateAsOf(ccy: string, date: string): { rate: number; rateDate: string } | null {
  if (ccy === "CNY") return { rate: 1, rateDate: date };
  const exact = db.fx.find((r) => r.ccy === ccy && r.date === date);
  if (exact) return { rate: exact.rate, rateDate: exact.date };
  const prior = db.fx.filter((r) => r.ccy === ccy && r.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return prior ? { rate: prior.rate, rateDate: prior.date } : null;
}
