"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/** Shared floating surface: stays inside the viewport and above scrolling panels. */
export default function ApplePopover({ open, anchorRef, onClose, children, id, role = "dialog", ariaLabel, width, minWidth = 200, estimatedHeight = 300, className = "", multiSelect = false, centered = false, aboveCenter = false }: {
  open: boolean; anchorRef: RefObject<HTMLElement | SVGElement | null>; onClose: () => void; children: ReactNode;
  id?: string; role?: "dialog" | "listbox" | "menu" | "tooltip"; ariaLabel: string; width?: number; minWidth?: number; estimatedHeight?: number; className?: string; multiSelect?: boolean; centered?: boolean; aboveCenter?: boolean;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number; above: boolean; host: Element } | null>(null);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
  const place = useCallback(() => {
    const rect = anchorRef.current?.getBoundingClientRect(); if (!rect) return;
    const size = Math.min(width ?? Math.max(rect.width, minWidth), window.innerWidth - 24);
    if (centered) {
      const h=Math.min(estimatedHeight,window.innerHeight-24);
      setPosition({host:anchorRef.current?.closest('[aria-modal="true"]')??document.body,width:size,maxHeight:h,above:false,
        left:Math.max(12,Math.min(rect.left+(rect.width-size)/2,window.innerWidth-size-12)),
        top:Math.max(12,Math.min(rect.top+(rect.height-h)/2,window.innerHeight-h-12))});
      return;
    }
    const below = window.innerHeight - rect.bottom - 20, aboveSpace = rect.top - 20;
    const above = (aboveCenter && aboveSpace >= estimatedHeight) || (below < estimatedHeight && aboveSpace > below);
    const left = aboveCenter ? rect.left+(rect.width-size)/2 : rect.left;
    setPosition({ host: anchorRef.current?.closest('[aria-modal="true"]') ?? document.body, left: Math.max(12, Math.min(left, window.innerWidth - size - 12)), top: above ? rect.top - 8 : rect.bottom + 8, width: size, maxHeight: Math.max(80, Math.min(460, above ? aboveSpace : below)), above });
  }, [anchorRef, width, minWidth, estimatedHeight, centered, aboveCenter]);
  useLayoutEffect(() => {
    if (!open) return;
    place();
    const topmost = () => Array.from(document.querySelectorAll("[data-apple-popover]")).at(-1) === surface.current;
    const pointer = (event: PointerEvent) => {
      if (topmost() && !surface.current?.contains(event.target as Node) && !anchorRef.current?.contains(event.target as Node)) closeRef.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && topmost()) { event.preventDefault(); event.stopPropagation(); closeRef.current(); if (role !== "tooltip") anchorRef.current?.focus(); }
    };
    const frame = requestAnimationFrame(() => { if (role === "menu") surface.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus(); });
    window.addEventListener("resize", place); document.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", pointer); document.addEventListener("keydown", escape, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", place); document.removeEventListener("scroll", place, true); document.removeEventListener("pointerdown", pointer); document.removeEventListener("keydown", escape, true); };
  }, [open, place, anchorRef, role]);
  if (!open || !position) return null;
  return createPortal(<div ref={surface} data-apple-popover id={id} role={role} aria-label={ariaLabel} aria-multiselectable={role === "listbox" && multiSelect ? true : undefined} onKeyDown={event => {
    if (role !== "menu") return;
    const items = Array.from(surface.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []), index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) { event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items[next]?.focus(); }
    if (event.key === "Tab") closeRef.current();
  }} className={`apple-popover ${className}`} style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight, transform: position.above ? "translateY(-100%)" : undefined }}>{children}</div>, position.host);
}
