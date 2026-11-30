"use client";

import { MetricChart } from "@/components/AntWwanCharts";
import { NFC_NUMERIC_HEADERS, NFC_SHAPE_HEADER, NFC_SHAPES, nfcFields, nfcShape } from "@/lib/ant-nfc";

const UWB = "UWB Ranging Distance(m)";
const fieldLabels = { diameter: "Diameter", length: "Length", width: "Width", area: "Area" };
const panel = "min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6";
const heading = "mb-4 border-b border-black/[0.055] pb-3 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]";

export default function AntPremiumCharts({ headers, rows, projects }: {
  headers: string[]; rows: string[][]; projects: { project: string; launchDate: string }[];
}) {
  const normalized = headers.map(h => h.trim().toLowerCase().replaceAll(" ", ""));
  const column = (header: string) => normalized.indexOf(header.toLowerCase().replaceAll(" ", ""));
  const projectCol = column("Project"), shapeCol = column(NFC_SHAPE_HEADER);
  const missing = ["Project", UWB, NFC_SHAPE_HEADER, ...Object.values(NFC_NUMERIC_HEADERS)].filter(h => column(h) < 0);
  const dates = new Map(projects.map(p => [p.project, p.launchDate || "9999"]));
  const records = rows.flatMap(row => {
    const project = row[projectCol]?.trim(), shape = nfcShape(row[shapeCol] ?? "");
    if (!project || !shape) return [];
    const measures = nfcFields(shape).map(field => {
      const raw = row[column(NFC_NUMERIC_HEADERS[field])]?.trim() ?? "";
      const n = Number(raw);
      return { field, value: /^(?:\d+\.?\d*|\.\d+)$/.test(raw) && Number.isFinite(n) && n > 0 ? n : null };
    });
    return [{ project, shape, measures }];
  }).sort((a, b) => (dates.get(a.project) ?? "9999").localeCompare(dates.get(b.project) ?? "9999") || a.project.localeCompare(b.project));
  const max = { mm: 0, "mm²": 0 };
  for (const { measures } of records) for (const { field, value } of measures) {
    const unit = field === "area" ? "mm²" : "mm";
    max[unit] = Math.max(max[unit], value ?? 0);
  }

  return <div aria-label="ANT Phone premium technology charts" className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin]">
    {!!missing.length && <p role="status" className="rounded-xl bg-[#FFF9ED] px-4 py-3 text-[12px] text-[#846224]">ANT Phone sheet is missing: {missing.join(", ")}</p>}
    <section aria-label="UWB" className={panel}><h2 className={heading}>UWB</h2>
      <MetricChart title={UWB} headers={headers} rows={rows} projects={projects} />
    </section>
    <section aria-label="NFC" className={panel}><h2 className={heading}>NFC</h2>
      <p className="mb-4 text-[12px] text-[#61718B]">Compare antenna size by shape. Linear dimensions share a scale in mm; reported areas use a separate scale in mm².</p>
      {!records.length && <p className="py-8 text-center text-[12px] text-[#718096]">No NFC shapes recorded for the selected projects.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">{NFC_SHAPES.map(shape => {
        const group = records.filter(record => record.shape === shape);
        if (!group.length) return null;
        return <section key={shape} aria-label={shape} className="min-w-0 overflow-hidden rounded-2xl border border-[#E6EBF1]">
          <header className="flex items-center justify-between gap-2 bg-[#F6F8FB] px-4 py-3"><h3 className="text-[13px] font-semibold text-[#34425B]">{shape}</h3><span className="text-[11px] text-[#65748A]">{group.length} {group.length === 1 ? "record" : "records"}</span></header>
          {shape === "C-shaped" && <p className="px-4 pt-2 text-[11px] text-[#61718B]">Maximum outer dimensions, not antenna area.</p>}
          <ul aria-label={shape + " measurements"} tabIndex={0} className="max-h-72 divide-y divide-[#EEF1F5] overflow-y-auto px-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-200 [scrollbar-width:thin]">{group.map(({ project, measures }, i) =>
            <li key={project + ":" + i} className="grid items-center gap-2 py-3 sm:grid-cols-[minmax(5rem,1fr)_minmax(0,2fr)]">
              <span className="break-words text-[12px] font-medium text-[#34425B]">{project}</span>
              <div className="space-y-1">{measures.map(({ field, value }) => {
                const unit = field === "area" ? "mm²" : "mm";
                return <div key={field} className="grid grid-cols-[3rem_minmax(1rem,1fr)_4.75rem] items-center gap-2 text-[10px] text-[#61718B]">
                  <span>{fieldLabels[field]}</span>
                  <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[#EEF2F7]">{value !== null && <span className="block h-full origin-left rounded-full bg-[#6997C9] transition-transform duration-200 motion-reduce:transition-none" style={{ transform: `scaleX(${value / max[unit]})` }} />}</span>
                  <span className="text-right font-medium tabular-nums text-[#40506B]">{value === null ? "Not reported" : `${value} ${unit}`}</span>
                </div>;
              })}</div>
            </li>)}</ul>
        </section>;
      })}</div>
    </section>
  </div>;
}
