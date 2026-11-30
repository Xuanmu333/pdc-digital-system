"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { NAV_GROUPS, resolveNav } from "@/lib/nav";
import AppleSelect from "@/components/AppleSelect";
import { useRoadmapControls, ALL, UNCATEGORIZED } from "@/lib/roadmap-controls";

/** 通用筛选下拉:白色圆角面板 + 动画,与导航栏下拉风格一致 */
function FilterSelect({
  label,
  value,
  options,
  hasUncategorized,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  hasUncategorized: boolean;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const items = [
    { value: ALL, label: `${label}: All` },
    ...options.map((o) => ({ value: o, label: o })),
    ...(hasUncategorized
      ? [{ value: UNCATEGORIZED, label: "uncategorized" }]
      : []),
  ];
  const current = items.find((i) => i.value === value);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 items-center gap-2 rounded-lg border border-black/[0.08] bg-white px-2.5 text-[12.5px] text-[#0B1220] shadow-sm outline-none transition-colors hover:border-black/[0.16] focus:border-[#0066FF]/50"
      >
        <span className="max-w-[150px] truncate">{current?.label ?? label}</span>
        <svg
          width="9"
          height="6"
          viewBox="0 0 10 6"
          fill="none"
          aria-hidden="true"
          className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        >
          <path
            d="M1 1l4 4 4-4"
            stroke="#6B7280"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={label}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="absolute left-0 top-full z-40 mt-2 min-w-[190px] rounded-xl border border-black/[0.08] bg-white/95 p-1.5 shadow-[0_18px_50px_-12px_rgba(11,18,32,0.18)] backdrop-blur"
          >
            {items.map((item) => {
              const active = item.value === value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onChange(item.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
                    active
                      ? "bg-[#0066FF]/[0.08] font-medium text-[#0a4bd1]"
                      : "text-[#3d4a63] hover:bg-[#0066FF]/[0.06] hover:text-[#0a4bd1]"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0066FF]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** 路由 → 左上角页面标题 */const PAGE_TITLES: Record<string, string> = {
  "/roadmap": "Product Portfolio Roadmap",
  "/schedule": "Product Status Overview",
  "/schedule-all": "Schedule",
  "/ai-assistant": "Swift AI",
  "/resource": "Resource",
  "/prototype": "Prototype",
  "/development": "Development",
  "/project-milestones": "Key Project Events",
  "/new-requirement": "New Requirement",
  "/manufacture-issue-list": "Manufacture Issue List",
  "/component": "Component",
  "/topic-sharing": "Topic Sharing",
  "/fupan": "Fupan",
  "/function/me": "ME",
  "/function/bb": "BB",
  "/function/rf": "RF",
  "/function/ant": "ANT",
  "/function/audio": "Audio",
  "/function/se": "SE",
  "/function/tpm": "TPM Workspace",
  "/weekly-report": "Weekly Report",
  "/function/tpm/project-resource": "Project Resource",
  "/function/tpm/tech-exchange": "Tech Exchange",
  "/function/tpm/odm-reviews": "MTR & QBR",
  "/toolbox/schedule-generate": "Schedule Generator",
  "/toolbox/automation": "TPM Tools",
  "/toolbox/process": "Process",
  "/toolbox/template": "Template",
  "/toolbox/checklist": "Checklist",
  "/toolbox/guidance": "Guidance",
  "/toolbox/big-rule": "Big Rule",
  "/toolbox/others": "Others",
  "/admin": "Access Administration",
  "/admin/integrations": "Page integrations",
};

/**
 * 全局顶部胶囊导航(数据库 / 功能 / 工具箱)。
 * - 固定 72px,置顶;移动端折叠为汉堡 → 右侧抽屉。
 * - 每个一级项带二级下拉,悬停/点击均可打开,离开或 Esc / 点击外部自动关闭。
 * - 激活态:当前组主项深蓝黑底白字;二级激活项浅蓝底 + 细蓝竖条。
 * - 路由基于 usePathname() 解析。
 */
export default function TopNav() {
  const pathname = usePathname();
  const { groupKey: activeGroup, itemPath: activeItem } = resolveNav(pathname);
  // 左上角页面标题(替代固定 motorola 文字)
  const pageTitle = pathname.startsWith("/component")
    ? "Component Standards"
    : PAGE_TITLES[pathname] ?? "PDC Program Management";
  // 仅 roadmap 页显示编辑/筛选控制区
  const isRoadmap = pathname === "/roadmap";
  const {
    filterDesign,
    setFilterDesign,
    filterFamily,
    setFilterFamily,
    filterOptions,
  } = useRoadmapControls();

  const [openGroup, setOpenGroup] = useState<{ key: string; by: "hover" | "click" } | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [canManageAdmin, setCanManageAdmin] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  // 鼠标悬停的导航组(黑胶囊平滑跟随)
  const [hovered, setHovered] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);

  const visibleGroups = NAV_GROUPS;
  const activeTopLevel = pathname.startsWith("/admin")
    ? "admin"
    : pathname.startsWith("/ai-assistant")
      ? "ai"
      : activeGroup ?? "home";
  const pillTarget = hovered ?? activeTopLevel;

  useEffect(() => {
    let alive = true;
    fetch("/api/me", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : null)
      .then((me) => {
        if (alive) setCanManageAdmin(me?.canAdmin === true);
      })
      .catch(() => { if (alive) setCanManageAdmin(false); });
    return () => { alive = false; };
  }, [pathname]);

  useEffect(() => {
    if (!canManageAdmin) return;
    const refreshPendingCount = () => {
      fetch("/api/admin/access-requests", { cache: "no-store" })
        .then(async (response) => response.ok ? response.json() : null)
        .then((payload) => {
          const rows = Array.isArray(payload?.requests) ? payload.requests : [];
          setPendingCount(rows.filter((item: { status?: string }) => item.status === "Pending").length);
        })
        .catch(() => {});
    };
    refreshPendingCount();
    window.addEventListener("access-requests-updated", refreshPendingCount);
    return () => window.removeEventListener("access-requests-updated", refreshPendingCount);
  }, [canManageAdmin]);

  // 点击外部关闭下拉 + Esc 关闭下拉/抽屉
  useEffect(() => {
    function onPointerDown(e: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenGroup(null);
        setMobileOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const clearClose = () => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const scheduleClose = () => {
    clearClose();
    closeTimer.current = window.setTimeout(() => setOpenGroup(null), 200);
  };
  const openMenu = (key: string) => {
    clearClose();
    setOpenGroup(current => current?.key === key ? current : { key, by: "hover" });
  };

  return (
    <div ref={rootRef}>
      <header className="fixed inset-x-0 top-0 z-50 flex h-[72px] items-center justify-between border-b border-black/[0.06] bg-white/70 px-5 backdrop-blur-md sm:px-8 lg:px-12">
        {/* 品牌:左上角页面标题 + 筛选器(标题右侧,无外层胶囊) */}
        <div className="flex shrink-0 items-center gap-4">
          <Link
            href="/pdc-landing.html"
            className="flex shrink-0 items-center gap-3"
            aria-label={pageTitle}
          >
            <img
              src="/motorola-logo.png"
              alt="Motorola"
              width={30}
              height={30}
              style={{ objectFit: "contain" }}
            />
            <span className="max-w-[280px] truncate text-[17px] font-semibold tracking-[-0.01em] text-[#0B1220]">
              {pageTitle}
            </span>
          </Link>
          {isRoadmap && (
            <div className="flex items-center gap-2">
              <AppleSelect
                ariaLabel="Design Team"
                value={filterDesign}
                className="h-9"
                options={[{value:ALL,label:"Design Team: All"},...filterOptions.designs.flatMap(team=>[
                  {value:team,label:team},...(filterOptions.designGroups?.find(g=>g.team===team)?.options??[]).map(o=>({value:"assignment:"+o.value,label:team+" › "+o.label})),
                ]),...(filterOptions.hasUncategorized?[{value:UNCATEGORIZED,label:"uncategorized"}]:[])]}
                onChange={setFilterDesign}
              />
              <FilterSelect
                label="Product Family"
                value={filterFamily}
                options={filterOptions.families}
                hasUncategorized={filterOptions.hasUncategorized}
                onChange={setFilterFamily}
              />
            </div>
          )}
        </div>

        {/* 桌面胶囊导航(保持 roadmap 原始布局位置) */}
        <nav aria-label="Main navigation" className="hidden md:block">
          <div className="flex h-[44px] items-center gap-1 rounded-full border border-black/[0.07] bg-white/70 px-1.5 backdrop-blur">
            <Link
              href="/pdc-landing.html"
              onMouseEnter={() => setHovered("home")}
              onMouseLeave={() => setHovered(null)}
              className={`relative rounded-full px-4 py-2.5 text-[14px] font-medium transition-colors duration-150 ${
                pillTarget === "home" ? "text-white" : "text-[#0B1220]"
              }`}
            >
              {pillTarget === "home" && (
                <motion.span
                  layoutId="topnav-active-pill"
                  className="absolute inset-0 rounded-full bg-[#0B1220]"
                  transition={{ type: "spring", stiffness: 550, damping: 42 }}
                />
              )}
              <span className="relative z-10">Home</span>
            </Link>
            {visibleGroups.map((group) => {
              const isOpen = openGroup?.key === group.key;
              // 黑胶囊目标:鼠标悬停的导航,否则当前激活页
              const pillActive = pillTarget === group.key;
              return (
                <div
                  key={group.key}
                  className={isOpen ? "relative z-10" : "relative"}
                  onPointerEnter={event => {
                    if (event.pointerType !== "mouse") return;
                    setHovered(group.key);
                    openMenu(group.key);
                  }}
                  onPointerLeave={event => {
                    if (event.pointerType !== "mouse") return;
                    setHovered(null);
                    scheduleClose();
                  }}
                >
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    aria-controls={`topnav-menu-${group.key}`}
                    onClick={() => {
                      clearClose();
                      setOpenGroup(cur => cur?.key === group.key && cur.by === "click" ? null : { key: group.key, by: "click" });
                    }}
                    className={`relative rounded-full px-5 py-2.5 text-[14px] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]/40 ${
                      pillActive ? "text-white" : "text-[#0B1220]"
                    }`}
                  >
                    {pillActive && (
                      <motion.span
                        layoutId="topnav-active-pill"
                        className="absolute inset-0 rounded-full bg-[#0B1220]"
                        transition={{ type: "spring", stiffness: 550, damping: 42 }}
                      />
                    )}
                    <span className="relative z-10">{group.label}</span>
                  </button>

                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        id={`topnav-menu-${group.key}`}
                        role="menu"
                        aria-label={group.label}
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                        transition={{ duration: 0.14, ease: "easeOut" }}
                        className="absolute left-0 top-full z-40 mt-2.5 rounded-2xl border border-black/[0.08] bg-white/95 p-1.5 shadow-[0_18px_50px_-12px_rgba(11,18,32,0.18)] backdrop-blur before:absolute before:inset-x-0 before:bottom-full before:h-3 before:content-['']"
                      >
                        {/* 纵向菜单:单列排列 */}
                        <ul className="flex min-w-[180px] flex-col gap-0.5">
                          {group.items.map((item) => {
                            const itemActive = item.path === activeItem;
                            return (
                              <li key={item.path} role="none">
                                <Link
                                  href={item.path}
                                  role="menuitem"
                                  onClick={() => setOpenGroup(null)}
                                  className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-[13.5px] transition-colors ${
                                    itemActive
                                      ? "bg-[#0066FF]/[0.08] font-medium text-[#0a4bd1]"
                                      : "text-[#3d4a63] hover:bg-[#0066FF]/[0.06] hover:text-[#0a4bd1]"
                                  }`}
                                >
                                  {itemActive && (
                                    <span
                                      className="h-3.5 w-[3px] shrink-0 rounded-full bg-[#0066FF]"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {item.label}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
            <a
              href="/ai-assistant"
              target="_blank"
              rel="noopener noreferrer"
              onMouseEnter={() => setHovered("ai")}
              onMouseLeave={() => setHovered(null)}
              className={`relative rounded-full px-4 py-2.5 text-[14px] font-medium transition-colors duration-150 ${pillTarget === "ai" ? "text-white" : "text-[#0B1220]"}`}
            >
              {pillTarget === "ai" && <motion.span layoutId="topnav-active-pill" className="absolute inset-0 rounded-full bg-[#0B1220]" transition={{ type: "spring", stiffness: 550, damping: 42 }} />}
              <span className="relative z-10">Swift AI</span>
            </a>
            <Link
              href="/admin"
              onMouseEnter={() => setHovered("admin")}
              onMouseLeave={() => setHovered(null)}
              className={`relative rounded-full px-4 py-2.5 text-[14px] font-medium transition-colors duration-150 ${
                pillTarget === "admin" ? "text-white" : "text-[#0B1220]"
              }`}
            >
              {pillTarget === "admin" && (
                <motion.span
                  layoutId="topnav-active-pill"
                  className="absolute inset-0 rounded-full bg-[#0B1220]"
                  transition={{ type: "spring", stiffness: 550, damping: 42 }}
                />
              )}
              <span className="relative z-10">Admin</span>
              {canManageAdmin && pendingCount > 0 && <span aria-label={`${pendingCount} pending requests`} className="absolute right-0 top-0 z-20 grid h-[17px] min-w-[17px] -translate-y-1/4 translate-x-1/4 place-items-center rounded-full bg-[#E5484D] px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white">{pendingCount > 99 ? "99+" : pendingCount}</span>}
            </Link>
          </div>
        </nav>

        {/* 移动端汉堡按钮 */}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          aria-expanded={mobileOpen}
          className="grid h-10 w-10 place-items-center rounded-full border border-black/[0.07] bg-white/70 text-[#0B1220] md:hidden"
        >
          <span className="flex flex-col gap-[5px]">
            <span className="h-[2px] w-[18px] rounded-full bg-current" />
            <span className="h-[2px] w-[18px] rounded-full bg-current" />
            <span className="h-[2px] w-[18px] rounded-full bg-current" />
          </span>
        </button>
      </header>

      {/* 移动端抽屉菜单 */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/30 md:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              className="fixed right-0 top-0 z-50 h-full w-[320px] max-w-[85vw] overflow-y-auto bg-white p-6 shadow-2xl md:hidden"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "tween", duration: 0.22, ease: "easeOut" }}
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
            >
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-semibold text-[#0B1220]">
                  PDC Program Management
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="grid h-9 w-9 place-items-center rounded-full text-[22px] leading-none text-[#7A88A0] transition-colors hover:bg-black/5 hover:text-[#0B1220]"
                >
                  &times;
                </button>
              </div>

              <Link
                href="/pdc-landing.html"
                onClick={() => setMobileOpen(false)}
                className="mt-6 flex items-center rounded-xl bg-[#F2F5FA] px-3 py-2.5 text-[14px] font-medium text-[#0B1220]"
              >
                Home
              </Link>

              {visibleGroups.map((group) => {
                const isActive = activeGroup === group.key;
                return (
                  <div key={group.key} className="mt-6">
                    <p
                      className={`flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] ${
                        isActive ? "text-[#0a4bd1]" : "text-[#8A93A6]"
                      }`}
                    >
                      {group.label}
                    </p>
                    <ul className="mt-2 space-y-0.5">
                      {group.items.map((item) => {
                        const itemActive = item.path === activeItem;
                        return (
                          <li key={item.path}>
                            <Link
                              href={item.path}
                              onClick={() => setMobileOpen(false)}
                              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] transition-colors ${
                                itemActive
                                  ? "bg-[#0066FF]/[0.08] font-medium text-[#0a4bd1]"
                                  : "text-[#4A5A74] hover:bg-black/[0.04]"
                              }`}
                            >
                              {itemActive && (
                                <span
                                  className="h-3.5 w-[3px] shrink-0 rounded-full bg-[#0066FF]"
                                  aria-hidden="true"
                                />
                              )}
                              {item.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              <a href="/ai-assistant" target="_blank" rel="noopener noreferrer" onClick={() => setMobileOpen(false)} className="mt-6 flex w-full items-center rounded-xl bg-[#F2F5FA] px-3 py-2.5 text-left text-[14px] font-medium text-[#0B1220]">Swift AI</a>
              <Link href="/admin" onClick={() => setMobileOpen(false)} className="relative mt-3 flex items-center rounded-xl bg-[#0B1220] px-3 py-2.5 text-[14px] font-medium text-white">
                Admin
                {canManageAdmin && pendingCount > 0 && <span className="ml-auto grid h-[19px] min-w-[19px] place-items-center rounded-full bg-[#E5484D] px-1 text-[10px] font-bold text-white">{pendingCount > 99 ? "99+" : pendingCount}</span>}
              </Link>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
