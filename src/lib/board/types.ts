export type Vec = { x: number; y: number };

export type Camera = { x: number; y: number; zoom: number };

export type GridKind = "blank" | "petits" | "gros" | "seyes" | "points" | "milli";

export type PaperKind = "white" | "yellow" | "blue" | "green" | "pink" | "slate";

export type Orientation = "16:9" | "landscape" | "portrait";

export type LibraryFolder = {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
};

export type SessionMeta = {
  id: string;
  title: string;
  folderId: string | null;
  date: string; // YYYY-MM-DD
  updatedAt: number;
  pageCount: number;
};

export type Tool =
  | "select"
  | "pan"
  | "pen"
  | "marker"
  | "eraser"
  | "shape"
  | "text"
  | "laser";

export type ShapeKind =
  | "line"
  | "arrow"
  | "rect"
  | "square"
  | "ellipse"
  | "triangle"
  | "tri-right"
  | "tri-iso"
  | "tri-equi"
  | "rhombus"
  | "parallelogram"
  | "trapezoid";

export type InkKind = "stroke" | "marker" | "arc" | "text" | ShapeKind;

export type ShapeMeta = {
  rot?: number;
  fillColor?: string | null;
  fillOpacity?: number;
  showLabels?: boolean;
  labels?: string[];
  showCoding?: boolean;
  showDiagonals?: boolean;
  showRadius?: boolean;
  showHeights?: boolean;
  showMedians?: boolean;
  showBisectors?: boolean;
  showPerpBisectors?: boolean;
};

export type ArcMeta = {
  cx: number;
  cy: number;
  r: number;
  startAngle: number;
  endAngle: number;
  ccw?: boolean;
  label?: string;
};

export type ImageAsset = {
  id: string;
  name: string;
  src: string;
  natW: number;
  natH: number;
};

export type DocItem = {
  id: string;
  imageId: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  baseW: number;
  baseH: number;
  locked: boolean;
};

export type TextFont = "sans" | "latex";

export type Ink = {
  id: string;
  kind: InkKind;
  parentId: string | null;
  color: string;
  width: number;
  dashed?: boolean;
  font?: TextFont;
  points: Vec[];
  text?: string;
  shape?: ShapeMeta;
  arc?: ArcMeta;
};

export type InstrumentKind = "ruler" | "square" | "compass" | "protractor";

export type Instrument = {
  id: string;
  kind: InstrumentKind;
  x: number;
  y: number;
  rot: number;
  size: number;
  flipped?: boolean;
  /** Distance from 0 along the ruler for the red measurement cursor (px). */
  cursor?: number;
  /** Protractor measuring arm angle in degrees [0..180]. */
  armAngle?: number;
  /** Which side of the protractor holds 0° ("right" = standard counterclockwise, "left" = clockwise). */
  scaleDir?: "right" | "left";
};

export type NumberLineWidget = {
  id: string;
  kind: "numberline";
  x: number;
  y: number;
  w: number;
  h: number;
  ray: boolean;
  start: number;
  end: number;
  step: number;
  subdiv: number;
  valueMode: "all" | "integers" | "none";
  labelFormat: "mixed" | "fraction" | "decimal";
  diffTicks: boolean;
  transparent: boolean;
  locked?: boolean;
};

export type PlotWidget = {
  id: string;
  kind: "plot";
  x: number;
  y: number;
  w: number;
  h: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  orthonormal: boolean;
  showGrid: boolean;
  showNumbers: boolean;
  showOrigin: boolean;
  showUnits: boolean;
  showIntegerPoints: boolean;
  xLabel: string;
  yLabel: string;
  transparent: boolean;
  exprs: [string, string, string];
  locked?: boolean;
};

export type FractionWidget = {
  id: string;
  kind: "fraction";
  x: number;
  y: number;
  w: number;
  h: number;
  shape: "rect" | "disk" | "polygon";
  rows: number;
  cols: number;
  parts: number;
  count: number;
  fills: Record<string, string>;
  activeColor: string;
  showFraction: boolean;
  transparent: boolean;
  locked?: boolean;
};

export type TablePreset =
  | "free"
  | "conv-length"
  | "conv-area"
  | "conv-volume"
  | "conv-capacity"
  | "conv-mass"
  | "num-int"
  | "num-dec"
  | "pythagoras";

export type TableWidget = {
  id: string;
  kind: "table";
  x: number;
  y: number;
  w: number;
  h: number;
  preset: TablePreset;
  rows: number;
  cols: number;
  pythMax: 10 | 12 | 15;
  showProducts: boolean;
  transparent: boolean;
  locked?: boolean;
};

export type CurtainWidget = {
  id: string;
  kind: "curtain";
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  locked?: boolean;
};

export type MathWidget =
  | NumberLineWidget
  | PlotWidget
  | FractionWidget
  | TableWidget
  | CurtainWidget;

export type Page = {
  id: string;
  name: string;
  orientation: Orientation;
  grid: GridKind;
  paper: PaperKind;
  camera: Camera;
  docs: DocItem[];
  inks: Ink[];
  widgets: MathWidget[];
  instruments: Instrument[];
};

export type ToolStyle = {
  color: string;
  width: number;
};

export type BoardFile = {
  version: 2;
  pages: Page[];
  activeId: string;
  images: Record<string, ImageAsset>;
  ui: {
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
  };
};

export type Selection =
  | { kind: "doc" | "ink" | "instrument" | "widget"; id: string }
  | null;

export type CalSample = { raw: Vec; expected: Vec };

export type Calibration = {
  samples: CalSample[];
  vw: number;
  vh: number;
};

export const PEN_COLORS = [
  { id: "black", label: "Encre noire", value: "#1a2332" },
  { id: "chalk", label: "Craie blanche", value: "#f6f1e7" },
  { id: "red", label: "Rouge", value: "#c23b2e" },
  { id: "blue", label: "Bleu", value: "#1d4e89" },
  { id: "green", label: "Vert", value: "#1f7a4d" },
  { id: "orange", label: "Orange", value: "#d97706" },
  { id: "violet", label: "Violet", value: "#6b46a3" },
  { id: "yellow", label: "Jaune fluo", value: "#f5d742" },
] as const;

export const FRACTION_COLORS = [
  "#c23b2e",
  "#7c3aed",
  "#db2777",
  "#1a2332",
  "#d97706",
  "#15803d",
  "#22c55e",
  "#64748b",
  "#eab308",
  "#1d4e89",
  "#0ea5e9",
] as const;

export const PEN_WIDTHS = [2, 3.5, 6, 10] as const;
export const MARKER_WIDTHS = [10, 16, 24] as const;

export const GRID_LABEL: Record<GridKind, string> = {
  blank: "Aucun",
  petits: "Petits carreaux",
  gros: "Gros carreaux",
  seyes: "Seyès",
  points: "Pointillés",
  milli: "Papier millimétré",
};

export const PAPER_LABEL: Record<PaperKind, string> = {
  white: "Blanc Bristol",
  yellow: "Jaune pâle",
  blue: "Bleu doux",
  green: "Vert d’eau",
  pink: "Rose pâle",
  slate: "Ardoise sombre",
};

export const PAPER_HEX: Record<PaperKind, string> = {
  white: "#f4f0e6",
  yellow: "#f6efc2",
  blue: "#e5f0f8",
  green: "#e3f3ea",
  pink: "#f8e6e8",
  slate: "#232a36",
};

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  line: "Segment",
  arrow: "Flèche",
  rect: "Rectangle",
  square: "Carré",
  ellipse: "Cercle",
  triangle: "Triangle quelconque",
  "tri-right": "Triangle rectangle",
  "tri-iso": "Triangle isocèle",
  "tri-equi": "Triangle équilatéral",
  rhombus: "Losange",
  parallelogram: "Parallélogramme",
  trapezoid: "Trapèze",
};

export function isShapeKind(kind: InkKind): kind is ShapeKind {
  return kind !== "stroke" && kind !== "marker" && kind !== "arc" && kind !== "text";
}

export function isPolygonShape(kind: InkKind): boolean {
  return (
    kind === "rect" ||
    kind === "square" ||
    kind === "triangle" ||
    kind === "tri-right" ||
    kind === "tri-iso" ||
    kind === "tri-equi" ||
    kind === "rhombus" ||
    kind === "parallelogram" ||
    kind === "trapezoid"
  );
}

export function isTriangleShape(kind: InkKind): boolean {
  return kind === "triangle" || kind === "tri-right" || kind === "tri-iso" || kind === "tri-equi";
}

export function isQuadShape(kind: InkKind): boolean {
  return kind === "rect" || kind === "square" || kind === "rhombus" || kind === "parallelogram" || kind === "trapezoid";
}

/** A4 at 96 dpi: 210 × 297 mm. */
export const A4 = { w: 794, h: 1123 };

/** 16:9 widescreen classroom projection canvas. */
export const WIDE = { w: 1280, h: 720 };

/** 1 physical cm on an A4 sheet (21 cm wide = 794 px). */
export const PX_PER_CM = A4.w / 21;

export const FORMAT_LABEL: Record<Orientation, string> = {
  "16:9": "16:9 Tableau",
  landscape: "A4 Paysage",
  portrait: "A4 Portrait",
};

export function sheetSize(orientation: Orientation = "16:9"): { w: number; h: number } {
  if (orientation === "16:9") return { w: WIDE.w, h: WIDE.h };
  return orientation === "landscape" ? { w: A4.h, h: A4.w } : { w: A4.w, h: A4.h };
}
