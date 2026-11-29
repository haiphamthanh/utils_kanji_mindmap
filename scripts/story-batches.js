// story-batches.js — chia các chữ cần viết truyện thành batch cho người/agent viết.
//
//   node scripts/story-batches.js [--size 20] [--jlpt N5,N4] [--include-existing]
//
// Kết quả: data/.gen/batches/batch-001.json... + manifest.json

const fs = require("fs");
const path = require("path");
const { buildPairFinder } = require("./lib/pairs");

const ROOT = path.join(__dirname, "..");
const GEN_DIR = path.join(ROOT, "data", ".gen");

function argValue(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : null;
}

const size = Math.max(1, Number(argValue("size") || 20));
const jlptFilter = argValue("jlpt") ? argValue("jlpt").split(",") : null;
const includeExisting = process.argv.includes("--include-existing");

const kanjiList = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/final/kanji.json"), "utf8")
);
const level = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/final/level.json"), "utf8")
);
const stories = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/final/stories.json"), "utf8")
);

// parts biên soạn riêng cho các chữ dữ liệu gốc không tách được đúng 2 phần.
let partsOverride = {};
try {
  partsOverride = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data/final/parts.json"), "utf8")
  );
} catch (_) {
  partsOverride = {};
}

const { kanji, pairOf } = buildPairFinder(kanjiList);
const JLPT_ORDER = { N5: 0, N4: 1, N3: 2, N2: 3, N1: 4, Rad: 5 };

const items = [];
for (const entry of kanjiList) {
  if (stories[entry.character] && !includeExisting) continue;
  if (jlptFilter && !jlptFilter.includes(entry.jlpt)) continue;

  let parts = null;
  const overlap = partsOverride[entry.character];
  if (
    Array.isArray(overlap) &&
    overlap.length === 2 &&
    overlap.every((p) => kanji[p])
  ) {
    parts = overlap.slice();
  } else {
    parts = pairOf(entry.character, stories);
  }
  if (!parts) continue;

  const part1 = kanji[parts[0]];
  const part2 = kanji[parts[1]];
  if (!part1 || !part2) continue;

  items.push({
    entry,
    parts,
    part1,
    part2,
    level: level[entry.character]?.level || 0,
  });
}

items.sort(
  (a, b) =>
    (JLPT_ORDER[a.entry.jlpt] ?? 9) - (JLPT_ORDER[b.entry.jlpt] ?? 9) ||
    a.level - b.level ||
    a.entry.id - b.entry.id
);

fs.mkdirSync(path.join(GEN_DIR, "batches"), { recursive: true });
fs.mkdirSync(path.join(GEN_DIR, "out"), { recursive: true });

const manifestPath = path.join(GEN_DIR, "manifest.json");
let manifest = { batches: [] };
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
} catch (_) {
  manifest = { batches: [] };
}
if (!Array.isArray(manifest.batches)) manifest.batches = [];

const existingIds = manifest.batches
  .map((b) => Number(b.id))
  .filter((n) => Number.isFinite(n));
let nextId = (existingIds.length ? Math.max(...existingIds) : 0) + 1;

const today = new Date().toISOString().slice(0, 10);
let created = 0;

for (let i = 0; i < items.length; i += size) {
  const chunk = items.slice(i, i + size);
  const id = String(nextId++).padStart(3, "0");

  const batch = {
    batch: id,
    created: today,
    size: chunk.length,
    items: chunk.map(({ entry, parts, part1, part2, level: lv }) => ({
      character: entry.character,
      name: entry.chosen_name || entry.character_name_vi || "",
      jlpt: entry.jlpt || "",
      level: lv,
      meanings: entry.meanings_vi || [],
      parts,
      part1: {
        character: part1.character,
        name: part1.chosen_name || "",
        meanings: part1.meanings_vi || [],
      },
      part2: {
        character: part2.character,
        name: part2.chosen_name || "",
        meanings: part2.meanings_vi || [],
      },
    })),
  };

  const file = path.join(GEN_DIR, "batches", `batch-${id}.json`);
  fs.writeFileSync(file, JSON.stringify(batch, null, 2) + "\n");
  manifest.batches.push({
    id,
    file: path.relative(ROOT, file),
    count: batch.size,
    chars: batch.items.map((x) => x.character),
    status: "pending",
  });
  created++;
}

manifest.batches.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");

console.log(
  `Đã tạo ${created} batch (${items.length} chữ cần viết) trong data/.gen/batches/`
);
if (!created) console.log("Không có chữ mới — kiểm tra stories.json hoặc bộ lọc.");
