import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Crosshair,
  Download,
  Eraser,
  EyeOff,
  FileDown,
  FolderKanban,
  FolderOpen,
  Grid3x3,
  Hand,
  Highlighter,
  ImagePlus,
  Maximize,
  Minimize,
  Minus,
  MoreHorizontal,
  MousePointer2,
  PanelLeft,
  PanelRight,
  Pencil,
  PieChart,
  Plus,
  Redo2,
  RotateCw,
  Ruler,
  Save,
  Shapes,
  Sigma,
  Table2,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { CalibrateOverlay } from "@/components/board/CalibrateOverlay";
import { LibraryModal } from "@/components/board/LibraryModal";
import { PdfImportModal } from "@/components/board/PdfImportModal";
import { Stage } from "@/components/board/Stage";
import { clamp } from "@/lib/board/geometry";
import { consumeSharedFiles, registerLaunchQueueConsumer } from "@/lib/board/share";
import { activeStyle, currentPage, useBoard } from "@/lib/board/store";
import {
  FORMAT_LABEL,
  GRID_LABEL,
  MARKER_WIDTHS,
  PAPER_HEX,
  PAPER_LABEL,
  PEN_COLORS,
  PEN_WIDTHS,
  SHAPE_LABELS,
  type GridKind,
  type InstrumentKind,
  type Orientation,
  type PaperKind,
  type ShapeKind,
  type TablePreset,
} from "@/lib/board/types";

const SHAPE_GROUPS: { title: string; items: ShapeKind[] }[] = [
  { title: "Traits", items: ["line", "arrow"] },
  { title: "Triangles", items: ["triangle", "tri-right", "tri-iso", "tri-equi"] },
  { title: "Quadrilatères & cercle", items: ["rect", "square", "rhombus", "parallelogram", "trapezoid", "ellipse"] },
];

const GEOMETRY: { id: InstrumentKind; label: string; hint: string }[] = [
  { id: "ruler", label: "Règle", hint: "cm, curseur rouge" },
  { id: "square", label: "Équerre", hint: "angle droit codé" },
  { id: "compass", label: "Compas", hint: "arcs & cercles" },
  { id: "protractor", label: "Rapporteur", hint: "double graduation" },
];

const TABLE_PRESETS: { id: TablePreset; label: string }[] = [
  { id: "free", label: "Tableau libre (proportionnalité)" },
  { id: "num-int", label: "Numération : entiers (milliards → unités)" },
  { id: "num-dec", label: "Numération : décimaux (virgule)" },
  { id: "conv-length", label: "Conversions : longueurs (km → mm)" },
  { id: "conv-mass", label: "Conversions : masses (t → mg)" },
  { id: "conv-capacity", label: "Conversions : capacités (kL → mL)" },
  { id: "conv-area", label: "Conversions : aires (ha, a, ca)" },
  { id: "conv-volume", label: "Conversions : volumes & L" },
  { id: "pythagoras", label: "Table de Pythagore" },
];

export function BoardApp() {
  const ready = useBoard((s) => s.ready);
  const notice = useBoard((s) => s.notice);
  const busy = useBoard((s) => s.busy);
  const calibrateOpen = useBoard((s) => s.calibrateOpen);
  const fullscreen = useBoard((s) => s.fullscreen);
  const railSide = useBoard((s) => s.railSide);
  const fileRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void useBoard.getState().load();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const checkShared = async () => {
      const files = await consumeSharedFiles();
      if (files.length) void useBoard.getState().importFiles(files);
    };
    void checkShared();
    registerLaunchQueueConsumer((files) => {
      void useBoard.getState().importFiles(files);
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkShared();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [ready]);

  if (!ready) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center bg-paper text-ink">
        <p className="font-display text-4xl">Ardoise</p>
        <p className="mt-2 text-sm text-muted">Ouverture du tableau…</p>
      </main>
    );
  }

  const popSide = railSide === "left" ? "right" : "left";

  const rail = (
    <aside
      className={`hidden w-[92px] shrink-0 flex-col items-center gap-2 bg-rail px-2 py-2.5 md:flex ${
        railSide === "left" ? "border-r border-line" : "border-l border-line"
      }`}
    >
      {/* 2-column tools grid with clear color-coded icons */}
      <div className="grid w-full grid-cols-2 gap-1">
        <RailTool id="select" label="Sélection (V)" icon={MousePointer2} tint="text-sky-200" />
        <RailTool id="pan" label="Main / Déplacer (H)" icon={Hand} tint="text-slate-300" />
        <RailTool id="pen" label="Stylo (P)" icon={Pencil} tint="text-blue-300" />
        <RailTool id="marker" label="Surligneur (M)" icon={Highlighter} tint="text-amber-300" />
        <EraserMenu side={popSide} />
        <RailTool id="text" label="Texte (T)" icon={Type} tint="text-chalk" />
        <ShapeMenu side={popSide} />
        <GeometryMenu side={popSide} />
        <MathsMenu side={popSide} />
        <RailTool id="laser" label="Pointeur laser avec trace (Z)" icon={CircleDot} tint="text-rose-400" />
      </div>

      <div className="h-px w-full bg-rail-soft" />

      {/* Compact thickness - N + & Solid / Dashed toggle */}
      <StrokeControls />

      <div className="h-px w-full bg-rail-soft" />

      {/* Direct 1-click 2x4 color grid (no extra click!) */}
      <DirectColorGrid />

      <div className="mt-auto w-full pt-1">
        <button
          type="button"
          onClick={() => useBoard.getState().toggleRailSide()}
          title={railSide === "left" ? "Mettre la barre à droite" : "Mettre la barre à gauche"}
          className="flex h-8 w-full items-center justify-center gap-1 rounded-sm text-[11px] text-chalk-dim hover:bg-rail-soft hover:text-chalk"
        >
          {railSide === "left" ? <PanelRight size={14} /> : <PanelLeft size={14} />}
          <span>{railSide === "left" ? "Droite" : "Gauche"}</span>
        </button>
      </div>
    </aside>
  );

  return (
    <div
      className="relative flex h-dvh w-full max-w-full flex-col overflow-hidden bg-paper text-ink"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void useBoard.getState().importFiles([...e.dataTransfer.files]);
      }}
    >
      {/* Slim Top Bar (hidden in Fullscreen Projection mode) */}
      {!fullscreen && (
        <header className="flex h-13 min-w-0 shrink-0 items-center gap-1 border-b border-line bg-paper px-2 sm:gap-2 sm:px-3">
          <div className="flex items-baseline gap-1.5 pr-1">
            <span className="font-display text-xl leading-none">Ardoise</span>
            <span className="hidden rounded bg-paper-deep px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft sm:inline">
              v2
            </span>
          </div>

          <CoursesButton />

          <SheetStepper />

          <div className="ml-auto flex items-center gap-1">
            <HistoryButtons />

            <IconButton
              label="Importer image, PDF ou séance (ou Ctrl+V)"
              onClick={() => fileRef.current?.click()}
              disabled={Boolean(busy)}
            >
              <ImagePlus size={18} />
            </IconButton>

            <BackgroundMenu />
            <ExportMenu onOpenSession={() => sessionRef.current?.click()} />

            <IconButton label="Mode plein écran (F)" onClick={() => useBoard.getState().setFullscreen(true)}>
              <Maximize size={17} />
            </IconButton>

            <MoreMenu />
          </div>
        </header>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf,.json,.ardoise"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void useBoard.getState().importFiles(files);
        }}
      />
      <input
        ref={sessionRef}
        type="file"
        accept=".json,.ardoise"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void useBoard.getState().importSession(f);
        }}
      />

      <div className="flex min-h-0 flex-1">
        {railSide === "left" && rail}

        {/* Main Canvas Stage */}
        <div className="relative min-w-0 flex-1">
          <Stage />

          {/* Exit fullscreen pill */}
          {fullscreen && (
            <button
              type="button"
              onClick={() => useBoard.getState().setFullscreen(false)}
              title="Quitter le plein écran (F)"
              className="absolute top-3 left-3 z-20 inline-flex h-9 items-center gap-1.5 rounded-full bg-rail/90 px-3 text-xs font-medium text-chalk shadow-md hover:bg-rail"
            >
              <Minimize size={14} /> Quitter plein écran
            </button>
          )}

          {/* Non-intrusive floating toast */}
          {(notice || busy) && (
            <div className="pointer-events-none absolute bottom-14 left-1/2 z-30 -translate-x-1/2">
              <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-rail/95 px-4 py-2 text-xs font-medium text-chalk shadow-lg">
                <span>{busy ?? notice}</span>
                {!busy && (
                  <button
                    type="button"
                    onClick={() => useBoard.getState().clearNotice()}
                    className="text-chalk-dim hover:text-chalk"
                    aria-label="Fermer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {railSide === "right" && rail}
      </div>

      {/* Compact 1-row Mobile/Tablet Bottom Dock */}
      <div className="dock flex items-center justify-around gap-0.5 border-t border-line bg-rail px-1 pt-1 md:hidden">
        <RailTool id="select" label="Sélection" icon={MousePointer2} tint="text-sky-200" />
        <RailTool id="pen" label="Stylo" icon={Pencil} tint="text-blue-300" />
        <RailTool id="marker" label="Surligneur" icon={Highlighter} tint="text-amber-300" />
        <EraserMenu side="top" />
        <ShapeMenu side="top" />
        <GeometryMenu side="top" />
        <MathsMenu side="top" />
        <MobileColorPopover />
      </div>

      {calibrateOpen && <CalibrateOverlay />}
      <LibraryModal />
      <PdfImportModal />
    </div>
  );
}

function RailTool({
  id,
  label,
  icon: Icon,
  tint = "text-chalk",
}: {
  id: "select" | "pen" | "marker" | "text" | "laser" | "pan";
  label: string;
  icon: typeof Pencil;
  tint?: string;
}) {
  const on = useBoard((s) => s.tool === id);
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      onClick={() => useBoard.getState().setTool(id)}
      className={`inline-flex h-9 w-full items-center justify-center rounded-sm transition-colors ${
        on ? "bg-accent text-on-accent" : `${tint} hover:bg-rail-soft`
      }`}
    >
      <Icon size={17} />
    </button>
  );
}

function StrokeControls() {
  const tool = useBoard((s) => s.tool);
  const style = useBoard((s) => activeStyle(s));
  const dashed = useBoard((s) => s.dashed);
  const widths = tool === "marker" ? [...MARKER_WIDTHS] : [...PEN_WIDTHS];
  const idx = Math.max(0, widths.findIndex((w) => w === style.width));

  const step = (delta: number) => {
    const next = widths[clamp(idx + delta, 0, widths.length - 1)];
    if (next !== undefined) useBoard.getState().setWidth(next);
  };

  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-center justify-between gap-0.5">
        <button
          type="button"
          disabled={idx <= 0}
          onClick={() => step(-1)}
          title="Trait plus fin"
          aria-label="Trait plus fin"
          className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-chalk hover:bg-rail-soft disabled:opacity-35"
        >
          <Minus size={13} />
        </button>
        <span className="text-center text-xs font-semibold text-chalk">
          {Number.isInteger(style.width) ? style.width : String(style.width).replace(".", ",")}
        </span>
        <button
          type="button"
          disabled={idx >= widths.length - 1}
          onClick={() => step(1)}
          title="Trait plus épais"
          aria-label="Trait plus épais"
          className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-chalk hover:bg-rail-soft disabled:opacity-35"
        >
          <Plus size={13} />
        </button>
      </div>

      {/* Solid / Dashed toggle for ruler, compass, shapes & pen */}
      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          title="Trait plein"
          aria-label="Trait plein"
          aria-pressed={!dashed}
          onClick={() => useBoard.getState().setDashed(false)}
          className={`flex h-7 items-center justify-center rounded-sm transition-colors ${
            !dashed ? "bg-accent text-on-accent" : "text-chalk-dim hover:bg-rail-soft"
          }`}
        >
          <span className="h-0.5 w-5 rounded-full bg-current" />
        </button>
        <button
          type="button"
          title="Trait en pointillés (règle, compas, formes, stylo)"
          aria-label="Trait en pointillés"
          aria-pressed={dashed}
          onClick={() => useBoard.getState().setDashed(true)}
          className={`flex h-7 items-center justify-center gap-0.5 rounded-sm transition-colors ${
            dashed ? "bg-accent text-on-accent" : "text-chalk-dim hover:bg-rail-soft"
          }`}
        >
          <span className="h-0.5 w-1.5 rounded-full bg-current" />
          <span className="h-0.5 w-1.5 rounded-full bg-current" />
          <span className="h-0.5 w-1.5 rounded-full bg-current" />
        </button>
      </div>
    </div>
  );
}

function DirectColorGrid() {
  const style = useBoard((s) => activeStyle(s));
  return (
    <div className="grid w-full grid-cols-2 justify-items-center gap-1.5 py-0.5">
      {PEN_COLORS.map((pen, idx) => {
        const active = style.color === pen.value;
        return (
          <button
            key={pen.id}
            type="button"
            title={`${pen.label} (touche ${idx + 1})`}
            aria-label={pen.label}
            aria-pressed={active}
            onClick={() => useBoard.getState().setColor(pen.value)}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-sm transition-transform ${
              active ? "scale-105 bg-rail-soft ring-2 ring-accent" : "hover:bg-rail-soft"
            }`}
          >
            <span
              className="h-5 w-5 rounded-full border border-chalk/50 shadow-xs"
              style={{ background: pen.value }}
            />
          </button>
        );
      })}
    </div>
  );
}

function MobileColorPopover() {
  const style = useBoard((s) => activeStyle(s));
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Couleur"
          aria-label="Choisir la couleur"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm hover:bg-rail-soft"
        >
          <span className="h-5 w-5 rounded-full border-2 border-chalk" style={{ background: style.color }} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" sideOffset={10} className="z-40 w-52 rounded-md border border-line bg-paper p-2.5 text-ink shadow-xl">
          <div className="grid grid-cols-4 gap-2">
            {PEN_COLORS.map((pen) => (
              <button
                key={pen.id}
                type="button"
                onClick={() => {
                  useBoard.getState().setColor(pen.value);
                  setOpen(false);
                }}
                className={`flex h-9 w-9 items-center justify-center rounded-sm ${
                  style.color === pen.value ? "bg-paper-deep ring-2 ring-accent" : "hover:bg-paper-deep"
                }`}
              >
                <span className="h-5 w-5 rounded-full border border-ink/25" style={{ background: pen.value }} />
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function EraserMenu({ side }: { side: "left" | "right" | "top" }) {
  const on = useBoard((s) => s.tool === "eraser");
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Gomme (E)"
          aria-label="Gomme"
          aria-pressed={on}
          onClick={() => {
            if (!on) useBoard.getState().setTool("eraser");
          }}
          className={`inline-flex h-9 w-full items-center justify-center rounded-sm transition-colors ${
            on ? "bg-accent text-on-accent" : "text-pink-300 hover:bg-rail-soft"
          }`}
        >
          <Eraser size={17} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          sideOffset={10}
          className="z-40 w-56 rounded-md border border-line bg-paper p-2 text-ink shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              useBoard.getState().setTool("eraser");
              setOpen(false);
            }}
            className="flex h-9 w-full items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-paper-deep"
          >
            <Eraser size={16} /> Gomme précise (E)
          </button>
          <button
            type="button"
            onClick={() => {
              useBoard.getState().clearPageInk();
              setOpen(false);
            }}
            className="mt-1 flex h-9 w-full items-center gap-2 rounded-sm px-2 text-left text-sm text-accent hover:bg-paper-deep"
          >
            <Trash2 size={16} /> Effacer l’encre de la feuille
          </button>
          <p className="mt-1 px-2 text-[11px] text-muted">Conserve la fiche PDF et les objets maths.</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ShapeMenu({ side }: { side: "left" | "right" | "top" }) {
  const on = useBoard((s) => s.tool === "shape");
  const activeShape = useBoard((s) => s.activeShape);
  const shapeCoding = useBoard((s) => s.shapeCoding);
  const shapeFill = useBoard((s) => s.shapeFill);
  const dashed = useBoard((s) => s.dashed);
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title={`Formes (${SHAPE_LABELS[activeShape]}) (S)`}
          aria-label="Formes géométriques"
          aria-pressed={on}
          className={`inline-flex h-9 w-full items-center justify-center rounded-sm transition-colors ${
            on ? "bg-accent text-on-accent" : "text-violet-300 hover:bg-rail-soft"
          }`}
        >
          <Shapes size={17} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          sideOffset={10}
          className="z-40 w-72 rounded-md border border-line bg-paper p-3 text-ink shadow-xl"
        >
          {SHAPE_GROUPS.map((group) => (
            <div key={group.title} className="mb-2.5 last:mb-2">
              <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{group.title}</p>
              <div className="grid grid-cols-2 gap-1">
                {group.items.map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => {
                      useBoard.getState().setActiveShape(shape);
                      setOpen(false);
                    }}
                    className={`h-8 rounded-sm px-2 text-left text-xs font-medium transition-colors ${
                      on && activeShape === shape
                        ? "bg-accent text-on-accent"
                        : "border border-line bg-paper hover:bg-paper-deep"
                    }`}
                  >
                    {SHAPE_LABELS[shape]}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-col gap-1.5 border-t border-line pt-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={shapeCoding}
                onChange={(e) => useBoard.getState().setShapeCoding(e.target.checked)}
                className="accent-accent"
              />
              Codage automatique (angles droits, égalités)
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={shapeFill}
                onChange={(e) => useBoard.getState().setShapeFill(e.target.checked)}
                className="accent-accent"
              />
              Remplissage léger
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={dashed}
                onChange={(e) => useBoard.getState().setDashed(e.target.checked)}
                className="accent-accent"
              />
              Tracer en pointillés
            </label>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function GeometryMenu({ side }: { side: "left" | "right" | "top" }) {
  const page = useBoard((s) => currentPage(s));
  const activeKinds = new Set((page?.instruments ?? []).map((i) => i.kind));

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Instruments : règle, équerre, compas, rapporteur"
          aria-label="Instruments de géométrie"
          className={`inline-flex h-9 w-full items-center justify-center rounded-sm transition-colors ${
            activeKinds.size > 0
              ? "bg-rail-soft text-emerald-300 ring-1 ring-accent"
              : "text-emerald-300 hover:bg-rail-soft"
          }`}
        >
          <Ruler size={17} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          sideOffset={10}
          className="z-40 w-64 rounded-md border border-line bg-paper p-2 text-ink shadow-xl"
        >
          <p className="px-2 py-1 text-xs text-muted">
            Un clic affiche l’instrument, un second clic le range. Double-clic pour retourner.
          </p>
          {GEOMETRY.map((item) => {
            const active = activeKinds.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => useBoard.getState().toggleInstrument(item.id)}
                className={`mt-1 flex h-10 w-full items-center justify-between rounded-sm px-2.5 text-left text-sm transition-colors ${
                  active ? "bg-accent text-on-accent" : "hover:bg-paper-deep"
                }`}
              >
                <span className="font-medium">{item.label}</span>
                <span className={`text-xs ${active ? "text-on-accent/80" : "text-muted"}`}>{item.hint}</span>
              </button>
            );
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MathsMenu({ side }: { side: "left" | "right" | "top" }) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Objets maths : droite graduée, repère, fractions, tableaux, cache"
          aria-label="Objets maths"
          className="inline-flex h-9 w-full items-center justify-center rounded-sm text-teal-300 hover:bg-rail-soft"
        >
          <Sigma size={17} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          sideOffset={10}
          className="z-40 w-76 rounded-md border border-line bg-paper p-2.5 text-ink shadow-xl"
        >
          <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">Objets modifiables</p>
          <MenuAction
            icon={<Ruler size={15} className="rotate-90" />}
            label="Droite graduée"
            hint="entiers, fractions, masquage"
            onClick={() => {
              useBoard.getState().addNumberLine();
              setOpen(false);
            }}
          />
          <MenuAction
            icon={<Sigma size={15} />}
            label="Repère & fonctions"
            hint="orthonormé, 3 courbes"
            onClick={() => {
              useBoard.getState().addPlot();
              setOpen(false);
            }}
          />
          <MenuAction
            icon={<PieChart size={15} />}
            label="Fractions visuelles"
            hint="palette & réglages directs sur la figure"
            onClick={() => {
              useBoard.getState().addFraction();
              setOpen(false);
            }}
          />
          <MenuAction
            icon={<EyeOff size={15} />}
            label="Cache / Rideau"
            hint="dévoiler un corrigé"
            onClick={() => {
              useBoard.getState().addCurtain();
              setOpen(false);
            }}
          />

          <p className="mt-2.5 border-t border-line px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
            Tableaux prêts à écrire
          </p>
          <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
            {TABLE_PRESETS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  useBoard.getState().addTable(t.id);
                  setOpen(false);
                }}
                className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-xs hover:bg-paper-deep"
              >
                <Table2 size={14} className="shrink-0 text-muted" />
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MenuAction({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-10 w-full items-center gap-2.5 rounded-sm px-2 text-left text-sm hover:bg-paper-deep"
    >
      <span className="text-accent">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium leading-tight">{label}</span>
        <span className="block text-[11px] text-muted">{hint}</span>
      </span>
    </button>
  );
}

function HistoryButtons() {
  const canUndo = useBoard((s) => s.past.length > 0);
  const canRedo = useBoard((s) => s.future.length > 0);
  return (
    <div className="flex items-center">
      <IconButton label="Annuler (Ctrl+Z)" disabled={!canUndo} onClick={() => useBoard.getState().undo()}>
        <Undo2 size={17} />
      </IconButton>
      <IconButton label="Rétablir (Ctrl+Y)" disabled={!canRedo} onClick={() => useBoard.getState().redo()}>
        <Redo2 size={17} />
      </IconButton>
    </div>
  );
}

function SheetStepper() {
  const pages = useBoard((s) => s.pages);
  const activeId = useBoard((s) => s.activeId);
  const index = Math.max(0, pages.findIndex((page) => page.id === activeId));
  const active = pages[index];

  return (
    <div className="flex min-w-0 items-center">
      <IconButton
        label="Feuille précédente"
        disabled={index <= 0}
        onClick={() => {
          const prev = pages[index - 1];
          if (prev) useBoard.getState().switchPage(prev.id);
        }}
      >
        <ChevronLeft size={17} />
      </IconButton>

      <Popover.Root>
        <Popover.Trigger className="inline-flex h-9 max-w-36 items-center gap-1.5 rounded-sm px-2 text-sm font-medium hover:bg-paper-deep sm:max-w-52">
          <span className="truncate">{active?.name ?? "Feuille"}</span>
          <span className="rounded bg-paper-deep px-1.5 py-0.5 text-[11px] text-muted">
            {index + 1}/{pages.length}
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="z-40 w-72 rounded-md border border-line bg-paper p-2.5 text-ink shadow-xl"
            sideOffset={8}
            align="start"
          >
            <ul className="flex max-h-64 flex-col gap-1 overflow-auto">
              {pages.map((page, i) => (
                <li key={page.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => useBoard.getState().switchPage(page.id)}
                    className={`flex h-9 flex-1 items-center justify-between truncate rounded-sm px-2 text-left text-sm ${
                      page.id === activeId ? "bg-paper-deep font-semibold" : "hover:bg-paper-deep"
                    }`}
                  >
                    <span className="truncate">
                      {i + 1}. {page.name}
                    </span>
                    <span className="ml-2 text-[10px] text-muted uppercase">
                      {page.orientation === "16:9" ? "16:9" : page.orientation === "landscape" ? "A4 ↔" : "A4 ↕"}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Supprimer ${page.name}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-muted hover:bg-paper-deep hover:text-ink"
                    onClick={() => useBoard.getState().deletePage(page.id)}
                  >
                    <X size={15} />
                  </button>
                </li>
              ))}
            </ul>

            <label className="mt-2 block border-t border-line pt-2 text-xs text-muted">
              Renommer la feuille
              <input
                key={activeId}
                defaultValue={active?.name ?? ""}
                className="mt-1 h-9 w-full rounded-sm border border-line bg-paper px-2 text-sm text-ink"
                onBlur={(e) => active && useBoard.getState().renamePage(active.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
              />
            </label>

            <div className="mt-2 grid grid-cols-3 gap-1">
              {(["16:9", "landscape", "portrait"] as Orientation[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => useBoard.getState().setPageFormat(fmt)}
                  className={`h-8 rounded-sm text-[11px] font-medium ${
                    active?.orientation === fmt
                      ? "bg-accent text-on-accent"
                      : "border border-line text-ink-soft hover:bg-paper-deep"
                  }`}
                >
                  {fmt === "16:9" ? "16:9" : fmt === "landscape" ? "A4 ↔" : "A4 ↕"}
                </button>
              ))}
            </div>

            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-sm bg-rail text-xs font-medium text-chalk"
                onClick={() => useBoard.getState().addPage()}
              >
                <Plus size={15} /> Nouvelle
              </button>
              <button
                type="button"
                className="h-9 flex-1 rounded-sm border border-line text-xs font-medium hover:bg-paper-deep"
                onClick={() => active && useBoard.getState().duplicatePage(active.id)}
              >
                Dupliquer
              </button>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      <IconButton
        label="Feuille suivante"
        disabled={index >= pages.length - 1}
        onClick={() => {
          const next = pages[index + 1];
          if (next) useBoard.getState().switchPage(next.id);
        }}
      >
        <ChevronRight size={17} />
      </IconButton>

      <IconButton label="Nouvelle feuille" onClick={() => useBoard.getState().addPage()}>
        <Plus size={17} />
      </IconButton>

      <button
        type="button"
        onClick={() => useBoard.getState().toggleOrientation()}
        title="Changer le format de la feuille : 16:9 Tableau · A4 Paysage · A4 Portrait"
        className="ml-1 hidden h-8 items-center gap-1 rounded-sm border border-line px-2 text-xs font-medium text-ink-soft hover:bg-paper-deep hover:text-ink sm:inline-flex"
      >
        <RotateCw size={13} />
        <span>{FORMAT_LABEL[active?.orientation ?? "16:9"]}</span>
      </button>
    </div>
  );
}

function CoursesButton() {
  const sessions = useBoard((s) => s.sessions);
  const currentSessionId = useBoard((s) => s.currentSessionId);
  const current = sessions.find((s) => s.id === currentSessionId);

  return (
    <button
      type="button"
      onClick={() => useBoard.getState().setLibraryOpen(true)}
      title="Ouvrir le classeur de cours (dossiers 5e / 501 / chapitres / dates)"
      className="inline-flex h-9 max-w-44 items-center gap-1.5 rounded-sm border border-line bg-paper-deep/45 px-2.5 text-xs font-medium text-ink hover:bg-paper-deep sm:max-w-56"
    >
      <FolderKanban size={15} className="shrink-0 text-accent" />
      <span className="truncate">{current?.title ?? "Mes cours"}</span>
    </button>
  );
}

function BackgroundMenu() {
  const page = useBoard((s) => currentPage(s));
  const paper = page?.paper ?? "white";
  const grid = page?.grid ?? "petits";

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Fond Bristol, ardoise sombre et quadrillage"
          aria-label="Fond et quadrillage"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-ink hover:bg-paper-deep"
        >
          <Grid3x3 size={18} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="z-40 w-64 rounded-md border border-line bg-paper p-3 text-ink shadow-xl" sideOffset={8}>
          <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">Papier / Fond</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(PAPER_LABEL) as PaperKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => useBoard.getState().setPaper(kind)}
                className={`flex flex-col items-center gap-1 rounded-sm border p-1.5 text-[11px] ${
                  paper === kind ? "border-accent bg-paper-deep font-semibold" : "border-line hover:bg-paper-deep"
                }`}
              >
                <span className="h-5 w-full rounded-xs border border-ink/20" style={{ background: PAPER_HEX[kind] }} />
                <span className="truncate">{PAPER_LABEL[kind].split(" ")[0]}</span>
              </button>
            ))}
          </div>

          <p className="mt-3 mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">Quadrillage</p>
          <div className="grid grid-cols-2 gap-1">
            {(Object.keys(GRID_LABEL) as GridKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => useBoard.getState().setGrid(kind)}
                className={`h-8 rounded-sm px-2 text-left text-xs ${
                  grid === kind ? "bg-accent font-medium text-on-accent" : "border border-line hover:bg-paper-deep"
                }`}
              >
                {GRID_LABEL[kind]}
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ExportMenu({ onOpenSession }: { onOpenSession: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Exporter en PDF / Image ou sauvegarder la séance"
          aria-label="Exporter et sauvegarder"
          className="inline-flex h-9 items-center gap-1 rounded-sm px-2 text-xs font-medium text-ink hover:bg-paper-deep"
        >
          <FileDown size={18} />
          <span className="hidden lg:inline">Export</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-40 w-64 rounded-md border border-line bg-paper p-2 text-ink shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              useBoard.getState().requestPdf();
              setOpen(false);
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-sm px-2.5 text-left text-sm hover:bg-paper-deep"
          >
            <FileDown size={16} className="text-accent" />
            <span>PDF Pronote (toutes les feuilles)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              useBoard.getState().requestExport();
              setOpen(false);
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-sm px-2.5 text-left text-sm hover:bg-paper-deep"
          >
            <Download size={16} className="text-ink-soft" />
            <span>Image PNG de cette feuille</span>
          </button>

          <div className="my-1.5 border-t border-line" />

          <button
            type="button"
            onClick={() => {
              useBoard.getState().exportSession();
              setOpen(false);
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-sm px-2.5 text-left text-sm hover:bg-paper-deep"
          >
            <Save size={16} className="text-ink-soft" />
            <span>Enregistrer la séance (.ardoise)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenSession();
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-sm px-2.5 text-left text-sm hover:bg-paper-deep"
          >
            <FolderOpen size={16} className="text-ink-soft" />
            <span>Ouvrir une séance…</span>
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MoreMenu() {
  const [confirmReset, setConfirmReset] = useState(false);
  const [open, setOpen] = useState(false);
  const calibration = useBoard((s) => s.calibration);

  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setConfirmReset(false);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Options, calibrage TBI et raccourcis"
          aria-label="Plus d’options"
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm hover:bg-paper-deep ${
            calibration ? "text-accent" : "text-ink"
          }`}
        >
          <MoreHorizontal size={18} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-40 w-72 rounded-md border border-line bg-paper p-3 text-ink shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              useBoard.getState().setCalibrateOpen(true);
              setOpen(false);
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-sm px-2 text-left text-sm hover:bg-paper-deep"
          >
            <Crosshair size={16} className={calibration ? "text-accent" : "text-ink-soft"} />
            <span>{calibration ? "Calibrage TBI (actif)" : "Calibrer le stylet (9 points)"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              useBoard.getState().clearPageInk();
              setOpen(false);
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-sm px-2 text-left text-sm hover:bg-paper-deep"
          >
            <Eraser size={16} className="text-ink-soft" />
            <span>Effacer l’encre de cette feuille</span>
          </button>

          <div className="my-2 border-t border-line pt-2 text-xs leading-relaxed text-ink-soft">
            <p className="font-semibold text-ink">Raccourcis (compatibles AZERTY)</p>
            <p className="mt-1">
              <strong>P</strong> stylo · <strong>M</strong> surligneur · <strong>E</strong> gomme · <strong>S</strong>{" "}
              formes · <strong>T</strong> texte · <strong>V</strong> sélection · <strong>Z</strong> laser ·{" "}
              <strong>F</strong> plein écran
            </p>
            <p className="mt-1">
              <strong>1–8</strong> couleurs · <strong>0</strong> ajuster · <strong>Ctrl+V</strong> coller capture ·{" "}
              <strong>Espace</strong> déplacer la feuille
            </p>
          </div>

          <div className="mt-2 border-t border-line pt-2">
            {confirmReset ? (
              <button
                type="button"
                className="h-9 w-full rounded-sm bg-accent text-xs font-medium text-on-accent"
                onClick={() => {
                  void useBoard.getState().newSession();
                  setConfirmReset(false);
                  setOpen(false);
                }}
              >
                Confirmer : effacer toutes les feuilles
              </button>
            ) : (
              <button
                type="button"
                className="h-9 w-full rounded-sm text-xs text-muted hover:bg-paper-deep hover:text-ink"
                onClick={() => setConfirmReset(true)}
              >
                Nouvelle séance vierge…
              </button>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function IconButton({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-ink transition-colors hover:bg-paper-deep disabled:opacity-35"
    >
      {children}
    </button>
  );
}
