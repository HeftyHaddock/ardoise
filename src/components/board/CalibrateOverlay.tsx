import { useRef, useState } from "react";
import { Crosshair } from "lucide-react";
import { useBoard } from "@/lib/board/store";

const TARGETS = [0.14, 0.5, 0.86];

export function CalibrateOverlay() {
  const calibration = useBoard((s) => s.calibration);
  const [step, setStep] = useState(0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const samples = useRef<{ raw: { x: number; y: number }; expected: { x: number; y: number } }[]>([]);
  const crossRef = useRef<HTMLDivElement>(null);
  const col = step % 3;
  const row = Math.floor(step / 3);

  return (
    <div
      className="fixed inset-0 z-50 bg-paper"
      onPointerMove={(e) => setCursor({ x: e.clientX, y: e.clientY })}
      onPointerDown={(e) => {
        const cross = crossRef.current;
        if (!cross) return;
        const rect = cross.getBoundingClientRect();
        samples.current.push({
          raw: { x: e.clientX, y: e.clientY },
          expected: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        });
        if (samples.current.length >= 9) {
          useBoard.getState().setCalibration({
            samples: samples.current,
            vw: window.innerWidth,
            vh: window.innerHeight,
          });
          useBoard.getState().setCalibrateOpen(false);
          useBoard.getState().showNotice("Calibrage du stylet enregistré.");
          return;
        }
        setStep(samples.current.length);
      }}
    >
      <div
        className="absolute top-3 right-3 left-3 flex flex-wrap items-start justify-between gap-3"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div>
          <p className="font-display text-2xl">Calibrer le stylet</p>
          <p className="mt-1 max-w-xl text-sm text-ink-soft">
            Touchez le centre de la croix là où vous la voyez. Point {step + 1} sur 9. Ne suivez pas le curseur s’il est décalé.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {calibration && (
            <button
              type="button"
              className="h-10 rounded-sm border border-accent px-3 text-sm text-accent hover:bg-paper-deep"
              onClick={() => {
                useBoard.getState().setCalibration(null);
                useBoard.getState().setCalibrateOpen(false);
                useBoard.getState().showNotice("Calibrage désactivé.");
              }}
            >
              Désactiver
            </button>
          )}
          <button
            type="button"
            className="h-10 rounded-sm border border-line px-3 text-sm hover:bg-paper-deep"
            onClick={() => {
              samples.current = [];
              setStep(0);
            }}
          >
            Recommencer
          </button>
          <button
            type="button"
            className="h-10 rounded-sm bg-rail px-3 text-sm text-chalk"
            onClick={() => useBoard.getState().setCalibrateOpen(false)}
          >
            Annuler
          </button>
        </div>
      </div>

      <div
        ref={crossRef}
        className="absolute flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center text-accent"
        style={{ left: `${TARGETS[col]! * 100}%`, top: `${TARGETS[row]! * 100}%` }}
      >
        <Crosshair size={56} />
      </div>

      {cursor && (
        <div
          className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink"
          style={{ left: cursor.x, top: cursor.y }}
        />
      )}
    </div>
  );
}
