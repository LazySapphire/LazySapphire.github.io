// Check exactly the public index rendered by Hugo. No network, npm packages or source files needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(process.argv[2] || "public");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const html = read("collections/index.html");
const index = html.match(/<script\b[^>]*\bid=["']?intel-data\b[^>]*>([\s\S]*?)<\/script>/);
assert(index, "Build the site with Hugo before testing the library");
const { records, projects, tags, directions } = JSON.parse(index[1]);
const home = read("index.html");
for (const view of ["overview", "graph", "timeline", "all"]) {
  assert(home.includes("/collections/?view=" + view), "Missing library link " + view);
  assert(html.includes("?view=" + view), "Missing view " + view);
}
assert.equal((home.match(/href=["']?\/collections\/\?view=overview["'\s>]/g) || []).length, 3,
  "Header, home button and tile must open the library overview");
assert(!home.includes("?view=projects") && !html.includes("?view=projects"), "Obsolete project navigation");
assert(home.includes('href=/projects/') || home.includes('href="/projects/'), "Missing portfolio link");

const ids = new Set();
const aliases = new Map();
const usedTags = new Set();
const usedProjects = new Set();
for (const [id, tag] of Object.entries(tags)) {
  for (const alias of [id, tag.name, ...(tag.aliases || [])]) {
    const key = alias.trim().toLowerCase();
    assert(key && (!aliases.has(key) || aliases.get(key) === id), "Ambiguous tag " + alias);
    aliases.set(key, id);
  }
}

for (const r of records) {
  assert(r.title && r.summary && r.kind, "Missing public fields on " + r.title);
  assert(r.url || r.sources.length, "Missing source for " + r.title);
  const ref = r.url || r.sources[0].url;
  const key = r.url || [ref, r.date].join("#");
  assert(!ids.has(key), "Duplicate record " + key);
  ids.add(key);
  if (r.url) assert(fs.existsSync(path.join(root, r.url, "index.html")), "Missing " + r.url);
  if (r.cover) assert(fs.existsSync(path.join(root, r.cover)), "Missing " + r.cover);
  for (const date of [r.date, r.recorded].filter(Boolean)) {
    assert(/^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(date).toISOString().slice(0, 10) === date, "Invalid day on " + r.title);
  }
  for (const s of r.sources) {
    const url = new URL(s.url);
    assert(s.name && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password, "Invalid link on " + r.title);
  }
  for (const id of r.projects || []) {
    assert(Object.hasOwn(projects, id), "Unknown project " + id);
    usedProjects.add(id);
  }
  for (const t of r.tags || []) usedTags.add(t.trim().toLowerCase());
}

const refs = new Set(records.map(r => r.url || r.sources[0].url));
for (const [id, item] of [...Object.entries(projects), ...Object.entries(tags)]) {
  assert(item.name, "Missing label on " + id);
  for (const ref of item.entries || []) assert(refs.has(ref), "Dangling reference " + ref);
}
for (const [id, project] of Object.entries(projects)) {
  assert(project.entries?.length || usedProjects.has(id), "Unlinked project " + id);
  for (const t of project.tags || []) usedTags.add(t.trim().toLowerCase());
}
const canonical = new Set([...usedTags].map(t => aliases.get(t) || t));
assert.equal(new Set(directions.map(d => d.tag)).size, directions.length, "Duplicate direction");
for (const d of directions) {
  assert(tags[d.tag]?.name, "Missing direction label " + d.tag);
  assert(d.question && d.summary && (canonical.has(d.tag) || tags[d.tag]?.entries?.length), "Unlinked direction " + d.tag);
  for (const id of d.links) assert(Object.hasOwn(projects, id), "Unknown direction link " + id);
}
console.log("Library OK", { directions: directions.length, projects: Object.keys(projects).length,
  records: records.length, dated: records.filter(r => r.date).length });
