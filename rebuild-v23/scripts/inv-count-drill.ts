/** 年度计划项目数下钻逐级合计核验。用法：BASE=<站点 v23 地址> npx tsx scripts/inv-count-drill.ts */
import puppeteer from "puppeteer-core";
const BASE = process.env.BASE ?? "http://127.0.0.1:4180/cooec-dashboard/v23";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/local/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage();
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/investment/?org=HQ&sub=1&asof=2026-11-13`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 1000));
  await p.evaluate(`[...document.querySelectorAll('[data-testid="inv-kpis"] button, [data-testid="inv-kpis"] [role="button"]')].find((e) => e.innerText.includes("年度计划项目数")).click()`);
  await new Promise((r) => setTimeout(r, 800));
  const read = async () => (await p.evaluate(`[...document.querySelectorAll('[data-testid="inv-count-composition"] tbody tr')].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.innerText.trim()))`)) as string[][];
  const top = await read();
  const sum = top.reduce((s, r) => s + Number(r[1].replace(/\D/g, "")), 0);
  console.log("总部下钻第一层：", top.map((r) => `${r[0]} ${r[1]}`).join("；"));
  console.log(`第一层合计 ${sum}（指标卡 45）${sum === 45 ? " ✓" : " ✗"}`);
  let bad = 0;
  for (let i = 0; i < top.length; i++) {
    const [name, c] = top[i];
    const n = Number(c.replace(/\D/g, ""));
    if (i > 0) {
      await p.keyboard.press("Escape");
      await new Promise((r) => setTimeout(r, 500));
      await p.evaluate(`[...document.querySelectorAll('[data-testid="inv-kpis"] button, [data-testid="inv-kpis"] [role="button"]')].find((e) => e.innerText.includes("年度计划项目数")).click()`);
      await new Promise((r) => setTimeout(r, 800));
    }
    await p.evaluate(`[...document.querySelectorAll('[data-testid="inv-count-composition"] tbody tr')][${i}].click()`);
    await new Promise((r) => setTimeout(r, 500));
    const sub = await read();
    const s2 = sub.reduce((s, r) => s + Number(r[1].replace(/\D/g, "")), 0);
    if (s2 !== n) bad++;
    console.log(`  ${name} ${n}：${sub.map((r) => `${r[0]} ${r[1]}`).join("；")}${s2 === n ? " ✓" : " ✗"}`);
  }
  console.log(`下钻逐级合计不平：${bad}`);
  await b.close();
})();
