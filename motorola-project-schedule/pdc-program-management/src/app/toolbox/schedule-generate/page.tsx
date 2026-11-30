import ScheduleGeneratorWorkspace from "@/components/ScheduleGeneratorWorkspace";

export default async function ScheduleGeneratePage({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const params = await searchParams, requested = params.project;
  const project = typeof requested === "string" && requested.trim().length <= 200 ? requested.trim() : undefined;
  return <ScheduleGeneratorWorkspace key={project || "new-schedule"} initialProject={project} />;
}
