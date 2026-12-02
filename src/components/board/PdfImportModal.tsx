import { useEffect, useMemo, useState } from "react";
import { Check, FileText, X } from "lucide-react";
import { parsePageRangeInput, renderPdfThumbnails, type PdfThumb } from "@/lib/board/pdf";
import { useBoard } from "@/lib/board/store";

export function PdfImportModal() {
  const pending = useBoard((s) => s.pendingPdf);
  const [thumbs, setThumbs] = useState<Record<number, PdfThumb>>({});
  const [selected, setSelected] = useState<number[]>([1]);
  const [rangeText, setRangeText] = useState("1");

  useEffect(() => {
    if (!pending) return;
    setThumbs({});
    setSelected([1]);
    setRangeText("1");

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
                Choisir les pages à insérer
              </h2>
              <p className="truncate text-xs text-muted">
                {pending.name} — {pending.total} pages (insérées au format A4)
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

        {/* Quick selection toolbar */}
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

        {/* Thumbnails grid */}
        <div className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4">
          {pageNums.map((num) => {
            const thumb = thumbs[num];
            const isSelected = selectedSet.has(num);
            return (
              <button
                key={num}
                type="button"
                onClick={() => togglePage(num)}
                aria-pressed={isSelected}
                className={`group relative flex flex-col overflow-hidden rounded-md border-2 bg-white text-left transition-all ${
                  isSelected
                    ? "border-accent ring-2 ring-accent/25"
                    : "border-line opacity-75 hover:border-ink/40 hover:opacity-100"
                }`}
              >
                <div className="relative flex aspect-[210/297] w-full items-center justify-center bg-paper-deep/40">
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
                </div>

                <div
                  className={`flex items-center justify-between px-2.5 py-1.5 text-xs font-medium ${
                    isSelected ? "bg-accent/10 text-accent" : "bg-paper text-ink-soft"
                  }`}
                >
                  <span>Page {num}</span>
                  {isSelected && <span className="text-[11px]">Sélectionnée</span>}
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-line bg-paper px-4 py-3">
          <span className="text-xs text-muted">
            {selected.length === 0
              ? "Touchez les pages à insérer."
              : `${selected.length} page${selected.length > 1 ? "s" : ""} sélectionnée${selected.length > 1 ? "s" : ""} (${formatRanges(selected)})`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => useBoard.getState().cancelPendingPdf()}
              className="h-9 rounded-sm border border-line px-3 text-sm font-medium hover:bg-paper-deep"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={selected.length === 0}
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
