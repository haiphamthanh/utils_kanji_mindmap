// app.js — controller: state, search, navigation, wiring.

import { loadData, searchKanji } from "./data.js";
import { buildGraph } from "./graph.js";
import { computeLayout, edgePath } from "./layout.js";
import { renderGraph, renderDetail, jlptColor } from "./render.js";
import { playEnter, playExit } from "./animation.js";
import { createViewport } from "./interaction.js";
import { createHandwritingPad } from "./handwriting.js";
import { createTripleTab } from "./triple.js";

const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"];
const DEFAULT_KANJI = "車";

const dom = {
  svg: document.getElementById("kanjiGraph"),
  viewport: document.getElementById("viewport"),
  edges: document.getElementById("edges"),
  nodes: document.getElementById("nodes"),
  area: document.querySelector(".graph-area"),
  search: document.getElementById("searchInput"),
  clearSearch: document.getElementById("clearSearch"),
  suggestions: document.getElementById("suggestions"),
  handwritingBtn: document.getElementById("handwritingBtn"),
  hwPanel: document.getElementById("hwPanel"),
  hwCanvas: document.getElementById("hwCanvas"),
  hwEngine: document.getElementById("hwEngine"),
  hwHint: document.getElementById("hwHint"),
  hwUndo: document.getElementById("hwUndo"),
  hwClear: document.getElementById("hwClear"),
  hwRecognize: document.getElementById("hwRecognize"),
  hwOnline: document.getElementById("hwOnline"),
  hwResults: document.getElementById("hwResults"),
  hwStatus: document.getElementById("hwStatus"),
  hwClose: document.getElementById("hwClose"),
  createBtn: document.getElementById("createBtn"),
  jlptFilters: document.getElementById("jlptFilters"),
  depthSelect: document.getElementById("depthSelect"),
  layoutSelect: document.getElementById("layoutSelect"),
  showAllToggle: document.getElementById("showAllToggle"),
  wheelToggle: document.getElementById("wheelToggle"),
  zoomOut: document.getElementById("zoomOut"),
  zoomIn: document.getElementById("zoomIn"),
  zoomRange: document.getElementById("zoomRange"),
  fitBtn: document.getElementById("fitBtn"),
  themeBtn: document.getElementById("themeBtn"),
  historyBtn: document.getElementById("historyBtn"),
  detailPanel: document.getElementById("detailPanel"),
  rightRail: document.getElementById("rightRail"),
  tooltip: document.getElementById("tooltip"),
  emptyState: document.getElementById("emptyState"),
  breadcrumb: document.getElementById("breadcrumb"),
  status: document.getElementById("status"),
  listBtn: document.getElementById("listBtn"),
  listModal: document.getElementById("listModal"),
  listClose: document.getElementById("listClose"),
  listSearch: document.getElementById("listSearch"),
  listLevels: document.getElementById("listLevels"),
  listFav: document.getElementById("listFav"),
  listLearned: document.getElementById("listLearned"),
  listBody: document.getElementById("listBody"),
  tripleBtn: document.getElementById("tripleBtn"),
  tripleModal: document.getElementById("tripleModal"),
  tripleClose: document.getElementById("tripleClose"),
  tripleSearch: document.getElementById("tripleSearch"),
  tripleRandom: document.getElementById("tripleRandom"),
  tripleSugs: document.getElementById("tripleSugs"),
  tripleFormula: document.getElementById("tripleFormula"),
  tripleStory: document.getElementById("tripleStory"),
  tripleStoryChips: document.getElementById("tripleStoryChips"),
  tripleStatus: document.getElementById("tripleStatus"),
};

const LIST_LEVELS = [...JLPT_LEVELS];

const state = {
  data: null,
  center: null,
  depth: 3,
  layoutMode: "grid",
  jlpt: new Set(JLPT_LEVELS),
  listLevels: new Set(JLPT_LEVELS),
  listFavOnly: false,
  listLearnedOnly: false,
  learned: new Set(),
  favorites: new Set(),
  hidden: new Set(),
  showAll: false,
  blockWheelZoom: false,
  tripleOpen: false,
  pinnedId: null,
  selectedId: null,
  path: [],
  rendered: null,
  layout: null,
};

let nodeClickTimer = null;
let posAnim = null;
let currentPositions = new Map();
let pad = null;
let contextMenu = null;

const viewport = createViewport(dom.svg, dom.viewport);

// Tab "Học 1 được 3": tách 1 chữ thành 2 phần + truyện ghi nhớ.
const tripleTab = createTripleTab({
  els: {
    modal: dom.tripleModal,
    search: dom.tripleSearch,
    random: dom.tripleRandom,
    sugs: dom.tripleSugs,
    formula: dom.tripleFormula,
    story: dom.tripleStory,
    chips: dom.tripleStoryChips,
    status: dom.tripleStatus,
    body: document.getElementById("tripleBody"),
  },
  getData: () => state.data,
  jlpt: () => state.jlpt,
  isLearned: (ch) => state.learned.has(ch),
  toggleLearned: (ch) => {
    const saving = toggleMark("learned", ch);
    tripleTab.refreshMarks();
    return saving;
  },
  jlptColor,
  searchKanji,
  currentCenter: () => state.center,
  onContextMenu: (ch, x, y) => openContextMenu(ch, x, y),
  onOpenMap: (ch) => {
    selectKanji(ch);
  },
});

// =============================================================
// Boot
// =============================================================

init();

async function init() {
  initTheme();
  wireToolbar();
  wireKeyboard();
  viewport.onChange(({ scale }) => {
    dom.zoomRange.value = Math.round(scale * 100);
    scheduleSaveUI();
  });

  try {
    state.data = await loadData();
  } catch (err) {
    console.error(err);
    showEmpty("Không tải được dữ liệu Kanji.");
    return;
  }

  await loadMarks();
  await tripleTab.preload();
  setupHandwriting();
  const ui = await loadUISettings();
  applyUISettings(ui);
  buildJlptChips();
  viewport.setWheelZoom(!state.blockWheelZoom);

  const params = new URLSearchParams(location.search);
  const initial = params.get("kanji") || ui.center || DEFAULT_KANJI;
  const start = state.data.kanji[initial] ? initial : DEFAULT_KANJI;

  dom.search.value = start;
  state.path = [start];
  state.center = start;
  addHistory(start);
  await renderCurrent({ animate: true, fit: false, push: false });

  // Khôi phục view 1→3 nếu lần trước đang mở (setting lưu server-side).
  if (state.tripleOpen) await openTriple({ focus: false });

  if (Number.isFinite(ui.scale)) {
    viewport.setTransform(ui.scale, ui.tx || 0, ui.ty || 0);
  } else {
    fitToContent();
  }
  scheduleSaveUI();

  window.addEventListener("popstate", () => {
    const id = new URLSearchParams(location.search).get("kanji");
    if (id && state.data.kanji[id]) setCenter(id, { mode: "navigate", animate: true });
  });

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.center) renderCurrent({ animate: false, fit: false, push: false });
    }, 160);
  });

  window.addEventListener("pagehide", saveUIBeacon);
}

// =============================================================
// Render pipeline
// =============================================================

async function renderCurrent({ animate = true, fit = true, push = false } = {}) {
  const entry = state.data.kanji[state.center];
  if (!entry) {
    showEmpty();
    return;
  }
  hideEmpty();

  cancelAnimationFrame(posAnim);
  posAnim = null;

  const pinned = state.pinnedId;
  const selected = state.selectedId;

  const graph = buildGraph(state.center, {
    depth: state.depth,
    data: state.data,
    jlpt: state.jlpt,
  });

  if (animate && state.rendered) {
    await playExit(dom);
  }

  const layout = computeLayout(graph, { mode: state.layoutMode });
  state.layout = layout;

  const hiddenSets = computeHiddenSets();
  state.rendered = renderGraph(layout, state.data, dom, {
    learned: state.learned,
    favorites: state.favorites,
    hidden: hiddenSets.hidden,
    dimmed: hiddenSets.dimmed,
  });
  currentPositions = layoutPositions();

  bindNodeEvents(state.rendered);

  // Giữ lại ghim tô sáng nếu node vẫn còn sau khi render.
  if (pinned && state.rendered.byId.has(pinned)) {
    state.pinnedId = pinned;
    state.selectedId =
      selected && state.rendered.byId.has(selected) ? selected : pinned;
    applyFocus(pinned);
    markPinned(pinned);
    markSelected(state.selectedId);
    applyPositions(focusPositions(pinned));
  } else {
    state.pinnedId = null;
    state.selectedId =
      selected && state.rendered.byId.has(selected) ? selected : null;
    clearFocus();
  }

  // Node đang ghim/chọn mà bị ẩn thì bỏ focus.
  if (hiddenSets.hidden.has(state.pinnedId) || hiddenSets.hidden.has(state.selectedId)) {
    state.pinnedId = null;
    state.selectedId = null;
    clearFocus();
  }

  if (animate) {
    playEnter(state.rendered);
  } else {
    state.rendered.edgeEls.forEach((el) => el.classList.add("drawn"));
    state.rendered.nodeEls.forEach((el) => el.classList.add("visible"));
  }

  if (fit) fitToContent();

  renderDetailPanel(state.selectedId || state.center);
  renderBreadcrumb();
  renderStatus(graph, layout);

  if (push) updateURL(state.center);
  scheduleSaveUI();
}

function setCenter(id, { mode = "navigate", animate = true } = {}) {
  if (!state.data.kanji[id]) return;

  state.pinnedId = null;
  state.selectedId = null;
  clearFocus();

  if (mode === "reset") {
    state.path = [id];
  } else {
    const idx = state.path.indexOf(id);
    state.path = idx >= 0 ? state.path.slice(0, idx + 1) : [...state.path, id];
  }

  state.center = id;
  dom.search.value = id;
  addHistory(id);
  renderCurrent({ animate, fit: true, push: true });
}

function fitToContent() {
  if (!state.layout) return;
  const rect = dom.svg.getBoundingClientRect();
  const b = state.layout.bounds;
  const pad = 90;

  const gw = Math.max(b.maxX - b.minX, 1);
  const gh = Math.max(b.maxY - b.minY, 1);
  const scale = Math.min(
    (rect.width - pad * 2) / gw,
    (rect.height - pad * 2) / gh,
    1.6
  );

  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  viewport.setTransform(scale, rect.width / 2 - scale * cx, rect.height / 2 - scale * cy);
}

// =============================================================
// Node events: click, hover focus, tooltip
// =============================================================

function bindNodeEvents({ nodeEls }) {
  for (const el of nodeEls) {
    const id = el.dataset.id;

    el.addEventListener("mouseenter", () => {
      if (state.pinnedId) {
        showTooltip(el, state.data.kanji[id]);
        return;
      }
      applyFocus(id);
      showTooltip(el, state.data.kanji[id]);
    });

    el.addEventListener("mouseleave", () => {
      hideTooltip();
      if (state.pinnedId) return;
      clearFocus();
    });
  }
}

// Click/dblclick bắt ở SVG (hit-test theo toạ độ) để không phụ thuộc target.
function nodeFromEvent(e) {
  for (const el of [e.target, document.elementFromPoint(e.clientX, e.clientY)]) {
    if (el && el.closest) {
      const node = el.closest(".kanji-node");
      if (node) return node;
    }
  }
  return null;
}

function pinFocus(id) {
  state.pinnedId = id;
  state.selectedId = id;
  applyFocus(id);
  markPinned(id);
  markSelected(id);
  renderDetailPanel(id);
  animatePositions(focusPositions(id));
}

// Đang ghim: click node liên quan chỉ đổi detail, không đổi ghim.
function activateNode(id) {
  if (state.pinnedId) {
    if (relatedSet(state.pinnedId).has(id)) {
      state.selectedId = id;
      markSelected(id);
      renderDetailPanel(id);
      return;
    }
    pinFocus(id);
    return;
  }
  pinFocus(id);
}

function markSelected(id) {
  for (const node of dom.nodes.children) {
    node.classList.toggle("selected", node.dataset.id === id);
  }
}

function unpinFocus() {
  if (!state.pinnedId) return;
  state.pinnedId = null;
  state.selectedId = null;
  clearFocus();
  renderDetailPanel(state.center);
  animatePositions(layoutPositions());
}

function markPinned(id) {
  for (const node of dom.nodes.children) {
    node.classList.toggle("pinned", node.dataset.id === id);
  }
}

// Tập node liên quan tới id (dựa trên các cạnh).
function relatedSet(id) {
  const related = new Set([id, state.center]);
  for (const edge of dom.edges.children) {
    if (edge.dataset.source === id || edge.dataset.target === id) {
      related.add(edge.dataset.source);
      related.add(edge.dataset.target);
    }
  }
  return related;
}

// Vị trí khi ghim: xếp các node liên quan thành vòng quanh node ghim,
// cạnh nối ngắn đều nhau và khoảng cách node rộng rãi.
function focusPositions(pinnedId) {
  if (!state.layout) return null;
  const pin = state.layout.nodes.find((n) => n.id === pinnedId);
  if (!pin) return null;

  const pos = new Map();
  for (const n of state.layout.nodes) pos.set(n.id, { x: n.x, y: n.y });

  const related = relatedSet(pinnedId);
  // Không di chuyển center (hub) để tránh kéo giãn các cạnh khác.
  const neighbors = state.layout.nodes.filter(
    (n) => n.id !== pinnedId && n.id !== state.center && related.has(n.id)
  );
  const count = neighbors.length;
  if (!count) return pos;

  const MIN = 110;
  const RING = Math.max(150, (count * MIN) / (Math.PI * 2));
  const baseAngle = Math.atan2(neighbors[0].y - pin.y, neighbors[0].x - pin.x);

  // Sắp theo góc gốc để ít cắt nét.
  neighbors.sort(
    (a, b) =>
      Math.atan2(a.y - pin.y, a.x - pin.x) -
      Math.atan2(b.y - pin.y, b.x - pin.x)
  );

  neighbors.forEach((node, i) => {
    const angle = baseAngle + (Math.PI * 2 * i) / count;
    pos.set(node.id, {
      x: pin.x + Math.cos(angle) * RING,
      y: pin.y + Math.sin(angle) * RING,
    });
  });

  return pos;
}

function applyPositions(pos) {
  if (!pos || !state.rendered) return;
  for (const el of state.rendered.nodeEls) {
    const p = pos.get(el.dataset.id);
    if (p) el.setAttribute("transform", `translate(${p.x} ${p.y})`);
  }
  for (const path of state.rendered.edgeEls) {
    const a = pos.get(path.dataset.source);
    const b = pos.get(path.dataset.target);
    if (a && b) path.setAttribute("d", edgePath(a, b));
  }
  currentPositions = new Map(pos);
}

function layoutPositions() {
  const pos = new Map();
  if (state.layout) {
    for (const n of state.layout.nodes) pos.set(n.id, { x: n.x, y: n.y });
  }
  return pos;
}

// Nội suy vị trí từ currentPositions -> target cho mượt.
function animatePositions(target) {
  if (!target) return;
  cancelAnimationFrame(posAnim);
  const from = new Map(currentPositions);
  const t0 = performance.now();
  const duration = 260;

  const step = (t) => {
    const k = Math.min(1, (t - t0) / duration);
    const e = 1 - Math.pow(1 - k, 3);
    const pos = new Map();
    for (const [id, f] of from) {
      const g = target.get(id) || f;
      pos.set(id, { x: f.x + (g.x - f.x) * e, y: f.y + (g.y - f.y) * e });
    }
    applyPositions(pos);
    if (k < 1) posAnim = requestAnimationFrame(step);
  };
  posAnim = requestAnimationFrame(step);
}

function applyFocus(id) {
  const related = relatedSet(id);

  for (const edge of dom.edges.children) {
    const touches = edge.dataset.source === id || edge.dataset.target === id;
    edge.classList.toggle("highlight", touches);
  }

  for (const node of dom.nodes.children) {
    node.classList.toggle("related", related.has(node.dataset.id));
  }

  dom.svg.classList.add("focusing");
}

function clearFocus() {
  dom.svg.classList.remove("focusing");
  for (const edge of dom.edges.children) edge.classList.remove("highlight");
  for (const node of dom.nodes.children) {
    node.classList.remove("related", "pinned", "selected");
  }
}

function showTooltip(el, entry) {
  if (!entry) return;
  const areaRect = dom.area.getBoundingClientRect();
  const rect = el.getBoundingClientRect();

  const vi = entry.meanings_vi || [];
  const lv = state.data.level[entry.character]?.level;

  dom.tooltip.innerHTML = `
    <div class="tooltip-char">
      ${entry.character}
      ${entry.jlpt ? `<span class="detail-badge" style="--jlpt:${jlptColor(entry.jlpt)}">${entry.jlpt}</span>` : ""}
    </div>
    <div class="tooltip-reading">${entry.chosen_name || "—"}${lv ? ` · Cấp ${lv}` : ""}</div>
    <div class="tooltip-meaning">${vi.join(", ") || "—"}</div>
  `;
  dom.tooltip.style.left = `${rect.left - areaRect.left + rect.width / 2}px`;
  dom.tooltip.style.top = `${rect.top - areaRect.top - 10}px`;
  dom.tooltip.hidden = false;
}

function hideTooltip() {
  dom.tooltip.hidden = true;
}

// =============================================================
// Detail panel
// =============================================================

function renderDetailPanel(id) {
  const entry = state.data.kanji[id];
  if (!entry) return;
  const hs = computeHiddenSets();
  const hiddenSet = new Set([...hs.hidden, ...hs.dimmed]);
  dom.detailPanel.innerHTML = renderDetail(entry, state.data, {
    learned: state.learned,
    favorites: state.favorites,
    hidden: hiddenSet,
    center: state.center,
  });
  dom.detailPanel.hidden = false;

  const copyBtn = dom.detailPanel.querySelector("[data-action='copy']");
  if (copyBtn) {
    copyBtn.addEventListener("click", () => {
      copyKanjiLink(id);
      copyBtn.textContent = "Đã sao chép!";
      setTimeout(() => (copyBtn.textContent = "Sao chép liên kết"), 1200);
    });
  }

  const learnedBtn = dom.detailPanel.querySelector("[data-action='learned']");
  if (learnedBtn) {
    learnedBtn.addEventListener("click", () => toggleMark("learned", id));
  }

  const favBtn = dom.detailPanel.querySelector("[data-action='favorite']");
  if (favBtn) {
    favBtn.addEventListener("click", () => toggleMark("favorites", id));
  }

  const hideBtn = dom.detailPanel.querySelector("[data-action='hide']");
  if (hideBtn) {
    hideBtn.addEventListener("click", () => toggleHidden(id));
  }

  // View 1→3 đang mở thì luôn bám theo chữ vừa chọn.
  if (tripleTab.isOpen()) tripleTab.follow(id);
}

// =============================================================
// Marks: đã nhớ / yêu thích (lưu server-side)
// =============================================================

async function loadMarks() {
  try {
    const res = await fetch("/api/marks");
    if (!res.ok) return;
    const marks = await res.json();
    state.learned = new Set(marks.learned || []);
    state.favorites = new Set(marks.favorites || []);
    state.hidden = new Set(marks.hidden || []);
  } catch (_) {
    /* offline: giữ rỗng */
  }
}

async function toggleMark(kind, id) {
  const set = kind === "learned" ? state.learned : state.favorites;
  const value = !set.has(id);
  if (value) set.add(id);
  else set.delete(id);

  renderCurrent({ animate: false, fit: false, push: false });

  try {
    await fetch(`/api/marks/${kind}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ character: id, value }),
    });
  } catch (err) {
    console.error("Không lưu được đánh dấu", err);
  }
}

// =============================================================
// Ẩn/hiện node tạm thời (animation bằng CSS, không re-render)
// =============================================================

// Tập node bị ẩn (kèm con của node bị ẩn). Khi "Show all" bật thì chỉ làm mờ.
function computeHiddenSets() {
  const nodes = state.layout ? state.layout.nodes : [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const raw = new Set();

  for (const node of nodes) {
    let cur = node;
    while (cur) {
      if (state.hidden.has(cur.id)) {
        raw.add(node.id);
        break;
      }
      cur = cur.parent ? byId.get(cur.parent) : null;
    }
  }

  if (state.showAll) return { hidden: new Set(), dimmed: raw };
  return { hidden: raw, dimmed: new Set() };
}

function applyHiddenClasses() {
  if (!state.rendered) return;
  const { hidden, dimmed } = computeHiddenSets();
  for (const el of state.rendered.nodeEls) {
    const id = el.dataset.id;
    el.classList.toggle("hidden", hidden.has(id));
    el.classList.toggle("is-hidden", dimmed.has(id));
  }
  for (const path of state.rendered.edgeEls) {
    const isHidden =
      hidden.has(path.dataset.source) || hidden.has(path.dataset.target);
    const isDim =
      dimmed.has(path.dataset.source) || dimmed.has(path.dataset.target);
    path.classList.toggle("hidden", isHidden);
    path.classList.toggle("is-hidden", isDim);
  }
}

// Nếu node đang ghim/chọn bị ẩn thì bỏ focus.
function clearFocusIfHidden() {
  const { hidden } = computeHiddenSets();
  if (!hidden.has(state.pinnedId) && !hidden.has(state.selectedId)) return false;
  state.pinnedId = null;
  state.selectedId = null;
  clearFocus();
  animatePositions(layoutPositions());
  renderDetailPanel(state.center);
  return true;
}

async function toggleHidden(id) {
  if (id === state.center) return;
  const value = !state.hidden.has(id);
  if (value) state.hidden.add(id);
  else state.hidden.delete(id);

  applyHiddenClasses();
  clearFocusIfHidden();
  renderDetailPanel(state.selectedId || state.center);

  try {
    await fetch("/api/marks/hidden", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ character: id, value }),
    });
  } catch (err) {
    console.error("Không lưu được trạng thái ẩn", err);
  }
}

// =============================================================
// UI settings: lưu/khôi phục toàn bộ trạng thái view
// =============================================================

let uiSaveTimer = null;

async function loadUISettings() {
  try {
    const res = await fetch("/api/ui");
    if (!res.ok) return {};
    const ui = await res.json();
    return ui && typeof ui === "object" ? ui : {};
  } catch (_) {
    return {};
  }
}

function applyUISettings(ui) {
  if (!ui || typeof ui !== "object") return;

  if (ui.theme === "light" || ui.theme === "dark") {
    document.documentElement.dataset.theme = ui.theme;
    dom.themeBtn.textContent = ui.theme === "dark" ? "☀" : "🌙";
    try {
      localStorage.setItem("kanji-theme", ui.theme);
    } catch (_) {
      /* ignore */
    }
  }

  if (Number.isFinite(ui.depth)) {
    state.depth = Math.max(1, Math.min(3, Math.round(ui.depth)));
    dom.depthSelect.value = String(state.depth);
  }

  if (["auto", "radial", "grid"].includes(ui.layoutMode)) {
    state.layoutMode = ui.layoutMode;
    dom.layoutSelect.value = ui.layoutMode;
  }

  if (Array.isArray(ui.jlpt)) {
    state.jlpt = new Set(ui.jlpt.filter((l) => JLPT_LEVELS.includes(l)));
  }

  if (typeof ui.showAll === "boolean") {
    state.showAll = ui.showAll;
    dom.showAllToggle.checked = ui.showAll;
  }

  if (typeof ui.blockWheelZoom === "boolean") {
    state.blockWheelZoom = ui.blockWheelZoom;
    dom.wheelToggle.checked = ui.blockWheelZoom;
  }

  if (typeof ui.tripleOpen === "boolean") {
    state.tripleOpen = ui.tripleOpen;
  }
}

function currentUISettings() {
  const t = viewport.getTransform();
  return {
    center: state.center,
    scale: t.scale,
    tx: t.tx,
    ty: t.ty,
    depth: state.depth,
    layoutMode: state.layoutMode,
    jlpt: [...state.jlpt],
    theme: document.documentElement.dataset.theme || "dark",
    showAll: state.showAll,
    blockWheelZoom: state.blockWheelZoom,
    tripleOpen: state.tripleOpen,
  };
}

function scheduleSaveUI() {
  if (!state.data || !state.center) return;
  clearTimeout(uiSaveTimer);
  uiSaveTimer = setTimeout(saveUI, 400);
}

function saveUI() {
  try {
    fetch("/api/ui", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(currentUISettings()),
      keepalive: true,
    }).catch(() => {});
  } catch (_) {
    /* ignore */
  }
}

function saveUIBeacon() {
  if (!state.data || !state.center) return;
  try {
    const blob = new Blob([JSON.stringify(currentUISettings())], {
      type: "application/json",
    });
    navigator.sendBeacon("/api/ui", blob);
  } catch (_) {
    /* ignore */
  }
}

// =============================================================
// Breadcrumb + history
// =============================================================

function renderBreadcrumb() {
  dom.breadcrumb.replaceChildren();
  state.path.forEach((id, i) => {
    if (i > 0) {
      const sep = document.createElement("span");
      sep.className = "sep";
      sep.textContent = "→";
      dom.breadcrumb.appendChild(sep);
    }
    const btn = document.createElement("button");
    btn.textContent = id;
    if (i === state.path.length - 1) btn.classList.add("current");
    btn.addEventListener("click", () => setCenter(id, { mode: "navigate" }));
    dom.breadcrumb.appendChild(btn);
  });
}

function addHistory(id) {
  try {
    const history = JSON.parse(localStorage.getItem("kanji-history") || "[]");
    const next = [id, ...history.filter((h) => h !== id)].slice(0, 10);
    localStorage.setItem("kanji-history", JSON.stringify(next));
  } catch (_) {
    /* ignore */
  }
}

function openHistoryMenu() {
  const existing = document.querySelector(".history-popover");
  if (existing) {
    existing.remove();
    return;
  }

  let history = [];
  try {
    history = JSON.parse(localStorage.getItem("kanji-history") || "[]");
  } catch (_) {
    history = [];
  }

  const menu = document.createElement("div");
  menu.className = "history-popover";

  if (!history.length) {
    menu.innerHTML = `<div class="sug-empty">Chưa có lịch sử</div>`;
  } else {
    for (const id of history) {
      const item = document.createElement("button");
      item.className = "history-item";
      item.textContent = id;
      item.style.setProperty("--jlpt", jlptColor(state.data.kanji[id]?.jlpt));
      item.addEventListener("click", () => {
        setCenter(id, { mode: "reset" });
        menu.remove();
      });
      menu.appendChild(item);
    }
  }

  const rect = dom.historyBtn.getBoundingClientRect();
  menu.style.top = `${rect.bottom + 8}px`;
  menu.style.right = `${window.innerWidth - rect.right}px`;
  document.body.appendChild(menu);

  setTimeout(() => {
    document.addEventListener(
      "click",
      (e) => {
        if (!menu.contains(e.target) && e.target !== dom.historyBtn) menu.remove();
      },
      { once: true }
    );
  }, 0);
}

// =============================================================
// Toolbar
// =============================================================

function wireToolbar() {
  dom.search.addEventListener("input", () => {
    const q = dom.search.value;
    dom.clearSearch.hidden = !q;
    showSuggestions(q);
  });

  dom.search.addEventListener("keydown", (e) => {
    const items = [...dom.suggestions.querySelectorAll("li[data-id]")];
    if (!items.length) {
      if (e.key === "Enter") createFromSearch();
      return;
    }
    let index = items.findIndex((li) => li.classList.contains("active"));
    if (e.key === "ArrowDown") {
      e.preventDefault();
      index = Math.min(index + 1, items.length - 1);
      setActiveSuggestion(items, index);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      index = Math.max(index - 1, 0);
      setActiveSuggestion(items, index);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = items[Math.max(index, 0)];
      selectKanji(chosen.dataset.id);
    }
  });

  dom.clearSearch.addEventListener("click", () => {
    dom.search.value = "";
    dom.clearSearch.hidden = true;
    hideSuggestions();
    dom.search.focus();
  });

  dom.createBtn.addEventListener("click", createFromSearch);

  dom.depthSelect.addEventListener("change", () => {
    state.depth = Number(dom.depthSelect.value);
    scheduleSaveUI();
    if (state.center) renderCurrent({ animate: true, fit: true, push: false });
  });

  dom.layoutSelect.addEventListener("change", () => {
    state.layoutMode = dom.layoutSelect.value;
    scheduleSaveUI();
    if (state.center) renderCurrent({ animate: false, fit: true, push: false });
  });

  dom.showAllToggle.addEventListener("change", () => {
    state.showAll = dom.showAllToggle.checked;
    applyHiddenClasses();
    if (!state.showAll) clearFocusIfHidden();
    scheduleSaveUI();
  });

  dom.wheelToggle.addEventListener("change", () => {
    state.blockWheelZoom = dom.wheelToggle.checked;
    viewport.setWheelZoom(!state.blockWheelZoom);
    scheduleSaveUI();
  });

  dom.zoomIn.addEventListener("click", () => viewport.zoomBy(1.18));
  dom.zoomOut.addEventListener("click", () => viewport.zoomBy(1 / 1.18));
  dom.fitBtn.addEventListener("click", fitToContent);
  dom.zoomRange.addEventListener("input", () => {
    viewport.zoomTo(Number(dom.zoomRange.value) / 100);
  });

  dom.themeBtn.addEventListener("click", toggleTheme);
  dom.historyBtn.addEventListener("click", openHistoryMenu);

  dom.listBtn.addEventListener("click", openList);
  dom.listClose.addEventListener("click", closeList);
  dom.listModal.addEventListener("click", (e) => {
    if (e.target.dataset.close) closeList();
  });

  dom.tripleBtn.addEventListener("click", async () => {
    if (tripleTab.isOpen()) closeTriple();
    else await openTriple();
  });
  dom.tripleClose.addEventListener("click", closeTriple);
  dom.listSearch.addEventListener("input", renderList);
  dom.listFav.addEventListener("click", () => {
    state.listFavOnly = !state.listFavOnly;
    dom.listFav.classList.toggle("active", state.listFavOnly);
    renderList();
  });
  dom.listLearned.addEventListener("click", () => {
    state.listLearnedOnly = !state.listLearnedOnly;
    dom.listLearned.classList.toggle("active", state.listLearnedOnly);
    renderList();
  });
  dom.listBody.addEventListener("click", (e) => {
    const item = e.target.closest(".list-item");
    if (!item) return;
    selectKanji(item.dataset.id);
    closeList();
  });

  document.addEventListener("click", (e) => {
    if (!dom.suggestions.contains(e.target) && e.target !== dom.search) {
      hideSuggestions();
    }
    if (
      pad &&
      pad.isOpen() &&
      !dom.hwPanel.contains(e.target) &&
      !dom.handwritingBtn.contains(e.target)
    ) {
      closeHandwriting();
    }
  });

  // Click node: ghim tô sáng. Double-click: điều hướng. Click nền: bỏ ghim.
  dom.svg.addEventListener("click", (e) => {
    if (viewport.consumeClickSuppressed()) return;
    clearTimeout(nodeClickTimer);
    const node = nodeFromEvent(e);
    if (!node) {
      unpinFocus();
      return;
    }
    if (e.detail > 1) return; // để dblclick xử lý
    const id = node.dataset.id;
    nodeClickTimer = setTimeout(() => activateNode(id), 240);
  });

  dom.svg.addEventListener("dblclick", (e) => {
    clearTimeout(nodeClickTimer);
    const node = nodeFromEvent(e);
    if (!node) return;
    const id = node.dataset.id;
    if (id === state.center) return;
    setCenter(id, { mode: "navigate" });
  });

  // Chuột phải: menu ngữ cảnh cho node / nền sơ đồ.
  dom.svg.addEventListener("contextmenu", (e) => {
    if (!state.data) return;
    e.preventDefault();
    const node = nodeFromEvent(e);
    if (node) openContextMenu(node.dataset.id, e.clientX, e.clientY);
    else openViewContextMenu(e.clientX, e.clientY);
  });

  // Đóng menu khi bấm ra ngoài, cuộn/zoom hoặc đổi kích thước.
  document.addEventListener("pointerdown", (e) => {
    if (!contextMenu || contextMenu.hidden) return;
    if (!contextMenu.contains(e.target)) closeContextMenu();
  });
  window.addEventListener("wheel", closeContextMenu, {
    capture: true,
    passive: true,
  });
  window.addEventListener("resize", closeContextMenu);
}

function buildJlptChips() {
  dom.jlptFilters.replaceChildren();
  for (const level of JLPT_LEVELS) {
    const chip = document.createElement("button");
    chip.className = `jlpt-chip${state.jlpt.has(level) ? " active" : ""}`;
    chip.style.setProperty("--jlpt", jlptColor(level));
    chip.dataset.jlpt = level;
    chip.innerHTML = `<span class="check">✓</span>${level}`;
    chip.addEventListener("click", () => {
      if (state.jlpt.has(level)) state.jlpt.delete(level);
      else state.jlpt.add(level);
      chip.classList.toggle("active", state.jlpt.has(level));
      scheduleSaveUI();
      if (state.center) renderCurrent({ animate: false, fit: true, push: false });
    });
    dom.jlptFilters.appendChild(chip);
  }
}

// =============================================================
// List modal: danh sách kanji theo cấp, có search
// =============================================================

const MAX_LIST = 800;

function buildListLevelChips() {
  dom.listLevels.replaceChildren();
  for (const level of LIST_LEVELS) {
    const chip = document.createElement("button");
    chip.className = `jlpt-chip${state.listLevels.has(level) ? " active" : ""}`;
    chip.style.setProperty("--jlpt", jlptColor(level));
    chip.dataset.jlpt = level;
    chip.innerHTML = `<span class="check">✓</span>${level}`;
    chip.addEventListener("click", () => {
      if (state.listLevels.has(level)) state.listLevels.delete(level);
      else state.listLevels.add(level);
      chip.classList.toggle("active", state.listLevels.has(level));
      renderList();
    });
    dom.listLevels.appendChild(chip);
  }
}

function openList() {
  dom.listModal.hidden = false;
  buildListLevelChips();
  dom.listFav.classList.toggle("active", state.listFavOnly);
  dom.listLearned.classList.toggle("active", state.listLearnedOnly);
  renderList();
  dom.listSearch.focus();
}

function closeList() {
  dom.listModal.hidden = true;
  dom.listSearch.value = "";
}

function closeTriple() {
  if (!tripleTab.isOpen()) return;
  tripleTab.close();
  state.tripleOpen = false;
  syncTripleRail();
  scheduleSaveUI();
}

async function openTriple(options = {}) {
  await tripleTab.open(options);
  state.tripleOpen = tripleTab.isOpen();
  syncTripleRail();
  scheduleSaveUI();
}

async function openTripleFor(id) {
  await tripleTab.openFor(id);
  state.tripleOpen = tripleTab.isOpen();
  syncTripleRail();
  scheduleSaveUI();
}

function syncTripleRail() {
  const open = tripleTab.isOpen();
  dom.rightRail.classList.toggle("has-triple", open);
  dom.tripleBtn.classList.toggle("active", open);
}

function renderList() {
  if (!state.data) return;

  const q = dom.listSearch.value.trim();
  const base = q ? searchKanji(q, state.data, state.data.list.length) : state.data.list;

  const groups = new Map(LIST_LEVELS.map((l) => [l, []]));
  let total = 0;
  for (const entry of base) {
    if (!state.listLevels.has(entry.jlpt)) continue;
    if (state.listFavOnly && !state.favorites.has(entry.character)) continue;
    if (state.listLearnedOnly && !state.learned.has(entry.character)) continue;
    const bucket = groups.get(entry.jlpt);
    if (!bucket) continue;
    bucket.push(entry);
    total++;
  }

  let shown = 0;
  let html = "";
  for (const level of LIST_LEVELS) {
    const items = groups.get(level);
    if (!items.length || shown >= MAX_LIST) continue;
    html += `<div class="list-group-title">${level} · ${items.length}</div><div class="list-grid">`;
    for (const entry of items) {
      if (shown >= MAX_LIST) break;
      const meaning = (entry.meanings_vi || []).slice(0, 2).join(", ");
      const learned = state.learned.has(entry.character);
      const fav = state.favorites.has(entry.character);
      html += `
        <button class="list-item${learned ? " learned" : ""}" data-id="${entry.character}">
          <span class="li-char" style="--jlpt:${learned ? "#8aa0b8" : jlptColor(entry.jlpt)}">${entry.character}</span>
          <span class="li-meta">
            <span class="li-name">${entry.chosen_name || "—"}${fav ? ' <span class="li-fav">★</span>' : ""}</span>
            <span class="li-meaning">${meaning || "—"}</span>
          </span>
        </button>`;
      shown++;
    }
    html += `</div>`;
  }

  if (!shown) {
    dom.listBody.innerHTML = `<div class="list-empty">Không tìm thấy Hán tự phù hợp.</div>`;
    return;
  }

  const note =
    total > shown
      ? `Hiển thị ${shown} / ${total} — lọc thêm bằng cấp độ.`
      : `${total} Hán tự`;
  dom.listBody.innerHTML = `<div class="list-count">${note}</div>${html}`;
}

function createFromSearch() {
  const q = dom.search.value.trim();
  if (!q) return;
  if (state.data.kanji[q]) {
    selectKanji(q);
    return;
  }
  const results = searchKanji(q, state.data, 1);
  if (results.length) selectKanji(results[0].character);
}

function selectKanji(id) {
  hideSuggestions();
  dom.search.value = id;
  dom.clearSearch.hidden = false;
  setCenter(id, { mode: "reset" });
}

// =============================================================
// Context menu (chuột phải trên node / nền sơ đồ / thẻ 1→3)
// =============================================================

function ensureContextMenu() {
  if (contextMenu) return contextMenu;
  contextMenu = document.createElement("div");
  contextMenu.className = "context-menu";
  contextMenu.hidden = true;
  document.body.appendChild(contextMenu);
  return contextMenu;
}

function closeContextMenu() {
  if (!contextMenu || contextMenu.hidden) return;
  contextMenu.hidden = true;
  contextMenu.replaceChildren();
}

function menuItemEl({ label, hint, check, disabled, action }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ctx-item";
  btn.disabled = Boolean(disabled);

  const checkEl = document.createElement("span");
  checkEl.className = "ctx-check";
  checkEl.textContent = check ? "✓" : "";

  const labelEl = document.createElement("span");
  labelEl.className = "ctx-label";
  labelEl.textContent = label;

  btn.append(checkEl, labelEl);

  if (hint) {
    const hintEl = document.createElement("span");
    hintEl.className = "ctx-hint";
    hintEl.textContent = hint;
    btn.appendChild(hintEl);
  }

  if (!disabled) {
    btn.addEventListener("click", () => {
      closeContextMenu();
      if (action) action();
    });
  }
  return btn;
}

function showMenu(headerEl, items, x, y) {
  closeContextMenu();
  const menu = ensureContextMenu();

  if (headerEl) menu.appendChild(headerEl);
  for (const item of items) {
    if (item.sep) {
      const sep = document.createElement("div");
      sep.className = "ctx-sep";
      menu.appendChild(sep);
    } else {
      menu.appendChild(menuItemEl(item));
    }
  }

  // Đo rồi kẹp trong viewport để menu không tràn mép.
  menu.style.visibility = "hidden";
  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  const margin = 8;
  let left = x;
  let top = y;
  if (left + rect.width + margin > window.innerWidth) {
    left = Math.max(margin, x - rect.width);
  }
  if (top + rect.height + margin > window.innerHeight) {
    top = Math.max(margin, y - rect.height);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.visibility = "";
}

function charHeader(entry) {
  const lv = state.data.level[entry.character]?.level;

  const head = document.createElement("div");
  head.className = "ctx-head";

  const chEl = document.createElement("span");
  chEl.className = "ctx-char";
  chEl.style.setProperty("--jlpt", jlptColor(entry.jlpt));
  chEl.textContent = entry.character;

  const meta = document.createElement("span");
  meta.className = "ctx-meta";

  const name = document.createElement("b");
  name.textContent = `${entry.chosen_name || "—"}${
    entry.jlpt ? ` · ${entry.jlpt}` : ""
  }${lv ? ` · Cấp ${lv}` : ""}`;

  const meaning = document.createElement("span");
  meaning.textContent = (entry.meanings_vi || []).slice(0, 2).join(", ") || "—";

  meta.append(name, meaning);
  head.append(chEl, meta);
  return head;
}

function openContextMenu(id, x, y) {
  const entry = state.data.kanji[id];
  if (!entry) return;

  const items = [
    {
      label: "Phân tích — Học 1 được 3",
      hint: "A + B = C",
      disabled: !tripleTab.canAnalyze(id),
      action: () => openTripleFor(id),
    },
    { sep: true },
    {
      label: "Đặt làm trung tâm",
      disabled: id === state.center,
      action: () => setCenter(id, { mode: "reset" }),
    },
    {
      label: state.learned.has(id) ? "Bỏ đánh dấu đã nhớ" : "Đánh dấu đã nhớ",
      check: state.learned.has(id),
      action: () => toggleMark("learned", id),
    },
    {
      label: state.favorites.has(id) ? "Bỏ yêu thích" : "Yêu thích",
      check: state.favorites.has(id),
      action: () => toggleMark("favorites", id),
    },
    ...(id === state.center
      ? []
      : [
          {
            label: state.hidden.has(id) ? "Hiện node" : "Ẩn node",
            check: state.hidden.has(id),
            action: () => toggleHidden(id),
          },
        ]),
    { sep: true },
    { label: "Sao chép liên kết", action: () => copyKanjiLink(id) },
  ];

  showMenu(charHeader(entry), items, x, y);
}

function openViewContextMenu(x, y) {
  if (!state.data) return;
  const items = [
    {
      label: "Phân tích chữ trung tâm",
      hint: state.center || "",
      action: () => openTripleFor(state.center),
    },
    { sep: true },
    { label: "Danh sách Kanji", action: openList },
    { label: "Lịch sử", action: openHistoryMenu },
    { label: "Vừa vặn màn hình", action: fitToContent },
  ];
  showMenu(null, items, x, y);
}

function copyKanjiLink(id) {
  const url = `${location.origin}${location.pathname}?kanji=${encodeURIComponent(id)}`;
  navigator.clipboard?.writeText(url);
}

// =============================================================
// Handwriting
// =============================================================

function setupHandwriting() {
  pad = createHandwritingPad({
    els: {
      panel: dom.hwPanel,
      canvas: dom.hwCanvas,
      hint: dom.hwHint,
      engine: dom.hwEngine,
      undoBtn: dom.hwUndo,
      clearBtn: dom.hwClear,
      recognizeBtn: dom.hwRecognize,
      onlineBtn: dom.hwOnline,
      results: dom.hwResults,
      status: dom.hwStatus,
    },
    onResults: renderHandwritingResults,
  });

  dom.handwritingBtn.addEventListener("click", () => {
    if (!pad) return;
    if (pad.isOpen()) closeHandwriting();
    else openHandwriting();
  });
  dom.hwClose.addEventListener("click", closeHandwriting);
}

function openHandwriting() {
  hideSuggestions();
  dom.handwritingBtn.classList.add("active");
  dom.handwritingBtn.setAttribute("aria-expanded", "true");
  pad.open();
}

function closeHandwriting() {
  if (!pad || !pad.isOpen()) return;
  pad.close();
  dom.handwritingBtn.classList.remove("active");
  dom.handwritingBtn.setAttribute("aria-expanded", "false");
}

function renderHandwritingResults(candidates, source) {
  const list = [];
  const seen = new Set();
  for (const ch of candidates) {
    if (typeof ch !== "string" || !ch || seen.has(ch)) continue;
    seen.add(ch);
    list.push(ch);
    if (list.length === 5) break;
  }

  dom.hwResults.replaceChildren();
  if (!list.length) {
    dom.hwResults.hidden = true;
    return;
  }

  let known = 0;
  for (const ch of list) {
    const entry = state.data.kanji[ch];
    if (entry) known++;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = entry ? "hw-result" : "hw-result unknown";
    btn.disabled = !entry;
    btn.title = entry
      ? `${entry.chosen_name || ch}${entry.jlpt ? ` · ${entry.jlpt}` : ""}`
      : `${ch} chưa có trong bộ dữ liệu`;

    const charEl = document.createElement("span");
    charEl.className = "hw-result-char";
    charEl.style.setProperty("--jlpt", entry ? jlptColor(entry.jlpt) : "#8aa0b8");
    charEl.textContent = ch;

    const nameEl = document.createElement("span");
    nameEl.className = "hw-result-name";
    nameEl.textContent = entry ? entry.chosen_name || "—" : "chưa có";

    btn.append(charEl, nameEl);
    if (entry) {
      btn.addEventListener("click", () => {
        closeHandwriting();
        selectKanji(ch);
        dom.search.focus();
      });
    }
    dom.hwResults.appendChild(btn);
  }

  dom.hwResults.hidden = false;
  dom.hwEngine.textContent = source === "online" ? "Google" : "Offline";
  dom.hwStatus.textContent = `${source === "online" ? "Google" : "Offline"} · ${list.length} gợi ý${
    known < list.length ? ` (${known} có trong dữ liệu)` : ""
  }`;
}

// =============================================================
// Suggestions
// =============================================================

function showSuggestions(query) {
  const q = query.trim();
  if (!q) {
    hideSuggestions();
    return;
  }

  const results = searchKanji(q, state.data, 8);
  dom.suggestions.replaceChildren();

  if (!results.length) {
    const empty = document.createElement("li");
    empty.className = "sug-empty";
    empty.textContent = "Không tìm thấy";
    dom.suggestions.appendChild(empty);
  } else {
    for (const entry of results) {
      const vi = entry.meanings_vi || [];
      const lv = state.data.level[entry.character]?.level;

      const li = document.createElement("li");
      li.dataset.id = entry.character;
      li.innerHTML = `
        <span class="sug-char" style="--jlpt:${jlptColor(entry.jlpt)}">${entry.character}</span>
        <span class="sug-meta">
          <span class="sug-reading">${entry.chosen_name || "—"}${entry.jlpt ? ` · ${entry.jlpt}` : ""}${lv ? ` · Cấp ${lv}` : ""}</span>
          <span class="sug-meaning">${vi.join(", ")}</span>
        </span>
      `;
      li.addEventListener("click", () => selectKanji(entry.character));
      dom.suggestions.appendChild(li);
    }
  }

  dom.suggestions.hidden = false;
}

function setActiveSuggestion(items, index) {
  items.forEach((li, i) => li.classList.toggle("active", i === index));
  items[index]?.scrollIntoView({ block: "nearest" });
}

function hideSuggestions() {
  dom.suggestions.hidden = true;
}

// =============================================================
// Misc
// =============================================================

const LAYOUT_LABELS = {
  radial: "Hướng tâm",
  "radial-compact": "Hướng tâm gọn",
  grid: "Lưới",
};

function renderStatus(graph, layout) {
  const count = graph.nodes.length;
  const edges = graph.edges.length;
  const levels = graph.levels && graph.levels.length ? graph.levels.join("→") : "—";
  const jlpt = JLPT_LEVELS.filter((l) => state.jlpt.has(l)).join(" ") || "—";
  const mode = layout ? LAYOUT_LABELS[layout.mode] || layout.mode : "—";
  dom.status.textContent = `${count} Hán tự · ${edges} quan hệ · Cấp ${levels} · ${jlpt} · ${mode}`;
}

function updateURL(id) {
  const url = `?kanji=${encodeURIComponent(id)}`;
  if (location.search !== url) history.pushState({ kanji: id }, "", url);
}

function showEmpty(message) {
  dom.emptyState.hidden = false;
  if (message) {
    dom.emptyState.innerHTML = `<p>${message}</p>`;
  }
}

function hideEmpty() {
  dom.emptyState.hidden = true;
}

function initTheme() {
  const saved = localStorage.getItem("kanji-theme");
  document.documentElement.dataset.theme = saved || "dark";
  dom.themeBtn.textContent =
    document.documentElement.dataset.theme === "dark" ? "☀" : "🌙";
}

function toggleTheme() {
  if (pad && pad.isOpen()) closeHandwriting();
  const dark = document.documentElement.dataset.theme === "dark";
  const next = dark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("kanji-theme", next);
  dom.themeBtn.textContent = next === "dark" ? "☀" : "🌙";
  scheduleSaveUI();
}

function wireKeyboard() {
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    const typing = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";

    if (e.key === "/" && !typing) {
      e.preventDefault();
      dom.search.focus();
    } else if (e.key === "Escape") {
      if (contextMenu && !contextMenu.hidden) {
        closeContextMenu();
        return;
      }
      if (pad && pad.isOpen()) {
        closeHandwriting();
        return;
      }
      if (!dom.listModal.hidden) {
        closeList();
        return;
      }
      hideSuggestions();
      hideTooltip();
      unpinFocus();
      if (typing) dom.search.blur();
    } else if ((e.key === "+" || e.key === "=") && !typing) {
      viewport.zoomBy(1.18);
    } else if ((e.key === "-" || e.key === "_") && !typing) {
      viewport.zoomBy(1 / 1.18);
    } else if (e.key.toLowerCase() === "r" && !typing) {
      fitToContent();
    }
  });
}
