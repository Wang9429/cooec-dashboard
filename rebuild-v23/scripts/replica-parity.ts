/**
 * 复刻页面对照：投资管理、国际化业务、工程项目管理在当前预览与 V2.3 原发布包中逐像素、逐文字比较，含下钻与弹窗。
 * 前提：当前预览 4180、原发布包 4173 均在运行。
 * 用法：npx tsx scripts/replica-parity.ts [--page=investment|international-business|engineering-projects] [--out=文件] [--diff=目录] [--text-only]
 *   --text-only：美化阶段只核对文字、操作结果与页面尺寸，不比较像素颜色。
 */
import fs from "node:fs";
import path from "node:path";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import sharp from "sharp";

const ORIGINAL = process.env.ORIGINAL_URL ?? "http://127.0.0.1:4173/cooec-dashboard/v23";
const CURRENT = process.env.PREVIEW_URL ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const only = arg("page");
const out = arg("out");
const diffDir = arg("diff");
const sizesArg = arg("sizes");
const textOnly = process.argv.includes("--text-only");

/** 操作：CSS 选择器，或 "text=文字"（点击文字完全相同的可点击元素），"select=选择器|选项序号"，或 "wait=毫秒" */
interface Scenario {
  page: string;
  q: string;
  steps?: string[];
}

const BASE_Q = ["org=HQ&sub=1&asof=2026-11-13", "org=ORG-A&sub=1&asof=2026-11-13", "org=HQ&sub=0&asof=2026-06-30", "org=ORG-B1&sub=0&asof=2026-10-15"];
const SIZES = (sizesArg ?? "1280x800,1440x900,1920x1080").split(",").map((s) => s.split("x").map(Number) as [number, number]);

const merge = (base: string, extra: string) => {
  const p = new URLSearchParams(base);
  for (const [k, v] of new URLSearchParams(extra)) p.set(k, v);
  return decodeURIComponent(p.toString());
};

const INV: Scenario[] = [
  ...BASE_Q.map((q) => ({ page: "investment", q })),
  ...["phase=pre", "phase=post", "ctab=progress", "midclass=2", "phase=pre&preclass=2", "phase=post&postclass=2", "stage=reserve", "itype=新建"].map((s) => ({
    page: "investment",
    q: merge(BASE_Q[0], s),
  })),
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-kpis"] button:nth-child(1)'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-kpis"] button:nth-child(2)'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-kpis"] button:nth-child(3)'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-kpis"] button:nth-child(4)'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-kpis"] button:nth-child(4)', '[data-testid="inv-subject-body"] tbody tr:nth-child(1)'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-kpis"] button:nth-child(1)', '[data-testid="inv-metric-tree"] [aria-label="展开"]'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-org-chart"] button[data-testid^="inv-bar-"]'] },
  { page: "investment", q: BASE_Q[0], steps: ["text=项目类型"] },
  { page: "investment", q: BASE_Q[0], steps: ["text=项目类型", '[data-testid="inv-type-chart"] button[data-testid^="inv-bar-"]'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-chart-pager"] button:last-child'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-mid-trend-open"]', "wait=600"] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-list-pager"] button:last-child'] },
  { page: "investment", q: BASE_Q[0], steps: ['[data-testid="inv-mid-exec"] th:nth-child(4) button'] },
];

const INTL: Scenario[] = [
  ...BASE_Q.map((q) => ({ page: "international-business", q })),
  ...["itab=cost", "org=ORG-A&sub=0", "asof=2026-03-31", "asof=2026-01-15"].map((s) => ({ page: "international-business", q: merge(BASE_Q[0], s) })),
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid="intl-rev-open"]'] },
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid="intl-award-open"]'] },
  { page: "international-business", q: BASE_Q[1], steps: ['[data-testid="intl-rev-open"]'] },
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid^="intl-award-bar-"]'] },
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid="intl-rev-open"]', '[data-testid="intl-drawer-table"] th:nth-child(2) button'] },
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid="intl-warn-pr"]'] },
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid="intl-warn-cy"]'] },
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid="intl-view-cost"]'] },
  { page: "international-business", q: BASE_Q[0], steps: ['[data-testid="intl-list-pager"] button:last-child'] },
  { page: "international-business", q: BASE_Q[0], steps: ['select=[data-testid="intl-project-unit"]|1'] },
  { page: "international-business", q: BASE_Q[0], steps: ['select=[data-testid="intl-award-unit"]|2'] },
];

const ENG: Scenario[] = [
  ...BASE_Q.map((q) => ({ page: "engineering-projects", q })),
  ...["edim=cat", "etab=budget", "etab=contract", "estat=在建", "eunit=ORG-A%2B", "ecat=海上安装", "asof=2026-01-15", "asof=2026-06-30&etab=budget", "org=ORG-A&sub=0"].map((s) => ({
    page: "engineering-projects",
    q: merge(BASE_Q[0], s),
  })),
  { page: "engineering-projects", q: BASE_Q[0], steps: ['[data-testid="eng-inbuild-count"]'] },
  { page: "engineering-projects", q: BASE_Q[0], steps: ['[data-testid="eng-project-list"] tbody tr:nth-child(1)'] },
  { page: "engineering-projects", q: BASE_Q[0], steps: ['[data-testid="eng-project-list"] tbody tr:nth-child(1)', "text=组织团队"] },
  { page: "engineering-projects", q: merge(BASE_Q[0], "etab=budget"), steps: ['[data-testid^="budget-expand-"]'] },
  { page: "engineering-projects", q: merge(BASE_Q[0], "etab=budget"), steps: ['[data-testid^="adjust-"]'] },
  { page: "engineering-projects", q: merge(BASE_Q[0], "etab=budget"), steps: ['[data-testid^="occupy-"]'] },
  { page: "engineering-projects", q: merge(BASE_Q[0], "etab=contract"), steps: ['[data-testid^="batch-"]'] },
  { page: "engineering-projects", q: BASE_Q[0], steps: ['[data-testid="eng-list-pager"] button:last-child'] },
  { page: "engineering-projects", q: BASE_Q[0], steps: ['[data-testid="eng-project-list"] th:nth-child(1) button'] },
  { page: "engineering-projects", q: BASE_Q[0], steps: ['select=select[aria-label="项目"]|2'] },
  { page: "engineering-projects", q: BASE_Q[0], steps: ['select=select[aria-label="项目状态"]|2'] },
  { page: "engineering-projects", q: BASE_Q[0], steps: ["click=#eng-dist-first"] },
];

const ALL: Scenario[] = [...INV, ...INTL, ...ENG];

async function act(page: Page, step: string) {
  if (step.startsWith("wait=")) return new Promise((r) => setTimeout(r, Number(step.slice(5))));
  if (step.startsWith("text=")) {
    const t = step.slice(5);
    const ok = await page.evaluate((txt) => {
      const els = [...document.querySelectorAll("button, a, [role=tab], summary, tr")] as HTMLElement[];
      const hit = els.filter((e) => e.innerText.trim() === txt).pop();
      if (!hit) return false;
      hit.click();
      return true;
    }, t);
    if (!ok) throw new Error(`找不到：${step}`);
  } else if (step === "click=#eng-dist-first") {
    const box = await page.$eval('[data-testid="eng-dist"] canvas', (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width };
    });
    await page.mouse.click(box.x + 140, box.y + 8 + 14);
  } else if (step.startsWith("select=")) {
    const [sel, idx] = step.slice(7).split("|");
    const val = await page.$eval(sel, (el, i) => (el as HTMLSelectElement).options[Number(i)]?.value ?? "", idx);
    await page.select(sel, val);
  } else {
    const el = await page.$(step);
    if (!el) throw new Error(`找不到：${step}`);
    await el.click();
  }
  await new Promise((r) => setTimeout(r, 450));
}

async function grab(browser: Browser, url: string, w: number, h: number, steps: string[]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  await page.goto(url, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 700));
  let error = "";
  for (const s of steps)
    try {
      await act(page, s);
    } catch (e) {
      error = String(e);
      break;
    }
  await new Promise((r) => setTimeout(r, 500));
  const text = await page.evaluate(() =>
    [document.querySelector("header + div"), document.querySelector("main"), document.querySelector("footer"), ...document.querySelectorAll('[role="dialog"]')]
      .map((n) => (n as HTMLElement | null)?.innerText ?? "")
      .join("\n----\n"),
  );
  const png = Buffer.from(await page.screenshot({ fullPage: !steps.length }));
  await page.close();
  return { text, png, error };
}

async function pixelDiff(a: Buffer, b: Buffer) {
  const [ra, rb] = await Promise.all([a, b].map((x) => sharp(x).raw().toBuffer({ resolveWithObject: true })));
  if (ra.info.width !== rb.info.width || ra.info.height !== rb.info.height)
    return { n: -1, mask: null as Buffer | null, info: ra.info, sizes: `${ra.info.width}x${ra.info.height} vs ${rb.info.width}x${rb.info.height}` };
  let n = 0;
  const mask = Buffer.from(rb.data);
  for (let i = 0; i < ra.data.length; i += ra.info.channels) {
    const d = ra.data[i] !== rb.data[i] || ra.data[i + 1] !== rb.data[i + 1] || ra.data[i + 2] !== rb.data[i + 2];
    if (d) {
      n += 1;
      mask[i] = 255;
      mask[i + 1] = 0;
      mask[i + 2] = 0;
    }
  }
  return { n, mask, info: ra.info, sizes: "" };
}

function textDiff(a: string, b: string) {
  const la = a.split("\n");
  const lb = b.split("\n");
  for (let i = 0; i < Math.max(la.length, lb.length); i++) if (la[i] !== lb[i]) return `第${i + 1}行：原「${la[i] ?? ""}」｜现「${lb[i] ?? ""}」`;
  return "";
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const lines: string[] = [];
  let failed = 0;
  let total = 0;
  if (diffDir) fs.mkdirSync(diffDir, { recursive: true });
  for (const [w, h] of SIZES)
    for (const s of ALL.filter((x) => !only || x.page === only)) {
      const p = `/${s.page}/?${s.q}`;
      const steps = s.steps ?? [];
      const [a, b] = [await grab(browser, ORIGINAL + p, w, h, steps), await grab(browser, CURRENT + p, w, h, steps)];
      const px = await pixelDiff(a.png, b.png);
      const td = textDiff(a.text, b.text);
      const ok = (textOnly || px.n === 0) && !td && a.error === b.error;
      total += 1;
      if (!ok) failed += 1;
      const label = `${w}x${h} ${p}${steps.length ? ` [${steps.join(" → ")}]` : ""}`;
      lines.push(
        `${ok ? "SAME" : "DIFF"} ${label}${px.n && !textOnly ? ` 像素差 ${px.n < 0 ? px.sizes : px.n}` : ""}${textOnly && px.n < 0 ? ` 尺寸 ${px.sizes}` : ""}${td ? ` 文字 ${td}` : ""}${a.error || b.error ? ` 操作 原:${a.error} 现:${b.error}` : ""}`,
      );
      if (!ok && diffDir) {
        const base = path.join(diffDir, `${String(total).padStart(3, "0")}-${w}`);
        fs.writeFileSync(`${base}-a.png`, a.png);
        fs.writeFileSync(`${base}-b.png`, b.png);
        if (px.mask) await sharp(px.mask, { raw: px.info }).png().toFile(`${base}-diff.png`);
      }
      console.log(lines[lines.length - 1]);
    }
  await browser.close();
  lines.push(`合计 ${total} 项，不一致 ${failed} 项`);
  console.log(lines[lines.length - 1]);
  if (out) fs.writeFileSync(out, `${lines.join("\n")}\n`);
  process.exit(failed ? 1 : 0);
}

main();
