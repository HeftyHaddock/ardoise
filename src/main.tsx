import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { BoardApp } from "@/components/board/BoardApp";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Service worker registration failed (e.g. non-HTTPS local origin)
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BoardApp />
  </StrictMode>,
);
