// 组装本地预览：复制仓库中已发布的 V2.3 静态包（只读），再用本工程导出的
// 综合总览、资金管理、产权管理页覆盖同名路由。其余页面仍是原发布包。产物在 preview/，不入库。
import fs from "node:fs";
import path from "node:path";

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const published = path.resolve(here, "../v23");
const out = path.join(here, "out");
const dest = path.join(here, "preview", "v23");

if (!fs.existsSync(path.join(out, "funds", "index.html"))) {
  console.error("未找到 out/，请先运行 npm run build");
  process.exit(1);
}
fs.rmSync(path.join(here, "preview"), { recursive: true, force: true });
fs.cpSync(published, dest, { recursive: true });

// 两次构建的 _next 资源文件名带哈希，合并后互不覆盖。
fs.cpSync(path.join(out, "_next"), path.join(dest, "_next"), { recursive: true });
const ROUTES = ["overview", "investment", "funds", "property-rights", "international-business", "engineering-projects"];
for (const route of ROUTES) {
  fs.rmSync(path.join(dest, route), { recursive: true, force: true });
  fs.cpSync(path.join(out, route), path.join(dest, route), { recursive: true });
}
for (const f of ["index.html", "index.txt", "__next._full.txt", "__next.__PAGE__.txt", "__next._tree.txt"]) {
  if (fs.existsSync(path.join(out, f))) fs.copyFileSync(path.join(out, f), path.join(dest, f));
}
const version = JSON.parse(fs.readFileSync(path.join(published, "version.json"), "utf8"));
fs.writeFileSync(
  path.join(dest, "version.json"),
  `${JSON.stringify({ ...version, preview: "local", rebuilt: ROUTES }, null, 2)}\n`,
);
console.log(`已组装预览：${dest}`);
