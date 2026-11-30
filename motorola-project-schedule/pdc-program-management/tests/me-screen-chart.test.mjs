import assert from "node:assert/strict";
import { test } from "node:test";
import { meScreenRatioColumns, meScreenRatioGroups } from "../src/lib/me-screen-chart-data.ts";

const headers = ["Project", "AA to Housing Ratio %", "AA to lens Ratio %"];

test("ME Screen chart reads only the two requested ratio columns", () => {
  assert.deepEqual(meScreenRatioColumns(headers), { project: 0, housing: 1, lens: 2 });
  assert.deepEqual(meScreenRatioColumns(["Project", "AA to Housing Ratio (%)", "AA to Lens Ratio (%)"]), { project: 0, housing: 1, lens: 2 });
});

test("ME Screen chart groups by Product Family and sorts by Roadmap date then project", () => {
  const projects = [
    { project: "Zeus", productFamily: "Razr", launchDate: "2027-02" },
    { project: "Alpha", productFamily: "Razr", launchDate: "2027-02" },
    { project: "Early", productFamily: "Razr", launchDate: "2027-01" },
    { project: "Other", productFamily: "Moto G", launchDate: "2027-03" },
  ];
  const rows = [
    ["Zeus", "80%", "75%"], ["Alpha", "81.5%", ""], ["Early", "79%", "77%"], ["Other", "90%", "88%"],
  ];
  assert.deepEqual(meScreenRatioGroups(headers, rows, projects), [
    { family: "Moto G", points: [{ project: "Other", launchDate: "2027-03", housing: 90, lens: 88 }] },
    { family: "Razr", points: [
      { project: "Early", launchDate: "2027-01", housing: 79, lens: 77 },
      { project: "Alpha", launchDate: "2027-02", housing: 81.5, lens: null },
      { project: "Zeus", launchDate: "2027-02", housing: 80, lens: 75 },
    ] },
  ]);
});

test("ME Screen chart keeps missing ratios absent and averages repeated project records", () => {
  const projects = [{ project: "A", productFamily: "Razr", launchDate: "" }];
  assert.deepEqual(meScreenRatioGroups(headers, [["A", "80%", ""], ["A", "90%", "70%"], ["B", "", ""]], projects), [
    { family: "Razr", points: [{ project: "A", launchDate: "", housing: 85, lens: 70 }] },
    { family: "Uncategorized", points: [{ project: "B", launchDate: "", housing: null, lens: null }] },
  ]);
});
