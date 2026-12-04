export type OrgType = "总部" | "二级单位" | "三级单位" | "分支机构";

export interface Org {
  id: string;
  parentId: string | null;
  name: string;
  type: OrgType;
  validFrom?: string;
}

export interface Source {
  id: string;
  system: string;
  recordNo?: string;
  bizDate?: string;
  version?: string;
  publishDate?: string;
  batch?: string;
  /** 覆盖起始日；为空时按单月来源处理。 */
  from?: string;
  /** 覆盖的管理组织；为空表示海工全部单位。 */
  orgIds?: string[];
  /** 覆盖的业务范围；“经营类”表示只含经营类收付。 */
  coverage?: "全部" | "经营类";
}

export interface Report {
  id: string;
  name: string;
  basis: "consolidated" | "individual";
  entityId: string;
}

export interface ReportRule {
  orgId: string;
  sub: boolean | "any";
  reportId: string;
  note: string;
}

export interface FlowRecord {
  reportId: string;
  month: string;
  values: Record<"revenue" | "opProfit" | "netProfit" | "opCashFlow" | "opCost", number>;
  src: string;
}

export interface BalanceRecord {
  reportId: string;
  date: string;
  values: Record<
    "totalAssets" | "totalLiab" | "currentAssets" | "currentLiab" | "cash" | "interestDebt" | "netAssets",
    number
  >;
  src: string;
}

export interface ReportExtra {
  reportId: string;
  month: string;
  totalProfit: number | null;
  salesCash: number | null;
  rdExpense: number | null;
  src: string;
}

export interface LaborPoint {
  reportId: string;
  periodStart: string;
  periodEnd: string;
  value: number | null;
  unit: string;
  src: string;
}

export interface FxRate {
  ccy: string;
  date: string;
  rate: number;
  type: string;
  syn?: string;
}

export type AcctType = "基本户" | "一般户" | "专户";

export interface Account {
  id: string;
  name: string;
  orgId: string;
  entityId: string;
  bank: string;
  kind: "bank" | "internal_settlement" | "virtual";
  ccy: string;
  purpose: string;
  poolRole: "collected" | "retained";
  maskedNo: string;
  groupId: string;
  bankNature: "中资行" | "外资行" | null;
  region: "境内" | "境外" | null;
  country: string | null;
  institutionClass: "商业银行" | "财务公司";
  specialUse: string | null;
  acctType: AcctType | null;
  /** 账户用途分类；与账户类型（基本户/一般户/专户）分开维护。 */
  usage?: string;
  syn?: string;
}

export interface AccountBalance {
  accountId: string;
  date: string;
  balance: number;
  src: string;
}

export interface Restriction {
  id: string;
  accountId: string;
  fundTag: string;
  amount: number;
  type: string;
  start: string;
  end: string | null;
  fullBalance?: boolean;
  src: string;
}

export interface Transaction {
  id: string;
  accountId: string;
  date: string;
  direction: "in" | "out";
  amount: number;
  ccy: string;
  counterparty: string;
  category: string;
  status: string;
  internal: boolean;
  memo: string;
  src: string;
  syn?: string;
}

export interface Discharge {
  date: string;
  amount: number;
  method: string;
}

export interface Installment {
  id: string;
  label: string;
  fact: string;
  due: string | null;
  amount: number;
  disputed: number;
  discharges: Discharge[];
}

export interface PayableObligation {
  id: string;
  orgId: string;
  entityId: string;
  supplier: string;
  /** 供应商主数据编码；来源名称未在主数据登记时为 null。 */
  supplierCode?: string | null;
  scope?: "general";
  creditorNature?: string | null;
  creditorNatureRaw?: string | null;
  ccy?: string;
  installments: Installment[];
  src: string;
  syn?: string;
}

export interface CashElimLine {
  id: string;
  reportId: string;
  month: string;
  entityId: string | null;
  orgId: string | null;
  label: string;
  before: number | null;
  adjust: number | null;
  after: number | null;
  src: string;
}

export interface InvProject {
  proposedAmount: number;
  approvedAmount: number | null;
  approvedDate: string | null;
  decisionStatus: string | null;
  capacityNote: string;
  plannedStart: string | null;
  actualStart: string | null;
  src: string;
  id: string;
  invClass: string;
  name: string;
  orgId: string;
  type: string;
}

export interface InvStage {
  projectId: string;
  date: string;
  stage: string | null;
  status: string;
  src: string;
}

export interface InvPlan {
  projectId: string;
  month: string;
  amount: number;
  version: string;
  src: string;
  effectiveDate?: string;
}

export interface InvCompletion {
  projectId: string;
  month: string;
  amount: number;
  src: string;
}

export interface Handover {
  projectId: string;
  acceptStatus: string;
  acceptDate: string | null;
  transferDate: string;
  inServiceDate: string | null;
  postEval: null | string;
  src: string;
}

export interface InvGuidance {
  projectId: string;
  year: string;
  amount: number;
  effectiveDate: string;
  src: string;
}

export interface EngProject {
  id: string;
  name: string;
  orgId: string;
  type: string;
  segment: string;
  overseas: boolean;
  countries: string[];
  owner: string;
  status: string;
  srcProgress: string;
  src: string;
  delivery: string;
}

export interface IntlRevenue {
  id: string;
  projectId: string;
  month: string;
  amount: number;
  src: string;
}

export interface IntlRevPlan {
  id: string;
  orgId: string;
  month: string;
  amount: number;
  src: string;
}

export interface IntlAward {
  id: string;
  projectId: string;
  month: string;
  border: string;
  system: string;
  amount: number;
  src: string;
}

export interface IntlAwardTarget {
  id: string;
  orgId: string;
  year: number;
  amount: number;
  src: string;
}

export interface PmProject {
  id: string;
  name: string;
  orgId: string;
  category: string;
  manager: string;
  status: string;
  approvalNo: string;
  approvalDate: string;
  startDate: string;
  owner: string;
  country: string;
  delivery: string;
  team: {
    role: string;
    name: string;
  }[];
  config: {
    label: string;
    value: string;
  }[];
  src: string;
}

export interface PmContract {
  id: string;
  projectId: string;
  name: string;
  total: number;
  version: string;
  versionDate: string;
  src: string;
}

export interface PmInvoice {
  id: string;
  contractId: string;
  date: string;
  amount: number;
  src: string;
}

export interface PmReceipt {
  id: string;
  contractId: string;
  batch: string;
  planDate: string;
  amount: number;
  versionDate: string;
  src: string;
}

export interface Contract {
  id: string;
  role: string;
  name: string;
  orgId: string;
  entityId: string;
  counterparty: string;
  amount: number;
  ccy: string;
  signDate: string;
  alloc: {
    projectId: string;
    share: number;
  }[];
  src: string;
}

export interface Obligation {
  id: string;
  contractId: string;
  projectId: string | null;
  direction: string;
  amount: number;
  ccy: string;
  dueDate: string | null;
  confirmDate: string;
  label: string;
  version: string;
  src: string;
}

export interface Allocation {
  id: string;
  txId: string;
  obligationId: string;
  amount: number;
  status: string;
  src: string;
}

export interface SeedData {
  meta: { productName: string; batch: string; nature: string; generatedFor: string };
  orgs: Org[];
  reports: Report[];
  reportRules: ReportRule[];
  fx: FxRate[];
  accounts: Account[];
  accountBalances: AccountBalance[];
  restrictions: Restriction[];
  transactions: Transaction[];
  flows: FlowRecord[];
  balances: BalanceRecord[];
  reportExtras: ReportExtra[];
  laborPoints: LaborPoint[];
  cashElimLines: CashElimLine[];
  invProjects: InvProject[];
  invStages: InvStage[];
  invPlans: InvPlan[];
  invCompletions: InvCompletion[];
  handovers: Handover[];
  invGuidance: InvGuidance[];
  engProjects: EngProject[];
  intlRevenue: IntlRevenue[];
  intlRevPlans: IntlRevPlan[];
  intlAwards: IntlAward[];
  intlAwardTargets: IntlAwardTarget[];
  pmProjects: PmProject[];
  pmContracts: PmContract[];
  pmInvoices: PmInvoice[];
  pmReceipts: PmReceipt[];
  entities: LegalEntity[];
  contracts: Contract[];
  obligations: Obligation[];
  allocations: Allocation[];
  scenes: { smeObligations: PayableObligation[] };
  sources: Record<string, Source>;
}

export interface LegalEntity {
  id: string;
  name: string;
  regNo: string;
  isRoot: boolean;
  overseas: boolean;
  regCapitalWan: number | null;
  validFrom: string;
}

export type PropertyRelation = "全资企业" | "参股" | "实际控制企业" | "绝对控股企业" | "非法人分支机构" | "未注册管理机构";

/** 产权主体按快照日登记的与国家出资企业关系；subjectId 为法人实体或（非法人分支机构的）组织编码。 */
export interface PropertyClassRecord {
  subjectId: string;
  orgId: string;
  relation: PropertyRelation;
  centralWan: number | null;
  asOf: string;
  src: string;
}

export type FilingStatus = "办理中" | "完成" | "终止";

export interface PropertyFilingEvent {
  date: string;
  at?: string;
  status: FilingStatus;
}

/** 产权登记事项台账；events 按时间先后排列，流程状态按查询日之前最后一个事件确定。 */
export interface PropertyFiling {
  id: string;
  entityId: string;
  orgId: string;
  type: string;
  description: string;
  events: PropertyFilingEvent[];
  src: string;
}

/** 管理组织与法人主体的对应：“主体”为该组织自身的法人；“管理”为其代管的其他法人；“所属分支”为非法人分支机构所属的法人。 */
export interface OrgEntityLink {
  id: string;
  orgId: string;
  entityId: string;
  relation: "主体" | "管理" | "所属分支";
  src: string;
}

/**
 * 直接出资关系（产权登记台账，按快照日登记）。percent 为登记的出资比例（%）；
 * amountWan 为同一口径（认缴出资额／股本）的出资金额，来源未提供时为空。
 */
export interface Holding {
  id: string;
  investorId: string | null;
  investorName: string;
  investeeId: string;
  percent: number;
  amountWan?: number | null;
  asOf: string;
  src: string;
  syn?: string;
}

export interface PropertySeed {
  propertyClass: PropertyClassRecord[];
  propertyFilings: PropertyFiling[];
  holdings: Holding[];
  orgEntity: OrgEntityLink[];
}

/** 金融服务框架协议中的存款限额（合成配置）。 */
export interface DepositQuota {
  id: string;
  agreement: string;
  amount: number;
  effective: string;
  expiry: string | null;
  src: string;
  syn: string;
}

export type NatureCode = "国企" | "民营" | "外资";

/**
 * 供应商主数据（合成）。企业性质与企业规模是两个独立字段；
 * 应付台账按 aliases 中登记的来源名称精确对应到主数据编码，不按名称关键词推断。
 * nature 为空表示主数据未登记性质，页面不把它归入任何一类。
 */
export interface SupplierMaster {
  code: string;
  name: string;
  aliases: string[];
  nature: NatureCode | null;
  scale: "中小企业" | null;
  natureSource: string;
  syn: string;
}

export type CashFlowClass = "经营活动" | "投资活动" | "筹资活动" | "不计现金流量" | "未分类";

/** 客商主数据（合成）：外部单位编码。 */
export interface Merchant {
  code: string;
  name: string;
  syn: string;
}

/** 收款确认单 / 付款确认单（合成）。 */
export interface FundDoc {
  id: string;
  no: string;
  kind: "收款确认单" | "付款确认单";
  direction: "in" | "out";
  bizDate: string;
  orgId: string;
  accountId: string;
  counterparty: string;
  counterpartyAccount: string;
  /** 对方单位编码：海工管理组织编码或客商编码；为空表示单据未填。 */
  counterpartyCode: string | null;
  ccy: string;
  amount: number;
  cashFlowClass: CashFlowClass;
  summary: string;
  txId: string | null;
  src: string;
  syn: string;
}
