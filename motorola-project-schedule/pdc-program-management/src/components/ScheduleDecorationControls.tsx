"use client";
import { TextAlignLeft, TextAlignCenter, TextAlignRight, TextB, TextItalic } from "@phosphor-icons/react";
import AppleSelect from "@/components/AppleSelect";
import ScheduleGeneratorColor from "@/components/ScheduleGeneratorColor";
import type { ScheduleBorderStyle, ScheduleTextStyle } from "@/lib/schedule-generator-model";

export function ScheduleBorderControls({ value, onChange, text = false }: { value: ScheduleBorderStyle; onChange: (value: ScheduleBorderStyle) => void; text?: boolean }) {
  return <div className="sg-decoration-controls">
    <div className="sg-decoration-row"><label className="sg-field"><span>Border style</span><AppleSelect ariaLabel="Border style" value={value.borderLineType ?? "solid"} options={[{ value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" }, ...(text ? [{ value: "none", label: "Transparent" }] : [])]} onChange={borderLineType => onChange({ ...value, borderLineType: borderLineType as ScheduleBorderStyle["borderLineType"] })} /></label>
    <label className="sg-field"><span>Border width</span><AppleSelect ariaLabel="Border width" value={String(value.borderWidth ?? (text ? 1 : 2))} options={[1, 2, 3, 4, 6, 8].map(width => ({ value: String(width), label: `${width}px` }))} onChange={width => onChange({ ...value, borderWidth: Number(width) })} /></label></div>
    <ScheduleGeneratorColor label="Border color" value={value.borderColor} onChange={borderColor => onChange({ ...value, borderColor })} />
  </div>;
}
export function ScheduleTextControls({ value, onChange }: { value: ScheduleTextStyle; onChange: (value: ScheduleTextStyle) => void }) {
  const bold = (value.fontWeight ?? 400) >= 600;
  return <>
    <div className="sg-decoration-row"><label className="sg-field"><span>Font size</span><AppleSelect ariaLabel="Font size" value={String(value.fontSize ?? 12)} options={[8, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48].map(size => ({ value: String(size), label: `${size}px` }))} onChange={size => onChange({ ...value, fontSize: Number(size) })} /></label>
    <div className="sg-field"><span>Style</span><div role="group" aria-label="Font style" className="sg-text-toggles">
      <button type="button" className="sg-icon sg-format-button apple-tooltip-trigger" aria-label="Bold" data-tooltip="Bold" aria-pressed={bold} onClick={() => onChange({ ...value, fontWeight: bold ? 400 : 700 })}><TextB size={18} aria-hidden="true" /></button>
      <button type="button" className="sg-icon sg-format-button apple-tooltip-trigger" aria-label="Italic" data-tooltip="Italic" aria-pressed={value.italic === true} onClick={() => onChange({ ...value, italic: !value.italic })}><TextItalic size={18} aria-hidden="true" /></button>
    </div></div></div>
    <div className="sg-field"><span>Alignment</span><div role="group" aria-label="Text alignment" className="sg-text-toggles">{([
      { align: "left", label: "Align left", Icon: TextAlignLeft },
      { align: "center", label: "Align center", Icon: TextAlignCenter },
      { align: "right", label: "Align right", Icon: TextAlignRight },
    ] as const).map(({ align, label, Icon }) => <button key={align} type="button" className="sg-icon sg-format-button apple-tooltip-trigger" aria-label={label} data-tooltip={label} aria-pressed={(value.align ?? "left") === align} onClick={() => onChange({ ...value, align })}><Icon size={18} aria-hidden="true" /></button>)}</div></div>
    <ScheduleGeneratorColor label="Text color" value={value.fontColor} onChange={fontColor => onChange({ ...value, fontColor })} />
    <ScheduleGeneratorColor label="Background color" value={value.backgroundColor} onChange={backgroundColor => onChange({ ...value, backgroundColor })} />
    <ScheduleBorderControls text value={value} onChange={border => onChange({ ...value, ...border })} />
  </>;
}
