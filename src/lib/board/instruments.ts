import { clamp, dist } from "./geometry.ts";
import { PX_PER_CM, type Instrument, type InstrumentKind, type Vec } from "./types.ts";

export function toLocal(inst: Instrument, p: Vec): Vec {
  const dx = p.x - inst.x;
  const dy = p.y - inst.y;
  const c = Math.cos(inst.rot);
  const s = Math.sin(inst.rot);
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

export function toWorld(inst: Instrument, p: Vec): Vec {
  const c = Math.cos(inst.rot);
  const s = Math.sin(inst.rot);
  return { x: inst.x + p.x * c - p.y * s, y: inst.y + p.x * s + p.y * c };
}

/** +1 = graduations at TOP edge (body below, natural default); -1 = flipped (graduations at bottom). */
export function rulerDir(inst: Instrument): 1 | -1 {
  return inst.flipped ? -1 : 1;
}

export function squareFlipX(inst: Instrument): 1 | -1 {
  return inst.flipped ? -1 : 1;
}

export function squareLegY(inst: Instrument): number {
  return Math.round(inst.size * 0.72);
}

export function protractorDirY(inst: Instrument): 1 | -1 {
  return inst.flipped ? 1 : -1;
}

export function protractorArmRad(inst: Instrument): number {
  const deg = clamp(inst.armAngle ?? 50, 0, 180);
  const effectiveDeg = inst.scaleDir === "left" ? 180 - deg : deg;
  return (effectiveDeg * Math.PI) / 180;
}

export function protractorPointAtDeg(inst: Instrument, deg: number, radius: number): Vec {
  const effectiveDeg = inst.scaleDir === "left" ? 180 - deg : deg;
  const rad = (effectiveDeg * Math.PI) / 180;
  const fy = protractorDirY(inst);
  return { x: Math.cos(rad) * radius, y: fy * Math.sin(rad) * radius };
}

export function compassHead(inst: Instrument): Vec {
  return { x: inst.size * 0.5, y: -Math.max(82, Math.min(165, inst.size * 0.62)) };
}

export function sizeHandle(inst: Instrument): Vec {
  if (inst.kind === "ruler") return { x: inst.size + 16, y: 26 * rulerDir(inst) };
  if (inst.kind === "square") return { x: squareFlipX(inst) * (inst.size + 16), y: -18 };
  if (inst.kind === "compass") return { x: inst.size * 0.76, y: compassHead(inst).y * 0.48 };
  return { x: inst.size + 20, y: 0 };
}

export function rotHandle(inst: Instrument): Vec {
  if (inst.kind === "ruler") return { x: inst.size + 44, y: 26 * rulerDir(inst) };
  if (inst.kind === "square") return { x: squareFlipX(inst) * (inst.size + 44), y: -18 };
  if (inst.kind === "compass") {
    const h = compassHead(inst);
    return { x: h.x, y: h.y - 26 };
  }
  return { x: -inst.size - 20, y: 0 };
}

export function cursorHandle(inst: Instrument): Vec | null {
  if (inst.kind === "ruler") {
    const cx = clamp(inst.cursor ?? 0, 0, inst.size);
    return { x: cx, y: 66 * rulerDir(inst) };
  }
  if (inst.kind === "protractor") {
    return protractorPointAtDeg(inst, inst.armAngle ?? 50, inst.size + 14);
  }
  if (inst.kind === "compass") {
    return { x: inst.size, y: 0 };
  }
  return null;
}

export function closeHandle(inst: Instrument): Vec {
  if (inst.kind === "ruler") return { x: -20, y: 26 * rulerDir(inst) };
  if (inst.kind === "square") return { x: -squareFlipX(inst) * 18, y: -squareLegY(inst) };
  if (inst.kind === "compass") {
    const h = compassHead(inst);
    return { x: h.x - 28, y: h.y - 10 };
  }
  return { x: inst.size + 20, y: protractorDirY(inst) * 28 };
}

export type InstrumentHit = "body" | "rot" | "size" | "cursor" | "close";

export function hitInstrument(inst: Instrument, world: Vec, zoom: number): InstrumentHit | null {
  const tol = 18 / zoom;
  if (dist(world, toWorld(inst, closeHandle(inst))) <= tol * 0.85) return "close";
  const cur = cursorHandle(inst);
  if (cur && dist(world, toWorld(inst, cur)) <= tol) return "cursor";
  if (dist(world, toWorld(inst, sizeHandle(inst))) <= tol) return "size";
  if (dist(world, toWorld(inst, rotHandle(inst))) <= tol) return "rot";
  return contains(inst, world, 10 / zoom) ? "body" : null;
}

export function snapToInstruments(world: Vec, instruments: Instrument[], zoom: number): Vec {
  const tol = 15 / zoom;
  let best = world;
  let bestD = tol;
  for (const inst of instruments) {
    for (const p of guides(inst)) {
      const projected = p.project(world);
      const d = dist(world, projected);
      if (d < bestD) {
        best = projected;
        bestD = d;
      }
    }
  }
  return best;
}

export function defaultInstrument(
  kind: InstrumentKind,
  index: number,
  sheet: { w: number; h: number } = { w: 1280, h: 720 },
): Omit<Instrument, "id" | "kind"> {
  const shift = index * 18;
  const cx = Math.round(sheet.w / 2);
  const cy = Math.round(sheet.h / 2);
  if (kind === "ruler") {
    const size = Math.round(14 * PX_PER_CM);
    return {
      x: Math.max(50, Math.round(cx - size / 2) + shift),
      y: Math.round(sheet.h * 0.24) + shift,
      rot: 0,
      size,
      flipped: false,
      cursor: Math.round(6 * PX_PER_CM),
    };
  }
  if (kind === "square") {
    return {
      x: Math.round(sheet.w * 0.22) + shift,
      y: Math.round(sheet.h * 0.68) + shift,
      rot: 0,
      size: Math.round(8 * PX_PER_CM),
      flipped: false,
    };
  }
  if (kind === "compass") {
    return {
      x: Math.round(sheet.w * 0.56) + shift,
      y: Math.round(cy) + shift,
      rot: 0,
      size: Math.round(4 * PX_PER_CM),
    };
  }
  return {
    x: cx,
    y: Math.round(sheet.h * 0.72),
    rot: 0,
    size: 165,
    flipped: false,
    armAngle: 50,
    scaleDir: "right",
  };
}

function contains(inst: Instrument, world: Vec, tol: number): boolean {
  const p = toLocal(inst, world);
  if (inst.kind === "ruler") {
    const dir = rulerDir(inst);
    const yMin = dir < 0 ? -52 - tol : -tol;
    const yMax = dir < 0 ? tol : 52 + tol;
    return p.x >= -tol && p.x <= inst.size + tol && p.y >= yMin && p.y <= yMax;
  }
  if (inst.kind === "square") {
    const fx = squareFlipX(inst);
    const ly = squareLegY(inst);
    const u = (p.x * fx) / inst.size;
    const v = -p.y / ly;
    if (u < -tol / inst.size || v < -tol / ly || u + v > 1 + tol / Math.min(inst.size, ly)) return false;
    // Inner triangular cutout lets clicks pass through!
    if (u > 0.22 && v > 0.22 && u + v < 0.72) return false;
    return true;
  }
  if (inst.kind === "compass") {
    const head = compassHead(inst);
    const nearLeft = distToLocalSeg(p, { x: 0, y: 0 }, head) <= 18;
    const nearRight = distToLocalSeg(p, { x: inst.size, y: 0 }, head) <= 18;
    const nearCenter = dist(p, { x: 0, y: 0 }) <= 22;
    const nearHead = dist(p, head) <= 22;
    return nearLeft || nearRight || nearCenter || nearHead;
  }
  const fy = protractorDirY(inst);
  const d = Math.hypot(p.x, p.y);
  const sideOk = fy < 0 ? p.y <= 14 + tol : p.y >= -14 - tol;
  return d <= inst.size + tol && sideOk;
}

function distToLocalSeg(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function guides(inst: Instrument): { project: (p: Vec) => Vec }[] {
  const edge = (a: Vec, b: Vec) => ({
    project: (p: Vec) => toWorld(inst, projectSegment(toLocal(inst, p), a, b)),
  });
  if (inst.kind === "ruler") return [edge({ x: 0, y: 0 }, { x: inst.size, y: 0 })];
  if (inst.kind === "square") {
    const fx = squareFlipX(inst);
    const ly = squareLegY(inst);
    return [
      edge({ x: 0, y: 0 }, { x: fx * inst.size, y: 0 }),
      edge({ x: 0, y: 0 }, { x: 0, y: -ly }),
      edge({ x: fx * inst.size, y: 0 }, { x: 0, y: -ly }),
    ];
  }
  if (inst.kind === "compass") {
    return [
      {
        project: (p: Vec) => {
          const local = toLocal(inst, p);
          const len = Math.hypot(local.x, local.y) || 1;
          return toWorld(inst, { x: (local.x / len) * inst.size, y: (local.y / len) * inst.size });
        },
      },
    ];
  }
  const armEnd = protractorPointAtDeg(inst, inst.armAngle ?? 50, inst.size);
  return [edge({ x: -inst.size, y: 0 }, { x: inst.size, y: 0 }), edge({ x: 0, y: 0 }, armEnd)];
}

function projectSegment(p: Vec, a: Vec, b: Vec): Vec {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby || 1;
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / len2, 0, 1);
  return { x: a.x + abx * t, y: a.y + aby * t };
}
