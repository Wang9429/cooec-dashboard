# V2.3 资金管理、综合总览与产权管理页（局部重建源码）

V2.3 原始源码（409c48e / ab3b7e2）未找到。本工程只重建「综合总览」「资金管理」「产权管理」三页及其所需查询、组件；
其余页面仍使用仓库中已发布的 `v23/` 静态包（只读参照，不修改）。

- 基线提交：按原 V2.3 口径逐页移植，与原站 240 个页面状态逐行文字一致。
- 口径提交：落实资金集中度、经营现金流（按收付款确认单计算）、账户、收付款单据、逾期未付款、文案七项新口径。
- 展示优化：业务区域不再逐条标注合成数据、限额配置及口径说明，统一放在页面底部「合成数据」标识和「数据说明」；
  补齐账户分类与供应商企业性质主数据；2026—2027 年度演示存款限额调整为 20 亿元。资金管理、综合总览以 `cf6a94b` 定稿。
- 产权管理复刻：按原 V2.3 发布包逐项移植（企业名称筛选、企业类型分类、产权登记事项、自适应分页、详情弹窗），
  `npm run property:parity` 在 3 种分辨率、11 个企业、10 个查询日下与原站文字、逐页事项、详情弹窗和整屏像素一致。

## 命令

```bash
npm ci                 # 按 package-lock.json 安装
npm run typecheck      # TypeScript 检查
npm run validate       # 口径校验（直接调用页面查询函数）
npm run build          # 静态导出到 out/，basePath=/cooec-dashboard/v23
npm run check          # typecheck + validate + build
npm run preview        # 组装 preview/（原 v23 静态包 + 本工程三页），本地 http://127.0.0.1:4180/cooec-dashboard/v23/
npm run e2e            # 页面核对（需 preview 运行中）：总览与资金页数字一致、展示清理、分类完整、逾期三类合计、收付款下钻
npm run serve:original # 原站 v23 本地服务 http://127.0.0.1:4173/cooec-dashboard/v23/
npm run ocf:explain -- --org=HQ --sub=1 --asof=2026-11-13   # 经营现金流逐笔复算与核对（含三对内部往来、零值依据）
npm run overview:cards # 总览投资、国际化、工程三张卡片与原版对照（文字、像素、“查看”跳转；需两个服务都在运行）
PARITY_EXPECT_DIFF=1 npm run parity -- --out=差异.txt   # 与原站逐行对照（需两个服务都在运行）
npm run property:parity -- --mode=replica|modified       # 产权管理与原站对照（需两个服务都在运行）
BASELINE_URL=… npm run frozen:parity                     # 资金管理、综合总览与定稿版本逐像素对照（定稿版本预览默认 4181）
```

`e2e`、`parity`、`overview:cards` 需要本机 Chrome（默认 `/usr/local/bin/google-chrome`，可用 `CHROME_PATH` 指定）。

本轮只做本地预览，不发布公网；`out/`、`preview/` 不入库。

## 数据

- `data/v23-seed.json`：从原发布包提取的合成种子数据（`npm run extract-seed`）。
- `data/v23-property-seed.json`：同一发布包中的产权主体分类快照与产权登记事项台账（同一命令导出，原样保留）。
- `src/data/supplement.ts`：局部重建新增的合成样本，统一批次标记 `SYN-2026H2-FUNDS`，页面不逐条标注。
  包括存款限额配置、党费／工会经费／团费账户、加元账户、2026 年 7—10 月收付流水、收付款确认单、供应商主数据与外资供应商应付，
  以及 Demo 主数据补齐：
  - `accountMasterPatches`：原种子中缺失的账户分类属性和账户用途，只填空字段，不覆盖已有值。
  - `supplierMaster`：供应商编码、展示名称、企业性质（国企／民营／外资）与企业规模分开登记；
    应付台账的来源名称（含人为添加的「（合成）」「（中小企业）」等）作为别名精确对应到编码，不按名称关键词推断性质。

### 演示参数

| 项目 | 值 | 说明 |
| --- | --- | --- |
| 存款限额 DQ-2025 | 11 亿元 | 2025-07-01～2026-06-30 |
| 存款限额 DQ-2026 | 20 亿元 | 2026-07-01～2027-06-30，Demo 演示参数，不代表真实协议限额 |
| 存款限额 DQ-2027 | 20 亿元 | 2027-07-01～2028-06-30，尚未生效 |

验收基准（总部含下级、2026-11-13）：财务公司存款 158,060.00 万元 ÷ 限额 200,000.00 万元 = 79.03%；
超过 100% 的场景由 `npm run validate` 用独立限额模拟核对。

### 完整性

主数据缺失时不自动归类：账户分类缺失显示「未提供／未分类」，供应商未登记性质只计入全部企业。
`npm run validate` 检查 Demo 数据中这些兜底类别不出现、三类企业逾期之和等于全部企业。

供应商展示名称只取供应商主数据的 `name`，应付台账中的来源名称作为别名映射到供应商编码；改名只改主数据，不改编码、性质、规模和应付记录。
币种分布固定按 人民币、美元、加元、其他 排列，「其他」在最后；其余维度按余额从高到低。

## 目录

- `src/lib/funds.ts`：资金页与总览共用的查询（集中度、经营现金流、币种分组、逾期等）。
- `src/components/overview-page.tsx`、`src/components/funds/*`：页面组件。
- `scripts/validate.ts`、`scripts/e2e.ts`、`scripts/parity.ts`：校验与对照。
