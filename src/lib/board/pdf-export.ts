import { exportSheet, type ImageMap } from "./render.ts";
import type { Orientation, Page } from "./types.ts";

function pdfPageSpec(orient: Orientation): { format: "a4" | [number, number]; orientation: "portrait" | "landscape"; w: number; h: number } {
  if (orient === "16:9") {
    return { format: [297, 167], orientation: "landscape", w: 297, h: 167 };
  }
  if (orient === "landscape") {
    return { format: "a4", orientation: "landscape", w: 297, h: 210 };
  }
  return { format: "a4", orientation: "portrait", w: 210, h: 297 };
}

export async function downloadSheetsPdf(pages: Page[], images: ImageMap) {
  const { jsPDF } = await import("jspdf");
  const first = pdfPageSpec(pages[0]?.orientation ?? "16:9");
  const pdf = new jsPDF({ unit: "mm", format: first.format, orientation: first.orientation });

  pages.forEach((page, index) => {
    const spec = pdfPageSpec(page.orientation ?? "16:9");
    if (index > 0) pdf.addPage(spec.format, spec.orientation);
    const canvas = exportSheet(page, images);
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.88), "JPEG", 0, 0, spec.w, spec.h);
  });

  pdf.save(pages.length > 1 ? "ardoise-cours.pdf" : `${safeName(pages[0]?.name)}.pdf`);
}

function safeName(name: string | undefined) {
  const cleaned = (name || "feuille")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "feuille";
}
