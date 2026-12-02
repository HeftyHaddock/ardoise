import assert from "node:assert/strict";
import test from "node:test";
import {
  correctPoint,
  erasePolylineByCircle,
  parentFromWorld,
  shapeVertices,
  worldFromParent,
} from "./geometry.ts";
import type { CalSample, DocItem } from "./types.ts";

function doc(partial: Partial<DocItem> = {}): DocItem {
  return {
    id: "d",
    imageId: "i",
    name: "fiche",
    x: 10,
    y: 20,
    w: 100,
    h: 200,
    baseW: 100,
    baseH: 200,
    locked: false,
    ...partial,
  };
}

test("annotations stay glued when the sheet moves or scales", () => {
  const local = { x: 50, y: 40 };
  const sheet = doc();
  assert.deepEqual(worldFromParent(sheet, local), { x: 60, y: 60 });
  assert.deepEqual(parentFromWorld(sheet, { x: 60, y: 60 }), local);

  const moved = doc({ x: 130, y: 70 });
  assert.deepEqual(worldFromParent(moved, local), { x: 180, y: 110 });

  const scaled = doc({ x: 130, y: 70, w: 200, h: 400 });
  assert.deepEqual(worldFromParent(scaled, local), { x: 230, y: 150 });

  const pagePoint = { x: 400, y: 80 };
  assert.deepEqual(worldFromParent(null, pagePoint), pagePoint);
});

test("segment-accurate eraser cuts through a simplified 2-point stroke", () => {
  const line = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ];
  const cut = erasePolylineByCircle(line, { x: 50, y: 0 }, 10);
  assert.ok(cut !== null);
  assert.equal(cut!.length, 2);
  assert.ok(Math.abs(cut![0]![1]!.x - 40) < 0.01);
  assert.ok(Math.abs(cut![1]![0]!.x - 60) < 0.01);

  const miss = erasePolylineByCircle(line, { x: 50, y: 30 }, 10);
  assert.equal(miss, null);
});

test("equilateral triangle generates 3 equal sides", () => {
  const verts = shapeVertices("tri-equi", { x: 0, y: 0 }, { x: 100, y: 100 });
  assert.equal(verts.length, 3);
  const d01 = Math.hypot(verts[1]!.x - verts[0]!.x, verts[1]!.y - verts[0]!.y);
  const d12 = Math.hypot(verts[2]!.x - verts[1]!.x, verts[2]!.y - verts[1]!.y);
  const d20 = Math.hypot(verts[0]!.x - verts[2]!.x, verts[0]!.y - verts[2]!.y);
  assert.ok(Math.abs(d01 - d12) < 1e-6);
  assert.ok(Math.abs(d12 - d20) < 1e-6);
});

test("nine-point calibration undoes a constant stylus offset", () => {
  const samples: CalSample[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const expected = { x: col * 100, y: row * 100 };
      samples.push({ expected, raw: { x: expected.x + 30, y: expected.y - 10 } });
    }
  }
  const corrected = correctPoint({ x: 130, y: 90 }, samples);
  assert.ok(Math.abs(corrected.x - 100) < 0.5, `x=${corrected.x}`);
  assert.ok(Math.abs(corrected.y - 100) < 0.5, `y=${corrected.y}`);
  const same = correctPoint({ x: 40, y: 40 }, null);
  assert.deepEqual(same, { x: 40, y: 40 });
});
