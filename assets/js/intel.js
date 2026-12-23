import { directionColor, renderGraph } from "./intel-graph.js";

(() => {
  const get = id => document.getElementById("intel-" + id);
  const { records, directions, projects, tags } = JSON.parse(get("data").textContent);
  const views = [...document.querySelectorAll(".intel-bar [data-view]")];
  const timelineTab = views.find(a => a.dataset.view === "timeline");
  let disposeGraph;
  const norm = value => value.trim().toLowerCase();
  const aliases = new Map();
  for (const [id, tag] of Object.entries(tags)) {
    for (const name of [id, tag.name, ...(tag.aliases || [])]) aliases.set(norm(name), id);
  }
  const canonical = name => aliases.get(norm(name)) || norm(name);
  const display = id => Object.prototype.hasOwnProperty.call(tags, id) ? tags[id].name : id;
  const tagText = id => [id, display(id), ...(tags[id]?.aliases || [])].join(" ").toLowerCase();
  const byDate = (a, b) => String(b.date || b.year || "").localeCompare(String(a.date || a.year || ""));
  const frequencies = new Map();
  function references(table) {
    const refs = new Map();
    for (const [id, value] of Object.entries(table)) {
      for (const ref of value.entries || []) {
        if (!refs.has(ref)) refs.set(ref, []);
        refs.get(ref).push(id);
      }
    }
    return refs;
  }

  const linkedProjects = references(projects);
  const linkedTags = references(tags);
  for (const r of records) {
    const ref = r.url || r.sources[0].url;
    r.projects = [...new Set([...(r.projects || []), ...(linkedProjects.get(ref) || [])])];
    const inherited = r.projects.flatMap(id => projects[id]?.tags || []);
    r.tags = [...new Set([...(linkedTags.get(ref) || []), ...(r.tags || []), ...inherited].map(canonical))];
    r.tags.forEach(t => frequencies.set(t, (frequencies.get(t) || 0) + 1));
    r.search = [r.title, r.summary, r.kind, r.year, r.date, r.keywords, ...r.tags.map(tagText),
      ...r.projects.map(id => projects[id]?.name), ...r.sources.map(s => s.url)].join(" ").toLowerCase();
  }

  const allTags = [...frequencies.keys()].sort((a, b) =>
    Number(!!tags[b]) - Number(!!tags[a]) || frequencies.get(b) - frequencies.get(a) || a.localeCompare(b));
  const directionTags = new Set(directions.map(d => d.tag));

  function node(type, cls, text) {
    const element = document.createElement(type);
    if (cls) element.className = cls;
    if (text) element.textContent = text;
    return element;
  }

  function link(title, href, cls) {
    const a = node("a", cls, title);
    if (/^(https?:\/\/|\/[^/]|\?)/i.test(href)) a.href = href;
    return a;
  }

  let state;
  function readState() {
    const params = new URLSearchParams(location.protocol === "file:" ? location.hash.slice(1) : location.search);
    const tags = [...new Set(params.getAll("tag").map(canonical))];
    const project = params.get("project") || "";
    const q = params.get("q") || "";
    // Old project bookmarks now open the corresponding filtered source list.
    const requested = params.get("view") === "projects" ? "all" : params.get("view");
    const view = views.some(a => a.dataset.view === requested) ? requested : "overview";
    return { view: view === "overview" && (tags.length || q || project) ? "all" : view, tags, q, project };
  }

  function path(patch) {
    const { view, tags, project, q } = { ...state, ...patch };
    const params = new URLSearchParams({ view });
    if (project) params.set("project", project);
    for (const id of tags) params.append("tag", id);
    if (q) params.set("q", q);
    return "?" + params;
  }

  const blank = { tags: [], q: "", project: "" };
  const drill = (title, change, cls) => link(title, path(change), cls);
  const projectLink = id => drill(projects[id].name, { ...blank, view: "all", project: id }, "intel-project-link");

  function directionPicker(timeline) {
    const list = node("nav", "intel-topics");
    list.setAttribute("aria-label", timeline ? "按方向查看进展" : "按方向查看资料");
    for (const [index, { tag }] of directions.entries()) {
      const target = timeline ? { tags: [...state.tags, tag] } : { view: "all", tags: [tag] };
      const a = drill(display(tag), target, "intel-topic-link");
      a.style.setProperty("--branch", directionColor(index));
      list.append(a);
    }
    return list;
  }

  function record(r) {
    const row = node("article", "intel-record");
    const body = node("div", "intel-body");
    const event = (state.view === "timeline" || state.project) && (r.date || r.year);
    if (event) {
      const time = node("time", "intel-date", String(event));
      time.dateTime = event;
      row.append(time);
    }
    const meta = [!event && (r.date || r.year), r.badge, r.kind];
    if (r.recorded && r.recorded !== r.date) meta.push("收录于 " + r.recorded);
    const h = node("h2");
    h.append(link(r.title, r.url || r.sources[0].url));
    const links = node("div", "intel-links");
    for (const id of r.projects) if (id !== state.project) links.append(projectLink(id));
    for (const s of r.sources) links.append(link(s.name + " ↗", s.url));
    const chips = node("div", "intel-chips");
    const ordered = [...r.tags].sort((a, b) => Number(!!tags[b]) - Number(!!tags[a]));
    for (const t of ordered) {
      const selected = state.tags.includes(t);
      const nextTags = selected ? state.tags.filter(id => id !== t) : [...state.tags, t];
      const a = drill(display(t), { tags: nextTags }, "intel-chip");
      if (selected) a.setAttribute("aria-current", "true");
      chips.append(a);
    }
    if (ordered.length > 4) {
      const more = node("button", "intel-chip", "+" + (ordered.length - 4));
      more.type = "button";
      more.setAttribute("aria-expanded", "false");
      more.setAttribute("aria-label", "展开或收起其余标签");
      chips.classList.add("intel-compact");
      more.onclick = () => {
        const collapsed = chips.classList.toggle("intel-compact");
        more.setAttribute("aria-expanded", !collapsed);
        more.textContent = collapsed ? "+" + (ordered.length - 4) : "收起";
      };
      chips.append(more);
    }
    body.append(node("small", "", meta.filter(Boolean).join(" · ")), h, node("p", "", r.summary));
    if (links.childElementCount) body.append(links);
    if (chips.childElementCount && state.view !== "timeline") body.append(chips);
    row.append(body);
    if (r.cover) {
      const img = node("img");
      img.src = r.cover;
      img.alt = "";
      img.loading = "lazy";
      row.append(img);
    }
    return row;
  }

  function toggleTag(id) {
    const active = state.tags.includes(id);
    const tags = active ? state.tags.filter(t => t !== id) : [...state.tags, id];
    navigate(path({ tags, view: state.view === "overview" ? "all" : state.view }));
  }

  function chip(id, label) {
    const button = node("button", "intel-chip", label);
    button.type = "button";
    button.dataset.tag = id;
    button.setAttribute("aria-pressed", state.tags.includes(id));
    button.onclick = () => toggleTag(id);
    return button;
  }

  function showOptions() {
    const term = norm(get("find").value);
    const list = allTags.filter(id => tagText(id).includes(term));
    const options = get("options");
    const focus = options.contains(document.activeElement) && document.activeElement.dataset.tag;
    options.replaceChildren(...list.map(id => chip(id, display(id) + " · " + frequencies.get(id))));
    if (!list.length) options.textContent = "没有匹配的标签";
    if (focus) [...options.children].find(b => b.dataset.tag === focus)?.focus({ preventScroll: true });
  }

  function render() {
    disposeGraph?.();
    disposeGraph = null;
    const { view, project, tags, q } = state;
    for (const a of views) {
      const target = a.dataset.view;
      a.href = path(target === "overview" ? { ...blank, view: target } : { view: target });
      if (target === view) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    const result = get("results");
    const count = get("count");
    get("archive").hidden = view !== "all";
    result.className = "";
    const filters = get("selected");
    filters.replaceChildren();
    if (project) {
      const name = Object.prototype.hasOwnProperty.call(projects, project) ? projects[project].name : project;
      filters.append(drill(name + " ×", { project: "" }, "intel-chip"));
    }
    for (const id of tags) filters.append(chip(id, display(id) + " ×"));
    const timeline = view === "timeline";
    const otherTags = timeline ? tags.filter(t => !directionTags.has(t)) : tags;
    get("reset").hidden = !(project || q || otherTags.length);
    if (!get("filters").hidden) showOptions();
    if (view === "overview" || (timeline && !tags.some(t => directionTags.has(t)))) {
      count.textContent = timeline ? "选择一个方向，查看进展时间线" : directions.length + " 个方向";
      result.replaceChildren(directionPicker(timeline));
      return;
    }
    if (timeline) filters.append(drill("切换方向", { tags: otherTags }, "intel-switch"));

    const terms = norm(q).split(/\s+/);
    const matches = records.filter(r => (!project || r.projects.includes(project))
      && tags.every(t => r.tags.includes(t)) && terms.every(t => r.search.includes(t)));
    if (view === "graph" && matches.length) {
      disposeGraph = renderGraph(result, {
        matches, directions, projects, display, state, node, link, drill, path, byDate, count,
        onDirection(tag) {
          timelineTab.href = path({ view: "timeline", tags: tag && !tags.includes(tag) ? [...tags, tag] : tags });
        },
      });
    } else {
      let list = matches;
      if (timeline) {
        list = matches.filter(r => r.date).sort(byDate);
        count.textContent = list.length + " 条进展";
      } else if (project) {
        list.sort(byDate);
        count.textContent = list.length + " 条项目资料";
      } else {
        list.sort((a, b) => (b.recorded || b.date || "").localeCompare(a.recorded || a.date || ""));
        count.textContent = list.length + " 条资料";
      }
      result.className = project || timeline ? "intel-history" : "intel-list";
      result.replaceChildren(...list.map(record));
    }
    if (!result.childElementCount) {
      const noDates = timeline && matches.length > 0;
      const message = node("p", "intel-empty", noDates ? "相关资料尚无确切的事件日期。" : "未找到匹配项。");
      message.append(timeline
        ? drill("查看该方向的资料", { ...blank, view: "all", tags: tags.filter(t => directionTags.has(t)) })
        : drill("查看全部资料", { ...blank, view: "all" }));
      result.append(message);
    }
  }

  function restore() {
    state = readState();
    get("search").value = state.q;
    render();
  }

  function navigate(href, replace = false) {
    history[replace ? "replaceState" : "pushState"](null, "", location.protocol === "file:" ? "#" + href : href);
    restore();
  }

  document.querySelector(".intel").addEventListener("click", e => {
    const a = e.target.closest('a[href^="?"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(a.getAttribute("href"));
    get("filters").hidden = true;
    get("toggle").setAttribute("aria-expanded", "false");
    const top = document.querySelector(".intel-head");
    if (top.getBoundingClientRect().top < 68) top.scrollIntoView({ block: "start" });
  });
  get("toggle").onclick = () => {
    get("filters").hidden = !get("filters").hidden;
    get("toggle").setAttribute("aria-expanded", !get("filters").hidden);
    if (!get("filters").hidden) {
      showOptions();
      get("find").focus();
    }
  };
  get("find").oninput = showOptions;
  get("reset").onclick = () => navigate(path(blank));
  get("search").oninput = e => {
    const view = state.view === "overview" ? "all" : state.view;
    navigate(path({ view, q: e.target.value }), true);
  };
  window.addEventListener("popstate", restore);
  restore();
  get("results").closest(".intel").classList.add("is-ready");
})();
