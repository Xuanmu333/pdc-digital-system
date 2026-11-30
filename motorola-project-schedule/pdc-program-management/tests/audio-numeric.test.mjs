import test from "node:test";
import assert from "node:assert/strict";
import { isAudioNumericColumn } from "../src/lib/function-data.ts";

test("Audio tabs keep only their specified text columns", () => {
  for (const category of ["phone", "earbuds", "watch", "tag"]) {
    assert.equal(isAudioNumericColumn(category, "Project"), false);
    assert.equal(isAudioNumericColumn(category, "PCC"), true);
  }
  assert.equal(isAudioNumericColumn("earbuds", "India/non-india"), false);
  assert.equal(isAudioNumericColumn("earbuds", "OBS/TWS"), false);
  assert.equal(isAudioNumericColumn("earbuds", "PCC_20-100Hz"), true);
  assert.equal(isAudioNumericColumn("phone", "Handsfree SMOS"), true);
  assert.equal(isAudioNumericColumn("watch", "Attack time(ms)"), true);
  assert.equal(isAudioNumericColumn("tag", "Loudness_avg"), true);
});
