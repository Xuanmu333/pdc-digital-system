import { Check } from "@phosphor-icons/react";

const colors = [ ["Graphite", "#51545e"], ["Blue", "#3566a8"], ["Red", "#b45b55"], ["Amber", "#a17a3b"], ["Green", "#537b68"] ];
export default function ScheduleGeneratorColor({ label, value, onChange }: { label: string; value?: string; onChange: (color?: string) => void }) {
  return <div className="sg-field sg-color-field"><span>{label}</span><div className="sg-colors">
    {colors.map(([name, color]) => <button key={color} type="button" aria-label={`${label}: ${name}`} aria-pressed={value === color} style={{ backgroundColor: color }} onClick={() => onChange(color)}>{value === color && <Check size={13} weight="bold" />}</button>)}
    <label className="sg-custom-color apple-tooltip-trigger" data-tooltip="Choose custom color"><input type="color" aria-label={`Custom ${label.toLowerCase()}`} value={value || "#51545e"} onChange={event => onChange(event.target.value)} /><span>+</span></label>
  </div><button className="sg-text-button" type="button" disabled={!value} onClick={() => onChange(undefined)}>Use default</button></div>;
}
