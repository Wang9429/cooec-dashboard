"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** 工程项目管理已下线，旧地址带原查询参数跳转到综合总览。页面源码保留在 components/engineering-page.tsx。 */
export default function Page() {
  const router = useRouter();
  const sp = useSearchParams();
  useEffect(() => {
    const q = sp.toString();
    router.replace(q ? `/overview/?${q}` : "/overview/");
  }, [router, sp]);
  return <div className="p-6 text-ink-2">正在加载…</div>;
}
