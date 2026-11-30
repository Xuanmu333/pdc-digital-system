export function heatmapDisplayLabel(value: string | undefined, fallback: string): string {
  return value?.trim() || fallback;
}

export function hasBlankHeatmapLabel(
  edits: readonly { sheet: string; field: string; value: string }[],
  config: { hidden: string[]; custom: readonly { label: string }[] },
  sheet = "SW Heatmap",
): boolean {
  return edits.some((edit) => edit.sheet === sheet
    && edit.field.endsWith(" Label")
    && !config.hidden.includes(edit.field.slice(0, -" Label".length))
    && !edit.value.trim())
    || config.custom.some((option) => !option.label.trim());
}

export const hasBlankSwHeatmapLabel = hasBlankHeatmapLabel;
