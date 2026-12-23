import { arrangeSpace, orbitCamera, placeLabels, projectSpace } from "./intel-space.js";

// The directory and graph use the same color for each direction.
export function directionColor(index) {
  const hue = Math.round(72 + index * 137.508) % 360;
  return `var(--net-${index}, color-mix(in srgb, hsl(${hue} 86% 58%) 70%, var(--text)))`;
}

// Only a matching record can put a project on a branch. Other versions of
// the same project must never become evidence for that branch.
export function buildGraph({ matches, directions, projects, display }) {
  const topics = new Map();
  const subjects = new Map();
  const tagIds = directions.map(d => d.tag);
  function vertex(kind, key, name) {
    return { kind, key, name, items: [], edges: [] };
  }
  for (const r of matches) {
    const keys = r.tags.filter(t => tagIds.includes(t));
    if (!keys.length) keys.push(null);
    const items = (r.projects.length ? r.projects : [null]).map(id => {
      const key = id || r;
      if (!subjects.has(key)) {
        subjects.set(key, id ? vertex("project", id, projects[id].name) : vertex("doc", r, r.title));
      }
      const item = subjects.get(key);
      item.items.push(r);
      return item;
    });
    for (const tag of keys) {
      if (!topics.has(tag)) {
        const topic = vertex("topic", tag, tag ? display(tag) : "未分方向");
        topic.index = tag ? tagIds.indexOf(tag) : tagIds.length;
        topic.neighbors = new Map();
        topics.set(tag, topic);
      }
      const topic = topics.get(tag);
      topic.items.push(r);
      for (const item of items) {
        if (!topic.neighbors.has(item)) {
          const edge = { topic, item, items: [] };
          topic.neighbors.set(item, edge);
          topic.edges.push(edge);
          item.edges.push(edge);
        }
        topic.neighbors.get(item).items.push(r);
      }
    }
  }
  const hubs = [...topics.values()].sort((a, b) => a.index - b.index);
  const nodes = [...hubs, ...subjects.values()];
  return { hubs, nodes, edges: hubs.flatMap(t => t.edges) };
}

// Lay out hubs on a staggered grid. Swap neighbors to shorten paths between
// directions that share projects, then place each project near its directions.
export function layoutGraph({ hubs, nodes }, width, height) {
  const n = hubs.length;
  const vertical = width < height;
  const cols = Math.min(n, Math.round(Math.sqrt(n * 1.52)));
  const rows = Math.ceil(n / cols);
  const slots = hubs.map((_, i) => {
    const row = Math.floor(i / cols);
    const length = Math.min(n - row * cols, cols);
    const x = .5 + ((i % cols + .5) / length - .5) * .86;
    const y = .5 + ((row + .5) / rows - .5) * .96 + (rows > 1 && i % cols === 1 ? .08 : 0);
    return [x, y];
  });

  const shared = nodes.filter(v => v.kind !== "topic" && v.edges.length > 1);
  function cost() {
    let total = 0;
    for (const v of shared) {
      for (const { topic: a } of v.edges) {
        for (const { topic: b } of v.edges) {
          total += (1.6 * (a.cx - b.cx)) ** 2 + (a.cy - b.cy) ** 2;
        }
      }
    }
    return total;
  }
  hubs.forEach((t, i) => { [t.cx, t.cy] = slots[i]; });
  function swap(a, b) {
    [a.cx, b.cx] = [b.cx, a.cx];
    [a.cy, b.cy] = [b.cy, a.cy];
  }
  if (n <= 12) {
    let best = cost();
    for (const a of hubs) for (const b of hubs) {
      swap(a, b);
      const next = cost();
      if (next < best - .001) best = next;
      else swap(a, b);
    }
  }

  for (const t of hubs) {
    if (vertical) [t.cx, t.cy] = [t.cy, t.cx];
    t.cx *= width;
    t.cy *= height;
    const leaves = t.edges.map(e => e.item).filter(v => v.edges.length === 1);
    const start = Math.atan2(t.cy - height / 2, t.cx - width / 2);
    if (!leaves.length) continue;
    const step = n === 1 ? 2 * Math.PI / leaves.length : Math.min(1.85, 4.3 / leaves.length);
    leaves.forEach((v, i) => {
      const angle = start + (i - (leaves.length - 1) / 2) * step;
      v.cx = t.cx + Math.cos(angle) * (n === 1 ? width * .34 : width * .17);
      v.cy = t.cy + Math.sin(angle) * (n === 1 ? height * .35 : Math.min(125, height * .22));
    });
  }
  const bundles = new Map();
  for (const v of shared) {
    const key = v.edges.map(e => e.topic.index).sort().join(",");
    if (!bundles.has(key)) bundles.set(key, []);
    bundles.get(key).push(v);
  }
  for (const group of bundles.values()) {
    const linked = group[0].edges.map(e => e.topic);
    const [a, b] = linked;
    const angle = Math.atan2(b.cy - a.cy, b.cx - a.cx);
    const avg = key => linked.reduce((sum, t) => sum + t[key], 0) / linked.length;
    group.forEach((v, i) => {
      const offset = (i - (group.length - 1) / 2) * 74;
      v.cx = avg("cx") - Math.sin(angle) * offset;
      v.cy = avg("cy") + Math.cos(angle) * offset;
    });
  }

  // Use actual label bounds. The same graph can run in the desktop panel,
  // the phone layout or a standalone preview without scaling down its text.
  function confine(v) {
    v.x = Math.min(width - v.w / 2 - 6, Math.max(v.w / 2 + 6, v.x));
    v.y = Math.min(height - v.h / 2 - 8, Math.max(v.h / 2 + 8, v.y));
  }
  for (const v of nodes) {
    v.x = v.cx;
    v.y = v.cy;
    confine(v);
  }
  const wires = hubs.flatMap(t => t.edges);
  for (let round = 0; round < 64; round++) {
    let changed = false;
    // Keep labels off unrelated lines. Measure in units of the label's half
    // width and height so an oblique edge can pass a short label closely.
    if (round < 24) for (const {topic: a, item: b} of wires) {
      for (const v of nodes) {
        if (v === a || v === b) continue;
        const rx = v.w / 2 + 11, ry = v.h / 2 + 12;
        const dx = (b.x - a.x) / rx, dy = (b.y - a.y + (a.h - b.h) / 2) / ry;
        const x = (v.x - a.x) / rx, y = (v.y - a.y + a.h / 2 - 11) / ry;
        const along = (x * dx + y * dy) / (dx * dx + dy * dy || 1);
        if (along <= 0 || along >= 1) continue;
        const ax = x - dx * along, ay = y - dy * along;
        const distance = Math.hypot(ax, ay);
        if (distance >= 1) continue;
        const force = .34 * (1 - distance) / Math.max(.02, distance);
        v.x += ax * rx * force;
        v.y += ay * ry * force;
        confine(v);
        changed = true;
      }
    }
    // Near the edges a row may never fit horizontally. Finish by separating
    // the remaining overlapping labels along the long axis of the plot.
    const settle = round >= 48;
    const [gapX, gapY] = settle ? [4, 4] : [width < 330 ? 6 : 12, 14];
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const x = (a.w + b.w) / 2 + gapX - Math.abs(dx);
        const y = (a.h + b.h) / 2 + gapY - Math.abs(dy);
        if (x < .1 || y < .1) continue;
        const axis = (settle ? width > height : x < y) ? "x" : "y";
        const shift = (axis === "x" ? x * Math.sign(dx || 1) : y * Math.sign(dy || 1)) * .52;
        a[axis] -= shift;
        b[axis] += shift;
        confine(a);
        confine(b);
        changed = true;
      }
    }
    if (!changed) break;
  }
}

export function renderGraph(root, context) {
  const { state, node, link, drill, byDate, count } = context;
  const graph = buildGraph(context);
  const { hubs, nodes, edges } = graph;
  count.textContent = hubs.length + (hubs.some(t => !t.key) ? " 个分组" : " 个方向");
  const panel = node("aside", "net-panel");
  const figure = node("div", "net-figure");
  const surface = node("div", "net-surface");
  const key = node("div", "net-key");
  const color = topic => directionColor(topic.index);
  const svg = tag => document.createElementNS("http://www.w3.org/2000/svg", tag);
  const lines = svg("svg");
  const grid = svg("path");
  grid.classList.add("net-grid");
  lines.append(grid);
  lines.setAttribute("aria-hidden", "true");
  surface.append(lines);
  panel.setAttribute("aria-live", "polite");
  surface.setAttribute("role", "group");
  surface.setAttribute("aria-label", "三维关系图，方向键旋转，加减号缩放，Home 复位，Esc 取消选择");
  const toolbar = node("div", "net-toolbar");
  const actions = node("div", "net-actions");
  const guide = node("small", "net-guide", "悬停或点按方向展开 · 拖动旋转 · 滚轮或双指缩放");
  for (const [kind, label] of [["topic", "方向"], ["project", "项目"], ["doc", "独立资料"]]) {
    if (nodes.some(v => v.kind === kind)) key.append(node("span", "net-" + kind, label));
  }
  toolbar.append(key, actions);
  figure.append(toolbar, surface, guide);
  root.className = "intel-network";
  root.replaceChildren(figure, panel);

  let camera, width, height;
  let selected = null;
  let focus = null;
  let evidence = null;
  let leaveTimer;
  const button = (cls, label, click) => {
    const b = node("button", cls, label);
    b.type = "button";
    b.onclick = click;
    return b;
  };

  function control(name, path, label) {
    const b = button("net-tool", "");
    b.setAttribute("aria-label", name);
    b.title = name;
    const icon = svg("svg"), glyph = svg("path");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("viewBox", "0 0 24 24");
    glyph.setAttribute("d", path);
    icon.append(glyph);
    b.append(icon);
    if (label) b.append(node("span", "", label));
    return b;
  }
  const spin = control("自动旋转", "M5 8C2 9 1.5 13 5 15c3 2 11 2 14 0 3.5-2 3-6 0-7M8 13l-3 2 1 4M12 4v8", "旋转");
  const smaller = control("缩小", "M5 12h14");
  const larger = control("放大", "M5 12h14M12 5v14");
  const reset = control("复位视角", "M3 4v6h6M3 10a9 9 0 1 1 2.5 8", "复位");
  const value = node("span", "net-scale");
  actions.append(spin, smaller, value, larger, reset);

  function highlight(target) {
    clearTimeout(leaveTimer);
    focus = target;
    const direct = new Set(evidence ? [evidence] : focus?.edges);
    const visible = new Set(direct);
    if (focus?.kind === "topic" && !evidence) {
      for (const e of direct) for (const next of e.item.edges) visible.add(next);
    }
    const lit = new Set();
    for (const e of edges) {
      e.line.classList.toggle("is-direct", direct.has(e));
      e.line.classList.toggle("is-muted", !!focus && !visible.has(e));
      if (visible.has(e)) {
        lit.add(e.item);
        lit.add(e.topic);
      }
    }
    for (const v of nodes) {
      v.lit = lit.has(v);
      v.button.inert = v.kind !== "topic" && !v.lit;
      v.button.classList.toggle("is-muted", !!focus && !v.lit);
      v.button.setAttribute("aria-pressed", String(selected === v));
    }
    if (width && height) showLabels(focus);
  }

  const outside = v => v.x < 0 || v.y < 0 || v.x > width || v.y > height;
  function choose(v, edge = null) {
    camera?.stop();
    if (v && outside(v)) camera.restore();
    selected = v;
    panel.hidden = !v;
    panel.replaceChildren();
    panel.scrollTop = 0;
    if (!v) {
      evidence = null;
      highlight(null);
      context.onDirection(null);
      return;
    }

    const heading = node("div", "net-heading");
    heading.append(node("h2", "", v.name), button("net-back", "全图", () => choose(null)));
    panel.append(heading);
    const routes = node("div", "net-neighbors");
    const proofs = node("div", "net-proofs");
    const list = drill("在列表中查看 →", {view: "all"}, "intel-more");
    function showProofs(edge) {
      evidence = edge;
      highlight(v);
      const items = (edge || v).items;
      proofs.replaceChildren(node("small", "", "关联资料 · " + items.length));
      for (const r of [...items].sort(byDate)) {
        const a = link("", r.url || r.sources[0].url, "net-source");
        a.append(node("span", "", r.title + " ↗"), node("small", "", [r.date || r.year, r.kind].filter(Boolean).join(" · ")));
        proofs.append(a);
        if (items.length === 1) {
          proofs.append(node("p", "", r.summary));
          const sources = node("div", "intel-links");
          for (const s of r.sources.slice(r.url ? 0 : 1)) sources.append(link(s.name + " ↗", s.url));
          if (sources.childElementCount) proofs.append(sources);
        }
      }
      const project = edge?.item.kind === "project" ? edge.item.key : v.kind === "project" ? v.key : state.project;
      const tag = edge?.topic.key || (v.kind === "topic" && v.key);
      context.onDirection(tag);
      list.hidden = items.length < 2 || (v.kind === "topic" && !v.key);
      list.href = context.path({ view: "all", project, tags: tag ? [...new Set([...state.tags, tag])] : state.tags });
      v.edges.forEach((e, i) => routes.children[i].setAttribute("aria-pressed", String(evidence === e)));
    }
    for (const e of v.edges) {
      const other = v === e.topic ? e.item : e.topic;
      const b = button("net-route", other.name + " · " + e.items.length, () => showProofs(e === evidence ? null : e));
      b.style.setProperty("--branch", color(e.topic));
      routes.append(b);
    }
    panel.append(routes, proofs, list);
    showProofs(edge);
  }

  for (const e of edges) {
    e.line = svg("line");
    e.line.style.stroke = color(e.topic);
    e.hit = svg("line");
    e.hit.classList.add("net-wire");
    e.hit.onclick = () => choose(e.item, e);
    lines.append(e.hit, e.line);
  }
  for (const v of nodes) {
    const b = button("net-node net-" + v.kind, "", () => choose(selected === v ? null : v));
    const colors = v.kind === "topic" ? [color(v)] : v.edges.map(e => color(e.topic));
    b.style.setProperty("--branch", colors[0]);
    const dot = node("span", "net-dot");
    if (colors.length > 1) {
      dot.style.setProperty("--fill", "conic-gradient(" + colors.map((c, i) =>
        c + " " + i * 100 / colors.length + "% " + (i + 1) * 100 / colors.length + "%").join(",") + ")");
    }
    const label = v.name.split(" · ")[0].replace("主题综述", "综述").replace("调研报告", "报告");
    v.caption = node("span", "net-name", label);
    b.append(dot, v.caption);
    b.setAttribute("aria-label", v.name + "，" + v.items.length + " 条资料");
    b.onpointerenter = e => {
      if (e.pointerType === "touch" || camera.busy) return;
      clearTimeout(leaveTimer);
      if (!selected && v.kind === "topic") highlight(v);
      if (!v.label) showLabels(v);
    };
    b.onpointerleave = e => {
      // Give the pointer time to cross the gap from a hub to one of its labels.
      if (!selected && e.pointerType !== "touch") leaveTimer = setTimeout(() => highlight(null), 280);
    };
    b.onfocus = () => {
      if (!b.matches(":focus-visible")) return;
      camera.stop();
      if (outside(v)) camera.restore();
      if (!selected && v.kind === "topic") highlight(v);
      if (!v.label) showLabels(v);
    };
    v.button = b;
    surface.append(b);
  }
  surface.onpointerleave = () => { if (!selected) highlight(null); };
  surface.onfocusout = e => { if (!selected && !surface.contains(e.relatedTarget)) highlight(null); };
  surface.onclick = e => { if (e.target === surface) choose(null); };
  root.onkeydown = e => { if (e.key === "Escape") choose(null); };
  choose(null);

  function showLabels(priority) {
    placeLabels(nodes, width, height, priority, camera.busy);
    for (const v of nodes) {
      v.caption.style.visibility = v.label ? "visible" : "hidden";
      if (v.label) {
        v.caption.style.transform = "translate(" + (v.label.left - v.x) + "px," + (v.label.top - v.y) + "px)";
      }
    }
  }

  function paint(view) {
    if (!width || !height) return;
    grid.setAttribute("d", projectSpace(nodes, width, height, view));
    for (const v of nodes) {
      v.button.style.transform = "translate3d(" + v.x + "px," + v.y + "px,0)";
      v.button.style.zIndex = Math.round(v.z + width + height);
      v.button.style.setProperty("--diameter", v.radius * 2 + "px");
      v.button.style.setProperty("--depth", Math.min(1, .87 + (v.scale - 1) * .95));
    }
    for (const e of edges) {
      const { topic: a, item: b } = e;
      e.line.style.setProperty("--weight", Math.min(.95, (a.scale + b.scale) * .32));
      for (const line of [e.line, e.hit]) {
        line.setAttribute("x1", a.x);
        line.setAttribute("y1", a.y);
        line.setAttribute("x2", b.x);
        line.setAttribute("y2", b.y);
      }
    }
    showLabels(focus);
  }

  function fit() {
    if (!surface.clientWidth || !surface.clientHeight) return;
    if (width && height) {
      camera.view.dx *= surface.clientWidth / width;
      camera.view.dy *= surface.clientHeight / height;
    }
    width = surface.clientWidth;
    height = surface.clientHeight;
    const density = Math.min(1, Math.sqrt(width * height / (nodes.length * 10500)));
    for (const v of nodes) {
      v.labelWidth = v.caption.offsetWidth;
      v.labelHeight = v.caption.offsetHeight;
      v.w = Math.max(36, v.labelWidth * density);
      v.h = (v.labelHeight + (v.kind === "topic" ? 39 : 27)) * density;
    }
    layoutGraph(graph, width, height);
    arrangeSpace(graph, width, height);
    paint(camera.view);
  }

  camera = orbitCamera(surface, { spin, smaller, value, larger, reset }, paint);
  value.textContent = "100%";
  fit();
  const resize = new ResizeObserver(fit);
  resize.observe(surface);
  return () => {
    clearTimeout(leaveTimer);
    root.onkeydown = null;
    resize.disconnect();
    camera.dispose();
  };
}
