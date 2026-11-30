import { requireViewer } from "@/lib/auth-guard";
import { readManufactureData, readManufactureWeek } from "@/lib/manufacture-sheets";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireViewer("manufacture-issue-list");
  if (!access.ok) return access.response;
  try {
    const params=new URL(request.url).searchParams,refresh=params.get("refresh")==="1";
    const data=params.has("week")?await readManufactureWeek(params.get("week")??"",refresh):await readManufactureData(refresh);
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Unable to read Weekly Report and Top issues. Please retry or check the source sheet access and column headers." }, { status: 502 });
  }
}
