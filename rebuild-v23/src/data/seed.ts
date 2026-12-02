import raw from "../../data/v23-seed.json";
import type { SeedData } from "./types";

/**
 * V2.3（409c48e）发布包内置的合成数据批次 SYN-2026H1-01。
 * 由 scripts/extract-seed.mjs 从发布包运行时原样导出，只保留资金页与综合总览用到的字段。
 */
export const seed = raw as unknown as SeedData;
