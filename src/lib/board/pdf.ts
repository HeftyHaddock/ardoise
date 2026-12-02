export async function rasterizePdf(
  data: ArrayBuffer,
  range?: { from?: number; to?: number },
): Promise<{
  pages: { src: string; w: number; h: number; pageNum: number }[];
  total: number;
}> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default as string;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data });
  const pdf = await task.promise;
  const total = pdf.numPages;
  const start = Math.max(1, Math.min(total, range?.from ?? 1));
  const end = Math.max(start, Math.min(total, range?.to ?? Math.min(total, start + 19)));
  const pages: { src: string; w: number; h: number; pageNum: number }[] = [];

  for (let i = start; i <= end; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 1600 / base.width);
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
      src: canvas.toDataURL("image/jpeg", 0.88),
      w: canvas.width,
      h: canvas.height,
      pageNum: i,
    });
  }
  return { pages, total };
}
