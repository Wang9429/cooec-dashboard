import { seed } from "./seed";
import {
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
import type { Account } from "./types";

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

const merged = dedupAccounts([seed.accounts, ...supplementAccountLists.map((l) => l.accounts)]);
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
  payables: [...seed.scenes.smeObligations, ...supplementPayables],
  sources: { ...seed.sources, ...supplementSources },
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
};

export type Db = typeof db;
