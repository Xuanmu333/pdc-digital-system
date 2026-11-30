export const RF_ITEM_GROUPS = [
  { name: "Current", items: ["PA Current@23dBm", "PA Current@26dBm"] },
  { name: "Sensitivity", items: ["DMIMO Sensitivity@10M", "DMIMO Sensitivity@20M", "DRX Sensitivity@10M", "DRX Sensitivity@20M", "PMIMO Sensitivity@10M", "PMIMO Sensitivity@20M", "PRX Sensitivity@10M", "PRX Sensitivity@20M"] },
  { name: "Connectivity", items: ["WLAN 2.4G Avg current", "WLAN 2.4G Avg Sensitivity", "WLAN 5G Avg current", "WLAN 5G Avg Sensitivity"] },
  { name: "GPS", items: ["GPS L1 CN0", "GPS L5 CN0"] },
  { name: "UWB", items: ["UWB Sensitivity"] },
] as const;

export const RF_ITEM_SUGGESTIONS = [
  "DMIMO Sensitivity@10M", "DMIMO Sensitivity@20M", "DRX Sensitivity@10M", "DRX Sensitivity@20M",
  "PA Current@23dBm", "PA Current@26dBm", "PMIMO Sensitivity@10M", "PMIMO Sensitivity@20M",
  "PRX Sensitivity@10M", "PRX Sensitivity@20M", "WLAN 2.4G Avg current", "WLAN 2.4G Avg Sensitivity",
  "WLAN 5G Avg current", "WLAN 5G Avg Sensitivity", "GPS L1 CN0", "GPS L5 CN0", "UWB Sensitivity",
] as const;

export function isRfNumericColumn(header: string): boolean {
  return !["project", "item", "items"].includes(header.trim().toLowerCase());
}

export function isRfNumericDraft(value: string): boolean {
  return /^[+-]?(?:\d*(?:\.\d*)?)$/.test(value)
    || /^[+-]?(?:\d+\.?\d*|\.\d+)%$/.test(value);
}

export function isRfNumericValue(value: string): boolean {
  const number = value.trim();
  const numeric = number.endsWith("%") ? number.slice(0, -1) : number;
  return number === "" || (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(numeric) && Number.isFinite(Number(numeric)));
}
