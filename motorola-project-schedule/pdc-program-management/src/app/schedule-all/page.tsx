import { getEditSession } from "@/lib/auth-guard";
import { readHardwareSchedule } from "@/lib/sheets";
import ScheduleAllWorkspace from "@/components/ScheduleAllWorkspace";
import { runHardwareSchedules } from '@/lib/schedule-generate';
import type { MainSchedule } from '@/lib/schedule-dashboard';

export default async function ScheduleAllPage() {
  const session = await getEditSession("schedule-all");
  if (!session?.canAccess) return null;

  let schedule: Record<string, Record<string, string>> = {};
  let failed = false;
  let configurations: Awaited<ReturnType<typeof runHardwareSchedules>>["configurations"] = {};
  let mainSchedules: Record<string, MainSchedule> = {};
  try {
    const result = await runHardwareSchedules(await readHardwareSchedule(), true);
    schedule = result.records; mainSchedules = result.mainSchedules; configurations = result.configurations;
  } catch (error) {
    console.error("[schedule-all] Unable to read HW Schedule", error);
    failed = true;
  }
  return (
    <div className="flex h-[calc(100vh-72px)] flex-col overflow-hidden bg-[#fafafa] px-5 pb-4 pt-4 text-[#0B1220] sm:px-8 lg:px-10">
      <ScheduleAllWorkspace schedule={schedule} mainSchedules={mainSchedules} configurations={configurations} failed={failed} />
    </div>
  );
}
