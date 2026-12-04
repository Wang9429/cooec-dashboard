"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { pmBudget, pmProject } from "./biz";
import { scopeOrgIds, scopeParams } from "./org";
import { useScope } from "./scope";

export type InvMetricKey = "count" | "plan" | "comp" | "rate";

export type DrillView =
  | {
      kind: "invAnnual";
      metric: InvMetricKey;
      board?: "exec";
      node?: string;
      selfOrg?: string;
      typeName?: string;
      projectId?: string;
    }
  | { kind: "bizIntl"; metric: "rev" | "award"; node: string; selfOnly: boolean }
  | {
      kind: "bizEng";
      topic: "inbuild" | "master" | "adjust" | "occupy";
      node: string;
      projects: boolean;
      id?: string;
    };

interface DrillApi {
  stack: DrillView[];
  open: (v: DrillView) => void;
  push: (v: DrillView) => void;
  back: () => void;
  goto: (i: number) => void;
  replaceTop: (v: DrillView) => void;
  close: () => void;
}

const Ctx = createContext<DrillApi | null>(null);

/** 工程业务下钻在组织范围变化后仍可保留：对象仍落在新范围内时不关闭。 */
function engInScope(v: Extract<DrillView, { kind: "bizEng" }>, orgs: Set<string>): boolean {
  if (v.topic === "master") {
    const p = v.id ? pmProject(v.id) : undefined;
    return !!p && orgs.has(p.orgId);
  }
  if (v.topic === "adjust" || v.topic === "occupy") {
    const b = v.id ? pmBudget(v.id) : undefined;
    const p = b ? pmProject(b.projectId) : undefined;
    return !!p && orgs.has(p.orgId);
  }
  return orgs.has(v.node);
}

export function DrillProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<DrillView[]>([]);
  const { scope } = useScope();
  const key = JSON.stringify(scopeParams(scope));
  const lastKey = useRef(key);
  const scrollY = useRef<number | null>(null);

  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    const orgs = new Set(scopeOrgIds(scope));
    setStack((s) => s.filter((v) => v.kind === "bizEng" && engInScope(v, orgs)));
  }, [key, scope]);

  const open = useCallback((v: DrillView) => {
    scrollY.current = window.scrollY;
    setStack([v]);
  }, []);
  const close = useCallback(() => setStack([]), []);

  useEffect(() => {
    if (stack.length > 0 || scrollY.current == null) return;
    const y = scrollY.current;
    const restore = () => window.scrollTo(0, y);
    restore();
    const raf = requestAnimationFrame(restore);
    const t = window.setTimeout(() => {
      restore();
      if (scrollY.current === y) scrollY.current = null;
    }, 320);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [stack]);

  const api = useMemo<DrillApi>(
    () => ({
      stack,
      open,
      push: (v) => setStack((s) => [...s, v]),
      back: () => setStack((s) => s.slice(0, -1)),
      goto: (i) => setStack((s) => s.slice(0, i + 1)),
      replaceTop: (v) => setStack((s) => [...s.slice(0, -1), v]),
      close,
    }),
    [stack, open, close],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useDrill(): DrillApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDrill outside provider");
  return v;
}
