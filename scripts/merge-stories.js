// merge-stories.js — gộp các file output hợp lệ vào data/final/stories.json.
//
//   node scripts/merge-stories.js data/.gen/out/batch-001.json [...]
//
// Mặc định bỏ qua chữ đã có truyện; dùng --overwrite để ghi đè.

const fs = require("fs");
const path = require("path");
const { buildPairFinder } = require("./lib/pairs");

const ROOT = path.join(__dirname, "..");
const STORIES_FILE = path.join(ROOT, "data/final/stories.json");
const MANIFEST_FILE = path.join(ROOT, "data/.gen/manifest.json");
const overwrite = process.argv.includes("--overwrite");
const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));

if (!files.length) {
  console.error("Dùng: node scripts/merge-stories.js <file-out.json> [...] [--overwrite]");
  process.exit(2);
}

const kanjiList = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/final/kanji.json"), "utf8")
);
const { kanji } = buildPairFinder(kanjiList);
const stories = JSON.parse(fs.readFileSync(STORIES_FILE, "utf8"));

let added = 0;
let skipped = 0;
const mergedBatches = [];

for (const file of files) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (data.batch) mergedBatches.push(data.batch);

  for (const [ch, entry] of Object.entries(data.stories || {})) {
    if (!kanji[ch]) {
      console.warn(`! ${ch}: không có trong kanji.json — bỏ qua.`);
      continue;
    }
    if (!entry || typeof entry.story !== "string" || !entry.story.trim()) {
      console.warn(`! ${ch}: thiếu story — bỏ qua.`);
      continue;
    }
    if (!Array.isArray(entry.parts) || entry.parts.length !== 2 || !entry.parts.every((p) => kanji[p])) {
      console.warn(`! ${ch}: parts không hợp lệ — bỏ qua.`);
      continue;
    }
    const beats = Array.isArray(entry.beats)
      ? entry.beats
          .filter((b) => b && typeof b.text === "string" && b.text.trim())
          .map((b) => ({
            ref: ["part1", "part2", "result"].includes(b.ref) ? b.ref : "result",
            text: b.text.trim(),
          }))
      : [];

    if (stories[ch] && !overwrite) {
      skipped++;
      continue;
    }

    stories[ch] = {
      parts: entry.parts.slice(),
      story: entry.story.trim(),
      ...(beats.length ? { beats } : {}),
    };
    added++;
  }
}

const sorted = {};
for (const key of Object.keys(stories).sort()) sorted[key] = stories[key];
fs.writeFileSync(STORIES_FILE, JSON.stringify(sorted, null, 2) + "\n");

try {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, "utf8"));
  for (const batch of manifest.batches) {
    if (mergedBatches.includes(batch.id)) batch.status = "merged";
  }
  fs.writeFileSync(MANIFEST_FILE, JSON.stringify(manifest, null, 2) + "\n");
} catch (_) {
  /* manifest không bắt buộc */
}

console.log(
  `Đã thêm ${added} truyện, bỏ qua ${skipped} (đã có). Tổng: ${Object.keys(sorted).length}.`
);
