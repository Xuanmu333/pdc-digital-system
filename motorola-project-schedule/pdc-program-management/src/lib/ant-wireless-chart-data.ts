export const ANT_WIRELESS_GROUPS = [
  { title: "Wifi 2.4G", metrics: [{ key: "wifi24Trp", title: "WiFi2.4G Average 11b, 11M TRP" }, { key: "wifi24Tis", title: "WiFi2.4G Average 11b, 11M TIS" }] },
  { title: "Wifi 5G", metrics: [{ key: "wifi5Trp", title: "WiFi5G Average 11a, 6M TRP" }, { key: "wifi5Tis", title: "WiFi5G Average 11a, 6M TIS" }] },
  { title: "GPS only L1", metrics: [{ key: "gpsL1", title: "GPS only L1" }] },
] as const;
