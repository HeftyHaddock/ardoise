import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  BringToFront,
  Check,
  Circle,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Lock,
  LockOpen,
  Maximize2,
  Minus,
  MoreHorizontal,
  PenLine,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { WidgetInspector } from "@/components/board/WidgetInspector";
import {
  clamp,
  clampCamera,
  correctPoint,
  dist,
  docScale,
  parentFromWorld,
  screenToWorld,
  simplify,
  snapAngle,
  uid,
  worldFromParent,
  worldToScreen,
} from "@/lib/board/geometry";
import { docAt, eraseAt, findDoc, inkAt, inkLocalBounds, widgetAt } from "@/lib/board/hit";
import {
  hitInstrument,
  protractorDirY,
  snapToInstruments,
  squareFlipX,
  squareLegY,
  toLocal,
} from "@/lib/board/instruments";
import { downloadSheetsPdf } from "@/lib/board/pdf-export";
import { drawLive, drawScene, exportSheet, resizeCanvas, type ImageMap } from "@/lib/board/render";
import { activeStyle, currentPage, useBoard } from "@/lib/board/store";
import {
  FRACTION_COLORS,
  isPolygonShape,
  PEN_COLORS,
  PEN_WIDTHS,
  PX_PER_CM,
  sheetSize,
  type Camera,
  type DocItem,
  type FractionWidget,
  type Ink,
  type Instrument,
  type MathWidget,
  type Page,
  type TextFont,
  type Tool,
  type Vec,
} from "@/lib/board/types";
import { hitFractionPart } from "@/lib/board/widgets";

type Corner = "nw" | "ne" | "sw" | "se";

type Draft = {
  id: string;
  parentId: string | null;
  x: number;
  y: number;
  font: number;
  fontStyle: TextFont;
  text: string;
  existing: boolean;
  openedAt: number;
};

type Drag =
  | { kind: "pan"; pointerId: number; last: Vec }
  | { kind: "move-doc"; pointerId: number; id: string; origin: Vec; start: DocItem }
  | { kind: "resize-doc"; pointerId: number; id: string; corner: Corner; start: DocItem }
  | { kind: "move-widget"; pointerId: number; id: string; origin: Vec; start: MathWidget; moved: boolean }
  | { kind: "resize-widget"; pointerId: number; id: string; corner: Corner; start: MathWidget }
  | { kind: "move-ink"; pointerId: number; id: string; origin: Vec; start: Ink }
  | { kind: "rotate-ink"; pointerId: number; id: string; center: Vec; startAngle: number; startRot: number }
  | { kind: "draw"; pointerId: number; ink: Ink; doc: DocItem | null }
  | { kind: "erase"; pointerId: number }
  | { kind: "laser"; pointerId: number }
  | { kind: "move-inst"; pointerId: number; id: string; origin: Vec; start: Instrument }
  | { kind: "rotate-inst"; pointerId: number; id: string; origin: Vec; start: Instrument }
  | { kind: "resize-inst"; pointerId: number; id: string; start: Instrument }
  | { kind: "cursor-inst"; pointerId: number; id: string; start: Instrument }
  | {
      kind: "compass-arc";
      pointerId: number;
      id: string;
      start: Instrument;
      startAngle: number;
      lastAngle: number;
      sweep: number;
      doc: DocItem | null;
      ink: Ink;
    };

const SYMBOLS = ["−", "×", "÷", "π", "√", "²", "³", "≤", "≥", "≠", "≈", "°", "∠", "⊥", "//"];

export function Stage() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const cameraRef = useRef<Camera>({ x: 32, y: 20, zoom: 0.72 });
  const imagesRef = useRef<ImageMap>({});
  const dragRef = useRef<Drag | null>(null);
  const livePageRef = useRef<Page | null>(null);
  const pointersRef = useRef<Map<number, Vec>>(new Map());
  const pinchRef = useRef<{ world: Vec; dist: number; zoom: number } | null>(null);
  const spaceRef = useRef(false);
  const penAtRef = useRef(0);
  const gesturingRef = useRef(false);
  const dirtyRef = useRef(false);
  const activeAngleRef = useRef<number | null>(null);
  const saveCamRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const laserTrailRef = useRef<{ x: number; y: number; t: number; pressed: boolean }[]>([]);
  const laserRafRef = useRef<number | null>(null);

  const page = useBoard((s) => currentPage(s));
  const images = useBoard((s) => s.images);
  const selection = useBoard((s) => s.selection);
  const tool = useBoard((s) => s.tool);
  const dashed = useBoard((s) => s.dashed);
  const stick = useBoard((s) => s.stick);
  const hover = useBoard((s) => s.hover);
  const exportTick = useBoard((s) => s.exportTick);
  const pdfTick = useBoard((s) => s.pdfTick);
  const inspectorOpen = useBoard((s) => s.inspectorOpen);

  const [laser, setLaser] = useState<Vec | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [tick, setTick] = useState(0);
  const [gesturing, setGesturing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  draftRef.current = draft;
  const [eraserAt, setEraserAt] = useState<Vec | null>(null);
  const [cursorHidden, setCursorHidden] = useState(false);
  const cursorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (tool === "select" || tool === "pan" || tool === "text") {
      if (cursorTimerRef.current) clearTimeout(cursorTimerRef.current);
      setCursorHidden(false);
    }
  }, [tool]);

  function keepCursorHidden(ms?: number) {
    if (cursorTimerRef.current) {
      clearTimeout(cursorTimerRef.current);
      cursorTimerRef.current = null;
    }
    setCursorHidden(true);
    if (ms !== undefined) {
      cursorTimerRef.current = setTimeout(() => {
        cursorTimerRef.current = null;
        if (!gesturingRef.current) setCursorHidden(false);
      }, ms);
    }
  }

  useEffect(() => {
    let alive = true;
    for (const asset of Object.values(images)) {
      const prev = imagesRef.current[asset.id];
      if (prev && prev.dataset.src === asset.src) continue;
      const img = new Image();
      img.dataset.src = asset.src;
      img.onload = () => {
        if (!alive) return;
        imagesRef.current[asset.id] = img;
        setImageVersion((n) => n + 1);
      };
      img.src = asset.src;
    }
    return () => {
      alive = false;
    };
  }, [images]);

  useEffect(() => {
    if (!page || gesturingRef.current) return;
    cameraRef.current = page.camera;
    drawAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, imageVersion, selection, draft?.id]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect();
      useBoard.getState().setViewport({ w: rect.width, h: rect.height });
      if (useBoard.getState().fresh && rect.width > 40) {
        useBoard.getState().fit();
        useBoard.setState({ fresh: false });
      }
      drawAll();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!exportTick) return;
    const source = currentPage(useBoard.getState());
    if (!source) return;
    const canvas = exportSheet(source, imagesRef.current);
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `${source.name || "ardoise"}.png`;
    link.click();
  }, [exportTick]);

  useEffect(() => {
    if (!pdfTick) return;
    const state = useBoard.getState();
    void downloadSheetsPdf(state.pages, imagesRef.current).catch(() => {
      useBoard.getState().showNotice("Le PDF n’a pas pu être préparé.");
    });
  }, [pdfTick]);

  useEffect(() => {
    if (!draft?.id) return;
    const id = requestAnimationFrame(() => {
      editorRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [draft?.id]);

  // Clipboard Ctrl+V image paste!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
      const items = [...(e.clipboardData?.items ?? [])];
      const files: File[] = [];
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) {
        e.preventDefault();
        void useBoard.getState().importFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  useEffect(() => {
    const canvas = liveRef.current;
    if (!canvas) return;

    const onDown = (e: PointerEvent) => {
      if (useBoard.getState().calibrateOpen) return;
      if (e.pointerType === "pen") penAtRef.current = performance.now();
      if (e.pointerType === "touch" && performance.now() - penAtRef.current < 800) return;
      if (e.pointerType === "touch" && e.width > 42) return;
      const screen = screenOf(e);
      if (!screen) return;

      const state = useBoard.getState();
      const current = currentPage(state);
      if (!current) return;

      const eraseTail = e.button === 5;
      const panMode = e.button === 1 || spaceRef.current || state.tool === "pan";
      const activeTool: Tool = eraseTail ? "eraser" : state.tool;

      // Text tool: prevent default focus stealing on <canvas> and do NOT capture pointer!
      if (activeTool === "text" && !panMode) {
        e.preventDefault();
        const world = screenToWorld(screen, cameraRef.current);
        if (!insideSheet(world, current)) {
          if (draftRef.current) commitDraftFromRef();
          return;
        }
        if (draftRef.current) commitDraftFromRef();
        beginText(world, current);
        return;
      }

      canvas.setPointerCapture(e.pointerId);
      pointersRef.current.set(e.pointerId, screen);
      if (pointersRef.current.size >= 2) {
        startPinch();
        return;
      }

      if (panMode && !eraseTail) {
        dragRef.current = { kind: "pan", pointerId: e.pointerId, last: screen };
        gesturingRef.current = true;
        setGesturing(true);
        return;
      }

      const world = screenToWorld(screen, cameraRef.current);

      if (activeTool === "laser") {
        dragRef.current = { kind: "laser", pointerId: e.pointerId };
        setLaser(screen);
        pushLaserPoint(screen, true);
        return;
      }

      // Direct instrument manipulation EVEN in Pen / Shape / Marker mode!
      if (activeTool !== "eraser" && tryBeginInstrument(e.pointerId, world, current, activeTool)) {
        return;
      }

      if (activeTool === "select") {
        beginSelect(e.pointerId, screen, world, current);
        return;
      }

      if (activeTool === "eraser") {
        keepCursorHidden();
        const copy = structuredClone(current);
        copy.inks = eraseAt(copy, world, 16 / cameraRef.current.zoom);
        livePageRef.current = copy;
        dragRef.current = { kind: "erase", pointerId: e.pointerId };
        gesturingRef.current = true;
        dirtyRef.current = true;
        setGesturing(true);
        drawAll();
        return;
      }

      keepCursorHidden();
      beginDraw(e.pointerId, world, current, activeTool);
    };

    const onDoubleClick = (e: MouseEvent) => {
      const screen = screenOf(e);
      const current = currentPage(useBoard.getState());
      if (!screen || !current) return;
      const world = screenToWorld(screen, cameraRef.current);

      // Double-click an instrument -> flip it!
      for (const inst of [...(current.instruments ?? [])].reverse()) {
        if (hitInstrument(inst, world, cameraRef.current.zoom)) {
          useBoard.getState().flipInstrument(inst.id);
          return;
        }
      }

      // Double-click a widget -> open its live settings inspector!
      const w = widgetAt(current, world);
      if (w) {
        useBoard.getState().select({ kind: "widget", id: w.id });
        useBoard.getState().setInspectorOpen(true);
        return;
      }

      // Double-click a text or geometric shape -> edit it!
      const ink = inkAt(current, world, 10 / cameraRef.current.zoom);
      if (ink?.kind === "text") {
        beginText(world, current);
        return;
      }
      if (ink && (isPolygonShape(ink.kind) || ink.kind === "ellipse")) {
        useBoard.getState().select({ kind: "ink", id: ink.id });
        useBoard.getState().setInspectorOpen(true);
      }
    };

    const onMove = (e: PointerEvent) => {
      const screen = screenOf(e);
      if (!screen) return;
      if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, screen);
      if (pinchRef.current && pointersRef.current.size >= 2) {
        applyPinch();
        return;
      }

      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) {
        const curTool = useBoard.getState().tool;
        if (curTool === "laser") {
          setLaser(screen);
          pushLaserPoint(screen, false);
          setEraserAt(null);
          return;
        }
        if (e.pointerType === "pen" && (curTool === "pen" || curTool === "marker" || curTool === "eraser" || curTool === "shape")) {
          keepCursorHidden(2500);
        }
        const world = screenToWorld(screen, cameraRef.current);
        updateHover(world);
        if (curTool === "eraser") setEraserAt(screen);
        else setEraserAt(null);
        return;
      }

      if (drag.kind === "laser") {
        setLaser(screen);
        pushLaserPoint(screen, true);
        return;
      }

      if (drag.kind === "pan") {
        setCam({
          ...cameraRef.current,
          x: cameraRef.current.x + (screen.x - drag.last.x),
          y: cameraRef.current.y + (screen.y - drag.last.y),
        });
        drag.last = screen;
        drawAll();
        bump();
        return;
      }

      const world = screenToWorld(screen, cameraRef.current);
      const live = livePageRef.current;

      if (drag.kind === "move-doc" && live) {
        const dx = world.x - drag.origin.x;
        const dy = world.y - drag.origin.y;
        live.docs = live.docs.map((doc) =>
          doc.id === drag.id ? { ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy } : doc,
        );
        dirtyRef.current = true;
        drawAll();
        return;
      }

      if (drag.kind === "resize-doc" && live) {
        live.docs = live.docs.map((doc) => (doc.id === drag.id ? resizeDoc(drag.start, drag.corner, world) : doc));
        dirtyRef.current = true;
        drawAll();
        return;
      }

      if (drag.kind === "move-widget" && live) {
        const dx = world.x - drag.origin.x;
        const dy = world.y - drag.origin.y;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (!drag.moved) return;
        live.widgets = live.widgets.map((w) =>
          w.id === drag.id ? ({ ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy } as MathWidget) : w,
        );
        dirtyRef.current = true;
        drawAll();
        return;
      }

      if (drag.kind === "resize-widget" && live) {
        live.widgets = live.widgets.map((w) =>
          w.id === drag.id ? resizeWidget(drag.start, drag.corner, world) : w,
        );
        dirtyRef.current = true;
        drawAll();
        return;
      }

      if (drag.kind === "move-ink" && live) {
        const parent = findDoc(live, drag.start.parentId);
        const scale = parent ? docScale(parent) : { sx: 1, sy: 1 };
        const dlx = (world.x - drag.origin.x) / scale.sx;
        const dly = (world.y - drag.origin.y) / scale.sy;
        live.inks = live.inks.map((ink) =>
          ink.id === drag.id
            ? {
                ...drag.start,
                points: drag.start.points.map((p) => ({ x: p.x + dlx, y: p.y + dly })),
                arc: drag.start.arc
                  ? { ...drag.start.arc, cx: drag.start.arc.cx + dlx, cy: drag.start.arc.cy + dly }
                  : undefined,
              }
            : ink,
        );
        dirtyRef.current = true;
        drawAll();
        return;
      }

      if (drag.kind === "rotate-ink" && live) {
        const curA = Math.atan2(world.y - drag.center.y, world.x - drag.center.x);
        let rot = drag.startRot + (curA - drag.startAngle);
        if (e.shiftKey) {
          const step = Math.PI / 12;
          rot = Math.round(rot / step) * step;
        }
        live.inks = live.inks.map((ink) =>
          ink.id === drag.id ? { ...ink, shape: { ...(ink.shape ?? {}), rot } } : ink,
        );
        dirtyRef.current = true;
        drawAll();
        return;
      }

      if (drag.kind === "erase" && live) {
        live.inks = eraseAt(live, world, 16 / cameraRef.current.zoom);
        dirtyRef.current = true;
        setEraserAt(screen);
        drawAll();
        return;
      }

      if (drag.kind === "compass-arc" && live) {
        const ang = Math.atan2(world.y - drag.start.y, world.x - drag.start.x);
        let delta = ang - drag.lastAngle;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        drag.lastAngle = ang;
        drag.sweep = clamp(drag.sweep + delta, -Math.PI * 2, Math.PI * 2);
        const newRot = drag.startAngle + drag.sweep;
        live.instruments = (live.instruments ?? []).map((inst) =>
          inst.id === drag.id ? { ...inst, rot: newRot } : inst,
        );
        if (drag.ink.arc) {
          drag.ink.arc.endAngle = drag.startAngle + drag.sweep;
          drag.ink.arc.ccw = drag.sweep < 0;
        }
        dirtyRef.current = true;
        drawAll();
        paintLive(drag.ink, drag.doc);
        return;
      }

      if (
        (drag.kind === "move-inst" ||
          drag.kind === "rotate-inst" ||
          drag.kind === "resize-inst" ||
          drag.kind === "cursor-inst") &&
        live
      ) {
        const sheet = sheetSize(live.orientation);
        live.instruments = (live.instruments ?? []).map((inst) => {
          if (inst.id !== drag.id) return inst;
          if (drag.kind === "move-inst") {
            return {
              ...drag.start,
              x: clamp(drag.start.x + world.x - drag.origin.x, -120, sheet.w + 120),
              y: clamp(drag.start.y + world.y - drag.origin.y, -120, sheet.h + 120),
            };
          }
          if (drag.kind === "rotate-inst") {
            const a0 = Math.atan2(drag.origin.y - drag.start.y, drag.origin.x - drag.start.x);
            const a1 = Math.atan2(world.y - drag.start.y, world.x - drag.start.x);
            let rot = drag.start.rot + (a1 - a0);
            // Magnetic 15° snap by default; hold Shift for free angle!
            if (!e.shiftKey) {
              const step = Math.PI / 12;
              rot = Math.round(rot / step) * step;
            }
            activeAngleRef.current = (((rot * 180) / Math.PI) % 360 + 360) % 360;
            return { ...drag.start, rot };
          }
          if (drag.kind === "cursor-inst") {
            const local = toLocal(drag.start, world);
            if (drag.start.kind === "ruler") {
              const mmStep = PX_PER_CM / 10;
              const snapped = Math.round(clamp(local.x, 0, drag.start.size) / mmStep) * mmStep;
              return { ...drag.start, cursor: snapped };
            }
            if (drag.start.kind === "protractor") {
              const fy = protractorDirY(drag.start);
              let rawDeg = (Math.atan2(fy * local.y, local.x) * 180) / Math.PI;
              if (rawDeg < -90) rawDeg = 180;
              rawDeg = clamp(rawDeg, 0, 180);
              const deg = drag.start.scaleDir === "left" ? 180 - rawDeg : rawDeg;
              return { ...drag.start, armAngle: Math.round(deg) };
            }
            return inst;
          }
          // Resize instrument
          const local = toLocal(drag.start, world);
          if (drag.start.kind === "ruler") {
            const cmPx = PX_PER_CM;
            const rawLen = clamp(local.x - 14, 5 * cmPx, 28 * cmPx);
            const size = Math.round(rawLen / cmPx) * cmPx;
            return { ...drag.start, size, cursor: clamp(drag.start.cursor ?? 0, 0, size) };
          }
          if (drag.start.kind === "square") {
            const fx = squareFlipX(drag.start);
            const size = clamp(local.x * fx - 14, 4 * PX_PER_CM, 14 * PX_PER_CM);
            return { ...drag.start, size };
          }
          if (drag.start.kind === "compass") {
            const mm = PX_PER_CM / 10;
            const rawR = clamp(Math.hypot(local.x, local.y), 0.5 * PX_PER_CM, 12 * PX_PER_CM);
            return { ...drag.start, size: Math.round(rawR / mm) * mm };
          }
          return { ...drag.start, size: clamp(Math.hypot(local.x, local.y) - 16, 100, 280) };
        });
        dirtyRef.current = true;
        drawAll();
        return;
      }

      if (drag.kind === "draw") {
        const pageNow = currentPage(useBoard.getState());
        const anchor = worldFromParent(drag.doc, drag.ink.points[0] ?? world);
        const aim = aimed(world, pageNow, e.shiftKey && (drag.ink.kind === "line" || drag.ink.kind === "arrow"), anchor, true);
        if (!aim) return;
        const local = parentFromWorld(drag.doc, aim);
        const kind = drag.ink.kind;
        if (kind === "stroke" || kind === "marker") {
          const prev = drag.ink.points[drag.ink.points.length - 1];
          if (prev) {
            const a = worldFromParent(drag.doc, prev);
            if (dist(a, aim) < 1.1 / cameraRef.current.zoom) return;
          }
          drag.ink.points.push(local);
        } else {
          let next = local;
          const origin = drag.ink.points[0]!;
          if (e.shiftKey && (kind === "rect" || kind === "ellipse")) {
            const dx = local.x - origin.x;
            const dy = local.y - origin.y;
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            next = {
              x: origin.x + Math.sign(dx || 1) * side,
              y: origin.y + Math.sign(dy || 1) * side,
            };
          }
          drag.ink.points[1] = next;
        }
        paintLive(drag.ink, drag.doc);
      }
    };

    const onUp = (e: PointerEvent) => {
      pointersRef.current.delete(e.pointerId);
      if (pinchRef.current) {
        if (pointersRef.current.size < 2) {
          pinchRef.current = null;
          gesturingRef.current = false;
          setGesturing(false);
          commitCamera();
        }
        return;
      }

      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      dragRef.current = null;
      gesturingRef.current = false;
      activeAngleRef.current = null;
      setGesturing(false);

      if (drag.kind === "laser") {
        setLaser(null);
        return;
      }
      if (drag.kind === "pan") {
        commitCamera();
        drawAll();
        return;
      }
      if (drag.kind === "draw") {
        commitDraw(drag.ink, drag.doc);
        keepCursorHidden(2500);
        clearLive();
        drawAll();
        return;
      }
      if (drag.kind === "erase") {
        keepCursorHidden(2500);
      }
      if (drag.kind === "compass-arc") {
        const live = livePageRef.current;
        livePageRef.current = null;
        if (live) {
          const nextInks = Math.abs(drag.sweep) > 0.04 ? [...live.inks, drag.ink] : live.inks;
          useBoard.getState().replaceActive({ ...live, inks: nextInks }, true);
        }
        dirtyRef.current = false;
        clearLive();
        drawAll();
        return;
      }
      if (drag.kind === "move-widget" && !drag.moved) {
        // Pure click on a FractionWidget -> toggle clicked part fill (or clear with white/eraser dot)!
        livePageRef.current = null;
        dirtyRef.current = false;
        if (drag.start.kind === "fraction") {
          const partKey = hitFractionPart(drag.start, drag.origin);
          if (partKey) {
            const nextFills = { ...drag.start.fills };
            if (!drag.start.activeColor || nextFills[partKey] === drag.start.activeColor) delete nextFills[partKey];
            else nextFills[partKey] = drag.start.activeColor;
            useBoard.getState().updateWidget(drag.start.id, { fills: nextFills }, true);
          }
        }
        drawAll();
        return;
      }

      const live = livePageRef.current;
      livePageRef.current = null;
      if (live && dirtyRef.current) useBoard.getState().replaceActive(live, true);
      dirtyRef.current = false;
      clearLive();
      drawAll();
    };

    const onWheel = (e: WheelEvent) => {
      if (useBoard.getState().calibrateOpen) return;
      e.preventDefault();
      const screen = screenOf(e as unknown as PointerEvent);
      if (!screen) return;
      const factor = Math.exp(-e.deltaY * 0.0014);
      zoomAt(screen, cameraRef.current.zoom * factor);
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("dblclick", onDoubleClick);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    const onLeave = () => {
      if (dragRef.current?.kind !== "laser") setLaser(null);
    };
    canvas.addEventListener("pointerleave", onLeave);
    const blockMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener("contextmenu", blockMenu);

    return () => {
      if (laserRafRef.current !== null) cancelAnimationFrame(laserRafRef.current);
      if (cursorTimerRef.current) clearTimeout(cursorTimerRef.current);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("dblclick", onDoubleClick);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("contextmenu", blockMenu);
    };
  }, []);

  // AZERTY-friendly keyboard shortcuts!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT";
      if (e.code === "Space") {
        spaceRef.current = e.type === "keydown";
        if (!typing) e.preventDefault();
        return;
      }
      if (e.type !== "keydown") return;
      if (useBoard.getState().calibrateOpen) {
        if (e.key === "Escape") useBoard.getState().setCalibrateOpen(false);
        return;
      }
      if (typing) return;

      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) useBoard.getState().redo();
        else useBoard.getState().undo();
        return;
      }
      if (meta && e.key.toLowerCase() === "y") {
        e.preventDefault();
        useBoard.getState().redo();
        return;
      }
      if (meta && e.key.toLowerCase() === "d") {
        e.preventDefault();
        useBoard.getState().duplicateSelection();
        return;
      }
      if (e.key === "Escape") {
        if (useBoard.getState().inspectorOpen) useBoard.getState().setInspectorOpen(false);
        else if (useBoard.getState().selection) useBoard.getState().select(null);
        else useBoard.getState().setTool("pen");
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        useBoard.getState().deleteSelection();
        return;
      }
      if (meta) return;

      const map: Record<string, Tool> = {
        v: "select",
        h: "pan",
        p: "pen",
        m: "marker",
        e: "eraser",
        s: "shape",
        t: "text",
        z: "laser",
      };
      const k = e.key.toLowerCase();
      if (map[k]) {
        useBoard.getState().setTool(map[k]!);
        return;
      }
      if (k === "f") {
        useBoard.getState().setFullscreen(!useBoard.getState().fullscreen);
        return;
      }

      // Use e.code so top-row digits work on French AZERTY keyboards without Shift!
      if (e.code === "Digit0" || e.code === "Numpad0") {
        useBoard.getState().fit();
        return;
      }
      const digitMatch = /^(?:Digit|Numpad)([1-8])$/.exec(e.code);
      if (digitMatch) {
        const idx = Number(digitMatch[1]) - 1;
        const col = PEN_COLORS[idx];
        if (col) useBoard.getState().setColor(col.value);
        return;
      }

      if (e.key === "+" || e.key === "=") zoomAt(center(), cameraRef.current.zoom * 1.15);
      if (e.key === "-") zoomAt(center(), cameraRef.current.zoom / 1.15);

      if (e.code === "BracketLeft" || e.code === "BracketRight") {
        const widths = [...PEN_WIDTHS];
        const cur = activeStyle(useBoard.getState()).width;
        const index = Math.max(0, widths.findIndex((w) => w === cur));
        const step = e.code === "BracketRight" ? 1 : -1;
        useBoard.getState().setWidth(widths[clamp(index + step, 0, widths.length - 1)] ?? cur);
      }

      if (e.key === "PageDown" || e.key === "PageUp") {
        const pages = useBoard.getState().pages;
        const index = pages.findIndex((item) => item.id === useBoard.getState().activeId);
        const next = e.key === "PageDown" ? pages[index + 1] : pages[index - 1];
        if (next) useBoard.getState().switchPage(next.id);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, []);

  function insideSheet(p: Vec, source: Page) {
    const s = sheetSize(source.orientation);
    return p.x >= 0 && p.y >= 0 && p.x <= s.w && p.y <= s.h;
  }

  function aimed(world: Vec, source: Page | undefined, shift: boolean, anchor?: Vec, keep = false): Vec | null {
    if (!source) return null;
    const s = sheetSize(source.orientation);
    let point = world;
    if (shift && anchor) point = snapAngle(anchor, world);
    else point = snapToInstruments(world, source.instruments ?? [], cameraRef.current.zoom);
    if (!insideSheet(world, source) && !insideSheet(point, source)) {
      if (!keep) return null;
      return { x: clamp(world.x, 0, s.w), y: clamp(world.y, 0, s.h) };
    }
    return { x: clamp(point.x, 0, s.w), y: clamp(point.y, 0, s.h) };
  }

  function screenOf(e: { clientX: number; clientY: number }) {
    const canvas = liveRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cal = useBoard.getState().calibration;
    // Only apply 9-point calibration if viewport matches calibrated resolution (within 24px)
    const validCal =
      cal && Math.abs(cal.vw - window.innerWidth) <= 24 && Math.abs(cal.vh - window.innerHeight) <= 24
        ? cal.samples
        : null;
    const corrected = correctPoint({ x: e.clientX, y: e.clientY }, validCal);
    return { x: corrected.x - rect.left, y: corrected.y - rect.top };
  }

  function sizeOf() {
    const canvas = sceneRef.current;
    const rect = canvas?.getBoundingClientRect();
    return {
      cssW: rect?.width ?? 1,
      cssH: rect?.height ?? 1,
      dpr: Math.min(2, window.devicePixelRatio || 1),
    };
  }

  function drawAll() {
    const scene = sceneRef.current;
    const source = gesturingRef.current && livePageRef.current ? livePageRef.current : currentPage(useBoard.getState());
    if (!scene || !source) return;
    const { cssW, cssH, dpr } = sizeOf();
    const ctx = resizeCanvas(scene, cssW, cssH, dpr);
    if (!ctx) return;
    const sel = useBoard.getState().selection;
    drawScene(ctx, {
      page: source,
      images: imagesRef.current,
      camera: cameraRef.current,
      cssW,
      cssH,
      dpr,
      selectionId: sel?.id ?? null,
      hiddenInkId: draftRef.current?.existing ? draftRef.current.id : null,
      activeAngleDeg: activeAngleRef.current,
    });
    const selectedDoc = source.docs.find((doc) => sel?.kind === "doc" && doc.id === sel.id && !doc.locked);
    if (selectedDoc) paintHandles(ctx, selectedDoc, dpr);
    const selectedWidget = source.widgets.find((w) => sel?.kind === "widget" && w.id === sel.id && !w.locked);
    if (selectedWidget) paintHandles(ctx, selectedWidget, dpr);
  }

  function paintHandles(ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, dpr: number) {
    const corners = [
      { x: box.x, y: box.y },
      { x: box.x + box.w, y: box.y },
      { x: box.x, y: box.y + box.h },
      { x: box.x + box.w, y: box.y + box.h },
    ];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const corner of corners) {
      const p = worldToScreen(corner, cameraRef.current);
      ctx.fillStyle = "#fffdf8";
      ctx.strokeStyle = "#d4532b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(p.x - 5.5, p.y - 5.5, 11, 11);
      ctx.fill();
      ctx.stroke();
    }
  }

  function paintLive(ink: Ink, doc: DocItem | null) {
    const live = liveRef.current;
    if (!live) return;
    const { cssW, cssH, dpr } = sizeOf();
    const ctx = resizeCanvas(live, cssW, cssH, dpr);
    if (!ctx) return;
    const paper = currentPage(useBoard.getState())?.paper ?? "white";
    drawLive(ctx, ink, doc, cameraRef.current, cssW, cssH, dpr, paper);
  }

  function clearLive() {
    const live = liveRef.current;
    if (!live) return;
    const { cssW, cssH, dpr } = sizeOf();
    const ctx = resizeCanvas(live, cssW, cssH, dpr);
    ctx?.clearRect(0, 0, cssW, cssH);
  }

  function pushLaserPoint(pt: Vec, pressed: boolean) {
    const now = performance.now();
    const trail = laserTrailRef.current;
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 2.5 || now - last.t > 32) {
      trail.push({ x: pt.x, y: pt.y, t: now, pressed });
      if (trail.length > 90) trail.splice(0, trail.length - 90);
    }
    if (laserRafRef.current === null) {
      laserRafRef.current = requestAnimationFrame(renderLaserTrail);
    }
  }

  function renderLaserTrail() {
    laserRafRef.current = null;
    const live = liveRef.current;
    if (!live) return;
    const now = performance.now();
    const maxAge = 820;
    const trail = laserTrailRef.current.filter((p) => now - p.t < maxAge);
    laserTrailRef.current = trail;

    const { cssW, cssH, dpr } = sizeOf();
    const ctx = resizeCanvas(live, cssW, cssH, dpr);
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    if (trail.length >= 2) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1]!;
        const b = trail[i]!;
        // Skip gaps if pointer teleported or paused too long
        if (b.t - a.t > 140 || Math.hypot(b.x - a.x, b.y - a.y) > 120) continue;
        const life = clamp(1 - (now - b.t) / maxAge, 0, 1);
        const alpha = life * life;
        const boost = b.pressed ? 1.35 : 0.9;
        // Outer red glow
        ctx.strokeStyle = `rgba(255, 45, 45, ${(alpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, life * 8 * boost);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        // Hot inner core
        ctx.strokeStyle = `rgba(255, 235, 235, ${(alpha * 0.9).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, life * 2.8 * boost);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (trail.length > 0) {
      laserRafRef.current = requestAnimationFrame(renderLaserTrail);
    }
  }

  function bump() {
    setTick((n) => (n + 1) % 100000);
  }

  function commitCamera() {
    if (saveCamRef.current) clearTimeout(saveCamRef.current);
    useBoard.getState().setCamera(cameraRef.current);
  }

  function zoomAt(screen: Vec, next: number) {
    const cam = cameraRef.current;
    const world = screenToWorld(screen, cam);
    const zoom = clamp(next, 0.15, 5);
    setCam({ zoom, x: screen.x - world.x * zoom, y: screen.y - world.y * zoom });
    drawAll();
    bump();
    if (saveCamRef.current) clearTimeout(saveCamRef.current);
    saveCamRef.current = setTimeout(() => useBoard.getState().setCamera(cameraRef.current), 160);
  }

  function setCam(next: Camera) {
    const { cssW, cssH } = sizeOf();
    const orient = currentPage(useBoard.getState())?.orientation ?? "portrait";
    cameraRef.current = clampCamera(next, cssW, cssH, orient);
  }

  function center(): Vec {
    const { cssW, cssH } = sizeOf();
    return { x: cssW / 2, y: cssH / 2 };
  }

  function startPinch() {
    const pts = [...pointersRef.current.values()];
    if (pts.length < 2 || !pts[0] || !pts[1]) return;
    dragRef.current = null;
    clearLive();
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const dist0 = Math.max(1, dist(pts[0], pts[1]));
    pinchRef.current = { world: screenToWorld(mid, cameraRef.current), dist: dist0, zoom: cameraRef.current.zoom };
    gesturingRef.current = true;
    setGesturing(true);
  }

  function applyPinch() {
    const pinch = pinchRef.current;
    const pts = [...pointersRef.current.values()];
    if (!pinch || !pts[0] || !pts[1]) return;
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const zoom = clamp(pinch.zoom * (dist(pts[0], pts[1]) / pinch.dist), 0.15, 5);
    const { cssW, cssH } = sizeOf();
    const orient = currentPage(useBoard.getState())?.orientation ?? "portrait";
    cameraRef.current = clampCamera(
      { zoom, x: mid.x - pinch.world.x * zoom, y: mid.y - pinch.world.y * zoom },
      cssW,
      cssH,
      orient,
    );
    drawAll();
    bump();
  }

  function updateHover(world: Vec) {
    const state = useBoard.getState();
    const source = currentPage(state);
    if (!source || !source.docs.length || !state.stick || state.tool === "select" || state.tool === "pan" || state.tool === "eraser") {
      state.setHover(null);
      return;
    }
    const doc = docAt(source, world);
    state.setHover(doc ? `Ancré à « ${doc.name} »` : null);
  }

  function isOnInstrumentDrawEdge(inst: Instrument, world: Vec, zoom: number): boolean {
    const tol = 11 / zoom;
    const p = toLocal(inst, world);
    if (inst.kind === "ruler") return Math.abs(p.y) <= tol && p.x >= -tol && p.x <= inst.size + tol;
    if (inst.kind === "square") {
      const fx = squareFlipX(inst);
      const ly = squareLegY(inst);
      const onBase = Math.abs(p.y) <= tol && p.x * fx >= -tol && p.x * fx <= inst.size + tol;
      const onSide = Math.abs(p.x) <= tol && p.y <= tol && p.y >= -ly - tol;
      return onBase || onSide;
    }
    if (inst.kind === "protractor") return Math.abs(p.y) <= tol && Math.abs(p.x) <= inst.size + tol;
    return false;
  }

  function tryBeginInstrument(pointerId: number, world: Vec, source: Page, activeTool: Tool): boolean {
    const instruments = [...(source.instruments ?? [])].reverse();
    for (const inst of instruments) {
      const hit = hitInstrument(inst, world, cameraRef.current.zoom);
      if (!hit) continue;

      // In Pen/Marker mode, touching right on the ruling edge lets you draw snapped along it!
      if (hit === "body" && (activeTool === "pen" || activeTool === "marker") && isOnInstrumentDrawEdge(inst, world, cameraRef.current.zoom)) {
        return false;
      }

      if (hit === "close") {
        useBoard.getState().replaceActive(
          { ...source, instruments: source.instruments.filter((i) => i.id !== inst.id) },
          true,
        );
        if (useBoard.getState().selection?.id === inst.id) useBoard.getState().select(null);
        return true;
      }

      useBoard.getState().select({ kind: "instrument", id: inst.id });
      livePageRef.current = structuredClone(source);

      if (hit === "cursor" && inst.kind === "compass") {
        // Start sweeping a live compass arc!
        const state = useBoard.getState();
        const doc = state.stick ? docAt(source, { x: inst.x, y: inst.y }) : null;
        const localC = parentFromWorld(doc, { x: inst.x, y: inst.y });
        const scale = doc ? docScale(doc).sx : 1;
        const startA = inst.rot;
        const ink: Ink = {
          id: uid(),
          kind: "arc",
          parentId: doc?.id ?? null,
          color: state.pen.color,
          width: Math.max(2, state.pen.width) / scale,
          dashed: state.dashed,
          points: [localC],
          arc: { cx: localC.x, cy: localC.y, r: inst.size / scale, startAngle: startA, endAngle: startA, ccw: false },
        };
        dragRef.current = {
          kind: "compass-arc",
          pointerId,
          id: inst.id,
          start: inst,
          startAngle: startA,
          lastAngle: Math.atan2(world.y - inst.y, world.x - inst.x),
          sweep: 0,
          doc,
          ink,
        };
      } else if (hit === "cursor") {
        dragRef.current = { kind: "cursor-inst", pointerId, id: inst.id, start: inst };
      } else if (hit === "size") {
        dragRef.current = { kind: "resize-inst", pointerId, id: inst.id, start: inst };
      } else if (hit === "rot") {
        dragRef.current = { kind: "rotate-inst", pointerId, id: inst.id, origin: world, start: inst };
      } else {
        dragRef.current = { kind: "move-inst", pointerId, id: inst.id, origin: world, start: inst };
      }

      gesturingRef.current = true;
      dirtyRef.current = false;
      setGesturing(true);
      return true;
    }
    return false;
  }

  function beginSelect(pointerId: number, screen: Vec, world: Vec, source: Page) {
    const sel = useBoard.getState().selection;

    // 1. Check rotation handle of currently selected geometric shape
    if (sel?.kind === "ink") {
      const selInk = source.inks.find((i) => i.id === sel.id);
      if (selInk && (isPolygonShape(selInk.kind) || selInk.kind === "ellipse")) {
        const doc = findDoc(source, selInk.parentId);
        const local = inkLocalBounds(selInk);
        const origin = worldFromParent(doc, { x: local.x, y: local.y });
        const scale = doc ? docScale(doc).sx : 1;
        const center = { x: origin.x + (local.w * scale) / 2, y: origin.y + (local.h * scale) / 2 };
        const knobWorld = { x: center.x, y: origin.y - 24 / cameraRef.current.zoom };
        const knobScreen = worldToScreen(knobWorld, cameraRef.current);
        if (dist(knobScreen, screen) <= 15) {
          livePageRef.current = structuredClone(source);
          dragRef.current = {
            kind: "rotate-ink",
            pointerId,
            id: selInk.id,
            center,
            startAngle: Math.atan2(world.y - center.y, world.x - center.x),
            startRot: selInk.shape?.rot ?? 0,
          };
          gesturingRef.current = true;
          dirtyRef.current = false;
          setGesturing(true);
          return;
        }
      }
    }

    // 2. Corner resize handles on selected widget or doc
    if (sel?.kind === "widget") {
      const sw = source.widgets.find((w) => w.id === sel.id);
      if (sw && !sw.locked) {
        const corner = hitCorner(sw, screen, cameraRef.current);
        if (corner) {
          livePageRef.current = structuredClone(source);
          dragRef.current = { kind: "resize-widget", pointerId, id: sw.id, corner, start: sw };
          gesturingRef.current = true;
          dirtyRef.current = false;
          setGesturing(true);
          return;
        }
      }
    }
    if (sel?.kind === "doc") {
      const sd = source.docs.find((d) => d.id === sel.id);
      if (sd && !sd.locked) {
        const corner = hitCorner(sd, screen, cameraRef.current);
        if (corner) {
          livePageRef.current = structuredClone(source);
          dragRef.current = { kind: "resize-doc", pointerId, id: sd.id, corner, start: sd };
          gesturingRef.current = true;
          dirtyRef.current = false;
          setGesturing(true);
          return;
        }
      }
    }

    // 3. Curtain widgets sit on top of everything
    const curtain = [...source.widgets]
      .reverse()
      .find((w) => w.kind === "curtain" && world.x >= w.x && world.y >= w.y && world.x <= w.x + w.w && world.y <= w.y + w.h);
    if (curtain) {
      useBoard.getState().select({ kind: "widget", id: curtain.id });
      if (!curtain.locked) {
        livePageRef.current = structuredClone(source);
        dragRef.current = { kind: "move-widget", pointerId, id: curtain.id, origin: world, start: curtain, moved: false };
        dirtyRef.current = false;
        gesturingRef.current = true;
        setGesturing(true);
      }
      return;
    }

    // 4. Fine inks / shapes
    const pad = 10 / cameraRef.current.zoom;
    const ink = inkAt(source, world, pad);
    if (ink) {
      useBoard.getState().select({ kind: "ink", id: ink.id });
      livePageRef.current = structuredClone(source);
      dragRef.current = { kind: "move-ink", pointerId, id: ink.id, origin: world, start: ink };
      gesturingRef.current = true;
      dirtyRef.current = false;
      setGesturing(true);
      return;
    }

    // 5. Math widgets (number line, plot, fraction, table)
    const widget = widgetAt(source, world);
    if (widget) {
      useBoard.getState().select({ kind: "widget", id: widget.id });
      if (widget.locked) {
        // Still allow clicking fraction cells even when locked!
        if (widget.kind === "fraction") {
          const partKey = hitFractionPart(widget, world);
          if (partKey) {
            const nextFills = { ...widget.fills };
            if (!widget.activeColor || nextFills[partKey] === widget.activeColor) delete nextFills[partKey];
            else nextFills[partKey] = widget.activeColor;
            useBoard.getState().updateWidget(widget.id, { fills: nextFills }, true);
          }
        }
        return;
      }
      livePageRef.current = structuredClone(source);
      dragRef.current = { kind: "move-widget", pointerId, id: widget.id, origin: world, start: widget, moved: false };
      gesturingRef.current = true;
      dirtyRef.current = false;
      setGesturing(true);
      return;
    }

    // 6. Imported docs
    const doc = docAt(source, world);
    if (doc) {
      useBoard.getState().select({ kind: "doc", id: doc.id });
      if (doc.locked) {
        dragRef.current = { kind: "pan", pointerId, last: screen };
      } else {
        livePageRef.current = structuredClone(source);
        dragRef.current = { kind: "move-doc", pointerId, id: doc.id, origin: world, start: doc };
        dirtyRef.current = false;
      }
      gesturingRef.current = true;
      setGesturing(true);
      return;
    }

    useBoard.getState().select(null);
    dragRef.current = { kind: "pan", pointerId, last: screen };
    gesturingRef.current = true;
    setGesturing(true);
  }

  function beginDraw(pointerId: number, world: Vec, source: Page, active: Tool) {
    const aim = aimed(world, source, false);
    if (!aim) return;
    const state = useBoard.getState();
    const doc = state.stick ? docAt(source, aim) : null;
    const local = parentFromWorld(doc, aim);
    const scale = doc ? docScale(doc).sx : 1;
    const style = active === "marker" ? state.marker : state.pen;
    const kind = active === "pen" ? "stroke" : active === "marker" ? "marker" : state.activeShape;
    // Constant physical ink width on paper (independent of current zoom!)
    const inkWidth = style.width / scale;

    const ink: Ink = {
      id: uid(),
      kind,
      parentId: doc?.id ?? null,
      color: style.color,
      width: inkWidth,
      dashed: active === "marker" ? false : state.dashed,
      points: kind === "stroke" || kind === "marker" ? [local] : [local, local],
      shape:
        active === "shape" && (isPolygonShape(kind) || kind === "ellipse")
          ? {
              showCoding: state.shapeCoding,
              fillColor: state.shapeFill ? style.color : null,
              fillOpacity: 0.16,
              showLabels: false,
            }
          : undefined,
    };
    dragRef.current = { kind: "draw", pointerId, ink, doc };
    gesturingRef.current = true;
    setGesturing(true);
    paintLive(ink, doc);
  }

  function commitDraw(ink: Ink, doc: DocItem | null) {
    const zoom = cameraRef.current.zoom;
    const scale = doc ? docScale(doc).sx : 1;
    let next = ink;
    if (ink.kind === "stroke" || ink.kind === "marker") {
      next = { ...ink, points: simplify(ink.points, 0.9 / Math.max(0.7, zoom) / scale) };
    } else {
      const a = worldFromParent(doc, ink.points[0] ?? { x: 0, y: 0 });
      const b = worldFromParent(doc, ink.points[1] ?? { x: 0, y: 0 });
      if (dist(a, b) < 4 / zoom) return;
    }
    const source = currentPage(useBoard.getState());
    if (!source) return;
    useBoard.getState().replaceActive({ ...source, inks: [...source.inks, next] }, true);
  }

  function beginText(world: Vec, source: Page) {
    const state = useBoard.getState();
    const hit = inkAt(source, world, 8 / cameraRef.current.zoom);
    if (hit?.kind === "text") {
      const origin = hit.points[0] ?? { x: world.x, y: world.y };
      setDraft({
        id: hit.id,
        parentId: hit.parentId,
        x: origin.x,
        y: origin.y,
        font: hit.width,
        fontStyle: hit.font ?? "sans",
        text: hit.text ?? "",
        existing: true,
        openedAt: performance.now(),
      });
      return;
    }
    const doc = state.stick ? docAt(source, world) : null;
    const local = parentFromWorld(doc, world);
    const scale = doc ? docScale(doc).sx : 1;
    setDraft({
      id: uid(),
      parentId: doc?.id ?? null,
      x: local.x,
      y: local.y,
      font: 22 / scale, // Constant 22px font size on the A4 sheet!
      fontStyle: state.textFont,
      text: "",
      existing: false,
      openedAt: performance.now(),
    });
  }

  function commitDraftData(d: Draft | null) {
    if (!d) return;
    const source = currentPage(useBoard.getState());
    setDraft(null);
    if (!source) return;
    const text = d.text.replace(/\s+$/g, "");
    if (!text) {
      if (d.existing) {
        useBoard.getState().replaceActive({ ...source, inks: source.inks.filter((ink) => ink.id !== d.id) }, true);
      }
      return;
    }
    const ink: Ink = {
      id: d.id,
      kind: "text",
      parentId: d.parentId,
      color: useBoard.getState().pen.color,
      width: d.font,
      font: d.fontStyle,
      points: [{ x: d.x, y: d.y }],
      text,
    };
    const inks = d.existing ? source.inks.map((item) => (item.id === ink.id ? ink : item)) : [...source.inks, ink];
    useBoard.getState().replaceActive({ ...source, inks }, true);
  }

  function commitDraft() {
    commitDraftData(draft);
  }

  function commitDraftFromRef() {
    commitDraftData(draftRef.current);
  }

  function insertSymbol(symbol: string) {
    const el = editorRef.current;
    if (!el || !draft) return;
    const start = el.selectionStart ?? draft.text.length;
    const end = el.selectionEnd ?? start;
    const text = draft.text.slice(0, start) + symbol + draft.text.slice(end);
    setDraft({ ...draft, text });
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + symbol.length;
    });
  }

  const selectedDoc = page?.docs.find((doc) => selection?.kind === "doc" && doc.id === selection.id);
  const selectedInk = page?.inks.find((ink) => selection?.kind === "ink" && ink.id === selection.id);
  const selectedInst = page?.instruments?.find((inst) => selection?.kind === "instrument" && inst.id === selection.id);
  const selectedWidget = page?.widgets?.find((w) => selection?.kind === "widget" && w.id === selection.id);
  const canInspect =
    Boolean(selectedWidget && selectedWidget.kind !== "curtain") ||
    Boolean(selectedInk && (isPolygonShape(selectedInk.kind) || selectedInk.kind === "ellipse"));

  const editorBox = draft && page ? editorGeometry(draft, page, cameraRef.current, tick) : null;
  const zoom = cameraRef.current.zoom;
  const darkPaper = page?.paper === "slate";

  return (
    <div ref={wrapRef} className="absolute inset-0 bg-paper">
      <canvas ref={sceneRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      <canvas
        ref={liveRef}
        className={`absolute inset-0 h-full w-full touch-none ${
          tool === "laser" || cursorHidden
            ? "cursor-none"
            : tool === "pan"
              ? "cursor-grab"
              : tool === "select"
                ? "cursor-default"
                : "cursor-crosshair"
        }`}
      />

      {laser && tool === "laser" && (
        <div
          className="pointer-events-none absolute z-30 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-laser"
          style={{
            left: laser.x,
            top: laser.y,
            boxShadow:
              "0 0 0 7px color-mix(in srgb, var(--color-laser) 32%, transparent), 0 0 18px 3px var(--color-laser)",
          }}
        />
      )}

      {hover && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-full bg-rail px-3 py-1 text-xs text-chalk shadow-sm">
          {hover}
        </div>
      )}

      {/* Only show doc anchoring pill when there is at least one imported doc on the sheet! */}
      {Boolean(page?.docs.length) && (
        <button
          type="button"
          aria-pressed={stick}
          onClick={() => useBoard.getState().setStick(!stick)}
          className={`absolute bottom-3 left-3 z-10 h-9 rounded-full px-3 text-xs font-medium shadow-sm transition-colors ${
            stick ? "bg-accent text-on-accent" : "border border-line bg-paper text-ink"
          }`}
        >
          {stick ? "Ancrage fiche : actif" : "Ancrage fiche : coupé"}
        </button>
      )}

      {eraserAt && tool === "eraser" && (
        <div
          className="pointer-events-none absolute z-10 h-8 w-8 rounded-full border-2 border-accent bg-accent/10"
          style={{ left: eraserAt.x - 16, top: eraserAt.y - 16 }}
        />
      )}

      {/* Contextual Floating Action Bar */}
      {!gesturing && (selectedDoc || selectedInk || selectedInst || selectedWidget) && (
        <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1 rounded-md border border-line bg-paper/95 p-1 shadow-md backdrop-blur-xs">
          {selectedInst?.kind === "ruler" && (
            <>
              <ActionPill onClick={() => useBoard.getState().traceInstrument()}>
                <PenLine size={15} /> Tracer
              </ActionPill>
              <BarButton label="Retourner la règle" onClick={() => useBoard.getState().flipInstrument(selectedInst.id)}>
                <FlipHorizontal2 size={17} />
              </BarButton>
            </>
          )}

          {selectedInst?.kind === "square" && (
            <>
              <ActionPill subtle onClick={() => useBoard.getState().traceInstrument("base")}>
                Base
              </ActionPill>
              <ActionPill subtle onClick={() => useBoard.getState().traceInstrument("side")}>
                Côté
              </ActionPill>
              <ActionPill onClick={() => useBoard.getState().traceInstrument("right-angle")}>
                Angle droit
              </ActionPill>
              <BarButton label="Retourner l’équerre" onClick={() => useBoard.getState().flipInstrument(selectedInst.id)}>
                <FlipHorizontal2 size={17} />
              </BarButton>
            </>
          )}

          {selectedInst?.kind === "protractor" && (
            <>
              <ActionPill onClick={() => useBoard.getState().traceInstrument()}>
                <PenLine size={15} /> Tracer l’angle
              </ActionPill>
              <BarButton
                label="Inverser sens 0° gauche / droite"
                onClick={() => useBoard.getState().toggleProtractorDir(selectedInst.id)}
              >
                <ArrowLeftRight size={17} />
              </BarButton>
              <BarButton
                label="Retourner le rapporteur"
                onClick={() => useBoard.getState().flipInstrument(selectedInst.id)}
              >
                <FlipHorizontal2 size={17} />
              </BarButton>
            </>
          )}

          {selectedInst?.kind === "compass" && (
            <ActionPill onClick={() => useBoard.getState().traceInstrument()}>
              <Circle size={15} /> Cercle entier
            </ActionPill>
          )}

          {selectedInst && (
            <ActionPill subtle={!dashed} onClick={() => useBoard.getState().setDashed(!dashed)}>
              <MoreHorizontal size={15} /> {dashed ? "Pointillés" : "Trait plein"}
            </ActionPill>
          )}

          {selectedInk && selectedInk.kind !== "text" && (
            <ActionPill subtle={!selectedInk.dashed} onClick={() => useBoard.getState().toggleSelectedDashed()}>
              <MoreHorizontal size={15} /> {selectedInk.dashed ? "Pointillés" : "Plein"}
            </ActionPill>
          )}

          {selectedInk && selectedInk.kind === "text" && (
            <ActionPill
              subtle={selectedInk.font !== "latex"}
              onClick={() => useBoard.getState().toggleSelectedTextFont()}
            >
              <span
                style={
                  selectedInk.font === "latex"
                    ? { fontFamily: '"STIX Two Text", Georgia, serif', fontStyle: "italic" }
                    : undefined
                }
              >
                {selectedInk.font === "latex" ? "LaTeX (x)" : "Texte"}
              </span>
            </ActionPill>
          )}

          {selectedWidget?.kind === "numberline" && (
            <BarButton
              label={selectedWidget.valueMode === "none" ? "Révéler les nombres" : "Masquer les nombres"}
              onClick={() =>
                useBoard
                  .getState()
                  .updateWidget(
                    selectedWidget.id,
                    { valueMode: selectedWidget.valueMode === "none" ? "all" : "none" },
                    true,
                  )
              }
            >
              {selectedWidget.valueMode === "none" ? <Eye size={17} /> : <EyeOff size={17} />}
            </BarButton>
          )}

          {selectedWidget?.kind === "fraction" && (
            <BarButton
              label={selectedWidget.showFraction ? "Masquer la fraction" : "Révéler la fraction"}
              onClick={() =>
                useBoard.getState().updateWidget(selectedWidget.id, { showFraction: !selectedWidget.showFraction }, true)
              }
            >
              {selectedWidget.showFraction ? <EyeOff size={17} /> : <Eye size={17} />}
            </BarButton>
          )}

          {canInspect && (
            <ActionPill
              subtle={!inspectorOpen}
              onClick={() => useBoard.getState().setInspectorOpen(!inspectorOpen)}
            >
              <Settings2 size={15} /> Réglages
            </ActionPill>
          )}

          {(selectedDoc || selectedWidget) && (
            <>
              <BarButton
                label={(selectedDoc?.locked ?? selectedWidget?.locked) ? "Déverrouiller" : "Verrouiller"}
                onClick={() => useBoard.getState().toggleLock()}
              >
                {(selectedDoc?.locked ?? selectedWidget?.locked) ? <LockOpen size={17} /> : <Lock size={17} />}
              </BarButton>
              <BarButton label="Mettre devant" onClick={() => useBoard.getState().bringForward()}>
                <BringToFront size={17} />
              </BarButton>
            </>
          )}

          <BarButton label="Dupliquer" onClick={() => useBoard.getState().duplicateSelection()}>
            <Copy size={17} />
          </BarButton>
          <BarButton label="Supprimer" onClick={() => useBoard.getState().deleteSelection()}>
            <Trash2 size={17} />
          </BarButton>
        </div>
      )}

      {/* Inline direct controls anchored right on the selected Fraction widget! */}
      {!gesturing && selectedWidget?.kind === "fraction" && (
        <FractionInlineControls widget={selectedWidget} camera={cameraRef.current} tick={tick} />
      )}

      <WidgetInspector />

      {/* Zoom bar */}
      <div className="absolute right-3 bottom-3 z-10 flex items-center gap-0.5 rounded-md border border-line bg-paper/95 p-1 shadow-sm">
        <BarButton label="Dézoomer" onClick={() => zoomAt(center(), zoom / 1.2)}>
          <Minus size={16} />
        </BarButton>
        <span className="w-11 text-center text-xs font-medium text-ink-soft">{Math.round(zoom * 100)}%</span>
        <BarButton label="Zoomer" onClick={() => zoomAt(center(), zoom * 1.2)}>
          <Plus size={16} />
        </BarButton>
        <BarButton label="Ajuster la feuille (0)" onClick={() => useBoard.getState().fit()}>
          <Maximize2 size={15} />
        </BarButton>
      </div>

      {/* Inline Text Editor with Font Switch (Texte / LaTeX) & Math Symbols */}
      {draft && editorBox && (
        <div
          className="absolute z-30 flex flex-col gap-1"
          style={{
            left: clamp(editorBox.x, 10, Math.max(10, (wrapRef.current?.clientWidth ?? 800) - 310)),
            top: clamp(editorBox.y - 38, 10, Math.max(10, (wrapRef.current?.clientHeight ?? 600) - 180)),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Compact toolbar: Texte / LaTeX (x), size, Validate */}
          <div className="flex items-center gap-1 self-start rounded-sm border border-line bg-paper/95 p-1 text-xs shadow-md">
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setDraft({ ...draft, fontStyle: "sans" });
                useBoard.getState().setTextFont("sans");
                editorRef.current?.focus();
              }}
              className={`h-7 rounded-xs px-2 font-medium transition-colors ${
                draft.fontStyle === "sans" ? "bg-accent text-on-accent" : "text-ink hover:bg-paper-deep"
              }`}
            >
              Texte
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setDraft({ ...draft, fontStyle: "latex" });
                useBoard.getState().setTextFont("latex");
                editorRef.current?.focus();
              }}
              className={`h-7 rounded-xs px-2 font-medium transition-colors ${
                draft.fontStyle === "latex" ? "bg-accent text-on-accent" : "text-ink hover:bg-paper-deep"
              }`}
            >
              LaTeX{" "}
              <span style={{ fontFamily: '"STIX Two Text", Georgia, serif', fontStyle: "italic", fontSize: "14px" }}>
                x
              </span>
            </button>
            <span className="mx-0.5 h-4 w-px bg-line" />
            <button
              type="button"
              title="Réduire la taille"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setDraft({ ...draft, font: Math.max(14, draft.font - 3) });
                editorRef.current?.focus();
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-xs text-ink hover:bg-paper-deep"
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              title="Agrandir la taille"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setDraft({ ...draft, font: Math.min(54, draft.font + 3) });
                editorRef.current?.focus();
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-xs text-ink hover:bg-paper-deep"
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              title="Valider le texte (Ctrl+Entrée)"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => commitDraft()}
              className="ml-0.5 inline-flex h-7 items-center gap-1 rounded-xs bg-rail px-2 font-medium text-chalk hover:bg-rail-soft"
            >
              <Check size={13} /> OK
            </button>
          </div>

          <textarea
            ref={editorRef}
            value={draft.text}
            placeholder={draft.fontStyle === "latex" ? "f(x) = 2x² − 3x + 1" : "Écrire ici…"}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onBlur={() => {
              if (performance.now() - draft.openedAt < 180) {
                editorRef.current?.focus();
                return;
              }
              commitDraft();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setDraft(null);
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                commitDraft();
              }
            }}
            className={`w-72 resize-none rounded-sm border-2 border-accent px-2.5 py-1.5 shadow-md outline-none ${
              darkPaper ? "bg-rail text-chalk placeholder:text-chalk-dim/50" : "bg-paper text-ink placeholder:text-muted/60"
            }`}
            style={{
              fontFamily:
                draft.fontStyle === "latex"
                  ? '"STIX Two Text", "Cambria Math", Georgia, serif'
                  : '"Source Sans 3", sans-serif',
              fontStyle: draft.fontStyle === "latex" ? "italic" : "normal",
              fontSize: Math.max(16, editorBox.font * (draft.fontStyle === "latex" ? 1.12 : 1)),
              lineHeight: 1.35,
              minHeight: Math.max(48, editorBox.font * 2.1),
            }}
          />

          <div className="flex max-w-72 flex-wrap gap-1">
            {SYMBOLS.map((symbol) => (
              <button
                key={symbol}
                type="button"
                className="h-7 min-w-7 rounded-sm border border-line bg-paper px-1.5 text-xs font-medium text-ink shadow-xs hover:bg-paper-deep"
                onPointerDown={(e) => {
                  e.preventDefault();
                  insertSymbol(symbol);
                }}
              >
                {symbol}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ActionPill({
  onClick,
  children,
  subtle = false,
}: {
  onClick: () => void;
  children: ReactNode;
  subtle?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors ${
        subtle
          ? "border border-line bg-paper text-ink hover:bg-paper-deep"
          : "bg-accent text-on-accent hover:bg-accent-deep"
      }`}
    >
      {children}
    </button>
  );
}

function BarButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-ink hover:bg-paper-deep"
    >
      {children}
    </button>
  );
}

function hitCorner(box: { x: number; y: number; w: number; h: number }, screen: Vec, camera: Camera): Corner | null {
  const corners: { id: Corner; at: Vec }[] = [
    { id: "nw", at: { x: box.x, y: box.y } },
    { id: "ne", at: { x: box.x + box.w, y: box.y } },
    { id: "sw", at: { x: box.x, y: box.y + box.h } },
    { id: "se", at: { x: box.x + box.w, y: box.y + box.h } },
  ];
  for (const corner of corners) {
    const p = worldToScreen(corner.at, camera);
    if (dist(p, screen) <= 14) return corner.id;
  }
  return null;
}

function resizeDoc(start: DocItem, corner: Corner, world: Vec): DocItem {
  const anchor =
    corner === "se"
      ? { x: start.x, y: start.y }
      : corner === "nw"
        ? { x: start.x + start.w, y: start.y + start.h }
        : corner === "ne"
          ? { x: start.x, y: start.y + start.h }
          : { x: start.x + start.w, y: start.y };
  const dx = world.x - anchor.x;
  const dy = world.y - anchor.y;
  const aspect = start.baseW / Math.max(1, start.baseH);
  let w = Math.abs(dx);
  let h = w / aspect;
  if (Math.abs(dy) > h) {
    h = Math.abs(dy);
    w = h * aspect;
  }
  w = Math.max(120, w);
  h = w / aspect;
  const x = dx >= 0 ? anchor.x : anchor.x - w;
  const y = dy >= 0 ? anchor.y : anchor.y - h;
  return { ...start, x, y, w, h };
}

function resizeWidget(start: MathWidget, corner: Corner, world: Vec): MathWidget {
  const anchor =
    corner === "se"
      ? { x: start.x, y: start.y }
      : corner === "nw"
        ? { x: start.x + start.w, y: start.y + start.h }
        : corner === "ne"
          ? { x: start.x, y: start.y + start.h }
          : { x: start.x + start.w, y: start.y };
  const dx = world.x - anchor.x;
  const dy = world.y - anchor.y;
  const minW = start.kind === "curtain" ? 80 : 180;
  const minH = start.kind === "curtain" ? 40 : 90;
  const w = Math.max(minW, Math.abs(dx));
  const h = Math.max(minH, Math.abs(dy));
  const x = dx >= 0 ? anchor.x : anchor.x - w;
  const y = dy >= 0 ? anchor.y : anchor.y - h;
  return { ...start, x, y, w, h } as MathWidget;
}

function editorGeometry(draft: Draft, page: Page, camera: Camera, _tick: number) {
  const doc = findDoc(page, draft.parentId);
  const world = worldFromParent(doc, { x: draft.x, y: draft.y });
  const screen = worldToScreen(world, camera);
  const scale = doc ? docScale(doc).sx : 1;
  return { x: screen.x, y: screen.y, font: draft.font * scale * camera.zoom };
}

function FractionInlineControls({
  widget,
  camera,
  tick: _tick,
}: {
  widget: FractionWidget;
  camera: Camera;
  tick: number;
}) {
  const tl = worldToScreen({ x: widget.x, y: widget.y }, camera);
  const br = worldToScreen({ x: widget.x + widget.w, y: widget.y + widget.h }, camera);
  const cx = (tl.x + br.x) / 2;
  const update = (patch: Partial<FractionWidget>) => useBoard.getState().updateWidget(widget.id, patch, true);

  return (
    <>
      {/* Eye button right beside the top fraction readout */}
      <button
        type="button"
        title={widget.showFraction ? "Masquer la fraction" : "Révéler la fraction"}
        aria-label={widget.showFraction ? "Masquer la fraction" : "Révéler la fraction"}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => update({ showFraction: !widget.showFraction })}
        style={{ left: cx + 28, top: Math.max(8, tl.y + 8) }}
        className="absolute z-20 inline-flex h-7 w-7 items-center justify-center rounded-sm border border-line bg-paper/95 text-ink shadow-xs hover:bg-paper-deep"
      >
        {widget.showFraction ? <Eye size={14} /> : <EyeOff size={14} />}
      </button>

      {/* Inline color palette + rows/cols/parts steppers right underneath the figure */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{ left: cx, top: br.y + 8 }}
        className="absolute z-20 flex -translate-x-1/2 flex-col items-center gap-2 rounded-md border border-line bg-paper/95 px-3 py-2 text-xs text-ink shadow-lg backdrop-blur-xs"
      >
        <div className="flex items-center gap-1.5">
          {FRACTION_COLORS.map((hex) => {
            const on = widget.activeColor === hex;
            return (
              <button
                key={hex}
                type="button"
                onClick={() => update({ activeColor: hex })}
                className={`h-5 w-5 rounded-full border-2 transition-transform ${
                  on ? "scale-120 border-ink ring-2 ring-accent/50" : "border-ink/20 hover:scale-110"
                }`}
                style={{ background: hex }}
                aria-label={`Couleur ${hex}`}
              />
            );
          })}
          {/* White / eraser dot to uncolor parts */}
          <button
            type="button"
            title="Effacer une part (blanc)"
            aria-label="Effacer une part"
            onClick={() => update({ activeColor: "" })}
            className={`h-5 w-5 rounded-full border-2 bg-white transition-transform ${
              widget.activeColor === "" ? "scale-120 border-ink ring-2 ring-accent/50" : "border-line hover:scale-110"
            }`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {widget.shape === "rect" ? (
            <>
              <InlineStepper label="lignes" value={widget.rows} min={1} max={6} onChange={(rows) => update({ rows })} />
              <span className="text-muted">×</span>
              <InlineStepper
                label="colonnes"
                value={widget.cols}
                min={1}
                max={10}
                onChange={(cols) => update({ cols })}
              />
            </>
          ) : (
            <InlineStepper
              label="parts"
              value={widget.parts}
              min={widget.shape === "polygon" ? 3 : 2}
              max={12}
              onChange={(parts) => update({ parts })}
            />
          )}
          <span className="h-4 w-px bg-line" />
          <div className="flex items-center gap-0.5">
            {([1, 2, 3, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                title={`${n} unité${n > 1 ? "s" : ""}`}
                onClick={() => update({ count: n })}
                className={`h-6 w-6 rounded-xs text-[11px] font-semibold ${
                  widget.count === n ? "bg-accent text-on-accent" : "border border-line hover:bg-paper-deep"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function InlineStepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-muted">{label}</span>
      <button
        type="button"
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1, min, max))}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-line hover:bg-paper-deep disabled:opacity-35"
      >
        <Minus size={12} />
      </button>
      <span className="min-w-4 text-center font-semibold">{value}</span>
      <button
        type="button"
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1, min, max))}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-line hover:bg-paper-deep disabled:opacity-35"
      >
        <Plus size={12} />
      </button>
    </div>
  );
}
