import { NextResponse } from "next/server";
import { listAccessPageSettings } from "@/lib/access-page-settings";
import { sheetsErrorResponse } from "@/lib/sheets-error";
import { listPublishedPackages } from "@/lib/access-approval";
import { ACCESS_PAGES } from "@/lib/access-pages";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await listAccessPageSettings();
    const packages = await listPublishedPackages().catch(() => []);
    return NextResponse.json({ pages: settings.filter((page) => page.visible), packages: packages.map(p => ({
      id: p.id, name: p.name, scopes: p.scopes.map(s => ({ page: s.page, permission: s.permission, label: ACCESS_PAGES.find(page => page.id === s.page)?.label ?? s.page }))
    })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "无法读取可申请权限清单");
    console.error("[api/access-pages] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}
