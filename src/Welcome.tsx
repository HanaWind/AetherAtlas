import { ocean } from "./levels";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Compass,
  Plus,
  FolderOpen,
  PenTool,
  Pin,
  X,
  Map as FileIcon,
  ArrowLeft,
  Search,
  History,
  ArrowUpRight,
  Shuffle,
} from "lucide-react";
import { defaults, type Settings } from "./world";
import { DesktopMenu, type Preferences } from "./desktop";

const layouts = ["双大陆", "泛大陆", "群岛", "内海"];
const fresh = () => crypto.getRandomValues(new Uint32Array(1))[0];
type Entry = { path: string; time: number; pinned: boolean };
const filename = (path: string) =>
  path
    .split(/[\\/]/)
    .pop()!
    .replace(/\.aethermap$/i, "");
function Preview({ params }: { params: Settings }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, status] = useState("正在生成地形…");
  const { layout, sea, rough, seed } = params;
  useEffect(() => {
    let cancelled = false;
    status("正在生成地形…");
    const timer = setTimeout(async () => {
      try {
        const data = new Uint8Array(
          await invoke<ArrayBuffer>("world_preview", {
            seed,
            layout,
            sea,
            rough,
          }),
        );
        if (cancelled) return;
        const c = canvas.current!.getContext("2d")!,
          img = c.createImageData(800, 450);
        for (let k = 0; k < data.length; k += 4) {
          const d = data[k],
            h = data[k + 1],
            w = data[k + 2],
            land = d >= 128;
          const shade = land
            ? (h - (data[k - 3203] ?? h)) * 0.78 + (h % 24 < 2 ? -11 : 0)
            : 0;
          const rgb = land
            ? d < 133
              ? [246, 218, 157]
              : h > 191
                ? [240, 238, 218]
                : h > 155
                  ? [181, 170, 134]
                  : w > 150
                    ? [79, 154, 130]
                    : w < 92
                      ? [198, 182, 127]
                      : [145, 186, 139]
            : ocean[d];
          for (let i = 0; i < 3; i++) img.data[k + i] = rgb[i] + shade;
          img.data[k + 3] = 255;
        }
        c.putImageData(img, 0, 0);
        status("");
      } catch {
        if (!cancelled) status("预览不可用，可直接创建地图");
      }
    }, 125);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [layout, sea, rough, seed]);
  return (
    <div className="worldSample">
      <canvas ref={canvas} width={800} height={450} />
      {state && <span>{state}</span>}
    </div>
  );
}
export function Welcome({
  params,
  settings,
  controls,
  open,
  legacy,
  build,
  busy,
  message,
  apply,
}: {
  params: Settings;
  settings: (s: Settings) => void;
  controls: ReactNode;
  open: (path?: string) => void;
  legacy: () => void;
  build: () => void;
  busy: boolean;
  message: string;
  apply: (p: Preferences) => void;
}) {
  const [creating, create] = useState(false),
    [list, show] = useState<Entry[]>([]),
    [query, search] = useState(""),
    [error, warn] = useState("");
  const filter = useRef<HTMLInputElement>(null);
  useEffect(() => {
    invoke<Entry[]>("recent_worlds")
      .then(show)
      .catch((e) => warn(String(e)));
  }, []);
  function start(layout?: number) {
    if (busy) return;
    if (layout !== undefined) settings({ ...defaults, layout });
    else if (!creating && params === defaults)
      settings({ ...defaults, seed: fresh() });
    create(true);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (busy || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        if (creating) create(false);
        else search("");
      }
      if (!e.ctrlKey) return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        start();
      }
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        filter.current?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  async function edit(path: string, remove: boolean) {
    try {
      show(await invoke<Entry[]>("edit_recent", { path, remove }));
    } catch (e) {
      warn(String(e));
    }
  }
  const results = list.filter((e) =>
    e.path.toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <div className="landing">
      <div className="startRail">
        <strong>
          <Compass /> AetherAtlas
        </strong>
        <button className="primary" disabled={busy} onClick={() => start()}>
          <Plus />
          新建地图<kbd aria-hidden="true">Ctrl N</kbd>
        </button>
        <button disabled={busy} onClick={() => open()}>
          <FolderOpen />
          打开工程<kbd aria-hidden="true">Ctrl O</kbd>
        </button>
        <hr />
        <button
          disabled={busy}
          className={creating ? "" : "active"}
          onClick={() => create(false)}
        >
          <History />
          最近工程
        </button>
        <button disabled={busy} onClick={legacy}>
          <PenTool />
          岛屿画室
        </button>
        <div className="railBottom">
          <DesktopMenu
            open={() => {
              if (!busy) open();
            }}
            home={() => create(false)}
            generate={() => start()}
            legacy={legacy}
            focus={() => {}}
            apply={apply}
          />
        </div>
      </div>
      <div className="startBody">
        {creating ? (
          <div className="setup">
            <div className="setupTitle">
              <button
                aria-label="返回"
                disabled={busy}
                onClick={() => create(false)}
              >
                <ArrowLeft />
              </button>
              <h1>新建世界</h1>
            </div>
            <div className="previewPane">
              <Preview params={params} />
              <div className="previewInfo">
                <b>地形预览　/　{layouts[params.layout]}</b>
                <button
                  disabled={busy}
                  onClick={() => settings({ ...params, seed: fresh() })}
                >
                  <Shuffle />
                  换个种子
                </button>
              </div>
              <p>预览展示海陆和地势。创建时将生成国家、聚落、道路与河流。</p>
            </div>
            <fieldset disabled={busy} className="inspector setupControls">
              {controls}
            </fieldset>
            <div className="setupActions">
              <button
                disabled={busy}
                onClick={() => settings({ ...defaults, seed: params.seed })}
              >
                重置参数
              </button>
              <div className="grow" />
              <button disabled={busy} onClick={() => create(false)}>
                取消
              </button>
              <button disabled={busy} className="primary" onClick={build}>
                创建地图
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="startTitle">
              <h1>开始创作</h1>
              <small>世界地图　/　.aethermap</small>
            </div>
            <div className="templates">
              {layouts.map((name, layout) => (
                <button
                  key={name}
                  disabled={busy}
                  onClick={() => start(layout)}
                >
                  <Preview params={{ ...defaults, layout }} />
                  <span>
                    {name}
                    <ArrowUpRight />
                  </span>
                </button>
              ))}
            </div>
            <div className="startTitle">
              <h2>最近工程</h2>
              {list.length > 0 && (
                <label>
                  <Search />
                  <input
                    ref={filter}
                    placeholder="搜索名称或路径　Ctrl K"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
              )}
            </div>
            {!results.length ? (
              <div className="emptyShelf">
                <FileIcon />
                <h2>{list.length ? "没有匹配的工程" : "还没有最近工程"}</h2>
                <p>
                  {list.length
                    ? "试试更短的文件名或路径"
                    : "选择上方构图开始创作，或打开本地世界工程。"}
                </p>
                <button
                  disabled={busy}
                  onClick={() => (list.length ? search("") : open())}
                >
                  {list.length ? "清除搜索" : "浏览本地文件"}
                </button>
              </div>
            ) : (
              results.map(({ path, time, pinned }) => (
                <div key={path} className="recentRow">
                  <button
                    disabled={busy}
                    title={path}
                    onClick={() => open(path)}
                  >
                    <FileIcon />
                    <span>
                      {filename(path)}
                      <small>{path}</small>
                    </span>
                    <time>
                      {new Date(time * 1000).toLocaleString("zh-CN", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  </button>
                  <button
                    title={pinned ? "取消固定" : "固定工程"}
                    disabled={busy}
                    onClick={() => edit(path, false)}
                  >
                    <Pin fill={pinned ? "currentColor" : "none"} />
                  </button>
                  <button
                    title="从最近工程移除，保留原文件"
                    disabled={busy}
                    onClick={() => edit(path, true)}
                  >
                    <X />
                  </button>
                </div>
              ))
            )}
          </>
        )}
        {(busy || message || error) && (
          <div className="startNotice" role="status">
            {busy ? "正在准备地图…" : message || error}
          </div>
        )}
      </div>
    </div>
  );
}
