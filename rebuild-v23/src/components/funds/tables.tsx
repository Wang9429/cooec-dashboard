"use client";

import { db } from "@/data";
import type { Transaction } from "@/data/types";
import { fmt, fmtPct, fmtWan, toWan } from "@/lib/format";
import { ccyLabel, counterpartyClass, fundDocOf, isSupplement, txCny, type ElimRow, type FlowUnitRow, type ReportMetric } from "@/lib/funds";
import { displayLabel, orgDisplayName } from "@/lib/org";
import { Empty } from "../ui";

export const wanText = (v: number | null | undefined) => (v == null ? "—" : fmtWan(toWan(v)));
export const signedWan = (v: number | null) => {
  if (v == null) return "—";
  const w = toWan(v);
  return `${w > 0 ? "+" : w < 0 ? "−" : ""}${fmt(Math.abs(w), 2)}`;
};

export function metricText(m: ReportMetric) {
  if (m.value == null) return "—";
  return m.unit === "%" ? fmt(m.value, 2) : m.unit === "万元" ? fmtWan(m.value) : fmt(m.value, 2);
}

export function Pager({
  testId,
  page,
  pages,
  total,
  onPage,
}: {
  testId: string;
  page: number;
  pages: number;
  total: number;
  onPage: (p: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <div className="mt-1 flex items-center justify-end gap-2 text-sm text-[#4b5b78]" data-testid={testId} data-fit-pager="">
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

export function BalanceUnits({
  rows,
  onOpen,
}: {
  rows: { id: string; label: string; sub: boolean; value: number | null }[];
  onOpen: (id: string, sub: boolean) => void;
}) {
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-[#5b6b85]">
        <tr>
          <th className="py-1 text-left">所属单位</th>
          <th className="text-right">资金余额（万元）</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-[#e6ecf5]">
            <td className="py-1">{r.label}</td>
            <td className="num text-right">{wanText(r.value)}</td>
            <td className="text-right">
              {r.value == null ? null : (
                <button type="button" className="text-[#2457a7]" onClick={() => onOpen(r.id, r.sub)}>
                  查看账户
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MetricRows({
  metric,
  rows,
  caption,
}: {
  metric: ReportMetric;
  rows: { id: string; label: string; metric: ReportMetric }[];
  caption?: string;
}) {
  return (
    <div data-testid="fund-metric-sheet">
      <p className="my-2 text-xs text-[#5b6b85]">
        {metric.basis} · {metric.period}
        {metric.dataDate ? ` · 数据日期 ${metric.dataDate}` : ""}
        {metric.note ? ` · ${metric.note}` : ""}
        {caption ?? ""}
      </p>
      <table className="w-full text-sm">
        <thead className="text-xs text-[#5b6b85]">
          <tr>
            <th className="py-1 text-left">所属单位</th>
            <th className="text-right">数值</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-[#e6ecf5]">
              <td className="py-1">{displayLabel(r.label)}</td>
              <td className="num text-right">
                {r.metric.value == null
                  ? "—"
                  : r.metric.unit === "%"
                    ? fmtPct(r.metric.value)
                    : r.metric.unit === "万元"
                      ? fmtWan(r.metric.value)
                      : fmt(r.metric.value, 2)}
                {r.metric.value != null && r.metric.unit !== "%" ? ` ${r.metric.unit}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ElimTable({
  rows,
  head,
  note,
  empty,
  onOpen,
}: {
  rows: ElimRow[];
  head: string;
  note?: string;
  empty?: string;
  onOpen: (orgId: string) => void;
}) {
  return (
    <div data-testid="fund-elim" className="mt-3">
      <p className="text-xs text-[#5b6b85]">{head}</p>
      {note ? <p className="mt-1 text-xs text-[#5b6b85]">{note}</p> : null}
      {rows.length === 0 ? (
        <Empty text={empty ?? "未取得该范围的抵消明细"} />
      ) : (
        <table className="mt-2 w-full text-sm">
          <thead className="text-xs text-[#5b6b85]">
            <tr>
              <th className="py-1 text-left">所属单位</th>
              <th className="text-right">合并抵消前</th>
              <th className="text-right">合并抵消调整合计</th>
              <th className="text-right">合并抵消后</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.key}
                className={`border-t border-[#e6ecf5] ${r.total ? "font-medium" : ""}`}
                data-testid={r.layer ? "fund-elim-layer" : r.total ? "fund-elim-total" : undefined}
                data-org={r.orgId ?? undefined}
              >
                <td className="py-1">{r.label}</td>
                <td className="num text-right">{signedWan(r.before)}</td>
                <td className="num text-right">{signedWan(r.adjust)}</td>
                <td className="num text-right">{signedWan(r.after)}</td>
                <td className="text-right">
                  {r.expandable && r.orgId ? (
                    <button
                      type="button"
                      className="text-[#2457a7] focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none"
                      onClick={() => onOpen(r.orgId!)}
                    >
                      查看下级
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function FlowUnits({ rows, onOpen }: { rows: FlowUnitRow[]; onOpen: (id: string, selfOnly: boolean) => void }) {
  return (
    <table className="w-full text-sm" data-testid="fund-flow-units">
      <thead className="text-xs text-[#5b6b85]">
        <tr className="border-b border-[#e6ecf5]">
          <th className="py-1 text-left font-medium">所属单位</th>
          <th className="text-right font-medium">收款（万元）</th>
          <th className="text-right font-medium">付款（万元）</th>
          <th className="text-right font-medium">笔数</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.id}-${r.selfOnly}`} className="h-10 border-b border-[#f0f3f8]">
            <td>
              <button type="button" className="text-[#2457a7]" onClick={() => onOpen(r.id, r.selfOnly)}>
                {displayLabel(r.label)}
              </button>
            </td>
            <td className="num text-right">{wanText(r.recv)}</td>
            <td className="num text-right">{wanText(r.pay)}</td>
            <td className="num text-right">{r.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function FlowAccounts({
  rows,
  onOpen,
}: {
  rows: { id: string; recv: number; pay: number; acc?: { orgId: string; name: string } }[];
  onOpen: (id: string) => void;
}) {
  return (
    <table className="w-full table-fixed text-sm">
      <thead className="text-xs text-[#5b6b85]">
        <tr className="border-b border-[#e6ecf5]">
          <th className="py-1 text-left font-medium">所属单位</th>
          <th className="text-left font-medium">账户</th>
          <th className="text-right font-medium">收款（万元）</th>
          <th className="text-right font-medium">付款（万元）</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="h-10 border-b border-[#f0f3f8]">
            <td className="truncate">{r.acc ? orgDisplayName(r.acc.orgId) : "—"}</td>
            <td className="truncate">
              <button type="button" className="text-[#2457a7]" onClick={() => onOpen(r.id)}>
                {r.acc?.name ?? r.id}
              </button>
            </td>
            <td className="num text-right">{wanText(r.recv)}</td>
            <td className="num text-right">{wanText(r.pay)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TxTable({ rows, onDoc }: { rows: Transaction[]; onDoc?: (txId: string) => void }) {
  const linked = (id: string) => !!fundDocOf(id);
  return (
    <table className="w-full table-fixed text-sm" data-testid="fund-flow-tx">
      <thead className="text-xs text-[#5b6b85]">
        <tr className="border-b border-[#e6ecf5]">
          <th className="w-[18%] py-1 text-left font-medium">日期</th>
          <th className="text-left font-medium">收付</th>
          <th className="text-left font-medium">对方</th>
          <th className="text-right font-medium">原币</th>
          <th className="text-right font-medium">折人民币</th>
          <th className="text-left font-medium">摘要</th>
          {onDoc ? <th className="w-[11%] text-right font-medium">单据</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => {
          const acc = db.accounts.find((a) => a.id === t.accountId);
          return (
            <tr key={t.id} className="h-10 border-b border-[#f0f3f8]" data-tx={t.id}>
              <td className="num">{t.date}</td>
              <td>{t.internal ? "内部划转" : t.direction === "in" ? "收款" : "付款"}</td>
              <td className="truncate" title={acc ? orgDisplayName(acc.orgId) : ""}>
                {t.counterparty}
              </td>
              <td className="num text-right">
                {ccyLabel(t.ccy)} {fmt(t.amount, 2)}
              </td>
              <td className="num text-right">{wanText(txCny(t))}</td>
              <td className="truncate">{t.memo || "—"}</td>
              {onDoc ? (
                <td className="text-right">
                  {linked(t.id) ? (
                    <button
                      type="button"
                      data-testid="fund-tx-doc"
                      className="text-[#2457a7] focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none"
                      onClick={() => onDoc(t.id)}
                    >
                      查看单据
                    </button>
                  ) : (
                    <span className="text-[#8a99ad]" data-testid="fund-tx-nodoc">
                      未关联单据
                    </span>
                  )}
                </td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function SupTag() {
  return (
    <span
      className="ml-1 inline-block shrink-0 rounded bg-[#eef4fd] px-1 text-[11px] leading-4 font-normal text-[#5b6b85]"
      title="新增合成样本，不代表真实业务"
    >
      合成补充
    </span>
  );
}

/** 收款确认单／付款确认单只读明细 */
export function DocDetail({ txId }: { txId: string }) {
  const doc = fundDocOf(txId);
  if (!doc) return <Empty text="未关联单据" />;
  const acc = db.accounts.find((a) => a.id === doc.accountId);
  const own = `${orgDisplayName(doc.orgId)}${acc ? ` · ${acc.name}` : ""}`;
  const items: [string, string][] = [
    ["单据编号", doc.no],
    ["单据类型", doc.kind],
    ["业务日期", doc.bizDate],
    ["管理单位", orgDisplayName(doc.orgId)],
    [doc.direction === "in" ? "收款方" : "付款方", own],
    [doc.direction === "in" ? "收款账号" : "付款账号", acc?.maskedNo ?? "—"],
    [doc.direction === "in" ? "付款方" : "收款方", doc.counterparty],
    [doc.direction === "in" ? "付款账号" : "收款账号", doc.counterpartyAccount],
    ["对方单位编码", doc.counterpartyCode ? `${doc.counterpartyCode}（${counterpartyClass(doc.counterpartyCode)}）` : "未填（未识别）"],
    ["现金流量分类", `${doc.cashFlowClass}${doc.cashFlowClass === "经营活动" ? "（计入经营现金流）" : "（不计入经营现金流）"}`],
    ["币种", ccyLabel(doc.ccy)],
    ["原币金额", fmt(doc.amount, 2)],
    ["折人民币（万元）", wanText(txCny({ amount: doc.amount, ccy: doc.ccy, date: doc.bizDate }))],
    ["摘要", doc.summary],
  ];
  return (
    <div data-testid="fund-doc" data-doc={doc.no}>
      <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
        {items.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-[#5b6b85]">{k}</dt>
            <dd className={`min-w-0 break-all text-[#17325c] ${/金额|账号|编号|日期|万元/.test(k) ? "num" : ""}`}>{v}</dd>
          </div>
        ))}
      </dl>
      {isSupplement(doc) ? (
        <p className="mt-3 text-xs text-[#5b6b85]">
          <SupTag /> 单据为新增合成样本，按流水编号关联。
        </p>
      ) : null}
    </div>
  );
}
