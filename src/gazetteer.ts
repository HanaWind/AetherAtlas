import { homes } from "./houses.ts";
import type { Item, World, P } from "./world";

export function catalogue(world: World) {
  const entries = world.items.filter(
    (o) => !["疆域", "挖海", "造陆", "地貌"].includes(o.kind),
  );
  const ids = new Map(entries.map((o) => [o.id, o]));
  const children = new Map<string, Item[]>();
  const bound = new Map<string, Item[]>();
  for (const o of entries) {
    const parent = o.parent || o.map;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(o);
    if (o.entity_id) {
      if (!bound.has(o.entity_id)) bound.set(o.entity_id, []);
      bound.get(o.entity_id)!.push(o);
    }
  }
  function path(o: Item) {
    const result: Item[] = [],
      seen = new Set([o.id]);
    let p = ids.get(o.parent || o.map);
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      result.unshift(p);
      p = ids.get(p.parent || p.map);
    }
    return result;
  }
  return { entries, ids, children, bound, path };
}
export function bindings(world: World) {
  const index = catalogue(world);
  return JSON.stringify(
    {
      format: "aetheratlas.entity-index",
      version: 1,
      project_id: world.id,
      coordinates: { width: 1600, height: 900, origin: "top-left", y: "down" },
      entities: Array.from(index.bound, ([entity_id, items]) => ({
        entity_id,
        locations: items.map((o) => ({
          map_id: o.map || world.id,
          feature_id: o.id,
          kind: o.kind,
          name: o.name,
          parent_id: o.parent || null,
          path: index.path(o).map((p) => ({ id: p.id, name: p.name })),
          position: [o.x, o.y],
        })),
      })),
    },
    null,
    2,
  );
}
const escape = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function curve(pts: P[]) {
  let d = "M" + pts[0].join(" ");
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i - 1],
      [a, b] = pts[i];
    d += " Q" + x + " " + y + " " + (x + a) / 2 + " " + (y + b) / 2;
  }
  return d + " L" + pts.at(-1)!.join(" ");
}
// Editable city geometry only. Decorative canvas patterns are omitted.
export function citySvg(world: World, city: string) {
  const town = world.items.find(
    (o) => ["城市", "村镇"].includes(o.kind) && o.id === city,
  );
  if (!town) throw Error("请先进入城市");
  const groups: Record<string, string[]> = {
    districts: [],
    houses: [],
    walls: [],
    water: [],
    routes: [],
    sites: [],
    labels: [],
  };
  const local = world.items.filter((o) => o.map === city);
  for (const h of homes(local)) {
    const { front, depth, angle } = h.footprint!;
    const fill = /^#[0-9a-f]{6}$/i.test(h.color) ? h.color : "#d8c7af";
    groups.houses.push(
      '<rect data-id="' +
        escape(h.id) +
        '" transform="translate(' +
        h.x +
        " " +
        h.y +
        ") rotate(" +
        angle +
        ')" x="' +
        -front / 2 +
        '" y="' +
        -depth / 2 +
        '" width="' +
        front +
        '" height="' +
        depth +
        '" fill="' +
        fill +
        '" stroke="#816d59" stroke-width="0.5"><title>' +
        escape(h.name) +
        "</title></rect>",
    );
  }
  for (const o of local) {
    if (o.footprint) continue;
    const attrs =
      'data-id="' + escape(o.id) + '" data-kind="' + escape(o.kind) + '"';
    const color = /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : "";
    const label = escape(o.name);
    if (o.points) {
      if (o.kind === "分区" || o.kind === "城界") {
        const wall = o.kind === "城界";
        groups[wall ? "walls" : "districts"].push(
          "<polygon " +
            attrs +
            ' points="' +
            o.points.map((p) => p.join(",")).join(" ") +
            '" fill="' +
            (wall ? "none" : color || "#deb892") +
            '" stroke="#384c51" stroke-width="' +
            (o.width || 2) +
            '"/>',
        );
        if (wall) continue;
      } else {
        const river = o.kind === "河流";
        groups[river ? "water" : "routes"].push(
          "<path " +
            attrs +
            ' d="' +
            (o.kind === "道路" ? "M" + o.points.join(" L") : curve(o.points)) +
            '" fill="none" stroke="' +
            (color || (river ? "#328ca6" : "#fff4d3")) +
            '" stroke-width="' +
            (o.width || 2) +
            '" ' +
            (o.kind === "道路" ? 'data-grade="' + (o.grade ?? 0) + '" ' : "") +
            (o.kind === "航线" || o.grade === -1
              ? 'stroke-dasharray="8 6"'
              : "") +
            "/>",
        );
        continue;
      }
    } else if (o.kind !== "地名") {
      groups.sites.push(
        "<g " +
          attrs +
          ' transform="translate(' +
          o.x +
          " " +
          o.y +
          ')"><circle r="13" fill="' +
          (color || "#243b45") +
          '"/><text y="5" fill="white">' +
          escape((o.subtype || o.kind).slice(0, 1)) +
          "</text></g>",
      );
    }
    groups.labels.push(
      "<text " +
        attrs +
        ' x="' +
        o.x +
        '" y="' +
        (o.y + (o.kind === "分区" ? -36 : 29)) +
        '" font-size="' +
        (o.kind === "分区" ? 22 : 15) +
        '">' +
        label +
        "</text>",
    );
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" text-anchor="middle" font-family="sans-serif" stroke-linejoin="round"><title>' +
    escape(town.name) +
    '</title><rect width="1600" height="900" fill="#cdd5ba"/>' +
    Object.entries(groups)
      .map(([id, parts]) => '<g id="' + id + '">' + parts.join("") + "</g>")
      .join("") +
    "</svg>"
  );
}
