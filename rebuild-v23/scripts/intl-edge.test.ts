/**
 * 国际化完成率边界情况（测试样例验证，不读写业务数据文件）：
 * 在测试进程内存中追加独立的测试单位与项目，分别经计算函数与页面取值函数核对
 * ① 计划 > 0、实际为 0；② 计划缺失、实际有值；③ 计划为 0；另含 ④ 计划与实际均无记录。
 * 用法：npx tsx scripts/intl-edge.test.ts
 */
import { db } from "@/data";
import { fmt } from "@/lib/format";

const M = "2026-06";
const P = (id: string, orgId: string) => ({ ...db.engProjects[0], id, orgId, name: `测试项目${id}` });
db.engProjects.push(P("T-P2", "T-ORG-2"), P("T-P3", "T-ORG-3"));
db.intlRevPlans.push(
  { id: "T-RP1", orgId: "T-ORG-1", month: M, amount: 5_000_000, src: "T" },
  { id: "T-RP3", orgId: "T-ORG-3", month: M, amount: 0, src: "T" },
);
db.intlRevenue.push({ id: "T-RV2", projectId: "T-P2", month: M, amount: 3_000_000, src: "T" }, { id: "T-RV3", projectId: "T-P3", month: M, amount: 1_000_000, src: "T" });
db.intlAwardTargets.push(
  { id: "T-AT1", orgId: "T-ORG-1", year: 2026, amount: 8_000_000, src: "T" },
  { id: "T-AT3", orgId: "T-ORG-3", year: 2026, amount: 0, src: "T" },
);
db.intlAwards.push(
  { ...db.intlAwards[0], id: "T-AW2", projectId: "T-P2", month: M, amount: 2_000_000, src: "T" },
  { ...db.intlAwards[0], id: "T-AW3", projectId: "T-P3", month: M, amount: 500_000, src: "T" },
);

const rateText = (r: number | null) => (r == null ? "—" : `${fmt(r, 2)}%`);
const wanText = (v: number | null) => (v == null ? "—" : fmt(v, 2));

(async () => {
  const { intlRevenue, intlAward, intlFigure } = await import("@/lib/intl-eng");
  const { revenueOf, awardOf, rateCardValues } = await import("@/lib/biz");
  let pass = 0;
  let fail = 0;
  const check = (name: string, ok: boolean, got: string) => {
    if (ok) pass += 1;
    else fail += 1;
    console.log(`${ok ? "✓" : "✗"} ${name}\n    ${got}`);
  };
  const cases: [string, string, { rate: string; actual: string; plan: string; empty: boolean }][] = [
    ["① 计划大于 0、实际为 0", "T-ORG-1", { rate: "0.00%", actual: "0.00", plan: "500.00", empty: false }],
    ["② 计划缺失、实际有值", "T-ORG-2", { rate: "—", actual: "300.00", plan: "—", empty: false }],
    ["③ 计划为 0", "T-ORG-3", { rate: "—", actual: "100.00", plan: "0.00", empty: false }],
    ["④ 计划与实际均无记录", "T-ORG-4", { rate: "—", actual: "—", plan: "—", empty: true }],
  ];
  const awardWant: Record<string, { rate: string; actual: string; plan: string }> = {
    "T-ORG-1": { rate: "0.00%", actual: "0.00", plan: "800.00" },
    "T-ORG-2": { rate: "—", actual: "200.00", plan: "—" },
    "T-ORG-3": { rate: "—", actual: "50.00", plan: "0.00" },
    "T-ORG-4": { rate: "—", actual: "—", plan: "—" },
  };
  for (const [name, org, want] of cases) {
    const ov = intlFigure(intlRevenue([org], M), M);
    const pgRaw = revenueOf([org], M);
    const pg = rateCardValues(pgRaw, M);
    const ovText = { rate: rateText(ov.rate), actual: ov.empty ? "—" : wanText(ov.actual), plan: wanText(ov.plan), empty: ov.empty };
    const pgText = { rate: rateText(pg.rate), actual: wanText(pg.actual == null ? null : pg.actual / 1e4), plan: wanText(pg.plan == null ? null : pg.plan / 1e4) };
    check(
      `收入 ${name}：总览显示 完成率 ${want.rate}、实际 ${want.actual}、计划 ${want.plan}${want.empty ? "、暂无数据" : ""}`,
      JSON.stringify(ovText) === JSON.stringify(want),
      `总览 ${JSON.stringify(ovText)}`,
    );
    check(
      `收入 ${name}：国际化页显示 完成率 ${want.rate}、累计收入 ${want.actual}、同期计划 ${want.plan}`,
      pgText.rate === want.rate && pgText.actual === want.actual && pgText.plan === want.plan,
      `国际化页 ${JSON.stringify(pgText)}`,
    );
    const a = awardWant[org];
    const ova = intlFigure({ ...intlAward([org], M), plan: intlAward([org], M).target }, M);
    const pga = awardOf([org], M);
    const pgav = rateCardValues({ ...pga, plan: pga.target }, M);
    const ovaText = { rate: rateText(ova.rate), actual: ova.empty ? "—" : wanText(ova.actual), plan: wanText(ova.plan) };
    const pgaText = { rate: rateText(pgav.rate), actual: wanText(pgav.actual == null ? null : pgav.actual / 1e4), plan: wanText(pgav.plan == null ? null : pgav.plan / 1e4) };
    check(
      `承揽 ${name}：总览与国际化页均显示 完成率 ${a.rate}、累计承揽额 ${a.actual}、年度目标 ${a.plan}`,
      JSON.stringify(ovaText) === JSON.stringify(a) && JSON.stringify(pgaText) === JSON.stringify(a),
      `总览 ${JSON.stringify(ovaText)}；国际化页 ${JSON.stringify(pgaText)}`,
    );
  }
  check(
    "完成率公式：累计收入 ÷ 同期累计收入计划、累计承揽额 ÷ 年度承揽目标（样例 ① 0 ÷ 500 万元 = 0%）",
    intlRevenue(["T-ORG-1"], M).rate === 0 && revenueOf(["T-ORG-1"], M).rate === 0 && intlAward(["T-ORG-1"], M).rate === 0 && awardOf(["T-ORG-1"], M).rate === 0,
    "rate = 0",
  );
  console.log(`\n国际化边界情况（测试样例验证）${pass + fail} 项：通过 ${pass}，失败 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
