"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { DEFAULT_ASOF } from "@/lib/org";

export default function Home() {
  const router = useRouter();
  const sp = useSearchParams();
  useEffect(() => {
    const p = new URLSearchParams(sp.toString());
    if (!p.get("asof")) p.set("asof", DEFAULT_ASOF);
    router.replace(`/overview/?${p.toString()}`);
  }, [router, sp]);
  return <div className="p-6 text-[#5b6b85]">正在加载…</div>;
}
