import "./landing.css";
import { area, townScale } from "./district";
import { zones, zoneColors, buildings, plans, inside, center } from "./world";
import { Building2, Pentagon, Fence } from "lucide-react";
import { ask, DesktopMenu, preferences } from "./desktop";
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  type PointerEvent,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Compass,
  FolderOpen,
  Save,
  Download,
  Undo2,
  Redo2,
  Shuffle,
  ChevronRight,
  Plus,
  Minus,
  Scan,
  Search,
  MousePointer2,
  Hand,
  Flag,
  Leaf,
  Landmark,
  Mountain,
  Ship,
  Waves,
  Route,
  Eye,
  PenTool,
  Layers,
  MapPin,
  Settings2,
  Trash2,
  Map as MapIcon,
} from "lucide-react";
import {
  type World,
  type Item,
  type Kind,
  type Settings,
  type P,
  generate,
  uid,
  defaults,
  make,
  cityPlan,
  validate,
  greens,
  palette,
} from "./world";
import {
  type Camera,
  type Mode,
  type Layers as Visibility,
  baseMap,
  drawAtlas,
  isBrush,
  layers,
  modes,
  line,
} from "./cartography";
import "./atlas.css";
import { Gazetteer } from "./GazetteerPanel";

const tools = {
  选择: MousePointer2,
  分区: Pentagon,
  城界: Fence,
  建筑: Building2,
  平移: Hand,
  造陆: Mountain,
  挖海: Waves,
  疆域: Flag,
  地貌: Leaf,
  河流: Waves,
  道路: Route,
  航线: Ship,
  城市: Landmark,
  遗迹: MapPin,
  地名: PenTool,
  国家: MapIcon,
};
type Tool = keyof typeof tools;
const strokes = ["造陆", "挖海", "疆域", "地貌", "河流", "道路", "航线"];
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
const sample = async (s: Settings) =>
  new Uint8Array(await invoke<ArrayBuffer>("globe", { ...s }));
function fit(w: number, h: number) {
  const z = Math.min(w / 1600, h / 900);
  return { x: (w - z * 1600) / 2, y: (h - z * 900) / 2, z };
}
const pathDist = (o: Item, x: number, y: number) =>
  o.points
    ? o.points.reduce((best, [a, b], i) => {
        const [u, v] = o.points![i - 1] || [a, b];
        const dx = a - u,
          dy = b - v,
          t = clamp(
            ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1),
            1,
          );
        return Math.min(best, Math.hypot(u + dx * t - x, v + dy * t - y));
      }, Infinity)
    : Math.hypot(o.x - x, o.y - y);
type Snapshot = { world: World; field: Uint8Array };
const initial: Snapshot = {
  world: { schema_version: "0.2", id: uid(), settings: defaults, items: [] },
  field: new Uint8Array(),
};
export function Atlas({ legacy }: { legacy: () => void }) {
  const [creating, create] = useState(false);
  const [prefs, setPrefs] = useState(preferences);
  const [zone, setZone] = useState(zones[0]),
    [building, setBuilding] = useState(buildings[0]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [snapshot, setSnapshot] = useState(initial),
    { world, field } = snapshot;
  const welcome = snapshot === initial;
  const [params, settings] = useState(defaults),
    [mode, style] = useState<Mode>("政区"),
    [tool, equip] = useState<Tool>("选择");
  const [city, enter] = useState(""),
    [selected, select] = useState(""),
    [tab, panel] = useState("对象"),
    [query, search] = useState("");
  const [precise, setPrecise] = useState(false),
    [vertices, setVertices] = useState<P[]>([]);
  useEffect(() => {
    setVertices([]);
  }, [city, tool, world]);
  const pointTool = city && ["道路", "河流", "城界", "分区"].includes(tool);
  const [view, camera] = useState<Camera>({ x: 0, y: 0, z: 1 }),
    [width, radius] = useState(32),
    [bio, pigment] = useState(greens[0]),
    [nation, territory] = useState("");
  const [hidden, focus] = useState(false),
    [status, note] = useState(""),
    [busy, wait] = useState(false),
    [poi, category] = useState<Kind>("遗迹");
  const [show, toggle] = useState<Visibility>({
    国界: true,
    地名: true,
    城镇: true,
    遗迹: true,
    河流: true,
    道路: true,
    网格: prefs.grid,
  });
  const undoStack = useRef<Snapshot[]>([]),
    redoStack = useRef<Snapshot[]>([]),
    saved = useRef<World | null>(null);
  const viewKey = JSON.stringify([mode, show]);
  const savedView = useRef(viewKey);
  const dirty =
    (world !== saved.current && snapshot !== initial) ||
    viewKey !== savedView.current;
  const active = world.items.find((o) => o.id === selected),
    town = world.items.find((o) => o.id === city);
  const countries = world.items.filter((o) => o.kind === "国家"),
    locals = world.items.filter((o) => o.map === city);
  const brushId = countries.some((o) => o.id === nation)
    ? nation
    : countries[0]?.id;
  const lock = useRef(false),
    space = useRef(false);
  const drag = useRef<
    { tool: Tool; points: P[]; x: number; y: number; item?: Item } | undefined
  >(undefined);
  const worldView = useRef(view);
  const groundKey = JSON.stringify(
    world.items
      .filter((o) => isBrush(o) || o.kind === "国家")
      .map((o) => [o.id, o.x, o.y, o.color, o.parent, o.width, o.points]),
  );
  const base = useMemo(
    () =>
      field.length ? baseMap(field, world.items, mode, show.国界) : undefined,
    [field, groundKey, mode, show.国界],
  );
  function reset() {
    if (!canvas.current) return;
    const c = canvas.current!;
    camera(fit(c.clientWidth, c.clientHeight));
  }
  function zoom(
    f: number,
    x = canvas.current!.clientWidth / 2,
    y = canvas.current!.clientHeight / 2,
  ) {
    camera((v) => {
      const z = Math.max(0.12, Math.min(city ? 24 : 128, v.z * f));
      return { x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z, z };
    });
  }
  function render() {
    if (!canvas.current) return;
    const c = canvas.current!,
      ctx = c.getContext("2d")!,
      d = devicePixelRatio;
    if (
      c.width !== Math.round(c.clientWidth * d) ||
      c.height !== Math.round(c.clientHeight * d)
    ) {
      c.width = Math.round(c.clientWidth * d);
      c.height = Math.round(c.clientHeight * d);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    drawAtlas(
      ctx,
      base,
      world.items,
      city,
      view,
      mode,
      show,
      hidden ? "" : selected,
      false,
      prefs,
    );
    if (vertices.length && pointTool) {
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(view.z, view.z);
      ctx.strokeStyle = "#036c74";
      ctx.lineWidth = 2 / view.z;
      ctx.beginPath();
      for (const p of vertices) ctx.lineTo(...p);
      if (tool === "分区" || tool === "城界") ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = "#fff";
      for (const p of vertices) {
        ctx.beginPath();
        ctx.arc(...p, 4 / view.z, 0, 7);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  useLayoutEffect(render, [
    vertices,
    tool,
    view,
    base,
    world,
    city,
    selected,
    show,
    hidden,
    prefs,
  ]);
  useEffect(() => {
    if (welcome) return;
    const observer = new ResizeObserver(reset);
    observer.observe(canvas.current!);
    reset();
    return () => observer.disconnect();
  }, [welcome]);
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    note("");
    try {
      await fn();
    } catch (e) {
      note(String(e).slice(0, 90));
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  function record(next: World, data = field) {
    undoStack.current.push(snapshot);
    if (undoStack.current.length > 30) undoStack.current.shift();
    while (new Set(undoStack.current.map((s) => s.field)).size > 3)
      undoStack.current.shift();
    redoStack.current = [];
    setSnapshot({ world: next, field: data });
  }
  function commit(items: Item[]) {
    record({ ...world, items });
  }
  function patch(o: Item, changes: Partial<Item>) {
    commit(world.items.map((v) => (v.id === o.id ? { ...o, ...changes } : v)));
  }
  function history(undo: boolean) {
    if (lock.current) return;
    const from = undo ? undoStack : redoStack,
      to = undo ? redoStack : undoStack;
    const item = from.current.pop();
    if (!item) return;
    to.current.push(snapshot);
    setSnapshot(item);
    settings(item.world.settings);
    select("");
    if (city && !item.world.items.some((o) => o.id === city)) {
      enter("");
      reset();
    }
    note(undo ? "已撤销" : "已重做");
  }
  function build(s: Settings, first = false) {
    run(async () => {
      if (
        !first &&
        dirty &&
        !(await ask(
          "当前大陆、城市与手绘修改将被替换。生成后可撤销。",
          "重新生成世界",
          "重新生成",
        ))
      )
        return;
      const data = await sample(s),
        next = generate(s, data);
      if (first) {
        setSnapshot({ world: next, field: data });
        saved.current = null;
      } else record(next, data);
      settings(s);
      enter("");
      select("");
      search("");
      equip("选择");
      reset();
    });
  }
  function reshape() {
    run(async () => {
      const s = { ...world.settings, sea: params.sea, rough: params.rough };
      const data = await sample(s);
      const next = baseMap(data, world.items, mode, show.国界);
      const offshore = world.items.filter(
        (o) =>
          !o.map && ["城市", "村镇"].includes(o.kind) && !next.at(o.x, o.y),
      );
      if (
        offshore.length &&
        !(await ask(
          "海岸调整后有 " +
            offshore.length +
            " 处聚落位于海上，包括 " +
            offshore
              .slice(0, 3)
              .map((o) => o.name)
              .join("、") +
            "。保留原位置并继续吗？",
        ))
      )
        return;
      record({ ...world, settings: s }, data);
      note("仅更新海岸和地形，保留所有对象与笔迹");
    });
  }

  const warn = useRef(false);
  warn.current = dirty;
  useEffect(() => {
    const win = getCurrentWindow(),
      listener = win.onCloseRequested(async (e) => {
        e.preventDefault();
        if (
          !lock.current &&
          (!warn.current || (await ask("世界有未保存的修改，确定退出吗？")))
        )
          void win.destroy();
      });
    return () => {
      void listener.then((fn) => fn());
    };
  }, []);
  function save(png = false) {
    run(async () => {
      let bytes: Uint8Array;
      if (png) {
        const c = document.createElement("canvas");
        c.width = prefs.exportWidth;
        c.height = (c.width * 9) / 16;
        drawAtlas(
          c.getContext("2d")!,
          base,
          world.items,
          city,
          { x: 0, y: 0, z: c.width / 1600 },
          mode,
          show,
          "",
          true,
          prefs,
        );
        const blob = await new Promise<Blob>((resolve, reject) =>
          c.toBlob((b) => (b ? resolve(b) : reject("PNG 编码失败"))),
        );
        bytes = new Uint8Array(await blob.arrayBuffer());
      } else
        bytes = new TextEncoder().encode(
          JSON.stringify({ ...world, mode, show }),
        );
      if (await invoke("write_atlas", bytes)) {
        if (!png) {
          saved.current = world;
          savedView.current = viewKey;
        }
        note(
          png
            ? "已导出 " + prefs.exportWidth + " 像素宽 PNG"
            : "世界工程已保存",
        );
      }
    });
  }
  function open() {
    run(async () => {
      if (dirty && !(await ask("放弃未保存的修改并打开工程？"))) return;
      const data = await invoke<ArrayBuffer>("read_atlas");
      if (!data.byteLength) return;
      const doc = JSON.parse(new TextDecoder().decode(data));
      const next = validate(doc),
        grid = await sample(next.settings);
      setSnapshot({ world: next, field: grid });
      settings(next.settings);
      saved.current = next;
      undoStack.current = [];
      redoStack.current = [];
      enter("");
      select("");
      search("");
      reset();
      equip("选择");
      if (modes.includes(doc.mode)) style(doc.mode);
      if (doc.show && layers.every((l) => typeof doc.show[l] === "boolean"))
        toggle(doc.show);
      savedView.current = JSON.stringify([
        modes.includes(doc.mode) ? doc.mode : mode,
        doc.show && layers.every((l) => typeof doc.show[l] === "boolean")
          ? doc.show
          : show,
      ]);
    });
  }
  function remove(o: Item) {
    if (world.items.some((i) => i.map === o.id || i.parent === o.id)) {
      note("请先迁移或移除下属对象");
      return;
    }
    commit(world.items.filter((i) => i.id !== o.id));
    select("");
  }
  function visit(o: Item) {
    if (o.kind !== "城市" || o.map) return;
    if (!o.plan && !world.items.some((i) => i.map === o.id))
      commit([...world.items, ...cityPlan(o)]);
    worldView.current = view;
    enter(o.id);
    equip("选择");
    select("");
    panel("对象");
    search("");
    reset();
  }
  async function replan(plan: string) {
    if (!town) return;
    if (
      locals.length &&
      !(await ask(
        "当前城内的分区、道路和建筑会被替换。可用撤销恢复。",
        "重建" + town.name,
        "应用布局",
      ))
    )
      return;
    const next = { ...town, plan };
    commit([
      ...world.items
        .filter((o) => o.map !== city)
        .map((o) => (o.id === city ? next : o)),
      ...cityPlan(next),
    ]);
    select("");
    activate("选择");
    reset();
  }
  function back() {
    enter("");
    select(city);
    camera(worldView.current);
    search("");
    equip("选择");
  }
  function choose(o: Item, locate = false) {
    if (o.map !== city) {
      if (!city) worldView.current = view;
      enter(o.map);
    }
    select(o.id);
    panel("对象");
    if (o.kind === "国家") territory(o.id);
    if (locate) {
      const c = canvas.current!,
        z = o.kind === "大陆" ? 0.9 : o.kind === "国家" ? 1.6 : 3;
      camera({
        x: c.clientWidth / 2 - o.x * z,
        y: c.clientHeight / 2 - o.y * z,
        z,
      });
      equip("选择");
    }
  }
  function activate(t: Tool) {
    equip(t);
    note("");
    select("");
    panel("对象");
    if (t === "地貌") style("地貌");
    if (t === "疆域" && mode === "地貌") style("政区");
  }
  useEffect(() => {
    if (welcome) return;
    const down = (e: KeyboardEvent) => {
      if (e.key === "F5" || (e.ctrlKey && e.key === "r")) e.preventDefault();
      if ((e.target as Element).matches("input,textarea,select")) {
        if (e.ctrlKey && e.key === "s") {
          e.preventDefault();
          (e.target as HTMLElement).blur();
          setTimeout(
            () =>
              document
                .querySelector<HTMLButtonElement>(
                  '.atlas header [title="保存工程"]',
                )
                ?.click(),
            0,
          );
        }
        return;
      }
      if (e.key === " ") space.current = true;
      if (vertices.length) {
        if (e.key === "Enter") {
          e.preventDefault();
          finishVertices();
          return;
        }
        if (e.key === "Backspace" || (e.ctrlKey && e.key === "z")) {
          e.preventDefault();
          setVertices(vertices.slice(0, -1));
          return;
        }
      }
      if (e.key === "Escape") {
        drag.current = undefined;
        render();
        focus(false);
        activate("选择");
      }
      if (e.key === "Tab") {
        e.preventDefault();
        focus(!hidden);
      }
      if (e.ctrlKey) {
        if (e.key === "s") {
          e.preventDefault();
          save();
        }
        if (e.key === "z" || e.key === "y")
          history(e.key === "z" && !e.shiftKey);
      }
      if (e.key === "Delete" && active && !busy) remove(active);
      if (e.key === "[" || e.key === "]")
        radius((v) => Math.max(3, Math.min(120, v + (e.key === "[" ? -4 : 4))));
    };
    const up = () => {
      space.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  });
  function xy(e: PointerEvent<HTMLCanvasElement>): P {
    const b = e.currentTarget.getBoundingClientRect();
    return [
      clamp((e.clientX - b.x - view.x) / view.z, 1599.9),
      clamp((e.clientY - b.y - view.y) / view.z, 899.9),
    ];
  }
  function districtAt(x: number, y: number) {
    return [...locals]
      .reverse()
      .find((o) => o.kind === "分区" && o.points && inside(o.points, x, y));
  }
  function hit([x, y]: P) {
    if (!city && show.城镇 && view.z >= prefs.detail / 100) {
      if (show.遗迹 && view.z >= prefs.buildingZoom / 100) {
        for (const town of locals)
          if (
            town.kind === "城市" &&
            Math.abs(x - town.x) < 25 &&
            Math.abs(y - town.y) < 15
          ) {
            const found = world.items.find(
              (o) =>
                o.map === town.id &&
                !o.points &&
                Math.hypot(
                  x - town.x - (o.x - 800) * townScale,
                  y - town.y - (o.y - 450) * townScale,
                ) *
                  view.z <
                  11,
            );
            if (found) return found;
          }
      }
      const place = locals.find(
        (o) =>
          o.kind === "城市" &&
          Math.abs(o.x - x) < 24 &&
          Math.abs(o.y - y) < 14 &&
          world.items.some(
            (part) =>
              part.map === o.id &&
              part.points &&
              area(part) &&
              inside(
                part.points,
                (x - o.x) / townScale + 800,
                (y - o.y) / townScale + 450,
              ),
          ),
      );
      if (place) return place;
    }
    if (active && area(active) && pathDist(active, x, y) < 8 / view.z)
      return active;
    const nodes = locals.filter(
      (o) =>
        !o.points &&
        o.kind !== "大陆" &&
        o.kind !== "国家" &&
        (["城市", "村镇", "港口"].includes(o.kind) ? show.城镇 : show.遗迹),
    );
    return (
      nodes.find((o) => pathDist(o, x, y) < 13 / view.z) ||
      locals.find(
        (o) =>
          o.kind === "国家" &&
          show.地名 &&
          Math.hypot(o.x - x, o.y - 24 / view.z ** 0.82 - y) < 22 / view.z,
      ) ||
      locals.find(
        (o) =>
          o.points &&
          !isBrush(o) &&
          !area(o) &&
          !(o.subtype === "支路" && view.z < 0.42) &&
          (o.kind === "河流" ? show.河流 : show.道路) &&
          pathDist(o, x, y) < 4 / view.z,
      ) ||
      (city
        ? (locals.find((o) => area(o) && pathDist(o, x, y) < 7 / view.z) ??
          districtAt(x, y))
        : base?.at(x, y))
    );
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (busy || e.button > 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    note("");
    const p = xy(e),
      t = space.current || e.button === 1 || hidden ? "平移" : tool;
    if (
      t !== "平移" &&
      t !== "选择" &&
      (p[0] <= 0 || p[1] <= 0 || p[0] >= 1599.9 || p[1] >= 899.9)
    )
      return;
    if (precise && pointTool && t === tool) {
      const next = snapPoint(p, t);
      if (
        !vertices.length ||
        Math.hypot(
          next[0] - vertices.at(-1)![0],
          next[1] - vertices.at(-1)![1],
        ) *
          view.z >
          2
      )
        setVertices([...vertices, next]);
      return;
    }
    const item = t === "选择" ? hit(p) : undefined;
    if (item && item.map !== city) {
      choose(item, true);
      return;
    }
    if (!city && item?.kind === "城市" && view.z >= prefs.detail / 100) {
      choose(item);
      drag.current = { tool: "平移", points: [p], x: e.clientX, y: e.clientY };
      return;
    }
    if (item) choose(item);
    else if (t === "选择") select("");
    drag.current = {
      tool: t === "选择" && !item ? "平移" : t,
      points: [p],
      x: e.clientX,
      y: e.clientY,
      item,
    };
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current,
      p = xy(e);
    if (!d) return;
    if (d.tool === "平移") {
      const dx = e.clientX - d.x,
        dy = e.clientY - d.y;
      camera((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      d.x = e.clientX;
      d.y = e.clientY;
      return;
    }
    const last = d.points.at(-1)!;
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1 / view.z) return;
    d.points.push(p);
    const c = e.currentTarget.getContext("2d")!;
    if (d.item || d.tool === "分区" || d.tool === "城界") render();
    c.save();
    c.translate(view.x, view.y);
    c.scale(view.z, view.z);
    c.lineWidth = strokes.slice(0, 4).includes(d.tool) ? width : 3 / view.z;
    c.lineCap = "round";
    c.strokeStyle = d.tool === "地貌" ? bio : "#fcf7bb";
    c.globalAlpha = 0.67;
    if (d.tool === "分区" || d.tool === "城界") {
      line(c, [...d.points, d.points[0]]);
      c.fillStyle =
        d.tool === "分区" ? zoneColors[zones.indexOf(zone)] : "#edf4eb77";
      c.fill();
    } else if (d.item) {
      c.beginPath();
      c.arc(...p, 11 / view.z, 0, 7);
      c.stroke();
    } else line(c, [last, p]);
    c.restore();
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    drag.current = undefined;
    if (!d || d.tool === "平移") return;
    const [x, y] = xy(e);
    render();
    if (d.item) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) {
        const o = d.item,
          dx = x - d.points[0][0],
          dy = y - d.points[0][1];
        if (o.points && !e.shiftKey) {
          const distance = o.points.map(([a, b]) =>
            Math.hypot(a - d.points[0][0], b - d.points[0][1]),
          );
          const nearest = distance.indexOf(Math.min(...distance));
          const points: P[] = o.points.map(([a, b], i) => {
            const w =
              i === nearest
                ? 1
                : Math.exp(-((distance[i] * view.z) ** 2) / 650);
            return [clamp(a + dx * w, 1599.9), clamp(b + dy * w, 899.9)];
          });
          const [cx, cy] = area(o) ? center(points) : points[0];
          if (prefs.align && o.kind === "分区") {
            const before = o.points;
            commit(
              world.items.map((other) => {
                if (other.id === o.id) return { ...o, points, x: cx, y: cy };
                if (
                  other.map !== city ||
                  other.kind !== "分区" ||
                  !other.points
                )
                  return other;
                let changed = false;
                const moved = other.points.map((p) => {
                  const i = before.findIndex(
                    (q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.001,
                  );
                  if (i < 0) return p;
                  changed = true;
                  return points[i];
                });
                if (!changed) return other;
                const [x, y] = center(moved);
                return { ...other, points: moved, x, y };
              }),
            );
          } else patch(o, { points, x: cx, y: cy });
          return;
        }
        patch(o, {
          ...(o.kind === "建筑"
            ? { parent: districtAt(x, y)?.id || city }
            : {}),
          x: o.x + dx,
          y: o.y + dy,
          points: o.points?.map(([a, b]) => [a + dx, b + dy]),
        });
      }
      return;
    }
    addFeature(d.tool, d.points, x, y);
  }
  function snapPoint(p: P, t: Tool): P {
    const border = t === "分区" || t === "城界";
    if (!(border ? prefs.align : t === "道路" && prefs.snap)) return p;
    let best = p,
      dist = prefs.snapRadius / view.z;
    for (const o of locals)
      if (border ? area(o) : o.kind === "道路")
        for (const q of o.points || []) {
          const r = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (r < dist) {
            dist = r;
            best = q;
          }
        }
    return best;
  }
  function finishVertices() {
    if (
      !pointTool ||
      vertices.length < (["分区", "城界"].includes(tool) ? 3 : 2)
    )
      return;
    addFeature(tool, vertices, ...vertices[0]);
    setVertices([]);
  }
  function addFeature(tool: Tool, points: P[], x: number, y: number) {
    const d = { tool, points };
    const kind = d.tool === "遗迹" ? poi : (d.tool as Kind);
    const parent =
      city ||
      (kind === "疆域"
        ? brushId
        : kind === "国家"
          ? world.items.find((o) => o.kind === "大陆")?.id
          : base?.at(x, y)?.id) ||
      "";
    if (kind === "疆域" && !parent) {
      note("请先建立国家");
      return;
    }
    const o = make(kind, x, y, city, parent);
    if (kind === "城界" || kind === "分区") {
      if (d.points.length < 3) {
        note("按住左键拖动画出闭合区域");
        return;
      }
      const pts =
        precise && pointTool
          ? d.points
          : d.points.filter(
              (p, i) => i % Math.max(1, Math.floor(d.points.length / 80)) === 0,
            );
      const [cx, cy] = center(pts);
      Object.assign(o, {
        x: cx,
        y: cy,
        points: pts,
        width: kind === "分区" ? 2 : 5,
      });
      if (kind === "分区")
        Object.assign(o, {
          subtype: zone,
          name: zone,
          color: zoneColors[zones.indexOf(zone)],
        });
    } else if (kind === "建筑") {
      Object.assign(o, {
        name: building,
        subtype: building,
        parent: districtAt(x, y)?.id || city,
      });
    } else if (strokes.includes(kind)) {
      if (city && prefs.snap && kind === "道路") {
        const nodes = locals
          .filter((o) => o.kind === "道路")
          .flatMap((o) => o.points || []);
        for (const i of [0, d.points.length - 1]) {
          const [px, py] = d.points[i];
          const snap = nodes.find(
            ([a, b]) => Math.hypot(px - a, py - b) < prefs.snapRadius / view.z,
          );
          if (snap) d.points[i] = snap;
        }
      }
      o.points = d.points;
      o.width = strokes.slice(0, 4).includes(kind)
        ? width
        : Math.max(1, width / 10);
      o.color = kind === "地貌" ? bio : "";
      if (!isBrush(o) && o.points.length < 2) return;
    } else if (kind === "国家")
      o.color = palette[countries.length % palette.length];
    if (o.kind === "城市") o.plan = "空白";
    commit([
      ...world.items.filter(
        (i) => !(kind === "城界" && i.map === city && i.kind === "城界"),
      ),
      o,
    ]);
    if (!isBrush(o)) {
      choose(o);
      equip("选择");
    }
  }

  const parents = active
    ? world.items.filter(
        (o) =>
          o.id !== active.id &&
          (city
            ? o.id === city ||
              (active.kind === "建筑" && o.map === city && o.kind === "分区")
            : active.kind === "国家"
              ? o.kind === "大陆"
              : active.kind === "大陆"
                ? false
                : ["大陆", "国家"].includes(o.kind) ||
                  (o.kind === "城市" && active.kind !== "城市" && !o.map)),
      )
    : [];
  const list = (query ? world.items : locals).filter(
    (o) =>
      !isBrush(o) &&
      (!query
        ? city || ["大陆", "国家", "城市", "遗迹"].includes(o.kind)
        : [o.kind, o.name, o.entity_id].join(" ").includes(query)),
  );
  const tabs = ["对象", "生成", "图层"];
  const basic = (
    <>
      {" "}
      <label>
        构图
        <select
          value={params.layout}
          onChange={(e) => settings({ ...params, layout: +e.target.value })}
        >
          {["双大陆", "泛大陆", "群岛", "内海"].map((t, i) => (
            <option key={t} value={i}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        种子
        <div className="flex">
          <input
            type="number"
            value={params.seed}
            onChange={(e) =>
              settings({
                ...params,
                seed: clamp(Math.floor(+e.target.value), 4294967295),
              })
            }
          />
          <button
            onClick={() =>
              settings({
                ...params,
                seed: Math.floor(Math.random() * 9999999),
              })
            }
          >
            <Shuffle />
          </button>
        </div>
      </label>
      {(
        [
          ["海平面", "sea", -60, 60],
          ["海岸破碎度", "rough", 0, 180],
          ["国家数量", "nations", 2, 24],
          ["聚落与遗迹", "towns", 0, 300],
        ] as const
      ).map(([name, key, min, max]) => (
        <label key={key}>
          {name} <b>{params[key]}</b>
          <input
            type="range"
            min={min}
            max={max}
            value={params[key]}
            onChange={(e) => settings({ ...params, [key]: +e.target.value })}
          />
        </label>
      ))}
    </>
  );
  const advanced = (
    <details>
      <summary>进阶 · 水系和聚落</summary>
      {(
        [
          ["河流源点", "rivers", 104, 240],
          ["道路连接比例 %", "roads", 100, 100],
          ["遗迹比例 %", "ruins", 11, 80],
        ] as const
      ).map(([title, key, fallback, max]) => (
        <label key={key}>
          {title}
          <b>{params[key] ?? fallback}</b>
          <input
            type="range"
            min={0}
            max={max}
            value={params[key] ?? fallback}
            onChange={(e) => settings({ ...params, [key]: +e.target.value })}
          />
        </label>
      ))}
      <label>
        城市默认布局
        <select
          value={params.townPlan ?? "混合"}
          onChange={(e) => settings({ ...params, townPlan: e.target.value })}
        >
          {["混合", ...plans].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    </details>
  );
  if (welcome)
    return (
      <div className="landing">
        <div className="chart">
          <Compass />
          <span> AETHER ATLAS　 /　 CARTOGRAPHY </span>
        </div>
        <section className="inspector startPage">
          <b>✧　AETHERATLAS　 /　 地图工作室</b>
          <h1>{creating ? "新建世界" : "AetherAtlas"}</h1>
          {creating ? (
            <>
              {basic}
              {advanced}
              <hr />
              <div className="flex">
                <button disabled={busy} onClick={() => create(false)}>
                  返回
                </button>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => build(params, true)}
                >
                  创建地图
                </button>
              </div>
            </>
          ) : (
            <>
              <p>从大陆到街巷，绘制你的世界。</p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  settings({
                    ...defaults,
                    seed: crypto.getRandomValues(new Uint32Array(1))[0],
                  });
                  create(true);
                }}
              >
                <Plus />
                新建地图
              </button>
              <button disabled={busy} onClick={open}>
                <FolderOpen />
                打开工程<small>.aethermap</small>
              </button>
              <button disabled={busy} onClick={legacy}>
                <PenTool />
                岛屿画室<small>独立工作区</small>
              </button>
            </>
          )}
          <p role="status">{busy ? "正在准备地图…" : status}</p>
        </section>
      </div>
    );
  return (
    <div className={"atlas " + (hidden ? "wide" : "")}>
      <header>
        <Compass className="brand" />
        <strong>AetherAtlas</strong>
        <i />
        <DesktopMenu
          home={async () => {
            if (
              !lock.current &&
              (!dirty || (await ask("返回欢迎页将放弃未保存的修改。继续吗？")))
            )
              location.reload();
          }}
          open={open}
          focus={() => focus(!hidden)}
          generate={() => {
            panel("生成");
            focus(false);
          }}
          apply={setPrefs}
          legacy={async () => {
            if (
              !dirty ||
              (await ask("离开世界编辑，未保存修改会丢失。继续吗？"))
            )
              legacy();
          }}
        />
        <Gazetteer
          world={world}
          city={city}
          selected={selected}
          locate={(o) => {
            focus(false);
            search("");
            choose(o, true);
          }}
        />
        <div className="grow" />
        <button title="保存工程" onClick={() => save()}>
          <Save />
          保存{dirty ? " •" : ""}
        </button>
        <button
          disabled={!undoStack.current.length}
          title="撤销"
          onClick={() => history(true)}
        >
          <Undo2 />
        </button>
        <button
          disabled={!redoStack.current.length}
          title="重做"
          onClick={() => history(false)}
        >
          <Redo2 />
        </button>

        <button className="primary" onClick={() => save(true)}>
          <Download />
          导出 PNG
        </button>
      </header>
      {!hidden && (
        <nav>
          {(Object.keys(tools) as Tool[])
            .filter((k) =>
              !city
                ? !["建筑", "城界", "分区"].includes(k)
                : !["造陆", "挖海", "疆域", "地貌", "城市", "国家"].includes(k),
            )
            .map((k) => {
              const I = tools[k];
              return (
                <button
                  key={k}
                  className={tool === k ? "active" : ""}
                  onClick={() => activate(k)}
                >
                  <I />
                  {k}
                </button>
              );
            })}
        </nav>
      )}
      <section className="workspace">
        <div className="mapbar">
          <button onClick={() => (city ? back() : reset())}>
            <MapIcon />
            世界
          </button>
          <ChevronRight />
          {town?.name || "大陆全图"}
          <div className="grow" />
          {!city &&
            modes.map((m) => (
              <button
                key={m}
                className={m === mode ? "active" : ""}
                onClick={() => {
                  style(m);
                  if (
                    (tool === "地貌" && m !== "地貌") ||
                    (tool === "疆域" && m === "地貌")
                  )
                    activate("选择");
                }}
              >
                {m}
              </button>
            ))}
          {city && <button onClick={back}>返回大陆</button>}
        </div>
        <canvas
          ref={canvas}
          style={{
            cursor:
              tool === "平移"
                ? "grab"
                : tool === "选择"
                  ? "default"
                  : "crosshair",
          }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={() => {
            drag.current = undefined;
            render();
          }}
          onDoubleClick={(e) => {
            if (active?.kind === "城市" && tool === "选择") visit(active);
          }}
          onWheel={(e) => {
            if (!drag.current)
              zoom(
                Math.exp((-e.deltaY * 0.0014 * prefs.speed) / 100),
                e.nativeEvent.offsetX,
                e.nativeEvent.offsetY,
              );
          }}
        />
        <div className="mapbar">
          <span>
            {status ||
              (hidden
                ? "Tab 恢复工具"
                : tool === "选择"
                  ? active?.points
                    ? "拖动局部改线 · Shift 拖动整条路线"
                    : "点选区域或地标 · 拖动调整位置 · 双击城市进入"
                  : pointTool && precise
                    ? "逐点绘制 · Enter 完成 · Backspace 回退"
                    : tool === "分区" || tool === "城界"
                      ? "拖动画轮廓，松开闭合 · 选择后拖动边缘调整"
                      : strokes.includes(tool)
                        ? "拖动画笔 · [ ] 调宽度 · Ctrl+Z 撤销"
                        : "点击地图放置 · 空格拖动平移")}
          </span>
          <div className="grow" />
          <button onClick={() => zoom(0.8)}>
            <Minus />
          </button>
          {Math.round(view.z * 100)}%
          <button onClick={() => zoom(1.25)}>
            <Plus />
          </button>
          <button onClick={reset}>
            <Scan />
          </button>
        </div>
      </section>
      {!hidden && (
        <section className="inspector">
          <div className="tabs">
            {tabs.map((t, i) => {
              const Icon = [MapPin, Settings2, Layers][i];
              return (
                <button
                  key={t}
                  className={t === tab ? "active" : ""}
                  onClick={() => panel(t)}
                >
                  <Icon />
                  {t}
                </button>
              );
            })}
          </div>
          {tab === "生成" && city ? (
            <>
              <h2>城市布局</h2>
              <p>
                空白画布允许自由绘制。模板生成的每个分区、建筑和道路也可单独编辑。
              </p>
              {plans.map((plan) => (
                <button
                  key={plan}
                  className="entry"
                  onClick={() => replan(plan)}
                >
                  {plan === "空白" ? "清空并自由绘制" : plan + "布局"}
                </button>
              ))}
            </>
          ) : tab === "生成" ? (
            <>
              <h2>生成世界</h2>
              <p>只需修改想控制的参数。重新生成可撤销。</p>
              {basic}
              <button
                className="active w-full"
                onClick={reshape}
                disabled={!!city}
              >
                只调整海平面与海岸
              </button>
              <p>保留对象和手绘笔迹，河道与道路仍在原位。</p>
              {advanced}
              <hr />
              <button className="primary w-full" onClick={() => build(params)}>
                重新生成整个世界
              </button>
              <button
                className="w-full"
                onClick={() =>
                  build({ ...params, seed: Math.floor(Math.random() * 999999) })
                }
              >
                <Shuffle />
                换一个世界
              </button>
            </>
          ) : tab === "图层" ? (
            <>
              <h2>显示与导出</h2>
              {layers.map((l) => (
                <label key={l}>
                  <input
                    type="checkbox"
                    checked={show[l]}
                    onChange={() => toggle({ ...show, [l]: !show[l] })}
                  />{" "}
                  {l}
                </label>
              ))}
              <p>PNG 保留当前图层。选择高亮和工作台会自动隐藏。</p>
            </>
          ) : (
            <>
              {active ? (
                <div key={active.id}>
                  {active.parent && (
                    <button
                      className="entry"
                      onClick={() =>
                        choose(
                          world.items.find((i) => i.id === active.parent)!,
                          true,
                        )
                      }
                    >
                      上级 ·{" "}
                      {world.items.find((i) => i.id === active.parent)?.name}
                    </button>
                  )}
                  <h2>
                    {active.kind}
                    <button title="删除" onClick={() => remove(active)}>
                      <Trash2 />
                    </button>
                  </h2>
                  <label>
                    名称
                    <input
                      defaultValue={active.name}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        if (e.target.value !== active.name)
                          patch(active, { name: e.target.value });
                      }}
                    />
                  </label>
                  {(active.kind === "建筑" || active.kind === "分区") && (
                    <label>
                      功能类型
                      <select
                        value={active.subtype}
                        onChange={(e) => {
                          const subtype = e.target.value;
                          patch(active, {
                            subtype,
                            name:
                              active.name === active.subtype
                                ? subtype
                                : active.name,
                            ...(active.kind === "分区"
                              ? { color: zoneColors[zones.indexOf(subtype)] }
                              : {}),
                          });
                        }}
                      >
                        {(active.kind === "分区" ? zones : buildings).map(
                          (v) => (
                            <option key={v}>{v}</option>
                          ),
                        )}
                      </select>
                    </label>
                  )}
                  {parents.length > 0 && (
                    <label>
                      所属层级
                      <select
                        value={active.parent}
                        onChange={(e) =>
                          patch(active, { parent: e.target.value })
                        }
                      >
                        <option value="">未指定</option>
                        {parents.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.kind} · {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {active.kind === "城市" && (
                    <button
                      className="primary w-full"
                      onClick={() => visit(active)}
                    >
                      进入城市地图 <ChevronRight />
                    </button>
                  )}
                  {active.kind === "国家" && (
                    <button
                      className="active w-full"
                      onClick={() => {
                        territory(active.id);
                        activate("疆域");
                      }}
                    >
                      绘制本国边界
                    </button>
                  )}
                  {[
                    "国家",
                    "建筑",
                    "分区",
                    "城市",
                    "村镇",
                    "河流",
                    "航线",
                    "道路",
                    "遗迹",
                    "港口",
                    "神殿",
                    "森林",
                    "山峰",
                  ].includes(active.kind) && (
                    <label>
                      地图颜色
                      <input
                        type="color"
                        value={active.color || "#53382f"}
                        onChange={(e) =>
                          patch(active, { color: e.target.value })
                        }
                      />
                    </label>
                  )}
                  {active.points && (
                    <label>
                      线宽
                      <input
                        type="range"
                        min={1}
                        max={20}
                        value={active.width}
                        onChange={(e) =>
                          patch(active, { width: +e.target.value })
                        }
                      />
                    </label>
                  )}
                  <label>
                    AETHERCOD · entity_id
                    <input
                      placeholder="输入词条 ID"
                      defaultValue={active.entity_id}
                      onBlur={(e) => {
                        if (e.target.value !== active.entity_id)
                          patch(active, { entity_id: e.target.value.trim() });
                      }}
                    />
                  </label>
                  <label>
                    设定笔记
                    <textarea
                      defaultValue={active.notes}
                      placeholder="地貌、历史或探索线索…"
                      onBlur={(e) => {
                        if (e.target.value !== active.notes)
                          patch(active, { notes: e.target.value });
                      }}
                    />
                  </label>
                </div>
              ) : (
                <>
                  <h2>{tool === "选择" ? "地图索引" : tool}</h2>
                  {pointTool && (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          checked={precise}
                          onChange={(e) => {
                            setPrecise(e.target.checked);
                            setVertices([]);
                          }}
                        />{" "}
                        逐点绘制
                      </label>
                      {precise && (
                        <>
                          <p>
                            点击添加顶点 · Backspace 退一点 · Enter 完成 · Esc
                            取消
                          </p>
                          <button
                            className="primary w-full"
                            disabled={
                              vertices.length <
                              (["分区", "城界"].includes(tool) ? 3 : 2)
                            }
                            onClick={finishVertices}
                          >
                            完成绘制 · {vertices.length} 点
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {tool === "分区" && (
                    <div className="swatches">
                      {zones.map((name, i) => (
                        <button
                          key={name}
                          className={zone === name ? "active" : ""}
                          onClick={() => setZone(name)}
                        >
                          <em style={{ background: zoneColors[i] }} />
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                  {tool === "建筑" && (
                    <div className="swatches">
                      {buildings.map((name) => (
                        <button
                          key={name}
                          className={building === name ? "active" : ""}
                          onClick={() => setBuilding(name)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                  {tool === "地貌" && (
                    <div className="swatches">
                      {greens.map((color, i) => (
                        <button
                          className={bio === color ? "active" : ""}
                          key={color}
                          onClick={() => pigment(color)}
                        >
                          <em style={{ background: color }} />
                          {["森林", "草地", "荒漠", "岩山", "雪原", "湖泊"][i]}
                        </button>
                      ))}
                    </div>
                  )}
                  {tool === "遗迹" && (
                    <select
                      value={poi}
                      onChange={(e) => category(e.target.value as Kind)}
                    >
                      {["遗迹", "神殿", "山峰", "森林", "港口", "村镇"].map(
                        (k) => (
                          <option key={k}>{k}</option>
                        ),
                      )}
                    </select>
                  )}
                  {tool === "疆域" && (
                    <select
                      value={brushId}
                      onChange={(e) => territory(e.target.value)}
                    >
                      {countries.map((o) => (
                        <option value={o.id} key={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {strokes.includes(tool) && (
                    <label>
                      笔宽 <b>{width}</b>
                      <input
                        type="range"
                        min={3}
                        max={120}
                        value={width}
                        onChange={(e) => radius(+e.target.value)}
                      />
                    </label>
                  )}
                  <p>
                    {city
                      ? "城市街区与兴趣点"
                      : countries.length +
                        " 个国家　" +
                        locals.filter((i) => i.kind === "城市").length +
                        " 座城市　" +
                        locals.filter((i) => i.kind === "遗迹").length +
                        " 处遗迹"}
                  </p>
                </>
              )}
              <hr />
              <div className="flex items-center gap-2">
                <Search />
                <input
                  placeholder="搜索地名、类型或词条 ID"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </div>
              {active &&
                !query &&
                world.items.some(
                  (o) => o.parent === active.id && !isBrush(o),
                ) && (
                  <details open>
                    <summary>下属地点与路线</summary>
                    {world.items
                      .filter((o) => o.parent === active.id && !isBrush(o))
                      .map((o) => (
                        <button
                          className="entry"
                          key={o.id}
                          onClick={() => choose(o, true)}
                        >
                          {o.name}
                          <small>{o.kind}</small>
                        </button>
                      ))}
                  </details>
                )}
              {list.map((o) => (
                <button
                  className={"entry " + (o.id === selected ? "active" : "")}
                  key={o.id}
                  onClick={() => choose(o, true)}
                >
                  <em style={{ background: o.color || "#75919f" }} />
                  {o.name}
                  <small>{o.kind}</small>
                </button>
              ))}
            </>
          )}
        </section>
      )}
      {busy && <div className="working">正在处理地图…</div>}
    </div>
  );
}
