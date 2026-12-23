import assert from "node:assert/strict";
import test from "node:test";
import { buildGraph, layoutGraph } from "../../assets/js/intel-graph.js";
import { arrangeSpace, home, placeLabels, projectSpace } from "../../assets/js/intel-space.js";

const initial = { projects: ["model"], tags: ["policy"] };
const release = { projects: ["model"], tags: ["policy", "contact"] };
const survey = { projects: [], tags: ["policy", "contact"], title: "Survey" };
const context = {
  matches: [initial, release, survey],
  directions: [{tag: "policy"}, {tag: "contact"}],
  projects: { model: {name: "Model"}, other: {name: "Other"} },
  display: id => id,
  state: {tags: []},
};

test("one node per project, one set of matching records per relationship", () => {
  const {nodes, edges} = buildGraph(context);
  const project = nodes.find(v => v.kind === "project");
  assert.deepEqual(project.items, [initial, release]);
  assert.equal(nodes.filter(v => v.kind === "project").length, 1);
  assert.equal(nodes.filter(v => v.kind === "doc").length, 1);
  assert.equal(edges.length, 4);
  assert.deepEqual(project.edges.find(e => e.topic.key === "contact").items, [release]);
  assert.deepEqual(project.edges.find(e => e.topic.key === "policy").items, [initial, release]);
});

test("filtering a joint update keeps both projects under their direction and does not promote the filter", () => {
  const update = {projects: ["model", "other"], tags: ["policy", "new-tag"]};
  const {hubs, edges} = buildGraph({...context, matches:[update], state:{tags:["new-tag"]}});
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].key, "policy");
  assert.deepEqual(hubs[0].items, [update]);
  assert.equal(edges.length, 2);
});

test("only direction names are shown until a branch is opened, including after changing focus", () => {
  const extra = {projects:["other"], tags:["policy"]};
  const { nodes, hubs } = buildGraph({...context, matches:[initial, release, extra]});
  for (const [i, v] of nodes.entries()) {
    Object.assign(v, { x: 70 + i * 130, y: 90, radius: 12, z: 0, labelWidth: 94, labelHeight: 22 });
  }
  const labels = focus => {
    for (const v of nodes) v.lit = focus?.edges.some(e => e.item === v || e.topic === v);
    placeLabels(nodes, 540, 180, focus);
    return nodes.filter(v => v.label).map(v => v.name);
  };
  assert.deepEqual(labels(null), ["policy", "contact"]);
  assert.deepEqual(labels(hubs[0]), ["policy", "contact", "Model", "Other"]);
  assert.deepEqual(labels(hubs[1]), ["policy", "contact", "Model"]);
  assert.deepEqual(labels(null), ["policy", "contact"]);
});

test("unclassified records survive filtering and mobile reflow", () => {
  const graph = buildGraph({...context, matches:[{projects:[], tags:[], title:"Note"}]});
  assert.equal(graph.hubs[0].key, null);
  for (const n of graph.nodes) Object.assign(n, {w:98,h:44});
  for (const [w,h] of [[850,390],[286,320]]) {
    layoutGraph(graph,w,h);
    for (const n of graph.nodes) {
      assert(n.x >= n.w / 2 && n.x <= w - n.w / 2);
      assert(n.y >= n.h / 2 && n.y <= h - n.h / 2);
    }
  }
});

test("adjacent topics with shared records stay readable on narrow screens", () => {
  const directions = ["hand", "pose", "vision"].map(tag => ({ tag }));
  const matches = [["hand"], ["hand"], ["hand", "pose"], ["pose", "vision"]]
    .map((tags, i) => ({ title: "Record " + i, projects: [], tags }));
  const graph = buildGraph({ ...context, matches, directions });
  for (const v of graph.nodes) Object.assign(v, { w: v.kind === "topic" ? 80 : 55, h: 44 });
  layoutGraph(graph, 286, 320);
  for (const [i, a] of graph.nodes.entries()) {
    for (const b of graph.nodes.slice(i + 1)) {
      assert(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2,
        a.name + " overlaps " + b.name);
    }
  }
});

test("orbit reveals depth and reset restores the layout without moving any world points", () => {
  const graph = buildGraph(context);
  const { nodes } = graph;
  for (const v of nodes) Object.assign(v, { w: 88, h: 44 });
  layoutGraph(graph, 740, 450);
  const start = nodes.map(v => [v.x, v.y]);
  arrangeSpace(graph, 740, 450);
  const world = nodes.map(v => ({ ...v.world }));
  projectSpace(nodes, 740, 450, { ...home, yaw: home.yaw + Math.PI / 2 });
  assert(nodes.some((v, i) => Math.abs(v.x - start[i][0]) > 50));
  assert(new Set(nodes.map(v => v.scale)).size > 1);
  projectSpace(nodes, 740, 450, home);
  assert.deepEqual(nodes.map(v => v.world), world);
  for (const [i, v] of nodes.entries()) {
    assert(Math.abs(v.x - start[i][0]) < .001 && Math.abs(v.y - start[i][1]) < .001);
  }
});

test("perspective changes apparent size and separates aligned nodes when orbiting", () => {
  const nodes = [-90, 90].map(z => ({ world: { x: 40, y: 0, z } }));
  projectSpace(nodes, 600, 400, { ...home, yaw: 0, pitch: 0 });
  assert(nodes[0].radius < nodes[1].radius && nodes[0].x < nodes[1].x);
  projectSpace(nodes, 600, 400, { ...home, yaw: Math.PI / 2, pitch: 0 });
  assert(nodes[0].x < 300 && nodes[1].x > 300);
});

test("in crowded projections the focused name takes priority and visible captions never overlap", () => {
  const graph = buildGraph(context);
  for (const v of graph.nodes) Object.assign(v, { w: 95, h: 44, labelWidth: 110, labelHeight: 22 });
  layoutGraph(graph, 286, 375);
  arrangeSpace(graph, 286, 375);
  const focus = graph.nodes.at(-1);
  for (let i = 0; i < 36; i++) {
    const view = { ...home, yaw: i * Math.PI / 18, pitch: Math.sin(i) };
    const grid = projectSpace(graph.nodes, 286, 375, view);
    assert.doesNotMatch(grid, /NaN|Infinity/);
    placeLabels(graph.nodes, 286, 375, focus, i > 0);
    assert(focus.label);
    const labels = graph.nodes.map(v => v.label).filter(Boolean);
    for (const [j, a] of labels.entries()) {
      assert(a.left >= 0 && a.top >= 0 && a.right <= 286 && a.bottom <= 375);
      for (const b of labels.slice(j + 1)) {
        assert(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      }
    }
  }
});
