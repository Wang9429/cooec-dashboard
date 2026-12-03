# V2.3 资金管理页与综合总览（局部重建源码）

V2.3 原始源码（409c48e / ab3b7e2）未找到。本工程只重建「综合总览」和「资金管理」两页及其所需查询、组件；
其余页面仍使用仓库中已发布的 `v23/` 静态包（只读参照，不修改）。

- 基线提交：按原 V2.3 口径逐页移植，与原站 240 个页面状态逐行文字一致。
- 本轮提交：落实资金集中度、经营现金流（资金单据口径）、账户、收付款单据、逾期未付款、文案七项新口径。

## 命令

```bash
npm ci                 # 按 package-lock.json 安装
npm run typecheck      # TypeScript 检查
npm run validate       # 口径校验（直接调用页面查询函数）
npm run build          # 静态导出到 out/，basePath=/cooec-dashboard/v23
npm run check          # typecheck + validate + build
npm run preview        # 组装 preview/（原 v23 静态包 + 本工程两页），本地 http://127.0.0.1:4180/cooec-dashboard/v23/
npm run e2e            # 页面核对（需 preview 运行中）：总览与资金页数字一致、单据可打开、截至日不取未来数据
npm run serve:original # 原站 v23 本地服务 http://127.0.0.1:4173/cooec-dashboard/v23/
npm run ocf:explain -- --org=HQ --sub=1 --asof=2026-11-13   # 经营现金流逐笔复算与核对（含三对内部往来、零值依据）
npm run overview:cards # 总览投资、国际化、工程三张卡片与原版对照（文字、像素、“查看”跳转；需两个服务都在运行）
PARITY_EXPECT_DIFF=1 npm run parity -- --out=差异.txt   # 与原站逐行对照（需两个服务都在运行）
```

`e2e`、`parity`、`overview:cards` 需要本机 Chrome（默认 `/usr/local/bin/google-chrome`，可用 `CHROME_PATH` 指定）。

本轮只做本地预览，不发布公网；`out/`、`preview/` 不入库。

## 数据

- `data/v23-seed.json`：从原发布包提取的合成种子数据（`npm run extract-seed`）。
- `src/data/supplement.ts`：本轮新增合成样本，统一批次标记 `SYN-2026H2-FUNDS`，页面以「合成补充」标注。
  包括存款限额配置、党费／工会经费／团费账户、加元账户、2026 年 7—10 月收付流水、收付款确认单、供应商主数据与外资供应商应付。

## 目录

- `src/lib/funds.ts`：资金页与总览共用的查询（集中度、经营现金流、币种分组、逾期等）。
- `src/components/overview-page.tsx`、`src/components/funds/*`：页面组件。
- `scripts/validate.ts`、`scripts/e2e.ts`、`scripts/parity.ts`：校验与对照。
