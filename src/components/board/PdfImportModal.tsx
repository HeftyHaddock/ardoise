import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Crop, FileText, Plus, X } from "lucide-react";
import {
  clampCropRect,
  parsePageRangeInput,
  renderPdfPagePreview,
  renderPdfThumbnails,
  type PdfCropRect,
  type PdfThumb,
} from "@/lib/board/pdf";
import { useBoard } from "@/lib/board/store";

type DragKind =
  | { mode: "new"; startX: number; startY: number }
  | { mode: "move"; startX: number; startY: number; orig: PdfCropRect }
  | { mode: "handle"; handle: "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w"; orig: PdfCropRect };

const DEFAULT_CROP: PdfCropRect = { x: 0.06, y: 0.08, w: 0.88, h: 0.38 };

export function PdfImportModal() {
  const pending = useBoard((s) => s.pendingPdf);
  const busy = useBoard((s) => s.busy);
  const [thumbs, setThumbs] = useState<Record<number, PdfThumb>>({});
  const [selected, setSelected] = useState<number[]>([1]);
  const [rangeText, setRangeText] = useState("1");

  // Crop mode state
  const [cropPage, setCropPage] = useState<number | null>(null);
  const [cropPreview, setCropPreview] = useState<PdfThumb | null>(null);
  const [cropLoading, setCropLoading] = useState(false);
  const [crop, setCrop] = useState<PdfCropRect>(DEFAULT_CROP);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; kind: DragKind } | null>(null);

  useEffect(() => {
    if (!pending) return;
    setThumbs({});
    setSelected([1]);
    setRangeText("1");
    setCropPage(null);
    setCropPreview(null);
    setCrop(DEFAULT_CROP);

    const ac = new AbortController();
    void renderPdfThumbnails(
      pending.data,
      (thumb) => {
        setThumbs((prev) => ({ ...prev, [thumb.pageNum]: thumb }));
      },
      ac.signal,
    ).catch(() => undefined);

    return () => {
      ac.abort();
    };
  }, [pending]);

  useEffect(() => {
    if (!pending || cropPage === null) return;
    let alive = true;
    setCropLoading(true);
    setCrop(DEFAULT_CROP);
    void renderPdfPagePreview(pending.data, cropPage)
      .then((shot) => {
        if (!alive) return;
        setCropPreview(shot);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setCropLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [pending, cropPage]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  if (!pending) return null;

  const pageNums = Array.from({ length: pending.total }, (_, i) => i + 1);

  const applySelection = (nums: number[]) => {
    const clean = [...new Set(nums)].filter((n) => n >= 1 && n <= pending.total).sort((a, b) => a - b);
    setSelected(clean);
    setRangeText(formatRanges(clean));
  };

  const togglePage = (num: number) => {
    if (selectedSet.has(num)) {
      applySelection(selected.filter((n) => n !== num));
    } else {
      applySelection([...selected, num]);
    }
  };

  const handleRangeChange = (value: string) => {
    setRangeText(value);
    const parsed = parsePageRangeInput(value, pending.total);
    setSelected(parsed);
  };

  const normOf = (e: React.PointerEvent) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height))),
    };
  };

  const startDrag = (e: React.PointerEvent, kind: DragKind) => {
    e.stopPropagation();
    e.preventDefault();
    stageRef.current?.setPointerCapture(e.pointerId);
    dragRef.current = { pointerId: e.pointerId, kind };
  };

  const onStageDown = (e: React.PointerEvent) => {
    const p = normOf(e);
    startDrag(e, { mode: "new", startX: p.x, startY: p.y });
    setCrop({ x: p.x, y: p.y, w: 0.01, h: 0.01 });
  };

  const onStageMove = (e: React.PointerEvent) => {
    const activeDrag = dragRef.current;
    if (!activeDrag || activeDrag.pointerId !== e.pointerId) return;
    e.preventDefault();
    const p = normOf(e);
    const { kind } = activeDrag;

    if (kind.mode === "new") {
      setCrop(
        clampCropRect(
          {
            x: Math.min(kind.startX, p.x),
            y: Math.min(kind.startY, p.y),
            w: Math.abs(p.x - kind.startX),
            h: Math.abs(p.y - kind.startY),
          },
          0.02,
        ),
      );
      return;
    }

    if (kind.mode === "move") {
      const dx = p.x - kind.startX;
      const dy = p.y - kind.startY;
      const nx = Math.max(0, Math.min(1 - kind.orig.w, kind.orig.x + dx));
      const ny = Math.max(0, Math.min(1 - kind.orig.h, kind.orig.y + dy));
      setCrop({ x: nx, y: ny, w: kind.orig.w, h: kind.orig.h });
      return;
    }

    // Handle resize
    const o = kind.orig;
    let x1 = o.x;
    let y1 = o.y;
    let x2 = o.x + o.w;
    let y2 = o.y + o.h;
    const min = 0.05;

    if (kind.handle.includes("w")) x1 = Math.min(x2 - min, Math.max(0, p.x));
    if (kind.handle.includes("e")) x2 = Math.max(x1 + min, Math.min(1, p.x));
    if (kind.handle.includes("n")) y1 = Math.min(y2 - min, Math.max(0, p.y));
    if (kind.handle.includes("s")) y2 = Math.max(y1 + min, Math.min(1, p.y));

    setCrop({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  };

  const onStageUp = (e: React.PointerEvent) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      stageRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
    setCrop((prev) => clampCropRect(prev, 0.04));
  };

  // ==================== CROP MODE ====================
  if (cropPage !== null) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-rail/70 p-2 backdrop-blur-[2px] sm:p-5"
        onClick={() => useBoard.getState().cancelPendingPdf()}
      >
        <div
          className="flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-line bg-paper text-ink shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Crop Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCropPage(null)}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-line bg-paper px-2.5 text-xs font-medium hover:bg-paper-deep"
              >
                <ArrowLeft size={15} /> Pages
              </button>
              <div className="min-w-0">
                <h2 className="flex items-center gap-1.5 font-display text-base leading-tight sm:text-lg">
                  <Crop size={17} className="text-accent" /> Recadrer un extrait
                </h2>
                <p className="hidden text-xs text-muted sm:block">
                  Glissez au doigt ou au stylet autour de l’exercice / encadré voulu.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {pending.total > 1 && (
                <div className="flex items-center rounded-sm border border-line bg-paper-deep/60">
                  <button
                    type="button"
                    disabled={cropPage <= 1}
                    onClick={() => setCropPage((p) => Math.max(1, (p ?? 1) - 1))}
                    aria-label="Page précédente"
                    className="inline-flex h-8 w-8 items-center justify-center hover:bg-paper-deep disabled:opacity-35"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="px-2 text-xs font-semibold">
                    Page {cropPage} / {pending.total}
                  </span>
                  <button
                    type="button"
                    disabled={cropPage >= pending.total}
                    onClick={() => setCropPage((p) => Math.min(pending.total, (p ?? 1) + 1))}
                    aria-label="Page suivante"
                    className="inline-flex h-8 w-8 items-center justify-center hover:bg-paper-deep disabled:opacity-35"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => useBoard.getState().cancelPendingPdf()}
                aria-label="Fermer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted hover:bg-paper-deep hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Interactive Crop Stage */}
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-rail/15 p-3 sm:p-5">
            {cropLoading || !cropPreview ? (
              <div className="flex h-64 items-center justify-center text-sm text-muted">
                Chargement de la page {cropPage}…
              </div>
            ) : (
              <div
                ref={stageRef}
                onPointerDown={onStageDown}
                onPointerMove={onStageMove}
                onPointerUp={onStageUp}
                onPointerCancel={onStageUp}
                className="relative inline-block cursor-crosshair touch-none select-none overflow-hidden rounded-xs shadow-lg ring-1 ring-ink/15"
              >
                <img
                  src={cropPreview.src}
                  alt={`Page ${cropPage}`}
                  draggable={false}
                  className="pointer-events-none block max-h-[62dvh] w-auto max-w-full select-none"
                />

                {/* Dimmed outside mask (4 regions) */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 bg-rail/45"
                  style={{ height: `${crop.y * 100}%` }}
                />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-rail/45"
                  style={{ height: `${Math.max(0, (1 - crop.y - crop.h) * 100)}%` }}
                />
                <div
                  className="pointer-events-none absolute left-0 bg-rail/45"
                  style={{
                    top: `${crop.y * 100}%`,
                    height: `${crop.h * 100}%`,
                    width: `${crop.x * 100}%`,
                  }}
                />
                <div
                  className="pointer-events-none absolute right-0 bg-rail/45"
                  style={{
                    top: `${crop.y * 100}%`,
                    height: `${crop.h * 100}%`,
                    width: `${Math.max(0, (1 - crop.x - crop.w) * 100)}%`,
                  }}
                />

                {/* Draggable Crop Box */}
                <div
                  onPointerDown={(e) => {
                    const p = normOf(e);
                    startDrag(e, { mode: "move", startX: p.x, startY: p.y, orig: crop });
                  }}
                  className="absolute cursor-move border-2 border-accent shadow-[0_0_0_1px_rgba(255,255,255,0.85)]"
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                >
                  {/* 4 generous touch/stylus corner handles */}
                  {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                    <div
                      key={corner}
                      onPointerDown={(e) => startDrag(e, { mode: "handle", handle: corner, orig: crop })}
                      className={`absolute flex h-8 w-8 items-center justify-center ${
                        corner === "nw"
                          ? "-top-4 -left-4 cursor-nwse-resize"
                          : corner === "ne"
                            ? "-top-4 -right-4 cursor-nesw-resize"
                            : corner === "sw"
                              ? "-bottom-4 -left-4 cursor-nesw-resize"
                              : "-bottom-4 -right-4 cursor-nwse-resize"
                      }`}
                    >
                      <span className="h-4 w-4 rounded-full border-2 border-white bg-accent shadow-md" />
                    </div>
                  ))}

                  {/* 4 edge handles for easy vertical/horizontal adjustment */}
                  {(["n", "s", "e", "w"] as const).map((edge) => (
                    <div
                      key={edge}
                      onPointerDown={(e) => startDrag(e, { mode: "handle", handle: edge, orig: crop })}
                      className={`absolute flex items-center justify-center ${
                        edge === "n"
                          ? "-top-3.5 left-1/2 h-7 w-12 -translate-x-1/2 cursor-ns-resize"
                          : edge === "s"
                            ? "-bottom-3.5 left-1/2 h-7 w-12 -translate-x-1/2 cursor-ns-resize"
                            : edge === "w"
                              ? "top-1/2 -left-3.5 h-12 w-7 -translate-y-1/2 cursor-ew-resize"
                              : "top-1/2 -right-3.5 h-12 w-7 -translate-y-1/2 cursor-ew-resize"
                      }`}
                    >
                      <span
                        className={`rounded-full border border-white bg-accent shadow-xs ${
                          edge === "n" || edge === "s" ? "h-1.5 w-6" : "h-6 w-1.5"
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Crop Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper px-4 py-3">
            <button
              type="button"
              onClick={() => setCrop({ x: 0.02, y: 0.02, w: 0.96, h: 0.96 })}
              className="h-9 rounded-sm border border-line px-3 text-xs font-medium hover:bg-paper-deep"
            >
              Toute la page
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void useBoard.getState().insertPdfCrop(cropPage, crop, true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-accent/50 bg-paper px-3 text-xs font-semibold text-accent hover:bg-accent/10 disabled:opacity-40 sm:text-sm"
              >
                <Plus size={15} /> Insérer et couper un autre
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void useBoard.getState().insertPdfCrop(cropPage, crop, false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-accent px-4 text-xs font-semibold text-on-accent hover:opacity-95 disabled:opacity-40 sm:text-sm"
              >
                <Crop size={15} /> Insérer l’extrait sur la feuille
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== PAGES PICKER MODE ====================
  const firstSelectedPage = selected[0] ?? 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-rail/65 p-3 backdrop-blur-[2px] sm:p-6"
      onClick={() => useBoard.getState().cancelPendingPdf()}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-line bg-paper text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText size={20} className="shrink-0 text-accent" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg leading-tight">
                {pending.total === 1 ? "Importer ce PDF" : "Choisir les pages ou recadrer un extrait"}
              </h2>
              <p className="truncate text-xs text-muted">
                {pending.name} — {pending.total} page{pending.total > 1 ? "s" : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => useBoard.getState().cancelPendingPdf()}
            aria-label="Annuler"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted hover:bg-paper-deep hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        {/* Quick selection toolbar (when multiple pages) */}
        {pending.total > 1 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper-deep/50 px-4 py-2.5">
            <button
              type="button"
              onClick={() => applySelection([1])}
              className={`h-8 rounded-sm border px-2.5 text-xs font-medium transition-colors ${
                selected.length === 1 && selected[0] === 1
                  ? "border-accent bg-accent text-on-accent"
                  : "border-line bg-paper hover:bg-paper-deep"
              }`}
            >
              Page 1 seule
            </button>
            <button
              type="button"
              onClick={() => applySelection(pageNums)}
              className={`h-8 rounded-sm border px-2.5 text-xs font-medium transition-colors ${
                selected.length === pending.total
                  ? "border-accent bg-accent text-on-accent"
                  : "border-line bg-paper hover:bg-paper-deep"
              }`}
            >
              Toutes ({pending.total})
            </button>
            <button
              type="button"
              onClick={() => applySelection([])}
              className="h-8 rounded-sm border border-line bg-paper px-2.5 text-xs font-medium hover:bg-paper-deep"
            >
              Aucune
            </button>

            <label className="ml-auto flex items-center gap-2 text-xs text-muted">
              <span className="hidden sm:inline">Pages :</span>
              <input
                type="text"
                value={rangeText}
                onChange={(e) => handleRangeChange(e.target.value)}
                placeholder="ex : 1, 3-5"
                className="h-8 w-36 rounded-sm border border-line bg-paper px-2 text-xs text-ink outline-none focus:border-accent sm:w-44"
              />
            </label>
          </div>
        )}

        {/* Thumbnails grid */}
        <div
          className={`grid flex-1 gap-3 overflow-y-auto p-4 ${
            pending.total === 1
              ? "grid-cols-1 place-items-center"
              : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
          }`}
        >
          {pageNums.map((num) => {
            const thumb = thumbs[num];
            const isSelected = selectedSet.has(num);
            return (
              <div
                key={num}
                className={`group relative flex flex-col overflow-hidden rounded-md border-2 bg-white transition-all ${
                  pending.total === 1 ? "w-full max-w-xs" : "w-full"
                } ${
                  isSelected
                    ? "border-accent ring-2 ring-accent/25"
                    : "border-line opacity-80 hover:border-ink/40 hover:opacity-100"
                }`}
              >
                <button
                  type="button"
                  onClick={() => togglePage(num)}
                  aria-pressed={isSelected}
                  className="relative flex aspect-[210/297] w-full items-center justify-center bg-paper-deep/40 text-left"
                >
                  {thumb ? (
                    <img
                      src={thumb.src}
                      alt={`Page ${num}`}
                      className="h-full w-full object-contain"
                      draggable={false}
                    />
                  ) : (
                    <span className="text-xs text-muted">Aperçu…</span>
                  )}

                  {/* Selection check badge */}
                  <span
                    className={`absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold shadow-xs transition-colors ${
                      isSelected
                        ? "border-accent bg-accent text-on-accent"
                        : "border-ink/30 bg-white/90 text-transparent group-hover:border-ink/60"
                    }`}
                  >
                    <Check size={14} strokeWidth={3} />
                  </span>
                </button>

                <div
                  className={`flex items-center justify-between gap-1 px-2 py-1.5 text-xs font-medium ${
                    isSelected ? "bg-accent/10 text-accent" : "bg-paper text-ink-soft"
                  }`}
                >
                  <button type="button" onClick={() => togglePage(num)} className="truncate text-left">
                    Page {num}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCropPage(num)}
                    title={`Recadrer un extrait de la page ${num}`}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-sm border border-line bg-paper px-2 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent"
                  >
                    <Crop size={12} /> Recadrer
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper px-4 py-3">
          <span className="text-xs text-muted">
            {selected.length === 0
              ? "Touchez les pages à insérer ou cliquez « Recadrer »."
              : `${selected.length} page${selected.length > 1 ? "s" : ""} (${formatRanges(selected)})`}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCropPage(firstSelectedPage)}
              className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-accent/50 bg-paper px-3 text-sm font-semibold text-accent hover:bg-accent/10"
            >
              <Crop size={15} /> Recadrer extrait (p.{firstSelectedPage})
            </button>
            <button
              type="button"
              disabled={selected.length === 0 || Boolean(busy)}
              onClick={() => void useBoard.getState().confirmPendingPdf(selected)}
              className="h-9 rounded-sm bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-95 disabled:opacity-40"
            >
              Insérer {selected.length || ""} page{selected.length > 1 ? "s" : ""} (A4)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatRanges(nums: number[]): string {
  if (!nums.length) return "";
  const sorted = [...nums].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0]!;
  let prev = start;
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i]!;
    if (cur === prev + 1) {
      prev = cur;
    } else {
      parts.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(", ");
}
