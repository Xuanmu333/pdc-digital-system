import assert from "node:assert/strict";
import test from "node:test";
import { isRfNumericColumn, isRfNumericDraft, isRfNumericValue } from "../src/lib/rf-data-items.ts";

test("RF data columns require numeric values, while Project and Items remain text", () => {
  assert.equal(isRfNumericColumn("Project"), false);
  assert.equal(isRfNumericColumn("Items"), false);
  assert.equal(isRfNumericColumn("B1"), true);
  for (const value of ["", "0", "-23.5", "+0.25", ".5", "1.", "32.17%", "-.5%"]) {
    assert.equal(isRfNumericValue(value), true, value);
  }
  for (const value of ["text", "12abc", "12%%", "%", "-", ".", "Infinity"]) {
    assert.equal(isRfNumericValue(value), false, value);
  }
});

test("RF numeric editor permits incomplete numbers but rejects letters", () => {
  for (const value of ["", "-", "+", ".", "-.", "1.", "-1.25", "32.17%", "-.5%"]) {
    assert.equal(isRfNumericDraft(value), true, value);
  }
  for (const value of ["abc", "1a", "2%%", "1,000"]) {
    assert.equal(isRfNumericDraft(value), false, value);
  }
});

test("Audio and RF numeric fields accept percentages, but not arbitrary text", () => {
  for (const value of ["0%", "32.17%", "-5.5%", "+.25%", "1.%"]) {
    assert.equal(isRfNumericDraft(value), true, value);
    assert.equal(isRfNumericValue(value), true, value);
  }
  for (const value of ["%", "-%", "12%%", "12 %", "abc%", "Infinity%", "1,000%"]) {
    assert.equal(isRfNumericDraft(value), false, value);
    assert.equal(isRfNumericValue(value), false, value);
  }
});
