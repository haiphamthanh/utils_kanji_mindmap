// merge-parts.js — gộp parts đã validate vào data/final/parts.json.
//
//   node scripts/merge-parts.js data/.gen/parts-out/parts-001.json [...]

const fs = require("fs");
const path = require("path");
const { buildPairFinder } = require("./lib/pairs");

const ROOT = path.join(__dirname, "..");
const PARTS_FILE = path.join(ROOT, "data/final/parts.json");
const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!files.length) {
  console.error("Dùng: node scripts/merge-parts.js <file-parts.json> [...]");
  process.exit(2);
}

const list = JSON.parse(fs.readFileSync(path.join(ROOT, "data/final/kanji.json"), "utf8"));
const { kanji } = buildPairFinder(list);
let parts = {};
try {
  parts = JSON.parse(fs.readFileSync(PARTS_FILE, "utf8"));
} catch (_) {
  parts = {};
}

let added = 0;
for (const file of files) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [ch, pair] of Object.entries(data.parts || {})) {
    if (!kanji[ch]) {
      console.warn(`! ${ch}: không có trong kanji.json — bỏ qua`);
      continue;
    }
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      pair.some((p) => !kanji[p]) ||
      pair[0] === pair[1] ||
      pair.includes(ch)
    ) {
      console.warn(`! ${ch}: parts không hợp lệ — bỏ qua`);
      continue;
    }
    parts[ch] = [pair[0], pair[1]];
    added++;
  }
}

const sorted = {};
for (const key of Object.keys(parts).sort()) sorted[key] = parts[key];
fs.writeFileSync(PARTS_FILE, JSON.stringify(sorted, null, 2) + "\n");
console.log(`Đã gộp ${added} parts. Tổng: ${Object.keys(sorted).length}. File: data/final/parts.json`);
