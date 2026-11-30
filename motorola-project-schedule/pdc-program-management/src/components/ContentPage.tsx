"use client";

import Link from "next/link";

interface ContentPageProps {
  /** 所属一级导航组名(面包屑第一段) */
  groupLabel: string;
  /** 可选:一级导航组链接 */
  groupHref?: string;
  /** 页面标题 */
  title: string;
  /** 占位说明文字 */
  description?: string;
}

/**
 * 占位内容页统一外壳:面包屑 + 标题 + 占位说明。
 * 页面保持统一、简洁的骨架;顶部全局导航由根布局 <TopNav/> 提供。
 */
export default function ContentPage({
  groupLabel,
  groupHref,
  title,
  description,
}: ContentPageProps) {
  return (
    <div className="mx-auto w-full max-w-[1440px] px-6 py-10 sm:px-8 lg:px-12">
      <nav aria-label="Breadcrumb" className="text-[13px] text-[#8A93A6]">
        {groupHref ? (
          <Link
            href={groupHref}
            className="transition-colors hover:text-[#0a4bd1]"
          >
            {groupLabel}
          </Link>
        ) : (
          <span>{groupLabel}</span>
        )}
        <span className="mx-2 text-[#B7BECC]" aria-hidden="true">
          /
        </span>
        <span className="font-medium text-[#0B1220]">{title}</span>
      </nav>

      <h1 className="mt-4 text-[28px] font-semibold tracking-[-0.01em] text-[#0B1220]">
        {title}
      </h1>

      <div className="mt-6 rounded-2xl border border-black/[0.06] bg-white p-10 text-[15px] leading-relaxed text-[#7A88A0]">
        {description ?? "该模块页面正在建设中,敬请期待。"}
      </div>
    </div>
  );
}
