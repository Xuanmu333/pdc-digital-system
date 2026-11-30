"use client";

import { AntPerformanceCharts } from "@/components/AntWwanCharts";
import { ANT_WIRELESS_GROUPS } from "@/lib/ant-wireless-chart-data";

export default function AntWirelessCharts(props: { headers: string[]; rows: string[][]; projects: { project: string; launchDate: string }[] }) {
  return <AntPerformanceCharts {...props} groups={ANT_WIRELESS_GROUPS} section="WLAN/GPS/BT Performance" label="ANT Phone WLAN/GPS/BT charts" />;
}
