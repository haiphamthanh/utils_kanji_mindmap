// triple.js — tab "Học 1 được 3": tách 1 chữ Hán thành 2 phần,
// học đồng thời 3 chữ (2 phần + chữ ghép) kèm truyện ghi nhớ.
//
// Nguồn dữ liệu:
// - data/final/kanji.json : components (bóc nhỏ thành phần tối thiểu)
// - data/final/stories.json : truyện do người dùng viết (parts tùy chọn)

const MAX_SUG = 8;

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

export function buildStoryGraphSvg({ beats, pair, composite, kanji, colorOf }) {
  if (!pair || pair.length !== 2) return "";
  const list = (beats || []).filter((b) => b && b.text);
  if (!list.length) return "";

  const [a, b] = pair;
  const info = (ch) => kanji[ch] || { character: ch };
  const color = (ch) => colorOf(info(ch).jlpt);

  const groups = { part1: [], part2: [], result: [] };
  for (const beat of list) {
    const key = groups[beat.ref] ? beat.ref : "result";
    groups[key].push(beat.text);
  }

  const p1 = { x: 120, y: 86, r: 38 };
  const p2 = { x: 120, y: 224, r: 38 };
  const res = { x: 610, y: 155, r: 42 };

  const block = (lines, x, y, fill) =>
    lines.length
      ? `<text class="t-g-label" x="${x}" y="${y}" text-anchor="middle" font-size="11.5" fill="${fill}">${lines
          .map(
            (line, i) =>
              `<tspan x="${x}" dy="${i === 0 ? 0 : 14}">${esc(line)}</tspan>`
          )
          .join("")}</text>`
      : "";

  const edge = (from, to) => {
    // Điểm cắt trên viền 2 hình tròn theo hướng nối.
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    return {
      x1: from.x + ux * from.r,
      y1: from.y + uy * from.r,
      x2: to.x - ux * to.r,
      y2: to.y - uy * to.r,
    };
  };

  const edge1 = edge(p1, res);
  const edge2 = edge(p2, res);

  const l1 = wrapSvgLines(groups.part1.join(" "), 26, 3);
  const l2 = wrapSvgLines(groups.part2.join(" "), 26, 3);
  const lr = wrapSvgLines(groups.result.join(" "), 30, 4);

  const mid1 = { x: (edge1.x1 + edge1.x2) / 2, y: (edge1.y1 + edge1.y2) / 2 };
  const mid2 = { x: (edge2.x1 + edge2.x2) / 2, y: (edge2.y1 + edge2.y2) / 2 };

  // Thứ tự kể chuyện giữa phần 1 và phần 2 (mũi tên đứt nét).
  const i1 = list.findIndex((bt) => bt.ref === "part1");
  const i2 = list.findIndex((bt) => bt.ref === "part2");
  let orderArrow = "";
  if (i1 >= 0 && i2 >= 0) {
    const downFirst = i1 < i2;
    const yTop = 132;
    const yBottom = 178;
    orderArrow = `<line x1="120" y1="${downFirst ? yTop : yBottom}" x2="120" y2="${
      downFirst ? yBottom : yTop
    }" stroke="var(--text-muted)" stroke-width="1.5" stroke-dasharray="4 4" marker-end="url(#t-graph-arrow)"/>`;
  }

  const node = (point, ch, charSize, nameSize) => {
    const entry = info(ch);
    return `
      <g class="t-g-node" transform="translate(${point.x} ${point.y})">
        <circle r="${point.r}" fill="var(--bg-elev)" stroke="${color(ch)}" stroke-width="2.5"/>
        <text y="-6" text-anchor="middle" dominant-baseline="central" font-size="${charSize}" font-weight="600" fill="${color(ch)}">${esc(ch)}</text>
        <text y="16" text-anchor="middle" font-size="${nameSize}" fill="var(--text-muted)">${esc(entry.chosen_name || "")}</text>
      </g>`;
  };

  return `
    <div class="t-graph">
      <div class="t-graph-title">Liên kết từ truyện <span>cạnh nối = nhịp truyện</span></div>
      <svg class="t-graph-svg" viewBox="0 0 760 300" role="img" aria-label="Sơ đồ liên kết dựng từ truyện">
        <defs>
          <marker id="t-graph-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--edge-strong)"/>
          </marker>
        </defs>

        <line x1="${edge1.x1}" y1="${edge1.y1}" x2="${edge1.x2}" y2="${edge1.y2}" stroke="var(--edge-strong)" stroke-width="2" marker-end="url(#t-graph-arrow)"/>
        <line x1="${edge2.x1}" y1="${edge2.y1}" x2="${edge2.x2}" y2="${edge2.y2}" stroke="var(--edge-strong)" stroke-width="2" marker-end="url(#t-graph-arrow)"/>
        ${orderArrow}

        ${block(l1, mid1.x, mid1.y - 34, color(a))}
        ${block(l2, mid2.x, mid2.y + 28, color(b))}
        ${block(lr, res.x, res.y + res.r + 24, "var(--text-muted)")}

        ${node(p1, a, 26, 9.5)}
        ${node(p2, b, 26, 9.5)}
        ${node(res, composite, 28, 10)}
      </svg>
    </div>`;
}

export function createTripleTab(deps) {
  const el = deps.els;

  const tab = {
    open,
    openFor,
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
  function analyze(ch) {
    if (!ch) return null;
    const entry = deps.getData().kanji[ch];
    if (!entry) return null;

    const saved = stories && stories[ch];
    let pair = findPair(ch);

    // Truyện do người dùng viết có thể chỉ định kiểu tách riêng
    // (ví dụ 眠 = 目 + 民) — dùng nếu cả 2 phần đều có trong dữ liệu.
    if (
      saved &&
      Array.isArray(saved.parts) &&
      saved.parts.length === 2 &&
      saved.parts.every((p) => deps.getData().kanji[p])
    ) {
      pair = saved.parts.slice();
    }

    const story = saved && typeof saved.story === "string" ? saved.story : "";
    if (!pair) return { entry, pair: null, story, beats: [] };

    // Beats đã lưu; nếu chưa có thì tự tách từ đoạn văn (không bịa nội dung).
    const stored = saved && Array.isArray(saved.beats) ? saved.beats : null;
    const beats =
      stored && stored.length
        ? stored
            .filter((b) => b && typeof b.text === "string" && b.text.trim())
            .map((b) => ({
              ref: ["part1", "part2", "result"].includes(b.ref) ? b.ref : "result",
              text: b.text.trim(),
            }))
        : autoBeats(story, pair);

    return { entry, pair, story, beats };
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
        <div class="t-card is-result">
          <button class="t-char" style="--jlpt:${deps.jlptColor(result.entry.jlpt)}">${result.entry.character}</button>
          <div class="t-name">${result.entry.chosen_name || "—"}</div>
          <div class="t-meaning">Chưa tách được đúng 2 phần theo dữ liệu hiện có.</div>
        </div>`;
      return;
    }

    const [a, b] = result.pair;
    box.innerHTML = `
      ${cardHtml(a)}
      <span class="t-op">+</span>
      ${cardHtml(b)}
      <span class="t-op">=</span>
      ${cardHtml(result.entry.character, "result")}
    `;
  }

  // Graph liên kết dựng từ story: 2 chữ phần → chữ ghép, nhãn cạnh là các nhịp truyện.
  function storyGraphHtml(result) {
    return buildStoryGraphSvg({
      beats: result.beats || [],
      pair: result.pair,
      composite: result.entry.character,
      kanji: deps.getData().kanji,
      colorOf: deps.jlptColor,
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

    // Chế độ xem: đoạn văn thu gọn/mở rộng + storyboard luôn hiển thị.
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
    box.innerHTML =
      `<span class="t-chips-label">Đã có truyện (${chars.length}):</span>` +
      chars
        .map((ch) => {
          const entry = deps.getData().kanji[ch] || { character: ch };
          return `<button class="t-chip" data-chip="${ch}" style="--jlpt:${deps.jlptColor(entry.jlpt)}" title="${escapeHtml(entry.chosen_name || "")}">${ch}</button>`;
        })
        .join("");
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

    el.story.hidden = false;
    renderFormula(result);
    renderStory(result);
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

  async function open() {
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

    if (!current) {
      const center = deps.currentCenter();
      if (center && (findPair(center) || stories[center])) current = center;
      else openRandom();
    } else {
      current = deps.getData().kanji[current] ? current : randomChar();
    }

    render();
    el.search.focus();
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
