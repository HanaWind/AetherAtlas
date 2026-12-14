import { ask } from "./desktop";
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type PointerEvent,
} from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Compass,
  MountainSnow,
  PenTool,
  Waves,
  Stamp,
  Hand,
  Undo2,
  Redo2,
  Eye,
  EyeOff,
  Save,
  Download,
  FolderOpen,
  Plus,
  Minus,
  Scan,
  Trash2,
  Dices,
  ImagePlus,
  Layers,
  Check,
  X,
  SlidersHorizontal,
} from "lucide-react";
import { renderer, type Reference } from "./render";
import "@fontsource-variable/inter";
import "./style.css";
import { Atlas } from "./Atlas";

type Point = [number, number];
const tools = {
  land: [PenTool, "圈陆地"],
  sea: [Waves, "挖海湾"],
  ridge: [MountainSnow, "画山脉"],
  stamp: [Stamp, "山脉印章"],
  pan: [Hand, "平移"],
} as const;
type Tool = keyof typeof tools;
type Stroke = {
  tool: Tool;
  points: Point[];
  power: number;
  scale: number;
  seed: number;
};
const clamp = (x: number, a = 0, b = 512) => Math.max(a, Math.min(x, b));
const rand = () => Math.floor(Math.random() * 1e8);
const fit = () => {
  const side = Math.min(innerWidth - 490, innerHeight - 164);
  return {
    side,
    x: (innerWidth - side - 42) / 2,
    y: (innerHeight - side) / 2 + 5,
  };
};
const reference = (data: Reference["data"]): Reference => ({
  data,
  x: 0,
  y: 0,
  angle: 0,
  zoom: 1,
  opacity: 0.35,
  visible: true,
});
const bytes = async (command: string, payload: Record<string, unknown> = {}) =>
  new Uint8Array(await invoke<ArrayBuffer>(command, payload));
function Slider({
  label,
  value,
  set,
  min = 0,
  max = 100,
  unit = "%",
  done,
}: {
  label: string;
  value: number;
  set: (v: number) => void;
  min?: number;
  max?: number;
  unit?: string;
  done?: () => void;
}) {
  return (
    <label className="slider">
      <span>
        {label}
        <b>
          {value}
          {unit}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => set(+e.target.value)}
        onPointerUp={done}
        onKeyUp={done}
      />
    </label>
  );
}
function App() {
  const canvas = useRef<HTMLCanvasElement>(null),
    picker = useRef<HTMLInputElement>(null);
  const draw = useRef<ReturnType<typeof renderer> | null>(null);
  const [view, setView] = useState(fit),
    [tool, setTool] = useState<Tool>("land"),
    [ref, setReference] = useState<Reference>();
  const [map, setMap] = useState<Uint8Array>(() =>
      new Uint8Array(512 * 512).fill(35),
    ),
    [candidate, setCandidate] = useState<Uint8Array>();
  const [draft, setDraft] = useState<Stroke[]>([]),
    [path, setPath] = useState<Point[]>([]);
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [clean, setClean] = useState(false),
    [raw, setRaw] = useState(false);
  const [power, setPower] = useState(65),
    [scale, setScale] = useState(100),
    [count, setCount] = useState(14),
    [align, setAlign] = useState(false);
  const [message, setMessage] = useState(""),
    [lost, setLost] = useState(false);
  const lock = useRef(false),
    space = useRef(false);
  const drag = useRef<{
    x: number;
    y: number;
    mode: string;
    points: Point[];
  } | null>(null);
  const display = clean || raw ? map : (candidate ?? map);
  const visible = clean ? undefined : ref;
  const ridge = tool === "ridge" || tool === "stamp";
  const hint = clean
    ? "成图模式 · Esc 返回编辑"
    : align
      ? "拖动底稿调整位置，完成后锁定"
      : tool === "pan"
        ? "按住拖动地图"
        : ridge
          ? "在陆地上拖出山峰走势"
          : tool === "sea"
            ? "沿海岸圈出要挖去的范围"
            : "沿底稿圈出陆地，松笔自动闭合";
  function paint() {
    draw.current?.(display, view, visible);
  }
  async function run(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await job();
    } catch (e) {
      setMessage(String(e).slice(0, 125));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  function generate(seed = rand()) {
    run(async () => {
      setReference(
        reference(await bytes("reference", { seed, count, size: 1 })),
      );
      setAlign(false);
      setClean(false);
    });
  }
  function resetDraft() {
    setCandidate(undefined);
    setDraft([]);
    setRaw(false);
    setPath([]);
  }
  async function process(strokes: Stroke[]) {
    if (!strokes.length) {
      resetDraft();
      return;
    }
    const next = await bytes("preview", { strokes });
    setCandidate(next);
    setDraft(strokes);
    setRaw(false);
  }
  function updateLast() {
    const last = draft.at(-1);
    if (last?.tool === tool)
      run(() =>
        process([
          ...draft.slice(0, -1),
          { ...last, power: power / 100, scale: scale / 100 },
        ]),
      );
  }
  async function commit(action: string) {
    setMap(await bytes("change", { action }));
    resetDraft();
    setDirty(true);
    setClean(false);
  }
  function change(action: string) {
    run(async () => {
      if (draft.length && action === "undo") return process(draft.slice(0, -1));
      if (action === "original") {
        await process(
          draft.map((s) =>
            s.tool === "land" || s.tool === "sea" ? { ...s, power: 0 } : s,
          ),
        );
        action = "apply";
      }
      await commit(action);
    });
  }
  function open() {
    run(async () => {
      if (
        (dirty || draft.length) &&
        !(await ask("打开其他工程会替换当前作品和草稿，继续吗？"))
      )
        return;
      const data = await bytes("open_map");
      if (data.length) {
        setMap(data);
        resetDraft();
        setReference(undefined);
        setAlign(false);
        setDirty(false);
        setClean(false);
        setView(fit());
        setMessage("已打开工程");
      }
    });
  }
  function save(png = false) {
    run(async () => {
      if (draft.length) throw "请先采用或取消细化预览";
      let data: number[] | null = null;
      if (png) {
        if (!draw.current || lost) throw "请先恢复画布";
        draw.current(map, { x: 0, y: 0, side: 1024 }, undefined, true);
        const pending = new Promise<Blob>((ok, fail) =>
          canvas.current!.toBlob((b) => (b ? ok(b) : fail("编码失败"))),
        );
        paint();
        data = Array.from(new Uint8Array(await (await pending).arrayBuffer()));
      }
      if (await invoke("save", { png: data })) {
        if (!png) setDirty(false);
        setMessage(
          png
            ? "已导出 1024 × 1024 PNG"
            : "工程已保存 · 参考底稿仅本次会话可用",
        );
      }
    });
  }
  function zoom(
    f: number,
    x = view.x + view.side / 2,
    y = view.y + view.side / 2,
  ) {
    const side = clamp(view.side * f, 100, 8192);
    setView({
      x: x - ((x - view.x) * side) / view.side,
      y: y - ((y - view.y) * side) / view.side,
      side,
    });
  }
  useLayoutEffect(() => {
    function init() {
      try {
        draw.current = renderer(canvas.current!);
        setLost(false);
        setView(fit());
      } catch (e) {
        setMessage(String(e));
        setLost(true);
      }
    }
    init();
    const c = canvas.current!;
    c.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      setLost(true);
    });
    c.addEventListener("webglcontextrestored", init);
    window.onresize = () => setView(fit());
    run(async () => {
      const current = await bytes("change", { action: "current" });
      setMap(current);
      if (current.some((z) => z !== 35)) setDirty(true);
      else
        setReference(
          reference(await bytes("reference", { seed: 2711, count, size: 1 })),
        );
    });
  }, []);
  useLayoutEffect(paint, [view, display, visible, lost]);
  useEffect(
    () => () => {
      if (ref?.data instanceof ImageBitmap) ref.data.close();
    },
    [ref?.data],
  );
  const warn = useRef(false);
  warn.current = dirty || draft.length > 0;
  useEffect(() => {
    const win = getCurrentWindow();
    const unlisten = win.onCloseRequested(async (e) => {
      e.preventDefault();
      if (
        !lock.current &&
        (!warn.current || (await ask("有未保存的修改，确定退出吗？")))
      )
        void win.destroy();
    });
    return () => {
      void unlisten.then((f) => f());
    };
  }, []);
  useEffect(() => {
    window.onkeydown = (e) => {
      if (e.key === "F5" || (e.ctrlKey && e.key.toLowerCase() === "r"))
        e.preventDefault();
      if (e.key === " ") space.current = true;
      if (e.key === "Escape") {
        if (drag.current) {
          drag.current = null;
          setPath([]);
        } else if (clean) setClean(false);
        else if (align) setAlign(false);
        else if (!busy) resetDraft();
      }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (["z", "s", "o", "y"].includes(k)) e.preventDefault();
        if (k === "s") save();
        if (k === "o") open();
        if (k === "z" || k === "y")
          change(k === "y" || e.shiftKey ? "redo" : "undo");
      }
    };
    window.onkeyup = (e) => {
      if (e.key === " ") space.current = false;
    };
    window.onblur = () => {
      space.current = false;
      drag.current = null;
      setPath([]);
    };
  });
  function point(e: PointerEvent): Point {
    return [
      clamp(((e.clientX - view.x) * 512) / view.side),
      clamp(((e.clientY - view.y) * 512) / view.side),
    ];
  }
  function down(e: PointerEvent) {
    if (e.button > 1 || drag.current) return;
    const mode =
      space.current || e.button === 1 || clean ? "pan" : align ? "align" : tool;
    if (busy && mode !== "pan") return;
    const p = point(e);
    if (
      mode !== "pan" &&
      mode !== "align" &&
      p.some((v) => v === 0 || v === 512)
    )
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, mode, points: [p] };
    setMessage("");
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.mode === "pan") {
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      return;
    }
    if (d.mode === "align") {
      setReference(
        (r) => r && { ...r, x: r.x + dx / view.side, y: r.y + dy / view.side },
      );
      return;
    }
    const p = point(e),
      last = d.points.at(-1)!;
    if (d.mode === "stamp") {
      const [x, y] = d.points[0],
        u = p[0] - x,
        v = p[1] - y;
      d.points = [0, 0.2, 0.35, 0.6, 0.8, 1].map((t, i) => [
        clamp(x + u * t - v * Math.sin(i * 2) * 0.11),
        clamp(y + v * t + u * Math.sin(i * 2) * 0.11),
      ]);
    } else if (
      Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.8 &&
      d.points.length < 4096
    )
      d.points.push(p);
    setPath([...d.points]);
  }
  function up(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    move(e);
    drag.current = null;
    setPath([]);
    if (["pan", "align"].includes(d.mode)) return;
    let points = d.points;
    if (
      d.mode === "stamp" &&
      Math.hypot(
        points[0][0] - points.at(-1)![0],
        points[0][1] - points.at(-1)![1],
      ) < 3
    ) {
      const [x, y] = points[0];
      points = [
        [-50, 18],
        [-22, 0],
        [0, 4],
        [28, -18],
        [52, -12],
      ].map(([a, b]) => [clamp(x + a), clamp(y + b)]);
    }
    if (points.length < (ridge ? 2 : 3)) {
      setMessage("请拖动鼠标画出轮廓");
      return;
    }
    if (ridge && !display.some((z) => z > 98)) {
      setMessage("请先圈出一块陆地");
      return;
    }
    run(() =>
      process([
        ...draft,
        { tool, points, power: power / 100, scale: scale / 100, seed: rand() },
      ]),
    );
  }
  const Icon = tools[tool][0];

  return (
    <main className="h-screen w-screen select-none overflow-hidden">
      <canvas ref={canvas} className="fixed inset-0 w-full h-full" />
      <svg
        className="fixed inset-0 w-full h-full touch-none"
        style={{
          cursor: align || tool === "pan" || clean ? "grab" : "crosshair",
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          drag.current = null;
          setPath([]);
        }}
        onWheel={(e) => {
          if (!drag.current)
            zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
        }}
      >
        <g
          transform={`translate(${view.x} ${view.y}) scale(${view.side / 512})`}
        >
          <rect
            width={512}
            height={512}
            stroke="#c9f7ed55"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
          {!clean &&
            [...(raw ? draft.map((s) => s.points) : []), path].map((p, i) => (
              <polyline
                key={i}
                points={p.join(" ")}
                fill="none"
                stroke="#fff2bf"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            ))}
        </g>
      </svg>
      <header className="glass flex items-center gap-2">
        <Compass className="brand" />
        <strong>AetherAtlas</strong>
        <i />
        <button
          onClick={async () => {
            if (!warn.current || (await ask("离开画室前请保存，继续吗？"))) {
              location.hash = "";
              location.reload();
            }
          }}
        >
          世界地图
        </button>
        <div className="grow" />
        <button title="打开工程 Ctrl+O" onClick={open}>
          <FolderOpen />
          打开
        </button>
        <button title="保存工程 Ctrl+S" onClick={() => save()}>
          <Save />
          保存
        </button>
        <i />
        <button title="撤销 Ctrl+Z" onClick={() => change("undo")}>
          <Undo2 />
        </button>
        <button
          title="重做 Ctrl+Shift+Z"
          disabled={!!draft.length}
          onClick={() => change("redo")}
        >
          <Redo2 />
        </button>
        <i />
        <button
          className={clean ? "active" : ""}
          onClick={() => setClean(!clean)}
        >
          <Eye />
          {clean ? "返回编辑" : "看成图"}
        </button>
        <button className="primary" onClick={() => save(true)}>
          <Download />
          导出 PNG
        </button>
      </header>
      {!clean && (
        <>
          <aside className="glass left">
            <h3>创作工具</h3>
            {(Object.keys(tools) as Tool[]).map((k) => {
              const [I, label] = tools[k];
              return (
                <button
                  key={k}
                  className={tool === k && !align ? "active" : ""}
                  onClick={() => {
                    setAlign(false);
                    setTool(k);
                  }}
                >
                  <I />
                  {label}
                </button>
              );
            })}
            <hr />
            <h3>参考底稿</h3>
            <button onClick={() => generate()}>
              <Dices />
              生成群岛
            </button>
            <button onClick={() => picker.current?.click()}>
              <ImagePlus />
              导入草图
            </button>
            <input
              hidden
              type="file"
              accept="image/png,image/jpeg"
              ref={picker}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  run(async () => {
                    const bitmap = await createImageBitmap(file);
                    setReference(reference(bitmap));
                    setAlign(true);
                    setMessage("请对齐底稿 · 关闭工程后需重新载入");
                  });
              }}
            />
            <button
              onClick={() => {
                setAlign(false);
                setReference(undefined);
                setTool("land");
              }}
            >
              <X />
              移除底稿
            </button>
          </aside>
          <aside className="right">
            <section className="glass">
              <h2>
                <Icon />
                {tools[tool][1]}
              </h2>
              {tool !== "pan" && (
                <>
                  <Slider
                    label={ridge ? "山势" : "海岸曲折"}
                    value={power}
                    set={setPower}
                    done={updateLast}
                  />
                  <details>
                    <summary>进阶</summary>
                    <Slider
                      label={ridge ? "山脊宽度" : "扰动波长"}
                      min={25}
                      max={250}
                      value={scale}
                      set={setScale}
                      done={updateLast}
                    />
                    <Slider
                      label="群岛数量"
                      min={4}
                      max={28}
                      value={count}
                      set={setCount}
                      unit=""
                    />
                    <button onClick={() => generate()}>
                      <Dices />
                      按数量生成底稿
                    </button>
                  </details>
                </>
              )}
              {draft.length > 0 ? (
                <>
                  <hr />
                  <div className="flex gap-1">
                    <button
                      className={raw ? "active" : ""}
                      onClick={() => setRaw(!raw)}
                    >
                      {raw ? "显示细化" : "对照原线"}
                    </button>
                    <button onClick={() => change("original")}>
                      保留原岸线
                    </button>
                  </div>
                  <button
                    className="primary w-full mt-2"
                    disabled={busy}
                    onClick={() => change("apply")}
                  >
                    <Check />
                    采用细化 · {draft.length} 笔
                  </button>
                  <button
                    className="w-full mt-1"
                    disabled={busy}
                    onClick={resetDraft}
                  >
                    取消草稿
                  </button>
                </>
              ) : (
                <p>{hint}</p>
              )}
            </section>
            {ref && (
              <section className="glass">
                <h2>
                  <Layers />
                  参考层 <small>不导出</small>
                </h2>
                <Slider
                  label="不透明度"
                  value={Math.round(ref.opacity * 100)}
                  set={(v) => setReference({ ...ref, opacity: v / 100 })}
                />
                {align && (
                  <>
                    <Slider
                      label="缩放"
                      min={10}
                      max={300}
                      value={Math.round(ref.zoom * 100)}
                      set={(v) => setReference({ ...ref, zoom: v / 100 })}
                    />
                    <Slider
                      label="旋转"
                      min={-180}
                      max={180}
                      value={ref.angle}
                      set={(v) => setReference({ ...ref, angle: v })}
                      unit="°"
                    />
                  </>
                )}
                <div className="flex gap-1">
                  <button
                    onClick={() => {
                      setReference({ ...ref, visible: !ref.visible });
                      setAlign(false);
                    }}
                  >
                    {ref.visible ? <EyeOff /> : <Eye />}
                    {ref.visible ? "隐藏" : "显示"}
                  </button>
                  <button
                    className={align ? "active" : ""}
                    onClick={() => {
                      setReference({ ...ref, visible: true });
                      setAlign(!align);
                    }}
                  >
                    <SlidersHorizontal />
                    {align ? "锁定" : "对齐"}
                  </button>
                  <button
                    title="丢弃参考"
                    onClick={() => {
                      setAlign(false);
                      setReference(undefined);
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              </section>
            )}
          </aside>
        </>
      )}
      <footer className="glass flex items-center gap-2">
        <button
          title="清空正式地形"
          disabled={!!draft.length}
          onClick={async () => {
            if (await ask("清空当前地形？可撤销。")) change("clear");
          }}
        >
          <Trash2 />
        </button>
        <i />
        <span>
          {lost
            ? "WebGL2 不可用，请保存工程后重新启动"
            : busy
              ? "处理中…"
              : message || hint}
        </span>
        <div className="grow" />
        <button title="缩小" onClick={() => zoom(0.8)}>
          <Minus />
        </button>
        <span>{Math.round((view.side / fit().side) * 100)}%</span>
        <button title="放大" onClick={() => zoom(1.25)}>
          <Plus />
        </button>
        <button title="适配画布" onClick={() => setView(fit())}>
          <Scan />
        </button>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  location.hash === "#studio" ? (
    <App />
  ) : (
    <Atlas
      legacy={() => {
        location.hash = "studio";
        location.reload();
      }}
    />
  ),
);
