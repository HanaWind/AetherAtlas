import { useState, useRef, useMemo, useEffect } from "react";
import {
  BookOpen,
  ChevronRight,
  LocateFixed,
  Download,
  Link2,
  X,
  Search,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import type { Item, World } from "./world";
import { catalogue, bindings, citySvg } from "./gazetteer";
import "./gazetteer.css";

export function Gazetteer({
  world,
  city,
  selected,
  locate,
}: {
  world: World;
  city: string;
  selected: string;
  locate: (o: Item) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, find] = useState(""),
    [kind, filter] = useState(""),
    [scope, browse] = useState(""),
    [target, preview] = useState(""),
    [only, linked] = useState(false);
  const [status, message] = useState(""),
    [busy, wait] = useState(false);
  const [visible, setVisible] = useState(false);
  const index = useMemo(
    () => catalogue(visible ? world : { ...world, items: [] }),
    [visible, world],
  );
  const root = index.ids.get(scope);
  const scoped = useMemo(
    () =>
      root
        ? index.entries.filter((o) => index.path(o).includes(root))
        : index.entries,
    [root, index],
  );
  const counts = new Map<string, number>();
  for (const o of scoped) counts.set(o.kind, (counts.get(o.kind) || 0) + 1);
  const rows = scoped.filter(
    (o) =>
      (!kind || o.kind === kind) &&
      (!only || o.entity_id) &&
      [o.name, o.notes, o.entity_id, o.kind, o.subtype]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const current = rows.find((o) => o.id === target) || rows[0];
  function reset(id = "") {
    browse(id);
    preview("");
    find("");
    filter("");
    linked(false);
  }
  function open() {
    setVisible(true);
    reset();
    preview(selected || city);
    message("");
    dialog.current!.showModal();
    search.current?.focus();
  }
  function jump(o: Item) {
    dialog.current!.close();
    locate(o);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.ctrlKey &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        open();
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  async function output(format: "json" | "svg", id = "") {
    wait(true);
    message("");
    try {
      const content = format === "json" ? bindings(world) : citySvg(world, id);
      if (await invoke("export_companion", { format, content }))
        message("导出完成");
    } catch (e) {
      message(String(e));
    } finally {
      wait(false);
    }
  }
  const svgId =
    current && ["城市", "村镇"].includes(current.kind)
      ? current.id
      : current?.map;
  return (
    <>
      <button title="世界志 · Ctrl+K" onClick={open}>
        <BookOpen />
        世界志
      </button>
      <dialog
        className="nativeSheet gazette"
        ref={dialog}
        aria-label="世界志"
        onClose={() => setVisible(false)}
      >
        <h2>
          <BookOpen />
          世界志
          <small>
            {index.entries.length} 个对象 · {index.bound.size} 个关联词条
          </small>
          <button
            onClick={() => dialog.current?.close()}
            aria-label="关闭世界志"
          >
            <X />
          </button>
        </h2>
        <div className="g-search">
          <Search />
          <input
            ref={search}
            value={query}
            placeholder="搜索名称、笔记、类型或词条 ID"
            onChange={(e) => find(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && current)
                jump(current);
            }}
          />
          <button
            className={only ? "active" : ""}
            onClick={() => linked(!only)}
          >
            <Link2 />
            仅已绑定
          </button>
        </div>
        <div className="g-layout">
          <div>
            <button
              className={!kind ? "active" : ""}
              onClick={() => filter("")}
            >
              全部类型<small>{scoped.length}</small>
            </button>
            {[...counts].map(([name, n]) => (
              <button
                key={name}
                className={name === kind ? "active" : ""}
                onClick={() => filter(name)}
              >
                {name}
                <small>{n}</small>
              </button>
            ))}
          </div>
          <div key={scope + kind + query + only}>
            <div className="g-path">
              <button onClick={() => reset()}>全世界</button>
              {root &&
                [...index.path(root), root].map((p) => (
                  <button key={p.id} onClick={() => reset(p.id)}>
                    <ChevronRight />
                    {p.name}
                  </button>
                ))}
            </div>
            {rows.map((o) => (
              <button
                className={o === current ? "active" : ""}
                key={o.id}
                onClick={() => preview(o.id)}
                onDoubleClick={() => jump(o)}
              >
                {o.name || "未命名"}
                {o.entity_id && <Link2 />}
                <small>{o.kind}</small>
              </button>
            ))}
            {!rows.length && (
              <>
                <p>此范围内没有匹配的对象。</p>
                <button onClick={() => reset()}>清除筛选</button>
              </>
            )}
          </div>
          <div>
            {current && (
              <>
                <small>
                  {current.kind}　{current.subtype}
                </small>
                <h2>{current.name}</h2>
                <p>
                  {index
                    .path(current)
                    .map((p) => p.name)
                    .join(" / ") || "世界"}
                </p>
                <button className="primary" onClick={() => jump(current)}>
                  <LocateFixed />
                  在地图中定位
                </button>
                {!!index.children.get(current.id)?.length && (
                  <button className="active" onClick={() => reset(current.id)}>
                    浏览下属对象
                    <ChevronRight />
                  </button>
                )}
                <hr />
                <small>设定笔记</small>
                <p>{current.notes || "暂无笔记"}</p>
                <hr />
                <small>AETHERCOD</small>
                <p>{current.entity_id || "尚未绑定"}</p>
                {index.bound
                  .get(current.entity_id)
                  ?.filter((o) => o !== current)
                  .map((o) => (
                    <button key={o.id} onClick={() => jump(o)}>
                      <Link2 />
                      {o.name}
                      <small>{o.kind}</small>
                    </button>
                  ))}
                {svgId && (
                  <>
                    <hr />
                    <button
                      disabled={busy}
                      onClick={() => output("svg", svgId)}
                    >
                      <Download />
                      聚落分层 SVG
                    </button>
                    <p>导出整座城市，房屋保留轮廓，地标图标以首字表示。</p>
                  </>
                )}
              </>
            )}
          </div>
        </div>
        <div className="g-bottom">
          <span>{status || rows.length + " 个结果 · 双击定位"}</span>
          <button
            disabled={!index.bound.size || busy}
            title="导出整个世界中已绑定的地点，不含笔记"
            onClick={() => output("json")}
          >
            <Download />
            导出词条索引 JSON
          </button>
        </div>
      </dialog>
    </>
  );
}
