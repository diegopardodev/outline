import { get } from "../store";

// Where a file dragged from the tabs or the file tree would open. With a split, 0 and 1 are the
// existing panes; without one, "left" and "right" create the split and "full" just opens the file.
export type EditorZone = 0 | 1 | "left" | "right" | "full";
type Hit = { zone: EditorZone; left: number; top: number; width: number; height: number };

let overlay: HTMLElement | null = null;

export function editorZoneAt(x: number, y: number): Hit | null {
  const el = document.elementFromPoint(x, y);
  const area = el?.closest<HTMLElement>(".editor-split");
  if (!area) return null;
  if (get().split) {
    const pane = el!.closest<HTMLElement>(".pane");
    if (!pane) return null;
    const { left, top, width, height } = pane.getBoundingClientRect();
    return { zone: pane === area.firstElementChild ? 0 : 1, left, top, width, height };
  }
  const { left, top, width, height } = area.getBoundingClientRect();
  if (!get().active) return { zone: "full", left, top, width, height };
  const at = (x - left) / width;
  if (at < 1 / 3) return { zone: "left", left, top, width: width / 2, height };
  if (at > 2 / 3) return { zone: "right", left: left + width / 2, top, width: width / 2, height };
  return { zone: "full", left, top, width, height };
}

export function showEditorZone(hit: Hit | null) {
  if (!hit) {
    overlay?.remove();
    overlay = null;
    return;
  }
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "editor-drop-zone";
    document.body.appendChild(overlay);
  }
  Object.assign(overlay.style, {
    left: `${hit.left}px`,
    top: `${hit.top}px`,
    width: `${hit.width}px`,
    height: `${hit.height}px`,
  });
}
