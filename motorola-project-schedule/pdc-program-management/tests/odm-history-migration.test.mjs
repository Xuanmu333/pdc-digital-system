import assert from "node:assert/strict";
import test from "node:test";
import {normalizeHistory} from "../scripts/lib/odm-history.mjs";

const suppliers = [["lc", "LC", true], ["hq", "HQ", true]];
const month = ["Product", "ODM", "FY25 Jan.", "FY25 Feb.", "FY25 Mar."];
const phoneMerge = {startRowIndex:1, endRowIndex:3, startColumnIndex:0, endColumnIndex:1};
const serial = iso => (Date.parse(iso + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000;
const asRows = rows => rows.map(row => JSON.stringify(row)).sort();

test("MTR natural-year months: retain zero, merged product names and both supplier product groups; omit blanks", () => {
  const values = [month, ["Phone", "LC", 0, "", 79.125], ["", "HQ", 63], ["IoT", "LC", 55.5, ""]];
  const {rows, blanks} = normalizeHistory("MTR", values, [phoneMerge], suppliers);
  assert.equal(blanks, 5);
  assert.deepEqual(asRows(rows), asRows([
    ["MTR", "Phone", "lc", serial("2025-01-01"), 0],
    ["MTR", "Phone", "lc", serial("2025-03-01"), 79.125],
    ["MTR", "Phone", "hq", serial("2025-01-01"), 63],
    ["MTR", "IoT", "lc", serial("2025-01-01"), 55.5],
  ]));
});

test("QBR fiscal Q1 starts in April and Q4 is January of the following calendar year", () => {
  const values = [["Product", "ODM", "FY24.Q1", "FY24.Q4", "FY25.Q1"], ["Phone", "LC", 80, 0, 100]];
  const {rows, blanks} = normalizeHistory("QBR", values, [], suppliers);
  assert.equal(blanks, 0);
  assert.deepEqual(asRows(rows), asRows([
    ["QBR", "Phone", "lc", serial("2024-04-01"), 80],
    ["QBR", "Phone", "lc", serial("2025-01-01"), 0],
    ["QBR", "Phone", "lc", serial("2025-04-01"), 100],
  ]));
});

for (const [label, values, master = suppliers] of [
  ["unknown supplier", [month, ["Phone", "Unknown", 80]]],
  ["ambiguous supplier master", [month, ["Phone", "HQ", 80]], [...suppliers, ["other", "HQ", true]]],
  ["nonnumeric score", [month, ["Phone", "HQ", "TBD"]]],
  ["invalid month header", [["Product", "ODM", "FY25 XIII."], ["Phone", "HQ", 80]]],
  ["duplicate period column", [["Product", "ODM", "FY25 Jan.", "FY25 Jan."], ["Phone", "HQ", 80, 81]]],
  ["duplicate fact identity", [month, ["Phone", "HQ", 80], ["Phone", "HQ", 80]]],
  ["missing product not covered by a merge", [month, ["Phone", "LC", 80], ["", "HQ", 75]]],
]) {
  test("migration rejects " + label, () => assert.throws(() => normalizeHistory("MTR", values, [], master)));
}
