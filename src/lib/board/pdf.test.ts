import test from "node:test";
import assert from "node:assert/strict";
import { parsePageRangeInput } from "./pdf.ts";

test("parsePageRangeInput parses single pages, ranges, reverse ranges and ignores out-of-bounds", () => {
  assert.deepEqual(parsePageRangeInput("1", 8), [1]);
  assert.deepEqual(parsePageRangeInput("1, 3-5, 8", 8), [1, 3, 4, 5, 8]);
  assert.deepEqual(parsePageRangeInput("5-3 ; 2", 8), [2, 3, 4, 5]);
  assert.deepEqual(parsePageRangeInput("1, 99, 0", 8), [1]);
  assert.deepEqual(parsePageRangeInput("", 8), []);
});
