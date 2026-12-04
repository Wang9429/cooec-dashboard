/** 投资管理年度计划项目核对：项目清单、阶段分布、未计入原因、组织逐层合计。用法：npx tsx scripts/inv-count-audit.ts [输出.md] */
import fs from "node:fs";
import { db } from "@/data";
import { invLedger, latestStageDate, wbsOf } from "@/lib/inv-ledger";
import { orgDisplayName, subtree, childrenOf } from "@/lib/org";
import { investmentLedger, investmentMetric } from "@/lib/investment";
import { annualMetric } from "@/lib/inv-ledger";

const asOf = "2026-11-13";
const scope = { orgId: "HQ", sub: true, asOf } as const;
const rows = invLedger(scope as never);
const out: string[] = [];
const log = (s = "") => { out.push(s); console.log(s); };
const phaseName: Record<string, string> = { pre: "投前", mid: "投中", post: "投后", closed: "已关闭（未转资）" };
const stDate = latestStageDate(asOf)!;
const stage = (id: string) => db.invStages.find((s) => s.projectId === id && s.date === stDate);
const ho = (id: string) => db.handovers.find((h) => h.projectId === id);

log(`# 投资管理年度计划项目核对（海油工程总部 · 含下级 · ${asOf}）`);
log(`阶段快照日：${stDate}`);
log(`年度计划项目数（指标卡口径 annualMetric）：${annualMetric(rows, "count", asOf).value}；总览口径 investmentMetric：${investmentMetric(investmentLedger(scope as never), "count").value}`);
const ids = rows.map((r) => r.project.id);
log(`项目编号去重后：${new Set(ids).size}（台账行 ${ids.length}）`);
const orgIds = new Set(db.orgs.map((o) => o.id));
const hqSet = new Set(subtree("HQ"));
log(`组织映射：台账项目 orgId 全部存在于组织主数据：${rows.every((r) => orgIds.has(r.project.orgId))}；全部在总部子树内：${rows.every((r) => hqSet.has(r.project.orgId))}`);
const orphan = db.invProjects.filter((p) => !orgIds.has(p.orgId));
log(`投资项目主数据中 orgId 不在组织主数据的项目：${orphan.length}`);
log(`投资项目主数据共 ${db.invProjects.length} 个；属于总部子树 ${db.invProjects.filter((p) => hqSet.has(p.orgId)).length} 个；直接归属总部（orgId=HQ）${db.invProjects.filter((p) => p.orgId === "HQ").length} 个`);
log();
const by: Record<string, number> = {};
for (const r of rows) { const k = `${phaseName[r.phase]}·${r.project.invClass}类`; by[k] = (by[k] ?? 0) + 1; }
log("## 阶段 × 分类");
for (const k of Object.keys(by).sort()) log(`- ${k}：${by[k]}`);
log();
log("## 45 个项目明细");
log("| 序号 | 项目编号 | WBS | 项目名称 | 所属单位 | 类型 | 分类 | 阶段快照 | 状态 | 转资日 | 看板阶段 | 有全年计划 | 有完成额 |");
log("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
const order = { mid: 0, pre: 1, post: 2, closed: 3 } as Record<string, number>;
[...rows].sort((a, b) => order[a.phase] - order[b.phase] || a.project.invClass.localeCompare(b.project.invClass) || a.project.id.localeCompare(b.project.id)).forEach((r, i) => {
  const s = stage(r.project.id);
  log(`| ${i + 1} | ${r.project.id} | ${wbsOf(r.project.id, asOf) ?? "—"} | ${r.project.name} | ${orgDisplayName(r.project.orgId)} | ${r.project.type} | ${r.project.invClass} | ${s?.stage ?? "—"} | ${s?.status ?? "—"} | ${ho(r.project.id)?.inServiceDate ?? "—"} | ${phaseName[r.phase]} | ${r.fullYearPlan ? "是" : `否(${r.planMonths}月)`} | ${r.comp != null ? "是" : "否"} |`);
});
log();
const excluded = db.invProjects.filter((p) => hqSet.has(p.orgId) && !ids.includes(p.id));
log(`## 总部子树内未计入年度台账的项目：${excluded.length} 个`);
for (const p of excluded) {
  const s = stage(p.id);
  const plans = db.invPlans.filter((x) => x.projectId === p.id && x.month.startsWith("2026"));
  const comps = db.invCompletions.filter((x) => x.projectId === p.id && x.month.startsWith("2026"));
  log(`- ${p.id} ${p.name}（${orgDisplayName(p.orgId)}）：阶段 ${s?.stage ?? "无快照"}／${s?.status ?? "—"}；2026 计划行 ${plans.length}，完成额 ${comps.length}`);
}
log();
log("## 下钻核对：按组织逐层汇总");
const walk = (node: string, depth: number): number => {
  const set = new Set(subtree(node));
  const n = rows.filter((r) => set.has(r.project.orgId)).length;
  const direct = rows.filter((r) => r.project.orgId === node).length;
  const kids = childrenOf(node).map((c) => walk(c.id, depth + 1));
  const sum = direct + kids.reduce((a, b) => a + b, 0);
  if (n) log(`${"  ".repeat(depth)}- ${orgDisplayName(node)}：${n}（本级直属 ${direct}，下级合计 ${sum - direct}）${sum === n ? "" : " ✗不平"}`);
  return n;
};
walk("HQ", 0);
const dup = db.invProjects.map((p) => p.id).filter((x, i, a) => a.indexOf(x) !== i);
log();
log(`投资项目主数据编号重复：${dup.length}`);
const self = invLedger({ orgId: "HQ", sub: false, asOf } as never);
log(`总部仅本级年度台账项目：${self.length}`);
if (process.argv[2]) fs.writeFileSync(process.argv[2], out.join("\n"));
