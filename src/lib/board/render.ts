import {
  clamp,
  dist,
  docScale,
  footOnLine,
  formatCm,
  lineIntersection,
  rectOf,
  rotatePoint,
  shapeVertices,
  worldFromParent,
} from "./geometry.ts";
import { findDoc, inkLocalBounds } from "./hit.ts";
import {
  closeHandle,
  compassHead,
  cursorHandle,
  protractorDirY,
  protractorPointAtDeg,
  rotHandle,
  rulerDir,
  sizeHandle,
  squareFlipX,
  squareLegY,
} from "./instruments.ts";
import {
  isPolygonShape,
  isQuadShape,
  isTriangleShape,
  PAPER_HEX,
  PX_PER_CM,
  sheetSize,
  type Camera,
  type DocItem,
  type GridKind,
  type Ink,
  type Instrument,
  type Page,
  type PaperKind,
  type Vec,
} from "./types.ts";
import { drawWidget } from "./widgets.ts";

export type ImageMap = Record<string, HTMLImageElement | undefined>;

const DESK = "#d8cfc0";
const MINOR = "#e0d6c6";
const MAJOR = "#c9bca6";
const SEYES = "#c9d6ea";
const SEYES_STRONG = "#a2b8d6";
const MARGIN = "#e4ada7";
const DARK_MINOR = "#333d4f";
const DARK_MAJOR = "#596982";
const DARK_SEYES = "#364a63";
const DARK_SEYES_STRONG = "#617ea1";
const DARK_MARGIN = "#a65f5d";

export function drawScene(
  ctx: CanvasRenderingContext2D,
  opts: {
    page: Page;
    images: ImageMap;
    camera: Camera;
    cssW: number;
    cssH: number;
    dpr: number;
    selectionId?: string | null;
    hiddenInkId?: string | null;
    sheetOnly?: boolean;
    activeAngleDeg?: number | null;
  },
) {
  const { page, images, camera, cssW, cssH, dpr, selectionId, hiddenInkId, sheetOnly, activeAngleDeg } = opts;
  const paper = page.paper ?? "white";
  const fill = PAPER_HEX[paper] ?? "#f4f0e6";
  const sheet = sheetSize(page.orientation);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = sheetOnly ? fill : DESK;
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.save();
  ctx.translate(camera.x, camera.y);
  ctx.scale(camera.zoom, camera.zoom);

  if (!sheetOnly) {
    ctx.save();
    ctx.shadowColor = "rgba(26, 35, 50, 0.26)";
    ctx.shadowBlur = 28 / camera.zoom;
    ctx.shadowOffsetY = 10 / camera.zoom;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, sheet.w, sheet.h);
    ctx.restore();
  } else {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, sheet.w, sheet.h);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, sheet.w, sheet.h);
  ctx.clip();

  drawGrid(ctx, page.grid, paper, camera, sheet.w, sheet.h);

  // 1. Imported docs + annotations anchored to each doc
  for (const doc of page.docs) {
    drawDoc(ctx, doc, images[doc.imageId], camera.zoom, !sheetOnly && selectionId === doc.id);
    for (const ink of page.inks) {
      if (ink.parentId !== doc.id || ink.id === hiddenInkId) continue;
      drawInk(ctx, ink, doc, paper);
      if (!sheetOnly && selectionId === ink.id) outlineInk(ctx, ink, doc, camera.zoom);
    }
  }

  // 2. Non-curtain math widgets (rendered UNDER freehand ink so teachers can write on tables/plots/lines!)
  for (const widget of page.widgets ?? []) {
    if (widget.kind === "curtain") continue;
    drawWidget(ctx, widget, paper, !sheetOnly && selectionId === widget.id, camera.zoom, Boolean(sheetOnly));
  }

  // 3. Freehand / page-level inks & shapes
  for (const ink of page.inks) {
    if (ink.parentId || ink.id === hiddenInkId) continue;
    drawInk(ctx, ink, null, paper);
    if (!sheetOnly && selectionId === ink.id) outlineInk(ctx, ink, null, camera.zoom);
  }

  // 4. Reveal curtains (on top of ink so they actually cover corrections!)
  for (const widget of page.widgets ?? []) {
    if (widget.kind !== "curtain") continue;
    drawWidget(ctx, widget, paper, !sheetOnly && selectionId === widget.id, camera.zoom, Boolean(sheetOnly));
  }

  ctx.restore();

  ctx.strokeStyle = paper === "slate" ? "#7e91ab" : "#b5a894";
  ctx.lineWidth = 1.5 / camera.zoom;
  ctx.strokeRect(0, 0, sheet.w, sheet.h);

  if (!sheetOnly) {
    for (const inst of page.instruments ?? []) {
      drawInstrument(ctx, inst, selectionId === inst.id, camera.zoom, selectionId === inst.id ? activeAngleDeg : null);
    }
  }

  ctx.restore();
}

function outlineInk(ctx: CanvasRenderingContext2D, ink: Ink, doc: DocItem | null, zoom: number) {
  const local = inkLocalBounds(ink);
  const origin = worldFromParent(doc, { x: local.x, y: local.y });
  const scale = doc ? docScale(doc).sx : 1;
  ctx.save();
  ctx.strokeStyle = "#d4532b";
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash([6 / zoom, 4 / zoom]);
  ctx.strokeRect(
    origin.x - 5 / zoom,
    origin.y - 5 / zoom,
    local.w * scale + 10 / zoom,
    local.h * scale + 10 / zoom,
  );
  // Show rotation handle above polygon/ellipse shapes
  if (isPolygonShape(ink.kind) || ink.kind === "ellipse") {
    const cx = origin.x + (local.w * scale) / 2;
    const topY = origin.y - 24 / zoom;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(cx, origin.y - 5 / zoom);
    ctx.lineTo(cx, topY);
    ctx.stroke();
    ctx.fillStyle = "#fffdf8";
    ctx.beginPath();
    ctx.arc(cx, topY, 6.5 / zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  grid: GridKind,
  paper: PaperKind,
  camera: Camera,
  sheetW: number,
  sheetH: number,
) {
  if (grid === "blank") return;
  const dark = paper === "slate";
  const minor = dark ? DARK_MINOR : MINOR;
  const major = dark ? DARK_MAJOR : MAJOR;
  const seyes = dark ? DARK_SEYES : SEYES;
  const seyesStrong = dark ? DARK_SEYES_STRONG : SEYES_STRONG;
  const step = grid === "gros" ? 38 : grid === "points" ? 28 : grid === "seyes" ? 30 : grid === "milli" ? 9.5 : 19;
  const majorEvery = grid === "petits" ? 5 : grid === "milli" ? 10 : 4;
  const midEvery = grid === "milli" ? 5 : 0;
  const drawFine = grid === "milli" ? camera.zoom >= 0.8 : true;

  if (grid === "points") {
    ctx.fillStyle = major;
    const r = 1.35 / Math.max(0.7, camera.zoom);
    for (let x = step; x < sheetW; x += step) {
      for (let y = step; y < sheetH; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  const drawAxis = (along: "x" | "y", max: number) => {
    const count = Math.floor(max / step);
    for (let idx = 1; idx <= count; idx++) {
      if (grid === "milli" && !drawFine && idx % midEvery !== 0) continue;
      const val = idx * step;
      const isMajor = idx % majorEvery === 0;
      const isMid = midEvery > 0 && idx % midEvery === 0;
      if (grid === "seyes") {
        if (along === "x") {
          ctx.strokeStyle = seyesStrong;
          ctx.lineWidth = 1 / camera.zoom;
        } else {
          ctx.strokeStyle = idx % 4 === 0 ? seyesStrong : seyes;
          ctx.lineWidth = (idx % 4 === 0 ? 1.4 : 0.9) / camera.zoom;
        }
      } else if (grid === "milli") {
        ctx.strokeStyle = isMajor ? major : isMid ? minor : dark ? "#2c3444" : "#efe6d8";
        ctx.lineWidth = (isMajor ? 1.3 : 0.85) / camera.zoom;
      } else {
        ctx.strokeStyle = isMajor ? major : minor;
        ctx.lineWidth = (isMajor ? 1.3 : 0.9) / camera.zoom;
      }
      ctx.beginPath();
      if (along === "x") {
        ctx.moveTo(val, 0);
        ctx.lineTo(val, sheetH);
      } else {
        ctx.moveTo(0, val);
        ctx.lineTo(sheetW, val);
      }
      ctx.stroke();
    }
  };

  if (grid === "seyes") {
    // Classic French Seyès: 30px squares vertically subdivided into 4 x 7.5px lines!
    const sub = 7.5;
    for (let idx = 1; idx * sub < sheetH; idx++) {
      const y = idx * sub;
      const strong = idx % 4 === 0;
      ctx.strokeStyle = strong ? seyesStrong : seyes;
      ctx.lineWidth = (strong ? 1.35 : 0.85) / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(sheetW, y);
      ctx.stroke();
    }
    for (let x = 30; x < sheetW; x += 30) {
      ctx.strokeStyle = seyesStrong;
      ctx.lineWidth = 0.9 / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, sheetH);
      ctx.stroke();
    }
    ctx.strokeStyle = dark ? DARK_MARGIN : MARGIN;
    ctx.lineWidth = 1.6 / camera.zoom;
    ctx.beginPath();
    ctx.moveTo(90, 0);
    ctx.lineTo(90, sheetH);
    ctx.stroke();
    return;
  }

  drawAxis("x", sheetW);
  drawAxis("y", sheetH);
}

function drawDoc(
  ctx: CanvasRenderingContext2D,
  doc: DocItem,
  image: HTMLImageElement | undefined,
  zoom: number,
  selected: boolean,
) {
  ctx.save();
  ctx.shadowColor = "rgba(30, 40, 54, 0.14)";
  ctx.shadowBlur = 18 / zoom;
  ctx.shadowOffsetY = 6 / zoom;
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(doc.x, doc.y, doc.w, doc.h);
  ctx.shadowColor = "transparent";
  if (image) ctx.drawImage(image, doc.x, doc.y, doc.w, doc.h);
  ctx.strokeStyle = selected ? "#d4532b" : "#e4d9c8";
  ctx.lineWidth = (selected ? 2.4 : 1) / zoom;
  ctx.strokeRect(doc.x, doc.y, doc.w, doc.h);
  ctx.restore();
}

export function drawInk(ctx: CanvasRenderingContext2D, ink: Ink, doc: DocItem | null, paper: PaperKind = "white") {
  const scale = doc ? docScale(doc).sx : 1;
  const pts = ink.points.map((p) => worldFromParent(doc, p));
  const dark = paper === "slate";

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ink.color;
  ctx.fillStyle = ink.color;
  const lw = Math.max(0.6, ink.width * scale);
  ctx.lineWidth = lw;

  if (ink.dashed && ink.kind !== "text") {
    ctx.setLineDash([Math.max(7, lw * 2.8), Math.max(6, lw * 2.2)]);
  }

  if (ink.kind === "marker") {
    ctx.globalAlpha = dark ? 0.34 : 0.42;
    ctx.globalCompositeOperation = dark ? "source-over" : "multiply";
  }

  if (ink.kind === "stroke" || ink.kind === "marker") {
    traceSmooth(ctx, pts);
    ctx.stroke();
  } else if (ink.kind === "line") {
    const a = pts[0];
    const b = pts[1];
    if (a && b) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  } else if (ink.kind === "arrow") {
    const a = pts[0];
    const b = pts[1];
    if (a && b) drawArrow(ctx, a, b, Math.max(10, ink.width * scale * 4));
  } else if (ink.kind === "arc" && ink.arc) {
    const c = worldFromParent(doc, { x: ink.arc.cx, y: ink.arc.cy });
    const r = ink.arc.r * scale;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, ink.arc.startAngle, ink.arc.endAngle, Boolean(ink.arc.ccw));
    ctx.stroke();
    if (ink.arc.label) {
      const mid = midpointAngle(ink.arc.startAngle, ink.arc.endAngle, Boolean(ink.arc.ccw));
      const lx = c.x + Math.cos(mid) * (r + 16 * scale);
      const ly = c.y + Math.sin(mid) * (r + 16 * scale);
      ctx.font = `600 ${Math.max(12, 14 * scale)}px "Source Sans 3", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ink.arc.label, lx, ly);
    }
  } else if (ink.kind === "ellipse") {
    const a = pts[0];
    const b = pts[1];
    if (a && b) drawCircleShape(ctx, ink, a, b, scale);
  } else if (isPolygonShape(ink.kind)) {
    const a = pts[0];
    const b = pts[1];
    if (a && b) drawPolygonShape(ctx, ink, a, b, scale);
  } else if (ink.kind === "text") {
    const origin = pts[0] ?? { x: 0, y: 0 };
    const font = Math.max(10, ink.width * scale);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    const lines = (ink.text ?? "").split("\n");
    if (ink.font === "latex") {
      const sz = font * 1.12;
      lines.forEach((line, i) => drawLatexLine(ctx, line, origin.x, origin.y + i * sz * 1.32, sz));
    } else {
      ctx.font = `600 ${font}px "Source Sans 3", sans-serif`;
      lines.forEach((line, i) => ctx.fillText(line, origin.x, origin.y + i * font * 1.35));
    }
  }
  ctx.restore();
}

function drawLatexLine(ctx: CanvasRenderingContext2D, line: string, x: number, y: number, size: number) {
  // Authentic LaTeX math typography: letters (x, y, f, a, b...) in curved STIX italic;
  // digits, operators, parentheses and spaces upright!
  const runs = line.match(/[A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+/g) ?? [];
  let cx = x;
  for (const run of runs) {
    const isLetters = /^[A-Za-zÀ-ÿ]+$/.test(run);
    ctx.font = `${isLetters ? "italic " : ""}500 ${size}px "STIX Two Text", "Cambria Math", Georgia, serif`;
    ctx.fillText(run, cx, y);
    cx += ctx.measureText(run).width;
  }
}

function drawCircleShape(ctx: CanvasRenderingContext2D, ink: Ink, a: Vec, b: Vec, scale: number) {
  const r = rectOf(a, b);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const rx = Math.max(0.5, r.w / 2);
  const ry = Math.max(0.5, r.h / 2);
  const rot = ink.shape?.rot ?? 0;

  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  if (ink.shape?.fillColor) {
    ctx.save();
    ctx.globalAlpha = ink.shape.fillOpacity ?? 0.16;
    ctx.fillStyle = ink.shape.fillColor;
    ctx.fill();
    ctx.restore();
  }
  ctx.stroke();

  if (ink.shape?.showRadius || ink.shape?.showLabels) {
    const end = rotatePoint({ x: cx + rx, y: cy }, { x: cx, y: cy }, rot - 0.45);
    if (ink.shape?.showRadius) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = Math.max(1.2, ink.width * scale * 0.7);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.restore();
    }
    // Center cross
    const cr = 4.5 * scale;
    ctx.beginPath();
    ctx.moveTo(cx - cr, cy - cr);
    ctx.lineTo(cx + cr, cy + cr);
    ctx.moveTo(cx + cr, cy - cr);
    ctx.lineTo(cx - cr, cy + cr);
    ctx.stroke();
    if (ink.shape?.showLabels) {
      const label = ink.shape.labels?.[0] || "O";
      ctx.font = `600 ${Math.max(13, 15 * scale)}px "Source Sans 3", sans-serif`;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText(label, cx - 6 * scale, cy + 4 * scale);
    }
  }
}

function drawPolygonShape(ctx: CanvasRenderingContext2D, ink: Ink, a: Vec, b: Vec, scale: number) {
  const verts = shapeVertices(ink.kind, a, b, ink.shape?.rot ?? 0);
  if (verts.length < 3) return;
  const meta = ink.shape ?? {};

  // Fill
  ctx.beginPath();
  ctx.moveTo(verts[0]!.x, verts[0]!.y);
  for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i]!.x, verts[i]!.y);
  ctx.closePath();

  if (meta.fillColor) {
    ctx.save();
    ctx.globalAlpha = meta.fillOpacity ?? 0.16;
    ctx.fillStyle = meta.fillColor;
    ctx.fill();
    ctx.restore();
  }

  // Diagonals (quadrilaterals)
  if (isQuadShape(ink.kind) && meta.showDiagonals && verts.length === 4) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = Math.max(1.2, ink.width * scale * 0.65);
    ctx.strokeStyle = "#5c6b7e";
    ctx.beginPath();
    ctx.moveTo(verts[0]!.x, verts[0]!.y);
    ctx.lineTo(verts[2]!.x, verts[2]!.y);
    ctx.moveTo(verts[1]!.x, verts[1]!.y);
    ctx.lineTo(verts[3]!.x, verts[3]!.y);
    ctx.stroke();
    if (ink.kind === "rhombus" || ink.kind === "square") {
      const inter = lineIntersection(verts[0]!, verts[2]!, verts[1]!, verts[3]!);
      if (inter) drawRightAngleMark(ctx, inter, verts[0]!, verts[1]!, 10 * scale, "#5c6b7e");
    }
    ctx.restore();
  }

  // Remarkable lines (triangles)
  if (isTriangleShape(ink.kind) && verts.length === 3) {
    drawTriangleRemarkableLines(ctx, verts as [Vec, Vec, Vec], meta, scale);
  }

  // Main polygon outline
  ctx.beginPath();
  ctx.moveTo(verts[0]!.x, verts[0]!.y);
  for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i]!.x, verts[i]!.y);
  ctx.closePath();
  ctx.stroke();

  // Automatic geometric coding
  if (meta.showCoding) {
    drawShapeCoding(ctx, ink.kind, verts, ink.color, scale);
  }

  // Upright vertex labels
  if (meta.showLabels) {
    const cx = verts.reduce((s, v) => s + v.x, 0) / verts.length;
    const cy = verts.reduce((s, v) => s + v.y, 0) / verts.length;
    const defaults = ["A", "B", "C", "D"];
    ctx.font = `600 ${Math.max(13, 16 * scale)}px "Source Sans 3", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = ink.color;
    verts.forEach((v, idx) => {
      const dx = v.x - cx;
      const dy = v.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      const lx = v.x + (dx / len) * 16 * scale;
      const ly = v.y + (dy / len) * 16 * scale;
      ctx.fillText(meta.labels?.[idx] || defaults[idx] || "", lx, ly);
    });
  }
}

function drawShapeCoding(ctx: CanvasRenderingContext2D, kind: Ink["kind"], v: Vec[], color: string, scale: number) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.3, 1.6 * scale);
  const sq = 11 * scale;

  if (kind === "tri-right" && v.length === 3) {
    drawRightAngleMark(ctx, v[1]!, v[0]!, v[2]!, sq, color);
  } else if (kind === "tri-iso" && v.length === 3) {
    drawSideTicks(ctx, v[0]!, v[1]!, 1, scale);
    drawSideTicks(ctx, v[0]!, v[2]!, 1, scale);
    drawAngleArc(ctx, v[1]!, v[0]!, v[2]!, 16 * scale);
    drawAngleArc(ctx, v[2]!, v[0]!, v[1]!, 16 * scale);
  } else if (kind === "tri-equi" && v.length === 3) {
    drawSideTicks(ctx, v[0]!, v[1]!, 1, scale);
    drawSideTicks(ctx, v[1]!, v[2]!, 1, scale);
    drawSideTicks(ctx, v[2]!, v[0]!, 1, scale);
    drawAngleArc(ctx, v[0]!, v[1]!, v[2]!, 15 * scale);
    drawAngleArc(ctx, v[1]!, v[2]!, v[0]!, 15 * scale);
    drawAngleArc(ctx, v[2]!, v[0]!, v[1]!, 15 * scale);
  } else if (kind === "square" && v.length === 4) {
    for (let i = 0; i < 4; i++) {
      drawRightAngleMark(ctx, v[i]!, v[(i + 3) % 4]!, v[(i + 1) % 4]!, sq, color);
      drawSideTicks(ctx, v[i]!, v[(i + 1) % 4]!, 1, scale);
    }
  } else if (kind === "rect" && v.length === 4) {
    for (let i = 0; i < 4; i++) {
      drawRightAngleMark(ctx, v[i]!, v[(i + 3) % 4]!, v[(i + 1) % 4]!, sq, color);
    }
    drawSideTicks(ctx, v[0]!, v[1]!, 1, scale);
    drawSideTicks(ctx, v[2]!, v[3]!, 1, scale);
    drawSideTicks(ctx, v[1]!, v[2]!, 2, scale);
    drawSideTicks(ctx, v[3]!, v[0]!, 2, scale);
  } else if (kind === "rhombus" && v.length === 4) {
    for (let i = 0; i < 4; i++) drawSideTicks(ctx, v[i]!, v[(i + 1) % 4]!, 1, scale);
  } else if (kind === "parallelogram" && v.length === 4) {
    drawSideTicks(ctx, v[0]!, v[1]!, 1, scale);
    drawSideTicks(ctx, v[2]!, v[3]!, 1, scale);
    drawSideTicks(ctx, v[1]!, v[2]!, 2, scale);
    drawSideTicks(ctx, v[3]!, v[0]!, 2, scale);
  }
  ctx.restore();
}

function drawRightAngleMark(ctx: CanvasRenderingContext2D, corner: Vec, p1: Vec, p2: Vec, size: number, color: string) {
  const u1 = unitVec(corner, p1);
  const u2 = unitVec(corner, p2);
  const a = { x: corner.x + u1.x * size, y: corner.y + u1.y * size };
  const c = { x: corner.x + u2.x * size, y: corner.y + u2.y * size };
  const b = { x: a.x + u2.x * size, y: a.y + u2.y * size };
  ctx.save();
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.stroke();
  ctx.restore();
}

function drawSideTicks(ctx: CanvasRenderingContext2D, a: Vec, b: Vec, count: number, scale: number) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const u = unitVec(a, b);
  const nx = -u.y;
  const ny = u.x;
  const half = 5.5 * scale;
  const gap = 4 * scale;
  const offsets = count === 1 ? [0] : [-gap / 2, gap / 2];
  for (const off of offsets) {
    const cx = mx + u.x * off;
    const cy = my + u.y * off;
    ctx.beginPath();
    ctx.moveTo(cx - nx * half - u.x * 1.5, cy - ny * half - u.y * 1.5);
    ctx.lineTo(cx + nx * half + u.x * 1.5, cy + ny * half + u.y * 1.5);
    ctx.stroke();
  }
}

function drawAngleArc(ctx: CanvasRenderingContext2D, corner: Vec, p1: Vec, p2: Vec, radius: number) {
  let a1 = Math.atan2(p1.y - corner.y, p1.x - corner.x);
  let a2 = Math.atan2(p2.y - corner.y, p2.x - corner.x);
  let diff = a2 - a1;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  ctx.beginPath();
  ctx.arc(corner.x, corner.y, radius, a1, a1 + diff, diff < 0);
  ctx.stroke();
}

function drawTriangleRemarkableLines(
  ctx: CanvasRenderingContext2D,
  verts: [Vec, Vec, Vec],
  meta: NonNullable<Ink["shape"]>,
  scale: number,
) {
  const [A, B, C] = verts;
  const pairs: [Vec, Vec, Vec][] = [
    [A, B, C],
    [B, C, A],
    [C, A, B],
  ];

  // Heights (blue)
  if (meta.showHeights) {
    ctx.save();
    ctx.strokeStyle = "#1d4e89";
    ctx.lineWidth = 1.4 * scale;
    const feet: Vec[] = [];
    for (const [P, Q, R] of pairs) {
      const H = footOnLine(P, Q, R);
      feet.push(H);
      // Extend opposite side in dashes if foot lies outside segment QR
      const dq = dist(H, Q);
      const dr = dist(H, R);
      const qr = dist(Q, R);
      if (dq + dr > qr + 1) {
        const nearest = dq < dr ? Q : R;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(nearest.x, nearest.y);
        ctx.lineTo(H.x, H.y);
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(P.x, P.y);
      ctx.lineTo(H.x, H.y);
      ctx.stroke();
      const ref = dist(H, Q) > 4 ? Q : R;
      drawRightAngleMark(ctx, H, P, ref, 8 * scale, "#1d4e89");
    }
    const ortho = lineIntersection(A, feet[0]!, B, feet[1]!);
    if (ortho) drawDot(ctx, ortho, 3.2 * scale, "#1d4e89");
    ctx.restore();
  }

  // Medians (green)
  if (meta.showMedians) {
    ctx.save();
    ctx.strokeStyle = "#1f7a4d";
    ctx.lineWidth = 1.4 * scale;
    for (const [P, Q, R] of pairs) {
      const M = { x: (Q.x + R.x) / 2, y: (Q.y + R.y) / 2 };
      ctx.beginPath();
      ctx.moveTo(P.x, P.y);
      ctx.lineTo(M.x, M.y);
      ctx.stroke();
    }
    const G = { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 };
    drawDot(ctx, G, 3.2 * scale, "#1f7a4d");
    ctx.restore();
  }

  // Perpendicular bisectors / Médiatrices (red)
  if (meta.showPerpBisectors) {
    ctx.save();
    ctx.strokeStyle = "#c23b2e";
    ctx.lineWidth = 1.4 * scale;
    const mids: Vec[] = [];
    const perps: Vec[] = [];
    const extent = Math.max(dist(A, B), dist(B, C), dist(C, A)) * 0.65;
    for (const [, Q, R] of pairs) {
      const M = { x: (Q.x + R.x) / 2, y: (Q.y + R.y) / 2 };
      const u = unitVec(Q, R);
      const n = { x: -u.y, y: u.x };
      const p1 = { x: M.x - n.x * extent, y: M.y - n.y * extent };
      const p2 = { x: M.x + n.x * extent, y: M.y + n.y * extent };
      mids.push(M);
      perps.push(p2);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      drawRightAngleMark(ctx, M, R, p2, 7.5 * scale, "#c23b2e");
    }
    const circum = lineIntersection(mids[0]!, perps[0]!, mids[1]!, perps[1]!);
    if (circum) drawDot(ctx, circum, 3.2 * scale, "#c23b2e");
    ctx.restore();
  }

  // Angle bisectors / Bissectrices (orange)
  if (meta.showBisectors) {
    ctx.save();
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 1.4 * scale;
    const aLen = dist(B, C);
    const bLen = dist(A, C);
    const cLen = dist(A, B);
    const perim = aLen + bLen + cLen || 1;
    const incenter = {
      x: (aLen * A.x + bLen * B.x + cLen * C.x) / perim,
      y: (aLen * A.y + bLen * B.y + cLen * C.y) / perim,
    };
    for (const [P, Q, R] of pairs) {
      const hit = lineIntersection(P, incenter, Q, R);
      if (hit) {
        ctx.beginPath();
        ctx.moveTo(P.x, P.y);
        ctx.lineTo(hit.x, hit.y);
        ctx.stroke();
      }
    }
    drawDot(ctx, incenter, 3.2 * scale, "#d97706");
    ctx.restore();
  }
}

function unitVec(a: Vec, b: Vec): Vec {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function drawDot(ctx: CanvasRenderingContext2D, p: Vec, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function traceSmooth(ctx: CanvasRenderingContext2D, pts: Vec[]) {
  if (pts.length === 0) return;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0]!.x, pts[0]!.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1]!.x, pts[1]!.y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i]!.x + pts[i + 1]!.x) / 2;
    const midY = (pts[i]!.y + pts[i + 1]!.y) / 2;
    ctx.quadraticCurveTo(pts[i]!.x, pts[i]!.y, midX, midY);
  }
  const last = pts[pts.length - 1]!;
  ctx.lineTo(last.x, last.y);
}

function drawArrow(ctx: CanvasRenderingContext2D, a: Vec, b: Vec, head: number) {
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const neck = { x: b.x - Math.cos(ang) * head * 0.55, y: b.y - Math.sin(ang) * head * 0.55 };
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(neck.x, neck.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x - head * Math.cos(ang - 0.38), b.y - head * Math.sin(ang - 0.38));
  ctx.lineTo(b.x - head * Math.cos(ang + 0.38), b.y - head * Math.sin(ang + 0.38));
  ctx.closePath();
  ctx.fill();
}

function midpointAngle(start: number, end: number, ccw: boolean): number {
  let diff = end - start;
  if (!ccw) {
    while (diff < 0) diff += Math.PI * 2;
    return start + diff / 2;
  }
  while (diff > 0) diff -= Math.PI * 2;
  return start + diff / 2;
}

export function resizeCanvas(canvas: HTMLCanvasElement, cssW: number, cssH: number, dpr: number) {
  const w = Math.max(1, Math.round(cssW * dpr));
  const h = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return canvas.getContext("2d");
}

export function drawLive(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  doc: DocItem | null,
  camera: Camera,
  cssW: number,
  cssH: number,
  dpr: number,
  paper: PaperKind = "white",
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.save();
  ctx.translate(camera.x, camera.y);
  ctx.scale(camera.zoom, camera.zoom);
  drawInk(ctx, ink, doc, paper);
  ctx.restore();
}

export function exportSheet(page: Page, images: ImageMap) {
  const scale = 2;
  const sheet = sheetSize(page.orientation);
  const canvas = document.createElement("canvas");
  canvas.width = sheet.w * scale;
  canvas.height = sheet.h * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  drawScene(ctx, {
    page,
    images,
    camera: { x: 0, y: 0, zoom: 1 },
    cssW: sheet.w,
    cssH: sheet.h,
    dpr: scale,
    sheetOnly: true,
  });
  return canvas;
}

/* ============================ INSTRUMENTS ============================ */

function drawInstrument(
  ctx: CanvasRenderingContext2D,
  inst: Instrument,
  selected: boolean,
  zoom: number,
  activeAngleDeg: number | null | undefined,
) {
  ctx.save();
  ctx.translate(inst.x, inst.y);
  ctx.rotate(inst.rot);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (inst.kind === "ruler") drawRuler(ctx, inst, zoom);
  else if (inst.kind === "square") drawSquare(ctx, inst, zoom);
  else if (inst.kind === "compass") drawCompass(ctx, inst, zoom);
  else drawProtractor(ctx, inst, zoom);

  // Distinct handles (always visible so instruments can be grabbed directly even in Pen mode!)
  drawHandlePill(ctx, sizeHandle(inst), zoom, "#f59e0b", "#1a2332", "⇔", selected);
  drawHandlePill(ctx, rotHandle(inst), zoom, "#1d4e89", "#ffffff", "↻", selected);
  drawHandlePill(ctx, closeHandle(inst), zoom, "#fee2e2", "#b91c1c", "×", selected, 9.5);

  if (activeAngleDeg !== null && activeAngleDeg !== undefined) {
    const rh = rotHandle(inst);
    drawBadge(ctx, rh.x, rh.y - 24 / zoom, `${Math.round(activeAngleDeg)}°`, "#1e2836", "#f6f1e7", zoom);
  }

  ctx.restore();
}

function drawHandlePill(
  ctx: CanvasRenderingContext2D,
  pos: Vec,
  zoom: number,
  bg: string,
  fg: string,
  glyph: string,
  selected: boolean,
  radius = 11,
) {
  const r = radius / Math.max(0.75, Math.min(1.5, zoom));
  ctx.save();
  ctx.fillStyle = bg;
  ctx.strokeStyle = selected ? "#d4532b" : "rgba(26, 35, 50, 0.35)";
  ctx.lineWidth = (selected ? 2 : 1.2) / Math.max(0.75, Math.min(1.5, zoom));
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = `700 ${r * 1.15}px "Source Sans 3", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, pos.x, pos.y + 0.5);
  ctx.restore();
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string,
  fg: string,
  zoom: number,
) {
  const s = 1 / Math.max(0.75, Math.min(1.4, zoom));
  ctx.save();
  ctx.font = `700 ${12 * s}px "Source Sans 3", sans-serif`;
  const w = ctx.measureText(text).width + 14 * s;
  const h = 22 * s;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 6 * s);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawRuler(ctx: CanvasRenderingContext2D, inst: Instrument, zoom: number) {
  const len = inst.size;
  const dir = rulerDir(inst); // -1 = body above edge, +1 = body below edge
  const bodyH = 52;
  const yTop = dir < 0 ? -bodyH : 0;

  ctx.fillStyle = "rgba(225, 240, 252, 0.78)";
  ctx.strokeStyle = "#1d4e89";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-8, yTop, len + 16, bodyH, 5);
  ctx.fill();
  ctx.stroke();

  // Sharp ruling edge
  ctx.strokeStyle = "#1a2332";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();

  // True cm and mm graduations!
  const totalMm = Math.round((len / PX_PER_CM) * 10);
  ctx.fillStyle = "#1a2332";
  ctx.font = '600 11px "Source Sans 3", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = dir < 0 ? "bottom" : "top";

  for (let mm = 0; mm <= totalMm; mm++) {
    const x = (mm / 10) * PX_PER_CM;
    const isCm = mm % 10 === 0;
    const isHalf = mm % 5 === 0 && !isCm;
    const tickH = isCm ? 15 : isHalf ? 10 : 6;
    ctx.strokeStyle = isCm ? "#1a2332" : "#4b6280";
    ctx.lineWidth = isCm ? 1.3 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, tickH * dir);
    ctx.stroke();
    if (isCm) {
      ctx.fillText(String(mm / 10), x, (tickH + 4) * dir);
    }
  }

  // Unit label
  ctx.fillStyle = "#5c6f88";
  ctx.font = '600 10px "Source Sans 3", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("cm", len * 0.5, 39 * dir);

  // Sliding red measurement cursor (cleanly outside the body opposite the ruling edge!)
  const curX = clamp(inst.cursor ?? 0, 0, len);
  const ch = cursorHandle(inst)!;
  ctx.strokeStyle = "#d4532b";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(curX, 0);
  ctx.lineTo(curX, ch.y);
  ctx.stroke();

  ctx.fillStyle = "#d4532b";
  ctx.strokeStyle = "#fffdf8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ch.x, ch.y, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (curX > 4) {
    drawBadge(ctx, curX, ch.y + 22 * dir, formatCm(curX, PX_PER_CM), "#d4532b", "#fff7f3", zoom);
  }
}

function drawSquare(ctx: CanvasRenderingContext2D, inst: Instrument, _zoom: number) {
  const fx = squareFlipX(inst);
  const lx = fx * inst.size;
  const ly = -squareLegY(inst);

  // Outer right triangle with authentic inner cutout using evenodd rule!
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(lx, 0);
  ctx.lineTo(0, ly);
  ctx.closePath();

  // Inner triangular cutout
  ctx.moveTo(lx * 0.22, ly * 0.22);
  ctx.lineTo(lx * 0.54, ly * 0.22);
  ctx.lineTo(lx * 0.22, ly * 0.54);
  ctx.closePath();

  ctx.fillStyle = "rgba(225, 240, 252, 0.72)";
  ctx.fill("evenodd");
  ctx.strokeStyle = "#1d4e89";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Right-angle corner coding
  ctx.strokeStyle = "#d4532b";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(fx * 16, 0);
  ctx.lineTo(fx * 16, -16);
  ctx.lineTo(0, -16);
  ctx.stroke();

  // cm ticks on horizontal leg
  const maxXCm = Math.floor(inst.size / PX_PER_CM);
  ctx.fillStyle = "#1a2332";
  ctx.font = '600 10px "Source Sans 3", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (let mm = 0; mm <= maxXCm * 10; mm++) {
    const x = fx * (mm / 10) * PX_PER_CM;
    const isCm = mm % 10 === 0;
    const h = isCm ? 11 : mm % 5 === 0 ? 7 : 4;
    ctx.strokeStyle = isCm ? "#1a2332" : "#5c7391";
    ctx.lineWidth = isCm ? 1.2 : 0.7;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, -h);
    ctx.stroke();
    if (isCm && mm > 0 && mm < maxXCm * 10) ctx.fillText(String(mm / 10), x, -13);
  }

  // cm ticks on vertical leg
  const maxYCm = Math.floor(squareLegY(inst) / PX_PER_CM);
  ctx.textAlign = fx > 0 ? "left" : "right";
  ctx.textBaseline = "middle";
  for (let mm = 0; mm <= maxYCm * 10; mm++) {
    const y = -(mm / 10) * PX_PER_CM;
    const isCm = mm % 10 === 0;
    const h = isCm ? 11 : mm % 5 === 0 ? 7 : 4;
    ctx.strokeStyle = isCm ? "#1a2332" : "#5c7391";
    ctx.lineWidth = isCm ? 1.2 : 0.7;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(fx * h, y);
    ctx.stroke();
    if (isCm && mm > 0 && mm < maxYCm * 10) ctx.fillText(String(mm / 10), fx * 14, y);
  }
}

function drawProtractor(ctx: CanvasRenderingContext2D, inst: Instrument, zoom: number) {
  const r = inst.size;
  const fy = protractorDirY(inst); // -1 = top semicircle, +1 = bottom semicircle
  const innerR = r * 0.56;
  const rightZero = inst.scaleDir !== "left";

  // FIXED semicircle arc orientation!
  ctx.beginPath();
  if (fy < 0) {
    ctx.arc(0, 0, r, Math.PI, 0, false);
    ctx.lineTo(r, 12);
    ctx.lineTo(-r, 12);
  } else {
    ctx.arc(0, 0, r, 0, Math.PI, false);
    ctx.lineTo(-r, -12);
    ctx.lineTo(r, -12);
  }
  ctx.closePath();

  // Inner transparent window cutout
  ctx.moveTo(innerR, 0);
  if (fy < 0) {
    ctx.arc(0, 0, innerR, 0, Math.PI, true);
  } else {
    ctx.arc(0, 0, innerR, 0, Math.PI, false);
  }
  ctx.closePath();

  ctx.fillStyle = "rgba(225, 240, 252, 0.80)";
  ctx.fill("evenodd");
  ctx.strokeStyle = "#1d4e89";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Baseline & center crosshair
  ctx.strokeStyle = "#1a2332";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.moveTo(0, -10);
  ctx.lineTo(0, 10);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = "#fffdf8";
  ctx.fill();
  ctx.stroke();

  // 1°, 5°, 10° graduations + DOUBLE SCALE (0→180 and 180→0)
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let deg = 0; deg <= 180; deg += 1) {
    const rad = (deg * Math.PI) / 180;
    const is10 = deg % 10 === 0;
    const is5 = deg % 5 === 0 && !is10;
    const len = is10 ? 14 : is5 ? 9 : 5;
    const xOut = Math.cos(rad) * r;
    const yOut = fy * Math.sin(rad) * r;
    const xIn = Math.cos(rad) * (r - len);
    const yIn = fy * Math.sin(rad) * (r - len);

    ctx.strokeStyle = is10 ? "#1a2332" : "#5e7594";
    ctx.lineWidth = is10 ? 1.2 : 0.7;
    ctx.beginPath();
    ctx.moveTo(xOut, yOut);
    ctx.lineTo(xIn, yIn);
    ctx.stroke();

    if (is10) {
      const lift = deg === 0 || deg === 180 ? fy * 7 : 0;
      // Outer scale: 0 at right (deg)
      const ox = Math.cos(rad) * (r - 24);
      const oy = fy * Math.sin(rad) * (r - 24) + lift;
      ctx.font = `${rightZero ? 700 : 500} 10px "Source Sans 3", sans-serif`;
      ctx.fillStyle = rightZero ? "#c23b2e" : "#52657d";
      ctx.fillText(String(deg), ox, oy);

      // Inner scale: 0 at left (180 - deg)
      const ix = Math.cos(rad) * (r - 40);
      const iy = fy * Math.sin(rad) * (r - 40) + lift;
      ctx.font = `${!rightZero ? 700 : 500} 9.5px "Source Sans 3", sans-serif`;
      ctx.fillStyle = !rightZero ? "#c23b2e" : "#52657d";
      ctx.fillText(String(180 - deg), ix, iy);
    }
  }

  // Red measuring arm + angle fill sector
  const armDeg = clamp(inst.armAngle ?? 50, 0, 180);
  const armTip = protractorPointAtDeg(inst, armDeg, r + 14);
  const baseTip = protractorPointAtDeg(inst, 0, r * 0.85);

  ctx.save();
  ctx.fillStyle = "rgba(212, 83, 43, 0.14)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  const startA = Math.atan2(baseTip.y, baseTip.x);
  const endA = Math.atan2(armTip.y, armTip.x);
  let sweep = endA - startA;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;
  ctx.arc(0, 0, r * 0.56, startA, startA + sweep, sweep < 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = "#d4532b";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(armTip.x, armTip.y);
  ctx.stroke();

  // Red dot handle on arm tip
  ctx.fillStyle = "#d4532b";
  ctx.strokeStyle = "#fffdf8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(armTip.x, armTip.y, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Floating degree badge
  const badgePos = protractorPointAtDeg(inst, armDeg, r + 36);
  drawBadge(ctx, badgePos.x, badgePos.y, `${Math.round(armDeg)}°`, "#d4532b", "#fff7f3", zoom);
}

function drawCompass(ctx: CanvasRenderingContext2D, inst: Instrument, zoom: number) {
  const r = inst.size;
  const head = compassHead(inst);

  // Dashed preview circle
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = "rgba(107, 70, 163, 0.55)";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Compass handle above head
  ctx.strokeStyle = "#1e2836";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(head.x, head.y - 16);
  ctx.lineTo(head.x, head.y);
  ctx.stroke();

  // Left leg (dry needle)
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(head.x, head.y);
  ctx.lineTo(4, -14);
  ctx.stroke();
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(4, -14);
  ctx.lineTo(0, 0);
  ctx.stroke();

  // Right leg (pencil)
  ctx.strokeStyle = "#1e2836";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(head.x, head.y);
  ctx.lineTo(r - 4, -14);
  ctx.stroke();
  ctx.strokeStyle = "#d4532b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(r - 4, -14);
  ctx.lineTo(r, 0);
  ctx.stroke();

  // Hinge circle
  ctx.fillStyle = "#475569";
  ctx.strokeStyle = "#fffdf8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(head.x, head.y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dry needle dot
  ctx.fillStyle = "#1e2836";
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill();

  // Red arc-drawing pencil handle at (r, 0)
  ctx.fillStyle = "#d4532b";
  ctx.strokeStyle = "#fffdf8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(r, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Radius badge
  drawBadge(ctx, r * 0.5, 18, `R = ${formatCm(r, PX_PER_CM)}`, "#1e2836", "#f6f1e7", zoom);
}

export function docById(page: Page, id: string | null) {
  return findDoc(page, id);
}
