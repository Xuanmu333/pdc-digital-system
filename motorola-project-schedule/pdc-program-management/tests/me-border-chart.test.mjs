import assert from "node:assert/strict";
import { test } from "node:test";
import { ME_BORDER_FIELDS, meBorderColumns, meBorderGroups } from "../src/lib/me-border-chart-data.ts";

const headers = ["Project", ...ME_BORDER_FIELDS.phone, ...ME_BORDER_FIELDS.cg];

test("ME Border chart maps Phone and CG Top, Bot, Side columns separately", () => {
  assert.deepEqual(meBorderColumns(headers), { project: 0, phone: [1, 2, 3], cg: [4, 5, 6] });
  assert.deepEqual(meBorderColumns(["Project", "Phone Top Border (mm)", "CG Side Border (mm)"]), { project: 0, phone: [1, -1, -1], cg: [-1, -1, 2] });
});

test("ME Border chart groups by Product Family and sorts by Roadmap date then project", () => {
  const projects = [
    { project: "Zeus", productFamily: "Razr", launchDate: "2027-02" },
    { project: "Alpha", productFamily: "Razr", launchDate: "2027-02" },
    { project: "Early", productFamily: "Razr", launchDate: "2027-01" },
    { project: "Other", productFamily: "Moto G", launchDate: "2027-03" },
  ];
  const rows = [
    ["Zeus", "1", "2", "3", "4", "5", "6"],
    ["Alpha", "1.1", "2.1", "3.1", "4.1", "5.1", "6.1"],
    ["Early", "0.9", "1.9", "2.9", "3.9", "4.9", "5.9"],
    ["Other", "1", "", "3", "4", "", "6"],
  ];
  const groups = meBorderGroups(headers, rows, projects);
  assert.deepEqual(groups.map(({ family, points }) => [family, points.map(({ project }) => project)]), [
    ["Moto G", ["Other"]], ["Razr", ["Early", "Alpha", "Zeus"]],
  ]);
  assert.deepEqual(groups[0].points[0], { project: "Other", launchDate: "2027-03", phone: [1, null, 3], cg: [4, null, 6] });
});

test("ME Border chart averages valid duplicate values and keeps zero distinct from missing", () => {
  const projects = [{ project: "A", productFamily: "Signature", launchDate: "" }];
  const rows = [["A", "1", "", "0", "3", "", "5"], ["A", "3", "2", "0", "5", "", "7"]];
  assert.deepEqual(meBorderGroups(headers, rows, projects), [
    { family: "Signature", points: [{ project: "A", launchDate: "", phone: [2, 2, 0], cg: [4, null, 6] }] },
  ]);
});
