"use client";

import { Dialog as D } from "@base-ui/react/dialog";
import { Select as S } from "@base-ui/react/select";
import { Check, ChevronDown, ChevronUp, X } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";

const closeBtn =
  "inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground size-7 rounded-[min(var(--radius-md),12px)] absolute";

export function Sheet({
  open,
  onOpenChange,
  className,
  title,
  headerExtra,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
  title: ReactNode;
  headerExtra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Backdrop className="fixed inset-0 z-50 bg-black/10 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs" />
        <D.Popup
          data-side="right"
          className={cn(
            "fixed inset-y-0 right-0 z-50 flex h-full w-3/4 flex-col gap-4 border-l bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:translate-x-[2.5rem] data-ending-style:opacity-0 data-starting-style:translate-x-[2.5rem] data-starting-style:opacity-0 sm:max-w-sm",
            className,
          )}
        >
          <div className="pr-10">
            <D.Title className="font-heading text-base font-medium text-[#102f5b]">{title}</D.Title>
            {headerExtra}
          </div>
          {children}
          <D.Close className={cn(closeBtn, "top-3 right-3")}>
            <X />
            <span className="sr-only">Close</span>
          </D.Close>
        </D.Popup>
      </D.Portal>
    </D.Root>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Backdrop className="fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs" />
        <D.Popup
          className={cn(
            "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm",
            className,
          )}
        >
          <div className="flex flex-col gap-2">
            <D.Title className="font-heading text-base leading-none font-medium">{title}</D.Title>
          </div>
          {children}
          <D.Close className={cn(closeBtn, "top-2 right-2")}>
            <X />
            <span className="sr-only">Close</span>
          </D.Close>
        </D.Popup>
      </D.Portal>
    </D.Root>
  );
}

const SHEET_CONTENT =
  "fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:data-ending-style:translate-y-[2.5rem] data-[side=bottom]:data-starting-style:translate-y-[2.5rem] data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:data-ending-style:translate-x-[-2.5rem] data-[side=left]:data-starting-style:translate-x-[-2.5rem] data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=right]:data-ending-style:translate-x-[2.5rem] data-[side=right]:data-starting-style:translate-x-[2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-ending-style:translate-y-[-2.5rem] data-[side=top]:data-starting-style:translate-y-[-2.5rem] data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm";

/** 下钻抽屉：可设为非模态、不随点击遮罩关闭。 */
export function SheetRoot({
  open,
  onOpenChange,
  modal = true,
  disablePointerDismissal = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  modal?: boolean;
  disablePointerDismissal?: boolean;
  children: ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange} modal={modal} disablePointerDismissal={disablePointerDismissal}>
      {children}
    </D.Root>
  );
}

export function SheetContent({
  side = "right",
  overlay = true,
  className,
  style,
  children,
}: {
  side?: "right" | "left" | "top" | "bottom";
  overlay?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <D.Portal>
      {overlay ? (
        <D.Backdrop className="fixed inset-0 z-50 bg-black/10 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs" />
      ) : null}
      <D.Popup data-side={side} className={cn(SHEET_CONTENT, className)} style={style}>
        {children}
        <D.Close className={cn(closeBtn, "top-3 right-3")}>
          <X />
          <span className="sr-only">Close</span>
        </D.Close>
      </D.Popup>
    </D.Portal>
  );
}

export function SheetTitle({ className, children }: { className?: string; children: ReactNode }) {
  return <D.Title className={cn("font-heading text-base font-medium text-foreground", className)}>{children}</D.Title>;
}

export function DialogRoot({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {children}
    </D.Root>
  );
}

export function DialogContent({
  className,
  children,
  ...rest
}: { className?: string; children: ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <D.Portal>
      <D.Backdrop className="fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
      <D.Popup
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
        {...rest}
      >
        {children}
        <D.Close className={cn(closeBtn, "top-2 right-2")}>
          <X />
          <span className="sr-only">Close</span>
        </D.Close>
      </D.Popup>
    </D.Portal>
  );
}

export function DialogHeader({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col gap-2", className)}>{children}</div>;
}

export function DialogTitle({ className, children }: { className?: string; children: ReactNode }) {
  return <D.Title className={cn("font-heading text-base leading-none font-medium", className)}>{children}</D.Title>;
}

const TRIGGER =
  "flex w-fit items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";
const ITEM =
  "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2";
const ARROW =
  "z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4";

export function OrgSelect({
  value,
  onChange,
  items,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string }[];
  label: string;
}) {
  return (
    <S.Root items={items} value={value} onValueChange={(v) => v && onChange(v as string)}>
      <S.Trigger
        data-slot="select-trigger"
        data-size="default"
        aria-label={label}
        className={cn(TRIGGER, "h-9 min-w-48 bg-white text-[0.95rem]")}
      >
        <S.Value data-slot="select-value" className="flex flex-1 text-left" />
        <S.Icon render={<ChevronDown className="pointer-events-none size-4 text-muted-foreground" />} />
      </S.Trigger>
      <S.Portal>
        <S.Positioner side="bottom" sideOffset={4} align="center" alignOffset={0} alignItemWithTrigger className="isolate z-50">
          <S.Popup
            data-slot="select-content"
            data-align-trigger
            className="relative isolate z-50 max-h-(--available-height) w-(--anchor-width) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
          >
            <S.ScrollUpArrow data-slot="select-scroll-up-button" className={cn("top-0", ARROW)}>
              <ChevronUp />
            </S.ScrollUpArrow>
            <S.List>
              {items.map((it) => (
                <S.Item key={it.value} value={it.value} data-slot="select-item" className={cn(ITEM, "text-[0.95rem] whitespace-pre")}>
                  <S.ItemText className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">{it.label}</S.ItemText>
                  <S.ItemIndicator
                    render={<span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />}
                  >
                    <Check className="pointer-events-none" />
                  </S.ItemIndicator>
                </S.Item>
              ))}
            </S.List>
            <S.ScrollDownArrow data-slot="select-scroll-down-button" className={cn("bottom-0", ARROW)}>
              <ChevronDown />
            </S.ScrollDownArrow>
          </S.Popup>
        </S.Positioner>
      </S.Portal>
    </S.Root>
  );
}
