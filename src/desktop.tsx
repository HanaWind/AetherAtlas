import { useState, useRef, useEffect } from "react";
import {
  Menu,
  Settings,
  FolderOpen,
  PenTool,
  Eye,
  SlidersHorizontal,
  X,
  Download,
} from "lucide-react";

const editable = (e: Event) =>
  (e.target as Element)?.closest?.("input,textarea,[contenteditable=true]");
document.addEventListener("contextmenu", (e) => {
  if (!editable(e)) e.preventDefault();
});
document.addEventListener("selectstart", (e) => {
  if (!editable(e)) e.preventDefault();
});
document.addEventListener("dragstart", (e) => {
  if (!editable(e)) e.preventDefault();
});
window.addEventListener(
  "keydown",
  (e) => {
    if (
      (e.ctrlKey &&
        ["r", "p", "f", "u", "+", "-", "=", "0"].includes(
          e.key.toLowerCase(),
        )) ||
      e.key === "F5" ||
      (e.altKey && ["ArrowLeft", "ArrowRight"].includes(e.key))
    )
      e.preventDefault();
    if (document.querySelector("dialog[open]")) e.stopImmediatePropagation();
  },
  true,
);
document.addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey) e.preventDefault();
  },
  { passive: false },
);
export function ask(
  message: string,
  title = "确认操作",
  action = "继续",
): Promise<boolean> {
  if (document.querySelector("dialog[open]")) return Promise.resolve(false);
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "nativeSheet confirmBox";
    dialog.innerHTML =
      '<h2></h2><p></p><form method="dialog"><button value="no" autofocus>取消</button><button value="yes" class="primary"></button></form>';
    dialog.querySelector("h2")!.textContent = title;
    dialog.querySelector("p")!.textContent = message;
    dialog.querySelector(".primary")!.textContent = action;
    dialog.setAttribute("aria-label", title);
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "yes");
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
const initial = {
  speed: 100,
  detail: 350,
  labels: 100,
  exportWidth: 4800,
  grid: false,
  snap: true,
};
export type Preferences = typeof initial;
export function preferences(): Preferences {
  try {
    return {
      ...initial,
      ...JSON.parse(localStorage.getItem("atlas.prefs") || "{}"),
    };
  } catch {
    return initial;
  }
}
type Props = {
  open: () => void;
  legacy: () => void;
  focus: () => void;
  generate: () => void;
  apply: (p: Preferences) => void;
};
export function DesktopMenu({ open, legacy, focus, generate, apply }: Props) {
  const menu = useRef<HTMLDetailsElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState(preferences);
  function close() {
    menu.current!.open = false;
  }
  function settings() {
    close();
    set(preferences());
    dialog.current!.showModal();
  }
  useEffect(() => {
    const outside = (e: Event) => {
      if (!menu.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.current?.open) {
        close();
        e.stopImmediatePropagation();
      }
      if (e.ctrlKey && e.key === ",") {
        e.preventDefault();
        settings();
      }
      if (e.ctrlKey && e.key === "o") {
        e.preventDefault();
        close();
        open();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  });
  return (
    <>
      <details className="desktopMenu" ref={menu}>
        <summary aria-label="主菜单">
          <Menu />
        </summary>
        <div onClick={close}>
          <button onClick={generate}>
            <SlidersHorizontal />
            生成世界
          </button>
          <button onClick={open}>
            <FolderOpen />
            打开工程<kbd>Ctrl O</kbd>
          </button>
          <button onClick={legacy}>
            <PenTool />
            岛屿画室
          </button>
          <hr />
          <button onClick={focus}>
            <Eye />
            专注模式<kbd>Tab</kbd>
          </button>
          <button onClick={settings}>
            <Settings />
            设置<kbd>Ctrl ,</kbd>
          </button>
        </div>
      </details>
      <button title="设置" aria-label="设置" onClick={settings}>
        <Settings />
      </button>
      <dialog className="nativeSheet" aria-label="设置" ref={dialog}>
        <h2>
          <Settings />
          设置
          <button title="关闭" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </h2>
        <h3>画布与导航</h3>
        {(
          [
            ["滚轮缩放速度", "speed", 40, 200],
            ["城市分区显示倍率", "detail", 200, 700],
            ["标注大小", "labels", 75, 150],
          ] as const
        ).map(([name, key, min, max]) => (
          <label key={key}>
            {name}
            <b>{draft[key]}%</b>
            <input
              type="range"
              min={min}
              max={max}
              step={5}
              value={draft[key]}
              onChange={(e) => set({ ...draft, [key]: +e.target.value })}
            />
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={draft.snap}
            onChange={(e) => set({ ...draft, snap: e.target.checked })}
          />{" "}
          城内绘路自动吸附相邻路口
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.grid}
            onChange={(e) => set({ ...draft, grid: e.target.checked })}
          />{" "}
          启动时显示网格
        </label>
        <h3>
          <Download />
          世界与城市导出
        </h3>
        <label>
          PNG 尺寸
          <select
            value={draft.exportWidth}
            onChange={(e) => set({ ...draft, exportWidth: +e.target.value })}
          >
            {[1600, 3200, 4800, 6400].map((w) => (
              <option key={w} value={w}>
                {w} × {(w * 9) / 16}
              </option>
            ))}
          </select>
        </label>
        <form method="dialog">
          <button type="button" onClick={() => set(initial)}>
            恢复默认
          </button>
          <div className="grow" />
          <button>取消</button>
          <button
            className="primary"
            onClick={() => {
              localStorage.setItem("atlas.prefs", JSON.stringify(draft));
              apply(draft);
            }}
          >
            应用设置
          </button>
        </form>
      </dialog>
    </>
  );
}
