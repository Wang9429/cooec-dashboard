"use client";

import { BarChart, LineChart, PieChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { LabelLayout, LegacyGridContainLabel } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { fmt } from "@/lib/format";

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkAreaComponent,
  LabelLayout,
  LegacyGridContainLabel,
  CanvasRenderer,
]);

export const CHART_COLORS = ["#2563EB", "#0EA5A0", "#7DA8F5", "#2BB5AE", "#A9C8FA", "#4F6FE0", "#9DCFD0", "#1E40AF"];

const AXIS = {
  axisLine: { lineStyle: { color: "#D3DFEC" } },
  axisLabel: { color: "#526983", fontSize: 14 },
  splitLine: { lineStyle: { color: "#EDF2F8" } },
};

const FONT = '"PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", "WenQuanYi Micro Hei", system-ui, sans-serif';

const TOOLTIP = {
  backgroundColor: "#fff",
  borderColor: "#E2EAF3",
  borderWidth: 1,
  padding: [8, 12],
  textStyle: { color: "#162F4D", fontSize: 13 },
  extraCssText: "border-radius:8px;box-shadow:0 6px 20px rgba(16,45,80,0.12);",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Option = Record<string, any>;
export type ChartClick = { dataIndex: number; name: string; componentType?: string; value?: unknown };

const axisFormatter = (unit: string) => (v: number) =>
  unit === "%" ? `${fmt(v, 1)}%` : unit === "倍" ? fmt(v, 2) : Math.abs(v) >= 1e4 ? `${fmt(v / 1e4, 1)}亿` : fmt(v, 0);

export function EChart({
  option,
  height = 280,
  onClick,
  className,
}: {
  option: Option;
  height?: number;
  onClick?: (e: ChartClick) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const click = useRef(onClick);
  useEffect(() => {
    click.current = onClick;
  }, [onClick]);
  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: "canvas" });
    chart.current = c;
    c.on("click", (e: any) => {
      click.current?.(e.componentType === "yAxis" || e.componentType === "xAxis" ? { ...e, name: String(e.value) } : e);
    });
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.dispose();
    };
  }, []);
  useEffect(() => {
    const tooltip = option.tooltip ? { ...TOOLTIP, ...option.tooltip } : undefined;
    chart.current?.setOption(
      { color: CHART_COLORS, textStyle: { fontFamily: FONT }, animationDuration: 300, ...option, ...(tooltip ? { tooltip } : {}) },
      true,
    );
  }, [option]);
  return <div ref={el} className={className} style={{ height, width: "100%", cursor: onClick ? "pointer" : undefined }} />;
}

export interface HBarOpts {
  integer?: boolean;
  consistentMoney?: boolean;
  labelDigits?: number;
  missingText?: string;
  valueAxisName?: string;
  splitNumber?: number;
  hideOverlap?: boolean;
  labelWidth?: number;
  labelOverflow?: string;
  highlightIndex?: number;
}

/** 横向条形图 */
export function hbarOption(
  items: { name: string; values: (number | null)[] }[],
  series: string[],
  unit: string,
  stacked = false,
  o?: HBarOpts,
): Option {
  const tick = o?.integer
    ? (v: number) => fmt(v, 0)
    : o?.consistentMoney && unit === "万元"
      ? (v: number) => fmt(v, Math.abs(v) >= 100 ? 0 : 2)
      : axisFormatter(unit);
  const label = o?.labelDigits != null ? (v: number) => fmt(v, o.labelDigits) : tick;
  const missing = o?.missingText ?? "—";
  const tooltip = o?.consistentMoney
    ? {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (p: any) => {
          const arr = Array.isArray(p) ? p : [p];
          return [
            arr[0]?.name ?? "",
            ...arr.map(
              (x: any) =>
                `${x.marker ?? ""}${x.seriesName ?? ""} ${x.value == null ? missing : `${fmt(Number(x.value), 2)} ${unit}`}`,
            ),
          ].join("<br/>");
        },
      }
    : {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        valueFormatter: (v: any) => (v == null ? missing : `${fmt(Number(v), 2)} ${unit}`),
      };
  return {
    grid: {
      left: 8,
      right: o?.valueAxisName ? 128 : 70,
      top: series.length > 1 ? (o?.valueAxisName ? 36 : 28) : 8,
      bottom: o?.valueAxisName ? 22 : 8,
      containLabel: true,
    },
    legend:
      series.length > 1
        ? { top: 0, right: 0, textStyle: { color: "#34506E", fontSize: 14 }, itemWidth: 14, itemHeight: 8 }
        : undefined,
    tooltip,
    xAxis: {
      type: "value",
      ...(o?.valueAxisName ? { name: o.valueAxisName, nameGap: 14, nameTextStyle: { color: "#526983", fontSize: 14 } } : {}),
      ...AXIS,
      ...(o?.splitNumber ? { splitNumber: o.splitNumber } : {}),
      ...(o?.integer ? { minInterval: 1 } : {}),
      axisLabel: { ...AXIS.axisLabel, formatter: tick, ...(o?.hideOverlap || o?.integer ? { hideOverlap: true } : {}) },
    },
    yAxis: {
      type: "category",
      data: items.map((i) => i.name),
      inverse: true,
      triggerEvent: true,
      ...AXIS,
      axisLabel: {
        ...AXIS.axisLabel,
        fontSize: o?.labelWidth ? 13 : 15,
        color: "#162F4D",
        ...(o?.labelWidth ? { width: o.labelWidth, overflow: o.labelOverflow ?? "break", lineHeight: 14, interval: 0 } : {}),
      },
      splitLine: { show: false },
    },
    series: series.map((name, si) => ({
      name,
      type: "bar",
      stack: stacked ? "a" : undefined,
      data: items.map((i) => i.values[si]),
      itemStyle: { color: (p: any) => (o?.highlightIndex === p.dataIndex ? "#162F4D" : CHART_COLORS[si % CHART_COLORS.length]) },
      barMaxWidth: 18,
      label:
        stacked && si !== series.length - 1
          ? undefined
          : {
              show: true,
              position: "right",
              color: "#34506E",
              fontSize: 14,
              formatter: (p: any) =>
                p.value == null
                  ? ""
                  : label(stacked ? items[p.dataIndex].values.reduce<number>((s, v) => s + (v ?? 0), 0) : p.value),
            },
    })),
  };
}

export interface TrendData {
  x: string[];
  lines: { name: string; data: (number | null)[]; type?: "line" | "bar"; dashed?: boolean }[];
  unit: string;
}

/** 趋势图（折线或柱） */
export function trendOption(t: TrendData, o: { consistentMoney?: boolean; stack?: boolean } = {}): Option {
  const tick = o.consistentMoney && t.unit === "万元" ? (v: number) => fmt(v, Math.abs(v) >= 100 ? 0 : 2) : axisFormatter(t.unit);
  return {
    grid: { left: 56, right: 18, top: 36, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { color: "#34506E", fontSize: 14 }, itemWidth: 14, itemHeight: 8 },
    tooltip: {
      trigger: "axis",
      valueFormatter: (v: any) => (v == null ? "未覆盖" : `${fmt(Number(v), 2)} ${t.unit}`),
    },
    xAxis: { type: "category", data: t.x, ...AXIS, splitLine: { show: false } },
    yAxis: {
      type: "value",
      name: t.unit,
      nameTextStyle: { color: "#526983", fontSize: 14, align: "right" },
      ...AXIS,
      axisLabel: { ...AXIS.axisLabel, formatter: tick },
    },
    series: t.lines.map((l, i) => ({
      name: l.name,
      type: l.type ?? "line",
      data: l.data,
      connectNulls: false,
      stack: o.stack && l.type === "bar" ? "total" : undefined,
      barMaxWidth: 26,
      symbolSize: 6,
      lineStyle: l.dashed ? { type: "dashed", width: 1.5, color: "#8496AD" } : { width: 2 },
      itemStyle: l.dashed ? { color: "#8496AD" } : { color: CHART_COLORS[i % CHART_COLORS.length] },
    })),
  };
}
