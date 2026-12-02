import { compileExpr, type Compiled } from "./expr.ts";
import { clamp, formatNumFr, gcd, pointInPolygon, uid } from "./geometry.ts";
import {
  FRACTION_COLORS,
  type CurtainWidget,
  type FractionWidget,
  type MathWidget,
  type NumberLineWidget,
  type PaperKind,
  type PlotWidget,
  type TablePreset,
  type TableWidget,
  type Vec,
} from "./types.ts";

const CURVES = ["#c23b2e", "#1d4e89", "#1f7a4d"] as const;
const NAMES = ["f", "g", "h"] as const;

export function createNumberLineWidget(x = 64, y = 140): NumberLineWidget {
  return {
    id: uid(),
    kind: "numberline",
    x,
    y,
    w: 660,
    h: 136,
    ray: true,
    start: 0,
    end: 5,
    step: 1,
    subdiv: 2,
    valueMode: "integers",
    labelFormat: "mixed",
    diffTicks: true,
    transparent: false,
  };
}

export function createPlotWidget(x = 92, y = 130): PlotWidget {
  return {
    id: uid(),
    kind: "plot",
    x,
    y,
    w: 580,
    h: 460,
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    orthonormal: true,
    showGrid: true,
    showNumbers: true,
    showOrigin: true,
    showUnits: false,
    showIntegerPoints: false,
    xLabel: "x",
    yLabel: "y",
    transparent: false,
    exprs: ["", "", ""],
  };
}

export function createFractionWidget(x = 120, y = 180): FractionWidget {
  return {
    id: uid(),
    kind: "fraction",
    x,
    y,
    w: 440,
    h: 220,
    shape: "rect",
    rows: 1,
    cols: 4,
    parts: 6,
    count: 1,
    fills: { "0-0": FRACTION_COLORS[0]!, "0-1": FRACTION_COLORS[0]!, "0-2": FRACTION_COLORS[0]! },
    activeColor: FRACTION_COLORS[0]!,
    showFraction: true,
    transparent: false,
  };
}

export function createTableWidget(preset: TablePreset = "free", x = 72, y = 170): TableWidget {
  const sizes: Record<TablePreset, { w: number; h: number; rows: number; cols: number }> = {
    free: { w: 540, h: 150, rows: 2, cols: 5 },
    "conv-length": { w: 670, h: 215, rows: 3, cols: 7 },
    "conv-area": { w: 700, h: 225, rows: 3, cols: 14 },
    "conv-volume": { w: 700, h: 225, rows: 3, cols: 12 },
    "conv-capacity": { w: 670, h: 215, rows: 3, cols: 7 },
    "conv-mass": { w: 700, h: 215, rows: 3, cols: 10 },
    "num-int": { w: 720, h: 230, rows: 3, cols: 12 },
    "num-dec": { w: 720, h: 230, rows: 3, cols: 11 },
    pythagoras: { w: 520, h: 520, rows: 10, cols: 10 },
  };
  const cfg = sizes[preset];
  return {
    id: uid(),
    kind: "table",
    x,
    y,
    w: cfg.w,
    h: cfg.h,
    preset,
    rows: cfg.rows,
    cols: cfg.cols,
    pythMax: 10,
    showProducts: true,
    transparent: false,
  };
}

export function createCurtainWidget(x = 70, y = 420): CurtainWidget {
  return {
    id: uid(),
    kind: "curtain",
    x,
    y,
    w: 650,
    h: 320,
    label: "Cache — glisser pour dévoiler",
  };
}

export function drawWidget(
  ctx: CanvasRenderingContext2D,
  widget: MathWidget,
  paper: PaperKind,
  selected: boolean,
  zoom: number,
  forExport = false,
) {
  const dark = paper === "slate";
  ctx.save();
  if (widget.kind === "numberline") {
    drawNumberLine(ctx, widget, dark);
  } else if (widget.kind === "plot") {
    drawPlot(ctx, widget, dark);
  } else if (widget.kind === "fraction") {
    drawFraction(ctx, widget, dark);
  } else if (widget.kind === "table") {
    drawTable(ctx, widget, dark);
  } else if (widget.kind === "curtain") {
    drawCurtain(ctx, widget, forExport);
  }

  if (selected && !forExport) {
    ctx.strokeStyle = "#d4532b";
    ctx.lineWidth = 2 / zoom;
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.strokeRect(widget.x - 2 / zoom, widget.y - 2 / zoom, widget.w + 4 / zoom, widget.h + 4 / zoom);
  }
  ctx.restore();
}

function drawCardBg(
  ctx: CanvasRenderingContext2D,
  w: { x: number; y: number; w: number; h: number; transparent: boolean },
  dark: boolean,
) {
  if (w.transparent) return;
  ctx.fillStyle = dark ? "#2a3342" : "#fffdf8";
  ctx.strokeStyle = dark ? "#4c5b72" : "#ddd4c4";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(w.x, w.y, w.w, w.h, 8);
  ctx.fill();
  ctx.stroke();
}

function drawNumberLine(ctx: CanvasRenderingContext2D, w: NumberLineWidget, dark: boolean) {
  drawCardBg(ctx, w, dark);
  const ink = dark ? "#f6f1e7" : "#1a2332";
  const muted = dark ? "#a8b4c4" : "#6d6458";
  const padL = w.ray ? 40 : 46;
  const padR = 46;
  const y = w.y + w.h * 0.52;
  const x0 = w.x + padL;
  const x1 = w.x + w.w - padR;
  const span = Math.max(0.001, w.end - w.start);

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w.ray ? x0 : w.x + 18, y);
  ctx.lineTo(w.x + w.w - 18, y);
  ctx.stroke();

  drawArrowHead(ctx, w.x + w.w - 16, y, 1, 0);
  if (!w.ray) drawArrowHead(ctx, w.x + 16, y, -1, 0);

  if (w.ray) {
    ctx.beginPath();
    ctx.arc(x0, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  const subdiv = Math.max(1, Math.min(20, Math.round(w.subdiv)));
  const step = subdiv > 1 ? 1 : Math.max(0.01, Math.abs(w.step || 1));
  const majorCount = Math.min(40, Math.floor(span / step + 1e-6));
  const totalSubs = majorCount * subdiv;

  for (let s = 0; s <= totalSubs; s++) {
    const val = w.start + (s / subdiv) * step;
    if (val > w.end + 1e-6) break;
    const px = x0 + ((val - w.start) / span) * (x1 - x0);
    const isMajor = s % subdiv === 0;
    const half = w.diffTicks ? (isMajor ? 12 : 6) : 10;

    ctx.strokeStyle = isMajor ? ink : muted;
    ctx.lineWidth = isMajor ? 2 : 1.3;
    ctx.beginPath();
    ctx.moveTo(px, y - half);
    ctx.lineTo(px, y + half);
    ctx.stroke();

    if (w.valueMode === "none") continue;
    if (w.valueMode === "integers" && !isMajor) continue;

    ctx.fillStyle = isMajor ? ink : muted;
    if (subdiv > 1 && !isMajor && (w.labelFormat === "mixed" || w.labelFormat === "fraction")) {
      const rawNum = Math.round(val * subdiv);
      const g = gcd(rawNum, subdiv);
      const num = rawNum / g;
      const den = subdiv / g;
      drawStackedFraction(ctx, String(num), String(den), px, y + 18, 12, muted);
    } else if (subdiv > 1 && isMajor && w.labelFormat === "fraction" && val !== 0) {
      const rawNum = Math.round(val * subdiv);
      drawStackedFraction(ctx, String(rawNum), String(subdiv), px, y + 18, 13, ink);
    } else {
      ctx.font = `${isMajor ? 600 : 400} ${isMajor ? 15 : 12}px "Source Sans 3", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(formatNumFr(val), px, y + 16);
    }
  }
}

function drawStackedFraction(
  ctx: CanvasRenderingContext2D,
  num: string,
  den: string,
  cx: number,
  topY: number,
  fontSize: number,
  color: string,
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.font = `600 ${fontSize}px "Source Sans 3", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(num, cx, topY);
  const w = Math.max(ctx.measureText(num).width, ctx.measureText(den).width, 10) + 4;
  const barY = topY + fontSize + 2;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, barY);
  ctx.lineTo(cx + w / 2, barY);
  ctx.stroke();
  ctx.fillText(den, cx, barY + 2);
  ctx.restore();
}

function drawPlot(ctx: CanvasRenderingContext2D, w: PlotWidget, dark: boolean) {
  drawCardBg(ctx, w, dark);
  const ink = dark ? "#f6f1e7" : "#1a2332";
  const muted = dark ? "#9aa7b8" : "#6d6458";
  const gridCol = dark ? "#3b4659" : "#ebe2d2";
  const subGridCol = dark ? "#323c4d" : "#f4ede0";

  const compiled: (Compiled | null)[] = w.exprs.map((raw) => {
    const t = raw.trim();
    if (!t) return null;
    const fn = compileExpr(t);
    return typeof fn === "function" ? fn : null;
  });
  const hasLegend = compiled.some(Boolean);

  const padL = 44;
  const padR = 24;
  const padT = 22;
  const padB = hasLegend ? 54 : 28;

  const boxW = Math.max(40, w.w - padL - padR);
  const boxH = Math.max(40, w.h - padT - padB);
  const xSpan = Math.max(0.1, w.xMax - w.xMin);
  const ySpan = Math.max(0.1, w.yMax - w.yMin);

  let pw = boxW;
  let ph = boxH;
  let left = w.x + padL;
  let top = w.y + padT;

  if (w.orthonormal) {
    const unitPx = Math.min(boxW / xSpan, boxH / ySpan);
    pw = unitPx * xSpan;
    ph = unitPx * ySpan;
    left = w.x + padL + (boxW - pw) / 2;
    top = w.y + padT + (boxH - ph) / 2;
  }

  const sx = (x: number) => left + ((x - w.xMin) / xSpan) * pw;
  const sy = (y: number) => top + ((w.yMax - y) / ySpan) * ph;
  const xStep = niceStep(xSpan);
  const yStep = niceStep(ySpan);

  ctx.save();
  ctx.beginPath();
  ctx.rect(left - 2, top - 2, pw + 4, ph + 4);
  ctx.clip();

  if (w.showGrid) {
    // Minor grid (half step)
    ctx.strokeStyle = subGridCol;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let x = Math.ceil(w.xMin / (xStep / 2)) * (xStep / 2); x <= w.xMax + 1e-9; x += xStep / 2) {
      const px = sx(x);
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + ph);
    }
    for (let y = Math.ceil(w.yMin / (yStep / 2)) * (yStep / 2); y <= w.yMax + 1e-9; y += yStep / 2) {
      const py = sy(y);
      ctx.moveTo(left, py);
      ctx.lineTo(left + pw, py);
    }
    ctx.stroke();

    // Major grid
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let x = Math.ceil(w.xMin / xStep) * xStep; x <= w.xMax + 1e-9; x += xStep) {
      const px = sx(x);
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + ph);
    }
    for (let y = Math.ceil(w.yMin / yStep) * yStep; y <= w.yMax + 1e-9; y += yStep) {
      const py = sy(y);
      ctx.moveTo(left, py);
      ctx.lineTo(left + pw, py);
    }
    ctx.stroke();
  }

  const xAxisY = w.yMin <= 0 && w.yMax >= 0 ? 0 : w.yMin > 0 ? w.yMin : w.yMax;
  const yAxisX = w.xMin <= 0 && w.xMax >= 0 ? 0 : w.xMin > 0 ? w.xMin : w.xMax;
  const axY = sy(xAxisY);
  const axX = sx(yAxisX);

  // Axes
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.moveTo(left, axY);
  ctx.lineTo(left + pw, axY);
  ctx.moveTo(axX, top + ph);
  ctx.lineTo(axX, top);
  ctx.stroke();

  // Ticks
  ctx.lineWidth = 1.4;
  for (let x = Math.ceil(w.xMin / xStep) * xStep; x <= w.xMax + 1e-9; x += xStep) {
    if (Math.abs(x) < xStep / 8) continue;
    const px = sx(x);
    ctx.beginPath();
    ctx.moveTo(px, axY - 4);
    ctx.lineTo(px, axY + 4);
    ctx.stroke();
  }
  for (let y = Math.ceil(w.yMin / yStep) * yStep; y <= w.yMax + 1e-9; y += yStep) {
    if (Math.abs(y) < yStep / 8) continue;
    const py = sy(y);
    ctx.beginPath();
    ctx.moveTo(axX - 4, py);
    ctx.lineTo(axX + 4, py);
    ctx.stroke();
  }

  // Unit vectors [OI] and [OJ]
  if (w.showUnits && w.xMin <= 0 && w.xMax >= 1 && w.yMin <= 0 && w.yMax >= 1) {
    ctx.strokeStyle = "#d4532b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx(0), sy(0));
    ctx.lineTo(sx(1), sy(0));
    ctx.moveTo(sx(0), sy(0));
    ctx.lineTo(sx(0), sy(1));
    ctx.stroke();
  }

  // Functions
  const samples = Math.max(240, Math.round(pw * 1.4));
  compiled.forEach((fn, index) => {
    if (!fn) return;
    ctx.beginPath();
    ctx.strokeStyle = CURVES[index]!;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    let pen = false;
    let prevY = 0;
    for (let i = 0; i <= samples; i++) {
      const x = w.xMin + (xSpan * i) / samples;
      const y = fn(x);
      const jump = pen && Math.abs(y - prevY) > ySpan * 1.5;
      if (!Number.isFinite(y) || y < w.yMin - ySpan * 1.5 || y > w.yMax + ySpan * 1.5 || jump) {
        pen = false;
        continue;
      }
      const px = sx(x);
      const py = sy(y);
      if (!pen) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      pen = true;
      prevY = y;
    }
    ctx.stroke();

    if (w.showIntegerPoints) {
      ctx.fillStyle = CURVES[index]!;
      for (let ix = Math.ceil(w.xMin); ix <= Math.floor(w.xMax); ix++) {
        const y = fn(ix);
        if (!Number.isFinite(y) || y < w.yMin || y > w.yMax) continue;
        if (Math.abs(y - Math.round(y)) < 1e-4) {
          ctx.beginPath();
          ctx.arc(sx(ix), sy(y), 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });
  ctx.restore();

  // Arrows & axis labels outside clip
  ctx.fillStyle = ink;
  drawArrowHead(ctx, left + pw + 2, axY, 1, 0);
  drawArrowHead(ctx, axX, top - 2, 0, -1);

  ctx.font = 'italic 600 15px "Source Sans 3", sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(w.xLabel || "x", left + pw - 6, axY - 8);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(w.yLabel || "y", axX + 9, top + 2);

  if (w.showOrigin && w.xMin <= 0 && w.xMax >= 0 && w.yMin <= 0 && w.yMax >= 0) {
    ctx.font = '600 13px "Source Sans 3", sans-serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillStyle = ink;
    ctx.fillText("O", sx(0) - 6, sy(0) + 5);
  }
  if (w.showUnits && w.xMin <= 0 && w.xMax >= 1 && w.yMin <= 0 && w.yMax >= 1) {
    ctx.font = '600 13px "Source Sans 3", sans-serif';
    ctx.fillStyle = "#d4532b";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("I", sx(1), sy(0) - 6);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("J", sx(0) + 7, sy(1));
  }

  if (w.showNumbers) {
    ctx.font = '12px "Source Sans 3", sans-serif';
    ctx.fillStyle = muted;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let x = Math.ceil(w.xMin / xStep) * xStep; x <= w.xMax + 1e-9; x += xStep) {
      if (Math.abs(x) < xStep / 8) continue;
      ctx.fillText(formatNumFr(x), sx(x), axY + 6);
    }
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let y = Math.ceil(w.yMin / yStep) * yStep; y <= w.yMax + 1e-9; y += yStep) {
      if (Math.abs(y) < yStep / 8) continue;
      ctx.fillText(formatNumFr(y), axX - 7, sy(y));
    }
  }

  if (hasLegend) {
    let lx = w.x + 18;
    const ly = w.y + w.h - 22;
    ctx.font = '600 14px "Source Sans 3", sans-serif';
    ctx.textBaseline = "middle";
    compiled.forEach((fn, index) => {
      if (!fn) return;
      const label = `${NAMES[index]}(x) = ${w.exprs[index].trim()}`;
      ctx.fillStyle = CURVES[index]!;
      ctx.fillRect(lx, ly - 2.5, 16, 5);
      ctx.fillStyle = ink;
      ctx.textAlign = "left";
      ctx.fillText(label, lx + 22, ly);
      lx += ctx.measureText(label).width + 38;
    });
  }
}

export function fractionUnitParts(w: FractionWidget): number {
  return w.shape === "rect" ? Math.max(1, w.rows * w.cols) : Math.max(2, w.parts);
}

export function fractionFilledCount(w: FractionWidget): number {
  const per = fractionUnitParts(w);
  let total = 0;
  for (let f = 0; f < w.count; f++) {
    for (let p = 0; p < per; p++) {
      if (w.fills[`${f}-${p}`]) total++;
    }
  }
  return total;
}

function fractionLayout(w: FractionWidget) {
  const headerH = w.showFraction ? 48 : 16;
  const pad = 16;
  const gap = 14;
  const availW = Math.max(40, w.w - pad * 2 - gap * (w.count - 1));
  const availH = Math.max(40, w.h - headerH - pad);
  const figW = availW / w.count;
  const figH = availH;
  return { headerH, pad, gap, figW, figH };
}

function drawFraction(ctx: CanvasRenderingContext2D, w: FractionWidget, dark: boolean) {
  drawCardBg(ctx, w, dark);
  const ink = dark ? "#f6f1e7" : "#1a2332";
  const emptyFill = dark ? "#333d4f" : "#f3eee3";
  const { headerH, pad, gap, figW, figH } = fractionLayout(w);

  if (w.showFraction) {
    const den = fractionUnitParts(w);
    const num = fractionFilledCount(w);
    const colors = new Set<string>();
    for (let f = 0; f < w.count; f++) {
      for (let p = 0; p < den; p++) {
        const c = w.fills[`${f}-${p}`];
        if (c) colors.add(c);
      }
    }
    const numColor = colors.size === 1 ? [...colors][0]! : ink;
    drawStackedFraction(ctx, String(num), String(den), w.x + w.w / 2, w.y + 8, 16, numColor);
  }

  for (let f = 0; f < w.count; f++) {
    const fx = w.x + pad + f * (figW + gap);
    const fy = w.y + headerH;

    if (w.shape === "rect") {
      const cw = figW / w.cols;
      const ch = figH / w.rows;
      for (let r = 0; r < w.rows; r++) {
        for (let c = 0; c < w.cols; c++) {
          const idx = r * w.cols + c;
          const color = w.fills[`${f}-${idx}`];
          ctx.fillStyle = color ?? emptyFill;
          ctx.fillRect(fx + c * cw, fy + r * ch, cw, ch);
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(fx + c * cw, fy + r * ch, cw, ch);
        }
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(fx, fy, figW, figH);
    } else if (w.shape === "disk") {
      const r = Math.min(figW, figH) / 2 - 4;
      const cx = fx + figW / 2;
      const cy = fy + figH / 2;
      const step = (Math.PI * 2) / w.parts;
      for (let p = 0; p < w.parts; p++) {
        const a0 = -Math.PI / 2 + p * step;
        const a1 = a0 + step;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, a0, a1);
        ctx.closePath();
        ctx.fillStyle = w.fills[`${f}-${p}`] ?? emptyFill;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    } else {
      const r = Math.min(figW, figH) / 2 - 4;
      const cx = fx + figW / 2;
      const cy = fy + figH / 2;
      const step = (Math.PI * 2) / w.parts;
      for (let p = 0; p < w.parts; p++) {
        const a0 = -Math.PI / 2 + p * step;
        const a1 = a0 + step;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
        ctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
        ctx.closePath();
        ctx.fillStyle = w.fills[`${f}-${p}`] ?? emptyFill;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }
}

/**
 * Returns the `${figIdx}-${partIdx}` key of a FractionWidget clicked at `world`,
 * or null if outside any part.
 */
export function hitFractionPart(w: FractionWidget, world: Vec): string | null {
  const { headerH, pad, gap, figW, figH } = fractionLayout(w);
  for (let f = 0; f < w.count; f++) {
    const fx = w.x + pad + f * (figW + gap);
    const fy = w.y + headerH;
    if (world.x < fx || world.x > fx + figW || world.y < fy || world.y > fy + figH) continue;

    if (w.shape === "rect") {
      const c = clamp(Math.floor(((world.x - fx) / figW) * w.cols), 0, w.cols - 1);
      const r = clamp(Math.floor(((world.y - fy) / figH) * w.rows), 0, w.rows - 1);
      return `${f}-${r * w.cols + c}`;
    }
    const radius = Math.min(figW, figH) / 2 - 4;
    const cx = fx + figW / 2;
    const cy = fy + figH / 2;
    if (w.shape === "disk") {
      if (Math.hypot(world.x - cx, world.y - cy) > radius) continue;
      let ang = Math.atan2(world.y - cy, world.x - cx) + Math.PI / 2;
      if (ang < 0) ang += Math.PI * 2;
      const p = clamp(Math.floor((ang / (Math.PI * 2)) * w.parts), 0, w.parts - 1);
      return `${f}-${p}`;
    }
    // Polygon slices
    const step = (Math.PI * 2) / w.parts;
    for (let p = 0; p < w.parts; p++) {
      const a0 = -Math.PI / 2 + p * step;
      const a1 = a0 + step;
      const tri: Vec[] = [
        { x: cx, y: cy },
        { x: cx + Math.cos(a0) * radius, y: cy + Math.sin(a0) * radius },
        { x: cx + Math.cos(a1) * radius, y: cy + Math.sin(a1) * radius },
      ];
      if (pointInPolygon(world, tri)) return `${f}-${p}`;
    }
  }
  return null;
}

function drawTable(ctx: CanvasRenderingContext2D, w: TableWidget, dark: boolean) {
  if (w.preset === "free" || w.preset === "pythagoras") {
    drawCardBg(ctx, w, dark);
  }
  const ink = dark ? "#f6f1e7" : "#1a2332";
  const headerBg = dark ? "#334155" : "#efe8da";
  const line = dark ? "#54647a" : "#c8beac";
  const accent = "#d4532b";

  const pad = w.preset === "free" || w.preset === "pythagoras" ? 10 : 4;
  const x = w.x + pad;
  const y = w.y + pad;
  const tw = Math.max(40, w.w - pad * 2);
  const th = Math.max(40, w.h - pad * 2);

  if (w.preset === "free") {
    const cw = tw / w.cols;
    const ch = th / w.rows;
    ctx.fillStyle = headerBg;
    ctx.fillRect(x, y, cw, th);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    for (let r = 0; r <= w.rows; r++) {
      ctx.beginPath();
      ctx.moveTo(x, y + r * ch);
      ctx.lineTo(x + tw, y + r * ch);
      ctx.stroke();
    }
    for (let c = 0; c <= w.cols; c++) {
      ctx.beginPath();
      ctx.moveTo(x + c * cw, y);
      ctx.lineTo(x + c * cw, y + th);
      ctx.stroke();
    }
    return;
  }

  if (w.preset === "pythagoras") {
    const n = w.pythMax;
    const cells = n + 1;
    const cw = tw / cells;
    const ch = th / cells;
    ctx.fillStyle = headerBg;
    ctx.fillRect(x, y, tw, ch);
    ctx.fillRect(x, y, cw, th);

    const fontSize = clamp(Math.min(cw, ch) * 0.44, 10, 18);
    ctx.font = `600 ${fontSize}px "Source Sans 3", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let r = 0; r <= n; r++) {
      for (let c = 0; c <= n; c++) {
        const cx = x + c * cw + cw / 2;
        const cy = y + r * ch + ch / 2;
        if (r === 0 && c === 0) {
          ctx.fillStyle = accent;
          ctx.fillText("×", cx, cy);
        } else if (r === 0) {
          ctx.fillStyle = ink;
          ctx.fillText(String(c), cx, cy);
        } else if (c === 0) {
          ctx.fillStyle = ink;
          ctx.fillText(String(r), cx, cy);
        } else if (w.showProducts) {
          if (r === c) {
            ctx.fillStyle = dark ? "#3b475c" : "#f7ecde";
            ctx.fillRect(x + c * cw, y + r * ch, cw, ch);
          }
          ctx.fillStyle = r === c ? accent : ink;
          ctx.font = `${r === c ? 700 : 400} ${fontSize}px "Source Sans 3", sans-serif`;
          ctx.fillText(String(r * c), cx, cy);
        }
      }
    }

    for (let i = 0; i <= cells; i++) {
      const strong = i === 0 || i === 1 || i === cells || (i > 1 && (i - 1) % 5 === 0);
      ctx.strokeStyle = strong ? ink : line;
      ctx.lineWidth = strong ? 1.8 : 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y + i * ch);
      ctx.lineTo(x + tw, y + i * ch);
      ctx.moveTo(x + i * cw, y);
      ctx.lineTo(x + i * cw, y + th);
      ctx.stroke();
    }
    return;
  }

  // Structured conversion / numeration tables — classroom poster style!
  type SubCol = { main: string; sub?: string; tint?: boolean };
  type Group = { label?: string; cols: SubCol[]; commaAfter?: boolean };
  type PosterSpec = {
    title: string;
    banner: string;
    softBg: string;
    tintBg: string;
    border: string;
    groups: Group[];
  };

  let spec: PosterSpec | null = null;
  if (w.preset === "conv-length") {
    spec = {
      title: "LONGUEURS",
      banner: "#15803d",
      softBg: dark ? "#1f3329" : "#edf7f0",
      tintBg: dark ? "#244333" : "#d9f0e0",
      border: "#15803d",
      groups: [
        { cols: [{ main: "km", sub: "kilomètre" }] },
        { cols: [{ main: "hm", sub: "hectomètre" }] },
        { cols: [{ main: "dam", sub: "décamètre" }] },
        { cols: [{ main: "m", sub: "mètre", tint: true }] },
        { cols: [{ main: "dm", sub: "décimètre" }] },
        { cols: [{ main: "cm", sub: "centimètre" }] },
        { cols: [{ main: "mm", sub: "millimètre" }] },
      ],
    };
  } else if (w.preset === "conv-capacity") {
    spec = {
      title: "CAPACITÉS / CONTENANCES",
      banner: "#1d4e89",
      softBg: dark ? "#1f2e42" : "#edf4fb",
      tintBg: dark ? "#263d5a" : "#d6e7f7",
      border: "#1d4e89",
      groups: [
        { cols: [{ main: "kL", sub: "kilolitre" }] },
        { cols: [{ main: "hL", sub: "hectolitre" }] },
        { cols: [{ main: "daL", sub: "décalitre" }] },
        { cols: [{ main: "L", sub: "litre", tint: true }] },
        { cols: [{ main: "dL", sub: "décilitre" }] },
        { cols: [{ main: "cL", sub: "centilitre" }] },
        { cols: [{ main: "mL", sub: "millilitre" }] },
      ],
    };
  } else if (w.preset === "conv-mass") {
    spec = {
      title: "MASSES",
      banner: "#b45309",
      softBg: dark ? "#382a1c" : "#fdf5ea",
      tintBg: dark ? "#4a3620" : "#fae7cc",
      border: "#b45309",
      groups: [
        { cols: [{ main: "t", sub: "tonne" }] },
        { cols: [{ main: "q", sub: "quintal" }] },
        { cols: [{ main: "·", sub: "10 kg" }] },
        { cols: [{ main: "kg", sub: "kilog." }] },
        { cols: [{ main: "hg", sub: "hectog." }] },
        { cols: [{ main: "dag", sub: "décag." }] },
        { cols: [{ main: "g", sub: "gramme", tint: true }] },
        { cols: [{ main: "dg", sub: "décig." }] },
        { cols: [{ main: "cg", sub: "centig." }] },
        { cols: [{ main: "mg", sub: "millig." }] },
      ],
    };
  } else if (w.preset === "conv-area") {
    spec = {
      title: "AIRES",
      banner: "#047857",
      softBg: dark ? "#1c332d" : "#ecf8f4",
      tintBg: dark ? "#21453b" : "#d4f1e6",
      border: "#047857",
      groups: [
        { label: "km²", cols: [{ main: "" }, { main: "" }] },
        { label: "hm²", cols: [{ main: "" }, { main: "ha" }] },
        { label: "dam²", cols: [{ main: "" }, { main: "a" }] },
        { label: "m²", cols: [{ main: "", tint: true }, { main: "ca", tint: true }] },
        { label: "dm²", cols: [{ main: "" }, { main: "" }] },
        { label: "cm²", cols: [{ main: "" }, { main: "" }] },
        { label: "mm²", cols: [{ main: "" }, { main: "" }] },
      ],
    };
  } else if (w.preset === "conv-volume") {
    spec = {
      title: "VOLUMES & CAPACITÉS",
      banner: "#4338ca",
      softBg: dark ? "#242544" : "#eef0fc",
      tintBg: dark ? "#2e315c" : "#dce0fa",
      border: "#4338ca",
      groups: [
        { label: "m³", cols: [{ main: "" }, { main: "" }, { main: "" }] },
        { label: "dm³", cols: [{ main: "hL", tint: true }, { main: "daL", tint: true }, { main: "L", tint: true }] },
        { label: "cm³", cols: [{ main: "dL" }, { main: "cL" }, { main: "mL" }] },
        { label: "mm³", cols: [{ main: "" }, { main: "" }, { main: "" }] },
      ],
    };
  } else if (w.preset === "num-int") {
    const cdu = (): SubCol[] => [
      { main: "c", sub: "centaines" },
      { main: "d", sub: "dizaines" },
      { main: "u", sub: "unités" },
    ];
    spec = {
      title: "NUMÉRATION : NOMBRES ENTIERS",
      banner: "#7e22ce",
      softBg: dark ? "#312242" : "#f5effb",
      tintBg: dark ? "#3d2952" : "#ebdff8",
      border: "#7e22ce",
      groups: [
        { label: "Classe des milliards", cols: cdu() },
        { label: "Classe des millions", cols: cdu() },
        { label: "Classe des mille", cols: cdu() },
        { label: "Classe des unités", cols: cdu() },
      ],
    };
  } else if (w.preset === "num-dec") {
    const cdu = (): SubCol[] => [
      { main: "c", sub: "centaines" },
      { main: "d", sub: "dizaines" },
      { main: "u", sub: "unités" },
    ];
    spec = {
      title: "NUMÉRATION : NOMBRES DÉCIMAUX",
      banner: "#0f6b78",
      softBg: dark ? "#1c3338" : "#eaf6f7",
      tintBg: dark ? "#22424a" : "#d3ecef",
      border: "#0f6b78",
      groups: [
        { label: "Classe des mille", cols: cdu() },
        { label: "Classe des unités", cols: cdu(), commaAfter: true },
        {
          label: "Partie décimale",
          cols: [
            { main: "dixièmes", tint: true },
            { main: "centièmes", tint: true },
            { main: "millièmes", tint: true },
            { main: "dix-millièmes", tint: true },
            { main: "cent-millièmes", tint: true },
          ],
        },
      ],
    };
  }

  if (!spec) return;

  const hasGroupRow = spec.groups.some((g) => Boolean(g.label));
  const hasSubText = spec.groups.some((g) => g.cols.some((c) => Boolean(c.sub)));
  const totalCols = spec.groups.reduce((acc, g) => acc + g.cols.length, 0);
  const bodyRows = Math.max(1, w.rows);

  const titleH = 30;
  const groupH = hasGroupRow ? 22 : 0;
  const colH = hasSubText ? 36 : 26;
  const headH = titleH + groupH + colH;
  const bodyH = Math.max(36, th - headH);
  const rowH = bodyH / bodyRows;
  const cw = tw / totalCols;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, tw, th, 8);
  ctx.clip();

  // Fill soft header background + body background
  if (!w.transparent) {
    ctx.fillStyle = dark ? "#242c3a" : "#ffffff";
    ctx.fillRect(x, y + headH, tw, bodyH);
  }
  ctx.fillStyle = spec.softBg;
  ctx.fillRect(x, y + titleH, tw, groupH + colH);

  // Colored title banner
  ctx.fillStyle = spec.banner;
  ctx.fillRect(x, y, tw, titleH);
  ctx.fillStyle = "#ffffff";
  ctx.font = '700 13px "Source Sans 3", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(spec.title, x + tw / 2, y + titleH / 2 + 0.5);

  // Tinted columns (unit highlight or decimal part!)
  let colIdx = 0;
  for (const g of spec.groups) {
    for (const sub of g.cols) {
      if (sub.tint) {
        ctx.fillStyle = spec.tintBg;
        ctx.fillRect(x + colIdx * cw, y + titleH + groupH, cw, colH + bodyH);
      }
      colIdx++;
    }
  }

  // Group headers & sub-column headers
  colIdx = 0;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const g of spec.groups) {
    const gx = x + colIdx * cw;
    const gw = g.cols.length * cw;

    if (hasGroupRow && g.label) {
      ctx.fillStyle = dark ? "#e2e8f0" : spec.banner;
      ctx.font = '700 11.5px "Source Sans 3", sans-serif';
      ctx.fillText(g.label, gx + gw / 2, y + titleH + groupH / 2);
    }

    g.cols.forEach((col, j) => {
      const sx = x + (colIdx + j) * cw;
      const centerX = sx + cw / 2;
      const topY = y + titleH + groupH;

      if (col.main) {
        const longLabel = col.main.length > 5;
        ctx.fillStyle = dark ? "#f6f1e7" : "#1a2332";
        ctx.font = longLabel
          ? `700 ${clamp(cw * 0.16, 8.5, 11.5)}px "Source Sans 3", sans-serif`
          : `700 ${hasSubText ? 15 : 13}px "Source Sans 3", sans-serif`;
        ctx.fillText(col.main, centerX, col.sub ? topY + 13 : topY + colH / 2);
      }
      if (col.sub) {
        ctx.fillStyle = dark ? "#a8b4c4" : "#5c6470";
        ctx.font = `${clamp(cw * 0.17, 8, 10.5)}px "Source Sans 3", sans-serif`;
        ctx.fillText(col.sub, centerX, topY + 27);
      }

      if (j > 0) {
        ctx.strokeStyle = dark ? "#4a586d" : `${spec!.border}44`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(sx, topY);
        ctx.lineTo(sx, y + th);
        ctx.stroke();
      }
    });

    if (colIdx > 0) {
      ctx.strokeStyle = dark ? "#6c7f99" : `${spec.border}aa`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gx, y + titleH);
      ctx.lineTo(gx, y + th);
      ctx.stroke();
    }

    if (g.commaAfter) {
      const commaX = gx + gw;
      ctx.strokeStyle = spec.banner;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(commaX, y + titleH);
      ctx.lineTo(commaX, y + th);
      ctx.stroke();
      ctx.fillStyle = spec.banner;
      ctx.beginPath();
      ctx.arc(commaX, y + headH, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    colIdx += g.cols.length;
  }

  // Horizontal lines
  ctx.strokeStyle = dark ? "#6c7f99" : `${spec.border}aa`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (hasGroupRow) {
    ctx.moveTo(x, y + titleH + groupH);
    ctx.lineTo(x + tw, y + titleH + groupH);
  }
  ctx.moveTo(x, y + headH);
  ctx.lineTo(x + tw, y + headH);
  ctx.stroke();

  ctx.strokeStyle = dark ? "#435064" : `${spec.border}38`;
  ctx.lineWidth = 1;
  for (let r = 1; r < bodyRows; r++) {
    const ry = y + headH + r * rowH;
    ctx.beginPath();
    ctx.moveTo(x, ry);
    ctx.lineTo(x + tw, ry);
    ctx.stroke();
  }
  ctx.restore();

  // Outer rounded border
  ctx.strokeStyle = spec.border;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y, tw, th, 8);
  ctx.stroke();
}

function drawCurtain(ctx: CanvasRenderingContext2D, w: CurtainWidget, forExport: boolean) {
  if (forExport) return; // Never obscure Pronote PDF exports with the reveal curtain!
  ctx.save();
  ctx.shadowColor = "rgba(26, 35, 50, 0.22)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "#1e2836";
  ctx.beginPath();
  ctx.roundRect(w.x, w.y, w.w, w.h, 10);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = "#d4532b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(w.x, w.y, w.w, w.h, 10);
  ctx.stroke();

  // Grip pill at top edge
  const pillW = Math.min(84, w.w * 0.35);
  ctx.fillStyle = "#4c5b72";
  ctx.beginPath();
  ctx.roundRect(w.x + (w.w - pillW) / 2, w.y + 10, pillW, 5, 3);
  ctx.fill();

  ctx.fillStyle = "#d5cbbd";
  ctx.font = '500 14px "Source Sans 3", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(w.label || "Cache — glisser pour dévoiler", w.x + w.w / 2, w.y + w.h / 2);
}

function niceStep(span: number) {
  const rough = Math.abs(span) / 8 || 1;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const n = rough / pow;
  const m = n >= 5 ? 5 : n >= 2 ? 2 : 1;
  return m * pow;
}

function drawArrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number) {
  const len = 10;
  const wing = 4.8;
  ctx.beginPath();
  if (dx !== 0) {
    ctx.moveTo(x, y);
    ctx.lineTo(x - dx * len, y - wing);
    ctx.lineTo(x - dx * len, y + wing);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x - wing, y - dy * len);
    ctx.lineTo(x + wing, y - dy * len);
  }
  ctx.closePath();
  ctx.fill();
}
