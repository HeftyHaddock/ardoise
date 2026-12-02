const SHARE_CACHE_NAME = "ardoise-v2-shared-files";
const SHARE_MANIFEST_URL = "./__shared__/manifest.json";

type SharedEntry = {
  url: string;
  name: string;
  type: string;
};

/** Pick up any files delivered via Android PWA Share Target (stored in Cache Storage by sw.js). */
export async function consumeSharedFiles(): Promise<File[]> {
  if (typeof window === "undefined" || !("caches" in window)) return [];

  // Clean ?shared=1 from address bar immediately if present
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("shared")) {
      url.searchParams.delete("shared");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
  } catch {
    // Ignore history errors
  }

  try {
    const hasCache = await caches.has(SHARE_CACHE_NAME);
    if (!hasCache) return [];
    const cache = await caches.open(SHARE_CACHE_NAME);
    const manifestUrl = new URL(SHARE_MANIFEST_URL, window.location.href).toString();
    const manifestResp = await cache.match(manifestUrl);
    if (!manifestResp) {
      await caches.delete(SHARE_CACHE_NAME);
      return [];
    }
    const entries = (await manifestResp.json()) as SharedEntry[];
    const files: File[] = [];
    for (const entry of entries) {
      const resp = await cache.match(entry.url);
      if (!resp) continue;
      const blob = await resp.blob();
      files.push(new File([blob], entry.name || "document.pdf", { type: entry.type || blob.type }));
    }
    await caches.delete(SHARE_CACHE_NAME);
    return files;
  } catch {
    return [];
  }
}

type LaunchParamsLike = {
  files?: Array<{ getFile: () => Promise<File> }>;
};

type WindowWithLaunchQueue = Window & {
  launchQueue?: {
    setConsumer: (cb: (params: LaunchParamsLike) => void | Promise<void>) => void;
  };
};

/** Register PWA file_handlers consumer ("Ouvrir avec Ardoise"). */
export function registerLaunchQueueConsumer(onFiles: (files: File[]) => void): void {
  if (typeof window === "undefined") return;
  const lq = (window as WindowWithLaunchQueue).launchQueue;
  if (!lq) return;
  lq.setConsumer(async (params) => {
    if (!params.files?.length) return;
    const files: File[] = [];
    for (const handle of params.files) {
      try {
        files.push(await handle.getFile());
      } catch {
        // Ignore unreadable handle
      }
    }
    if (files.length) onFiles(files);
  });
}
