import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";

function ardoisePwaPrecache(): Plugin {
  let outDir = "dist";
  return {
    name: "ardoise-pwa-precache",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = path.join(outDir, "sw.js");
      if (!fs.existsSync(swPath)) return;

      const files: string[] = ["./"];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else {
            const rel = "./" + path.relative(outDir, full).replace(/\\/g, "/");
            if (rel !== "./sw.js" && !rel.endsWith(".map")) {
              files.push(rel);
            }
          }
        }
      };
      walk(outDir);
      files.sort();

      const hash = crypto.createHash("sha256").update(files.join("|")).digest("hex").slice(0, 10);
      const raw = fs.readFileSync(swPath, "utf8");
      const next = raw
        .replace("__BUILD_HASH__", hash)
        .replace("__PRECACHE_URLS__", JSON.stringify(files, null, 2));
      fs.writeFileSync(swPath, next, "utf8");
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), ardoisePwaPrecache()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
});
