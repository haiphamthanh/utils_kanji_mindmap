// parts-batches.js — chia các chữ CHƯA có truyện (>=2 thành phần) thành batch
// để biên soạn cách tách 2 phần (parts) trước khi viết truyện.
//
//   node scripts/parts-batches.js [--size 20]
//
// Kết quả: data/.gen/parts-batches/parts-001.json... + data/.gen/parts-manifest.json

const fs = require("fs");
const path = require("path");
const { buildPairFinder } = require("./lib/pairs");

const ROOT = path.join(__dirname, "..");
const GEN = path.join(ROOT, "data", ".gen");

function argValue(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : null;
}
const size = Math.max(1, Number(argValue("size") || 20));

const list = JSON.parse(fs.readFileSync(path.join(ROOT, "data/final/kanji.json"), "utf8"));
const stories = JSON.parse(fs.readFileSync(path.join(ROOT, "data/final/stories.json"), "utf8"));
const kanji = Object.fromEntries(list.map((e) => [e.character, e]));
const { findPair } = buildPairFinder(list);

// hint tự động (chỉ để tham khảo, agent quyết định lại)
function hintFor(entry) {
  const flat = entry.components || [];
  if (flat.length === 2 && kanji[flat[0]] && kanji[flat[1]]) return [flat[0], flat[1]];
  const bc = entry.biggest_component;
  if (bc && kanji[bc]) {
    const bcComps = new Set(kanji[bc].components || []);
    const rest = flat.filter(
      (c) =>
        c !== bc &&
        !(kanji[c] && (kanji[c].components || []).every((x) => bcComps.has(x))) &&
        !bcComps.has(c)
    );
    if (rest.length === 1 && kanji[rest[0]]) return [rest[0], bc];
  }
  return null;
}

const items = [];
for (const e of list) {
  if (stories[e.character]) continue;
  const flat = e.components || [];
  if (flat.length < 2) continue; // chữ đơn: không thể tách 2 phần
  items.push({ entry: e, hint: hintFor(e) });
}

items.sort((a, b) => a.entry.id - b.entry.id);

fs.mkdirSync(path.join(GEN, "parts-batches"), { recursive: true });
const manifestPath = path.join(GEN, "parts-manifest.json");
let manifest = { batches: [] };
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
} catch (_) {
  manifest = { batches: [] };
}
if (!Array.isArray(manifest.batches)) manifest.batches = [];
const ids = manifest.batches.map((b) => Number(b.id)).filter(Number.isFinite);
let next = (ids.length ? Math.max(...ids) : 0) + 1;

let created = 0;
for (let i = 0; i < items.length; i += size) {
  const chunk = items.slice(i, i + size);
  const id = String(next++).padStart(3, "0");
  const batch = {
    batch: `p${id}`,
    size: chunk.length,
    items: chunk.map(({ entry, hint }) => ({
      character: entry.character,
      name: entry.chosen_name || "",
      jlpt: entry.jlpt || "",
      meanings: entry.meanings_vi || [],
      components: entry.components || [],
      biggest_component: entry.biggest_component || "",
      hint,
    })),
  };
  const file = path.join(GEN, "parts-batches", `parts-${id}.json`);
  fs.writeFileSync(file, JSON.stringify(batch, null, 2) + "\n");
  manifest.batches.push({
    id,
    file: path.relative(ROOT, file),
    count: batch.size,
    status: "pending",
  });
  created++;
}

manifest.batches.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`Đã tạo ${created} batch parts (${items.length} chữ) trong data/.gen/parts-batches/`);
