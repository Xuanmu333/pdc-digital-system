import { notFound } from "next/navigation";
import { componentSheetFromSlug } from "@/lib/component-standard";

export default async function ComponentSheetPage({ params }: { params: Promise<{ sheet: string }> }) {
  const { sheet: value } = await params;
  const sheet = componentSheetFromSlug(value);
  if (!sheet) notFound();
  return null;
}
