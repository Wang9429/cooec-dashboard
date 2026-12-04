/**
 * 资金页局部重建新增的合成样本（批次 SYN-2026H2-FUNDS）。
 * 全部为演示用合成数据，不代表任何真实系统或真实协议；业务区域不逐条标注，
 * 统一由页面底部“合成数据”标识和“数据说明”说明。
 */
import { seed } from "./seed";
import type {
  Account,
  AccountBalance,
  CashFlowClass,
  DepositQuota,
  FundDoc,
  FxRate,
  Merchant,
  Org,
  PayableObligation,
  Source,
  SupplierMaster,
  Transaction,
} from "./types";

export const SUP_BATCH = "SYN-2026H2-FUNDS";

const DOC_SOURCE = "SRC-SUP-DOC";
/** 确认单台账覆盖期间：2026-01-01 起至 2026-11-13；此前的流水没有确认单。 */
export const DOC_LEDGER_FROM = "2026-01-01";
export const DOC_LEDGER_TO = "2026-11-13";

const SNAP_DATES = [
  "2025-12-31",
  "2026-01-31",
  "2026-02-28",
  "2026-03-31",
  "2026-04-30",
  "2026-05-31",
  "2026-06-30",
  "2026-11-13",
];

function supSource(id: string, system: string, bizDate: string): Source {
  return { id, system, recordNo: id.replace(/^SRC-/, ""), bizDate, version: "V1", batch: SUP_BATCH };
}

/* ---------------- 1. 金融服务框架协议存款限额 ---------------- */

/** DQ-2026 的 20 亿元为 Demo 演示参数，不代表真实协议限额。 */
export const depositQuotas: DepositQuota[] = [
  {
    id: "DQ-2025",
    agreement: "金融服务框架协议（2025—2026年度，合成）",
    amount: 1_100_000_000,
    effective: "2025-07-01",
    expiry: "2026-06-30",
    src: "SRC-SUP-QUOTA",
    syn: SUP_BATCH,
  },
  {
    id: "DQ-2026",
    agreement: "金融服务框架协议（2026—2027年度，合成）",
    amount: 2_000_000_000,
    effective: "2026-07-01",
    expiry: "2027-06-30",
    src: "SRC-SUP-QUOTA",
    syn: SUP_BATCH,
  },
  {
    id: "DQ-2027",
    agreement: "金融服务框架协议（2027—2028年度，合成，未生效）",
    amount: 2_000_000_000,
    effective: "2027-07-01",
    expiry: "2028-06-30",
    src: "SRC-SUP-QUOTA",
    syn: SUP_BATCH,
  },
];

/* ---------------- 2. 党费、工会、团费账户及加元账户 ---------------- */

function supAccount(a: Omit<Account, "groupId" | "poolRole" | "syn" | "kind" | "specialUse"> & { groupId?: string }): Account {
  return {
    kind: "bank",
    poolRole: "retained",
    specialUse: null,
    syn: SUP_BATCH,
    ...a,
    groupId: a.groupId ?? a.id,
  };
}

/** 党群账户登记表（合成）。 */
const partyUnionRegister: Account[] = [
  supAccount({
    id: "ACC-HQ-PARTY",
    name: "总部党费专户",
    orgId: "HQ",
    entityId: "LE-HQ",
    bank: "工商银行",
    ccy: "CNY",
    purpose: "党费收缴及使用",
    usage: "党费",
    maskedNo: "**** 2207",
    bankNature: "中资行",
    region: "境内",
    country: "中国",
    institutionClass: "商业银行",
    acctType: "专户",
  }),
  supAccount({
    id: "ACC-HQ-UNION",
    name: "总部工会经费账户",
    orgId: "HQ",
    entityId: "LE-HQ",
    bank: "建设银行",
    ccy: "CNY",
    purpose: "工会经费收支",
    usage: "工会经费",
    maskedNo: "**** 5318",
    bankNature: "中资行",
    region: "境内",
    country: "中国",
    institutionClass: "商业银行",
    acctType: "基本户",
  }),
  supAccount({
    id: "ACC-HQ-YOUTH",
    name: "总部团费账户",
    orgId: "HQ",
    entityId: "LE-HQ",
    bank: "工商银行",
    ccy: "CNY",
    purpose: "团费收缴及使用",
    usage: "团费",
    maskedNo: "**** 2264",
    bankNature: "中资行",
    region: "境内",
    country: "中国",
    institutionClass: "商业银行",
    acctType: "专户",
  }),
  supAccount({
    id: "ACC-A-PARTY",
    name: "下属单位A党费专户",
    orgId: "ORG-A",
    entityId: "LE-A",
    bank: "农业银行",
    ccy: "CNY",
    purpose: "党费收缴及使用",
    usage: "党费",
    maskedNo: "**** 7741",
    bankNature: "中资行",
    region: "境内",
    country: "中国",
    institutionClass: "商业银行",
    acctType: "专户",
  }),
];

/** 补充银行账户清单（合成）。工会经费账户在两份清单中重复出现，按账户编码去重。 */
const extraBankList: Account[] = [
  partyUnionRegister[1],
  supAccount({
    id: "ACC-E-CAD",
    name: "下属单位E加元户",
    orgId: "ORG-E",
    entityId: "LE-E",
    bank: "加拿大皇家银行",
    ccy: "CAD",
    purpose: "加元项目结算",
    usage: "境外项目结算",
    maskedNo: "**** 0619",
    bankNature: "外资行",
    region: "境外",
    country: "加拿大",
    institutionClass: "商业银行",
    acctType: "一般户",
  }),
];

export const supplementAccountLists: { name: string; accounts: Account[] }[] = [
  { name: "党群账户登记表", accounts: partyUnionRegister },
  { name: "补充银行账户清单", accounts: extraBankList },
];

/**
 * 原 V2.3 合成账户主数据中缺失的分类属性（Demo 主数据补齐）。只补空字段，已有值不覆盖；
 * 未补齐的空字段在分布中仍显示为缺失类别，不自动归入某一类。
 */
export const accountMasterPatches: Record<
  string,
  Partial<Pick<Account, "region" | "country" | "acctType" | "bankNature" | "usage">>
> = {
  "ACC-J-1": { region: "境内", country: "中国", acctType: "基本户" },
  /* 以下账户原只有说明性文字，没有登记账户用途 */
  "ACC-HQ-FC": { usage: "资金归集存款" },
  "ACC-C-FC": { usage: "资金归集存款" },
  "ACC-D-FC": { usage: "资金归集存款" },
  "ACC-F-FC": { usage: "资金归集存款" },
  "ACC-HQ-2-EUR": { usage: "外币结算" },
  "ACC-OV-CNY": { usage: "跨境人民币结算" },
};

/** 各快照日余额（原币，元），顺序同 SNAP_DATES。 */
const balancePlan: Record<string, number[]> = {
  "ACC-HQ-PARTY": [3_620_000, 3_710_000, 3_804_000, 3_655_000, 3_742_000, 3_830_000, 3_912_000, 4_065_000],
  "ACC-HQ-UNION": [12_180_000, 12_450_000, 11_960_000, 12_240_000, 12_520_000, 12_310_000, 12_605_000, 12_890_000],
  "ACC-HQ-YOUTH": [352_000, 358_000, 361_000, 349_000, 355_000, 362_000, 366_000, 371_000],
  "ACC-A-PARTY": [826_000, 839_000, 845_000, 832_000, 851_000, 860_000, 868_000, 884_000],
  "ACC-E-CAD": [1_760_000, 1_802_000, 1_845_000, 1_790_000, 1_826_000, 1_871_000, 1_903_000, 1_955_000],
};

export const supplementBalances: AccountBalance[] = Object.entries(balancePlan).flatMap(([accountId, values]) =>
  values.map((balance, i) => ({
    accountId,
    date: SNAP_DATES[i],
    balance,
    src: `SRC-SUP-ACC-${accountId.replace(/^ACC-/, "")}-${SNAP_DATES[i].replaceAll("-", "")}`,
  })),
);

const cadRates = [5.18, 5.21, 5.24, 5.27, 5.25, 5.22, 5.26, 5.12];
export const supplementFx: FxRate[] = SNAP_DATES.map((date, i) => ({
  ccy: "CAD",
  date,
  rate: cadRates[i],
  type: "合成期末汇率",
  syn: SUP_BATCH,
}));

/* ---------------- 3. 供应商主数据与外资应付 ---------------- */

type SupplierInput = Omit<SupplierMaster, "syn" | "aliases"> & { aliases?: string[] };
const supplier = (s: SupplierInput): SupplierMaster => ({ ...s, aliases: [s.name, ...(s.aliases ?? [])], syn: SUP_BATCH });

/**
 * name 为展示名称；aliases 为应付台账中登记的来源名称（含人为添加的属性说明）。
 * 中小企业是企业规模，不决定企业性质；natureSource 注明“Demo 补齐”的为按模拟业务背景补登的性质。
 */
export const supplierMaster: SupplierMaster[] = [
  supplier({ code: "GYS-0001", name: "海工装备配套公司", aliases: ["海工装备配套公司（国企）"], nature: "国企", scale: null, natureSource: "供应商主数据：国有控股" }),
  supplier({ code: "GYS-0002", name: "境外工程服务商庚", aliases: ["海外国企供应商"], nature: "国企", scale: null, natureSource: "供应商主数据：国有控股" }),
  supplier({ code: "GYS-0003", name: "民营船舶服务社", nature: "民营", scale: null, natureSource: "供应商主数据：民营" }),
  supplier({ code: "GYS-0004", name: "加工服务供应商", nature: "民营", scale: null, natureSource: "供应商主数据：民营" }),
  supplier({ code: "GYS-0005", name: "工程技术服务商己", aliases: ["缺少到期日的民营供应商"], nature: "民营", scale: null, natureSource: "供应商主数据：民营" }),
  supplier({ code: "GYS-0006", name: "海洋工程物资供应商戊", aliases: ["未标注性质供应商"], nature: "民营", scale: null, natureSource: "供应商主数据：民营（Demo 补齐）" }),
  supplier({ code: "GYS-0007", name: "外资海洋装备服务商", aliases: ["外资海洋装备服务商（合成）"], nature: "外资", scale: null, natureSource: "供应商主数据：外商投资" }),
  supplier({ code: "GYS-0008", name: "外资检测认证机构", aliases: ["外资检测认证机构（合成）"], nature: "外资", scale: null, natureSource: "供应商主数据：外商投资" }),
  supplier({ code: "GYS-0009", name: "钢构分包商甲", aliases: ["钢构分包商甲（中小企业）"], nature: "民营", scale: "中小企业", natureSource: "供应商主数据：民营（Demo 补齐）" }),
  supplier({ code: "GYS-0010", name: "设备维保商乙", aliases: ["设备维保商乙（中小企业）"], nature: "国企", scale: "中小企业", natureSource: "供应商主数据：地方国有控股（Demo 补齐）" }),
  supplier({ code: "GYS-0011", name: "检测服务商丙", aliases: ["检测服务商丙（中小企业）"], nature: "外资", scale: "中小企业", natureSource: "供应商主数据：外商投资（Demo 补齐）" }),
  supplier({ code: "GYS-0012", name: "物流服务商丁", aliases: ["物流服务商丁（中小企业）"], nature: "民营", scale: "中小企业", natureSource: "供应商主数据：民营（Demo 补齐）" }),
];

export const supplementPayables: PayableObligation[] = [
  {
    id: "PAY-FDI-1",
    orgId: "ORG-E",
    entityId: "LE-E",
    supplier: "外资海洋装备服务商（合成）",
    scope: "general",
    ccy: "EUR",
    installments: [
      {
        id: "PAY-FDI-1-1",
        label: "设备维保服务费 HT-FDI-2026-031",
        fact: "服务验收 2026-08-31",
        due: "2026-09-30",
        amount: 120_000,
        disputed: 0,
        discharges: [{ date: "2026-10-15", amount: 20_000, method: "银行转账" }],
      },
    ],
    src: "SRC-SUP-PAYABLE",
    syn: SUP_BATCH,
  },
  {
    id: "PAY-FDI-2",
    orgId: "ORG-B1",
    entityId: "LE-B",
    supplier: "外资检测认证机构（合成）",
    scope: "general",
    ccy: "CNY",
    installments: [
      {
        id: "PAY-FDI-2-1",
        label: "检测认证费 HT-FDI-2026-012",
        fact: "报告交付 2026-05-20",
        due: "2026-06-30",
        amount: 350_000,
        disputed: 0,
        discharges: [{ date: "2026-08-20", amount: 100_000, method: "银行转账" }],
      },
    ],
    src: "SRC-SUP-PAYABLE",
    syn: SUP_BATCH,
  },
];

/* ---------------- 4. 2026年7—10月收付流水及内部经营往来 ---------------- */

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h >>> 0;
}

const OPERATING_DAY: Record<string, number> = {
  工程款收款: 20,
  采购及分包付款: 12,
  职工薪酬: 10,
  税费缴纳: 15,
};

const SUP_MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10"];

function monthEnd(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** 以同一账户、同一类别 2026年1—6月的月均额为基数，生成 7—10 月流水。 */
function buildMonthlyTx(): Transaction[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of seed.transactions) {
    if (t.status !== "success" || t.internal || !(t.category in OPERATING_DAY)) continue;
    if (t.date < "2026-01-01" || t.date > "2026-06-30") continue;
    const k = `${t.accountId}|${t.category}|${t.direction}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: Transaction[] = [];
  for (const month of SUP_MONTHS) {
    let seq = 0;
    for (const [k, rows] of [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const [accountId, category, direction] = k.split("|");
      const avg = rows.reduce((s, r) => s + r.amount, 0) / 6;
      const factor = 0.85 + (hash(`${k}|${month}`) % 3000) / 10000;
      const amount = Math.max(1000, Math.round((avg * factor) / 1000) * 1000);
      const sample = rows[hash(`${k}|${month}|cp`) % rows.length];
      seq += 1;
      out.push({
        id: `TX-S-${month.replace("-", "")}-${String(seq).padStart(3, "0")}`,
        accountId,
        date: `${month}-${String(OPERATING_DAY[category]).padStart(2, "0")}`,
        direction: direction as "in" | "out",
        amount,
        ccy: sample.ccy,
        counterparty: sample.counterparty,
        category,
        status: "success",
        internal: false,
        memo: sample.memo,
        src: `SRC-TX-${month}`,
        syn: SUP_BATCH,
      });
    }
  }
  return out;
}

interface InternalPair {
  date: string;
  payer: string;
  payee: string;
  amount: number;
  memo: string;
}

/** 海工内部经营往来（付款方、收款方各一笔流水和一张确认单）。 */
const internalPairs: InternalPair[] = [
  { date: "2026-08-18", payer: "ACC-HQ-1", payee: "ACC-A-2", amount: 1_000_000, memo: "技术服务费" },
  { date: "2026-09-12", payer: "ACC-B-2", payee: "ACC-C1-1", amount: 450_000, memo: "分包工程款" },
  { date: "2026-10-09", payer: "ACC-D-1", payee: "ACC-H-1", amount: 280_000, memo: "设备租赁费" },
];

const orgById = new Map<string, Org>(seed.orgs.map((o) => [o.id, o]));
const accountById = new Map<string, Account>(seed.accounts.map((a) => [a.id, a]));

export function orgLabel(id: string): string {
  const name = orgById.get(id)?.name ?? id;
  return name.startsWith("下属三级单位") ? name : name.startsWith("下属单位") ? `所属单位${name.slice(4)}` : name;
}

/** 内部往来流水对应的对方管理组织（来自往来定义，不按名称识别）。 */
export const internalPartnerOrg = new Map<string, string>();

function buildInternalTx(): Transaction[] {
  return internalPairs.flatMap((p, i) => {
    const payer = accountById.get(p.payer)!;
    const payee = accountById.get(p.payee)!;
    const base = {
      date: p.date,
      amount: p.amount,
      ccy: "CNY",
      status: "success",
      internal: false,
      memo: p.memo,
      src: `SRC-TX-${p.date.slice(0, 7)}`,
      syn: SUP_BATCH,
    };
    const no = String(i + 1).padStart(2, "0");
    internalPartnerOrg.set(`TX-SI-${no}-P`, payee.orgId);
    internalPartnerOrg.set(`TX-SI-${no}-R`, payer.orgId);
    return [
      {
        ...base,
        id: `TX-SI-${no}-P`,
        accountId: p.payer,
        direction: "out" as const,
        counterparty: orgLabel(payee.orgId),
        category: "经营付款",
      },
      {
        ...base,
        id: `TX-SI-${no}-R`,
        accountId: p.payee,
        direction: "in" as const,
        counterparty: orgLabel(payer.orgId),
        category: "经营收款",
      },
    ];
  });
}

export const supplementTransactions: Transaction[] = [...buildMonthlyTx(), ...buildInternalTx()].sort((a, b) =>
  a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1,
);

export const supplementSources: Record<string, Source> = Object.fromEntries(
  [
    ...SUP_MONTHS.map((m) => ({
      ...supSource(`SRC-TX-${m}`, "财务云收付交易（合成补充，仅经营类）", monthEnd(m)),
      coverage: "经营类" as const,
    })),
    supSource("SRC-SUP-QUOTA", "金融服务框架协议台账（合成）", "2026-11-13"),
    supSource("SRC-SUP-PAYABLE", "应付台账（合成补充）", "2026-11-13"),
    { ...supSource(DOC_SOURCE, "收付款确认单（合成）", DOC_LEDGER_TO), from: DOC_LEDGER_FROM },
    ...supplementBalances.map((b) => supSource(b.src, "账户余额快照（合成补充）", b.date)),
  ].map((s) => [s.id, s]),
);

/* ---------------- 5. 收款确认单 / 付款确认单 ---------------- */

/** 现金流量分类取自确认单；按业务类别给合成样本赋值。只有“经营活动”计入经营现金流。 */
const CATEGORY_CLASS: Record<string, CashFlowClass> = {
  工程款收款: "经营活动",
  采购及分包付款: "经营活动",
  职工薪酬: "经营活动",
  税费缴纳: "经营活动",
  经营收款: "经营活动",
  经营付款: "经营活动",
  投资项目付款: "投资活动",
  产权转让价款: "投资活动",
  借款提款: "筹资活动",
  偿还借款本金: "筹资活动",
  内部资金划转: "不计现金流量",
};

function maskedFor(name: string): string {
  return `**** ${String(hash(name) % 10000).padStart(4, "0")}`;
}

function mainAccountOf(orgId: string, accounts: Account[]): Account | undefined {
  return accounts.find((a) => a.orgId === orgId && a.kind === "bank" && a.ccy === "CNY" && a.acctType === "基本户") ??
    accounts.find((a) => a.orgId === orgId && a.kind === "bank");
}

/** 客商主数据（合成）：确认单上外部对方单位的编码表。 */
export function buildMerchants(transactions: Transaction[]): Merchant[] {
  const names = new Set<string>();
  for (const t of transactions)
    if (t.date >= DOC_LEDGER_FROM && !t.internal && !internalPartnerOrg.has(t.id)) names.add(t.counterparty);
  return [...names].sort().map((name) => ({ code: `KS-${String(hash(name) % 1_000_000).padStart(6, "0")}`, name, syn: SUP_BATCH }));
}

/**
 * 确认单台账覆盖期内，每笔成功的收付流水对应一张确认单，按 txId 关联；不按业务类别屏蔽。
 * 对方单位编码：内部往来取往来定义中的管理组织编码，其余取客商主数据编码，内部资金划转不填。
 */
export function buildFundDocs(transactions: Transaction[], accounts: Account[], merchants: Merchant[]): FundDoc[] {
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const merchantCode = new Map(merchants.map((m) => [m.name, m.code]));
  const seqByDay = new Map<string, number>();
  const docs: FundDoc[] = [];
  const sorted = [...transactions].sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1,
  );
  for (const t of sorted) {
    if (t.date < DOC_LEDGER_FROM || t.date > DOC_LEDGER_TO || t.status !== "success") continue;
    const acc = accById.get(t.accountId);
    if (!acc) continue;
    const kind = t.direction === "in" ? "收款确认单" : "付款确认单";
    const dayKey = `${kind}|${t.date}`;
    const seq = (seqByDay.get(dayKey) ?? 0) + 1;
    seqByDay.set(dayKey, seq);
    const partner = internalPartnerOrg.get(t.id) ?? null;
    const code = partner ?? (t.internal ? null : (merchantCode.get(t.counterparty) ?? null));
    const cpAcc = partner ? mainAccountOf(partner, accounts) : undefined;
    docs.push({
      id: `DOC-${t.id}`,
      no: `${t.direction === "in" ? "SK" : "FK"}-${t.date.replaceAll("-", "")}-${String(seq).padStart(3, "0")}`,
      kind,
      direction: t.direction,
      bizDate: t.date,
      orgId: acc.orgId,
      accountId: acc.id,
      counterparty: t.counterparty,
      counterpartyAccount: cpAcc ? cpAcc.maskedNo : maskedFor(t.counterparty),
      counterpartyCode: code,
      ccy: t.ccy,
      amount: t.amount,
      cashFlowClass: t.internal ? "不计现金流量" : (CATEGORY_CLASS[t.category] ?? "未分类"),
      summary: t.memo || t.category,
      txId: t.id,
      src: DOC_SOURCE,
      syn: SUP_BATCH,
    });
  }
  return docs;
}
