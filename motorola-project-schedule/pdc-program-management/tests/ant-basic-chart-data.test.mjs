import assert from "node:assert/strict";
import { test } from "node:test";
import { antBasicColumns, antBasicPoints } from "../src/lib/ant-basic-chart-data.ts";

const headers = ["Project", "Top keepout", "Bottom keepout"];
const rows = [
  ["Zulu_27", "2.3", "2.5"],
  ["Beta_26", "1.95", "0.8"],
  ["Alpha_26", "", "1.2"],
  ["Invalid_26", "N/A", ""],
];
const projects = [
  { project: "Zulu_27", launchDate: "2027-01" },
  { project: "Beta_26", launchDate: "2026-04" },
  { project: "Alpha_26", launchDate: "2026-04" },
];

test("ANT Basic Information reads the matching keepout columns", () => {
  assert.deepEqual(antBasicColumns(headers), { project: 0, top: 1, bottom: 2 });
  assert.deepEqual(antBasicColumns(["Project", "Top Keepout (mm)", "Bottom Keepout (mm)"]), { project: 0, top: -1, bottom: -1 });
});

test("ANT keepout bars use numeric sheet values and Roadmap launch order", () => {
  assert.deepEqual(antBasicPoints(headers, rows, projects, "top"), [
    { project: "Beta_26", value: 1.95, launchDate: "2026-04" },
    { project: "Zulu_27", value: 2.3, launchDate: "2027-01" },
  ]);
  assert.deepEqual(antBasicPoints(headers, rows, projects, "bottom").map(({ project }) => project), ["Alpha_26", "Beta_26", "Zulu_27"]);
});
