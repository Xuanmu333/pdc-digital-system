"use client";

import { useId } from "react";
import AppleSelect from "@/components/AppleSelect";
import { NFC_SHAPES, nfcFields, nfcShape, type NfcNumericField } from "@/lib/ant-nfc";

export function AntNfcRules() {
  return <div className="border-b border-black/[0.055] bg-[#F8FAFD] px-4 py-3 text-[11px] leading-5 text-[#65738A]">
    <span className="font-semibold text-[#34425B]">NFC entry rules: </span>
    Choose Shape first. Circle: diameter (mm). Rectangle: length and width (mm). Irregular: total area (mm²). C-shaped: maximum length and width (mm), not actual area.
    <span className="block">Enter numbers only, without units. Blank values are allowed. Changing shape clears measurements that do not apply; Cancel restores unsaved changes.</span>
  </div>;
}

export default function AntNfcInput({ field, value, shape, ariaLabel, onChange }: { field: "shape" | NfcNumericField; value: string; shape: string; ariaLabel: string; onChange: (value: string) => void }) {
  const hintId = useId();
  if (field === "shape") return <AppleSelect value={nfcShape(value) || value} options={[
    { value: "", label: "Choose shape" },
    ...NFC_SHAPES.map(item => ({ value: item, label: item === "Circle" ? "Circle · 圆形" : item === "Rectangle" ? "Rectangle · 长方形" : item === "Irregular" ? "Irregular · 不规则外形" : "C-shaped · C 型" })),
    ...(value && !nfcShape(value) ? [{ value, label: value }] : []),
  ]} ariaLabel={ariaLabel} onChange={onChange} className="h-10 min-w-[200px] text-[12px]" wrapOptions />;
  if (!nfcFields(shape).includes(field)) return <span className="block px-2 text-center text-[12px] text-[#A4AEC0]">—</span>;
  const hint = field === "area" ? "Total area · mm²" : `${nfcShape(shape) === "C-shaped" ? "Maximum " : ""}${field} · mm`;
  return <div className="min-w-[140px] py-1.5">
    <input inputMode="decimal" aria-label={ariaLabel} aria-describedby={hintId} value={value} onChange={event => onChange(event.target.value)} placeholder="Enter number" className="h-10 w-full rounded-xl border border-black/[0.06] bg-white px-3 text-[12px] text-[#26344E] outline-none placeholder:text-[#A4AEC0] focus:ring-2 focus:ring-[#0066FF]/20" />
    <p id={hintId} className="mt-1 text-[10px] leading-4 text-[#8794AA]">{hint}</p>
  </div>;
}
