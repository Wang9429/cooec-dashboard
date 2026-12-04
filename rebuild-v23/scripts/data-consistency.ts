/**
 * 前后业务数据一致性：同一页面状态分别在基线与当前预览中读取
 *   1) 全部表格行（逐页翻到最后一页后合并，消除每页行数差异）；
 *   2) 表格以外的全部数字（指标、图例、图表标签）。
 * 两边逐项比较，输出差异。
 * 用法：BASELINE_URL=http://127.0.0.1:4183 PREVIEW_URL=http://127.0.0.1:4180 npx tsx scripts/data-consistency.ts [--size=1440x900]
 */
import puppeteer, { type Page } from "puppeteer-core";

const CHROME = process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome";
const arg = (k: string, d = "") => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const BASE_A = (process.env.BASELINE_URL ?? "http://127.0.0.1:4183") + "/cooec-dashboard/v23";
const BASE_B = (process.env.PREVIEW_URL ?? "http://127.0.0.1:4180") + "/cooec-dashboard/v23";
const [W, H] = arg("size", "1440x900").split("x").map(Number);

const QS = [
  "org=HQ&sub=1&asof=2026-11-13",
  "org=ORG-A&sub=1&asof=2026-11-13",
  "org=ORG-D&sub=1&asof=2026-11-13",
  "org=HQ&sub=0&asof=2026-06-30",
  "org=ORG-B1&sub=0&asof=2026-10-15",
  "org=HQ&sub=1&asof=2026-03-31",
  "org=HQ&sub=1&asof=2026-01-15",
  "org=ORG-E&sub=1&asof=2026-09-30",
];
const STATES: string[] = [];
for (const q of QS) {
  STATES.push(`overview/?${q}`, `investment/?${q}`, `property-rights/?${q}`, `international-business/?${q}`, `international-business/?${q}&itab=cost`);
  for (const t of ["", "&ftab=flow", "&ftab=flow&fspan=month", "&ftab=due", "&ftab=due&fpay=外资", "&fdim=ccy", "&fdim=acctType", "&fmetric=roe", "&fmetric=revenue", "&fmetric=balance", "&felim=1"])
    STATES.push(`funds/?${q}${t}`);
}
for (const q of QS.slice(0, 4))
  for (const p of ["phase=pre", "phase=post", "phase=mid&ctab=progress", "phase=pre&preclass=2", "phase=mid&midclass=2", "phase=post&postclass=2", "itype=技术改造"])
    STATES.push(`investment/?${q}&${p}`);

interface Snap {
  rows: string[];
  nums: string[];
}

async function snap(page: Page, url: string): Promise<Snap> {
  await page.goto(url, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 600));
  const rows = new Set<string>();
  const grab = async () => {
    const got = await page.evaluate(function () {
      const roots = Array.from(document.querySelectorAll('main, [role="dialog"]'));
      const out: string[] = [];
      roots.forEach(function (root) {
        root.querySelectorAll("table:not([aria-hidden]) tbody tr").forEach(function (tr) {
          const t = (tr as HTMLElement).innerText.replace(/\s+/g, " ").trim();
          if (t) out.push(t);
        });
      });
      return out;
    });
    for (const r of got) rows.add(r);
  };
  await grab();
  for (let i = 0; i < 8; i++) {
    for (let guard = 0; guard < 40; guard++) {
      const clicked = await page.evaluate(function (idx) {
        const roots = Array.from(document.querySelectorAll('main, [role="dialog"]'));
        const btns: HTMLButtonElement[] = [];
        roots.forEach(function (root) {
          root.querySelectorAll("button").forEach(function (b) {
            if (b.textContent?.trim() === "下一页" || b.getAttribute("aria-label") === "下一页") btns.push(b as HTMLButtonElement);
          });
        });
        const b = btns[idx];
        if (!b || b.disabled) return false;
        b.click();
        return true;
      }, i);
      if (!clicked) break;
      await new Promise((r) => setTimeout(r, 150));
      await grab();
    }
  }
  const nums = await page.evaluate(function () {
    const roots = Array.from(document.querySelectorAll('main, [role="dialog"]'));
    const out: string[] = [];
    roots.forEach(function (root) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n = walker.nextNode();
      while (n) {
        const el = n.parentElement;
        if (el && !el.closest("table") && !el.closest("[aria-hidden]") && el.getClientRects().length) {
          const t = n.textContent ?? "";
          const pager = /共\s*\d+\s*(条|个单位)|第\s*\d+\/\d+\s*页/.test(el.textContent ?? "") || (el.closest("button") && /^\d+$/.test(t.trim()));
          if (!pager) {
            const m = t.match(/[−+-]?\d[\d,]*(\.\d+)?%?/g);
            if (m) m.forEach(function (x) { out.push(x); });
          }
        }
        n = walker.nextNode();
      }
      root.querySelectorAll("svg text").forEach(function (s) {
        const m = (s.textContent ?? "").match(/[−+-]?\d[\d,]*(\.\d+)?%?/g);
        if (m) m.forEach(function (x) { out.push(`svg:${x}`); });
      });
    });
    return out;
  });
  return { rows: [...rows].sort(), nums: [...new Set(nums)].sort() };
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const pa = await browser.newPage();
  const pb = await browser.newPage();
  await pa.setViewport({ width: W, height: H });
  await pb.setViewport({ width: W, height: H });
  let rowTotal = 0;
  let diffStates = 0;
  for (const s of STATES) {
    const [a, b] = [await snap(pa, `${BASE_A}/${s}`), await snap(pb, `${BASE_B}/${s}`)];
    rowTotal += b.rows.length;
    const rowLost = a.rows.filter((r) => !b.rows.includes(r));
    const rowNew = b.rows.filter((r) => !a.rows.includes(r));
    const numLost = a.nums.filter((r) => !b.nums.includes(r));
    const numNew = b.nums.filter((r) => !a.nums.includes(r));
    const tag = `${s}  行 ${a.rows.length}/${b.rows.length}`;
    if (rowLost.length || rowNew.length || numLost.length || numNew.length) {
      diffStates++;
      console.log(`△ ${tag}`);
      for (const r of rowLost) console.log(`    行-  ${r}`);
      for (const r of rowNew) console.log(`    行+  ${r}`);
      if (numLost.length) console.log(`    数-  ${numLost.join("  ")}`);
      if (numNew.length) console.log(`    数+  ${numNew.join("  ")}`);
    } else console.log(`✓ ${tag}`);
  }
  console.log(`\n${STATES.length} 个页面状态，表格行合计 ${rowTotal}，有差异 ${diffStates} 个`);
  await browser.close();
}

void main();
