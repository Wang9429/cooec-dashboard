/** 无参数、无缓存首次打开各页的默认组织、范围、日期与关键数据核验。用法：BASE=<站点 v23 地址> npx tsx scripts/default-scope-check.ts */
import puppeteer from "puppeteer-core";
const BASE = process.env.BASE ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
const pages: [string, string[]][] = [
  ["", ["61,693.34", "453,482.73", "98.49", "53.38%"]],
  ["overview/", ["61,693.34", "453,482.73", "98.49", "53.38%"]],
  ["investment/", ["45", "61,693.34", "46.53"]],
  ["funds/", ["453,482.73"]],
  ["property-rights/", ["53.38%"]],
  ["international-business/", ["98.49"]],
  ["engineering-projects/", ["61,693.34"]],
];
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/local/bin/google-chrome", args: ["--no-sandbox"] });
  let fail = 0;
  for (const [path, expect] of pages) {
    const ctx = await b.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1440, height: 900 });
    const errs: string[] = [];
    p.on("pageerror", (e) => errs.push(String(e)));
    p.on("requestfailed", (r) => errs.push(`failed ${r.url()}`));
    p.on("response", (r) => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`); });
    await p.goto(`${BASE}/${path}`, { waitUntil: "networkidle0" });
    await new Promise((r) => setTimeout(r, 2000));
    const r = (await p.evaluate(`(() => {
      const org = document.querySelector('[aria-label="管理组织"]') || document.querySelector('[data-testid="prop-org"]');
      const seg = [...document.querySelectorAll('[aria-selected="true"]')].map((e) => e.innerText.trim()).filter((t) => t === "含下级" || t === "仅本级");
      const date = document.querySelector('[data-testid="fund-asof-text"]');
      const nav = [...document.querySelectorAll("header nav a")].map((a) => a.innerText.trim());
      return { url: location.pathname + location.search, org: org ? (org.innerText || org.value || "").trim().split("\\n")[0] : null, sub: seg[0] ?? "（本页无查询范围）", date: date ? date.innerText.trim() : null, nav, text: document.body.innerText };
    })()`)) as { url: string; org: string | null; sub: string; date: string | null; nav: string[]; text: string };
    const orgOk = !!r.org && r.org.includes("海油工程总部");
    const subOk = path === "property-rights/" ? true : r.sub === "含下级";
    const dateOk = r.date === "2026-11-13";
    const urlOk = /org=HQ/.test(r.url) || !/org=/.test(r.url);
    const missing = expect.filter((x) => !r.text.includes(x));
    const ok = orgOk && subOk && dateOk && urlOk && missing.length === 0 && errs.length === 0 && !r.nav.some((n) => n.includes("工程项目"));
    if (!ok) fail++;
    console.log(`${ok ? "✓" : "✗"} /${path || "(根入口)"} → ${r.url}｜组织 ${r.org}｜范围 ${r.sub}｜日期 ${r.date}｜关键数据缺失 ${missing.length ? missing.join(",") : "无"}｜错误 ${errs.length ? errs.join("; ") : "无"}｜导航 ${r.nav.join("、")}`);
    await ctx.close();
  }
  console.log(`默认查询条件核验 ${pages.length} 项：失败 ${fail}`);
  await b.close();
})();
