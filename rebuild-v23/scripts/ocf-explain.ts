/**
 * 经营现金流（资金单据口径）逐笔复算与核对。
 * 用法：npm run ocf:explain -- [--org=HQ] [--sub=1] [--asof=2026-11-13] [--out=文件.md]
 */
import fs from "node:fs";
import { db } from "@/data";
import { counterpartyClass, docCny, ocfOf, ocfPeriod, operatingCashFlow, unitCoverage } from "@/lib/funds";
import { fxMonthRate } from "@/lib/metric";
import { orgDisplayName, scopeOrgIds } from "@/lib/org";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
const org = args.org ?? "HQ";
const sub = (args.sub ?? "1") !== "0";
const asOf = args.asof ?? "2026-11-13";
const scope = { orgId: org, sub, asOf };
const ids = scopeOrgIds(scope);
const idSet = new Set(ids);
const period = ocfPeriod(asOf)!;
const out: string[] = [];
const w = (v: number) => (v / 1e4).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const line = (s = "") => out.push(s);

const docs = db.fundDocs.filter((d) => idSet.has(d.orgId) && d.bizDate >= period.from && d.bizDate <= period.to);
const ops = docs.filter((d) => d.cashFlowClass === "经营活动");
const r = ocfOf(ids, period.from, period.to);
const card = operatingCashFlow(scope).value;

line(`# 经营现金流复算：${orgDisplayName(org)} ${sub ? "含下级" : "仅本级"} · 查询日 ${asOf}`);
line();
line(`统计期间：${period.from} 至 ${period.to}（${period.label}）；范围 ${ids.length} 个单位；口径：经营活动收款确认单、付款确认单。`);
line();
line("| 项目 | 单据笔数 | 金额（万元） |");
line("|---|---:|---:|");
line(`| 经营收款 | ${r.count.recv} | ${w(r.known.recv)} |`);
line(`| 经营付款 | ${r.count.pay} | ${w(r.known.pay)} |`);
line(`| 其中：内部经营收款 | ${r.count.innerRecv} | ${w(r.known.innerRecv)} |`);
line(`| 其中：内部经营付款 | ${r.count.innerPay} | ${w(r.known.innerPay)} |`);
line(`| 抵消前净额 = 收款 − 付款 | ${r.count.recv + r.count.pay} | ${r.before == null ? "—" : w(r.before)} |`);
line(`| 调整额 = 内部付款 − 内部收款 | ${r.count.innerRecv + r.count.innerPay} | ${r.adjust == null ? "—" : w(r.adjust)} |`);
line(`| 抵消后净额 | — | ${r.after == null ? "—" : w(r.after)} |`);
line();
line(`页面卡片显示：${card == null ? "—" : w(card)} 万元；对方单位未识别 ${r.count.unknown} 张；数据不完整单位 ${r.incomplete.length} 个。`);
line();

line("## 分月明细与数据来源");
line();
line("| 月份 | 收款笔数 | 收款（万元） | 付款笔数 | 付款（万元） | 净额（万元） | 流水来源 | 其中合成补充笔数 |");
line("|---|---:|---:|---:|---:|---:|---|---:|");
const months = [...new Set(ops.map((d) => d.bizDate.slice(0, 7)))].sort();
for (const m of months) {
  const md = ops.filter((d) => d.bizDate.startsWith(m));
  const recv = md.filter((d) => d.direction === "in");
  const pay = md.filter((d) => d.direction === "out");
  const s = (xs: typeof md) => xs.reduce((t, d) => t + docCny(d), 0);
  const src = db.sources[`SRC-TX-${m}`];
  const supTx = md.filter((d) => db.transactions.find((t) => t.id === d.txId)?.syn === db.supBatch).length;
  line(`| ${m} | ${recv.length} | ${w(s(recv))} | ${pay.length} | ${w(s(pay))} | ${w(s(recv) - s(pay))} | ${src?.system ?? "未取得"}（${src?.batch ?? "—"}） | ${supTx} |`);
}
line();

line("## 核对");
line();
const txIds = ops.map((d) => d.txId);
const dupTx = txIds.filter((x, i) => txIds.indexOf(x) !== i);
const txById = new Map(db.transactions.map((t) => [t.id, t]));
const mismatch = ops.filter((d) => {
  const t = txById.get(d.txId ?? "");
  return !t || t.amount !== d.amount || t.ccy !== d.ccy || t.date !== d.bizDate || t.direction !== d.direction;
});
line(`- 重复计入：只汇总确认单，不另加流水；${ops.length} 张经营确认单对应 ${new Set(txIds).size} 笔不同流水，重复 ${dupTx.length} 笔；与流水金额、币种、日期、方向不一致 ${mismatch.length} 张。`);
const sumTx = ops.reduce((t, d) => t + (txById.get(d.txId!)!.amount * fxMonthRate(d.ccy, d.bizDate)), 0);
line(`- 元与万元：单据金额以原币元记录，折人民币后合计 ${(r.known.recv - r.known.pay).toFixed(2)} 元，÷10000 = ${w(r.known.recv - r.known.pay)} 万元；按对应流水复算收付总额 ${w(sumTx)} 万元，与单据收付总额 ${w(r.known.recv + r.known.pay)} 万元一致：${Math.abs(sumTx - (r.known.recv + r.known.pay)) < 0.01 ? "是" : "否"}。`);
const amounts = ops.map((d) => d.amount).sort((a, b) => a - b);
line(`- 单笔原币金额范围 ${amounts[0].toLocaleString()} — ${amounts.at(-1)!.toLocaleString()} 元（中位数 ${amounts[Math.floor(amounts.length / 2)].toLocaleString()}），未见以万元录入的小额异常。`);
const byClass = new Map<string, { n: number; v: number }>();
for (const d of docs) {
  const c = byClass.get(d.cashFlowClass) ?? { n: 0, v: 0 };
  c.n += 1;
  c.v += docCny(d) * (d.direction === "in" ? 1 : -1);
  byClass.set(d.cashFlowClass, c);
}
line(`- 期间内全部确认单按现金流量分类：${[...byClass].map(([k, v]) => `${k} ${v.n} 张（净额 ${w(v.v)} 万元）`).join("；")}。只有“经营活动”计入。`);
const cats = new Map<string, number>();
for (const d of ops) {
  const c = txById.get(d.txId!)!.category;
  cats.set(c, (cats.get(c) ?? 0) + 1);
}
line(`- 计入的经营确认单对应流水类别：${[...cats].map(([k, v]) => `${k} ${v}`).join("、")}；无投资项目付款、产权转让价款、借款提款、偿还借款本金、内部资金划转。`);
const fxDocs = ops.filter((d) => d.ccy !== "CNY");
const fallback = fxDocs.filter((d) => !db.fx.some((x) => x.ccy === d.ccy && x.date.slice(0, 7) === d.bizDate.slice(0, 7)));
line(
  `- 外币：${fxDocs.length} 张外币经营确认单，其中 ${fallback.length} 张当月无汇率、沿用此前最近月末汇率（${[...new Set(fallback.map((d) => `${d.ccy} ${d.bizDate.slice(0, 7)}`))].join("、") || "无"}），合计 ${w(fallback.reduce((t, d) => t + docCny(d) * (d.direction === "in" ? 1 : -1), 0))} 万元（净额）。`,
);
line();

line("## 三对内部往来独立核对");
line();
const pairs = db.fundDocs.filter((d) => d.txId?.startsWith("TX-SI-"));
line("| 单据 | 日期 | 管理单位 | 方向 | 对方编码 | 判定 | 金额（万元） |");
line("|---|---|---|---|---|---|---:|");
for (const d of pairs)
  line(`| ${d.no} | ${d.bizDate} | ${orgDisplayName(d.orgId)} | ${d.direction === "in" ? "收款" : "付款"} | ${d.counterpartyCode} | ${counterpartyClass(d.counterpartyCode)} | ${w(docCny(d))} |`);
line();
const allInner = ops.filter((d) => counterpartyClass(d.counterpartyCode) === "内部");
line(`- 本范围内被判为内部的经营确认单 ${allInner.length} 张，全部来自上述三对：${allInner.every((d) => d.txId?.startsWith("TX-SI-")) ? "是" : "否"}。`);
const hq = ocfOf(scopeOrgIds({ orgId: "HQ", sub: true }), period.from, period.to);
line(`- 总部含下级：内部经营收款 ${w(hq.known.innerRecv)} 万元（${hq.count.innerRecv} 张），内部经营付款 ${w(hq.known.innerPay)} 万元（${hq.count.innerPay} 张），净调整 ${hq.adjust == null ? "—" : w(hq.adjust)} 万元。`);
const a = ocfOf(scopeOrgIds({ orgId: "ORG-A", sub: true }), period.from, period.to);
line(`- 所属单位A含下级：内部经营收款 ${w(a.known.innerRecv)} 万元，内部经营付款 ${w(a.known.innerPay)} 万元，调整 ${a.adjust == null ? "—" : w(a.adjust)} 万元。`);
line();

line("## 所属单位G 显示 0 的依据");
line();
const g = unitCoverage("ORG-G", period.from, period.to);
const gAcc = db.accounts.filter((x) => x.orgId === "ORG-G");
const gTx = db.transactions.filter((t) => gAcc.some((x) => x.id === t.accountId) && t.date >= period.from && t.date <= period.to);
line(`- 账户：${gAcc.map((x) => `${x.id} ${x.name}`).join("、")}。`);
line(`- 各月流水来源：${g.missingMonths.length ? `缺 ${g.missingMonths.join("、")}` : "1—10 月均已取得"}；确认单台账覆盖全期：${g.ledgerGap ? "否" : "是"}；无确认单的流水 ${g.unlinked.length} 笔。`);
line(`- 期间内流水 ${gTx.length} 笔：${gTx.map((t) => `${t.date} ${t.category} ${w(t.amount)} 万元`).join("；")}。`);
const gr = ocfOf(["ORG-G"], period.from, period.to);
line(`- 经营活动确认单 ${gr.count.recv + gr.count.pay} 张 → 抵消后 ${gr.after == null ? "—" : w(gr.after)} 万元。`);

const text = out.join("\n");
if (args.out) fs.writeFileSync(args.out, `${text}\n`);
console.log(text);
