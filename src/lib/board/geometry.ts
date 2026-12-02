import {
  sheetSize,
  type CalSample,
  type Camera,
  type DocItem,
  type InkKind,
  type Orientation,
  type Vec,
} from "./types.ts";

export function screenToWorld(screen: Vec, camera: Camera): Vec {
  return {
    x: (screen.x - camera.x) / camera.zoom,
    y: (screen.y - camera.y) / camera.zoom,
  };
}

export function worldToScreen(world: Vec, camera: Camera): Vec {
  return {
    x: world.x * camera.zoom + camera.x,
    y: world.y * camera.zoom + camera.y,
  };
}

export function docScale(doc: Pick<DocItem, "w" | "h" | "baseW" | "baseH">) {
  return {
    sx: doc.baseW === 0 ? 1 : doc.w / doc.baseW,
    sy: doc.baseH === 0 ? 1 : doc.h / doc.baseH,
  };
}

export function parentFromWorld(doc: DocItem | null, world: Vec): Vec {
  if (!doc) return { x: world.x, y: world.y };
  const { sx, sy } = docScale(doc);
  return { x: (world.x - doc.x) / sx, y: (world.y - doc.y) / sy };
}

export function worldFromParent(doc: DocItem | null, local: Vec): Vec {
  if (!doc) return { x: local.x, y: local.y };
  const { sx, sy } = docScale(doc);
  return { x: doc.x + local.x * sx, y: doc.y + local.y * sy };
}

export function dist(a: Vec, b: Vec) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function distToSegment(p: Vec, a: Vec, b: Vec) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

export function rotatePoint(p: Vec, center: Vec, angle: number): Vec {
  if (!angle) return { x: p.x, y: p.y };
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + dx * c - dy * s,
    y: center.y + dx * s + dy * c,
  };
}

export function simplify(points: Vec[], epsilon: number): Vec[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const pair = stack.pop();
    if (!pair) break;
    const [start, end] = pair;
    let maxD = 0;
    let idx = -1;
    for (let i = start + 1; i < end; i++) {
      const d = distToSegment(points[i]!, points[start]!, points[end]!);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx !== -1 && maxD > epsilon) {
      keep[idx] = true;
      stack.push([start, idx], [idx, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * Splits a polyline against a circular eraser at `center` with `radius`,
 * checking actual segment-circle intersections (not only vertices!).
 */
export function erasePolylineByCircle(points: Vec[], center: Vec, radius: number): Vec[][] | null {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return dist(points[0]!, center) <= radius ? [] : null;
  }
  let touched = false;
  const groups: Vec[][] = [];
  let cur: Vec[] = [];

  const pushUnique = (pt: Vec) => {
    const last = cur[cur.length - 1];
    if (!last || dist(last, pt) > 0.25) cur.push(pt);
  };
  const flush = () => {
    if (cur.length >= 2) groups.push(cur);
    cur = [];
  };

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;

    if (l2 < 1e-8) {
      if (dist(a, center) <= radius) {
        touched = true;
        flush();
      } else {
        pushUnique(a);
      }
      continue;
    }

    // Solve |a + t*(b-a) - center|^2 = radius^2
    const fx = a.x - center.x;
    const fy = a.y - center.y;
    const B = 2 * (fx * dx + fy * dy);
    const C = fx * fx + fy * fy - radius * radius;
    const disc = B * B - 4 * l2 * C;

    if (disc <= 0) {
      // No intersection with circle boundary; either wholly outside or (impossible since C>0 when disc<=0)
      pushUnique(a);
      pushUnique(b);
      continue;
    }

    const sqrtD = Math.sqrt(disc);
    const t1 = (-B - sqrtD) / (2 * l2);
    const t2 = (-B + sqrtD) / (2 * l2);

    // Intersection interval with [0, 1]
    const cutStart = Math.max(0, t1);
    const cutEnd = Math.min(1, t2);
    if (cutStart >= cutEnd) {
      pushUnique(a);
      pushUnique(b);
      continue;
    }

    touched = true;
    const at = (t: number): Vec => ({ x: a.x + t * dx, y: a.y + t * dy });

    if (cutStart > 0) {
      pushUnique(a);
      pushUnique(at(cutStart));
    }
    flush();
    if (cutEnd < 1) {
      pushUnique(at(cutEnd));
      pushUnique(b);
    }
  }
  flush();
  return touched ? groups : null;
}

export function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

export function snapAngle(from: Vec, to: Vec, step = Math.PI / 12): Vec {
  const ang = Math.atan2(to.y - from.y, to.x - from.x);
  const snapped = Math.round(ang / step) * step;
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: from.x + Math.cos(snapped) * len, y: from.y + Math.sin(snapped) * len };
}

export function barycentric(p: Vec, a: Vec, b: Vec, c: Vec) {
  const v0x = b.x - a.x;
  const v0y = b.y - a.y;
  const v1x = c.x - a.x;
  const v1y = c.y - a.y;
  const v2x = p.x - a.x;
  const v2y = p.y - a.y;
  const den = v0x * v1y - v1x * v0y;
  if (Math.abs(den) < 1e-8) return null;
  const v = (v2x * v1y - v1x * v2y) / den;
  const w = (v0x * v2y - v2x * v0y) / den;
  const u = 1 - v - w;
  return { u, v, w };
}

const CAL_TRIANGLES: [number, number, number][] = [
  [0, 1, 4],
  [0, 4, 3],
  [1, 2, 5],
  [1, 5, 4],
  [3, 4, 7],
  [3, 7, 6],
  [4, 5, 8],
  [4, 8, 7],
];

export function correctPoint(p: Vec, samples: CalSample[] | null): Vec {
  if (!samples || samples.length !== 9) return { x: p.x, y: p.y };
  const eps = -0.04;
  for (const [i, j, k] of CAL_TRIANGLES) {
    const a = samples[i]!.raw;
    const b = samples[j]!.raw;
    const c = samples[k]!.raw;
    const bc = barycentric(p, a, b, c);
    if (!bc) continue;
    if (bc.u >= eps && bc.v >= eps && bc.w >= eps) {
      const ea = samples[i]!.expected;
      const eb = samples[j]!.expected;
      const ec = samples[k]!.expected;
      return {
        x: bc.u * ea.x + bc.v * eb.x + bc.w * ec.x,
        y: bc.u * ea.y + bc.v * eb.y + bc.w * ec.y,
      };
    }
  }
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (const s of samples) {
    const d2 = (p.x - s.raw.x) ** 2 + (p.y - s.raw.y) ** 2;
    if (d2 < 0.25) return { x: s.expected.x, y: s.expected.y };
    const w = 1 / d2;
    sw += w;
    sx += w * (s.expected.x - s.raw.x);
    sy += w * (s.expected.y - s.raw.y);
  }
  if (sw === 0) return { x: p.x, y: p.y };
  return { x: p.x + sx / sw, y: p.y + sy / sw };
}

export function uid() {
  return crypto.randomUUID();
}

export function rectOf(a: Vec, b: Vec) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

export type Rect = { x: number; y: number; w: number; h: number };

export function unionRect(acc: Rect | null, r: Rect): Rect {
  if (!acc) return r;
  const x = Math.min(acc.x, r.x);
  const y = Math.min(acc.y, r.y);
  const right = Math.max(acc.x + acc.w, r.x + r.w);
  const bottom = Math.max(acc.y + acc.h, r.y + r.h);
  return { x, y, w: right - x, h: bottom - y };
}

export function fitCamera(bounds: Rect, cssW: number, cssH: number, pad = 12): Camera {
  const z = clamp(
    Math.min((cssW - pad * 2) / Math.max(bounds.w, 1), (cssH - pad * 2) / Math.max(bounds.h, 1)),
    0.2,
    2.2,
  );
  return {
    zoom: z,
    x: (cssW - bounds.w * z) / 2 - bounds.x * z,
    y: (cssH - bounds.h * z) / 2 - bounds.y * z,
  };
}

export function clampCamera(
  camera: Camera,
  viewW: number,
  viewH: number,
  orientation: Orientation = "16:9",
): Camera {
  if (viewW < 40 || viewH < 40) return camera;
  const sheet = sheetSize(orientation);
  const margin = 10;
  const fit = Math.min((viewW - margin * 2) / sheet.w, (viewH - margin * 2) / sheet.h);
  const zoom = clamp(camera.zoom, Math.max(0.15, fit * 0.94), 5);
  return {
    zoom,
    x: clampAxis(camera.x, sheet.w * zoom, viewW, margin),
    y: clampAxis(camera.y, sheet.h * zoom, viewH, margin),
  };
}

function clampAxis(pos: number, sheet: number, view: number, margin: number) {
  if (sheet + margin * 2 <= view) return (view - sheet) / 2;
  return clamp(pos, view - margin - sheet, margin);
}

/**
 * Generates canonical vertices for every geometric shape inside box (a, b),
 * optionally rotated around the box center.
 */
export function shapeVertices(kind: InkKind, a: Vec, b: Vec, rot = 0): Vec[] {
  const r = rectOf(a, b);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  let verts: Vec[] = [];

  if (kind === "rect" || kind === "square") {
    const w = kind === "square" ? Math.min(r.w, r.h) : r.w;
    const h = kind === "square" ? w : r.h;
    const x = cx - w / 2;
    const y = cy - h / 2;
    verts = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
  } else if (kind === "triangle") {
    verts = [
      { x: r.x + r.w * 0.32, y: r.y },
      { x: r.x, y: r.y + r.h },
      { x: r.x + r.w, y: r.y + r.h },
    ];
  } else if (kind === "tri-right") {
    verts = [
      { x: r.x, y: r.y },
      { x: r.x, y: r.y + r.h },
      { x: r.x + r.w, y: r.y + r.h },
    ];
  } else if (kind === "tri-iso") {
    verts = [
      { x: cx, y: r.y },
      { x: r.x, y: r.y + r.h },
      { x: r.x + r.w, y: r.y + r.h },
    ];
  } else if (kind === "tri-equi") {
    const side = Math.min(r.w, r.h / (Math.sqrt(3) / 2));
    const h = side * (Math.sqrt(3) / 2);
    const top = cy - h / 2;
    verts = [
      { x: cx, y: top },
      { x: cx - side / 2, y: top + h },
      { x: cx + side / 2, y: top + h },
    ];
  } else if (kind === "rhombus") {
    verts = [
      { x: cx, y: r.y },
      { x: r.x + r.w, y: cy },
      { x: cx, y: r.y + r.h },
      { x: r.x, y: cy },
    ];
  } else if (kind === "parallelogram") {
    const skew = r.w * 0.22;
    verts = [
      { x: r.x + skew, y: r.y },
      { x: r.x + r.w, y: r.y },
      { x: r.x + r.w - skew, y: r.y + r.h },
      { x: r.x, y: r.y + r.h },
    ];
  } else if (kind === "trapezoid") {
    const inset = r.w * 0.2;
    verts = [
      { x: r.x + inset, y: r.y },
      { x: r.x + r.w - inset, y: r.y },
      { x: r.x + r.w, y: r.y + r.h },
      { x: r.x, y: r.y + r.h },
    ];
  }

  return rot ? verts.map((v) => rotatePoint(v, { x: cx, y: cy }, rot)) : verts;
}

export function pointInPolygon(p: Vec, verts: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
    const xi = verts[i]!.x;
    const yi = verts[i]!.y;
    const xj = verts[j]!.x;
    const yj = verts[j]!.y;
    const intersect = yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Foot of perpendicular from P to line AB. */
export function footOnLine(p: Vec, a: Vec, b: Vec): Vec {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/** Intersection of infinite lines (p1, p2) and (p3, p4), or null if parallel. */
export function lineIntersection(p1: Vec, p2: Vec, p3: Vec, p4: Vec): Vec | null {
  const d1x = p2.x - p1.x;
  const d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x;
  const d2y = p4.y - p3.y;
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-8) return null;
  const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / den;
  return { x: p1.x + t * d1x, y: p1.y + t * d1y };
}

export function formatCm(px: number, pxPerCm: number): string {
  const cm = Math.round((px / pxPerCm) * 10) / 10;
  return `${String(cm).replace(".", ",")} cm`;
}

export function formatNumFr(n: number): string {
  if (!Number.isFinite(n)) return "";
  const rounded = Math.round(n * 1000) / 1000;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  return String(rounded).replace(".", ",");
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}
