import { useState, type MouseEvent } from "react";
import { X } from "lucide-react";
import { useStore, set } from "../store";
import { activate, keepOpen, closeAll, closeOthers, closeTab, copyPath, dropInEditor, moveTab, openToSide } from "../actions";
import { fs } from "../lib/fs";
import { editorZoneAt, showEditorZone, type EditorZone } from "../lib/editorDrop";
import { FileIcon } from "./FileIcon";
import { bindingLabel } from "../commands";

// Tabs are dragged with mouse events because Tauri takes over native drag and drop to receive Finder
// files. Over the tab bar they reorder; over the editor they open on that side. A press that doesn't
// turn into a drag activates the tab on release, so dragging doesn't change what each pane shows.
function pressTab(e: MouseEvent, path: string, name: string, setDragging: (path: string | null) => void) {
  const { clientX: startX, clientY: startY } = e;
  let ghost: HTMLElement | null = null;
  let zone: EditorZone | null = null;

  const move = (ev: globalThis.MouseEvent) => {
    if (!ghost) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
      ghost = document.createElement("div");
      ghost.className = "tree-drag-ghost";
      ghost.textContent = name;
      document.body.appendChild(ghost);
      document.body.classList.add("tree-dragging");
      setDragging(path);
    }
    ghost.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 8}px)`;
    const hit = editorZoneAt(ev.clientX, ev.clientY);
    zone = hit?.zone ?? null;
    showEditorZone(hit);
    const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>(".tab");
    const target = over?.dataset.path;
    if (!over || !target || target === path) return;
    const paths = useStore.getState().tabs.map((t) => t.path);
    const box = over.getBoundingClientRect();
    const pastMiddle = ev.clientX > box.left + box.width / 2;
    // Wait for the middle of the tab, or tabs of different widths would keep swapping back and forth.
    if (paths.indexOf(target) > paths.indexOf(path) === pastMiddle) moveTab(path, target);
  };
  const finish = (drop: boolean) => {
    window.removeEventListener("mousemove", move, true);
    window.removeEventListener("mouseup", up, true);
    window.removeEventListener("keydown", key, true);
    const dragged = !!ghost;
    ghost?.remove();
    showEditorZone(null);
    document.body.classList.remove("tree-dragging");
    setDragging(null);
    if (!drop) return;
    if (!dragged) activate(path);
    else {
      keepOpen(path);
      if (zone !== null) dropInEditor(path, zone);
    }
  };
  const up = () => finish(true);
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopPropagation();
    finish(false);
  };
  window.addEventListener("mousemove", move, true);
  window.addEventListener("mouseup", up, true);
  window.addEventListener("keydown", key, true);
}

export function Tabs() {
  const tabs = useStore((s) => s.tabs);
  const active = useStore((s) => s.active);
  const [dragging, setDragging] = useState<string | null>(null);

  if (!tabs.length) return null;

  const dupes = new Set(tabs.map((t) => t.name).filter((n, i, all) => all.indexOf(n) !== i));

  return (
    <div className="tabbar">
      {tabs.map((t) => {
        const parent = t.path.split("/").slice(-2, -1)[0];
        return (
          <div
            key={t.path}
            className={`tab${t.path === active ? " active" : ""}${t.preview ? " preview" : ""}${t.dirty ? " dirty" : ""}${dragging === t.path ? " dragging" : ""}`}
            title={t.path}
            data-path={t.path}
            onDoubleClick={() => keepOpen(t.path)}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                closeTab(t.path);
              } else if (e.button === 0 && !e.ctrlKey) pressTab(e, t.path, t.name, setDragging);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              set({
                menu: {
                  x: e.clientX,
                  y: e.clientY,
                  items: [
                    { label: "Close", shortcut: bindingLabel("close-tab"), run: () => closeTab(t.path) },
                    { label: "Close Others", run: () => closeOthers(t.path) },
                    { label: "Close All", run: closeAll },
                    "separator",
                    { label: "Open to the Side", run: () => openToSide(t.path) },
                    "separator",
                    { label: "Copy Path", run: () => copyPath(t.path) },
                    { label: "Copy Relative Path", run: () => copyPath(t.path, true) },
                    { label: "Reveal in Finder", run: () => fs.reveal(t.path) },
                  ],
                },
              });
            }}
          >
            <FileIcon path={t.path} size={14} />
            <span className="tab-name">{t.name}</span>
            {dupes.has(t.name) && parent && <span className="tab-hint">{parent}</span>}
            <button
              className="tab-close"
              title={bindingLabel("close-tab") ? `Close (${bindingLabel("close-tab")})` : "Close"}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                closeTab(t.path);
              }}
            >
              <span className="tab-dot" />
              <X size={12} strokeWidth={2} className="tab-x" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
