import {
  dist,
  distToSegment,
  docScale,
  erasePolylineByCircle,
  parentFromWorld,
  pointInPolygon,
  rectOf,
  rotatePoint,
  shapeVertices,
  unionRect,
  worldFromParent,
  type Rect,
} from "./geometry.ts";
import {
  isPolygonShape,
  type DocItem,
  type Ink,
  type MathWidget,
  type Page,
  type Vec,
} from "./types.ts";

export function docAt(page: Page, world: Vec): DocItem | null {
  for (let i = page.docs.length - 1; i >= 0; i--) {
    const doc = page.docs[i]!;
    if (world.x >= doc.x && world.y >= doc.y && world.x <= doc.x + doc.w && world.y <= doc.y + doc.h) {
      return doc;
    }
  }
  return null;
}

export function findDoc(page: Page, id: string | null): DocItem | null {
  if (!id) return null;
  return page.docs.find((d) => d.id === id) ?? null;
}

export function widgetAt(page: Page, world: Vec): MathWidget | null {
  const list = page.widgets ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const w = list[i]!;
    if (world.x >= w.x && world.y >= w.y && world.x <= w.x + w.w && world.y <= w.y + w.h) {
      return w;
    }
  }
  return null;
}

function textBox(ink: Ink, scale: number): Rect {
  const font = Math.max(8, ink.width * scale);
  const lines = (ink.text ?? "").split("\n");
  const width = Math.max(24, ...lines.map((line) => line.length * font * 0.56));
  const origin = ink.points[0] ?? { x: 0, y: 0 };
  return { x: origin.x, y: origin.y, w: width, h: Math.max(font, lines.length * font * 1.35) };
}

export function inkLocalBounds(ink: Ink): Rect {
  if (ink.kind === "text") return textBox(ink, 1);
  if (ink.kind === "arc" && ink.arc) {
    const { cx, cy, r } = ink.arc;
    return { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
  }
  if (isPolygonShape(ink.kind)) {
    const a = ink.points[0] ?? { x: 0, y: 0 };
    const b = ink.points[1] ?? a;
    const verts = shapeVertices(ink.kind, a, b, ink.shape?.rot ?? 0);
    let acc: Rect | null = null;
    for (const v of verts) acc = unionRect(acc, { x: v.x, y: v.y, w: 0, h: 0 });
    return acc ? { ...acc, w: Math.max(acc.w, 1), h: Math.max(acc.h, 1) } : { x: a.x, y: a.y, w: 1, h: 1 };
  }
  if (ink.kind === "ellipse" || ink.kind === "line" || ink.kind === "arrow") {
    const a = ink.points[0] ?? { x: 0, y: 0 };
    const b = ink.points[1] ?? a;
    const r = rectOf(a, b);
    return { ...r, w: Math.max(r.w, 1), h: Math.max(r.h, 1) };
  }
  let acc: Rect | null = null;
  for (const p of ink.points) {
    acc = unionRect(acc, { x: p.x, y: p.y, w: 0, h: 0 });
  }
  return acc ?? { x: 0, y: 0, w: 0, h: 0 };
}

export function inkWorldPoints(ink: Ink, doc: DocItem | null): Vec[] {
  return ink.points.map((p) => worldFromParent(doc, p));
}

function nearPolyline(world: Vec, points: Vec[], radius: number) {
  if (points.length === 0) return false;
  if (points.length === 1) return dist(world, points[0]!) <= radius;
  for (let i = 1; i < points.length; i++) {
    if (distToSegment(world, points[i - 1]!, points[i]!) <= radius) return true;
  }
  return false;
}

function nearPolygonBorder(world: Vec, verts: Vec[], radius: number): boolean {
  if (verts.length < 2) return false;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i]!;
    const b = verts[(i + 1) % verts.length]!;
    if (distToSegment(world, a, b) <= radius) return true;
  }
  return false;
}

export function hitsInk(
  ink: Ink,
  doc: DocItem | null,
  world: Vec,
  pad: number,
  outlineOnly = false,
): boolean {
  const scale = doc ? docScale(doc).sx : 1;
  const pts = inkWorldPoints(ink, doc);

  if (ink.kind === "stroke" || ink.kind === "marker" || ink.kind === "line" || ink.kind === "arrow") {
    const radius = pad + (ink.width * scale) / 2;
    return nearPolyline(world, pts, radius);
  }

  if (ink.kind === "arc" && ink.arc) {
    const c = worldFromParent(doc, { x: ink.arc.cx, y: ink.arc.cy });
    const r = ink.arc.r * scale;
    const d = Math.abs(dist(world, c) - r);
    const tol = pad + (ink.width * scale) / 2;
    if (d > tol) return false;
    const full = Math.abs(ink.arc.endAngle - ink.arc.startAngle) >= Math.PI * 1.98;
    if (full) return true;
    const ang = Math.atan2(world.y - c.y, world.x - c.x);
    return angleInArc(ang, ink.arc.startAngle, ink.arc.endAngle, Boolean(ink.arc.ccw));
  }

  if (isPolygonShape(ink.kind)) {
    const a = pts[0] ?? world;
    const b = pts[1] ?? a;
    const verts = shapeVertices(ink.kind, a, b, ink.shape?.rot ?? 0);
    const borderHit = nearPolygonBorder(world, verts, pad + (ink.width * scale) / 2);
    if (borderHit) return true;
    if (outlineOnly && !ink.shape?.fillColor) return false;
    return pointInPolygon(world, verts);
  }

  if (ink.kind === "ellipse") {
    const r = rectOf(pts[0] ?? world, pts[1] ?? world);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const localP = rotatePoint(world, { x: cx, y: cy }, -(ink.shape?.rot ?? 0));
    const rx = Math.max(1, r.w / 2);
    const ry = Math.max(1, r.h / 2);
    const tol = pad + (ink.width * scale) / 2;
    const normOut = ((localP.x - cx) / (rx + tol)) ** 2 + ((localP.y - cy) / (ry + tol)) ** 2;
    if (normOut > 1) return false;
    if (outlineOnly && !ink.shape?.fillColor) {
      const innerRx = Math.max(0.5, rx - tol);
      const innerRy = Math.max(0.5, ry - tol);
      const normIn = ((localP.x - cx) / innerRx) ** 2 + ((localP.y - cy) / innerRy) ** 2;
      return normIn >= 1;
    }
    return true;
  }

  if (ink.kind === "text") {
    const local = textBox(ink, 1);
    const origin = worldFromParent(doc, { x: local.x, y: local.y });
    const w = local.w * scale;
    const h = local.h * scale;
    return (
      world.x >= origin.x - pad &&
      world.y >= origin.y - pad &&
      world.x <= origin.x + w + pad &&
      world.y <= origin.y + h + pad
    );
  }

  return false;
}

function normAngle(a: number) {
  const t = a % (Math.PI * 2);
  return t < 0 ? t + Math.PI * 2 : t;
}

function angleInArc(angle: number, start: number, end: number, ccw: boolean): boolean {
  const a = normAngle(angle);
  const s = normAngle(start);
  const e = normAngle(end);
  if (!ccw) {
    const span = normAngle(e - s);
    const rel = normAngle(a - s);
    return rel <= span + 0.14;
  }
  const span = normAngle(s - e);
  const rel = normAngle(s - a);
  return rel <= span + 0.14;
}

const FINE = new Set<Ink["kind"]>(["stroke", "line", "arrow", "arc", "text"]);

export function inkAt(page: Page, world: Vec, pad: number): Ink | null {
  const scan = (fine: boolean) => {
    for (let i = page.inks.length - 1; i >= 0; i--) {
      const ink = page.inks[i]!;
      if (FINE.has(ink.kind) !== fine) continue;
      const doc = findDoc(page, ink.parentId);
      if (hitsInk(ink, doc, world, pad, false)) return ink;
    }
    return null;
  };
  return scan(true) ?? scan(false);
}

/**
 * Segment-accurate eraser:
 * - Freehand strokes & markers are cleanly split where the circular eraser crosses segments.
 * - Unfilled geometric shapes only erase when touching their border (not their interior!).
 */
export function eraseAt(page: Page, world: Vec, radius: number): Ink[] {
  const next: Ink[] = [];
  for (const ink of page.inks) {
    const doc = findDoc(page, ink.parentId);
    if (ink.kind !== "stroke" && ink.kind !== "marker") {
      if (!hitsInk(ink, doc, world, radius, true)) next.push(ink);
      continue;
    }
    const scale = doc ? docScale(doc).sx : 1;
    const reach = radius + (ink.width * scale) / 2;
    const worldPts = inkWorldPoints(ink, doc);
    const groups = erasePolylineByCircle(worldPts, world, reach);
    if (groups === null) {
      next.push(ink);
      continue;
    }
    for (const g of groups) {
      if (g.length === 0) continue;
      next.push({
        ...ink,
        id: crypto.randomUUID(),
        points: g.map((pt) => parentFromWorld(doc, pt)),
      });
    }
  }
  return next;
}
