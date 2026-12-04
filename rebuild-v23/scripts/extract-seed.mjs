// 从仓库中已发布的 V2.3 静态包读取演示数据（只读），写入 data/v23-seed.json 与 data/v23-property-seed.json。
// 做法：本地打开原页面，拦截 Turbopack 运行时脚本，在内存中暴露模块缓存，
// 再读取数据模块导出的合成数据对象。不修改任何发布文件。
// 需先运行：npm run serve:original（4173）。
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const published = path.resolve(here, "..");
const URL_FUNDS = process.env.ORIGINAL_URL ?? "http://127.0.0.1:4173/cooec-dashboard/v23/funds/";
const DATA_MODULE = 41882;
const KEYS = [
  "meta", "orgs", "entities", "orgEntity", "reports", "reportRules", "fx", "accounts", "accountBalances",
  "restrictions", "transactions", "allocations", "obligations", "contracts", "flows", "balances",
  "reportExtras", "laborPoints", "cashElimLines", "cashElimDetails", "invProjects", "invStages", "invPlans",
  "invCompletions", "handovers", "invGuidance", "engProjects", "intlRevenue", "intlRevPlans", "intlAwards",
  "intlAwardTargets", "pmProjects", "pmContracts", "pmInvoices", "pmReceipts",
];
/** 产权管理页另行导出，不改动 v23-seed.json。 */
const PROPERTY_KEYS = ["propertyClass", "propertyFilings", "holdings", "orgEntity"];
/** 投资管理、国际化业务、工程项目管理三页及其下钻另行导出，不改动 v23-seed.json。 */
const PAGES_KEYS = [
  "invBudgets", "invIssued", "invRolling", "invBenefit", "milestones", "assets", "assetAllocs", "assetSnapshots",
  "assetUsage", "assetCondition", "workPackages", "schemes", "changes", "engFinance", "engEstimates", "capacity",
  "intlReports", "intlOrders", "pmBudgets", "pmAdjusts", "pmOccupies",
];
const PAGES_SCENES = ["progress", "forecasts", "facts"];

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/usr/local/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
await page.setRequestInterception(true);
page.on("request", (req) => {
  const u = new URL(req.url());
  if (/\/_next\/static\/chunks\/turbopack-[^/]+\.js$/.test(u.pathname)) {
    const file = path.join(published, u.pathname.replace(/^\/cooec-dashboard/, ""));
    const src = fs.readFileSync(file, "utf8").replace("u.c=L", "u.c=L,globalThis.__tpC=L");
    return req.respond({ status: 200, contentType: "application/javascript", body: src });
  }
  return req.continue();
});
await page.goto(URL_FUNDS, { waitUntil: "networkidle0" });
const json = await page.evaluate(
  (keys, id) => {
    const f = globalThis.__tpC.get(id).exports.f;
    const out = {};
    for (const k of keys) out[k] = f[k];
    out.scenes = { smeObligations: f.scenes.smeObligations, smeInvoices: f.scenes.smeInvoices, accountOrg: f.scenes.accountOrg };
    out.sources = f.sources;
    return JSON.stringify(out);
  },
  KEYS,
  DATA_MODULE,
);
const property = await page.evaluate(
  (keys, id) => {
    const f = globalThis.__tpC.get(id).exports.f;
    return JSON.stringify(Object.fromEntries(keys.map((k) => [k, f[k]])));
  },
  PROPERTY_KEYS,
  DATA_MODULE,
);
const pages = await page.evaluate(
  (keys, scenes, id) => {
    const f = globalThis.__tpC.get(id).exports.f;
    const out = Object.fromEntries(keys.map((k) => [k, f[k]]));
    out.scenes = Object.fromEntries(scenes.map((k) => [k, f.scenes[k]]));
    return JSON.stringify(out);
  },
  PAGES_KEYS,
  PAGES_SCENES,
  DATA_MODULE,
);
await browser.close();
fs.writeFileSync(path.join(here, "data", "v23-seed.json"), json);
console.log(`已写入 data/v23-seed.json（${json.length} 字节）`);
fs.writeFileSync(path.join(here, "data", "v23-property-seed.json"), property);
console.log(`已写入 data/v23-property-seed.json（${property.length} 字节）`);
fs.writeFileSync(path.join(here, "data", "v23-pages-seed.json"), pages);
console.log(`已写入 data/v23-pages-seed.json（${pages.length} 字节）`);
