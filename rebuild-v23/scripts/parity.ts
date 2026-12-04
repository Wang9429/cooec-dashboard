/**
 * 行为对照：同一组 URL 分别在原 V2.3 发布包与本工程预览中打开，比较页面可见文字。
 * 需先运行：npm run serve:original（4173）与 npm run preview（4180）。
 * 用法：npx tsx scripts/parity.ts [--only=overview|funds] [--out=文件]
 * PARITY_EXPECT_DIFF=1 时只输出差异不判失败（落实新口径后用于列出“改了什么”）。
 */
import fs from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";

const ORIGINAL = process.env.PARITY_ORIGINAL ?? "http://127.0.0.1:4173/cooec-dashboard/v23";
const REBUILT = process.env.PARITY_REBUILT ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
const CHROME = process.env.CHROME ?? "/usr/local/bin/google-chrome";
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);

const SCOPES = [
  { org: "HQ", sub: "1" },
  { org: "HQ", sub: "0" },
  { org: "ORG-A", sub: "1" },
  { org: "ORG-OV", sub: "1" },
];
const DATES = ["2026-11-13", "2026-06-30", "2026-07-15"];
const FUNDS_STATES = [
  "",
  "fdim=ccy",
  "fdim=type",
  "fdim=bankNature",
  "fdim=institution&fkey=财务公司",
  "ftab=flow",
  "ftab=flow&fspan=month",
  "ftab=flow&fspan=month&fflow=org:ORG-A",
  "ftab=flow&fspan=month&fflow=self:HQ",
  "ftab=due",
  "ftab=due&fpay=民营",
  "ftab=due&fpay=未提供",
  "ftab=due&fduehist=1",
  "fmetric=balance",
  "fmetric=totalProfit",
  "fmetric=roe",
  "fmetric=lev",
  "felim=1",
  "felim=1&ffocus=ORG-A",
];

interface Case {
  name: string;
  path: string;
}

function cases(): Case[] {
  const out: Case[] = [];
  for (const s of SCOPES)
    for (const d of DATES) {
      const q = `org=${s.org}&sub=${s.sub}&asof=${d}`;
      if (args.only !== "funds") out.push({ name: `overview ${q}`, path: `/overview/?${q}` });
      if (args.only !== "overview")
        for (const st of FUNDS_STATES.filter((x) => !args.state || x.includes(args.state))) out.push({ name: `funds ${q} ${st}`, path: `/funds/?${q}${st ? `&${st}` : ""}` });
    }
  return out;
}

async function capture(browser: Browser, url: string) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(url, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 400));
  const text = await page.evaluate(() => {
    const parts: string[] = [];
    const main = document.querySelector("main");
    if (main) parts.push((main as HTMLElement).innerText);
    document.querySelectorAll('[role="dialog"]').forEach((d) => parts.push((d as HTMLElement).innerText));
    const filter = document.querySelector("header + div") as HTMLElement | null;
    if (filter) parts.push(filter.innerText);
    return parts.join("\n----\n");
  });
  await page.close();
  return text
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** 按行 LCS 对比，输出删除（−）与新增（＋）的行 */
function diff(a: string[], b: string[]) {
  const m = a.length;
  const n = b.length;
  const L = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      i += 1;
      j += 1;
    } else if (j < n && (i === m || L[i][j + 1] >= L[i + 1][j])) out.push(`＋ ${b[j++]}`);
    else out.push(`− ${a[i++]}`);
  }
  return out;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const list = cases();
  const report: string[] = [];
  const tally = new Map<string, number>();
  let failed = 0;
  for (const c of list) {
    const [a, b] = await Promise.all([capture(browser, ORIGINAL + c.path), capture(browser, REBUILT + c.path)]);
    const d = diff(a, b);
    if (d.length) {
      failed += 1;
      for (const l of new Set(d.map((x) => x.replace(/[\d,.+-]+/g, "#")))) tally.set(l, (tally.get(l) ?? 0) + 1);
      report.push(`✗ ${c.name}（${d.length} 行）\n${d.map((x) => `    ${x}`).join("\n")}`);
    } else report.push(`✓ ${c.name}（${a.length} 行一致）`);
  }
  await browser.close();
  const summary = `对照 ${list.length} 个页面状态：一致 ${list.length - failed}，不一致 ${failed}`;
  const top = [...tally].sort((x, y) => y[1] - x[1]).map(([l, k]) => `  ${String(k).padStart(3)} 个状态  ${l}`);
  const body = `${summary}\n\n差异行汇总（数字记为 #）：\n${top.join("\n")}\n\n${report.join("\n")}\n`;
  if (args.out) fs.writeFileSync(args.out, body);
  console.log(args.out ? summary : body);
  if (failed && !process.env.PARITY_EXPECT_DIFF) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
