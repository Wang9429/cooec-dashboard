"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo } from "react";
import { DEFAULT_ASOF, isValidDate, parseScope, scopeParams, type Scope } from "./org";

/** 同一事件循环内连续更新 URL 时，以最近一次写入为准，避免读到旧参数。 */
let pending: { path: string; q: string } | null = null;

function currentParams(path: string, sp: URLSearchParams | { toString(): string }) {
  return new URLSearchParams(pending && pending.path === path ? pending.q : sp.toString());
}

function writeParams(router: ReturnType<typeof useRouter>, path: string, params: URLSearchParams) {
  const q = params.toString();
  pending = { path, q };
  setTimeout(() => {
    if (pending?.q === q) pending = null;
  }, 0);
  router.replace(`${path}?${q}`, { scroll: false });
}

export function useScope() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const scope = useMemo(() => parseScope(sp), [sp]);

  useEffect(() => {
    if (path === "/") return;
    const asof = sp.get("asof");
    const invalid = !asof || !isValidDate(asof);
    if (!invalid && !sp.get("period")) return;
    const p = currentParams(path, sp);
    p.delete("period");
    if (invalid) p.set("asof", DEFAULT_ASOF);
    writeParams(router, path, p);
  }, [sp, path, router]);

  const setScope = useCallback(
    (patch: Partial<Scope>, opts: { keepLocal?: boolean } = {}) => {
      const next = { ...scope, ...patch };
      const p = opts.keepLocal === false ? new URLSearchParams("") : currentParams(path, sp);
      p.delete("period");
      for (const [k, v] of Object.entries(scopeParams(next))) p.set(k, v);
      writeParams(router, path, p);
    },
    [scope, sp, router, path],
  );

  return { scope, setScope };
}

export function useParam(name: string, fallback = ""): [string, (v: string | null) => void] {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const set = useCallback(
    (v: string | null) => {
      const p = currentParams(path, sp);
      if (v == null || v === "") p.delete(name);
      else p.set(name, v);
      writeParams(router, path, p);
    },
    [sp, router, path, name],
  );
  return [sp.get(name) ?? fallback, set];
}

export function usePatchParams() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  return useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const p = currentParams(path, sp);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") p.delete(k);
        else p.set(k, v);
      }
      writeParams(router, path, p);
    },
    [sp, router, path],
  );
}
