// triple.js — tab "Học 1 được 3": tách 1 chữ Hán thành 2 phần,
// học đồng thời 3 chữ (2 phần + chữ ghép) kèm truyện ghi nhớ.
//
// Nguồn dữ liệu:
// - data/final/kanji.json : components (bóc nhỏ thành phần tối thiểu)
// - data/final/stories.json : truyện do người dùng viết (parts tùy chọn)

const MAX_SUG = 8;
const MAX_SAMPLES = 10;

// -------------------------------------------------------------
// Graph liên kết dựng từ truyện (hàm thuần — test/render được)
// -------------------------------------------------------------

function esc(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function wrapSvgLines(text, perLine, maxLines) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const all = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > perLine && line) {
      all.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) all.push(line);

  let truncated = false;
  if (all.length > maxLines) {
    all.length = maxLines;
    truncated = true;
  }
  if (truncated && all.length) all[all.length - 1] += "…";
  return all;
}

export function buildStoryGraphSvg({
  composite,
  kanji,
  colorOf,
  decompose,
  beatsOf,
  maxLayers = 4,
}) {
  const info = (ch) => kanji[ch] || { character: ch };
  const color = (ch) => colorOf(info(ch).jlpt);
  const truncate = (text, n) => {
    const s = String(text || "");
    return s.length > n ? `${s.slice(0, n - 1)}…` : s;
  };

  // Cây tách chữ: tối đa maxLayers lớp; quá giới hạn thì dừng và dùng
  // chữ đó như một kanji có nghĩa (hiển thị nghĩa dưới node).
  const root = { ch: composite, depth: 1, children: [] };
  const grow = (node, path) => {
    if (node.depth >= maxLayers) return;
    const pair = decompose(node.ch);
    if (!pair) return;
    for (const part of pair) {
      if (path.has(part)) continue;
      const child = { ch: part, depth: node.depth + 1, children: [] };
      node.children.push(child);
      grow(child, new Set([...path, part]));
    }
  };
  if (!decompose(composite)) return "";
  grow(root, new Set([composite]));

  const rootBeats = (beatsOf(composite) || []).filter((b) => b && b.text);
  if (!rootBeats.length) return "";

  // Bố cục: lá xếp cột dọc, node cha nằm giữa các con; cột theo độ sâu.
  let leafY = 80;
  (function assignY(node) {
    if (!node.children.length) {
      node.y = leafY;
      leafY += 100;
      return node.y;
    }
    const ys = node.children.map(assignY);
    node.y = ys.reduce((a, b) => a + b, 0) / ys.length;
    return node.y;
  })(root);

  const depthOf = (node) =>
    node.children.length ? 1 + Math.max(...node.children.map(depthOf)) : 1;
  const treeDepth = depthOf(root);
  const span = (treeDepth - 1) * 175 + 68;
  const offsetX = Math.max(40, (760 - span) / 2);
  const colX = (depth) => offsetX + (treeDepth - depth) * 175 + 34;
  const radius = (node) => (node.depth === 1 ? 34 : 30);

  const block = (lines, x, y, fill) =>
    lines.length
      ? `<text class="t-g-label" x="${x}" y="${y}" text-anchor="middle" font-size="10.5" fill="${fill}">${lines
          .map(
            (line, i) =>
              `<tspan x="${x}" dy="${i === 0 ? 0 : 12.5}">${esc(line)}</tspan>`
          )
          .join("")}</text>`
      : "";

  const edges = [];
  const labels = [];
  const labelBoxes = [];
  const nodes = [];

  (function draw(node) {
    const x = colX(node.depth);

    if (node.children.length) {
      const beats = (beatsOf(node.ch) || []).filter((b) => b && b.text);
      node.children.forEach((child, index) => {
        const cx = colX(child.depth);
        const dx = x - cx;
        const dy = node.y - child.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const from = {
          x: cx + ux * radius(child),
          y: child.y + uy * radius(child),
        };
        const to = {
          x: x - ux * radius(node),
          y: node.y - uy * radius(node),
        };

        edges.push(
          `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="var(--edge-strong)" stroke-width="1.8" marker-end="url(#t-graph-arrow)"/>`
        );

        const ref = index === 0 ? "part1" : "part2";
        const texts = beats.filter((b) => b.ref === ref).map((b) => b.text);
        if (texts.length) {
          const lines = wrapSvgLines(texts.join(" "), 15, 3);
          const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
          const up = index === 0;
          const y0 = up
            ? mid.y - 22 - (lines.length - 1) * 12.5
            : mid.y + 24;
          labels.push(block(lines, mid.x, y0, color(child.ch)));
          labelBoxes.push({
            x: mid.x,
            bottom: y0 + (lines.length - 1) * 12.5,
            width: Math.max(...lines.map((line) => line.length)) * 5.4,
          });
        }

        draw(child);
      });
    }

    const entry = info(node.ch);
    nodes.push(`
      <g class="t-g-node" transform="translate(${x} ${node.y})">
        <title>${esc(
          `${node.ch} · ${entry.chosen_name || ""}${
            entry.meanings_vi && entry.meanings_vi.length
              ? " · " + entry.meanings_vi.join(", ")
              : ""
          }`
        )}</title>
        <circle r="${radius(node)}" fill="var(--bg-elev)" stroke="${color(
      node.ch
    )}" stroke-width="2.5"/>
        <text y="-5" text-anchor="middle" dominant-baseline="central" font-size="${
          node.depth === 1 ? 22 : 19
        }" font-weight="600" fill="${color(node.ch)}">${esc(node.ch)}</text>
        <text y="15" text-anchor="middle" font-size="8.5" fill="var(--text-muted)">${esc(
          entry.chosen_name || ""
        )}</text>
      </g>
      <text class="t-g-meaning" x="${x}" y="${
      node.y + radius(node) + 14
    }" text-anchor="middle" font-size="8.5" fill="var(--text-muted)">${esc(
      truncate((entry.meanings_vi || [])[0] || "", 16)
    )}</text>`);
  })(root);

  // Kết quả hiển thị đầy đủ (không cắt "…"), xuống dòng gọn trong cột phải.
  const resultLines = wrapSvgLines(
    rootBeats
      .filter((b) => b.ref === "result")
      .map((b) => b.text)
      .join(" "),
    26,
    10
  );

  // Kết quả đặt dưới node gốc, nhưng tránh đè lên nhãn cạnh gần cột phải.
  const resultX = colX(1);
  let resultY = root.y + radius(root) + 34;
  if (resultLines.length) {
    const resultWidth = Math.max(...resultLines.map((line) => line.length)) * 5.4;
    for (const box of labelBoxes) {
      const halfGap = (resultWidth + box.width) / 2;
      if (Math.abs(box.x - resultX) < halfGap) {
        resultY = Math.max(resultY, box.bottom + 16);
      }
    }
  }
  const resultText = resultLines.length
    ? block(resultLines, resultX, resultY, "var(--text-muted)")
    : "";

  const height = Math.max(
    leafY + 10,
    resultLines.length
      ? resultY + (resultLines.length - 1) * 12.5 + 16
      : 0,
    300
  );

  return `
    <div class="t-graph">
      <div class="t-graph-title">Liên kết từ truyện <span>cạnh nối = nhịp truyện · tối đa 4 lớp</span></div>
      <svg class="t-graph-svg" viewBox="0 0 760 ${height}" role="img" aria-label="Sơ đồ liên kết dựng từ truyện">
        <defs>
          <marker id="t-graph-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--edge-strong)"/>
          </marker>
        </defs>
        ${edges.join("")}
        ${labels.join("")}
        ${nodes.join("")}
        ${resultText}
      </svg>
    </div>`;
}

export function createTripleTab(deps) {
  const el = deps.els;

  const tab = {
    open,
    openFor,
    follow,
    close,
    isOpen,
    canAnalyze,
    preload,
    refreshMarks,
  };

  let stories = null; // cache truyện từ /data/stories.json
  let byComponent = null; // index: thành phần -> các chữ chứa nó
  let pool = null; // các chữ tách được đúng 2 phần
  let current = null; // chữ đang phân tích
  let editing = false; // đang sửa truyện?
  let expanded = false; // đoạn văn đang mở rộng? (mặc định thu gọn)
  let formulaExpanded = false; // khối công thức đang mở rộng? (mặc định thu gọn)

  // -------------------------------------------------------------
  // Phân tích: tách chữ thành đúng 2 phần kanji
  // -------------------------------------------------------------

  function ensureIndexes() {
    if (byComponent) return;
    byComponent = new Map();
    for (const entry of deps.getData().list) {
      for (const c of new Set(entry.components || [])) {
        if (!byComponent.has(c)) byComponent.set(c, []);
        byComponent.get(c).push(entry);
      }
    }
  }

  function countMap(arr) {
    const m = new Map();
    for (const x of arr) m.set(x, (m.get(x) || 0) + 1);
    return m;
  }

  function subsetOf(small, big) {
    for (const [k, v] of small) {
      if ((big.get(k) || 0) < v) return false;
    }
    return true;
  }

  // Tìm cặp 2 chữ kanji phủ kín đúng danh sách components của `ch`.
  // Ưu tiên cặp ghép được nhiều nét nhất (phần to, có nghĩa) —
  // ví dụ 貼 = 貝 + 占 thay vì 貝 + 卜 + 口.
  function findPair(ch) {
    ensureIndexes();
    const entry = deps.getData().kanji[ch];
    if (!entry) return null;

    const flat = entry.components || [];
    if (flat.length < 2) return null;
    const flatMap = countMap(flat);

    const cand = new Map();
    for (const c of flat) {
      for (const e of byComponent.get(c) || []) {
        if (e.character === ch) continue;
        const comps = e.components || [];
        if (!comps.length) continue;
        if (subsetOf(countMap(comps), flatMap)) cand.set(e.character, e);
      }
    }

    const chars = [...cand.keys()];
    let best = null;
    let bestScore = -1;

    for (let i = 0; i < chars.length; i++) {
      for (let j = i; j < chars.length; j++) {
        const a = cand.get(chars[i]);
        const b = cand.get(chars[j]);

        const rest = new Map(flatMap);
        for (const x of a.components) rest.set(x, rest.get(x) - 1);
        for (const x of b.components) rest.set(x, rest.get(x) - 1);

        let covered = true;
        for (const v of rest.values()) {
          if (v !== 0) {
            covered = false;
            break;
          }
        }
        if (!covered) continue;

        // Cặp phủ kín: ưu tiên phần ghép được nhiều nét hơn.
        const score = a.components.length + b.components.length;
        if (score > bestScore) {
          bestScore = score;
          best = [a.character, b.character];
        }
      }
    }

    return best;
  }

  function ensurePool() {
    if (pool) return;
    pool = [];
    for (const entry of deps.getData().list) {
      const pair = findPair(entry.character);
      if (pair) pool.push(entry.character);
    }
  }

  // Kết quả phân tích đầy đủ cho 1 chữ.
  function validStoryParts(ch) {
    const saved = stories && stories[ch];
    if (
      saved &&
      Array.isArray(saved.parts) &&
      saved.parts.length === 2 &&
      saved.parts.every((p) => deps.getData().kanji[p])
    ) {
      return saved.parts.slice();
    }
    return null;
  }

  // Kiểu tách ưu tiên: parts do người dùng đặt trong truyện, sau đó thuật toán.
  function storyPartsOf(ch) {
    return validStoryParts(ch) || findPair(ch);
  }

  function storyBeatsOf(ch) {
    const saved = stories && stories[ch];
    const pair = storyPartsOf(ch);
    if (!pair) return [];

    const story = saved && typeof saved.story === "string" ? saved.story : "";
    const stored = saved && Array.isArray(saved.beats) ? saved.beats : null;
    if (stored && stored.length) {
      return stored
        .filter((b) => b && typeof b.text === "string" && b.text.trim())
        .map((b) => ({
          ref: ["part1", "part2", "result"].includes(b.ref) ? b.ref : "result",
          text: b.text.trim(),
        }));
    }
    return autoBeats(story, pair);
  }

  function analyze(ch) {
    if (!ch) return null;
    const entry = deps.getData().kanji[ch];
    if (!entry) return null;

    const pair = storyPartsOf(ch);
    const saved = stories && stories[ch];
    const story = saved && typeof saved.story === "string" ? saved.story : "";

    if (!pair) return { entry, pair: null, story, beats: [] };
    return { entry, pair, story, beats: storyBeatsOf(ch) };
  }

  // -------------------------------------------------------------
  // Beats: tách đoạn văn thành các nhịp gắn với 3 chữ
  // -------------------------------------------------------------

  function splitStory(text) {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    if (!s) return [];

    const out = [];
    let buf = "";
    let depth = 0;

    for (let i = 0; i < s.length; i++) {
      const ch = s[i];

      if (ch === "(" || ch === "（") depth++;
      else if (ch === ")" || ch === "）") depth = Math.max(0, depth - 1);

      if (depth === 0 && (ch === "=" && s[i + 1] === ">")) {
        out.push(buf);
        buf = "";
        i++; // bỏ ">"
        continue;
      }

      const isSep = ch === "." || ch === "!" || ch === "?" || ch === ";" || ch === ",";
      if (depth === 0 && isSep) {
        out.push(buf);
        buf = "";
        continue;
      }

      buf += ch;
    }
    if (buf) out.push(buf);

    return out.map((x) => x.trim()).filter((x) => x.length > 0);
  }

  // Gán nhịp vào phần 1 / phần 2 / kết quả dựa trên chữ xuất hiện trong nhịp.
  function guessRef(text, pair) {
    if (!pair || pair.length !== 2) return "result";
    const [a, b] = pair;
    const hasA = text.includes(a);
    const hasB = text.includes(b);
    if (hasA && !hasB) return "part1";
    if (hasB && !hasA) return "part2";
    if (!hasA && !hasB) return "result";
    return text.indexOf(a) <= text.indexOf(b) ? "part1" : "part2";
  }

  function autoBeats(text, pair) {
    return splitStory(text).map((chunk) => ({
      ref: guessRef(chunk, pair),
      text: chunk,
    }));
  }

  // -------------------------------------------------------------
  // Truyện: tải / lưu / xóa
  // -------------------------------------------------------------

  async function ensureStories() {
    if (stories) return stories;
    try {
      const res = await fetch("/data/stories.json");
      const data = res.ok ? await res.json() : {};
      stories = data && typeof data === "object" ? data : {};
    } catch (_) {
      stories = {};
    }
    return stories;
  }

  async function saveStory(text, beats = []) {
    if (!current) return;
    const body = { character: current, story: text.trim(), beats };
    const pair = analyze(current);
    if (pair && pair.pair) body.parts = pair.pair;

    try {
      const res = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("save failed");
      const data = await res.json();
      stories = data.stories || {};
      editing = false;
      setStatus(text.trim() ? `Đã lưu truyện cho ${current}.` : `Đã xóa truyện của ${current}.`);
      render();
    } catch (_) {
      setStatus("Không lưu được truyện (server chưa chạy?).");
    }
  }

  async function deleteStory() {
    if (!current) return;
    try {
      const res = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ character: current, story: "" }),
      });
      if (!res.ok) throw new Error("delete failed");
      const data = await res.json();
      stories = data.stories || {};
      editing = false;
      setStatus(`Đã xóa truyện của ${current}.`);
      render();
    } catch (_) {
      setStatus("Không xóa được truyện.");
    }
  }

  // -------------------------------------------------------------
  // Render
  // -------------------------------------------------------------

  function cardHtml(ch, kind) {
    const entry = deps.getData().kanji[ch] || { character: ch };
    const learned = deps.isLearned(ch);
    const color = learned ? "#8aa0b8" : deps.jlptColor(entry.jlpt);
    const meanings = (entry.meanings_vi || []).slice(0, 2).join(", ");
    return `
      <div class="t-card${kind ? ` is-${kind}` : ""}${learned ? " learned" : ""}">
        <button class="t-char" style="--jlpt:${color}" data-ch="${ch}" title="Mở sơ đồ chữ ${ch}">${ch}</button>
        <div class="t-name">
          ${entry.chosen_name || "—"}
          ${entry.jlpt ? `<span class="detail-badge" style="--jlpt:${color}">${entry.jlpt}</span>` : ""}
        </div>
        <div class="t-meaning">${meanings || "—"}</div>
        <button class="t-learned${learned ? " is-on" : ""}" data-learned="${ch}" title="Đánh dấu đã nhớ">
          ✓ Đã nhớ
        </button>
      </div>`;
  }

  function renderFormula(result) {
    const box = el.formula;
    if (!result.pair) {
      box.innerHTML = `
        <div class="tf-cards">
          <div class="t-card is-result">
            <button class="t-char" style="--jlpt:${deps.jlptColor(result.entry.jlpt)}">${result.entry.character}</button>
            <div class="t-name">${result.entry.chosen_name || "—"}</div>
            <div class="t-meaning">Chưa tách được đúng 2 phần theo dữ liệu hiện có.</div>
          </div>
        </div>`;
      return;
    }

    const [a, b] = result.pair;
    const composite = result.entry.character;
    const info = (ch) => deps.getData().kanji[ch] || { character: ch };
    const color = (ch) => deps.jlptColor(info(ch).jlpt);

    // Tóm tắt gọn luôn hiển thị; bấm để mở rộng ra 3 thẻ đầy đủ.
    box.innerHTML = `
      <div class="tf-head">
        <div class="tf-summary">
          <span class="tf-char" style="--jlpt:${color(a)}">${a}</span>
          <span class="tf-op">+</span>
          <span class="tf-char" style="--jlpt:${color(b)}">${b}</span>
          <span class="tf-op">=</span>
          <span class="tf-char is-result" style="--jlpt:${color(composite)}">${composite}</span>
          <span class="tf-name">${escapeHtml(result.entry.chosen_name || "")}</span>
        </div>
        <button class="ghost-btn tf-toggle" data-action="toggle-formula">${
          formulaExpanded ? "Thu gọn" : "Mở rộng"
        }</button>
      </div>
      ${
        formulaExpanded
          ? `<div class="tf-cards">
              ${cardHtml(a)}
              <span class="t-op">+</span>
              ${cardHtml(b)}
              <span class="t-op">=</span>
              ${cardHtml(composite, "result")}
            </div>`
          : ""
      }`;
  }

  // Graph liên kết dựng từ story: tối đa 4 lớp, nhãn cạnh là các nhịp truyện.
  function storyGraphHtml(result) {
    return buildStoryGraphSvg({
      composite: result.entry.character,
      kanji: deps.getData().kanji,
      colorOf: deps.jlptColor,
      decompose: (ch) => storyPartsOf(ch),
      beatsOf: (ch) => storyBeatsOf(ch),
    });
  }

  function beatOptions(ref, pair, composite) {
    const defs = [
      ["part1", pair ? pair[0] : composite],
      ["part2", pair ? pair[1] : composite],
      ["result", composite],
    ];
    return defs
      .map(([key, ch]) => {
        const info = deps.getData().kanji[ch] || { character: ch };
        return `<option value="${key}"${ref === key ? " selected" : ""}>${ch} · ${escapeHtml(
          info.chosen_name || "?"
        )}</option>`;
      })
      .join("");
  }

  function beatRowHtml(beat, pair, composite) {
    return `
      <div class="be-row">
        <select class="be-ref">${beatOptions(beat.ref, pair, composite)}</select>
        <input class="be-text" type="text" value="${escapeHtml(beat.text || "")}" placeholder="Nhịp truyện…" />
        <button class="be-del" type="button" data-action="del-beat" title="Xóa nhịp">×</button>
      </div>`;
  }

  function renderStory(result) {
    const box = el.story;
    const hasStory = Boolean(result.story);
    const composite = result.entry.character;

    // Chế độ soạn: đoạn văn + danh sách nhịp sửa được.
    if (editing || !hasStory) {
      const beats = result.beats || [];
      box.innerHTML = `
        <div class="t-story-head">
          <h3>Truyện ghi nhớ</h3>
          <span class="t-story-hint">Ghép nghĩa 2 phần thành 1 câu chuyện để nhớ cả 3 chữ.</span>
        </div>
        <textarea class="t-story-input" rows="4" placeholder="Ví dụ: Có tiền (貝) mới chiếm (占) được…">${escapeHtml(
          result.story
        )}</textarea>
        <div class="be-head">
          <span class="be-title">Các nhịp truyện</span>
          <div class="be-actions">
            <button class="ghost-btn" data-action="add-beat">＋ Nhịp</button>
            <button class="ghost-btn" data-action="resplit">Tự tách từ đoạn văn</button>
          </div>
        </div>
        <div class="be-list">${beats
          .map((b) => beatRowHtml(b, result.pair, composite))
          .join("")}</div>
        <div class="t-story-actions">
          <button class="primary-btn" data-action="save">Lưu truyện</button>
          ${hasStory ? `<button class="ghost-btn" data-action="cancel">Hủy</button>` : ""}
        </div>`;
      const input = box.querySelector(".t-story-input");
      if (input) input.focus();
      return;
    }

    // Chế độ xem: đoạn văn thu gọn/mở rộng + graph liên kết luôn hiển thị.
    box.innerHTML = `
      <div class="t-story-head">
        <h3>Truyện ghi nhớ</h3>
        <div class="t-story-actions">
          <button class="ghost-btn" data-action="toggle-story">${
            expanded ? "Thu gọn" : "Mở rộng"
          }</button>
          <button class="ghost-btn" data-action="edit">Sửa</button>
          <button class="ghost-btn" data-action="delete">Xóa</button>
        </div>
      </div>
      ${
        expanded
          ? `<p class="t-story-text">${escapeHtml(result.story)}</p>`
          : `<p class="t-story-preview" title="${escapeHtml(result.story)}">${escapeHtml(
              result.story
            )}</p>`
      }
      ${storyGraphHtml(result)}`;
  }

  // Đọc các nhịp đang soạn trong DOM (bỏ nhịp rỗng).
  function collectBeats() {
    const rows = [...el.story.querySelectorAll(".be-row")];
    return rows
      .map((row) => ({
        ref: row.querySelector(".be-ref").value,
        text: row.querySelector(".be-text").value.trim(),
      }))
      .filter((beat) => beat.text);
  }

  function pairForCurrent() {
    const result = current ? analyze(current) : null;
    return result ? result.pair : null;
  }

  function addBeatRow() {
    const list = el.story.querySelector(".be-list");
    if (!list) return;
    const wrap = document.createElement("div");
    wrap.innerHTML = beatRowHtml(
      { ref: "result", text: "" },
      pairForCurrent(),
      current
    ).trim();
    const row = wrap.firstElementChild;
    if (!row) return;
    list.appendChild(row);
    row.querySelector(".be-text")?.focus();
  }

  function resplitBeats() {
    const textarea = el.story.querySelector(".t-story-input");
    const list = el.story.querySelector(".be-list");
    if (!textarea || !list) return;

    const pair = pairForCurrent();
    const beats = autoBeats(textarea.value, pair);
    list.innerHTML = beats
      .map((beat) => beatRowHtml(beat, pair, current))
      .join("");
    setStatus(
      beats.length
        ? `Đã tách ${beats.length} nhịp — chỉnh lại nếu cần rồi bấm Lưu truyện.`
        : "Chưa tách được nhịp nào — viết đoạn văn rồi thử lại."
    );
  }

  function renderChips() {
    const box = el.chips;
    const chars = stories ? Object.keys(stories).sort() : [];
    if (!chars.length) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;

    const samples = pickSamples(chars);
    const more = chars.length - samples.length;

    box.innerHTML =
      `<span class="t-chips-label">Các mẫu sample:</span>` +
      samples
        .map((ch) => {
          const entry = deps.getData().kanji[ch] || { character: ch };
          const isCurrent = ch === current;
          return `<button class="t-chip${isCurrent ? " is-current" : ""}" data-chip="${ch}" style="--jlpt:${deps.jlptColor(entry.jlpt)}" title="${escapeHtml(entry.chosen_name || "")}">${ch}</button>`;
        })
        .join("") +
      (more > 0
        ? `<span class="t-chip-more" title="Còn ${more} chữ đã có truyện — tìm bằng ô search hoặc chuột phải">…</span>`
        : "");
  }

  // Chỉ lấy tối đa 10 mẫu, mỗi "kiểu kết hợp" (độ sâu + cấp 2 phần) 1 đại diện.
  // Danh sách giữ thứ tự ổn định — chữ đang xem chỉ được highlight, không đổi chỗ.
  function pickSamples(chars) {
    const selected = [];
    const seen = new Set();

    const byType = new Map();
    for (const ch of chars) {
      if (seen.has(ch)) continue;
      const key = sampleTypeKey(ch);
      if (!byType.has(key)) byType.set(key, []);
      byType.get(key).push(ch);
    }

    // Mỗi vòng lấy 1 chữ cho mỗi kiểu, tới khi đủ 10.
    let added = true;
    while (added && selected.length < MAX_SAMPLES) {
      added = false;
      for (const list of byType.values()) {
        if (selected.length >= MAX_SAMPLES) break;
        while (list.length) {
          const ch = list.shift();
          if (seen.has(ch)) continue;
          selected.push(ch);
          seen.add(ch);
          added = true;
          break;
        }
      }
    }

    for (const ch of chars) {
      if (selected.length >= MAX_SAMPLES) break;
      if (!seen.has(ch)) {
        selected.push(ch);
        seen.add(ch);
      }
    }
    return selected;
  }

  // Độ sâu tách thực tế (dừng ở 4 lớp) để phân loại kiểu kết hợp.
  function decompositionDepth(ch, depth = 1, path = new Set()) {
    if (depth >= 4 || path.has(ch)) return depth;
    const pair = storyPartsOf(ch);
    if (!pair) return depth;
    const next = new Set([...path, ch]);
    return Math.max(...pair.map((p) => decompositionDepth(p, depth + 1, next)));
  }

  function sampleTypeKey(ch) {
    const pair = storyPartsOf(ch) || [];
    const levelOf = (c) => deps.getData().level[c]?.level || 0;
    const partLevels = pair
      .map(levelOf)
      .sort((a, b) => a - b)
      .join("-");
    return `${decompositionDepth(ch)}|${partLevels}`;
  }

  function render() {
    const result = current ? analyze(current) : null;
    if (!result) {
      el.formula.innerHTML = `<div class="t-empty">Chọn một chữ Hán để phân tích,<br>hoặc bấm <b>Ngẫu nhiên</b>.</div>`;
      el.story.innerHTML = "";
      el.story.hidden = true;
      renderChips();
      return;
    }

    el.story.hidden = !result.pair;
    renderFormula(result);
    if (result.pair) renderStory(result);
    renderChips();
  }

  function renderSuggestions(q) {
    const list = el.sugs;
    const query = q.trim();
    if (!query) {
      list.hidden = true;
      list.replaceChildren();
      return;
    }

    const results = deps
      .searchKanji(query, deps.getData(), 24)
      .filter((e) => findPair(e.character) || (stories && stories[e.character]))
      .slice(0, MAX_SUG);

    list.replaceChildren();
    if (!results.length) {
      const empty = document.createElement("div");
      empty.className = "t-sug-empty";
      empty.textContent = "Không tìm thấy chữ tách được 2 phần.";
      list.appendChild(empty);
    } else {
      for (const entry of results) {
        const learned = deps.isLearned(entry.character);
        const meaning = (entry.meanings_vi || []).slice(0, 2).join(", ");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "list-item";
        btn.dataset.id = entry.character;
        btn.innerHTML = `
          <span class="li-char" style="--jlpt:${learned ? "#8aa0b8" : deps.jlptColor(entry.jlpt)}">${entry.character}</span>
          <span class="li-meta">
            <span class="li-name">${entry.chosen_name || "—"}${stories && stories[entry.character] ? ' <span class="li-fav">✎</span>' : ""}</span>
            <span class="li-meaning">${meaning || "—"}</span>
          </span>`;
        btn.addEventListener("click", () => {
          el.search.value = entry.character;
          show(entry.character);
        });
        list.appendChild(btn);
      }
    }
    list.hidden = false;
  }

  // -------------------------------------------------------------
  // Hành động
  // -------------------------------------------------------------

  function show(ch) {
    current = ch;
    editing = false;
    expanded = false;
    formulaExpanded = false;
    el.sugs.hidden = true;
    setStatus("");
    render();
  }

  function randomChar() {
    ensurePool();
    const jlpt = deps.jlpt();
    let candidates = pool.filter((ch) => jlpt.has(deps.getData().kanji[ch].jlpt));
    if (!candidates.length) candidates = pool;
    if (!candidates.length) return null;

    // Ưu tiên chữ chưa nhớ để luyện thêm.
    const fresh = candidates.filter((ch) => !deps.isLearned(ch));
    const bag = fresh.length ? fresh : candidates;
    return bag[Math.floor(Math.random() * bag.length)];
  }

  function openRandom() {
    const ch = randomChar();
    if (!ch) return;
    el.search.value = ch;
    show(ch);
  }

  function refreshMarks() {
    if (isOpen()) render();
  }

  // -------------------------------------------------------------
  // Wiring
  // -------------------------------------------------------------

  function wire() {
    el.search.addEventListener("input", () => renderSuggestions(el.search.value));
    el.random.addEventListener("click", openRandom);

    el.modal.addEventListener("click", (e) => {
      if (!el.search.contains(e.target) && !el.sugs.contains(e.target)) {
        el.sugs.hidden = true;
      }
    });

    // Chuột phải trên thẻ chữ: menu ngữ cảnh của app.
    el.body.addEventListener("contextmenu", (e) => {
      const card = e.target.closest(".t-card");
      if (!card || !deps.onContextMenu) return;
      const charEl = card.querySelector(".t-char");
      const ch =
        (charEl && charEl.dataset.ch) ||
        (card.classList.contains("is-result") ? current : null);
      if (!ch) return;
      e.preventDefault();
      deps.onContextMenu(ch, e.clientX, e.clientY);
    });

    el.body.addEventListener("click", (e) => {
      const learnedBtn = e.target.closest("[data-learned]");
      if (learnedBtn) {
        deps.toggleLearned(learnedBtn.dataset.learned);
        return;
      }
      const charBtn = e.target.closest(".t-char");
      if (charBtn && charBtn.dataset.ch) {
        deps.onOpenMap(charBtn.dataset.ch);
        return;
      }
      const chip = e.target.closest("[data-chip]");
      if (chip) {
        el.search.value = chip.dataset.chip;
        show(chip.dataset.chip);
        return;
      }
      const action = e.target.closest("[data-action]");
      if (!action) return;
      if (action.dataset.action === "save") {
        const input = el.story.querySelector(".t-story-input");
        if (input) saveStory(input.value, collectBeats());
      } else if (action.dataset.action === "toggle-formula") {
        formulaExpanded = !formulaExpanded;
        const result = current ? analyze(current) : null;
        if (result) renderFormula(result);
      } else if (action.dataset.action === "toggle-story") {
        expanded = !expanded;
        render();
      } else if (action.dataset.action === "add-beat") {
        addBeatRow();
      } else if (action.dataset.action === "del-beat") {
        action.closest(".be-row")?.remove();
      } else if (action.dataset.action === "resplit") {
        resplitBeats();
      } else if (action.dataset.action === "edit") {
        editing = true;
        render();
      } else if (action.dataset.action === "cancel") {
        editing = false;
        render();
      } else if (action.dataset.action === "delete") {
        deleteStory();
      }
    });
  }

  function escapeHtml(text) {
    return String(text)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function setStatus(text) {
    el.status.textContent = text;
  }

  async function open(options = {}) {
    const focus = options.focus !== false;
    if (!deps.getData()) {
      el.modal.hidden = false;
      setStatus("Dữ liệu chưa tải xong — thử lại trong giây lát.");
      return;
    }
    el.modal.hidden = false;
    el.search.value = "";
    setStatus("");
    await ensureStories();
    editing = false;
    expanded = false;
    formulaExpanded = false;

    // Mở dock thì bám theo chữ đang xem trên sơ đồ.
    const center = deps.currentCenter();
    current = center && deps.getData().kanji[center] ? center : randomChar();

    render();
    if (focus) el.search.focus();
  }

  // Dock đang mở: đổi nội dung theo chữ vừa click trên sơ đồ.
  function follow(ch) {
    if (!isOpen() || !ch) return;
    if (!deps.getData() || !deps.getData().kanji[ch]) return;
    if (ch === current) return;
    el.sugs.hidden = true;
    setStatus("");
    editing = false;
    expanded = false;
    formulaExpanded = false;
    current = ch;
    el.search.value = "";
    render();
  }

  // Mở tab cho đúng 1 chữ (dùng từ menu chuột phải).
  async function openFor(ch) {
    if (!deps.getData() || !deps.getData().kanji[ch]) return;
    el.modal.hidden = false;
    el.search.value = ch;
    el.sugs.hidden = true;
    setStatus("");
    await ensureStories();
    editing = false;
    expanded = false;
    formulaExpanded = false;
    current = ch;
    render();
    el.search.focus();
  }

  function canAnalyze(ch) {
    return Boolean(findPair(ch)) || Boolean(stories && stories[ch]);
  }

  function preload() {
    return ensureStories();
  }

  function close() {
    el.modal.hidden = true;
    el.sugs.hidden = true;
  }

  function isOpen() {
    return !el.modal.hidden;
  }

  wire();
  return tab;
}
