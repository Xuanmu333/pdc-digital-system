"use client";
import type { ReactNode } from "react";
import AppleMultiSelect from "./AppleMultiSelect";
import AppleSelect from "./AppleSelect";
import { SW_PD, SW_REGIONS } from "@/lib/project-schedule";

export default function SwTimelineFields({ regions, pd, onRegions, onPd, singleRegion = false, pdFirst = false, children }: { regions: string[]; pd: string[]; onRegions: (values: string[]) => void; onPd: (values: string[]) => void; singleRegion?: boolean; pdFirst?: boolean; children?: ReactNode }) {
  const regionField = <label className="sg-field"><span>{singleRegion ? "Region" : "Optional Regions"}</span>{singleRegion ? <AppleSelect ariaLabel="Region" value={regions[0] ?? ""} onChange={value => onRegions([value])} options={SW_REGIONS.map(value => ({ value, label: value }))} /> : <AppleMultiSelect ariaLabel="Optional regions" emptyLabel="Select regions" values={regions} onChange={onRegions} options={SW_REGIONS.map(value => ({ value, label: value }))} />}</label>;
  const pdField = <label className="sg-field"><span>SW PD</span><AppleMultiSelect ariaLabel="SW PD" emptyLabel="Select SW PD" values={pd} onChange={onPd} options={SW_PD.map(value => ({ value, label: value }))} /></label>;
  return <div className={`grid gap-3 ${children ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
    {pdFirst ? pdField : regionField}
    {pdFirst ? regionField : pdField}
    {children}
  </div>;
}
