"use client";

import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export function Segmented<T extends string>({
  value,
  onChange,
  items,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string }[];
  size?: "sm" | "md";
}) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-lg bg-[#e7f1fb] p-1">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          aria-selected={it.value === value}
          onClick={() => onChange(it.value)}
          className={cn(
            "rounded-md px-3 font-medium whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-[#4f86d9] focus-visible:outline-none",
            size === "sm" ? "py-1 text-sm" : "py-1.5 text-[0.95rem]",
            it.value === value
              ? "bg-white font-semibold text-[#2F6FE4] shadow-sm"
              : "text-[#5c6f88] hover:text-[#17325c]",
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="flex min-h-24 items-center justify-center rounded-md border border-dashed border-[#cfd9e8] bg-[#f7f9fc] px-4 py-6 text-center text-[#5b6b85]">
      {text}
    </div>
  );
}

export function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#b9cdee] bg-[#eef4fd] py-0.5 pr-1 pl-3 text-sm text-[#163a73]">
      {label}
      <button aria-label="清除筛选" onClick={onClear} className="rounded-full p-0.5 hover:bg-[#d9e6fa]">
        <X className="size-3.5" />
      </button>
    </span>
  );
}
