import type { Holding, Source } from "./types";

/** 产权管理局部重建补充的合成样本批次。 */
export const PROPERTY_BATCH = "SYN-2026H2-PROPERTY";

/**
 * 海油工程本体（国家出资企业所属上市主体）的直接出资人。原发布包只登记了本体对下属企业的出资，
 * 未登记本体自身的股东，此处按股东名册口径补充 Demo 数据：出资金额均为持有股本（万元，同一口径），
 * 合计等于注册资本 442,135 万元；出资比例由出资金额除以合计得出。上市公司的社会公众股东、
 * 机构投资者人数众多，各按一个合计项列示；两项统计范围互斥（机构投资者不计入社会公众股东），
 * 且均不含已单列的国家出资企业及集团所属企业甲，各项股本相加即为全部股本。
 */
const HQ_CAPITAL: [string, string | null, number][] = [
  ["国家出资企业（集团公司）", null, 236_000],
  ["社会公众股东（合计）", null, 136_135],
  ["境内外机构投资者（合计）", null, 60_000],
  ["集团所属企业甲", null, 10_000],
];
const hqTotal = HQ_CAPITAL.reduce((t, [, , v]) => t + v, 0);

export const supplementHoldings: Holding[] = HQ_CAPITAL.map(([investorName, investorId, amountWan], i) => ({
  id: `H-SUP-HQ-${String(i + 1).padStart(2, "0")}`,
  investorId,
  investorName,
  investeeId: "LE-HQ",
  amountWan,
  percent: (amountWan / hqTotal) * 100,
  asOf: "2026-06-30",
  src: "SRC-SUP-HOLD-HQ",
  syn: PROPERTY_BATCH,
}));

export const propertySources: Record<string, Source> = {
  "SRC-SUP-HOLD-HQ": {
    id: "SRC-SUP-HOLD-HQ",
    system: "产权登记台账·国家出资企业股东名册（合成）",
    recordNo: "HOLD-HQ-SHAREHOLDERS",
    bizDate: "2026-06-30",
    batch: PROPERTY_BATCH,
  },
};
