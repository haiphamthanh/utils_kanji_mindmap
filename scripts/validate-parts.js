// validate-parts.js — kiểm tra file biên soạn parts so với batch.
//
//   node scripts/validate-parts.js data/.gen/parts-batches/parts-001.json data/.gen/parts-out/parts-001.json

const fs = require("fs");
const path = require("path");
const { buildPairFinder } = require("./lib/pairs");

const ROOT = path.join(__dirname, "..");
const batchPath = process.argv[2];
const outPath = process.argv[3];
if (!batchPath || !outPath) {
  console.error("Dùng: node scripts/validate-parts.js <batch-input> <parts-output>");
  process.exit(2);
}

const batch = JSON.parse(fs.readFileSync(batchPath, "utf8"));
const out = JSON.parse(fs.readFileSync(outPath, "utf8"));
const list = JSON.parse(fs.readFileSync(path.join(ROOT, "data/final/kanji.json"), "utf8"));
const { kanji } = buildPairFinder(list);

const errors = [];
const warnings = [];
const fail = (ch, msg) => errors.push(`${ch}: ${msg}`);

const multi = (arr) => {
  const m = new Map();
  for (const x of arr) m.set(x, (m.get(x) || 0) + 1);
  return m;
};
const subsetOf = (small, big) => {
  for (const [k, v] of small) if ((big.get(k) || 0) < v) return false;
  return true;
};

const items = new Map(batch.items.map((x) => [x.character, x]));

if (out.batch !== batch.batch) errors.push(`batch id lệch: ${batch.batch} vs ${out.batch}`);

for (const [ch, parts] of Object.entries(out.parts || {})) {
  const item = items.get(ch);
  if (!item) {
    fail(ch, "chữ không có trong batch");
    continue;
  }
  if (!Array.isArray(parts) || parts.length !== 2) {
    fail(ch, "parts phải là mảng 2 chữ");
    continue;
  }
  const [a, b] = parts;
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) {
    fail(ch, "parts rỗng");
    continue;
  }
  if (a === b) fail(ch, "hai phần trùng nhau");
  if (a === ch || b === ch) fail(ch, "phần không được trùng chữ ghép");
  if (!kanji[a] || !kanji[b]) fail(ch, `phần không có trong kanji.json: ${a} ${b}`);

  const flat = item.components || [];
  const flatMap = multi(flat);
  const bc = item.biggest_component;

  const grounded = (p) => {
    if (p === bc) return true;
    if (flat.includes(p)) return true;
    const comps = kanji[p]?.components || [];
    return comps.length > 0 && subsetOf(multi(comps), flatMap);
  };
  if (!grounded(a)) fail(ch, `phần ${a} không dựa trên components/biggest_component`);
  if (!grounded(b)) fail(ch, `phần ${b} không dựa trên components/biggest_component`);

  // độ phủ: mỗi thành phần phải được 1 trong 2 phần "chứa" (trực tiếp hoặc qua components)
  // Với chữ 3+ thành phần, có thể không phủ hết → chỉ cảnh báo, không chặn.
  const compsA = kanji[a]?.components || [];
  const compsB = kanji[b]?.components || [];
  const cover = new Set([a, ...compsA, b, ...compsB]);
  for (const c of flat) {
    if (cover.has(c)) continue;
    const cc = kanji[c]?.components || [];
    if (cc.length && cc.every((x) => cover.has(x))) continue;
    warnings.push(`${ch}: thành phần ${c} không được phần nào phủ (chấp nhận nếu cách tách gần đúng)`);
  }
}

for (const ch of items.keys()) {
  if (!out.parts || !out.parts[ch]) fail(ch, "thiếu trong output");
}

if (errors.length) {
  console.error(`✗ ${path.basename(outPath)}: ${errors.length} lỗi`);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
if (warnings.length) {
  console.warn(`⚠ ${warnings.length} cảnh báo độ phủ (vẫn chấp nhận):`);
  for (const w of warnings.slice(0, 20)) console.warn("  - " + w);
  if (warnings.length > 20) console.warn(`  ... và ${warnings.length - 20} cảnh báo khác`);
}
console.log(`✓ ${path.basename(outPath)}: ${Object.keys(out.parts).length} parts hợp lệ`);
