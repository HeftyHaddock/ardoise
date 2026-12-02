import { Eye, EyeOff, Minus, Plus, RotateCcw, X } from "lucide-react";
import { compileExpr } from "@/lib/board/expr";
import { clamp, formatNumFr } from "@/lib/board/geometry";
import { currentPage, useBoard } from "@/lib/board/store";
import {
  FRACTION_COLORS,
  isPolygonShape,
  isQuadShape,
  isTriangleShape,
  PEN_COLORS,
  SHAPE_LABELS,
  type FractionWidget,
  type Ink,
  type NumberLineWidget,
  type PlotWidget,
  type ShapeKind,
  type TableWidget,
} from "@/lib/board/types";

export function WidgetInspector() {
  const open = useBoard((s) => s.inspectorOpen);
  const selection = useBoard((s) => s.selection);
  const page = useBoard((s) => currentPage(s));

  if (!open || !selection || !page) return null;

  const widget = selection.kind === "widget" ? page.widgets.find((w) => w.id === selection.id) : null;
  const ink = selection.kind === "ink" ? page.inks.find((i) => i.id === selection.id) : null;

  if (!widget && !(ink && (isPolygonShape(ink.kind) || ink.kind === "ellipse"))) return null;

  const close = () => useBoard.getState().setInspectorOpen(false);

  return (
    <div
      className="absolute top-16 right-3 z-30 max-h-[calc(100%-5.5rem)] w-80 overflow-y-auto rounded-md border border-line bg-paper p-3.5 text-ink shadow-xl"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-line pb-2">
        <p className="font-display text-base font-medium leading-none">
          {widget
            ? widget.kind === "numberline"
              ? "Droite graduée"
              : widget.kind === "plot"
                ? "Repère & fonctions"
                : widget.kind === "fraction"
                  ? "Fractions visuelles"
                  : widget.kind === "table"
                    ? "Tableau"
                    : "Cache"
            : SHAPE_LABELS[ink!.kind as ShapeKind]}
        </p>
        <button
          type="button"
          onClick={close}
          aria-label="Fermer les réglages"
          className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-soft hover:bg-paper-deep"
        >
          <X size={16} />
        </button>
      </div>

      {widget?.kind === "numberline" && <NumberLineEditor widget={widget} />}
      {widget?.kind === "plot" && <PlotEditor widget={widget} />}
      {widget?.kind === "fraction" && <FractionEditor widget={widget} />}
      {widget?.kind === "table" && <TableEditor widget={widget} />}
      {ink && <ShapeEditor ink={ink} />}
    </div>
  );
}

function NumberLineEditor({ widget }: { widget: NumberLineWidget }) {
  const update = (patch: Partial<NumberLineWidget>) => useBoard.getState().updateWidget(widget.id, patch, true);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="grid grid-cols-2 gap-1.5">
        <SegButton active={widget.ray} onClick={() => update({ ray: true })}>
          Demi-droite [Ox)
        </SegButton>
        <SegButton active={!widget.ray} onClick={() => update({ ray: false })}>
          Droite (x′x)
        </SegButton>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <NumInput
          label="Début"
          value={widget.start}
          onChange={(v) => {
            if (v < widget.end) update({ start: v });
          }}
        />
        <NumInput
          label="Fin"
          value={widget.end}
          onChange={(v) => {
            if (v > widget.start) update({ end: v });
          }}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-ink-soft">Partage de l’unité</span>
        <Stepper
          value={widget.subdiv}
          min={1}
          max={12}
          label={widget.subdiv === 1 ? "Entier" : `1/${widget.subdiv}`}
          onChange={(subdiv) => update({ subdiv })}
        />
      </div>

      {widget.subdiv === 1 && (
        <NumInput
          label="Pas entier"
          value={widget.step}
          onChange={(v) => {
            if (v > 0) update({ step: v });
          }}
        />
      )}

      <div>
        <p className="mb-1 text-xs font-medium text-muted">Valeurs affichées</p>
        <div className="grid grid-cols-3 gap-1">
          <SegButton active={widget.valueMode === "all"} onClick={() => update({ valueMode: "all" })}>
            Toutes
          </SegButton>
          <SegButton active={widget.valueMode === "integers"} onClick={() => update({ valueMode: "integers" })}>
            Entiers
          </SegButton>
          <SegButton active={widget.valueMode === "none"} onClick={() => update({ valueMode: "none" })}>
            Masquées
          </SegButton>
        </div>
      </div>

      {widget.subdiv > 1 && widget.valueMode !== "none" && (
        <div>
          <p className="mb-1 text-xs font-medium text-muted">Écriture</p>
          <div className="grid grid-cols-3 gap-1">
            <SegButton active={widget.labelFormat === "mixed"} onClick={() => update({ labelFormat: "mixed" })}>
              Ent. + frac.
            </SegButton>
            <SegButton active={widget.labelFormat === "fraction"} onClick={() => update({ labelFormat: "fraction" })}>
              Fractions
            </SegButton>
            <SegButton active={widget.labelFormat === "decimal"} onClick={() => update({ labelFormat: "decimal" })}>
              Virgule
            </SegButton>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5 border-t border-line pt-2">
        <CheckRow
          label="Graduation différenciée"
          checked={widget.diffTicks}
          onChange={(diffTicks) => update({ diffTicks })}
        />
        <CheckRow
          label="Fond transparent"
          checked={widget.transparent}
          onChange={(transparent) => update({ transparent })}
        />
      </div>
    </div>
  );
}

function PlotEditor({ widget }: { widget: PlotWidget }) {
  const update = (patch: Partial<PlotWidget>) => useBoard.getState().updateWidget(widget.id, patch, true);

  const setExpr = (idx: number, val: string) => {
    const next: [string, string, string] = [...widget.exprs];
    next[idx] = val;
    update({ exprs: next });
  };

  const errors = widget.exprs.map((raw) => {
    if (!raw.trim()) return "";
    const res = compileExpr(raw);
    return typeof res === "function" ? "" : res.error;
  });

  // Compact table of values for the first valid function
  const firstFn = widget.exprs[0].trim() ? compileExpr(widget.exprs[0]) : null;
  const sampleXs = [-2, -1, 0, 1, 2, 3];

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="grid grid-cols-4 gap-1.5">
        <NumInput label="x min" value={widget.xMin} onChange={(v) => v < widget.xMax && update({ xMin: v })} />
        <NumInput label="x max" value={widget.xMax} onChange={(v) => v > widget.xMin && update({ xMax: v })} />
        <NumInput label="y min" value={widget.yMin} onChange={(v) => v < widget.yMax && update({ yMin: v })} />
        <NumInput label="y max" value={widget.yMax} onChange={(v) => v > widget.yMin && update({ yMax: v })} />
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <CheckRow label="Orthonormé" checked={widget.orthonormal} onChange={(orthonormal) => update({ orthonormal })} />
        <CheckRow label="Quadrillage" checked={widget.showGrid} onChange={(showGrid) => update({ showGrid })} />
        <CheckRow label="Graduations" checked={widget.showNumbers} onChange={(showNumbers) => update({ showNumbers })} />
        <CheckRow label="Origine O" checked={widget.showOrigin} onChange={(showOrigin) => update({ showOrigin })} />
        <CheckRow label="Unités I, J" checked={widget.showUnits} onChange={(showUnits) => update({ showUnits })} />
        <CheckRow
          label="Points entiers"
          checked={widget.showIntegerPoints}
          onChange={(showIntegerPoints) => update({ showIntegerPoints })}
        />
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Fonctions (ex : -x², 2x+1, √x)</span>
          <button
            type="button"
            className="text-xs text-accent hover:underline"
            onClick={() => update({ exprs: ["-0,5x^2+3", "2x-1", ""] })}
          >
            Exemple
          </button>
        </div>
        {(["f", "g", "h"] as const).map((name, idx) => {
          const colors = ["#c23b2e", "#1d4e89", "#1f7a4d"];
          return (
            <div key={name}>
              <label className="flex items-center gap-2">
                <span className="w-9 font-semibold" style={{ color: colors[idx] }}>
                  {name}(x)
                </span>
                <input
                  value={widget.exprs[idx]}
                  onChange={(e) => setExpr(idx, e.target.value)}
                  placeholder={idx === 0 ? "ex : 2x+1 ou -x²" : "vide"}
                  className="h-9 flex-1 rounded-sm border border-line bg-paper px-2 text-sm text-ink"
                />
              </label>
              {errors[idx] && <p className="mt-0.5 pl-11 text-xs text-accent">{errors[idx]}</p>}
            </div>
          );
        })}
      </div>

      {typeof firstFn === "function" && (
        <div className="rounded-sm border border-line bg-paper-deep/50 p-2">
          <p className="mb-1 text-xs font-medium text-muted">Valeurs rapides de f(x)</p>
          <div className="grid grid-cols-6 gap-1 text-center text-xs">
            {sampleXs.map((x) => {
              const y = firstFn(x);
              return (
                <div key={x} className="rounded bg-paper px-1 py-0.5">
                  <div className="text-muted">{x}</div>
                  <div className="font-semibold">{Number.isFinite(y) ? formatNumFr(y) : "—"}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <CheckRow
        label="Fond transparent"
        checked={widget.transparent}
        onChange={(transparent) => update({ transparent })}
      />
    </div>
  );
}

function FractionEditor({ widget }: { widget: FractionWidget }) {
  const update = (patch: Partial<FractionWidget>) => useBoard.getState().updateWidget(widget.id, patch, true);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="grid grid-cols-3 gap-1">
        <SegButton active={widget.shape === "rect"} onClick={() => update({ shape: "rect" })}>
          Rectangle
        </SegButton>
        <SegButton active={widget.shape === "disk"} onClick={() => update({ shape: "disk" })}>
          Disque
        </SegButton>
        <SegButton active={widget.shape === "polygon"} onClick={() => update({ shape: "polygon" })}>
          Polygone
        </SegButton>
      </div>

      {widget.shape === "rect" ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-ink-soft">Lignes</span>
            <Stepper value={widget.rows} min={1} max={6} onChange={(rows) => update({ rows })} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-soft">Colonnes</span>
            <Stepper value={widget.cols} min={1} max={10} onChange={(cols) => update({ cols })} />
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <span className="text-ink-soft">Parts égales</span>
          <Stepper value={widget.parts} min={widget.shape === "polygon" ? 3 : 2} max={12} onChange={(parts) => update({ parts })} />
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-ink-soft">Nombre d’unités</span>
        <Stepper value={widget.count} min={1} max={4} onChange={(count) => update({ count })} />
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium text-muted">Couleur au clic sur une part</p>
        <div className="flex flex-wrap gap-1.5">
          {FRACTION_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => update({ activeColor: hex })}
              className={`h-7 w-7 rounded-full border-2 ${widget.activeColor === hex ? "scale-110 border-ink" : "border-transparent"}`}
              style={{ background: hex }}
              aria-label={`Couleur ${hex}`}
            />
          ))}
        </div>
      </div>

      <div className="flex gap-2 border-t border-line pt-2">
        <button
          type="button"
          onClick={() => update({ showFraction: !widget.showFraction })}
          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-sm border border-line hover:bg-paper-deep"
        >
          {widget.showFraction ? <EyeOff size={15} /> : <Eye size={15} />}
          {widget.showFraction ? "Masquer" : "Révéler"}
        </button>
        <button
          type="button"
          onClick={() => update({ fills: {} })}
          className="inline-flex h-9 items-center gap-1 rounded-sm border border-line px-2.5 text-ink-soft hover:bg-paper-deep"
        >
          <RotateCcw size={14} /> Vider
        </button>
      </div>

      <CheckRow
        label="Fond transparent"
        checked={widget.transparent}
        onChange={(transparent) => update({ transparent })}
      />
    </div>
  );
}

function TableEditor({ widget }: { widget: TableWidget }) {
  const update = (patch: Partial<TableWidget>) => useBoard.getState().updateWidget(widget.id, patch, true);

  return (
    <div className="flex flex-col gap-3 text-sm">
      {widget.preset === "free" && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-ink-soft">Lignes</span>
            <Stepper value={widget.rows} min={1} max={8} onChange={(rows) => update({ rows })} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-soft">Colonnes</span>
            <Stepper value={widget.cols} min={2} max={10} onChange={(cols) => update({ cols })} />
          </div>
        </>
      )}

      {widget.preset === "pythagoras" && (
        <>
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Table jusqu’à</p>
            <div className="grid grid-cols-3 gap-1">
              {([10, 12, 15] as const).map((m) => (
                <SegButton key={m} active={widget.pythMax === m} onClick={() => update({ pythMax: m })}>
                  {`${m} × ${m}`}
                </SegButton>
              ))}
            </div>
          </div>
          <CheckRow
            label="Afficher les produits"
            checked={widget.showProducts}
            onChange={(showProducts) => update({ showProducts })}
          />
        </>
      )}

      {widget.preset !== "free" && widget.preset !== "pythagoras" && (
        <div className="flex items-center justify-between">
          <span className="text-ink-soft">Lignes d’écriture</span>
          <Stepper value={widget.rows} min={1} max={8} onChange={(rows) => update({ rows })} />
        </div>
      )}

      <CheckRow
        label="Fond transparent"
        checked={widget.transparent}
        onChange={(transparent) => update({ transparent })}
      />
    </div>
  );
}

function ShapeEditor({ ink }: { ink: Ink }) {
  const meta = ink.shape ?? {};
  const update = (patch: Partial<NonNullable<Ink["shape"]>>) => useBoard.getState().updateSelectedShapeMeta(patch);
  const isTri = isTriangleShape(ink.kind);
  const isQuad = isQuadShape(ink.kind);
  const isCirc = ink.kind === "ellipse";
  const vertexCount = isTri ? 3 : isQuad ? 4 : isCirc ? 1 : 0;
  const defaultNames = isCirc ? ["O"] : ["A", "B", "C", "D"];
  const labels = meta.labels ?? defaultNames.slice(0, vertexCount);

  return (
    <div className="flex flex-col gap-3 text-sm">
      {vertexCount > 0 && (
        <>
          <CheckRow
            label={isCirc ? "Afficher le centre O" : "Afficher les sommets"}
            checked={Boolean(meta.showLabels)}
            onChange={(showLabels) => update({ showLabels })}
          />
          {meta.showLabels && (
            <div className="flex gap-1.5">
              {Array.from({ length: vertexCount }).map((_, idx) => (
                <input
                  key={idx}
                  maxLength={3}
                  value={labels[idx] ?? defaultNames[idx]}
                  onChange={(e) => {
                    const next = defaultNames.slice(0, vertexCount).map((d, i) => labels[i] ?? d);
                    next[idx] = e.target.value;
                    update({ labels: next, showLabels: true });
                  }}
                  className="h-9 w-12 rounded-sm border border-line bg-paper text-center font-semibold text-ink"
                />
              ))}
            </div>
          )}
        </>
      )}

      {!isCirc && (
        <CheckRow
          label="Codage (angles droits, égalités)"
          checked={Boolean(meta.showCoding)}
          onChange={(showCoding) => update({ showCoding })}
        />
      )}

      {isCirc && (
        <CheckRow
          label="Afficher un rayon en pointillés"
          checked={Boolean(meta.showRadius)}
          onChange={(showRadius) => update({ showRadius })}
        />
      )}

      {isQuad && (
        <CheckRow
          label="Afficher les diagonales"
          checked={Boolean(meta.showDiagonals)}
          onChange={(showDiagonals) => update({ showDiagonals })}
        />
      )}

      {isTri && (
        <div className="border-t border-line pt-2">
          <p className="mb-1.5 text-xs font-medium text-muted">Droites remarquables</p>
          <div className="grid grid-cols-2 gap-1.5">
            <CheckRow label="Hauteurs" checked={Boolean(meta.showHeights)} onChange={(showHeights) => update({ showHeights })} />
            <CheckRow label="Médianes" checked={Boolean(meta.showMedians)} onChange={(showMedians) => update({ showMedians })} />
            <CheckRow
              label="Médiatrices"
              checked={Boolean(meta.showPerpBisectors)}
              onChange={(showPerpBisectors) => update({ showPerpBisectors })}
            />
            <CheckRow
              label="Bissectrices"
              checked={Boolean(meta.showBisectors)}
              onChange={(showBisectors) => update({ showBisectors })}
            />
          </div>
        </div>
      )}

      <div className="border-t border-line pt-2">
        <CheckRow
          label="Fond coloré"
          checked={Boolean(meta.fillColor)}
          onChange={(on) => update({ fillColor: on ? ink.color : null, fillOpacity: meta.fillOpacity ?? 0.16 })}
        />
        {meta.fillColor && (
          <div className="mt-2 flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              {PEN_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => update({ fillColor: c.value })}
                  className={`h-6 w-6 rounded-full border-2 ${meta.fillColor === c.value ? "border-ink" : "border-line"}`}
                  style={{ background: c.value }}
                  title={c.label}
                />
              ))}
            </div>
            <label className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>Opacité ({Math.round((meta.fillOpacity ?? 0.16) * 100)} %)</span>
              <input
                type="range"
                min={0.08}
                max={0.75}
                step={0.04}
                value={meta.fillOpacity ?? 0.16}
                onChange={(e) => update({ fillOpacity: Number(e.target.value) })}
                className="w-32 accent-accent"
              />
            </label>
          </div>
        )}
      </div>

      {Boolean(meta.rot) && (
        <button
          type="button"
          onClick={() => update({ rot: 0 })}
          className="h-9 rounded-sm border border-line text-xs text-ink-soft hover:bg-paper-deep"
        >
          Remettre droit (0°)
        </button>
      )}
    </div>
  );
}

function SegButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-9 rounded-sm px-2 text-xs font-medium transition-colors ${
        active ? "bg-accent text-on-accent" : "border border-line bg-paper text-ink hover:bg-paper-deep"
      }`}
    >
      {children}
    </button>
  );
}

function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-accent"
      />
      <span>{label}</span>
    </label>
  );
}

function Stepper({
  value,
  min,
  max,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  label?: string;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1, min, max))}
        className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-line hover:bg-paper-deep disabled:opacity-40"
      >
        <Minus size={14} />
      </button>
      <span className="min-w-11 text-center font-semibold">{label ?? value}</span>
      <button
        type="button"
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1, min, max))}
        className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-line hover:bg-paper-deep disabled:opacity-40"
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

function NumInput({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5 text-xs text-muted">
      {label}
      <input
        type="number"
        step="any"
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
        className="h-9 w-full rounded-sm border border-line bg-paper px-2 text-sm text-ink"
      />
    </label>
  );
}
