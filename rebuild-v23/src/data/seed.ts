import raw from "../../data/v23-seed.json";
import propertyRaw from "../../data/v23-property-seed.json";
import type { PropertySeed, SeedData } from "./types";

/**
 * V2.3（409c48e）发布包内置的合成数据批次 SYN-2026H1-01。
 * 由 scripts/extract-seed.mjs 从发布包运行时原样导出，只保留资金页与综合总览用到的字段。
 */
export const seed = raw as unknown as SeedData;

/** 同一发布包中的产权管理数据（产权主体分类快照、产权登记事项台账），原样导出。 */
export const propertySeed = propertyRaw as unknown as PropertySeed;
