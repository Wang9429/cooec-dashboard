"use client";

import { Calendar, ChevronDown, Info, Maximize2, Minimize2, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { db } from "@/data";
import { cn } from "@/lib/cn";
import { ancestors, orgDisplayName, scopeParams, type Scope } from "@/lib/org";
import { orgDepth, propertyOrgs } from "@/lib/property";
import { DrillProvider } from "@/lib/drill";
import { useParam, useScope } from "@/lib/scope";
import { DataNotes } from "./data-notes";
import { DrillDrawer } from "./drill-drawer";
import { Modal, OrgSelect } from "./overlays";
import { Segmented } from "./ui";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const NAV = [
  { href: "/overview/", label: "综合总览", rebuilt: true },
  { href: "/investment/", label: "投资管理", rebuilt: true },
  { href: "/funds/", label: "资金管理", rebuilt: true },
  { href: "/property-rights/", label: "产权管理", rebuilt: true },
  { href: "/international-business/", label: "国际化业务", rebuilt: true },
  { href: "/engineering-projects/", label: "工程项目管理", rebuilt: true },
];

const isPath = (path: string | null, p: string) => path === p || path === `${p}/`;

function useFullscreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const h = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  return {
    on,
    toggle: () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.().catch(() => {});
    },
  };
}

function hrefWithScope(path: string, current: string, scope: Scope) {
  const p = new URLSearchParams(current);
  p.delete("period");
  for (const [k, v] of Object.entries(scopeParams(scope))) p.set(k, v);
  return `${path}?${p.toString()}`;
}

/** 跨应用链接：其余页面来自另一次构建，用整页跳转。 */
export function NavLink({
  href,
  rebuilt,
  className,
  children,
  ...rest
}: {
  href: string;
  rebuilt: boolean;
  className?: string;
  children: ReactNode;
  "aria-current"?: "page";
}) {
  return rebuilt ? (
    <Link href={href} className={className} {...rest}>
      {children}
    </Link>
  ) : (
    <a href={`${BASE}${href}`} className={className} {...rest}>
      {children}
    </a>
  );
}

function Header() {
  const path = usePathname();
  const sp = useSearchParams();
  const { scope } = useScope();
  const fs = useFullscreen();
  const [notes, setNotes] = useState(false);
  const href = (p: string) => hrefWithScope(p, sp.toString(), scope);
  return (
    <header className="sticky top-0 z-40 bg-nav text-white shadow-[0_1px_0_rgba(255,255,255,0.06),0_2px_8px_rgba(16,45,80,0.18)]">
      <div className="mx-auto flex max-w-[1880px] flex-wrap items-center gap-x-6 gap-y-1 px-4 lg:px-6">
        <Link href={href("/overview/")} className="flex items-center gap-2.5 py-3">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-brand to-teal text-sm font-bold text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]">海</span>
          <span className="text-[1.25rem] font-semibold tracking-wide whitespace-nowrap text-white">
            海油工程穿透式监管大屏
          </span>
        </Link>
        <nav
          className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto overflow-y-hidden lg:order-none lg:w-auto lg:flex-1"
          aria-label="页面导航"
        >
          {NAV.map((n) => {
            const active = path?.startsWith(n.href.slice(0, -1));
            return (
              <NavLink
                key={n.href}
                href={href(n.href)}
                rebuilt={n.rebuilt}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative rounded-md px-3.5 py-2 text-[1rem] whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-inset focus-visible:outline-none",
                  active
                    ? "bg-white/10 font-semibold text-white after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded after:bg-teal"
                    : "text-white/75 hover:bg-white/8 hover:text-white",
                )}
              >
                {n.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => setNotes(true)}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[0.95rem] text-white/80 hover:bg-white/10 hover:text-white"
          >
            <Info className="size-4" />
            数据说明
          </button>
          <button
            onClick={fs.toggle}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[0.95rem] text-white/80 hover:bg-white/10 hover:text-white"
            aria-label={fs.on ? "退出全屏" : "全屏"}
          >
            {fs.on ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            {fs.on ? "退出全屏" : "全屏"}
          </button>
        </div>
      </div>
      <Modal open={notes} onOpenChange={setNotes} title="数据说明" className="max-w-xl sm:max-w-xl">
        <DataNotes />
      </Modal>
    </header>
  );
}

function AsOfInput({ label }: { label: string }) {
  const { scope, setScope } = useScope();
  return (
    <label className="ml-auto flex items-center gap-2 text-[0.95rem] text-ink-mid">
      {label}
      <span className="relative inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-white px-3 text-ink shadow-sm">
        <span className="num pointer-events-none text-[0.95rem]" data-testid="fund-asof-text">
          {scope.asOf}
        </span>
        <Calendar className="pointer-events-none size-4 text-brand" aria-hidden />
        <input
          type="date"
          data-testid="fund-asof"
          aria-label={label}
          value={scope.asOf}
          onChange={(e) => {
            const v = e.target.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(v)) setScope({ asOf: v });
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </span>
    </label>
  );
}

/** 产权管理：按企业名称（总部、二级、三级单位，可搜索）与查询日期筛选，始终含下级。 */
function PropertyFilterBar() {
  const { scope, setScope } = useScope();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest("[data-prop-org-root]")) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const orgs = useMemo(() => propertyOrgs(), []);
  const q = query.trim();
  const list = useMemo(() => {
    if (!q) return orgs;
    const hit = new Set(orgs.filter((o) => orgDisplayName(o.id).includes(q) || o.name.includes(q)).map((o) => o.id));
    for (const id of [...hit]) {
      let o = orgs.find((x) => x.id === id);
      while (o?.parentId) {
        hit.add(o.parentId);
        const pid = o.parentId;
        o = orgs.find((x) => x.id === pid);
      }
    }
    return orgs.filter((o) => hit.has(o.id));
  }, [q, orgs]);
  return (
    <div className="bg-transparent">
      <div className="mx-auto flex max-w-[1880px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 lg:px-6">
        <label data-prop-org-root className="relative flex items-center gap-2 text-[0.95rem] text-ink-mid">
          企业名称
          <button
            type="button"
            aria-label="企业名称"
            aria-expanded={open}
            data-testid="prop-org"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-9 min-w-56 items-center justify-between gap-3 rounded-lg border border-line bg-white px-3 text-left text-[0.95rem] text-ink shadow-sm"
          >
            <span className="truncate">{orgDisplayName(scope.orgId)}</span>
            <ChevronDown className="size-4 shrink-0 text-brand" />
          </button>
          {open && (
            <div className="absolute left-0 top-11 z-40 w-80 rounded-lg border border-line bg-white p-2 shadow-lg">
              <div className="mb-2 flex items-center gap-2 rounded-md border border-line px-2">
                <Search className="size-4 text-ink-3" />
                <input
                  autoFocus
                  aria-label="搜索企业"
                  data-testid="prop-org-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索企业名称"
                  className="h-8 w-full bg-transparent text-sm outline-none"
                />
              </div>
              <div role="listbox" aria-label="企业名称" className="max-h-80 overflow-auto">
                {list.length === 0 ? (
                  <div className="px-2 py-3 text-sm text-ink-2">没有匹配的企业</div>
                ) : (
                  list.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      role="option"
                      aria-selected={o.id === scope.orgId}
                      data-testid={`prop-org-${o.id}`}
                      onClick={() => {
                        setScope({ orgId: o.id });
                        setOpen(false);
                        setQuery("");
                      }}
                      className="block w-full truncate rounded px-2 py-1.5 text-left text-sm text-ink hover:bg-brand-50 aria-selected:bg-brand-50"
                      style={{ paddingLeft: 8 + 16 * orgDepth(o.id) }}
                    >
                      {orgDisplayName(o.id)}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </label>
        <AsOfInput label="查询日期" />
      </div>
    </div>
  );
}

function FilterBar() {
  const path = usePathname();
  const { scope, setScope } = useScope();
  const dateLabel = isPath(path, "/overview") ? "查询日期" : "数据日期";
  const investment = isPath(path, "/investment");
  const display = investment || isPath(path, "/international-business") || isPath(path, "/funds");
  const [itype, setItype] = useParam("itype", "all");
  const types = useMemo(() => ["all", ...new Set(db.invProjects.map((p) => p.type))], []);
  const items = db.orgs.map((o) => ({
    value: o.id,
    label: `${"　".repeat(ancestors(o.id).length - 1)}${display ? orgDisplayName(o.id) : o.name}`,
  }));
  const hasChildren = db.orgs.some((o) => o.parentId === scope.orgId);
  return (
    <div className="bg-transparent">
      <div className="mx-auto flex max-w-[1880px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 lg:px-6">
        <label className="flex items-center gap-2 text-[0.95rem] text-ink-mid">
          管理组织
          <OrgSelect label="管理组织" value={scope.orgId} items={items} onChange={(v) => setScope({ orgId: v })} />
        </label>
        <div className={cn(!hasChildren && "pointer-events-none opacity-50")} title={hasChildren ? undefined : "该组织无下级"}>
          <Segmented
            size="sm"
            value={scope.sub ? "1" : "0"}
            onChange={(v) => setScope({ sub: v === "1" })}
            items={[
              { value: "1", label: "含下级" },
              { value: "0", label: "仅本级" },
            ]}
          />
        </div>
        {investment && (
          <label className="flex items-center gap-2 text-[0.95rem] text-ink-mid">
            项目类型
            <select
              aria-label="项目类型"
              data-testid="inv-type-filter"
              value={itype}
              onChange={(e) => setItype(e.target.value)}
              className="h-9 rounded-lg border border-line bg-white px-3 text-[0.95rem] text-ink shadow-sm"
            >
              {types.map((t) => (
                <option key={t} value={t}>
                  {t === "all" ? "全部" : t}
                </option>
              ))}
            </select>
          </label>
        )}
        <AsOfInput label={dateLabel} />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const home = path === "/";
  const overview = isPath(path, "/overview");
  const property = !!path?.startsWith("/property-rights");
  const synthetic = overview || isPath(path, "/funds");
  return (
    <DrillProvider>
    <div className={`flex min-h-screen flex-col bg-page ${overview || property ? "h-dvh" : ""}`}>
      <Header />
      {!home && (property ? <PropertyFilterBar /> : <FilterBar />)}
      <main
        className={`mx-auto w-full max-w-[1880px] flex-1 px-4 lg:px-6 ${overview ? "flex min-h-0 flex-col pt-3 pb-6" : property ? "flex min-h-0 flex-col py-3" : home ? "py-4" : "py-3"}`}
      >
        {children}
      </main>
      {!property && (
        <footer className="border-t border-line bg-white/70">
          <div className="mx-auto flex max-w-[1880px] flex-wrap justify-between gap-2 px-4 py-2 text-xs text-ink-2 lg:px-6">
            {home && <span>合成示例 · V2.3.0 · 批次 {db.meta.batch} · 未接入真实业务系统</span>}
            <span>只读展示 · 金额单位：万元（另注明者除外）</span>
            {synthetic ? <span data-testid="footer-synthetic">合成数据</span> : null}
          </div>
        </footer>
      )}
    </div>
    <DrillDrawer />
    </DrillProvider>
  );
}
