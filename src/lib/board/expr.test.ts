import assert from "node:assert/strict";
import test from "node:test";
import { compileExpr } from "./expr.ts";

function at(source: string, x: number) {
  const fn = compileExpr(source);
  assert.equal(typeof fn, "function", typeof fn === "object" ? fn.error : "");
  return (fn as (n: number) => number)(x);
}

test("puissances, priorité du moins unaire, virgule et juxtaposition", () => {
  assert.equal(at("x^2", 3), 9);
  assert.equal(at("x²", -4), 16);
  // Critical math precedence fix from v1: -x^2 === -(x^2), NOT (-x)^2!
  assert.equal(at("-x^2", 3), -9);
  assert.equal(at("-x²", 4), -16);
  assert.equal(at("(-x)^2", 3), 9);
  assert.equal(at("2^-3", 0), 0.125);
  assert.equal(at("-2^3", 0), -8);
  assert.equal(at("2^3^2", 0), 512);
  assert.equal(at("2x+1", 4), 9);
  assert.equal(at("-2x²+3x-1", 2), -3);
  assert.equal(at("(x+1)(x-1)", 3), 8);
  assert.equal(at("-3,5", 0), -3.5);
});

test("fonctions et symboles français (π, √, racine)", () => {
  assert.ok(Math.abs(at("sin(0)", 1)) < 1e-9);
  assert.ok(Math.abs(at("cos(π)", 0) + 1) < 1e-9);
  assert.ok(Math.abs(at("2π", 0) - 2 * Math.PI) < 1e-9);
  assert.ok(Math.abs(at("sqrt(x)", 9) - 3) < 1e-9);
  assert.ok(Math.abs(at("√x", 16) - 4) < 1e-9);
  assert.ok(Math.abs(at("√(x+1)", 8) - 3) < 1e-9);
  assert.ok(Math.abs(at("racine(x)", 25) - 5) < 1e-9);
  assert.equal(at("abs(-x)", 2), 2);
});

test("rejette une fonction inconnue", () => {
  const bad = compileExpr("foo(x)");
  assert.equal(typeof bad, "object");
});
