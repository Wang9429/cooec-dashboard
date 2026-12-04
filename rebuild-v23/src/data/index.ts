import { PROPERTY_BATCH, propertySources, supplementHoldings } from "./property-supplement";
import { pagesSeed, propertySeed, seed } from "./seed";
import {
  accountMasterPatches,
  buildFundDocs,
  buildMerchants,
  depositQuotas,
  supplementAccountLists,
  supplementBalances,
  supplementFx,
  supplementPayables,
  supplementSources,
  supplementTransactions,
  supplierMaster,
  SUP_BATCH,
} from "./supplement";
import type { Account, PayableObligation, SupplierMaster } from "./types";

/** 按账户编码去重；同一账户在多份清单中出现时只保留第一条。 */
export function dedupAccounts(lists: Account[][]): { accounts: Account[]; duplicates: string[] } {
  const seen = new Set<string>();
  const accounts: Account[] = [];
  const duplicates: string[] = [];
  for (const list of lists)
    for (const a of list) {
      if (seen.has(a.id)) {
        duplicates.push(a.id);
        continue;
      }
      seen.add(a.id);
      accounts.push(a);
    }
  return { accounts, duplicates };
}

/** 主数据补齐只填空字段，不覆盖已有分类。 */
export function patchAccount(a: Account, patch: Partial<Account> | undefined): Account {
  if (!patch) return a;
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(patch)) if (out[k] == null) out[k] = v;
  return out as unknown as Account;
}

/** 应付台账的来源名称按主数据登记的名称精确对应到供应商编码；未登记的保持为 null。 */
export function resolveSuppliers(payables: PayableObligation[], master: SupplierMaster[]): PayableObligation[] {
  const byAlias = new Map(master.flatMap((m) => m.aliases.map((n) => [n, m.code] as const)));
  return payables.map((p) => ({ ...p, supplierCode: byAlias.get(p.supplier) ?? null }));
}

const merged = dedupAccounts([
  seed.accounts.map((a) => patchAccount(a, accountMasterPatches[a.id])),
  ...supplementAccountLists.map((l) => l.accounts),
]);
const transactions = [...seed.transactions, ...supplementTransactions];
const merchants = buildMerchants(transactions);

export const db = {
  meta: seed.meta,
  supBatch: SUP_BATCH,
  orgs: seed.orgs,
  reports: seed.reports,
  reportRules: seed.reportRules,
  flows: seed.flows,
  balances: seed.balances,
  reportExtras: seed.reportExtras,
  laborPoints: seed.laborPoints,
  fx: [...seed.fx, ...supplementFx],
  accounts: merged.accounts,
  accountDuplicates: merged.duplicates,
  accountBalances: [...seed.accountBalances, ...supplementBalances],
  restrictions: seed.restrictions,
  transactions,
  payables: resolveSuppliers([...seed.scenes.smeObligations, ...supplementPayables], supplierMaster),
  sources: { ...seed.sources, ...supplementSources, ...propertySources },
  depositQuotas,
  supplierMaster,
  merchants,
  fundDocs: buildFundDocs(transactions, merged.accounts, merchants),
  invProjects: seed.invProjects,
  invStages: seed.invStages,
  invPlans: seed.invPlans,
  invCompletions: seed.invCompletions,
  handovers: seed.handovers,
  invGuidance: seed.invGuidance,
  engProjects: seed.engProjects,
  intlRevenue: seed.intlRevenue,
  intlRevPlans: seed.intlRevPlans,
  intlAwards: seed.intlAwards,
  intlAwardTargets: seed.intlAwardTargets,
  pmProjects: seed.pmProjects,
  pmContracts: seed.pmContracts,
  pmInvoices: seed.pmInvoices,
  pmReceipts: seed.pmReceipts,
  entities: seed.entities,
  contracts: seed.contracts,
  obligations: seed.obligations,
  allocations: seed.allocations,
  ...pagesSeed,
  scenes: pagesSeed.scenes,
  propertyClass: propertySeed.propertyClass,
  propertyFilings: propertySeed.propertyFilings,
  orgEntity: propertySeed.orgEntity,
  holdings: [...propertySeed.holdings, ...supplementHoldings],
  propertyBatch: PROPERTY_BATCH,
};

export type Db = typeof db;
