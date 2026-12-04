/** 投资管理、国际化业务、工程项目管理三页及其下钻所用数据（V2.3 发布包原样导出，见 data/v23-pages-seed.json）。 */

export interface InvBudget {
  projectId: string;
  kind: string;
  amount: number;
  version: string;
  date: string;
  src: string;
  parts?: { name: string; amount: number }[];
}

export interface InvIssued {
  projectId: string;
  year: string;
  amount: number;
  effectiveDate: string;
  src: string;
}

export interface InvRolling {
  projectId: string;
  month: string;
  amount: number;
  src: string;
}

export interface InvBenefit {
  projectId: string;
  reportDate: string;
  evalYear: string;
  metricName: string;
  metricValue: number;
  revenue: number | null;
  cost: number;
  period: string;
  src: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  name: string;
  planned: string;
  actual: string | null;
  progressNote: string;
  src: string;
}

export interface Asset {
  id: string;
  name: string;
  orgId: string;
  category: string;
  capitalizedDate: string;
  inServiceDate: string;
  useStatus: string;
  usageKind: string;
  src: string;
}

export interface AssetAlloc {
  id: string;
  assetId: string;
  projectId: string;
  amount: number;
  date: string;
  src: string;
}

export interface AssetSnapshot {
  assetId: string;
  date: string;
  original: number;
  accDep: number;
  impairment: number;
  src: string;
}

export interface AssetUsage {
  assetId: string;
  month: string;
  available: number;
  actual: number;
  unit: string;
  src: string;
}

export interface AssetCondition {
  assetId: string;
  month: string;
  calendar: number;
  good: number;
  available: number;
  src: string;
}

export interface WorkPackage {
  id: string;
  projectId: string;
  kind: string;
  baseStart: string;
  baseEnd: string;
  actStart: string | null;
  actEnd: string | null;
  progress: Record<string, number | null>;
  weight: number | null;
  src: string;
}

export interface Scheme {
  projectId: string;
  version: string;
  amount: number;
  capacity: string;
  date: string;
  src: string;
}

export interface EngChange {
  id: string;
  contractId: string;
  projectId: string;
  amount: number;
  status: string;
  date: string;
  desc: string;
  src: string;
}

export interface EngFinance {
  projectId: string;
  month: string;
  revenue: number;
  cost: number;
  parts: Record<string, number>;
  src: string;
}

export interface EngEstimate {
  projectId: string;
  version: string;
  date: string;
  totalRevenue: number;
  totalCost: number;
  costBudget: number;
  src: string;
}

export interface Capacity {
  projectId: string;
  metric: string;
  unit: string;
  period: string;
  demand: number;
  existing: number;
  proposedNew: number;
  src: string;
}

export interface IntlReport {
  id: string;
  projectId: string;
  month: string;
  region: string;
  planPct: number;
  actualPct: number;
  pv: number;
  ev: number;
  ac: number;
  progressLight: string;
  costLight: string;
  progressText: string;
  costText: string;
  progressReason: string;
  costReason: string;
  src: string;
}

export interface IntlOrder {
  id: string;
  projectId: string;
  month: string;
  backlog: number;
  forecast: number;
  src: string;
}

export interface PmBudget {
  id: string;
  projectId: string;
  parentId: null | string;
  name: string;
  orgId: string;
  econ: number;
  zero: number;
  adjust: number;
  occupy: number;
  available: number;
  src: string;
}

export interface PmAdjust {
  id: string;
  budgetId: string;
  date: string;
  amount: number;
  note: string;
  src: string;
}

export interface PmOccupy {
  id: string;
  budgetId: string;
  contractName: string;
  amount: number;
  date: string;
  src: string;
}

export interface ProgressFact {
  projectId: string;
  date: string;
  plan: number;
  actual: number;
  src: string;
}

export interface MilestoneForecast {
  milestoneId: string;
  reportDate: string;
  forecast: string;
  src: string;
}

export interface SceneFact {
  id: string;
  projectIds: string[];
  date: string;
  f: Record<string, string | null | number>;
  links?: { label: string; view: { kind: string; id: string } }[];
  scene: string;
  key: string;
  orgId: string;
  src: string;
  history?: { date: string; text: string }[];
}

export interface PagesSeed {
  invBudgets: InvBudget[];
  invIssued: InvIssued[];
  invRolling: InvRolling[];
  invBenefit: InvBenefit[];
  milestones: Milestone[];
  assets: Asset[];
  assetAllocs: AssetAlloc[];
  assetSnapshots: AssetSnapshot[];
  assetUsage: AssetUsage[];
  assetCondition: AssetCondition[];
  workPackages: WorkPackage[];
  schemes: Scheme[];
  changes: EngChange[];
  engFinance: EngFinance[];
  engEstimates: EngEstimate[];
  capacity: Capacity[];
  intlReports: IntlReport[];
  intlOrders: IntlOrder[];
  pmBudgets: PmBudget[];
  pmAdjusts: PmAdjust[];
  pmOccupies: PmOccupy[];
  scenes: { progress: ProgressFact[]; forecasts: MilestoneForecast[]; facts: SceneFact[] };
}
