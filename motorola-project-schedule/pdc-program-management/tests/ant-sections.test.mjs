import assert from "node:assert/strict";
import { test } from "node:test";
import { ANT_FUNCTION_SECTIONS, functionSheetFromCategory } from "../src/lib/function-data.ts";

test("ANT product tabs resolve to their own worksheets", () => {
  for (const category of ["phone", "earbuds", "watch", "tag"]) {
    assert.equal(functionSheetFromCategory("ant", category)?.title.toLowerCase(), category);
  }
  assert.equal(functionSheetFromCategory("ant", "ant"), null);
});

test("ANT sections match the requested product-specific navigation", () => {
  const basic = "ANT Basic Information";
  const wwan = "WWAN Performance";
  const wlan = "WLAN/GPS/BT Performance";
  const premium = "Premium Technology";
  assert.deepEqual(ANT_FUNCTION_SECTIONS.phone, [basic, wwan, wlan, premium]);
  assert.deepEqual(ANT_FUNCTION_SECTIONS.earbuds, [basic, wlan, premium]);
  assert.deepEqual(ANT_FUNCTION_SECTIONS.watch, [basic, wwan, wlan, premium]);
  assert.deepEqual(ANT_FUNCTION_SECTIONS.tag, [basic, wlan, premium]);
});
