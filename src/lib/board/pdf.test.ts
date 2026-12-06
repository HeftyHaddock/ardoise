import test from "node:test";
import assert from "node:assert/strict";
import { clampCropRect, parsePageRangeInput } from "./pdf.ts";

test("parsePageRangeInput parses single pages, ranges, reverse ranges and ignores out-of-bounds", () => {
  assert.deepEqual(parsePageRangeInput("1", 8), [1]);
  assert.deepEqual(parsePageRangeInput("1, 3-5, 8", 8), [1, 3, 4, 5, 8]);
  assert.deepEqual(parsePageRangeInput("5-3 ; 2", 8), [2, 3, 4, 5]);
  assert.deepEqual(parsePageRangeInput("1, 99, 0", 8), [1]);
  assert.deepEqual(parsePageRangeInput("", 8), []);
});

test("clampCropRect normalizes inverted or out-of-bounds rectangles cleanly", () => {
  const inverted = clampCropRect({ x: 0.7, y: 0.6, w: -0.4, h: -0.3 });
  assert.ok(Math.abs(inverted.x - 0.3) < 1e-6);
  assert.ok(Math.abs(inverted.y - 0.3) < 1e-6);
  assert.ok(Math.abs(inverted.w - 0.4) < 1e-6);
  assert.ok(Math.abs(inverted.h - 0.3) < 1e-6);

  const clamped = clampCropRect({ x: 0.95, y: -0.2, w: 0.5, h: 1.5 });
  assert.ok(clamped.x >= 0 && clamped.x + clamped.w <= 1 + 1e-6);
  assert.ok(clamped.y >= 0 && clamped.y + clamped.h <= 1 + 1e-6);
});
