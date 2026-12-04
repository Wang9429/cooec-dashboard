"use client";

import { Calendar, ChevronDown, Maximize2, Minimize2, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { db } from "@/data";
import { cn } from "@/lib/cn";
import { ancestors, orgDisplayName, scopeParams, type Scope } from "@/lib/org";
import { orgDepth, propertyOrgs } from "@/lib/property";
import { DrillProvider } from "@/lib/drill";
import { useParam, useScope } from "@/lib/scope";
import { DrillDrawer } from "./drill-drawer";
import { OrgSelect } from "./overlays";
import { Segmented } from "./ui";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const NAV = [
  { href: "/overview/", label: "综合总览", rebuilt: true },
  { href: "/investment/", label: "投资管理", rebuilt: true },
  { href: "/funds/", label: "资金管理", rebuilt: true },
  { href: "/property-rights/", label: "产权管理", rebuilt: true },
  { href: "/international-business/", label: "国际化业务", rebuilt: true },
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
  style?: CSSProperties;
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

/** 导航栏右侧的低透明度海洋装饰：点阵、波纹线与海上平台轮廓。 */
function NavDecor() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-[62%] max-w-[1100px]"
      viewBox="0 0 1100 56"
      preserveAspectRatio="xMaxYMid slice"
    >
      <defs>
        <pattern id="nav-dots" width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.9" fill="#9CCBFF" />
        </pattern>
        <linearGradient id="nav-fade" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.7" />
          <stop offset="1" stopColor="#fff" stopOpacity="1" />
        </linearGradient>
        <mask id="nav-mask">
          <rect width="1100" height="56" fill="url(#nav-fade)" />
        </mask>
      </defs>
      <g mask="url(#nav-mask)">
        <rect x="560" y="0" width="540" height="56" fill="url(#nav-dots)" opacity="0.16" />
        <g fill="none" stroke="#8EC5FF" strokeWidth="1" strokeLinecap="round">
          <path d="M0 40 C 120 28, 220 52, 340 40 S 560 28, 680 40 S 900 52, 1100 36" opacity="0.22" />
          <path d="M0 47 C 140 37, 250 57, 380 47 S 600 37, 720 47 S 940 57, 1100 44" opacity="0.16" />
          <path d="M200 30 C 320 20, 430 40, 560 30 S 780 20, 900 30 S 1040 38, 1100 28" opacity="0.12" />
        </g>
        <g fill="none" stroke="#A9D4FF" strokeWidth="1" strokeLinejoin="round" opacity="0.26" transform="translate(905 6)">
          <path d="M8 36 L14 18 M44 36 L38 18 M14 18 L38 18 M11 27 L41 27 M14 18 L41 27 M38 18 L11 27" />
          <path d="M6 18 L48 18 L48 14 L6 14 Z" />
          <path d="M16 14 L16 6 L24 6 L24 14 M30 14 L33 0 L36 14 M33 0 L33 14" />
          <path d="M40 14 L56 4" />
          <path d="M-2 40 C 6 37, 14 43, 22 40 S 38 37, 46 40 S 58 43, 64 40" />
        </g>
      </g>
    </svg>
  );
}

function Header() {
  const path = usePathname();
  const sp = useSearchParams();
  const { scope } = useScope();
  const fs = useFullscreen();
  const href = (p: string) => hrefWithScope(p, sp.toString(), scope);
  return (
    <header className="sticky top-0 z-40 overflow-hidden border-b border-[#0C2542] bg-[linear-gradient(90deg,#102D50_0%,#123760_48%,#164675_100%)] text-white shadow-[0_2px_10px_rgba(16,45,80,0.22)]">
      <NavDecor />
      <div className="relative mx-auto flex max-w-[1880px] flex-wrap items-center gap-x-6 gap-y-1 px-4 lg:px-6">
        <Link href={href("/overview/")} className="flex items-center gap-2.5 py-3">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#0FAAA5] text-sm leading-none font-bold text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22),0_2px_6px_rgba(6,24,48,0.35)]">海</span>
          <span className="text-[1.25rem] leading-none font-semibold tracking-wide whitespace-nowrap text-white">
            海油工程穿透式监管大屏
          </span>
        </Link>
        <nav
          className="order-3 -mx-1 flex w-full gap-1.5 overflow-x-auto overflow-y-hidden lg:order-none lg:w-auto lg:flex-1"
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
                  "relative rounded-md px-4 py-2 text-[1rem] leading-5 whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-inset focus-visible:outline-none",
                  active
                    ? "bg-[rgba(110,176,255,0.2)] font-semibold text-white shadow-[inset_0_0_0_1px_rgba(150,200,255,0.16)] after:absolute after:inset-x-4 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[#2DD4E3]"
                    : "text-white/78 hover:bg-white/8 hover:text-white",
                )}
              >
                {n.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={fs.toggle}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.04] px-3 py-1.5 text-[0.95rem] leading-5 text-white/85 transition hover:bg-white/12 hover:text-white"
            aria-label={fs.on ? "退出全屏" : "全屏"}
          >
            {fs.on ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            {fs.on ? "退出全屏" : "全屏"}
          </button>
        </div>
      </div>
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
    <div className="relative bg-transparent">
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

/** 综合总览背景：页面边缘的等深线、经纬网格与筛选栏空白处的海上平台线稿，均为低透明度矢量。 */
function OceanBackdrop() {
  const contours = (cx: number, cy: number, n: number, k: number) =>
    Array.from({ length: n }, (_, i) => {
      const r = 90 + i * 64;
      const w = r * (1.18 + 0.03 * k);
      const h = r * 0.82;
      return `M ${cx - w} ${cy} C ${cx - w} ${cy - h * 0.9}, ${cx - w * 0.35} ${cy - h * 1.08}, ${cx + w * 0.1} ${cy - h} S ${cx + w} ${cy - h * 0.45}, ${cx + w} ${cy + h * 0.08} S ${cx + w * 0.42} ${cy + h * 1.02}, ${cx - w * 0.12} ${cy + h * 0.96} S ${cx - w} ${cy + h * 0.7}, ${cx - w} ${cy} Z`;
    });
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="ov-grid" width="96" height="96" patternUnits="userSpaceOnUse">
            <path d="M 96 0 L 0 0 0 96" fill="none" stroke="#B7CDE8" strokeWidth="1" />
          </pattern>
          <radialGradient id="ov-grid-fade-a" cx="1780" cy="80" r="620" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ov-grid-fade-b" cx="120" cy="1040" r="560" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <mask id="ov-grid-mask">
            <rect width="1920" height="1080" fill="url(#ov-grid-fade-a)" />
            <rect width="1920" height="1080" fill="url(#ov-grid-fade-b)" />
          </mask>
        </defs>
        <rect width="1920" height="1080" fill="url(#ov-grid)" mask="url(#ov-grid-mask)" opacity="0.38" />
        <g fill="none" stroke="#9BBADF" strokeWidth="1" opacity="0.34">
          {contours(60, 1060, 6, 0).map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g fill="none" stroke="#9BBADF" strokeWidth="1" opacity="0.28">
          {contours(1900, 40, 5, 1).map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </svg>
      <svg
        className="absolute top-[62px] left-[54%] h-[44px] w-[360px] -translate-x-1/2 max-[1100px]:hidden"
        viewBox="0 0 360 44"
      >
        <g fill="none" stroke="#86AAD6" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity="0.42">
          <path d="M0 36 C 30 32, 60 40, 90 36 S 150 32, 180 36 S 240 40, 270 36 S 330 32, 360 36" />
          <path d="M40 41 C 70 38, 100 44, 130 41 S 190 38, 220 41 S 280 44, 320 41" opacity="0.7" />
          <path d="M156 36 L162 18 M204 36 L198 18 M162 18 L198 18 M159 27 L201 27 M162 18 L201 27 M198 18 L159 27" />
          <path d="M152 18 L212 18 L212 14 L152 14 Z" />
          <path d="M164 14 L164 6 L174 6 L174 14 M184 14 L188 -1 L192 14 M188 1 L188 14 M196 14 L196 9 L206 9 L206 14" />
          <path d="M208 14 L228 2" />
        </g>
      </svg>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const home = path === "/" || isPath(path, "/engineering-projects");
  const overview = isPath(path, "/overview");
  const property = !!path?.startsWith("/property-rights");
  return (
    <DrillProvider>
    <div
      className={`flex min-h-screen flex-col bg-page ${overview || property ? "h-dvh" : ""} ${overview ? "relative isolate" : ""}`}
      style={overview ? { background: "linear-gradient(180deg, #F2F7FD 0%, #EAF2FB 100%)" } : undefined}
    >
      {overview && <OceanBackdrop />}
      <Header />
      {!home && (property ? <PropertyFilterBar /> : <FilterBar />)}
      <main
        className={`relative mx-auto w-full max-w-[1880px] flex-1 px-4 lg:px-6 ${overview ? "flex min-h-0 flex-col pt-3 pb-6" : property ? "flex min-h-0 flex-col py-3" : home ? "py-4" : "py-3"}`}
      >
        {children}
      </main>
    </div>
    <DrillDrawer />
    </DrillProvider>
  );
}
