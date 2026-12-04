/** 公网发布验收：直接访问、刷新、无滚动条、说明文字未恢复、导航互跳、旧地址跳转、根入口、V2.2/V2.4 加载，并截取 1440×900、1920×1080 截图。
 * 用法：ROOT=https://wang9429.github.io/cooec-dashboard SHOT=<截图目录> npx tsx scripts/public-acceptance.ts */
import fs from "node:fs";
import puppeteer, { type Page } from "puppeteer-core";
const ROOT = process.env.ROOT ?? "https://wang9429.github.io/cooec-dashboard";
const B = `${ROOT}/v23`;
const SHOT = process.env.SHOT ?? "public-shots";
const PAGES: [string, string, string][] = [
  ["overview", "综合总览", "61,693.34"],
  ["investment", "投资管理", "45"],
  ["funds", "资金管理", "453,482.73"],
  ["property-rights", "产权管理", "53.38%"],
  ["international-business", "国际化业务", "98.49"],
];
let fail = 0;
const check = (ok: boolean, msg: string) => { if (!ok) fail++; console.log(`${ok ? "✓" : "✗"} ${msg}`); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function watch(p: Page) {
  const errs: string[] = [];
  p.on("pageerror", (e) => errs.push(`脚本错误 ${String(e).slice(0, 120)}`));
  p.on("requestfailed", (r) => errs.push(`加载失败 ${r.url()}`));
  p.on("response", (r) => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`); });
  return errs;
}
(async () => {
  fs.mkdirSync(SHOT, { recursive: true });
  const b = await puppeteer.launch({ executablePath: "/usr/local/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  const errs = watch(p);
  await p.setViewport({ width: 1440, height: 900 });
  const q = "org=HQ&sub=1&asof=2026-11-13";
  for (const [path, label, key] of PAGES) {
    errs.length = 0;
    await p.goto(`${B}/${path}/?${q}`, { waitUntil: "networkidle0" });
    await wait(1500);
    let t = (await p.evaluate("document.body.innerText")) as string;
    check(t.includes(key), `直接访问 ${label}：关键数据 ${key} 显示`);
    await p.screenshot({ path: `${SHOT}/${path}-1440x900.png` });
    await p.reload({ waitUntil: "networkidle0" });
    await wait(1500);
    t = (await p.evaluate("document.body.innerText")) as string;
    const url = (await p.evaluate("location.search")) as string;
    check(t.includes(key) && url.includes("org=HQ") && url.includes("asof=2026-11-13"), `刷新 ${label}：数据与查询参数保持（${url}）`);
    const sb = (await p.evaluate("[document.documentElement.scrollWidth > innerWidth, document.documentElement.scrollHeight > innerHeight]")) as boolean[];
    check(!sb[0] && !sb[1], `${label} 1440×900 无滚动条`);
    check(!/数据说明|数据来源|口径说明|统计口径|未提供|工程项目管理/.test(t), `${label} 未出现已删除的说明文字及工程项目管理入口`);
    check(errs.length === 0, `${label} 无脚本错误、无资源加载失败${errs.length ? "：" + errs.join("; ") : ""}`);
  }
  await p.setViewport({ width: 1920, height: 1080 });
  await p.goto(`${B}/investment/?${q}`, { waitUntil: "networkidle0" });
  await wait(1500);
  await p.screenshot({ path: `${SHOT}/investment-1920x1080.png` });
  await p.setViewport({ width: 1440, height: 900 });

  await p.goto(`${B}/overview/?org=ORG-A&sub=1&asof=2026-06-30`, { waitUntil: "networkidle0" });
  await wait(1000);
  for (const [path, label] of PAGES.slice(1)) {
    await p.goto(`${B}/overview/?org=ORG-A&sub=1&asof=2026-06-30`, { waitUntil: "networkidle0" });
    await wait(800);
    await p.evaluate(`[...document.querySelectorAll("header nav a")].find((a) => a.innerText.trim() === "${label}").click()`);
    await wait(1500);
    const u = (await p.evaluate("location.pathname + location.search")) as string;
    check(u.includes(`/${path}/`) && u.includes("org=ORG-A") && u.includes("asof=2026-06-30"), `导航 综合总览 → ${label}，携带组织与日期（${u}）`);
  }
  const nav = (await p.evaluate(`[...document.querySelectorAll("header nav a")].map((a) => a.innerText.trim()).join("、")`)) as string;
  check(nav === "综合总览、投资管理、资金管理、产权管理、国际化业务", `导航为五项：${nav}`);
  await p.goto(`${B}/engineering-projects/?org=ORG-A&sub=0&asof=2026-06-30`, { waitUntil: "networkidle0" });
  await wait(1500);
  const red = (await p.evaluate("location.pathname + location.search")) as string;
  check(red.startsWith("/cooec-dashboard/v23/overview/") && red.includes("org=ORG-A") && red.includes("sub=0") && red.includes("asof=2026-06-30"), `工程项目管理旧地址跳转综合总览并保留参数（${red}）`);
  await p.goto(`${B}/`, { waitUntil: "networkidle0" });
  await wait(1500);
  check(((await p.evaluate("location.pathname")) as string) === "/cooec-dashboard/v23/overview/", "V2.3 根入口进入新版综合总览");

  for (const [name, url] of [["V2.2 根目录", `${ROOT}/`], ["V2.2 综合总览", `${ROOT}/overview/`], ["V2.2 资金管理", `${ROOT}/funds/`], ["V2.4 根入口", `${ROOT}/v24/`], ["V2.4 综合总览", `${ROOT}/v24/overview/`], ["V2.4 资金管理", `${ROOT}/v24/funds/`]]) {
    errs.length = 0;
    const r = await p.goto(url, { waitUntil: "networkidle0" });
    await wait(1500);
    const t = (await p.evaluate("document.body.innerText")) as string;
    check(r?.status() === 200 && t.trim().length > 50 && errs.length === 0, `${name} 正常加载（${r?.status()}，${(await p.evaluate("location.pathname")) as string}）${errs.length ? "：" + errs.join("; ") : ""}`);
  }
  console.log(`公网验收：失败 ${fail}`);
  await b.close();
})();
