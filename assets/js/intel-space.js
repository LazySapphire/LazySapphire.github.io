// Camera coordinates: x right, y down, positive z toward the eye.
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const home = { yaw: -.45, pitch: .34, zoom: 1, dx: 0, dy: 0 };

function basis({ yaw, pitch }) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const u = Math.cos(pitch), v = Math.sin(pitch);
  return {
    rotate({ x, y, z }) {
      const depth = c * z - s * x;
      return { x: c * x + s * z, y: u * y + v * depth, z: u * depth - v * y };
    },
    inverse(x, y, z) {
      const depth = v * y + u * z;
      return { x: c * x - s * depth, y: u * y - v * z, z: s * x + c * depth };
    },
  };
}

const focal = (width, height) => 1.32 * Math.max(width, height);

// Keep a readable home projection. Distribute branches in depth, putting a
// shared item between its parents. No date or importance is encoded by z.
export function arrangeSpace({ hubs, nodes }, width, height) {
  const camera = basis(home);
  const span = Math.min(width, height);
  const depths = new Map(hubs.map(t => [t, .37 * span * Math.sin((t.index + 1) * 2.4)]));
  for (const [i, v] of nodes.entries()) {
    const z = depths.get(v) ?? (v.edges.reduce((sum, e) => sum + depths.get(e.topic), 0) / v.edges.length
      + .19 * span * Math.sin(i * 2.4));
    const scale = 1 - z / focal(width, height);
    v.world = camera.inverse((v.x - width / 2) * scale, (v.y - height / 2) * scale, z);
  }
}

// The camera moves, never the graph. Frame its projected bounds before
// applying user zoom. Depth sorting and label placement use the same points.
export function projectSpace(nodes, width, height, view) {
  const { rotate } = basis(view);
  const distance = focal(width, height);
  const cx = width / 2, cy = height / 2;
  const size = clamp(width / 530, .76, 1);
  let fit = 1;
  for (const v of nodes) {
    const p = rotate(v.world);
    v.scale = distance / (distance - p.z);
    v.x = p.x * v.scale;
    v.y = p.y * v.scale;
    v.z = p.z;
    const r = v.kind === "topic" ? 13 : v.kind === "doc" ? 6 : 7.5;
    v.radius = r * size * clamp(v.scale * Math.sqrt(view.zoom), .68, 1.65);
    fit = Math.min(fit, (cx - 22) / (Math.abs(v.x) || 1), (cy - 24) / (Math.abs(v.y) || 1));
  }
  const scale = fit * view.zoom;
  for (const v of nodes) {
    v.x = cx + view.dx + v.x * scale;
    v.y = cy + view.dy + v.y * scale;
  }
  // A reference plane makes the viewing angle visible even for a single link.
  const extent = Math.max(width, height) * .84;
  const floor = (x, z) => {
    const p = rotate({ x, y: height * .53, z });
    const k = scale * distance / Math.max(distance - p.z, distance * .15);
    return (cx + view.dx + p.x * k).toFixed(1) + "," + (cy + view.dy + p.y * k).toFixed(1);
  };
  let grid = "";
  for (let i = -10; i <= 10; i++) {
    const a = i / 10 * extent;
    grid += "M" + floor(-extent, a) + "L" + floor(extent, a) + "M" + floor(a, -extent) + "L" + floor(a, extent);
  }
  return grid;
}

// Billboard labels stay horizontal. Always give first choice to the selected
// node, then its neighbors, topics and nearer nodes. Never move a 3D point to
// resolve a text collision.
export function placeLabels(nodes, width, height, focus, moving = false) {
  const occupied = [];
  const dots = [];
  const wires = [];
  const ordered = [];
  for (const v of nodes) {
    const r = v.radius + 2;
    v.label = null;
    if (v.kind !== "topic" && !v.lit && v !== focus) {
      // On small screens a keyword can cover an inactive dot as a last resort.
      dots.push([v.x, v.y, r]);
      continue;
    }
    ordered.push(v);
    occupied.push({ left: v.x - r, top: v.y - r, right: v.x + r, bottom: v.y + r });
    if (!moving && v.kind === "topic") for (const { item } of v.edges) {
      if (focus && !(v.lit && item.lit)) continue;
      for (const t of [.25, .5, .75]) {
        wires.push([v.x + (item.x - v.x) * t, v.y + (item.y - v.y) * t]);
      }
    }
  }
  const rank = v => (v === focus ? 8 : 0) + (v.lit ? 4 : 0) + (v.kind === "topic" ? 2 : 0);
  ordered.sort((a, b) => rank(b) - rank(a) || b.z - a.z);
  for (const v of ordered) {
    if (v.x < 0 || v.y < 0 || v.x > width || v.y > height) continue;
    const { labelWidth: w, labelHeight: h } = v;
    const gap = v.radius + 4;
    const options = [
      [v.x - w / 2, v.y + gap], [v.x - w / 2, v.y - gap - h],
      [v.x + gap, v.y - h / 2], [v.x - gap - w, v.y - h / 2],
      [v.x - w * .8, v.y + gap], [v.x - w * .2, v.y + gap],
      [v.x - w * .8, v.y - gap - h], [v.x - w * .2, v.y - gap - h],
      [v.x - w / 2, v.y + gap + 7], [v.x - w / 2, v.y - gap - h - 7],
      [v.x + gap, v.y + 3], [v.x - gap - w, v.y + 3],
      [v.x + gap, v.y - h - 3], [v.x - gap - w, v.y - h - 3],
      [v.x, v.y + gap], [v.x - w, v.y + gap],
      [v.x, v.y - gap - h], [v.x - w, v.y - gap - h],
    ];
    let best = Infinity;
    const order = [...options.keys()];
    // Keep the hovered keyword under the pointer as nearby names appear.
    const keepSide = v === focus && v.kind === "topic" && v.side !== undefined;
    if ((moving || keepSide) && v.side) order.unshift(...order.splice(v.side, 1));
    for (const index of order) {
      const [x, y] = options[index];
      const left = clamp(x, 4, width - w - 4), top = clamp(y, 4, height - h - 4);
      const right = left + w, bottom = top + h;
      if (occupied.some(b => left < b.right + 1 && right + 1 > b.left && top < b.bottom + 1 && bottom + 1 > b.top)) continue;
      let crossings = 0;
      for (const [px, py, r] of dots) {
        if (px > left - r && px < right + r && py > top - r && py < bottom + r) crossings += 10;
      }
      for (const [px, py] of wires) {
        if (px > left - 3 && px < right + 3 && py > top - 3 && py < bottom + 3) crossings++;
      }
      if (crossings >= best) continue;
      best = crossings;
      v.label = { left, top, right, bottom };
      v.side = index;
      if (best <= 0 || keepSide) break;
    }
    if (!v.label && v === focus) {
      const left = clamp(v.x - w / 2, 4, width - w - 4);
      const top = v.y + gap + h < height - 4 ? v.y + gap : v.y - gap - h;
      v.label = { left, top, right: left + w, bottom: top + h };
    }
    if (v.label) occupied.push(v.label);
  }
}

// All input paths share this orbit camera. A still view schedules no frames.
export function orbitCamera(surface, controls, paint) {
  const view = { ...home };
  const fingers = new Map();
  const { spin, smaller, larger, reset, value } = controls;
  let frame, lastTime, spinning = false, dragged = false;
  const schedule = () => { frame ??= requestAnimationFrame(tick); };
  function tick(time) {
    frame = null;
    if (spinning) {
      view.yaw += Math.min(50, time - (lastTime ?? time)) * .0002;
      lastTime = time;
      schedule();
    }
    paint(view);
    const percent = Math.round(view.zoom * 100) + "%";
    if (value.textContent !== percent) value.textContent = percent;
    smaller.disabled = view.zoom <= .65;
    larger.disabled = view.zoom >= 3;
  }
  function play(on) {
    spinning = on;
    lastTime = null;
    spin.setAttribute("aria-pressed", String(on));
    spin.title = on ? "暂停旋转" : "自动旋转";
    spin.setAttribute("aria-label", spin.title);
    spin.lastChild.textContent = spin.title;
    surface.classList.toggle("is-moving", on || (dragged && fingers.size > 0));
    if (on) schedule();
  }
  function turn(dx, dy) {
    view.yaw += dx;
    view.pitch = clamp(view.pitch + dy, -1.52, 1.52);
    schedule();
  }
  function zoom(factor, x = 0, y = 0) {
    const next = clamp(view.zoom * factor, .65, 3);
    const ratio = next / view.zoom;
    const range = Math.max(0, next - 1) / 2;
    const w = surface.clientWidth * range, h = surface.clientHeight * range;
    view.dx = clamp(x + (view.dx - x) * ratio, -w, w);
    view.dy = clamp(y + (view.dy - y) * ratio, -h, h);
    view.zoom = next;
    schedule();
  }
  function restore() {
    play(false);
    Object.assign(view, home);
    schedule();
  }
  spin.onclick = () => play(!spinning);
  smaller.onclick = () => zoom(1 / 1.2);
  larger.onclick = () => zoom(1.2);
  reset.onclick = restore;
  surface.parentElement.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const commands = {
      ArrowLeft: () => turn(-.18, 0), ArrowRight: () => turn(.18, 0),
      ArrowUp: () => turn(0, -.15), ArrowDown: () => turn(0, .15),
      "+": larger.onclick, "=": larger.onclick, "-": smaller.onclick, Home: restore,
    };
    if (Object.prototype.hasOwnProperty.call(commands, e.key)) {
      e.preventDefault();
      play(false);
      commands[e.key]();
    }
  };
  function zoomAt(factor, x, y) {
    const box = surface.getBoundingClientRect();
    zoom(factor, x - box.left - box.width / 2, y - box.top - box.height / 2);
  }
  surface.addEventListener("wheel", e => {
    if (!e.deltaY || e.metaKey || (view.zoom >= 3 && e.deltaY < 0) || (view.zoom <= .65 && e.deltaY > 0)) return;
    e.preventDefault();
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    zoomAt(Math.exp(-clamp(pixels, -200, 200) * .0016), e.clientX, e.clientY);
  }, { passive: false });

  const point = e => ({ x: e.clientX, y: e.clientY });
  surface.onpointerdown = e => {
    if (e.button !== 0 || fingers.size >= 2) return;
    dragged = fingers.size > 0;
    fingers.set(e.pointerId, point(e));
    e.target.setPointerCapture(e.pointerId);
    play(false);
  };
  surface.onpointermove = e => {
    const p = fingers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    dragged = true;
    surface.classList.add("is-moving");
    if (fingers.size === 2) {
      const q = [...fingers.values()].find(other => other !== p);
      const distance = Math.hypot(q.x - p.x, q.y - p.y);
      if (distance > 4) zoomAt(Math.hypot(q.x - e.clientX, q.y - e.clientY) / distance,
        (e.clientX + q.x) / 2, (e.clientY + q.y) / 2);
    } else {
      turn(dx * .008, dy * .008);
    }
    fingers.set(e.pointerId, point(e));
  };
  surface.onpointerup = surface.onpointercancel = surface.onlostpointercapture = e => {
    if (fingers.delete(e.pointerId) && !fingers.size) {
      surface.classList.remove("is-moving");
      if (dragged) schedule();
    }
  };
  surface.addEventListener("click", e => {
    if (dragged && e.detail) e.stopPropagation();
  }, true);
  play(false);
  return {
    view, restore, schedule, stop: () => play(false),
    get busy() { return spinning || fingers.size > 0; },
    dispose() { cancelAnimationFrame(frame); },
  };
}
