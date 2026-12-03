"use client";

import { Calendar, Info, Maximize2, Minimize2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { db } from "@/data";
import { cn } from "@/lib/cn";
import { ancestors, orgDisplayName, scopeParams, type Scope } from "@/lib/org";
import { useScope } from "@/lib/scope";
import { DataNotes } from "./data-notes";
import { Modal, OrgSelect } from "./overlays";
import { Segmented } from "./ui";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** 本工程只重建综合总览与资金管理；其余页面仍链接到 V2.3 发布包中的原页面。 */
const NAV = [
  { href: "/overview/", label: "综合总览", rebuilt: true },
  { href: "/investment/", label: "投资管理", rebuilt: false },
  { href: "/funds/", label: "资金管理", rebuilt: true },
  { href: "/property-rights/", label: "产权管理", rebuilt: false },
  { href: "/international-business/", label: "国际化业务", rebuilt: false },
  { href: "/engineering-projects/", label: "工程项目管理", rebuilt: false },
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
    <header className="sticky top-0 z-40 border-b border-[#d7e6f5] bg-white text-[#17325c]">
      <div className="mx-auto flex max-w-[1880px] flex-wrap items-center gap-x-6 gap-y-1 px-4 lg:px-6">
        <Link href={href("/overview/")} className="flex items-center gap-2.5 py-3">
          <span className="grid size-8 place-items-center rounded-md bg-[#2F6FE4] text-sm font-bold text-white">海</span>
          <span className="text-[1.25rem] font-semibold tracking-wide whitespace-nowrap text-[#17325c]">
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
                  "relative rounded-md px-3.5 py-2 text-[1rem] whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-[#2F6FE4] focus-visible:ring-inset focus-visible:outline-none",
                  active
                    ? "font-semibold text-[#2F6FE4] after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded after:bg-[#2F6FE4]"
                    : "text-[#5c6f88] hover:bg-[#eef5fc] hover:text-[#17325c]",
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
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[0.95rem] text-[#3e4f6d] hover:bg-[#eef5fc]"
          >
            <Info className="size-4" />
            数据说明
          </button>
          <button
            onClick={fs.toggle}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[0.95rem] text-[#3e4f6d] hover:bg-[#eef5fc]"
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

function FilterBar() {
  const path = usePathname();
  const { scope, setScope } = useScope();
  const dateLabel = isPath(path, "/overview") ? "查询日期" : "数据日期";
  const display = isPath(path, "/funds");
  const items = db.orgs.map((o) => ({
    value: o.id,
    label: `${"　".repeat(ancestors(o.id).length - 1)}${display ? orgDisplayName(o.id) : o.name}`,
  }));
  const hasChildren = db.orgs.some((o) => o.parentId === scope.orgId);
  return (
    <div className="bg-transparent">
      <div className="mx-auto flex max-w-[1880px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 lg:px-6">
        <label className="flex items-center gap-2 text-[0.95rem] text-[#3e4f6d]">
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
        <label className="ml-auto flex items-center gap-2 text-[0.95rem] text-[#3e4f6d]">
          {dateLabel}
          <span className="relative inline-flex h-9 items-center gap-2 rounded-lg border border-[#d5e4f5] bg-white px-3 text-[#17325c] shadow-sm">
            <span className="num pointer-events-none text-[0.95rem]" data-testid="fund-asof-text">
              {scope.asOf}
            </span>
            <Calendar className="pointer-events-none size-4 text-[#2F6FE4]" aria-hidden />
            <input
              type="date"
              data-testid="fund-asof"
              aria-label={dateLabel}
              value={scope.asOf}
              onChange={(e) => {
                const v = e.target.value;
                if (/^\d{4}-\d{2}-\d{2}$/.test(v)) setScope({ asOf: v });
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </span>
        </label>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const home = path === "/";
  const overview = isPath(path, "/overview");
  const synthetic = overview || isPath(path, "/funds");
  return (
    <div className={`flex min-h-screen flex-col bg-[#e7f3fc] ${overview ? "h-dvh" : ""}`}>
      <Header />
      {!home && <FilterBar />}
      <main
        className={`mx-auto w-full max-w-[1880px] flex-1 px-4 lg:px-6 ${overview ? "flex min-h-0 flex-col pt-3 pb-6" : home ? "py-4" : "py-3"}`}
      >
        {children}
      </main>
      <footer className="border-t border-[#d6e0ee] bg-white/70">
        <div className="mx-auto flex max-w-[1880px] flex-wrap justify-between gap-2 px-4 py-2 text-xs text-[#6a7891] lg:px-6">
          {home && <span>合成示例 · V2.3.0 · 批次 {db.meta.batch} · 未接入真实业务系统</span>}
          <span>只读展示 · 金额单位：万元（另注明者除外）</span>
          {synthetic ? <span data-testid="footer-synthetic">合成数据</span> : null}
        </div>
      </footer>
    </div>
  );
}
