import { connections, moveJunction, editVertex, type Junction } from "./roads";
import { relativeZoom, levelName, shown, settlement, detailAt } from "./levels";
import { villages } from "./world";
import { renew, applyRenewal, type Bounds } from "./renew";
import {
  homes,
  containsHouse,
  changeLot,
  rectangle,
  defaultLot,
  frontage,
  corner,
  resize,
} from "./houses";
import { roof } from "./district";
import { Welcome } from "./Welcome";
import "./landing.css";
import { area, districts } from "./district";
import { localCamera, worldCamera, townScale, zoomAt } from "./navigation";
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
  House,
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
  村镇: House,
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
  const [prefs, setPrefs] = useState(preferences);
  const [admin, setAdmin] = useState("郡");
  const [drawHouse, setDrawHouse] = useState(false);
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
  const [ghost, setGhost] = useState<Item[]>([]),
    [opacity, fade] = useState(35),
    [tracing, showGhost] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null),
    imageTicket = useRef(0);
  const [sketch, setSketch] = useState<ImageBitmap>();
  const [align, position] = useState({ x: 0, y: 0, scale: 100, angle: 0 });
  const hasGhost = ghost.length > 0 || !!sketch;
  useEffect(() => () => sketch?.close(), [sketch]);
  function discardGhost() {
    imageTicket.current++;
    setGhost([]);
    setSketch(undefined);
  }
  async function importSketch(file: File) {
    const ticket = ++imageTicket.current;
    try {
      if (
        !["image/jpeg", "image/png"].includes(file.type) ||
        file.size > 32 * 1024 * 1024
      )
        throw Error();
      const bitmap = await createImageBitmap(file);
      if (ticket !== imageTicket.current) {
        bitmap.close();
        return;
      }
      setSketch(bitmap);
      setGhost([]);
      showGhost(true);
      cancelBox();
      position({ x: 0, y: 0, scale: 100, angle: 0 });
      note("已导入城市底稿");
    } catch {
      if (ticket === imageTicket.current)
        note("请选择 32 MB 以内的 PNG 或 JPEG 图片");
    }
  }
  const [boxing, boxMode] = useState(false),
    [bounds, setBounds] = useState<Bounds>(),
    [revision, reroll] = useState(1),
    [amount, setAmount] = useState(5);
  const boxStart = useRef<P | undefined>(undefined);
  const proposal = useMemo(
    () =>
      bounds && city
        ? renew(world.items, city, bounds, revision, amount)
        : undefined,
    [bounds, city, world, revision, amount],
  );
  const previewing = !!city && tab === "生成" && boxing;
  useEffect(() => {
    discardGhost();
    setBounds(undefined);
    boxMode(false);
    boxStart.current = undefined;
  }, [city, world.id]);
  useEffect(() => {
    setBounds(undefined);
    boxStart.current = undefined;
    if (tab !== "生成") boxMode(false);
  }, [world, tab]);
  function cancelBox() {
    setBounds(undefined);
    boxStart.current = undefined;
    boxMode(false);
  }
  function outline(c: CanvasRenderingContext2D, [x, y, u, v]: Bounds) {
    c.save();
    c.translate(view.x, view.y);
    c.scale(view.z, view.z);
    c.fillStyle = "#2bb3b71c";
    c.fillRect(x, y, u - x, v - y);
    c.strokeStyle = "#006969";
    c.lineWidth = 2 / view.z;
    c.setLineDash([7 / view.z, 4 / view.z]);
    c.strokeRect(x, y, u - x, v - y);
    c.restore();
  }
  const [precise, setPrecise] = useState(false),
    [vertices, setVertices] = useState<P[]>([]);
  useEffect(() => {
    setVertices([]);
  }, [city, tool, world]);
  const pointTool = ["道路", "河流", "城界", "分区"].includes(tool);
  const [view, setCamera] = useState<Camera>({ x: 0, y: 0, z: 1 }),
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
  const lots = useMemo(
    () => (city ? homes(world.items.filter((o) => o.map === city)) : []),
    [city, world.items],
  );
  const active =
      world.items.find((o) => o.id === selected) ??
      lots.find((o) => o.id === selected),
    town = world.items.find((o) => o.id === city);
  const countries = world.items.filter((o) => o.kind === "国家"),
    locals = world.items.filter((o) => o.map === city);
  const roadInfo = useMemo(
    () =>
      active?.kind === "道路" && active.points
        ? connections(active, world.items)
        : undefined,
    [active, world.items],
  );
  const [nodeMode, setNodeMode] = useState<"insert" | "remove" | "move">(
    "move",
  );
  useEffect(() => setNodeMode("move"), [selected, city]);
  const brushId = countries.some((o) => o.id === nation)
    ? nation
    : countries[0]?.id;
  const lock = useRef(false),
    space = useRef(false);
  const drag = useRef<
    | {
        tool: Tool;
        points: P[];
        x: number;
        y: number;
        item?: Item;
        anchor?: P;
        junction?: Junction;
      }
    | undefined
  >(undefined);
  const worldView = useRef(view);
  const groundKey = JSON.stringify(
    world.items
      .filter(
        (o) =>
          isBrush(o) ||
          o.kind === "国家" ||
          o.kind === "城市" ||
          (!o.map && o.kind === "分区"),
      )
      .map((o) => [o.id, o.x, o.y, o.color, o.parent, o.width, o.points]),
  );
  const base = useMemo(
    () =>
      field.length ? baseMap(field, world.items, mode, show.国界) : undefined,
    [field, groundKey, mode, show.国界],
  );
  const frame = useRef(0),
    targetView = useRef<Camera | null>(null);
  function stopZoom() {
    cancelAnimationFrame(frame.current);
    targetView.current = null;
  }
  useEffect(() => () => stopZoom(), []);
  function camera(next: Parameters<typeof setCamera>[0]) {
    stopZoom();
    setCamera(next);
  }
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
    const from = view,
      to = targetView.current || view;
    const next = zoomAt(
      to,
      Math.max(0.12, Math.min(city ? 24 : 1200, to.z * f)),
      x,
      y,
    );
    stopZoom();
    if (
      town &&
      f < 1 &&
      next.z < 0.31 &&
      prefs.continuous &&
      !vertices.length &&
      ["选择", "平移"].includes(tool)
    ) {
      const globe = worldCamera(next, town);
      enter("");
      select(town.id);
      search("");
      camera(globe);
      return;
    }
    if (
      !prefs.smooth ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      camera(next);
      return;
    }
    targetView.current = next;
    const start = performance.now();
    function tick(now: number) {
      const t = 1 - (1 - Math.min(1, Math.max(0, (now - start) / 155))) ** 3;
      if (t >= 1) {
        targetView.current = null;
        setCamera(next);
        return;
      }
      const z = from.z * (next.z / from.z) ** t;
      const u = from.z === next.z ? t : (z - from.z) / (next.z - from.z);
      setCamera({
        x: from.x + (next.x - from.x) * u,
        y: from.y + (next.y - from.y) * u,
        z,
      });
      frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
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
      tracing && (sketch || ghost[0]?.map === city)
        ? { parts: ghost, opacity: opacity / 100, sketch, align }
        : undefined,
    );
    if (!hidden && roadInfo && show.道路) {
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(view.z, view.z);
      function dot(p: P, color: string) {
        ctx.beginPath();
        ctx.arc(...p, 5 / view.z, 0, 7);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "white";
        ctx.lineWidth = 1.5 / view.z;
        ctx.stroke();
      }
      for (const p of roadInfo.open) dot(p, "#cf7226");
      for (const j of roadInfo.junctions) dot(j.p, "#007a69");
      if (!active?.grade) for (const p of roadInfo.rivers) dot(p, "#ba374a");
      ctx.restore();
    }
    if (previewing && bounds && proposal) {
      outline(ctx, bounds);
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(view.z, view.z);
      ctx.lineWidth = 3 / view.z;
      ctx.lineCap = "round";
      for (const o of [...proposal.changed, ...proposal.added]) {
        ctx.strokeStyle = proposal.added.includes(o) ? "#008872" : "#d76b24";
        ctx.beginPath();
        for (const p of o.points!) ctx.lineTo(...p);
        ctx.stroke();
      }
      ctx.restore();
    }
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
    ghost,
    sketch,
    align,
    opacity,
    tracing,
    proposal,
    previewing,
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
  const slider = useRef<"idle" | "start" | "moving">("idle");
  function record(next: World, data = field) {
    if (slider.current === "moving") {
      setSnapshot({ world: next, field: data });
      return;
    }
    if (slider.current === "start") slider.current = "moving";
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
    if (o.locked && changes.locked !== false) {
      note("请先解除锁定");
      return;
    }
    if (o.generated && changes.locked === undefined)
      changes = { ...changes, generated: false };
    if (o.footprint) {
      if (!world.items.some((i) => i.id === o.id) && !changes.parent)
        changes.parent = districtAt(o.x, o.y)?.id || o.map;
      commit(changeLot(world.items, o, changes));
      return;
    }
    commit(world.items.map((v) => (v.id === o.id ? { ...o, ...changes } : v)));
  }
  function history(undo: boolean) {
    if (lock.current || slider.current !== "idle") return;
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
      if (!first && world.items.some((o) => o.locked)) {
        note("有锁定对象，无法替换世界");
        return;
      }
      s = { ...s, bathymetry: true };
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
          c.getContext("2d", { willReadFrequently: true })!,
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
  function open(recentPath?: string) {
    run(async () => {
      if (dirty && !(await ask("放弃未保存的修改并打开工程？"))) return;
      const data = await invoke<ArrayBuffer>("read_atlas", {
        recentPath: recentPath ?? null,
      }).catch((e) => {
        throw new Error(
          recentPath
            ? "无法读取最近工程，请检查文件位置或重新打开。 " + String(e)
            : String(e),
        );
      });
      if (!data.byteLength) return;
      const doc = JSON.parse(new TextDecoder().decode(data));
      const next = validate(doc),
        grid = await sample(next.settings);
      await invoke("accept_world").catch(() =>
        note("工程已打开，最近记录更新失败"),
      );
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
    if (o.locked) {
      note("请先解除锁定");
      return;
    }
    if (world.items.some((i) => i.map === o.id || i.parent === o.id)) {
      note("请先迁移或移除下属对象");
      return;
    }
    commit(
      o.footprint
        ? changeLot(world.items, o)
        : world.items.filter((i) => i.id !== o.id),
    );
    select("");
  }
  function visit(o: Item) {
    if (!settlement(o) || o.map) return;
    if (!o.plan && !world.items.some((i) => i.map === o.id))
      commit([...world.items, ...cityPlan(o)]);
    worldView.current = view;
    enter(o.id);
    equip("选择");
    select("");
    panel("对象");
    search("");
    if (prefs.continuous && view.z * townScale(o) > 0.31)
      camera(localCamera(view, o));
    else reset();
  }
  const isVillage = town?.kind === "村镇";
  const available = isVillage ? villages : plans;
  const types = city
    ? zones
    : ["郡", "领地", "公爵领", "自治市", "辖区", "边境领"];
  const mapLevel = relativeZoom(
    view.z,
    canvas.current?.clientWidth || 1600,
    canvas.current?.clientHeight || 900,
  );
  const [candidate, setCandidate] = useState("多中心");
  const [cityOptions, configure] = useState({
    seed: 0,
    density: 100,
    size: 100,
  });
  const previewRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!town) return;
    configure(
      town.urban ?? {
        seed: Math.floor(town.x * 4837 + town.y * 811),
        density: 100,
        size: 100,
      },
    );
    setCandidate(
      town.plan && available.includes(town.plan) && town.plan !== "空白"
        ? town.plan
        : available[0],
    );
  }, [town?.id, town?.urban, town?.plan]);
  useLayoutEffect(() => {
    const ctx = previewRef.current?.getContext("2d");
    if (!ctx || !town || tab !== "生成") return;
    const parts = cityPlan({ ...town, urban: cityOptions, plan: candidate });
    ctx.setTransform(0.45, 0, 0, 0.45, 0, 0);
    ctx.fillStyle = "#bcd1ba";
    ctx.fillRect(0, 0, 1600, 900);
    districts(
      ctx,
      parts,
      0.46,
      false,
      "",
      { ...prefs, footprints: false, tint: true, boundaries: true },
      true,
      true,
      true,
    );
  }, [tab, town, candidate, cityOptions, prefs, hidden]);
  async function replan(plan: string) {
    if (!town) return;
    if (locals.some((o) => o.locked)) {
      note("城内有锁定对象，请使用局部更新或先解锁");
      return;
    }
    if (
      locals.length &&
      !(await ask(
        "当前城内的分区、道路和建筑会被替换。可用撤销恢复。",
        "重建" + town.name,
        "应用布局",
      ))
    )
      return;
    cancelBox();
    discardGhost();
    const next = { ...town, plan, urban: cityOptions };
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
        z = o.footprint
          ? 5
          : o.kind === "大陆"
            ? fit(c.clientWidth, c.clientHeight).z
            : o.kind === "国家"
              ? fit(c.clientWidth, c.clientHeight).z * 1.8
              : o.kind === "村镇"
                ? 6
                : 3;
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
      if (active?.footprint && !active.locked && !busy) {
        if (e.ctrlKey && e.key.toLowerCase() === "d") {
          e.preventDefault();
          duplicate(active);
          return;
        }
        if (
          ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
        ) {
          e.preventDefault();
          const n = e.shiftKey ? 5 : 1;
          moveHouse(
            active,
            active.x +
              n * (+(e.key === "ArrowRight") - +(e.key === "ArrowLeft")),
            active.y + n * (+(e.key === "ArrowDown") - +(e.key === "ArrowUp")),
          );
          return;
        }
      }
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
      if (e.key === "Escape" && nodeMode !== "move") {
        setNodeMode("move");
        return;
      }
      if (e.key === "Escape" && previewing) {
        cancelBox();
        render();
        return;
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
  function moveHouse(o: Item, x: number, y: number, footprint = o.footprint) {
    x = clamp(x, 1599.9);
    y = clamp(y, 899.9);
    patch(o, { x, y, footprint, parent: districtAt(x, y)?.id || city });
  }
  function duplicate(o: Item) {
    const x = clamp(
      o.x + (o.footprint!.front + 4) * (o.x > 1450 ? -1 : 1),
      1599.9,
    );
    const copy = {
      ...o,
      id: uid(),
      x,
      name: o.name + " 副本",
      entity_id: "",
      parent: districtAt(x, o.y)?.id || city,
    };
    commit([...world.items, copy]);
    choose(copy);
  }
  function hit([x, y]: P) {
    if (
      active?.footprint &&
      (containsHouse(active, x, y) || corner(active, [x, y], view.z))
    )
      return active;
    if (city && prefs.footprints && view.z >= prefs.houseZoom / 100) {
      const lot = [...lots].reverse().find((h) => containsHouse(h, x, y));
      if (lot) return lot;
    }
    if (
      !city &&
      mapLevel >= 2.25 &&
      show.城镇 &&
      view.z >= prefs.detail / 100
    ) {
      if (show.遗迹 || prefs.footprints) {
        for (const town of locals)
          if (
            settlement(town) &&
            view.z >= detailAt(town, prefs.detail) &&
            Math.abs(x - town.x) < 810 * townScale(town) &&
            Math.abs(y - town.y) < 460 * townScale(town)
          ) {
            if (
              prefs.footprints &&
              view.z * townScale(town) >= prefs.houseZoom / 100
            ) {
              const h = homes(world.items.filter((o) => o.map === town.id))
                .slice()
                .reverse()
                .find((o) =>
                  containsHouse(
                    o,
                    (x - town.x) / townScale(town) + 800,
                    (y - town.y) / townScale(town) + 450,
                  ),
                );
              if (h) return h;
            }
            if (!show.遗迹 || view.z < detailAt(town, prefs.buildingZoom))
              continue;
            const found = world.items.find(
              (o) =>
                o.map === town.id &&
                !o.footprint &&
                !o.points &&
                Math.hypot(
                  x - town.x - (o.x - 800) * townScale(town),
                  y - town.y - (o.y - 450) * townScale(town),
                ) *
                  view.z <
                  11,
            );
            if (found) return found;
          }
      }
      const place = locals.find(
        (o) =>
          settlement(o) &&
          view.z >= detailAt(o, prefs.detail) &&
          Math.abs(o.x - x) < 810 * townScale(o) &&
          Math.abs(o.y - y) < 460 * townScale(o) &&
          world.items.some(
            (part) =>
              part.map === o.id &&
              part.points &&
              area(part) &&
              inside(
                part.points,
                (x - o.x) / townScale(o) + 800,
                (y - o.y) / townScale(o) + 450,
              ),
          ),
      );
      if (place) return place;
    }
    if (active && area(active) && pathDist(active, x, y) < 8 / view.z)
      return active;
    const nodes = locals.filter(
      (o) =>
        shown(o, mapLevel) &&
        !o.points &&
        !o.footprint &&
        o.kind !== "大陆" &&
        o.kind !== "国家" &&
        (["城市", "村镇", "港口"].includes(o.kind) ? show.城镇 : show.遗迹),
    );
    return (
      nodes.find((o) => pathDist(o, x, y) < 13 / view.z) ||
      locals.find(
        (o) =>
          o.kind === "国家" &&
          shown(o, mapLevel) &&
          show.地名 &&
          Math.hypot(
            o.x - x,
            o.y - (mapLevel >= 2.25 ? 24 / view.z ** 0.82 : 0) - y,
          ) <
            22 / view.z,
      ) ||
      locals.find(
        (o) =>
          o.points &&
          shown(o, mapLevel) &&
          !isBrush(o) &&
          !area(o) &&
          !(o.subtype === "支路" && view.z < 0.42) &&
          !(o.subtype === "次干道" && view.z < 0.22) &&
          (o.kind === "河流" ? show.河流 : show.道路) &&
          pathDist(o, x, y) < 4 / view.z,
      ) ||
      (city
        ? (locals.find((o) => area(o) && pathDist(o, x, y) < 7 / view.z) ??
          districtAt(x, y))
        : ((prefs.boundaries && mapLevel >= 2.25
            ? districtAt(x, y)
            : undefined) ??
          (mapLevel >= 1.4 && mapLevel < 4 ? base?.at(x, y) : undefined)))
    );
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (busy || e.button > 1) return;
    stopZoom();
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
    if (previewing && e.button === 0 && !space.current) {
      boxStart.current = p;
      setBounds(undefined);
      return;
    }
    if (t === "选择" && active && roadInfo && show.道路 && !active.locked) {
      if (nodeMode !== "move") {
        const changes = editVertex(active, p, nodeMode, 9 / view.z);
        if (changes) patch(active, changes);
        else note("请点选道路内部或可移除的控制点，至少保留两点");
        return;
      }
      const junction = roadInfo.junctions.find(
        (j) => Math.hypot(j.p[0] - p[0], j.p[1] - p[1]) * view.z < 8,
      );
      if (junction) {
        if (junction.contacts.some((c) => c.road.locked)) {
          note("相连道路已锁定");
          return;
        }
        drag.current = {
          tool: "选择",
          item: active,
          junction,
          points: [p],
          x: e.clientX,
          y: e.clientY,
        };
        return;
      }
    }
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
      const town = locals.find((t) => t.id === item.map);
      if (town && prefs.continuous) {
        choose(item);
        camera(localCamera(view, town));
      } else choose(item, true);
      return;
    }
    if (
      !city &&
      item &&
      settlement(item) &&
      view.z >= detailAt(item, prefs.detail)
    ) {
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
      anchor:
        item?.footprint && item.id === selected
          ? corner(item, p, view.z)
          : undefined,
    };
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current,
      p = xy(e);
    if (boxStart.current && previewing) {
      render();
      outline(e.currentTarget.getContext("2d")!, [...boxStart.current, ...p]);
      return;
    }
    if (!d) {
      if (city && tool === "选择" && !hidden) {
        const onCorner = active?.footprint && corner(active, p, view.z);
        const over =
          prefs.footprints &&
          view.z >= prefs.houseZoom / 100 &&
          lots.some((o) => containsHouse(o, p[0], p[1]));
        e.currentTarget.style.cursor = onCorner
          ? "nwse-resize"
          : over
            ? "move"
            : "default";
      }
      return;
    }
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
    if (d.item?.locked) return;
    if (d.item?.footprint || (d.tool === "建筑" && drawHouse)) {
      render();
      c.save();
      c.translate(view.x, view.y);
      c.scale(view.z, view.z);
      const shape = d.item
        ? d.anchor
          ? resize(d.item, d.anchor, p)
          : {
              x: d.item.x + p[0] - d.points[0][0],
              y: d.item.y + p[1] - d.points[0][1],
              footprint: d.item.footprint,
            }
        : rectangle(d.points[0], p);
      roof(c, { ...shape, color: d.item?.color || "#d8c7af" }, view.z, true);
      c.restore();
      return;
    }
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
        d.tool === "分区"
          ? zoneColors[types.indexOf(city ? zone : admin)]
          : "#edf4eb77";
      c.fill();
    } else if (d.item) {
      c.beginPath();
      c.arc(...p, 11 / view.z, 0, 7);
      c.stroke();
    } else line(c, [last, p]);
    c.restore();
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (boxStart.current && previewing) {
      const [a, b] = boxStart.current,
        [x, y] = xy(e);
      boxStart.current = undefined;
      render();
      if (Math.abs(a - x) < 35 || Math.abs(b - y) < 35) {
        note("选区太小，请扩大到相邻街道");
        return;
      }
      setBounds([
        Math.min(a, x),
        Math.min(b, y),
        Math.max(a, x),
        Math.max(b, y),
      ]);
      return;
    }
    const d = drag.current;
    drag.current = undefined;
    if (!d || d.tool === "平移") return;
    const [x, y] = xy(e);
    render();
    if (d.item) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) {
        if (d.junction) {
          const items = moveJunction(world.items, d.junction, [x, y]);
          if (items !== world.items) commit(items);
          return;
        }
        if (d.item.locked) {
          note("已锁定，解除锁定后可移动");
          return;
        }
        const o = d.item,
          dx = x - d.points[0][0],
          dy = y - d.points[0][1];
        if (o.footprint) {
          const next = d.anchor
            ? resize(o, d.anchor, [x, y])
            : { x: o.x + dx, y: o.y + dy, footprint: o.footprint };
          moveHouse(o, next.x, next.y, next.footprint);
          return;
        }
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
                  other.locked ||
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
    if (!border && best === p)
      for (const o of locals) {
        if (o.kind !== "道路" || !o.points) continue;
        for (let i = 1; i < o.points.length; i++) {
          const [x, y] = o.points[i - 1],
            dx = o.points[i][0] - x,
            dy = o.points[i][1] - y;
          const t = clamp(
            ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy || 1),
            1,
          );
          const q: P = [x + t * dx, y + t * dy],
            r = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (r < dist) {
            best = q;
            dist = r;
          }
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
    if (kind === "城界" && locals.some((i) => i.kind === "城界" && i.locked)) {
      note("城界已锁定");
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
          subtype: city ? zone : admin,
          name: city ? zone : "新" + admin,
          color: zoneColors[types.indexOf(city ? zone : admin)],
        });
    } else if (kind === "建筑") {
      Object.assign(o, {
        ...(drawHouse
          ? Math.hypot(x - points[0][0], y - points[0][1]) * view.z > 4
            ? rectangle(points[0], [x, y])
            : { footprint: defaultLot }
          : {}),
        name: building,
        subtype: building,
        parent: districtAt(x, y)?.id || city,
      });
      if (drawHouse) {
        o.parent = districtAt(o.x, o.y)?.id || city;
        o.color = "#d8c7af";
      }
    } else if (strokes.includes(kind)) {
      if (prefs.snap && kind === "道路") {
        for (const i of [0, d.points.length - 1])
          d.points[i] = snapPoint(d.points[i], "道路");
      }
      o.points = d.points;
      o.width = strokes.slice(0, 4).includes(kind)
        ? width
        : Math.max(1, width / 10);
      o.color = kind === "地貌" ? bio : "";
      if (!isBrush(o) && o.points.length < 2) return;
    } else if (kind === "国家")
      o.color = palette[countries.length % palette.length];
    if (settlement(o)) o.plan = "空白";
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
                  (o.kind === "分区" && active.kind !== "分区" && !o.map) ||
                  (settlement(o) &&
                    !settlement(active) &&
                    active.kind !== "分区" &&
                    !o.map)),
      )
    : [];
  const list = (query ? world.items : locals).filter(
    (o) =>
      !isBrush(o) &&
      (!query
        ? city ||
          ["大陆", "国家", "城市", "村镇", "分区", "遗迹"].includes(o.kind)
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
      <Welcome
        params={params}
        settings={settings}
        controls={
          <>
            {basic}
            {advanced}
          </>
        }
        open={open}
        legacy={legacy}
        build={() => build(params, true)}
        busy={busy}
        message={status}
        apply={(p) => {
          setPrefs(p);
          toggle({ ...show, 网格: p.grid });
          savedView.current = JSON.stringify([mode, { ...show, 网格: p.grid }]);
        }}
      />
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
          open={() => open()}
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
                ? !["建筑", "城界"].includes(k)
                : ![
                    "造陆",
                    "挖海",
                    "疆域",
                    "地貌",
                    "城市",
                    "村镇",
                    "国家",
                  ].includes(k),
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
                  {k === "分区" && !city ? "辖区" : k}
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
          {city && hasGhost && (
            <button
              className={tracing ? "active" : ""}
              onClick={() => showGhost(!tracing)}
            >
              {tracing ? "隐藏底稿" : "显示底稿"}
            </button>
          )}
          {city && <button onClick={back}>返回大陆</button>}
        </div>
        <canvas
          ref={canvas}
          style={{
            cursor: previewing
              ? "crosshair"
              : tool === "平移"
                ? "grab"
                : tool === "选择"
                  ? "default"
                  : "crosshair",
          }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={() => {
            boxStart.current = undefined;
            drag.current = undefined;
            render();
          }}
          onDoubleClick={(e) => {
            if (active && settlement(active) && tool === "选择") visit(active);
          }}
          onWheel={(e) => {
            if (!drag.current && !boxStart.current)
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
                  ? active?.footprint
                    ? "拖动移动 · 放大后拖角缩放 · 方向键微调 · Ctrl+D 复制"
                    : active?.points
                      ? "拖动局部改线 · Shift 拖动整条路线"
                      : "点选区域或地标 · 拖动调整位置 · 双击城镇进入"
                  : tool === "建筑" && drawHouse
                    ? "拖出建筑轮廓 · 单击放置标准房屋"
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
          <span title="当前视图倍率">
            {city
              ? view.z >= 3
                ? "建筑"
                : view.z >= 0.55
                  ? "街道"
                  : "城区"
              : levelName(mapLevel)}{" "}
            · {Math.round(view.z * 100)}%
          </span>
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
              <div className="lotPanel">
                <h2>局部更新</h2>
                {!previewing ? (
                  <button
                    className="active w-full"
                    onClick={() => {
                      stopZoom();
                      equip("选择");
                      select("");
                      boxMode(true);
                    }}
                  >
                    框选街区
                  </button>
                ) : (
                  <>
                    <p>
                      拖框预览 ·
                      绿色新增支路，橙色调整原支路。保留手绘、锁定与绑定对象。
                    </p>
                    <label>
                      每类最多 <b>{amount} 条</b>
                      <input
                        type="range"
                        min="1"
                        max="12"
                        value={amount}
                        onChange={(e) => setAmount(+e.target.value)}
                      />
                    </label>
                    {proposal && (
                      <p>
                        新增 {proposal.added.length} 条 · 调整{" "}
                        {proposal.changed.length} 条
                        {!proposal.added.length && !proposal.changed.length
                          ? "，请扩大框选或换一版"
                          : ""}
                      </p>
                    )}
                    <div className="flex">
                      <button onClick={() => reroll((n) => n + 1)}>
                        换一版
                      </button>
                      <button onClick={cancelBox}>取消框选</button>
                    </div>
                    <button
                      className="primary w-full"
                      disabled={
                        !proposal ||
                        !(proposal.added.length + proposal.changed.length)
                      }
                      onClick={() => {
                        if (proposal) {
                          commit(applyRenewal(world.items, proposal));
                          cancelBox();
                          note("已更新选区，可一次撤销");
                        }
                      }}
                    >
                      应用局部更新
                    </button>
                  </>
                )}
              </div>
              <h2>{isVillage ? "村镇" : "城市"}布局</h2>
              <canvas
                ref={previewRef}
                width={720}
                height={405}
                style={{ width: "100%", borderRadius: 9, position: "static" }}
              />
              <button
                className="active w-full"
                disabled={candidate === "空白"}
                onClick={() => {
                  if (town) {
                    discardGhost();
                    setGhost(
                      cityPlan({
                        ...town,
                        urban: cityOptions,
                        plan: candidate,
                      }),
                    );
                    showGhost(true);
                    cancelBox();
                    note("底稿已对齐城市，可用道路工具描摹");
                  }
                }}
              >
                {hasGhost ? "替换临摹底稿" : "设为临摹底稿"}
              </button>
              <input
                type="file"
                hidden
                ref={fileInput}
                accept="image/png,image/jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importSketch(f);
                  e.target.value = "";
                }}
              />
              <button
                className="w-full"
                onClick={() => fileInput.current?.click()}
              >
                导入草图 · PNG / JPEG
              </button>
              {hasGhost && (
                <>
                  {sketch && (
                    <details>
                      <summary>对齐草图</summary>
                      {(
                        [
                          ["水平偏移", "x", -800, 800],
                          ["垂直偏移", "y", -450, 450],
                          ["缩放 %", "scale", 10, 400],
                          ["旋转 °", "angle", -180, 180],
                        ] as const
                      ).map(([name, k, min, max]) => (
                        <label key={k}>
                          {name}
                          <b>{align[k]}</b>
                          <input
                            type="range"
                            min={min}
                            max={max}
                            value={align[k]}
                            onChange={(e) =>
                              position({ ...align, [k]: +e.target.value })
                            }
                          />
                        </label>
                      ))}
                      <button
                        onClick={() =>
                          position({ x: 0, y: 0, scale: 100, angle: 0 })
                        }
                      >
                        重置对齐
                      </button>
                    </details>
                  )}
                  <label>
                    底稿透明度<b>{opacity}%</b>
                    <input
                      type="range"
                      min="5"
                      max="90"
                      value={opacity}
                      onChange={(e) => fade(+e.target.value)}
                    />
                  </label>
                  <button onClick={discardGhost}>丢弃底稿</button>
                  <p>仅当前聚落编辑期间可见，不写入工程或导出。</p>
                </>
              )}
              <p>路网预览 · 应用后可撤销</p>
              <div className="swatches">
                {available.map((plan) => (
                  <button
                    className={plan === candidate ? "active" : ""}
                    key={plan}
                    onClick={() => setCandidate(plan)}
                  >
                    {plan}
                  </button>
                ))}
              </div>
              {candidate !== "空白" && (
                <>
                  <label>
                    布局种子
                    <div className="flex">
                      <input
                        type="number"
                        min="0"
                        value={cityOptions.seed}
                        onChange={(e) =>
                          configure({
                            ...cityOptions,
                            seed: clamp(
                              Math.floor(+e.target.value),
                              4294967295,
                            ),
                          })
                        }
                      />
                      <button
                        title="更换布局种子"
                        onClick={() =>
                          configure({
                            ...cityOptions,
                            seed: crypto.getRandomValues(new Uint32Array(1))[0],
                          })
                        }
                      >
                        <Shuffle />
                      </button>
                    </div>
                  </label>
                  {["多中心", "环放"].includes(candidate) && (
                    <label>
                      街道密度<b>{cityOptions.density}%</b>
                      <input
                        type="range"
                        min="50"
                        max="160"
                        value={cityOptions.density}
                        onChange={(e) =>
                          configure({
                            ...cityOptions,
                            density: +e.target.value,
                          })
                        }
                      />
                    </label>
                  )}
                </>
              )}
              <label>
                大陆上的聚落尺寸<b>{cityOptions.size}%</b>
                <input
                  type="range"
                  min="50"
                  max="160"
                  value={cityOptions.size}
                  onChange={(e) =>
                    configure({ ...cityOptions, size: +e.target.value })
                  }
                />
              </label>
              <button
                className="w-full"
                onClick={() => {
                  if (town)
                    patch(town, {
                      urban: {
                        ...(town.urban || {
                          seed: Math.floor(town.x * 4837 + town.y * 811),
                          density: 100,
                        }),
                        size: cityOptions.size,
                      },
                    });
                }}
              >
                仅调整尺寸，保留街区
              </button>
              <button
                className="primary w-full"
                onClick={() => replan(candidate)}
              >
                {candidate === "空白"
                  ? "清空并自由绘制"
                  : "应用" + candidate + "布局"}
              </button>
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
                    {active.kind === "分区" && !city ? "行政辖区" : active.kind}
                    <button
                      disabled={active.locked}
                      title="删除"
                      onClick={() => remove(active)}
                    >
                      <Trash2 />
                    </button>
                  </h2>
                  {city && (
                    <button
                      className="active w-full"
                      onClick={() => patch(active, { locked: !active.locked })}
                    >
                      {active.locked ? "解除锁定" : "锁定对象"}
                    </button>
                  )}
                  <fieldset
                    disabled={!!active.locked}
                    style={{ minWidth: 0, opacity: active.locked ? 0.65 : 1 }}
                  >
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
                    {active.footprint && (
                      <div className="lotPanel">
                        <h2>建筑轮廓</h2>
                        {(
                          [
                            ["面宽", "front", 2, 120],
                            ["进深", "depth", 2, 120],
                            ["朝向", "angle", -180, 180],
                          ] as const
                        ).map(([title, key, min, max]) => (
                          <label key={key}>
                            {title}
                            <b>
                              {Math.round(active.footprint![key])}
                              {key === "angle" ? "°" : ""}
                            </b>
                            <input
                              aria-label={title}
                              onPointerDown={(e) => {
                                e.currentTarget.setPointerCapture(e.pointerId);
                                slider.current = "start";
                              }}
                              onLostPointerCapture={() => {
                                slider.current = "idle";
                              }}
                              type="range"
                              min={min}
                              max={max}
                              value={Math.round(active.footprint![key])}
                              onChange={(e) =>
                                patch(active, {
                                  footprint: {
                                    ...active.footprint!,
                                    [key]: +e.target.value,
                                  },
                                })
                              }
                            />
                          </label>
                        ))}
                        <div className="flex">
                          <button onClick={() => duplicate(active)}>
                            复制建筑
                          </button>
                          <button
                            onClick={() =>
                              patch(active, {
                                footprint: {
                                  ...active.footprint!,
                                  angle:
                                    ((active.footprint!.angle + 630) % 360) -
                                    180,
                                },
                              })
                            }
                          >
                            旋转 90°
                          </button>
                        </div>
                        <p>
                          拖动建筑或用方向键微调，按住 Shift 每次移动 5
                          格。放大后可拖动四角。
                        </p>
                      </div>
                    )}
                    {roadInfo && (
                      <div className="lotPanel">
                        <h2>路网编辑</h2>
                        <label>
                          道路等级
                          <select
                            value={active.subtype || "普通道路"}
                            onChange={(e) =>
                              patch(active, { subtype: e.target.value })
                            }
                          >
                            {["主干道", "次干道", "普通道路", "支路"].map(
                              (v) => (
                                <option key={v}>{v}</option>
                              ),
                            )}
                          </select>
                        </label>
                        <label>
                          通行层
                          <select
                            value={active.grade || 0}
                            onChange={(e) =>
                              patch(active, {
                                grade: +e.target.value as -1 | 0 | 1,
                              })
                            }
                          >
                            <option value={0}>地面</option>
                            <option value={1}>桥梁</option>
                            <option value={-1}>隧道</option>
                          </select>
                        </label>
                        <p>
                          绿色路口 {roadInfo.junctions.length} · 橙色开放端{" "}
                          {roadInfo.open.length}
                        </p>
                        {!!roadInfo.rivers.length && !active.grade && (
                          <p>
                            红色涉水点 {roadInfo.rivers.length}
                            ，请检查跨河方式。
                          </p>
                        )}
                        <div className="flex">
                          {(["move", "insert", "remove"] as const).map(
                            (m, i) => (
                              <button
                                className={nodeMode === m ? "active" : ""}
                                key={m}
                                onClick={() => {
                                  equip("选择");
                                  setNodeMode(m);
                                }}
                              >
                                {["联动", "加点", "减点"][i]}
                              </button>
                            ),
                          )}
                        </div>
                        <p>
                          {nodeMode === "move"
                            ? "拖绿色路口联动相交道路。桥隧仅在共用端点接入地面。"
                            : "单击当前道路操作 · Esc 返回联动"}
                        </p>
                      </div>
                    )}
                    {active.kind === "道路" && !active.grade && city && (
                      <div className="lotPanel">
                        <h2>沿街布置</h2>
                        <label>
                          生成位置
                          <select
                            aria-label="生成位置"
                            value={(active.frontage || frontage).side}
                            onChange={(e) =>
                              patch(active, {
                                frontage: {
                                  ...(active.frontage || frontage),
                                  side: e.target.value as typeof frontage.side,
                                },
                              })
                            }
                          >
                            {["双侧", "左侧", "右侧", "关闭"].map((side) => (
                              <option key={side}>{side}</option>
                            ))}
                          </select>
                        </label>
                        {(
                          [
                            ["房屋间距", "spacing", 14, 80],
                            ["退让距离", "setback", 0, 50],
                          ] as const
                        ).map(([title, key, min, max]) => (
                          <label key={key}>
                            {title}
                            <b>{(active.frontage || frontage)[key]}</b>
                            <input
                              aria-label={title}
                              disabled={active.frontage?.side === "关闭"}
                              type="range"
                              min={min}
                              max={max}
                              value={(active.frontage || frontage)[key]}
                              onChange={(e) =>
                                patch(active, {
                                  frontage: {
                                    ...(active.frontage || frontage),
                                    [key]: +e.target.value,
                                  },
                                })
                              }
                            />
                          </label>
                        ))}
                        <p>左右以绘制方向为准。单独编辑过的房屋会保留原位。</p>
                      </div>
                    )}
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
                                ? { color: zoneColors[types.indexOf(subtype)] }
                                : {}),
                            });
                          }}
                        >
                          {(active.kind === "分区" ? types : buildings).map(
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
                    {settlement(active) && !active.map && (
                      <button
                        className="primary w-full"
                        onClick={() => visit(active)}
                      >
                        进入{active.kind}地图 <ChevronRight />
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
                  </fieldset>
                </div>
              ) : (
                <>
                  <h2>
                    {tool === "选择"
                      ? "地图索引"
                      : !city && tool === "分区"
                        ? "行政辖区"
                        : tool}
                  </h2>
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
                      {types.map((name, i) => (
                        <button
                          key={name}
                          className={
                            (city ? zone : admin) === name ? "active" : ""
                          }
                          onClick={() =>
                            city ? setZone(name) : setAdmin(name)
                          }
                        >
                          <em style={{ background: zoneColors[i] }} />
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                  {tool === "建筑" && (
                    <>
                      <div className="lotPanel flex">
                        <button
                          className={!drawHouse ? "active" : ""}
                          onClick={() => setDrawHouse(false)}
                        >
                          地标图标
                        </button>
                        <button
                          className={drawHouse ? "active" : ""}
                          onClick={() => setDrawHouse(true)}
                        >
                          建筑轮廓
                        </button>
                      </div>
                      <p>
                        {drawHouse
                          ? "拖出矩形，或单击放置标准房屋。"
                          : "点击放置带有功能图标的地标。"}
                      </p>
                    </>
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
                      {(city
                        ? ["遗迹", "神殿", "山峰", "森林", "港口"]
                        : ["遗迹", "神殿", "山峰", "森林", "港口", "村镇"]
                      ).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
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
