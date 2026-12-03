import { db } from "@/data";
import type { FilingStatus, PropertyFiling, PropertyRelation } from "@/data/types";
import { getOrg } from "./org";

export const RELATIONS: PropertyRelation[] = ["全资企业", "参股", "实际控制企业", "绝对控股企业", "非法人分支机构", "未注册管理机构"];

/** 产权页企业名称筛选只列总部、二级单位、三级单位；分支机构不作为筛选对象。 */
const FILTER_TYPES = new Set(["总部", "二级单位", "三级单位"]);
export const propertyOrgs = () => db.orgs.filter((o) => FILTER_TYPES.has(o.type));

/** 所选企业及其全部下级（按管理组织父子关系）；产权页始终含下级。未知企业取全部组织。 */
export function propertyScope(orgId: string): string[] {
  if (!getOrg(orgId)) return db.orgs.map((o) => o.id);
  const out = [orgId];
  const walk = (id: string) => {
    for (const o of db.orgs) if (o.parentId === id) (out.push(o.id), walk(o.id));
  };
  walk(orgId);
  return out;
}

export const orgDepth = (id: string) => {
  let n = 0;
  let o = getOrg(id);
  while (o?.parentId) (n += 1, (o = getOrg(o.parentId)));
  return n;
};

/** 产权主体在查询日已设立：法人实体看成立日且不含国家出资企业本体；非法人分支机构看组织设立日。 */
function subjectValid(subjectId: string, asOf: string): boolean {
  const e = db.entities.find((x) => x.id === subjectId);
  if (e) return !e.isRoot && e.validFrom <= asOf;
  const o = getOrg(subjectId);
  return !!o && !!o.validFrom && o.validFrom <= asOf;
}

export interface ClassRow {
  relation: PropertyRelation;
  count: number;
  share: number | null;
  centralWan: number | null;
}

export interface ClassBoard {
  covered: boolean;
  /** 实际使用的分类快照日（不晚于查询日的最近一期） */
  asOf: string | null;
  total: number;
  totalWan: number | null;
  rows: ClassRow[];
}

/** 企业类型—与国家出资企业关系：取不晚于查询日的最近一期快照，同一产权主体只计一次。 */
export function classBoard(orgId: string, asOf: string): ClassBoard {
  const scope = new Set(propertyScope(orgId));
  const pool = db.propertyClass.filter((r) => r.asOf <= asOf && scope.has(r.orgId) && subjectValid(r.subjectId, asOf));
  const snap = [...new Set(pool.map((r) => r.asOf))].sort().at(-1) ?? null;
  if (!snap)
    return {
      covered: false,
      asOf: snap,
      total: 0,
      totalWan: null,
      rows: RELATIONS.map((relation) => ({ relation, count: 0, share: null, centralWan: null })),
    };
  const acc = new Map(RELATIONS.map((r) => [r, { count: 0, wan: 0, missing: false }]));
  const seen = new Set<string>();
  for (const r of pool.filter((x) => x.asOf === snap)) {
    if (seen.has(r.subjectId)) continue;
    seen.add(r.subjectId);
    const a = acc.get(r.relation)!;
    a.count += 1;
    if (r.centralWan == null) a.missing = true;
    else a.wan += r.centralWan;
  }
  const total = [...acc.values()].reduce((t, a) => t + a.count, 0);
  const rows = RELATIONS.map((relation) => {
    const a = acc.get(relation)!;
    return {
      relation,
      count: a.count,
      share: total > 0 ? (a.count / total) * 100 : 0,
      centralWan: a.count === 0 ? 0 : a.missing ? null : a.wan,
    };
  });
  const nonEmpty = rows.filter((r) => r.count > 0);
  return {
    covered: true,
    asOf: snap,
    rows,
    total,
    totalWan: nonEmpty.some((r) => r.centralWan == null) ? null : nonEmpty.reduce((t, r) => t + (r.centralWan ?? 0), 0),
  };
}

/** 管理组织自身对应的法人主体（对应关系为“主体”）；代管的其他法人、分支机构所属的法人不算。 */
export const ownEntityId = (orgId: string) => db.orgEntity.find((m) => m.orgId === orgId && m.relation === "主体")?.entityId ?? null;

export interface InvestorRow {
  investorId: string | null;
  name: string;
  /** 登记的出资比例（%） */
  percent: number;
  amountWan: number | null;
  src: string;
  syn: string | null;
}

export type InvestorMix =
  /** 非法人分支机构等不存在独立出资关系的主体 */
  | { kind: "na"; entityId: null }
  /** 应有出资关系，但查询日之前没有已登记的出资人快照 */
  | { kind: "missing"; entityId: string; entityName: string }
  | {
      kind: "ok";
      entityId: string;
      entityName: string;
      /** 实际使用的出资人快照日（不晚于查询日的最近一期） */
      asOf: string;
      rows: InvestorRow[];
      /** 已登记出资比例合计；不足 100% 时不归一化，差额按未取得展示 */
      covered: number;
      complete: boolean;
    };

/**
 * 所选企业自身法人主体的直接出资人构成：取不晚于查询日的最近一期出资快照，按出资比例从高到低排列。
 * 只取直接出资人，不穿透上层股东；不合并下级企业的出资人。
 */
export function investorMix(orgId: string, asOf: string, holdings = db.holdings): InvestorMix {
  const entityId = ownEntityId(orgId);
  if (!entityId) return { kind: "na", entityId: null };
  const e = db.entities.find((x) => x.id === entityId);
  const entityName = e?.name ?? entityId;
  const pool = holdings.filter((h) => h.investeeId === entityId && h.asOf <= asOf);
  const snap = [...new Set(pool.map((h) => h.asOf))].sort().at(-1);
  if (!snap || (e && e.validFrom > asOf)) return { kind: "missing", entityId, entityName };
  const rows = pool
    .filter((h) => h.asOf === snap)
    .map((h) => ({ investorId: h.investorId, name: h.investorName, percent: h.percent, amountWan: h.amountWan ?? null, src: h.src, syn: h.syn ?? null }))
    .sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name, "zh"));
  const covered = rows.reduce((t, r) => t + r.percent, 0);
  return { kind: "ok", entityId, entityName, asOf: snap, rows, covered, complete: Math.abs(covered - 100) <= 0.01 };
}

export interface FilingRow {
  filing: PropertyFiling;
  /** 查询日的流程状态：查询日及之前最后一个流程事件的状态 */
  status: FilingStatus;
  start: string;
  startAt: string;
  /** 完成或终止的日期；查询日仍在办理的为空 */
  end: string | null;
  endAt: string | null;
}

/** 查询日的流程状态；查询日之前尚未发起的事项返回 null（不展示）。 */
export function filingAt(f: PropertyFiling, asOf: string): Omit<FilingRow, "filing"> | null {
  const evs = f.events.filter((e) => e.date <= asOf);
  if (evs.length === 0) return null;
  const last = evs[evs.length - 1];
  const closed = last.status === "完成" || last.status === "终止";
  const first = evs[0];
  return {
    status: last.status,
    start: first.date,
    startAt: first.at ?? first.date,
    end: closed ? last.date : null,
    endAt: closed ? (last.at ?? last.date) : null,
  };
}

/** 所选企业及下级的产权登记事项，按流程发起日期从近到远排列（与 V2.3 原排序一致）。 */
export function filingRows(orgId: string, asOf: string): FilingRow[] {
  const scope = new Set(propertyScope(orgId));
  return db.propertyFilings
    .filter((f) => scope.has(f.orgId))
    .flatMap((f) => {
      const s = filingAt(f, asOf);
      return s ? [{ filing: f, ...s }] : [];
    })
    .sort((a, b) => (a.start < b.start ? 1 : a.start > b.start || a.filing.id < b.filing.id ? -1 : 1));
}

/**
 * 按行高分页：依次放入事项，放不下时另起一页，返回各页首条的序号。
 * 每页不超出可用高度（单条高于可用高度时独占一页），条目不重复、不遗漏。
 */
export function paginate(heights: number[], available: number): number[] {
  const starts = [0];
  let used = 0;
  heights.forEach((h, i) => {
    if (used > 0 && used + h > available + 0.5) {
      starts.push(i);
      used = 0;
    }
    used += h;
  });
  return starts;
}
