export type PdfThumb = {
  pageNum: number;
  src: string;
  w: number;
  h: number;
};

export type RasterizedPdfPage = {
  src: string;
  w: number;
  h: number;
  pageNum: number;
};

async function openPdfDoc(data: ArrayBuffer) {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default as string;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  // Clone the buffer so pdfjs transferring it to the worker never detaches the caller's ArrayBuffer.
  const copy = new Uint8Array(data.slice(0));
  return pdfjs.getDocument({ data: copy }).promise;
}

export async function getPdfPageCount(data: ArrayBuffer): Promise<number> {
  const pdf = await openPdfDoc(data);
  const total = pdf.numPages;
  await pdf.destroy();
  return total;
}

export async function renderPdfThumbnails(
  data: ArrayBuffer,
  onThumb: (thumb: PdfThumb) => void,
  signal?: AbortSignal,
): Promise<number> {
  const pdf = await openPdfDoc(data);
  const total = pdf.numPages;
  try {
    for (let i = 1; i <= total; i++) {
      if (signal?.aborted) break;
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(0.6, 260 / base.width);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      if (signal?.aborted) break;
      onThumb({
        pageNum: i,
        src: canvas.toDataURL("image/jpeg", 0.72),
        w: canvas.width,
        h: canvas.height,
      });
    }
  } finally {
    await pdf.destroy();
  }
  return total;
}

export async function rasterizePdfPages(
  data: ArrayBuffer,
  pageNumbers: number[],
): Promise<{ pages: RasterizedPdfPage[]; total: number }> {
  const pdf = await openPdfDoc(data);
  const total = pdf.numPages;
  const uniqueSorted = [...new Set(pageNumbers)]
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= total)
    .sort((a, b) => a - b);
  const pages: RasterizedPdfPage[] = [];

  try {
    for (const i of uniqueSorted) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2.1, 1600 / base.width);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      pages.push({
        src: canvas.toDataURL("image/jpeg", 0.9),
        w: canvas.width,
        h: canvas.height,
        pageNum: i,
      });
    }
  } finally {
    await pdf.destroy();
  }
  return { pages, total };
}

export async function rasterizePdf(
  data: ArrayBuffer,
  range?: { from?: number; to?: number },
): Promise<{ pages: RasterizedPdfPage[]; total: number }> {
  const total = await getPdfPageCount(data);
  const start = Math.max(1, Math.min(total, range?.from ?? 1));
  const end = Math.max(start, Math.min(total, range?.to ?? Math.min(total, start + 19)));
  const nums: number[] = [];
  for (let i = start; i <= end; i++) nums.push(i);
  return rasterizePdfPages(data, nums);
}

/** Parse a French/standard page selection like "1, 3-5, 8" into sorted unique 1-based page numbers. */
export function parsePageRangeInput(raw: string, total: number): number[] {
  const out = new Set<number>();
  const parts = raw.split(/[,;\s]+/).filter(Boolean);
  for (const part of parts) {
    const match = /^(\d+)\s*[-–]\s*(\d+)$/.exec(part);
    if (match) {
      const a = Math.max(1, Math.min(total, Number(match[1])));
      const b = Math.max(1, Math.min(total, Number(match[2])));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let i = lo; i <= hi; i++) out.add(i);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= total) out.add(n);
    }
  }
  return [...out].sort((a, b) => a - b);
}
