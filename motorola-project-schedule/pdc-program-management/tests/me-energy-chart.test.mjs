import assert from "node:assert/strict";
import { test } from "node:test";
import { meEnergyColumns, meEnergyGroups } from "../src/lib/me-energy-chart-data.ts";

test("ME Energy chart finds the Energy to volume column without changing other ME fields", () => {
  assert.deepEqual(meEnergyColumns(["Project", "Energy to volume", "Other"]), { project: 0, energy: 1 });
  assert.deepEqual(meEnergyColumns(["Project", "Energy-to-Volume Ratio (%)"]), { project: 0, energy: 1 });
});

test("ME Energy chart groups by Product Family and orders projects by Roadmap date then name", () => {
  const projects = [
    { project: "Zeus", productFamily: "Razr", launchDate: "2027-02" },
    { project: "Alpha", productFamily: "Razr", launchDate: "2027-02" },
    { project: "Early", productFamily: "Razr", launchDate: "2027-01" },
    { project: "Other", productFamily: "Moto G", launchDate: "2027-03" },
  ];
  const rows = [["Zeus", "82%"], ["Alpha", "81.5%"], ["Early", "79%"], ["Other", "90%"]];
  assert.deepEqual(meEnergyGroups(["Project", "Energy to volume"], rows, projects), [
    { family: "Moto G", points: [{ project: "Other", launchDate: "2027-03", value: 90 }] },
    { family: "Razr", points: [
      { project: "Early", launchDate: "2027-01", value: 79 },
      { project: "Alpha", launchDate: "2027-02", value: 81.5 },
      { project: "Zeus", launchDate: "2027-02", value: 82 },
    ] },
  ]);
});

test("ME Energy chart preserves empty values and averages valid repeated project records", () => {
  const projects = [{ project: "A", productFamily: "Signature", launchDate: "" }];
  assert.deepEqual(meEnergyGroups(["Project", "Energy to volume"], [["A", "20%"], ["A", "30%"], ["B", ""]], projects), [
    { family: "Signature", points: [{ project: "A", launchDate: "", value: 25 }] },
    { family: "Uncategorized", points: [{ project: "B", launchDate: "", value: null }] },
  ]);
});
