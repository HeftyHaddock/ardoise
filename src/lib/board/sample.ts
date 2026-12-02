import { uid } from "./geometry.ts";
import type { BoardFile } from "./types.ts";

export function createStarter(): BoardFile {
  const id = uid();
  return {
    version: 2,
    activeId: id,
    images: {},
    ui: {
      tool: "pen",
      activeShape: "line",
      shapeCoding: true,
      shapeFill: false,
      dashed: false,
      railSide: "left",
      textFont: "sans",
      pen: { color: "#1a2332", width: 3.5 },
      marker: { color: "#f5d742", width: 16 },
      stick: true,
    },
    pages: [
      {
        id,
        name: "Feuille 1",
        orientation: "16:9",
        grid: "petits",
        paper: "white",
        camera: { x: 12, y: 10, zoom: 0.9 },
        docs: [],
        inks: [],
        widgets: [],
        instruments: [],
      },
    ],
  };
}
