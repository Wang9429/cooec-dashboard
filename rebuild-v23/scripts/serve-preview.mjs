// 本地静态预览：把 /cooec-dashboard/ 映射到指定目录，仅监听回环地址。
// 用法：node scripts/serve-preview.mjs [根目录=preview] [端口=4180]
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "preview");
const port = Number(process.argv[3] ?? 4180);
const PREFIX = "/cooec-dashboard";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function resolve(urlPath) {
  if (!urlPath.startsWith(`${PREFIX}/`) && urlPath !== PREFIX) return null;
  const rel = decodeURIComponent(urlPath.slice(PREFIX.length)) || "/";
  const file = path.join(root, rel);
  if (!file.startsWith(root)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    const idx = path.join(file, "index.html");
    return fs.existsSync(idx) ? idx : null;
  }
  if (fs.existsSync(file)) return file;
  if (fs.existsSync(`${file}.html`)) return `${file}.html`;
  return null;
}

http
  .createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://localhost");
    if (u.pathname === "/" || u.pathname === PREFIX) {
      res.writeHead(302, { location: `${PREFIX}/` });
      return res.end();
    }
    const file = resolve(u.pathname);
    if (!file) {
      const nf = path.join(root, "404.html");
      res.writeHead(404, { "content-type": TYPES[".html"] });
      return res.end(fs.existsSync(nf) ? fs.readFileSync(nf) : "Not Found");
    }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, "127.0.0.1", () => {
    console.log(`预览：http://127.0.0.1:${port}${PREFIX}/v23/  （根目录 ${root}）`);
  });
