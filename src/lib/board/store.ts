import { create } from "zustand";
import { clampCamera, fitCamera, parentFromWorld, uid } from "./geometry.ts";
import type { PdfCropRect } from "./pdf.ts";
import { docAt } from "./hit.ts";
import {
  defaultInstrument,
  protractorDirY,
  protractorPointAtDeg,
  squareFlipX,
  squareLegY,
  toWorld,
} from "./instruments.ts";
import {
  clearBoard,
  deleteSessionData,
  downloadSessionJson,
  formatDateFr,
  loadBoard,
  loadCalibration,
  loadLibraryIndex,
  loadSessionData,
  parseSessionJson,
  saveBoard,
  saveCalibration,
  saveLibraryIndex,
  saveSessionData,
  todayIso,
} from "./persist.ts";
import { createStarter } from "./sample.ts";
import {
  FORMAT_LABEL,
  sheetSize,
  type BoardFile,
  type Calibration,
  type Camera,
  type DocItem,
  type GridKind,
  type ImageAsset,
  type Ink,
  type InstrumentKind,
  type LibraryFolder,
  type MathWidget,
  type Orientation,
  type Page,
  type PaperKind,
  type Selection,
  type SessionMeta,
  type ShapeKind,
  type ShapeMeta,
  type TablePreset,
  type TextFont,
  type Tool,
  type ToolStyle,
} from "./types.ts";
import {
  createCurtainWidget,
  createFractionWidget,
  createNumberLineWidget,
  createPlotWidget,
  createTableWidget,
} from "./widgets.ts";

export type SquareTracePart = "base" | "side" | "right-angle";

export type PendingPdf = {
  name: string;
  data: ArrayBuffer;
  total: number;
};

type BoardState = {
  ready: boolean;
  pages: Page[];
  activeId: string;
  images: Record<string, ImageAsset>;
  tool: Tool;
  activeShape: ShapeKind;
  shapeCoding: boolean;
  shapeFill: boolean;
  dashed: boolean;
  railSide: "left" | "right";
  textFont: TextFont;
  pen: ToolStyle;
  marker: ToolStyle;
  stick: boolean;
  selection: Selection;
  inspectorOpen: boolean;
  libraryOpen: boolean;
  folders: LibraryFolder[];
  sessions: SessionMeta[];
  currentSessionId: string | null;
  fullscreen: boolean;
  past: Page[][];
  future: Page[][];
  notice: string | null;
  busy: string | null;
  pendingPdf: PendingPdf | null;
  calibrateOpen: boolean;
  calibration: Calibration | null;
  fresh: boolean;
  viewport: { w: number; h: number };
  exportTick: number;
  pdfTick: number;
  hover: string | null;

  load: () => Promise<void>;
  setTool: (tool: Tool) => void;
  setActiveShape: (shape: ShapeKind) => void;
  setShapeCoding: (on: boolean) => void;
  setShapeFill: (on: boolean) => void;
  setDashed: (on: boolean) => void;
  toggleRailSide: () => void;
  setTextFont: (font: TextFont) => void;
  toggleSelectedTextFont: () => void;
  toggleSelectedDashed: () => void;
  setColor: (color: string) => void;
  setWidth: (width: number) => void;
  setStick: (stick: boolean) => void;
  setHover: (hover: string | null) => void;
  setViewport: (viewport: { w: number; h: number }) => void;
  setCamera: (camera: Camera) => void;
  setGrid: (grid: GridKind) => void;
  setPaper: (paper: PaperKind) => void;
  setPageFormat: (format: Orientation) => void;
  toggleOrientation: () => void;
  setFullscreen: (on: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setLibraryOpen: (open: boolean) => void;

  createFolder: (name: string, parentId: string | null) => string;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => void;
  createSession: (opts: { title: string; folderId: string | null; date?: string }) => Promise<void>;
  openSession: (id: string) => Promise<void>;
  updateSessionMeta: (id: string, patch: Partial<Pick<SessionMeta, "title" | "folderId" | "date">>) => void;
  duplicateSession: (
    id: string,
    opts: { targetFolderId: string | null; title?: string; clearInk?: boolean },
  ) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  createExampleFolders: () => void;

  toggleInstrument: (kind: InstrumentKind) => void;
  flipInstrument: (id: string) => void;
  toggleProtractorDir: (id: string) => void;
  traceInstrument: (squarePart?: SquareTracePart) => void;

  addNumberLine: () => void;
  addPlot: () => void;
  addFraction: () => void;
  addTable: (preset: TablePreset) => void;
  addCurtain: () => void;
  updateWidget: (id: string, patch: Partial<MathWidget>, history?: boolean) => void;
  updateSelectedShapeMeta: (patch: Partial<ShapeMeta>) => void;

  select: (selection: Selection) => void;
  replaceActive: (page: Page, history: boolean) => void;
  clearPageInk: () => void;
  undo: () => void;
  redo: () => void;

  addPage: () => void;
  deletePage: (id: string) => void;
  renamePage: (id: string, name: string) => void;
  duplicatePage: (id: string) => void;
  switchPage: (id: string) => void;

  deleteSelection: () => void;
  duplicateSelection: () => void;
  toggleLock: () => void;
  bringForward: () => void;

  importFiles: (files: File[], pdfRange?: { from?: number; to?: number }) => Promise<void>;
  cancelPendingPdf: () => void;
  confirmPendingPdf: (pageNumbers: number[]) => Promise<void>;
  insertPdfCrop: (pageNum: number, crop: PdfCropRect, keepOpen?: boolean) => Promise<void>;
  exportSession: () => void;
  importSession: (file: File) => Promise<void>;
  requestExport: () => void;
  requestPdf: () => void;

  showNotice: (msg: string) => void;
  clearNotice: () => void;
  setCalibrateOpen: (open: boolean) => void;
  setCalibration: (calibration: Calibration | null) => void;
  newSession: () => Promise<void>;
  fit: () => void;
};

let loadOnce: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;

function snapshotOf(state: BoardState): BoardFile {
  return {
    version: 2,
    pages: state.pages,
    activeId: state.activeId,
    images: state.images,
    ui: {
      tool: state.tool,
      activeShape: state.activeShape,
      shapeCoding: state.shapeCoding,
      shapeFill: state.shapeFill,
      dashed: state.dashed,
      railSide: state.railSide,
      textFont: state.textFont,
      pen: state.pen,
      marker: state.marker,
      stick: state.stick,
    },
  };
}

function persistLibraryMeta() {
  const s = useBoard.getState();
  void saveLibraryIndex({
    folders: s.folders,
    sessions: s.sessions,
    currentSessionId: s.currentSessionId,
  }).catch(() => undefined);
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const state = useBoard.getState();
    if (!state.ready) return;
    const snap = snapshotOf(state);
    void saveBoard(snap).catch(() => {
      useBoard.getState().showNotice("Enregistrement local impossible dans cet onglet.");
    });
    if (state.currentSessionId) {
      const sid = state.currentSessionId;
      const now = Date.now();
      const updatedSessions = state.sessions.map((item) =>
        item.id === sid ? { ...item, pageCount: snap.pages.length, updatedAt: now } : item,
      );
      useBoard.setState({ sessions: updatedSessions });
      void saveSessionData(sid, snap).catch(() => undefined);
      void saveLibraryIndex({
        folders: state.folders,
        sessions: updatedSessions,
        currentSessionId: sid,
      }).catch(() => undefined);
    }
  }, 350);
}

function blankPage(
  name: string,
  orientation: Orientation = "16:9",
  paper: PaperKind = "white",
  grid: GridKind = "petits",
): Page {
  return {
    id: uid(),
    name,
    orientation,
    grid,
    paper,
    camera: { x: 12, y: 10, zoom: 0.9 },
    docs: [],
    inks: [],
    widgets: [],
    instruments: [],
  };
}

function active(state: Pick<BoardState, "pages" | "activeId">) {
  return state.pages.find((p) => p.id === state.activeId) ?? state.pages[0];
}

export function activeStyle(state: Pick<BoardState, "tool" | "pen" | "marker">): ToolStyle {
  return state.tool === "marker" ? state.marker : state.pen;
}

export const useBoard = create<BoardState>((set, get) => ({
  ready: false,
  pages: [],
  activeId: "",
  images: {},
  tool: "pen",
  activeShape: "line",
  shapeCoding: true,
  shapeFill: false,
  dashed: false,
  railSide: "left",
  textFont: "sans",
  pen: { color: "#1a2332", width: 3.5 },
  marker: { color: "#f5d742", width: 16 },
  stick: true,
  selection: null,
  inspectorOpen: false,
  libraryOpen: false,
  folders: [],
  sessions: [],
  currentSessionId: null,
  fullscreen: false,
  past: [],
  future: [],
  notice: null,
  busy: null,
  pendingPdf: null,
  calibrateOpen: false,
  calibration: null,
  fresh: false,
  viewport: { w: 1200, h: 800 },
  exportTick: 0,
  pdfTick: 0,
  hover: null,

  showNotice: (msg) => {
    if (noticeTimer) clearTimeout(noticeTimer);
    set({ notice: msg });
    noticeTimer = setTimeout(() => {
      if (get().notice === msg) set({ notice: null });
    }, 3200);
  },

  clearNotice: () => {
    if (noticeTimer) clearTimeout(noticeTimer);
    set({ notice: null });
  },

  load: () => {
    if (loadOnce) return loadOnce;
    loadOnce = (async () => {
      const lib = await loadLibraryIndex();
      let currentSessionId = lib.currentSessionId;
      let sessions = lib.sessions;
      const folders = lib.folders;

      let saved: BoardFile | null = null;
      if (currentSessionId) {
        saved = await loadSessionData(currentSessionId);
      }
      if (!saved) {
        saved = await loadBoard();
      }
      const raw = saved?.pages?.length ? saved : createStarter();
      const file = normalizeBoard(raw);

      // Ensure the active board is always tracked as a session in the library!
      if (!currentSessionId || !sessions.some((s) => s.id === currentSessionId)) {
        const sid = uid();
        const today = todayIso();
        const meta: SessionMeta = {
          id: sid,
          title: `Séance du ${formatDateFr(today)}`,
          folderId: null,
          date: today,
          updatedAt: Date.now(),
          pageCount: file.pages.length,
        };
        currentSessionId = sid;
        sessions = [meta, ...sessions];
        await saveSessionData(sid, file).catch(() => undefined);
        await saveLibraryIndex({ folders, sessions, currentSessionId }).catch(() => undefined);
      }

      set({
        ready: true,
        pages: file.pages,
        activeId: file.pages.some((p) => p.id === file.activeId) ? file.activeId : file.pages[0]!.id,
        images: file.images ?? {},
        tool: file.ui.tool === "laser" ? "pen" : file.ui.tool,
        activeShape: file.ui.activeShape,
        shapeCoding: file.ui.shapeCoding,
        shapeFill: file.ui.shapeFill,
        dashed: file.ui.dashed,
        railSide: file.ui.railSide,
        textFont: file.ui.textFont,
        pen: file.ui.pen,
        marker: file.ui.marker,
        stick: file.ui.stick,
        calibration: loadCalibration(),
        folders,
        sessions,
        currentSessionId,
        fresh: true,
      });
      if (!saved?.pages?.length) scheduleSave();
    })();
    return loadOnce;
  },

  setTool: (tool) => set({ tool, hover: null, inspectorOpen: tool === "select" ? get().inspectorOpen : false }),

  setActiveShape: (activeShape) => {
    set({ activeShape, tool: "shape", hover: null });
    scheduleSave();
  },

  setShapeCoding: (shapeCoding) => {
    set({ shapeCoding });
    scheduleSave();
  },

  setShapeFill: (shapeFill) => {
    set({ shapeFill });
    scheduleSave();
  },

  setDashed: (dashed) => {
    set({ dashed });
    scheduleSave();
  },

  toggleRailSide: () => {
    set({ railSide: get().railSide === "left" ? "right" : "left" });
    scheduleSave();
  },

  setTextFont: (textFont) => {
    set({ textFont });
    scheduleSave();
  },

  toggleSelectedTextFont: () => {
    const sel = get().selection;
    const page = active(get());
    if (!page || sel?.kind !== "ink") return;
    get().replaceActive(
      {
        ...page,
        inks: page.inks.map((i) =>
          i.id === sel.id && i.kind === "text" ? { ...i, font: i.font === "latex" ? "sans" : "latex" } : i,
        ),
      },
      true,
    );
  },

  toggleSelectedDashed: () => {
    const sel = get().selection;
    const page = active(get());
    if (!page || sel?.kind !== "ink") return;
    get().replaceActive(
      {
        ...page,
        inks: page.inks.map((i) => (i.id === sel.id ? { ...i, dashed: !i.dashed } : i)),
      },
      true,
    );
  },

  setColor: (color) => {
    if (get().tool === "marker") {
      set({ marker: { ...get().marker, color } });
    } else {
      set({ pen: { ...get().pen, color } });
      // If a shape/ink is selected, apply the chosen color directly!
      const sel = get().selection;
      const page = active(get());
      if (sel?.kind === "ink" && page) {
        const next = {
          ...page,
          inks: page.inks.map((i) => (i.id === sel.id ? { ...i, color } : i)),
        };
        get().replaceActive(next, true);
      }
    }
    scheduleSave();
  },

  setWidth: (width) => {
    if (get().tool === "marker") {
      set({ marker: { ...get().marker, width } });
    } else {
      set({ pen: { ...get().pen, width } });
    }
    scheduleSave();
  },

  setStick: (stick) => {
    set({ stick });
    scheduleSave();
  },

  setHover: (hover) => {
    if (get().hover === hover) return;
    set({ hover });
  },

  setViewport: (viewport) => set({ viewport }),

  setCamera: (camera) => {
    const page = active(get());
    if (!page) return;
    const { w, h } = get().viewport;
    const next = clampCamera(camera, w, h, page.orientation);
    set({
      pages: get().pages.map((p) => (p.id === page.id ? { ...p, camera: next } : p)),
    });
    scheduleSave();
  },

  setGrid: (grid) => {
    const page = active(get());
    if (!page) return;
    const past = [...get().past, structuredClone(get().pages)].slice(-40);
    set({
      past,
      future: [],
      pages: get().pages.map((p) => (p.id === page.id ? { ...p, grid } : p)),
    });
    scheduleSave();
  },

  setPaper: (paper) => {
    const page = active(get());
    if (!page) return;
    const past = [...get().past, structuredClone(get().pages)].slice(-40);
    // Automatically swap black ink <-> white chalk when switching to/from dark slate!
    let pen = get().pen;
    if (paper === "slate" && pen.color === "#1a2332") {
      pen = { ...pen, color: "#f6f1e7" };
    } else if (paper !== "slate" && pen.color === "#f6f1e7") {
      pen = { ...pen, color: "#1a2332" };
    }
    set({
      past,
      future: [],
      pen,
      pages: get().pages.map((p) => (p.id === page.id ? { ...p, paper } : p)),
    });
    scheduleSave();
  },

  setPageFormat: (format) => {
    const page = active(get());
    if (!page || page.orientation === format) return;
    const past = [...get().past, structuredClone(get().pages)].slice(-40);
    set({
      past,
      future: [],
      pages: get().pages.map((p) => (p.id === page.id ? { ...p, orientation: format } : p)),
    });
    get().fit();
    get().showNotice(`Format : ${FORMAT_LABEL[format]}.`);
    scheduleSave();
  },

  toggleOrientation: () => {
    const page = active(get());
    if (!page) return;
    const order: Orientation[] = ["16:9", "landscape", "portrait"];
    const next = order[(order.indexOf(page.orientation) + 1) % order.length]!;
    get().setPageFormat(next);
  },

  setFullscreen: (fullscreen) => set({ fullscreen }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setLibraryOpen: (libraryOpen) => set({ libraryOpen }),

  createFolder: (name, parentId) => {
    const trimmed = name.trim().slice(0, 48);
    if (!trimmed) return "";
    const folder: LibraryFolder = {
      id: uid(),
      name: trimmed,
      parentId,
      createdAt: Date.now(),
    };
    set({ folders: [...get().folders, folder] });
    persistLibraryMeta();
    return folder.id;
  },

  renameFolder: (id, name) => {
    const trimmed = name.trim().slice(0, 48);
    if (!trimmed) return;
    set({ folders: get().folders.map((f) => (f.id === id ? { ...f, name: trimmed } : f)) });
    persistLibraryMeta();
  },

  deleteFolder: (id) => {
    const target = get().folders.find((f) => f.id === id);
    if (!target) return;
    const parentId = target.parentId;
    // Safely reparent child folders & sessions so no lessons are ever lost!
    const folders = get()
      .folders.filter((f) => f.id !== id)
      .map((f) => (f.parentId === id ? { ...f, parentId } : f));
    const sessions = get().sessions.map((s) => (s.folderId === id ? { ...s, folderId: parentId } : s));
    set({ folders, sessions });
    persistLibraryMeta();
    get().showNotice("Dossier supprimé (les cours ont été conservés).");
  },

  createSession: async ({ title, folderId, date }) => {
    // Flush current session before switching
    const prevId = get().currentSessionId;
    if (prevId) await saveSessionData(prevId, snapshotOf(get())).catch(() => undefined);

    const starter = createStarter();
    const sid = uid();
    const d = date || todayIso();
    const cleanTitle = title.trim().slice(0, 60) || `Séance du ${formatDateFr(d)}`;
    const meta: SessionMeta = {
      id: sid,
      title: cleanTitle,
      folderId,
      date: d,
      updatedAt: Date.now(),
      pageCount: starter.pages.length,
    };
    await saveSessionData(sid, starter).catch(() => undefined);
    const sessions = [meta, ...get().sessions];
    set({
      sessions,
      currentSessionId: sid,
      pages: starter.pages,
      activeId: starter.activeId,
      images: starter.images,
      selection: null,
      inspectorOpen: false,
      libraryOpen: false,
      past: [],
      future: [],
    });
    persistLibraryMeta();
    get().fit();
    get().showNotice(`Nouvelle séance « ${cleanTitle} » prête.`);
  },

  openSession: async (id) => {
    if (id === get().currentSessionId) {
      set({ libraryOpen: false });
      return;
    }
    const prevId = get().currentSessionId;
    if (prevId) await saveSessionData(prevId, snapshotOf(get())).catch(() => undefined);

    const data = await loadSessionData(id);
    if (!data) {
      get().showNotice("Impossible de charger cette séance.");
      return;
    }
    const file = normalizeBoard(data);
    set({
      currentSessionId: id,
      pages: file.pages,
      activeId: file.activeId,
      images: file.images,
      selection: null,
      inspectorOpen: false,
      libraryOpen: false,
      past: [],
      future: [],
    });
    persistLibraryMeta();
    get().fit();
  },

  updateSessionMeta: (id, patch) => {
    set({
      sessions: get().sessions.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: Date.now() } : s)),
    });
    persistLibraryMeta();
  },

  duplicateSession: async (id, { targetFolderId, title, clearInk = false }) => {
    const sourceMeta = get().sessions.find((s) => s.id === id);
    if (!sourceMeta) return;
    const raw = id === get().currentSessionId ? snapshotOf(get()) : await loadSessionData(id);
    if (!raw) return;
    const copy = structuredClone(normalizeBoard(raw));
    if (clearInk) {
      copy.pages = copy.pages.map((p) => ({ ...p, inks: [] }));
    }
    const newId = uid();
    const today = todayIso();
    const newMeta: SessionMeta = {
      id: newId,
      title: (title?.trim() || `${sourceMeta.title}${clearInk ? " (vierge)" : " (copie)"}`).slice(0, 60),
      folderId: targetFolderId,
      date: today,
      updatedAt: Date.now(),
      pageCount: copy.pages.length,
    };
    await saveSessionData(newId, copy).catch(() => undefined);
    set({ sessions: [newMeta, ...get().sessions] });
    persistLibraryMeta();
    get().showNotice(
      clearInk ? `Séance dupliquée sans l’encre : « ${newMeta.title} ».` : `Séance dupliquée : « ${newMeta.title} ».`,
    );
  },

  deleteSession: async (id) => {
    const remaining = get().sessions.filter((s) => s.id !== id);
    await deleteSessionData(id).catch(() => undefined);
    if (id === get().currentSessionId) {
      if (remaining[0]) {
        set({ sessions: remaining, currentSessionId: null });
        await get().openSession(remaining[0].id);
      } else {
        set({ sessions: [], currentSessionId: null });
        await get().createSession({ title: `Séance du ${formatDateFr(todayIso())}`, folderId: null });
      }
    } else {
      set({ sessions: remaining });
      persistLibraryMeta();
    }
    get().showNotice("Séance supprimée.");
  },

  createExampleFolders: () => {
    const f5 = get().createFolder("5e", null);
    const f501 = get().createFolder("501", f5);
    get().createFolder("502", f5);
    get().createFolder("Ch. 1 — Enchaînements d’opérations", f501);
    get().showNotice("Dossiers 5e → 501 / 502 créés !");
  },

  toggleInstrument: (kind) => {
    const page = active(get());
    if (!page) return;
    const list = page.instruments ?? [];
    const existing = list.find((item) => item.kind === kind);
    const past = [...get().past, structuredClone(get().pages)].slice(-40);

    if (existing) {
      set({
        past,
        future: [],
        selection: get().selection?.id === existing.id ? null : get().selection,
        pages: get().pages.map((p) =>
          p.id === page.id ? { ...p, instruments: list.filter((i) => i.id !== existing.id) } : p,
        ),
      });
      scheduleSave();
      return;
    }

    const inst = { id: uid(), kind, ...defaultInstrument(kind, list.length, sheetSize(page.orientation)) };
    set({
      past,
      future: [],
      selection: { kind: "instrument", id: inst.id },
      pages: get().pages.map((p) => (p.id === page.id ? { ...p, instruments: [...list, inst] } : p)),
    });
    get().showNotice("Déplacez l’outil directement, même en mode Stylo. Double-clic pour retourner.");
    scheduleSave();
  },

  flipInstrument: (id) => {
    const page = active(get());
    if (!page) return;
    get().replaceActive(
      {
        ...page,
        instruments: (page.instruments ?? []).map((inst) =>
          inst.id === id ? { ...inst, flipped: !inst.flipped } : inst,
        ),
      },
      true,
    );
  },

  toggleProtractorDir: (id) => {
    const page = active(get());
    if (!page) return;
    get().replaceActive(
      {
        ...page,
        instruments: (page.instruments ?? []).map((inst) =>
          inst.id === id ? { ...inst, scaleDir: inst.scaleDir === "left" ? "right" : "left" } : inst,
        ),
      },
      true,
    );
  },

  traceInstrument: (squarePart = "right-angle") => {
    const page = active(get());
    const sel = get().selection;
    if (!page || sel?.kind !== "instrument") return;
    const inst = (page.instruments ?? []).find((item) => item.id === sel.id);
    if (!inst) return;
    const { color, width } = get().pen;
    const dashed = get().dashed;
    const strokeW = Math.max(2, Math.min(4.5, width));
    const inks = [...page.inks];
    const stick = get().stick;

    const pushLine = (a: { x: number; y: number }, b: { x: number; y: number }, forceSolid = false) => {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const doc = stick ? docAt(page, mid) : null;
      inks.push({
        id: uid(),
        kind: "line",
        parentId: doc?.id ?? null,
        color,
        width: strokeW,
        dashed: forceSolid ? false : dashed,
        points: [parentFromWorld(doc, a), parentFromWorld(doc, b)],
      });
    };

    if (inst.kind === "ruler") {
      const toX = inst.cursor && inst.cursor > 6 ? inst.cursor : inst.size;
      pushLine(toWorld(inst, { x: 0, y: 0 }), toWorld(inst, { x: toX, y: 0 }));
    } else if (inst.kind === "square") {
      const fx = squareFlipX(inst);
      const ly = -squareLegY(inst);
      const O = toWorld(inst, { x: 0, y: 0 });
      const A = toWorld(inst, { x: fx * inst.size, y: 0 });
      const B = toWorld(inst, { x: 0, y: ly });
      if (squarePart === "base" || squarePart === "right-angle") pushLine(O, A);
      if (squarePart === "side" || squarePart === "right-angle") pushLine(O, B);
      if (squarePart === "right-angle") {
        // Code the right angle with a neat little solid square!
        const s = 16;
        const P1 = toWorld(inst, { x: fx * s, y: 0 });
        const P2 = toWorld(inst, { x: fx * s, y: -s });
        const P3 = toWorld(inst, { x: 0, y: -s });
        pushLine(P1, P2, true);
        pushLine(P2, P3, true);
      }
    } else if (inst.kind === "protractor") {
      const deg = Math.round(inst.armAngle ?? 50);
      const O = toWorld(inst, { x: 0, y: 0 });
      const baseEnd = toWorld(inst, protractorPointAtDeg(inst, 0, inst.size));
      const armEnd = toWorld(inst, protractorPointAtDeg(inst, deg, inst.size));
      pushLine(O, baseEnd);
      pushLine(O, armEnd);
      const doc = stick ? docAt(page, O) : null;
      const localO = parentFromWorld(doc, O);
      const startA = Math.atan2(baseEnd.y - O.y, baseEnd.x - O.x);
      const endA = Math.atan2(armEnd.y - O.y, armEnd.x - O.x);
      let diff = endA - startA;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      inks.push({
        id: uid(),
        kind: "arc",
        parentId: doc?.id ?? null,
        color,
        width: Math.max(1.6, strokeW * 0.75),
        dashed: false,
        points: [localO],
        arc: {
          cx: localO.x,
          cy: localO.y,
          r: 34,
          startAngle: startA,
          endAngle: startA + diff,
          ccw: diff < 0,
          label: `${deg}°`,
        },
      });
      void protractorDirY;
    } else if (inst.kind === "compass") {
      const center = { x: inst.x, y: inst.y };
      const doc = stick ? docAt(page, center) : null;
      const localC = parentFromWorld(doc, center);
      inks.push({
        id: uid(),
        kind: "arc",
        parentId: doc?.id ?? null,
        color,
        width: strokeW,
        dashed,
        points: [localC],
        arc: {
          cx: localC.x,
          cy: localC.y,
          r: inst.size,
          startAngle: 0,
          endAngle: Math.PI * 2,
        },
      });
    }
    get().replaceActive({ ...page, inks }, true);
  },

  addNumberLine: () => {
    const page = active(get());
    if (!page) return;
    const sheet = sheetSize(page.orientation);
    const w = createNumberLineWidget(Math.round((sheet.w - 660) / 2), 140 + (page.widgets.length % 4) * 32);
    get().replaceActive({ ...page, widgets: [...page.widgets, w] }, true);
    set({ tool: "select", selection: { kind: "widget", id: w.id }, inspectorOpen: true });
  },

  addPlot: () => {
    const page = active(get());
    if (!page) return;
    const sheet = sheetSize(page.orientation);
    const w = createPlotWidget(Math.round((sheet.w - 580) / 2), 110);
    get().replaceActive({ ...page, widgets: [...page.widgets, w] }, true);
    set({ tool: "select", selection: { kind: "widget", id: w.id }, inspectorOpen: true });
  },

  addFraction: () => {
    const page = active(get());
    if (!page) return;
    const sheet = sheetSize(page.orientation);
    const w = createFractionWidget(Math.round((sheet.w - 440) / 2), 160);
    get().replaceActive({ ...page, widgets: [...page.widgets, w] }, true);
    set({ tool: "select", selection: { kind: "widget", id: w.id }, inspectorOpen: false });
    get().showNotice("Cliquez sur les parts pour les colorier, utilisez la barre dessous pour régler.");
  },

  addTable: (preset) => {
    const page = active(get());
    if (!page) return;
    const sheet = sheetSize(page.orientation);
    const base = createTableWidget(preset);
    const w = { ...base, x: Math.max(24, Math.round((sheet.w - base.w) / 2)), y: 150 };
    get().replaceActive({ ...page, widgets: [...page.widgets, w] }, true);
    set({ tool: "select", selection: { kind: "widget", id: w.id }, inspectorOpen: preset === "free" || preset === "pythagoras" });
  },

  addCurtain: () => {
    const page = active(get());
    if (!page) return;
    const sheet = sheetSize(page.orientation);
    const w = createCurtainWidget(Math.round((sheet.w - 640) / 2), Math.round(sheet.h * 0.42));
    get().replaceActive({ ...page, widgets: [...page.widgets, w] }, true);
    set({ tool: "select", selection: { kind: "widget", id: w.id }, inspectorOpen: false });
    get().showNotice("Glissez le cache vers le bas pour dévoiler le corrigé.");
  },

  updateWidget: (id, patch, history = true) => {
    const page = active(get());
    if (!page) return;
    const nextWidgets = page.widgets.map((w) => (w.id === id ? ({ ...w, ...patch } as MathWidget) : w));
    get().replaceActive({ ...page, widgets: nextWidgets }, history);
  },

  updateSelectedShapeMeta: (patch) => {
    const sel = get().selection;
    const page = active(get());
    if (!page || sel?.kind !== "ink") return;
    const nextInks = page.inks.map((ink) =>
      ink.id === sel.id ? { ...ink, shape: { ...(ink.shape ?? {}), ...patch } } : ink,
    );
    get().replaceActive({ ...page, inks: nextInks }, true);
  },

  select: (selection) => set({ selection, inspectorOpen: selection ? get().inspectorOpen : false }),

  replaceActive: (page, history) => {
    const past = history ? [...get().past, structuredClone(get().pages)].slice(-40) : get().past;
    set({
      past,
      future: history ? [] : get().future,
      pages: get().pages.map((p) => (p.id === page.id ? page : p)),
    });
    scheduleSave();
  },

  clearPageInk: () => {
    const page = active(get());
    if (!page || page.inks.length === 0) return;
    get().replaceActive({ ...page, inks: [] }, true);
    set({ selection: null });
    get().showNotice("Encre effacée (Ctrl+Z pour annuler).");
  },

  undo: () => {
    const { past, future, pages } = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    const cameras = new Map(pages.map((p) => [p.id, p.camera]));
    const merged = prev.map((p) => (cameras.has(p.id) ? { ...p, camera: cameras.get(p.id)! } : p));
    const activeId = merged.some((p) => p.id === get().activeId) ? get().activeId : (merged[0]?.id ?? "");
    set({
      pages: merged,
      activeId,
      past: past.slice(0, -1),
      future: [...future, structuredClone(pages)].slice(-40),
      selection: null,
      inspectorOpen: false,
    });
    scheduleSave();
  },

  redo: () => {
    const { past, future, pages } = get();
    const next = future[future.length - 1];
    if (!next) return;
    const cameras = new Map(pages.map((p) => [p.id, p.camera]));
    const merged = next.map((p) => (cameras.has(p.id) ? { ...p, camera: cameras.get(p.id)! } : p));
    const activeId = merged.some((p) => p.id === get().activeId) ? get().activeId : (merged[0]?.id ?? "");
    set({
      pages: merged,
      activeId,
      future: future.slice(0, -1),
      past: [...past, structuredClone(pages)].slice(-40),
      selection: null,
      inspectorOpen: false,
    });
    scheduleSave();
  },

  addPage: () => {
    const cur = active(get());
    const page = blankPage(
      `Feuille ${get().pages.length + 1}`,
      cur?.orientation ?? "portrait",
      cur?.paper ?? "white",
      cur?.grid ?? "petits",
    );
    set({
      past: [...get().past, structuredClone(get().pages)].slice(-40),
      future: [],
      pages: [...get().pages, page],
      activeId: page.id,
      selection: null,
      inspectorOpen: false,
    });
    get().fit();
    scheduleSave();
  },

  deletePage: (id) => {
    const pages = get().pages;
    if (pages.length <= 1) {
      get().showNotice("Gardez au moins une feuille.");
      return;
    }
    const next = pages.filter((p) => p.id !== id);
    set({
      past: [...get().past, structuredClone(pages)].slice(-40),
      future: [],
      pages: next,
      activeId: get().activeId === id ? next[0]!.id : get().activeId,
      selection: null,
      inspectorOpen: false,
    });
    scheduleSave();
  },

  renamePage: (id, name) => {
    const trimmed = name.trim().slice(0, 42);
    if (!trimmed) return;
    set({
      pages: get().pages.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
    });
    scheduleSave();
  },

  duplicatePage: (id) => {
    const source = get().pages.find((p) => p.id === id);
    if (!source) return;
    const copy: Page = structuredClone(source);
    copy.id = uid();
    copy.name = `${source.name} (copie)`.slice(0, 42);
    const docMap = new Map<string, string>();
    copy.docs = copy.docs.map((d) => {
      const nextId = uid();
      docMap.set(d.id, nextId);
      return { ...d, id: nextId };
    });
    copy.inks = copy.inks.map((ink) => ({
      ...ink,
      id: uid(),
      parentId: ink.parentId ? (docMap.get(ink.parentId) ?? null) : null,
    }));
    copy.widgets = (copy.widgets ?? []).map((w) => ({ ...w, id: uid() }));
    copy.instruments = (copy.instruments ?? []).map((inst) => ({ ...inst, id: uid() }));
    const index = get().pages.findIndex((p) => p.id === id);
    const pages = get().pages.slice();
    pages.splice(index + 1, 0, copy);
    set({
      past: [...get().past, structuredClone(get().pages)].slice(-40),
      future: [],
      pages,
      activeId: copy.id,
      selection: null,
      inspectorOpen: false,
    });
    scheduleSave();
  },

  switchPage: (id) => {
    set({ activeId: id, selection: null, hover: null, inspectorOpen: false });
    get().fit();
  },

  deleteSelection: () => {
    const sel = get().selection;
    const page = active(get());
    if (!sel || !page) return;
    const next: Page =
      sel.kind === "doc"
        ? {
            ...page,
            docs: page.docs.filter((d) => d.id !== sel.id),
            inks: page.inks.filter((ink) => ink.parentId !== sel.id),
          }
        : sel.kind === "instrument"
          ? { ...page, instruments: (page.instruments ?? []).filter((inst) => inst.id !== sel.id) }
          : sel.kind === "widget"
            ? { ...page, widgets: (page.widgets ?? []).filter((w) => w.id !== sel.id) }
            : { ...page, inks: page.inks.filter((ink) => ink.id !== sel.id) };
    get().replaceActive(next, true);
    set({ selection: null, inspectorOpen: false });
  },

  duplicateSelection: () => {
    const sel = get().selection;
    const page = active(get());
    if (!sel || !page) return;
    if (sel.kind === "doc") {
      const doc = page.docs.find((d) => d.id === sel.id);
      if (!doc) return;
      const nextDoc: DocItem = { ...doc, id: uid(), x: doc.x + 24, y: doc.y + 24, locked: false };
      const clones = page.inks
        .filter((ink) => ink.parentId === doc.id)
        .map((ink) => ({ ...structuredClone(ink), id: uid(), parentId: nextDoc.id }));
      get().replaceActive({ ...page, docs: [...page.docs, nextDoc], inks: [...page.inks, ...clones] }, true);
      set({ selection: { kind: "doc", id: nextDoc.id } });
      return;
    }
    if (sel.kind === "widget") {
      const w = page.widgets.find((item) => item.id === sel.id);
      if (!w) return;
      const copy = { ...structuredClone(w), id: uid(), x: w.x + 24, y: w.y + 24, locked: false };
      get().replaceActive({ ...page, widgets: [...page.widgets, copy] }, true);
      set({ selection: { kind: "widget", id: copy.id } });
      return;
    }
    if (sel.kind === "instrument") {
      const inst = (page.instruments ?? []).find((item) => item.id === sel.id);
      if (!inst) return;
      const copy = { ...inst, id: uid(), x: inst.x + 26, y: inst.y + 26 };
      get().replaceActive({ ...page, instruments: [...(page.instruments ?? []), copy] }, true);
      set({ selection: { kind: "instrument", id: copy.id } });
      return;
    }
    const ink = page.inks.find((item) => item.id === sel.id);
    if (!ink) return;
    const copy = structuredClone(ink);
    copy.id = uid();
    copy.points = copy.points.map((p) => ({ x: p.x + 18, y: p.y + 18 }));
    if (copy.arc) {
      copy.arc.cx += 18;
      copy.arc.cy += 18;
    }
    get().replaceActive({ ...page, inks: [...page.inks, copy] }, true);
    set({ selection: { kind: "ink", id: copy.id } });
  },

  toggleLock: () => {
    const sel = get().selection;
    const page = active(get());
    if (!sel || !page) return;
    if (sel.kind === "doc") {
      get().replaceActive(
        { ...page, docs: page.docs.map((d) => (d.id === sel.id ? { ...d, locked: !d.locked } : d)) },
        true,
      );
    } else if (sel.kind === "widget") {
      get().replaceActive(
        { ...page, widgets: page.widgets.map((w) => (w.id === sel.id ? { ...w, locked: !w.locked } : w)) },
        true,
      );
    }
  },

  bringForward: () => {
    const sel = get().selection;
    const page = active(get());
    if (!sel || !page) return;
    if (sel.kind === "doc") {
      const doc = page.docs.find((d) => d.id === sel.id);
      if (!doc) return;
      get().replaceActive({ ...page, docs: [...page.docs.filter((d) => d.id !== doc.id), doc] }, true);
    } else if (sel.kind === "widget") {
      const w = page.widgets.find((item) => item.id === sel.id);
      if (!w) return;
      get().replaceActive({ ...page, widgets: [...page.widgets.filter((item) => item.id !== w.id), w] }, true);
    }
  },

  cancelPendingPdf: () => set({ pendingPdf: null }),

  confirmPendingPdf: async (pageNumbers) => {
    const pending = get().pendingPdf;
    if (!pending) return;
    const picked = [...new Set(pageNumbers)]
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= pending.total)
      .sort((a, b) => a - b);
    if (!picked.length) {
      get().showNotice("Sélectionnez au moins une page.");
      return;
    }
    set({ pendingPdf: null, busy: `Import de ${picked.length} page${picked.length > 1 ? "s" : ""}…` });
    try {
      const page = active(get());
      if (!page) return;
      const { rasterizePdfPages } = await import("./pdf.ts");
      const raster = await rasterizePdfPages(pending.data, picked);
      const baseName = pending.name.replace(/\.pdf$/i, "");
      const batch = raster.pages.map((shot) => {
        const asset: ImageAsset = {
          id: uid(),
          name: baseName,
          src: shot.src,
          natW: shot.w,
          natH: shot.h,
        };
        const orient: Orientation = shot.w > shot.h * 1.1 ? "landscape" : "portrait";
        const targetSheet = sheetSize(orient);
        const frame = frameOnSheet(shot.w, shot.h, targetSheet.w, targetSheet.h, 16);
        const doc: DocItem = {
          id: uid(),
          imageId: asset.id,
          name: raster.total > 1 ? `${asset.name} · p.${shot.pageNum}` : asset.name,
          x: frame.x,
          y: frame.y,
          w: frame.w,
          h: frame.h,
          baseW: frame.w,
          baseH: frame.h,
          locked: true,
        };
        return { name: doc.name, asset, doc, orientation: orient };
      });

      const images = { ...get().images };
      for (const item of batch) images[item.asset.id] = item.asset;

      let pages = get().pages.slice();
      let activeId = get().activeId;
      const created = batch.map((item) => {
        const p = blankPage(item.name.slice(0, 42), item.orientation, "white", "blank");
        p.docs = [item.doc];
        return p;
      });
      const index = pages.findIndex((p) => p.id === page.id);
      const empty = page.docs.length === 0 && page.inks.length === 0 && page.widgets.length === 0;
      if (empty && created[0]) {
        created[0].id = page.id;
        pages = pages.map((p) => (p.id === page.id ? created[0]! : p));
        pages.splice(index + 1, 0, ...created.slice(1));
        activeId = page.id;
      } else {
        pages.splice(index + 1, 0, ...created);
        activeId = created[0]?.id ?? activeId;
      }

      set({
        images,
        pages,
        activeId,
        past: [...get().past, structuredClone(get().pages)].slice(-40),
        future: [],
        selection: null,
        tool: "pen",
      });
      get().fit();
      get().showNotice(
        `${created.length} page${created.length > 1 ? "s" : ""} PDF insérée${created.length > 1 ? "s" : ""} (verrouillée en fond).`,
      );
      scheduleSave();
    } catch {
      get().showNotice("Impossible d’importer les pages sélectionnées.");
    } finally {
      set({ busy: null });
    }
  },

  insertPdfCrop: async (pageNum, crop, keepOpen = false) => {
    const pending = get().pendingPdf;
    if (!pending) return;
    set({ busy: `Découpe de l’extrait (p.${pageNum})…` });
    try {
      const page = active(get());
      if (!page) return;
      const { rasterizePdfCrop } = await import("./pdf.ts");
      const shot = await rasterizePdfCrop(pending.data, pageNum, crop);
      const baseName = pending.name.replace(/\.pdf$/i, "");
      const asset: ImageAsset = {
        id: uid(),
        name: `${baseName} · extrait p.${shot.pageNum}`,
        src: shot.src,
        natW: shot.w,
        natH: shot.h,
      };
      const sheet = sheetSize(page.orientation);
      // Fit nicely inside the current sheet without absurd upscaling of tiny excerpts
      const maxW = sheet.w - 96;
      const maxH = sheet.h - 96;
      const scale = Math.min(maxW / shot.w, maxH / shot.h, 0.85);
      const w = Math.max(120, Math.round(shot.w * scale));
      const h = Math.max(60, Math.round(shot.h * scale));
      // Slight cascade offset if inserting multiple excerpts on the same sheet
      const offset = (page.docs.length % 5) * 28;
      const x = Math.max(24, Math.min(sheet.w - w - 24, Math.round((sheet.w - w) / 2) + offset));
      const y = Math.max(24, Math.min(sheet.h - h - 24, Math.round((sheet.h - h) / 2) + offset));

      const doc: DocItem = {
        id: uid(),
        imageId: asset.id,
        name: asset.name,
        x,
        y,
        w,
        h,
        baseW: w,
        baseH: h,
        locked: false,
      };

      const images = { ...get().images, [asset.id]: asset };
      const pages = get().pages.map((p) => (p.id === page.id ? { ...p, docs: [...p.docs, doc] } : p));

      set({
        images,
        pages,
        pendingPdf: keepOpen ? pending : null,
        past: [...get().past, structuredClone(get().pages)].slice(-40),
        future: [],
        selection: { kind: "doc", id: doc.id },
        tool: keepOpen ? get().tool : "select",
      });
      get().showNotice(
        keepOpen
          ? `Extrait (p.${shot.pageNum}) ajouté sur la feuille — vous pouvez en découper un autre.`
          : `Extrait (p.${shot.pageNum}) posé sur la feuille. Déplacez-le ou passez au Stylo.`,
      );
      scheduleSave();
    } catch {
      get().showNotice("Impossible de recadrer cet extrait PDF.");
    } finally {
      set({ busy: null });
    }
  },

  importFiles: async (files, pdfRange) => {
    const list = files.filter(Boolean);
    if (!list.length) return;
    set({ busy: "Import en cours…" });
    try {
      const page = active(get());
      if (!page) return;
      const sheet = sheetSize(page.orientation);
      const additions: { doc: DocItem; asset: ImageAsset }[] = [];
      const pdfPages: { name: string; asset: ImageAsset; doc: DocItem; orientation: Orientation }[][] = [];
      let pendingMultiPdf: PendingPdf | null = null;
      let pdfNote = "";

      for (const file of list) {
        if (file.name.toLowerCase().endsWith(".json") || file.name.toLowerCase().endsWith(".ardoise")) {
          await get().importSession(file);
          return;
        }
        if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
          const { getPdfPageCount, rasterizePdf } = await import("./pdf.ts");
          const buf = await file.arrayBuffer();
          const total = await getPdfPageCount(buf);
          // Always open visual PDF picker (even for 1-page PDFs) so the teacher can either insert full page(s) OR crop an excerpt!
          if (!pdfRange && total >= 1 && !pendingMultiPdf) {
            pendingMultiPdf = { name: file.name, data: buf, total };
            continue;
          }
          const raster = await rasterizePdf(buf, pdfRange ?? { from: 1, to: 1 });
          if (raster.total > raster.pages.length) {
            pdfNote = `${raster.pages.length} pages importées sur ${raster.total}.`;
          }
          const batch = raster.pages.map((shot) => {
            const asset: ImageAsset = {
              id: uid(),
              name: file.name.replace(/\.pdf$/i, ""),
              src: shot.src,
              natW: shot.w,
              natH: shot.h,
            };
            const orient: Orientation = shot.w > shot.h * 1.1 ? "landscape" : "portrait";
            const targetSheet = sheetSize(orient);
            const frame = frameOnSheet(shot.w, shot.h, targetSheet.w, targetSheet.h, 16);
            const doc: DocItem = {
              id: uid(),
              imageId: asset.id,
              name: raster.total > 1 ? `${asset.name} · p.${shot.pageNum}` : asset.name,
              x: frame.x,
              y: frame.y,
              w: frame.w,
              h: frame.h,
              baseW: frame.w,
              baseH: frame.h,
              // Auto-lock PDF sheets so the teacher can write immediately without sliding the worksheet!
              locked: true,
            };
            return { name: doc.name, asset, doc, orientation: orient };
          });
          pdfPages.push(batch);
          continue;
        }
        if (!file.type.startsWith("image/")) {
          get().showNotice("Formats acceptés : image, PDF ou séance .ardoise.json.");
          continue;
        }
        const src = await readDataUrl(file);
        const size = await measureImage(src);
        const asset: ImageAsset = {
          id: uid(),
          name: file.name.replace(/\.[^.]+$/, "") || "Capture",
          src,
          natW: size.w,
          natH: size.h,
        };
        const frame = frameOnSheet(size.w, size.h, sheet.w, sheet.h, 36);
        const doc: DocItem = {
          id: uid(),
          imageId: asset.id,
          name: asset.name,
          x: frame.x,
          y: frame.y,
          w: frame.w,
          h: frame.h,
          baseW: frame.w,
          baseH: frame.h,
          locked: false,
        };
        additions.push({ doc, asset });
      }

      if (additions.length || pdfPages.length) {
        const images = { ...get().images };
        for (const item of additions) images[item.asset.id] = item.asset;
        for (const batch of pdfPages) for (const item of batch) images[item.asset.id] = item.asset;

        let pages = get().pages.slice();
        let activeId = get().activeId;
        if (additions.length) {
          pages = pages.map((p) =>
            p.id === page.id ? { ...p, docs: [...p.docs, ...additions.map((item) => item.doc)] } : p,
          );
        }
        if (pdfPages.length) {
          const created = pdfPages.flat().map((item) => {
            const p = blankPage(item.name.slice(0, 42), item.orientation, "white", "blank");
            p.docs = [item.doc];
            return p;
          });
          const index = pages.findIndex((p) => p.id === page.id);
          const empty =
            page.docs.length === 0 && page.inks.length === 0 && page.widgets.length === 0 && additions.length === 0;
          if (empty && created[0]) {
            created[0].id = page.id;
            pages = pages.map((p) => (p.id === page.id ? created[0]! : p));
            pages.splice(index + 1, 0, ...created.slice(1));
            activeId = page.id;
          } else {
            pages.splice(index + 1, 0, ...created);
            activeId = created[0]?.id ?? activeId;
          }
        }
        set({
          images,
          pages,
          activeId,
          past: [...get().past, structuredClone(get().pages)].slice(-40),
          future: [],
          selection: additions[0] ? { kind: "doc", id: additions[0].doc.id } : null,
          tool: pdfPages.length ? "pen" : "select",
        });
        if (pdfPages.length) {
          get().fit();
          get().showNotice(pdfNote || "PDF verrouillé en fond — vous pouvez écrire directement dessus.");
        } else if (additions.length) {
          get().showNotice("Image posée sur la feuille.");
        }
        scheduleSave();
      }

      if (pendingMultiPdf) {
        set({ pendingPdf: pendingMultiPdf });
      }
    } catch {
      get().showNotice("Impossible de lire ce fichier.");
    } finally {
      set({ busy: null });
    }
  },

  exportSession: () => {
    const file = snapshotOf(get());
    const first = active(get())?.name ?? "seance";
    const slug = first
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();
    downloadSessionJson(file, `${slug || "seance"}.ardoise.json`);
    get().showNotice("Séance enregistrée en fichier .ardoise.json.");
  },

  importSession: async (file) => {
    const parsed = normalizeBoard(await parseSessionJson(file));
    set({
      pages: parsed.pages,
      activeId: parsed.activeId,
      images: parsed.images,
      selection: null,
      inspectorOpen: false,
      past: [...get().past, structuredClone(get().pages)].slice(-40),
      future: [],
    });
    get().fit();
    get().showNotice(`Séance chargée (${parsed.pages.length} feuille${parsed.pages.length > 1 ? "s" : ""}).`);
    scheduleSave();
  },

  requestExport: () => set((s) => ({ exportTick: s.exportTick + 1 })),
  requestPdf: () => set((s) => ({ pdfTick: s.pdfTick + 1 })),

  setCalibrateOpen: (calibrateOpen) => set({ calibrateOpen }),
  setCalibration: (calibration) => {
    saveCalibration(calibration);
    set({ calibration });
  },

  newSession: async () => {
    await clearBoard().catch(() => undefined);
    const file = createStarter();
    set({
      pages: file.pages,
      activeId: file.activeId,
      images: file.images,
      tool: file.ui.tool,
      activeShape: file.ui.activeShape,
      shapeCoding: file.ui.shapeCoding,
      shapeFill: file.ui.shapeFill,
      pen: file.ui.pen,
      marker: file.ui.marker,
      stick: file.ui.stick,
      selection: null,
      inspectorOpen: false,
      past: [],
      future: [],
      fresh: true,
    });
    get().fit();
    scheduleSave();
  },

  fit: () => {
    const page = active(get());
    if (!page) return;
    const { w, h } = get().viewport;
    if (w < 20 || h < 20) return;
    const sheet = sheetSize(page.orientation);
    get().setCamera(fitCamera({ x: 0, y: 0, w: sheet.w, h: sheet.h }, w, h, 10));
  },
}));

function frameOnSheet(w: number, h: number, sheetW: number, sheetH: number, margin: number) {
  const scale = Math.min(1, (sheetW - margin * 2) / Math.max(w, 1), (sheetH - margin * 2) / Math.max(h, 1));
  const fw = w * scale;
  const fh = h * scale;
  return { x: (sheetW - fw) / 2, y: margin, w: fw, h: fh };
}

function normalizeBoard(file: BoardFile): BoardFile {
  const pages = (file.pages ?? []).map((p) => ({
    ...p,
    orientation: p.orientation ?? "16:9",
    paper: p.paper ?? "white",
    grid: p.grid ?? "petits",
    docs: p.docs ?? [],
    inks: p.inks ?? [],
    widgets: p.widgets ?? [],
    instruments: p.instruments ?? [],
  }));
  const next = pages.length ? pages : createStarter().pages;
  const used = new Set(next.flatMap((p) => p.docs.map((d) => d.imageId)));
  const images = Object.fromEntries(Object.entries(file.images ?? {}).filter(([id]) => used.has(id)));
  const starter = createStarter();
  return {
    version: 2,
    images,
    pages: next,
    activeId: next.some((p) => p.id === file.activeId) ? file.activeId : next[0]!.id,
    ui: {
      tool: file.ui?.tool ?? starter.ui.tool,
      activeShape: file.ui?.activeShape ?? starter.ui.activeShape,
      shapeCoding: file.ui?.shapeCoding ?? true,
      shapeFill: file.ui?.shapeFill ?? false,
      dashed: file.ui?.dashed ?? false,
      railSide: file.ui?.railSide ?? "left",
      textFont: file.ui?.textFont ?? "sans",
      pen: file.ui?.pen ?? starter.ui.pen,
      marker: file.ui?.marker ?? starter.ui.marker,
      stick: file.ui?.stick ?? true,
    },
  };
}

function readDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function measureImage(src: string) {
  return new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 1000 });
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

export function currentPage(state: Pick<BoardState, "pages" | "activeId">) {
  return active(state);
}
