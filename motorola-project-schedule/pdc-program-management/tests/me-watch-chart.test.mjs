import assert from "node:assert/strict";
import { test } from "node:test";
import { functionProjectColumn } from "../src/lib/function-data.ts";
import { meScreenRatioColumns, meScreenRatioGroups } from "../src/lib/me-screen-chart-data.ts";
import { meWatchEnergyColumns, meWatchEnergyGroups, parseWatchVolume } from "../src/lib/me-energy-chart-data.ts";
import { meWatchBorderColumns, meWatchBorderGroups } from "../src/lib/me-border-chart-data.ts";

const projects = [
  { project: "Pasha_25", productFamily: "Watch", launchDate: "2025-06" },
  { project: "Juste_25", productFamily: "Watch", launchDate: "2025-05" },
];

test("ME Watch recognizes Product Name as its project column", () => {
  assert.equal(functionProjectColumn(["Product Name", "Battery  [mAh]"], "me", "watch"), 0);
  assert.equal(functionProjectColumn(["Project", "Value"], "me", "phone"), 0);
  assert.equal(functionProjectColumn(["Product Name", "Value"], "me", "phone"), -1);
});

test("ME Watch screen chart reads both formatted percentage columns", () => {
  const headers = ["Product Name", "AA to Housing Ratio %", "AA to lens Ratio %"];
  assert.deepEqual(meScreenRatioColumns(headers), { project: 0, housing: 1, lens: 2 });
  assert.deepEqual(meScreenRatioGroups(headers, [["Pasha_25", "61.10%", "70.92%"], ["Juste_25", "67.24%", "76.37%"]], projects), [
    { family: "Watch", points: [
      { project: "Juste_25", launchDate: "2025-05", housing: 67.24, lens: 76.37 },
      { project: "Pasha_25", launchDate: "2025-06", housing: 61.1, lens: 70.92 },
    ] },
  ]);
});

test("ME Watch volume parses rectangular and cylindrical dimensions", () => {
  assert.ok(Math.abs(parseWatchVolume("44.41*37.92*9.5") - 44.41 * 37.92 * 9.5) < 1e-8);
  assert.ok(Math.abs(parseWatchVolume("⌀46.88*11.81") - Math.PI * (46.88 / 2) ** 2 * 11.81) < 1e-8);
  assert.equal(parseWatchVolume(""), null);
  assert.equal(parseWatchVolume("44.41*37.92"), null);
  assert.equal(parseWatchVolume("44.41*0*9.5"), null);
});

test("ME Watch energy chart uses battery capacity divided by device volume in mAh/mm³", () => {
  const headers = ["Product Name", " size L x W x H  [mm]", "Battery  [mAh]"];
  assert.deepEqual(meWatchEnergyColumns(headers), { project: 0, size: 1, battery: 2 });
  const groups = meWatchEnergyGroups(headers, [["Pasha_25", "⌀46.88*11.81", "450"], ["Juste_25", "44.41*37.92*9.5", "300"], ["Missing", "", "200"]], projects);
  assert.deepEqual(groups.map(({ family, points }) => [family, points.map(({ project }) => project)]), [
    ["Uncategorized", ["Missing"]], ["Watch", ["Juste_25", "Pasha_25"]],
  ]);
  assert.ok(Math.abs(groups[1].points[0].value - 300 / (44.41 * 37.92 * 9.5)) < 1e-12);
  assert.ok(Math.abs(groups[1].points[1].value - 450 / (Math.PI * (46.88 / 2) ** 2 * 11.81)) < 1e-12);
  assert.equal(groups[0].points[0].value, null);
});

test("ME Watch border chart reads only side W and L columns", () => {
  const headers = ["Product Name", "side border（W） [mm]", "Side border（L） [mm]"];
  assert.deepEqual(meWatchBorderColumns(headers), { project: 0, width: 1, length: 2 });
  assert.deepEqual(meWatchBorderGroups(headers, [["Pasha_25", "5.05", "5.05"], ["Juste_25", "3.6", "4.46"]], projects), [
    { family: "Watch", points: [
      { project: "Juste_25", launchDate: "2025-05", width: 3.6, length: 4.46 },
      { project: "Pasha_25", launchDate: "2025-06", width: 5.05, length: 5.05 },
    ] },
  ]);
});
